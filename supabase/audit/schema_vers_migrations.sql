-- ═══════════════════════════════════════════════════════════════════════════
-- 🧾 GÉNÉRER LE DDL MANQUANT DEPUIS LA PRODUCTION — sans `pg_dump`
--
-- LE PROBLÈME QUE CE FICHIER RÉSOUT, MESURÉ
-- ────────────────────────────────────────────────────────────────────────────
--   Tables dans `public` en production ................ 129
--   Tables créées par les migrations du dépôt .........  38
--   **Tables absentes du dépôt ........................  91**
--
--   Colonnes ................. 1654       Clés étrangères ...... 165
--   Politiques RLS ........... 949        Index ................ 403
--   Déclencheurs .............  73        Séquences ............  11
--   Vues .....................   2        Fonctions ............ 322
--
-- Un environnement neuf ne peut pas être reconstruit : il aurait 38 tables
-- sur 129, et les 322 fonctions du produit (dont `encheck_punch`,
-- `encheck_regle_ecrire`…) n'y seraient pas.
--
-- POURQUOI PAS `pg_dump`
-- ────────────────────────────────────────────────────────────────────────────
-- Mesuré : la connexion directe depuis cet environnement est bloquée
-- (`Network is unreachable` sur le port 5432), `pg_dump` et `psql` ne sont pas
-- installés, et le connecteur Supabase n'expose qu'un exécuteur SQL. Il reste
-- donc une voie : **demander à PostgreSQL de décrire sa propre structure**,
-- ce qui est exactement ce que fait `pg_dump` en interne.
--
-- CE QUE CE FICHIER FAIT
-- ────────────────────────────────────────────────────────────────────────────-- Deux choses, et la seconde est la plus importante :
--
--   1. `audit_schema_ecart()` — un TABLEAU DE BORD. Combien d'objets de chaque
--      famille restent sans migration ? Il répond à « où en est-on ? » sans
--      produire de SQL.
--
--   2. `ddl_objet(schema, nom)` — LE DDL D'UN OBJET, colonne par colonne,
--      contrainte par contrainte, défaut par défaut, tel que la base le
--      connaît. C'est la brique qui permet de reconstruire, table par table,
--      sans deviner.
--
-- ⚠️ CE QUE CETTE APPROCHE NE COUVRE PAS — et je le dis plutôt que de le taire
-- ────────────────────────────────────────────────────────────────────────────--   • le CORPS des 322 fonctions : énorme, et déjà largement commenté dans
--     les migrations existantes ;
--   • les GRANTS précis sur chaque objet (les politiques, oui) ;
--   • les données elles-mêmes (10 Mo) : ce n'est pas du schéma.
--
--   Ce fichier est donc un OUTIL DE LECTURE, pas une migration. Il ne modifie
--   rien. Il s'exécute sans risque sur la production.
--
-- ⚠️ COMMENT S'EN SERVIR
-- ────────────────────────────────────────────────────────────────────────────--   --  état des lieux
--   select * from public.audit_schema_ecart();
--
--   --  le DDL d'une table manquante
--   select public.ddl_objet('public', 'overtime_settings');
--
--   --  l'écart, table par table
--   select c.relname, public.ddl_objet('public', c.relname) is not null as ddl_disponible
--     from pg_class c
--     join pg_namespace n on n.oid = c.relnamespace
--    where n.nspname = 'public' and c.relkind = 'r'
--    order by c.relname;
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- 1. LE TABLEAU DE BORD
--     Une ligne par famille d'objet, avec ce qui est couvert par le dépôt et
--     ce qui ne l'est pas. Les noms de tables connues du dépôt sont listés en
--     dur : c'est la seule information que PostgreSQL ne peut pas deviner —
--     il ne sait pas ce que contient un dépôt Git.
-- ───────────────────────────────────────────────────────────────────────────
create or replace function public.audit_schema_ecart()
returns table (
  famille      text,
  total        bigint,
  dans_depot   bigint,
  absent       bigint,
  exemples     text
)
language sql
stable
set search_path = pg_catalog, public
as $$
with depot(t) as (values
  ('absence_motifs'), ('admin_account_archives'), ('admin_account_events'),
  ('admin_account_preferences'), ('admin_invitations'), ('admin_mfa_policy_config'),
  ('admin_mfa_recoveries_v2'), ('admin_mfa_recovery_jobs'), ('admin_mfa_requirements'),
  ('admin_password_requirements'), ('admin_permission_bindings'),
  ('admin_permission_public_rpc_reviews'), ('admin_permission_roles'),
  ('admin_permission_rpc_reviews'), ('admin_permission_settings'),
  ('admin_retirement_requests'), ('admin_session_observations'),
  ('admin_session_revocations'), ('admin_support_delegations'),
  ('encheck_ai_explanation_quota'), ('encheck_ai_test_quota'),
  ('encheck_carte_fonctions'), ('encheck_clotures_estimees'), ('encheck_email_logs'),
  ('encheck_informations_regle'), ('encheck_pauses'), ('encheck_pipeline_runs'),
  ('encheck_pointages_journal'), ('encheck_reglages_pointage'),
  ('encheck_regles_temps_travail'), ('pointage_borne_events'),
  ('pointage_borne_sessions'), ('pointage_bornes'), ('pointage_photo_tickets'),
  ('pointage_profile_contract'), ('radar_signal_config'), ('radar_signals'),
  ('radar_user_preferences')
),
tables as (
  select c.relname as nom, (d.t is not null) as couvert
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    left join depot d on d.t = c.relname
   where n.nspname = 'public' and c.relkind = 'r'
),
reste as (
  select c.relname as nom from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and not exists (select 1 from depot d where d.t = c.relname)
)
select 'tables', count(*), count(*) filter (where couvert), count(*) filter (where not couvert),
       (select string_agg(r.nom, ', ' order by r.nom)
          from (select rr.nom from reste rr order by rr.nom limit 5) r)
  from tables
union all
select 'colonnes', count(*), null::bigint, null::bigint, null
  from information_schema.columns where table_schema = 'public'
union all
select 'cles_etrangeres', count(*), null, null, null
  from pg_constraint k
  join pg_class c on c.oid = k.conrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and k.contype = 'f'
union all
select 'politiques_rls', count(*), null, null, null
  from pg_policies where schemaname = 'public'
union all
select 'index', count(*), null, null, null
  from pg_indexes where schemaname = 'public'
union all
select 'declencheurs', count(*), null, null, null
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and not t.tgisinternal
union all
select 'sequences', count(*), null, null, null
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'S'
union all
select 'vues', count(*), null, null, null
  from information_schema.views where table_schema = 'public'
union all
select 'fonctions', count(*), null, null, null
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prokind = 'f';
$$;

comment on function public.audit_schema_ecart() is
  'Tableau de bord de l''ecart entre la production et les migrations du depot. Lecture seule.';


-- ───────────────────────────────────────────────────────────────────────────
-- 2. LE DDL D'UN OBJET
--     Reconstitue `create table`, colonne par colonne, avec types, NOT NULL et
--     défauts ; puis les contraintes ; puis les index ; puis les politiques RLS.
--
--     ⚠️ Le résultat est du texte : il se relit, se corrige, et ne s'exécute
--     jamais tout seul. C'est volontaire — un DDL généré qu'on applique sans le
--     lire est un DDL qu'on ne comprend pas.
-- ───────────────────────────────────────────────────────────────────────────
create or replace function public.ddl_objet(p_schema text, p_nom text)
returns text
language plpgsql
stable
set search_path = pg_catalog, public
as $$
declare
  v_oid oid;
  v_sql text;
  v_cols text;
  v_cons text;
  v_idx  text;
  v_pol  text;
begin
  v_oid := to_regclass(format('%I.%I', p_schema, p_nom));
  if v_oid is null then
    return null;
  end if;

  --  ── colonnes ────────────────────────────────────────────────────────────
  select string_agg(
           format('  %I %s%s%s',
                  a.attname,
                  format_type(a.atttypid, a.atttypmod),
                  case when a.attnotnull then ' NOT NULL' else '' end,
                  case when d.adbin is not null
                       then ' DEFAULT ' || pg_get_expr(d.adbin, d.adrelid)
                       else '' end),
           E',\n' order by a.attnum)
    into v_cols
    from pg_attribute a
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attrelid = v_oid and a.attnum > 0 and not a.attisdropped;

  v_sql := format('CREATE TABLE IF NOT EXISTS %I.%I (%s' || E'\n);', p_schema, p_nom, E'\n' || v_cols);

  --  ── contraintes (clé primaire, unicité, clés étrangères, vérifications) ──
  --  ⚠️ On exclut `contype = 'n'` (NOT NULL) : depuis PostgreSQL 12, ce sont
  --  des contraintes a part entiere, et `ALTER TABLE ... ADD CONSTRAINT ...
  --  NOT NULL nom` N'EST PAS une syntaxe valide en dehors d'un `ALTER COLUMN`.
  --  Les NOT NULL sont deja portes par la definition de colonne ci-dessus.
  select string_agg(format('ALTER TABLE %I.%I ADD CONSTRAINT %I %s;',
                           p_schema, p_nom, k.conname, pg_get_constraintdef(k.oid)),
                    E'\n'
                    --  ⚠️ ORDRE CRITIQUE : p(rIMARY) et u(nique) d'abord,
                    --  puis c(heck), puis f(oreign). Une cle etrangere vers
                    --  cette meme table DOIT trouver sa cle primaire deja
                    --  posee — sinon « there is no unique constraint
                    --  matching given keys ». C'est le test d'aller-retour
                    --  qui l'a montre, pas la relecture.
                    order by case k.contype
                               when 'p' then 1 when 'u' then 2
                               when 'c' then 3 when 'f' then 4 else 5 end,
                             k.conname)
    into v_cons
    from pg_constraint k
   where k.conrelid = v_oid
     and k.contype <> 'n';

  --  ── index non portés par une contrainte ─────────────────────────────────
  select string_agg(i.indexdef || ';', E'\n')
    into v_idx
    from pg_indexes i
   where i.schemaname = p_schema
     and i.tablename  = p_nom
     and not exists (
       select 1 from pg_constraint k
        where k.conrelid = v_oid
          and k.conname  = i.indexname
     );

  --  ── politiques RLS ──────────────────────────────────────────────────────
  select string_agg(
           format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s;',
                  p.policyname, p.schemaname, p.tablename, p.permissive, p.cmd,
                  array_to_string(p.roles, ', '),
                  case when p.qual       is not null then ' USING (' || p.qual || ')' else '' end,
                  case when p.with_check is not null then ' WITH CHECK (' || p.with_check || ')' else '' end),
           E'\n' order by p.policyname)
    into v_pol
    from pg_policies p
   where p.schemaname = p_schema and p.tablename = p_nom;

  return v_sql
      || coalesce(E'\n\n-- CONTRAINTES\n' || v_cons, '')
      || coalesce(E'\n\n-- INDEX\n' || v_idx, '')
      || case when v_pol is not null
              then E'\n\n-- RLS\nALTER TABLE ' || format('%I.%I', p_schema, p_nom)
                   || E' ENABLE ROW LEVEL SECURITY;\n' || v_pol
              else ''
         end;
end
$$;

comment on function public.ddl_objet(text, text) is
  'Reconstitue le DDL d''une table (colonnes, contraintes, index, politiques RLS) depuis le catalogue. Lecture seule, ne s''execute jamais seule.';
