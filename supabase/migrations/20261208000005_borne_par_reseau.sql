-- ═══════════════════════════════════════════════════════════════════════════
-- RECONNAÎTRE LA TABLETTE SANS QU'ON ME DONNE SON IDENTIFIANT
-- ═══════════════════════════════════════════════════════════════════════════
--
-- LE CONSTAT, 7 DÉCEMBRE AU SOIR
--
--   « moi je n'ai pas cet identifiant tout le temps, donc soit tu affiches
--     une liste de borne que je dois sélectionner »
--
--   Il a raison, et c'est un défaut de conception de ma part. J'ai construit
--   un geste qui exige de recopier un UUID de 36 caractères qu'on ne voit
--   nulle part dans l'application. Un administrateur qui doit aller lire sa
--   base pour rattacher sa propre tablette, c'est un geste qui ne se fera
--   pas — et un lien qui ne se pose pas est un bouton qui ment.
--
-- CE QU'ON PEUT FAIRE, SANS MODIFIER LA PWA
--
--   La PWA est immuable, mais elle appelle NOS fonctions, et Supabase nous
--   donne les en-têtes HTTP de chaque appel (`request.headers`, déjà utilisé
--   par `encheck_custom_guard_route`).
--
--   L'idée : quand la tablette s'authentifie comme borne, noter l'adresse
--   réseau d'où elle vient. Quand un appareil pointe, noter la sienne. Si
--   les deux coïncident DANS LA MÊME MINUTE, c'est la même machine — une
--   tablette de comptoir est fixe, sur le Wi-Fi du bureau.
--
-- ⚠️ CE QUE CE N'EST PAS
--
--   Ce n'est PAS une preuve. Deux appareils derrière la même box ont la même
--   adresse publique. Un téléphone en 4G change d'adresse. Une adresse peut
--   être partagée par tout un bureau. C'est un INDICE, le meilleur qu'on
--   puisse obtenir sans toucher au client, et il est présenté comme tel.
--
--   Elle ne décide de rien : elle CLASSE. L'administrateur voit en haut de
--   liste l'appareil qui était sur le même réseau que la borne, et il
--   confirme. Le serveur n'écrit jamais un lien tout seul.
--
-- ⚠️ DONNÉES PERSONNELLES
--
--   On ne stocke que des empreintes SHA-256 tronquées, jamais l'adresse en
--   clair, et on purge au-delà de 30 jours. Une adresse IP est une donnée
--   personnelle : la conserver en clair dans une table de pointage n'est ni
--   nécessaire ni acceptable.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. L'EMPREINTE RÉSEAU D'UNE BORNE ─────────────────────────────────────
alter table public.pointage_bornes
  add column if not exists empreinte_reseau text,
  add column if not exists reseau_vu_le timestamptz;

comment on column public.pointage_bornes.empreinte_reseau is
  'SHA-256 tronqué de l''adresse réseau d''où la borne s''est authentifiée pour la dernière fois. Indice de rapprochement, jamais une preuve. Purge à 30 jours.';

-- ─── 2. L'EMPREINTE RÉSEAU D'UN APPAREIL ───────────────────────────────────
alter table public.mobile_devices
  add column if not exists empreinte_reseau text,
  add column if not exists reseau_vu_le timestamptz;

comment on column public.mobile_devices.empreinte_reseau is
  'SHA-256 tronqué de l''adresse réseau d''où cet appareil a pointé pour la dernière fois. Sert à rapprocher une tablette de sa borne : indice, pas preuve.';

-- ─── 3. CAPTURER L'ADRESSE, SANS LA GARDER ─────────────────────────────────
create or replace function public.encheck_empreinte_reseau(p_entete text)
returns text
language sql
immutable
set search_path = ''
as $$
  --  `x-forwarded-for` peut contenir une chaîne de proxies : le premier est
  --  le client. On hache, on tronque, et on ne rend jamais l'adresse.
  select encode(
           sha256(convert_to(
             split_part(coalesce(p_entete, ''), ',', 1),
             'UTF8')),
           'hex')::text;
$$;

comment on function public.encheck_empreinte_reseau(text) is
  'Empreinte SHA-256 tronquée d''une adresse réseau. On ne conserve jamais l''adresse en clair.';

-- ─── 4. LA BORNE NOTE SON RÉSEAU EN S'AUTHENTIFIANT ────────────────────────
--  ⚠️ La signature ne change pas : c'est le même appel que la PWA fait
--  depuis toujours. On ajoute une écriture, pas un paramètre.
create or replace function public.encheck_borne_authentifier(
  p_device_id text,
  p_secret text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.pointage_bornes%rowtype;
  token text;
  expiry timestamptz;
  v_entete text;
  v_empreinte text;
begin
  if p_device_id is null or length(p_device_id) > 128
     or p_secret is null or length(p_secret) <> 68 then
    return jsonb_build_object('ok', false, 'raison', 'appareil_inconnu');
  end if;

  select * into b from public.pointage_bornes
   where device_id = p_device_id for update;

  if not found
     or b.secret_hash is distinct from encode(sha256(convert_to(p_secret, 'UTF8')), 'hex') then
    return jsonb_build_object('ok', false, 'raison', 'appareil_inconnu');
  end if;

  if b.revoque_le is not null then
    return jsonb_build_object('ok', false, 'raison', 'appareil_revoque');
  end if;

  if b.expire_le <= now() then
    return jsonb_build_object('ok', false, 'raison', 'appareil_expire');
  end if;

  if not exists (select 1 from public.enterprises
                  where id = b.enterprise_id and is_active is true) then
    return jsonb_build_object('ok', false, 'raison', 'entreprise_inactive');
  end if;

  --  ⚠️ L'INDICE. On ne l'écrit que s'il change : pas de churn inutile.
  v_entete := coalesce(
    nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for',
    nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-real-ip'
  );
  if v_entete is not null and btrim(split_part(v_entete, ',', 1)) <> '' then
    v_empreinte := public.encheck_empreinte_reseau(v_entete);
    if v_empreinte is distinct from b.empreinte_reseau then
      update public.pointage_bornes
         set empreinte_reseau = v_empreinte,
             reseau_vu_le = now()
       where id = b.id;
    else
      update public.pointage_bornes
         set reseau_vu_le = now()
       where id = b.id;
    end if;
  end if;

  expiry := least(b.expire_le, now() + interval '24 hours');
  token := 'bk1_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  update public.pointage_borne_sessions
     set revoque_le = coalesce(revoque_le, now())
   where borne_id = b.id;

  insert into public.pointage_borne_sessions(jeton_hash, borne_id, expire_le)
  values (encode(sha256(convert_to(token, 'UTF8')), 'hex'), b.id, expiry);

  delete from public.pointage_borne_sessions
   where borne_id = b.id and expire_le < now() - interval '7 days';

  return jsonb_build_object(
    'ok', true,
    'jeton_borne', token,
    'enterprise_id', b.enterprise_id,
    'expire_le', expiry);
end
$$;

comment on function public.encheck_borne_authentifier(text, text) is
  'Authentifie une borne et retient l''empreinte de son réseau — un indice pour la rattacher à son appareil, jamais une preuve. Aucune adresse en clair n''est conservée.';

-- ─── 5. LE POINTAGE NOTE SON RÉSEAU ────────────────────────────────────────
--  Même principe : un déclencheur, pas une réécriture d'`encheck_punch`.
create or replace function public.encheck_pointage_note_reseau()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entete text;
begin
  if new.device_id is null or btrim(new.device_id) = '' then
    return new;
  end if;

  v_entete := coalesce(
    nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for',
    nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-real-ip'
  );
  if v_entete is null or btrim(split_part(v_entete, ',', 1)) = '' then
    return new;
  end if;

  insert into public.mobile_devices (device_id, enterprise_id, empreinte_reseau, reseau_vu_le)
  values (new.device_id, new.enterprise_id,
          public.encheck_empreinte_reseau(v_entete), now())
  on conflict (device_id) do update
    set empreinte_reseau = excluded.empreinte_reseau,
        reseau_vu_le     = now();

  return new;
end
$$;

drop trigger if exists attendances_note_reseau on public.attendances;
create trigger attendances_note_reseau
  after insert on public.attendances
  for each row
  execute function public.encheck_pointage_note_reseau();

comment on function public.encheck_pointage_note_reseau() is
  'Note l''empreinte du réseau d''où un appareil pointe. Permet de rapprocher une tablette de sa borne sans lui demander son identifiant.';

-- ─── 6. LES CANDIDATS, CLASSÉS PAR RÉSEAU ──────────────────────────────────
--  On ne prétend toujours rien : on met en tête ce qui était sur le même
--  réseau que la borne, et on le DIT dans un champ à part.
create or replace function public.encheck_borne_appareils_candidats(p_borne_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ent      uuid;
  v_reseau   text;
  v_reseau_le timestamptz;
begin
  perform public.encheck_borne_admin_guard();

  select b.enterprise_id, b.empreinte_reseau, b.reseau_vu_le
    into v_ent, v_reseau, v_reseau_le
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
             'deja_lie_a', (
               select b.device_id from public.pointage_bornes b
                where b.device_alias = ap.device_id
                  and b.id <> p_borne_id
                limit 1),
             --  ⚠️ MÊME RÉSEAU — UN INDICE, PAS UNE PREUVE. Deux appareils
             --  derrière la même box ont la même adresse publique. On le
             --  dit au client pour qu'il l'écrive comme un indice.
             'meme_reseau', (
               v_reseau is not null
               and exists (
                 select 1 from public.mobile_devices d
                  where d.device_id = ap.device_id
                    and d.empreinte_reseau = v_reseau)),
             'observation', 'appareil ayant pointé ou ouvert une session'
           ) order by
             (exists (select 1 from public.pointage_bornes b
                       where b.device_alias = ap.device_id
                         and b.id <> p_borne_id)),
             (v_reseau is not null and exists (
                select 1 from public.mobile_devices d
                 where d.device_id = ap.device_id
                   and d.empreinte_reseau = v_reseau)) desc,
             (select max(a.check_time) from public.attendances a
               where a.device_id = ap.device_id) desc nulls last,
             ap.device_id), '[]')
      from appareils ap
     limit 12),
    --  L'âge de l'indice : une empreinte vieille d'un mois ne vaut pas
    --  celle d'hier. On le rend pour que l'écran puisse le dire.
    'reseau_vu_le', v_reseau_le);
end
$$;

comment on function public.encheck_borne_appareils_candidats(uuid) is
  'Les appareils ayant réellement pointé, celui du même réseau que la borne en tête. Indice de rapprochement, jamais une preuve : la fonction classe, elle ne conclut pas.';

-- ─── 7. PURGE — ON NE GARDE PAS LES EMPREINTES INDÉFINIMENT ────────────────
update public.pointage_bornes
   set empreinte_reseau = null, reseau_vu_le = null
 where reseau_vu_le is not null and reseau_vu_le < now() - interval '30 days';

update public.mobile_devices
   set empreinte_reseau = null, reseau_vu_le = null
 where reseau_vu_le is not null and reseau_vu_le < now() - interval '30 days';

-- ─── 8. LES DROITS ─────────────────────────────────────────────────────────
revoke all on function public.encheck_empreinte_reseau(text) from public;
revoke execute on function public.encheck_empreinte_reseau(text) from anon;
revoke all on function public.encheck_pointage_note_reseau() from public;
revoke all on function public.encheck_borne_appareils_candidats(uuid) from public;
revoke execute on function public.encheck_borne_appareils_candidats(uuid) from anon;

grant execute on function public.encheck_borne_appareils_candidats(uuid)
  to authenticated, service_role;
