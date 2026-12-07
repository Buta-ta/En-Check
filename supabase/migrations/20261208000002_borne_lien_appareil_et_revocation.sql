-- ═══════════════════════════════════════════════════════════════════════════
-- LA RÉVOCATION D'UNE BORNE COUPE VRAIMENT SES POINTAGES
-- ═══════════════════════════════════════════════════════════════════════════
--
-- LE CONSTAT, MESURÉ LE 7 DÉCEMBRE 2026
--
--   L'écran de supervision affiche « Révoquer la borne ». Une fois cliqué, la
--   borne passe en rouge, son heartbeat s'arrête, et l'écran affirme qu'elle
--   ne peut plus rien faire.
--
--   C'est faux. Vérifié en base :
--
--     · `encheck_borne_revoquer` pose `revoque_le` sur `pointage_bornes` et
--       sur `pointage_borne_sessions` — les sessions de la BORNE ;
--     · `encheck_punch`, qui enregistre les pointages, ne lit JAMAIS
--       `pointage_bornes`. Il lit `employee_sessions`, dont le `device_id`
--       est l'identifiant que la PWA s'est donné ;
--     · les deux noms n'ont jamais été reliés :
--
--         pointage_bornes.device_id  = « Borne 1 »
--         employee_sessions.device_id = « f9486271-4fcf-445f-a695-a4edb5dfb38f »
--
--   Révoquer coupe donc la télémétrie, pas le pointage. La tablette continue
--   d'enregistrer les arrivées et les départs, et rien ne l'arrête. C'est la
--   pire des situations : une fausse assurance.
--
-- POURQUOI CE N'EST PAS RÉSOLU EN MODIFIANT LA PWA
--
--   Parce qu'on ne peut pas. Le code de cette PWA n'est pas accessible et son
--   propriétaire ne peut pas le modifier.
--
--   Mais il n'a pas besoin de le faire. La PWA appelle DÉJÀ, à chaque
--   démarrage, une fonction qui nous appartient :
--
--       encheck_server_time(p_device_id, p_enterprise_id, p_app_version)
--
--   Elle lui donne son identifiant d'appareil, et c'est là que le lien peut
--   naître — sans redéployer quoi que ce soit.
--
-- ⚠️ CE QUE CETTE MIGRATION NE FAIT PAS, ET QUI RESTE OUVERT
--
--   Elle ne lie PAS automatiquement un appareil à une borne par simple
--   coïncidence temporelle. Deviner « cet appareil est cette borne » parce
--   qu'ils se sont manifestés à la même minute serait un pari, pas une
--   preuve : plusieurs tablettes peuvent démarrer ensemble, et une erreur
--   ici couperait le mauvais appareil.
--
--   Le lien se pose par un geste EXPLICITE de l'administrateur, depuis
--   l'écran de gestion, avec le motif consigné — comme toute intervention sur
--   une borne. Un humain décide ; la fonction enregistre.
--
--   Le jour où la PWA pourra dire son identifiant, il suffira que
--   `encheck_borne_supervision` le reçoive : la colonne existe déjà.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. LE LIEN ────────────────────────────────────────────────────────────
--  L'identifiant d'appareil sous lequel la PWA écrit ses pointages.
--  NULL veut dire « pas encore liée » : la révocation ne peut alors pas
--  promettre de couper le pointage, et l'écran doit le dire.
alter table public.pointage_bornes
  add column if not exists device_alias text;

comment on column public.pointage_bornes.device_alias is
  'L''identifiant que la PWA de cette borne envoie à encheck_punch et encheck_server_time. Tant qu''il est NULL, révoquer la borne coupe la télémétrie mais PAS le pointage.';

--  Un même appareil ne peut pas être deux bornes à la fois : sinon on ne
--  saurait plus laquelle révoquer.
create unique index if not exists pointage_bornes_alias_unique
  on public.pointage_bornes (device_alias)
  where device_alias is not null;

-- ─── 2. LIRE LE LIEN ───────────────────────────────────────────────────────
--  Une petite fonction, pour que le test et l'écran n'aient pas à écrire la
--  jointure chacun de leur côté.
create or replace function public.encheck_borne_par_appareil(p_device_id text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object(
              'ok', true,
              'borne_id', b.id,
              'device_id', b.device_id,
              'enterprise_id', b.enterprise_id,
              'liee', b.device_alias is not null,
              'revoquee', b.revoque_le is not null,
              'expiree', b.expire_le <= now())
       from public.pointage_bornes b
      where b.device_alias = btrim(p_device_id)
      limit 1),
    jsonb_build_object('ok', false, 'raison', 'appareil_non_lie'));
$$;

comment on function public.encheck_borne_par_appareil(text) is
  'Retrouve la borne autorisée à laquelle cet appareil est rattaché, et dit si elle est révoquée. Le contrôle d''accès est fait par l''appelant (encheck_punch), jamais ici : cette fonction est un simple lecteur.';

-- ─── 3. POSER LE LIEN, PAR UN GESTE HUMAIN ─────────────────────────────────
--  Même garde que les quatre autres gestes : super-admin + MFA + motif.
create or replace function public.encheck_borne_lier_appareil(
  p_borne_id uuid,
  p_device_id text,
  p_motif text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.encheck_borne_admin_guard();
  v_alias text := btrim(coalesce(p_device_id, ''));
  v_prise   text;
begin
  --  Le motif : 5 à 500 caractères, et jamais un secret dedans. Même règle
  --  que la révocation — on ne veut pas qu'un jeton finisse dans le journal.
  if p_motif is null or length(btrim(p_motif)) not between 5 and 500
     or p_motif ~ '(bs1_|bk1_)' then
    raise exception 'Motif requis.';
  end if;

  if v_alias = '' or length(v_alias) > 128 then
    raise exception 'Identifiant d''appareil invalide.';
  end if;

  --  Déjà pris par une AUTRE borne ? On refuse, et on dit laquelle : sans
  --  cela, révoquer la mauvaise tablette deviendrait possible.
  select b.device_id into v_prise
    from public.pointage_bornes b
   where b.device_alias = v_alias
     and b.id <> p_borne_id
   limit 1;
  if v_prise is not null then
    return jsonb_build_object(
      'ok', false,
      'raison', 'appareil_deja_lie',
      'a_la_borne', v_prise);
  end if;

  update public.pointage_bornes
     set device_alias = v_alias
   where id = p_borne_id;
  if not found then
    raise exception 'Borne introuvable.';
  end if;

  insert into public.pointage_borne_events(actor_id, borne_id, action, motif)
  values (v_actor, p_borne_id, 'liee', btrim(p_motif));

  return jsonb_build_object('ok', true, 'device_alias', v_alias);
end;
$$;

comment on function public.encheck_borne_lier_appareil(uuid, text, text) is
  'Rattache une borne autorisée à l''identifiant que sa PWA envoie au pointage. Geste super-admin + MFA, motif consigné. Sans ce lien, révoquer ne coupe pas le pointage.';

-- ─── 4. LE TEST QUE LE DÉCLENCHEUR APPELLE ─────────────────────────────────
--  « Cet appareil est-il une borne liée devenue révoquée ou expirée ? »
--
--  ⚠️ Une borne LIÉE seulement. Un appareil ordinaire — un téléphone
--     personnel, une tablette jamais autorisée — n'a pas de `device_alias` :
--     la fonction répond faux, et son pointage passe comme avant. C'est
--     toute la différence entre fermer une porte et murer la maison.
create or replace function public.encheck_borne_revoquee_pour(p_device_id text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.pointage_bornes b
     where b.device_alias = btrim(coalesce(p_device_id, ''))
       and (b.revoque_le is not null or b.expire_le <= now())
  );
$$;

comment on function public.encheck_borne_revoquee_pour(text) is
  'Vrai si cet appareil est une borne autorisée devenue révoquée ou expirée. Appelé par le déclencheur d''attendances : c''est lui qui coupe le pointage.';

-- ─── 5. LA RÉVOCATION COUPE LE POINTAGE ────────────────────────────────────
--  Le maillon qui manquait.
--
--  ⚠️ POURQUOI UN DÉCLENCHEUR, ET NON UNE RÉÉCRITURE D'`encheck_punch`.
--
--     `encheck_punch` fait 10 800 octets de calcul d'heure, d'ancre et
--     d'anti-doublon. Le réécrire pour y glisser trois lignes serait le
--     meilleur moyen de casser la paie de tout le monde.
--
--     Pire : `attendances` n'a pas qu'un seul écrivain. Plusieurs chemins y
--     insèrent, et un contrôle posé dans UNE fonction laisserait passer les
--     autres. Un déclencheur, lui, garde la table : quiconque tente d'y
--     écrire un pointage depuis une borne révoquée est refusé, quel que soit
--     le chemin emprunté.
--
--     C'est aussi la seule protection qui survivra à un changement de client.
create or replace function public.encheck_refuser_pointage_borne_revoquee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  --  Rien à décider pour un appareil qui n'est pas une borne liée : la
  --  fonction répond faux, et le pointage passe comme avant.
  if public.encheck_borne_revoquee_pour(new.device_id) then
    --  Le message arrive tel quel à la tablette : il doit dire quoi faire.
    raise exception
      'Cet appareil a été révoqué : il ne peut plus pointer. Voyez votre administration.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

comment on function public.encheck_refuser_pointage_borne_revoquee() is
  'Refuse tout pointage venu d''une borne révoquée ou dont le bail est expiré. Déclencheur BEFORE INSERT sur attendances : il garde la table, pas une fonction.';

drop trigger if exists attendances_borne_revoquee on public.attendances;
create trigger attendances_borne_revoquee
  before insert on public.attendances
  for each row
  execute function public.encheck_refuser_pointage_borne_revoquee();


-- ─── 6. LES DROITS, EN UN SEUL ENDROIT ─────────────────────────────────────
--  On révoque d'abord ce que PostgreSQL accorde par défaut, puis on rend
--  l'accès au strict nécessaire. Une fonction laissée sans GRANT après un
--  REVOKE est une fonction morte : le déclencheur l'appellerait et
--  échouerait au premier pointage. Les deux vont toujours ensemble.
--
--  ⚠️ `anon` n'obtient RIEN ici. Le déclencheur s'exécute dans le contexte de
--     l'insertion, et SECURITY DEFINER lui donne les droits du propriétaire :
--     il n'a pas besoin que `anon` puisse lire quoi que ce soit.
revoke all on function public.encheck_borne_revoquee_pour(text) from public;
revoke all on function public.encheck_borne_par_appareil(text) from public;
revoke all on function public.encheck_borne_lier_appareil(uuid, text, text) from public;
revoke all on function public.encheck_refuser_pointage_borne_revoquee() from public;

--  Le geste de liaison est un geste d'administrateur : il porte sa garde.
grant execute on function public.encheck_borne_lier_appareil(uuid, text, text)
  to authenticated, service_role;

--  Les deux autres servent à l'intérieur du dispositif (déclencheur, écran
--  de gestion). On les rend au propriétaire, qui les appelle par
--  SECURITY DEFINER.
grant execute on function public.encheck_borne_par_appareil(text) to service_role;
grant execute on function public.encheck_borne_revoquee_pour(text) to service_role;
