-- ═══════════════════════════════════════════════════════════════════════════
-- LA SUPERVISION DIT VRAI, ET LE RATTACHEMENT NE S'ÉCRIT PLUS AU HASARD
-- ═══════════════════════════════════════════════════════════════════════════
--
-- TROIS DÉFAUTS, MESURÉS LE 7 DÉCEMBRE AU SOIR
--
--   1. DEUX ÉCRANS SE CONTREDISENT.
--      Le registre affichait « Appareil rattaché : Borne 1 » ; la
--      supervision, deux centimètres plus haut, affichait « aucun appareil
--      rattaché ». Les deux lisent des fonctions différentes :
--      `encheck_bornes_lister` rend `device_alias` depuis la migration
--      précédente, `encheck_bornes_etat` ne le rend pas.
--      La supervision n'affichait donc pas un fait : elle affichait son
--      ignorance. C'est exactement le mensonge qu'on corrige depuis hier.
--
--   2. UN RATTACHEMENT QUI NE COUVRE RIEN.
--      L'identifiant saisi était « Borne 1 » — le NOM de la borne, pas
--      l'identifiant que la tablette envoie au pointage. Le vrai est
--      `f9486271-4fcf-445f-a695-a4edb5dfb38f`. Résultat : le lien existe,
--      il est vert sur l'écran, et il ne coupe RIEN.
--
--   3. IL FALLAIT DEVINER L'IDENTIFIANT.
--      `encheck_borne_authentifier` révoque toutes les sessions d'une borne
--      à chaque connexion : il n'y a donc qu'une session vivante par borne.
--      Et le 7 décembre à 21:46:35 une session employé a été créée, suivie
--      1,6 SECONDE plus tard d'un pointage depuis `f9486271…`. Ce n'est pas
--      une coïncidence à apprécier : c'est une preuve. Le serveur peut la
--      présenter ; l'humain confirme.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. LA SUPERVISION VOIT LE LIEN ────────────────────────────────────────
--  Même forme que la version existante, plus deux champs. On ne retire rien :
--  l'écran lit `bornes`, et le reste est additif.
create or replace function public.encheck_bornes_etat(p_enterprise_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;
  if not (select public.is_super_admin()
             or public.admin_has_access_to_enterprise(p_enterprise_id)) then
    raise exception 'Acces non autorise a cette entreprise.' using errcode = '42501';
  end if;

  return jsonb_build_object('ok', true, 'bornes', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'device_id', b.device_id,
             'cree_le', b.cree_le,
             'expire_le', b.expire_le,
             'revoque_le', b.revoque_le,
             'dernier_heartbeat', b.dernier_heartbeat,
             'version_app', b.version_app,
             'derniere_synchro', b.derniere_synchro,
             'batterie_pct', b.batterie_pct,
             'en_ligne', (b.dernier_heartbeat is not null
                          and b.dernier_heartbeat > now() - interval '5 minutes'),
             --  ⚠️ SANS CES DEUX CHAMPS, L'ÉCRAN INVENTE. Il ne peut pas
             --  distinguer « borne non liée » de « je ne sais pas ».
             'device_alias', b.device_alias,
             'liee', b.device_alias is not null
           ) order by b.cree_le, b.id), '[]')
      from public.pointage_bornes b
     where b.enterprise_id = p_enterprise_id));
end
$$;

comment on function public.encheck_bornes_etat(uuid) is
  'L''état du parc pour un administrateur d''entreprise. Rend device_alias et liee : sans eux, la supervision affichait « aucun appareil rattaché » sur une borne rattachée.';

-- ─── 2. LES APPAREILS QUI ONT VRAIMENT POINTÉ ──────────────────────────────
--  ⚠️ CE QUE J'AI D'ABORD ÉCRIT ICI ÉTAIT FAUX, ET MESURÉ COMME TEL.
--
--  J'avais appelé « preuve » le fait qu'un pointage suive de près une
--  ouverture de session sur le même appareil. Vérifié sur les données : le
--  délai est de 1 à 7 SECONDES sur TOUS les appareils, sans exception.
--  C'est simplement le geste normal — un salarié se connecte, puis pointe.
--  Ce critère ne distinguait donc rien du tout, et l'appeler « preuve »
--  aurait été exactement le genre de fausse assurance qu'on corrige.
--
--  IL N'EXISTE AUCUNE PREUVE, ET CE N'EST PAS UN AVEU DE FAIBLESSE.
--  La tablette s'authentifie comme borne sous le nom « Borne 1 », et
--  s'annonce au pointage sous un UUID qu'elle tire elle-même. Rien dans les
--  données ne relie ces deux étiquettes. Le serveur ne peut donc pas
--  trancher — et prétendre le contraire serait le mensonge de trop.
--
--  Ce que le serveur peut faire, honnêtement : LISTER LES FAITS. Quels
--  appareils ont pointé, quand, combien de fois. L'administrateur, qui sait
--  laquelle de ses tablettes est celle du comptoir, décide.
create or replace function public.encheck_borne_appareils_candidats(p_borne_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ent uuid;
begin
  perform public.encheck_borne_admin_guard();

  select b.enterprise_id into v_ent
    from public.pointage_bornes b
   where b.id = p_borne_id;
  if v_ent is null then
    raise exception 'Borne introuvable.';
  end if;

  return jsonb_build_object('ok', true, 'appareils', (
    with appareils as (
      select a.device_id
        from public.attendances a
       where a.enterprise_id = v_ent
         and a.device_id is not null
         and btrim(a.device_id) <> ''
         and a.check_time > now() - interval '90 days'
      union
      select s.device_id
        from public.employee_sessions s
       where s.enterprise_id = v_ent
         and s.device_id is not null
         and btrim(s.device_id) <> ''
         and s.cree_le > now() - interval '90 days'
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'device_id', ap.device_id,
             'pointages_30j', (
               select count(*) from public.attendances a
                where a.device_id = ap.device_id
                  and a.check_time > now() - interval '30 days'),
             'dernier_pointage', (
               select max(a.check_time) from public.attendances a
                where a.device_id = ap.device_id),
             'derniere_session', (
               select max(s.cree_le) from public.employee_sessions s
                where s.device_id = ap.device_id),
             --  Déjà rattaché à une AUTRE borne : on le signale, on ne le
             --  propose pas. La liaison le refuserait de toute façon.
             'deja_lie_a', (
               select b.device_id from public.pointage_bornes b
                where b.device_alias = ap.device_id
                  and b.id <> p_borne_id
                limit 1),
             --  ⚠️ ON NE DIT PAS « PREUVE ». On dit ce qu'on a vu.
             'observation', 'appareil ayant pointé ou ouvert une session'
           ) order by
             (exists (select 1 from public.pointage_bornes b
                       where b.device_alias = ap.device_id
                         and b.id <> p_borne_id)),
             (select max(a.check_time) from public.attendances a
               where a.device_id = ap.device_id) desc nulls last,
             ap.device_id), '[]')
      from appareils ap
     limit 12));
end
$$;

comment on function public.encheck_borne_appareils_candidats(uuid) is
  'Les appareils qui ont réellement pointé pour l''entreprise d''une borne, avec leurs faits. Il n''existe aucune preuve reliant un appareil à une borne : cette fonction informe, elle ne conclut pas.';

--  ⚠️ LA SIGNATURE CHANGE (un quatrième paramètre). Il faut retirer l'ancienne
--  version à trois arguments : la laisser produirait deux surcharges, et tout
--  appel à trois arguments deviendrait ambigu — PostgreSQL refuserait les deux.
drop function if exists public.encheck_borne_lier_appareil(uuid, text, text);

create or replace function public.encheck_borne_lier_appareil(
  p_borne_id uuid,
  p_device_id text,
  p_motif text,
  p_confirme boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor   uuid := public.encheck_borne_admin_guard();
  v_alias   text := btrim(coalesce(p_device_id, ''));
  v_prise   text;
  v_ent     uuid;
  v_nom     text;
  v_connu   boolean;
begin
  if p_motif is null or length(btrim(p_motif)) not between 5 and 500
     or p_motif ~ '(bs1_|bk1_)' then
    raise exception 'Motif requis.';
  end if;

  if v_alias = '' or length(v_alias) > 128 then
    raise exception 'Identifiant d''appareil invalide.';
  end if;

  select b.enterprise_id, b.device_id into v_ent, v_nom
    from public.pointage_bornes b
   where b.id = p_borne_id;
  if v_ent is null then
    raise exception 'Borne introuvable.';
  end if;

  --  ⚠️ LE PIÈGE DU 7 DÉCEMBRE, FERMÉ ICI.
  --  « Borne 1 » est le NOM que l'administrateur a donné à la borne. La
  --  tablette, elle, s'annonce sous un UUID. Rattacher une borne à son
  --  propre nom produit un lien vert qui ne couvre rien — le pire état :
  --  révoquer devient inoffensif sans que personne ne s'en aperçoive.
  if lower(v_alias) = lower(v_nom) then
    raise exception
      '« % » est le nom de cette borne, pas l''identifiant qu''envoie la tablette. Choisissez un appareil proposé, ou l''identifiant affiché par la tablette.',
      v_nom;
  end if;

  if exists (select 1 from public.pointage_bornes b
              where lower(b.device_id) = lower(v_alias)) then
    raise exception
      '« % » est le nom d''une autre borne. Rattacher à un nom ne couvre aucun pointage.',
      v_alias;
  end if;

  --  Déjà pris par une AUTRE borne ? On refuse, et on dit laquelle.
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

  --  Cet identifiant a-t-il DÉJÀ été vu ? Un appareil jamais observé n'est
  --  pas forcément faux — il peut être neuf. Mais on ne l'accepte pas sans
  --  un « oui » explicite, sinon on réintroduit le défaut par la porte d'à
  --  côté : un lien qu'on croit vrai et qui ne couvre rien.
  select exists (
    select 1 from public.mobile_devices d
     where d.device_id = v_alias
    union all
    select 1 from public.attendances a
     where a.device_id = v_alias and a.enterprise_id = v_ent
    union all
    select 1 from public.employee_sessions s
     where s.device_id = v_alias and s.enterprise_id = v_ent
  ) into v_connu;

  if not v_connu and not coalesce(p_confirme, false) then
    return jsonb_build_object(
      'ok', false,
      'raison', 'appareil_inconnu',
      'avertissement', 'Cet identifiant n''a jamais été observé pour cette entreprise. Si vous le rattachez, révoquer la borne ne coupera rien tant qu''il ne correspondra pas à un appareil réel.');
  end if;

  update public.pointage_bornes
     set device_alias = v_alias
   where id = p_borne_id;

  insert into public.pointage_borne_events(actor_id, borne_id, action, motif)
  values (v_actor, p_borne_id, 'liee', btrim(p_motif));

  return jsonb_build_object(
    'ok', true,
    'device_alias', v_alias,
    'connu', v_connu);
end;
$$;

comment on function public.encheck_borne_lier_appareil(uuid, text, text, boolean) is
  'Rattache une borne à l''identifiant que sa PWA envoie au pointage. Refuse un nom de borne, et exige une confirmation pour un appareil jamais observé.';

-- ─── 4. LES DROITS ─────────────────────────────────────────────────────────
--  ⚠️ `from public` NE SUFFIT PAS — mesuré le 7 décembre : `anon` gardait
--  l'exécution. Supabase accorde explicitement à `anon` et `authenticated`.
revoke all on function public.encheck_borne_lier_appareil(uuid, text, text, boolean)
  from public;
revoke execute on function public.encheck_borne_lier_appareil(uuid, text, text, boolean)
  from anon;
revoke all on function public.encheck_borne_appareils_candidats(uuid) from public;
revoke execute on function public.encheck_borne_appareils_candidats(uuid) from anon;

grant execute on function public.encheck_borne_lier_appareil(uuid, text, text, boolean)
  to authenticated, service_role;
grant execute on function public.encheck_borne_appareils_candidats(uuid)
  to authenticated, service_role;
