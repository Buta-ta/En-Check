-- ═══════════════════════════════════════════════════════════════════════════
-- 🔍 capture_schema.sql — LA MÉMOIRE DE SECOURS DU SCHÉMA
--
-- LE PROBLÈME
-- ────────────────────────────────────────────────────────────────────────────
--   61 tables sont interrogées par le code web et ne sont créées par AUCUNE
--   migration. Parmi elles : employees, enterprises, attendances, payroll_slips,
--   absences, tasks, audit_logs, geofences...
--
--   Si le projet Supabase disparaît ce soir, il reste le code — et aucune table
--   qu'il interroge. Il n'existe aujourd'hui aucune sauvegarde du schéma.
--
-- POURQUOI PAS pg_dump
-- ────────────────────────────────────────────────────────────────────────────--   La connexion directe est bloquée (Network is unreachable sur 5432), et ni
--   pg_dump ni psql ne sont installés. Le connecteur Supabase n'expose qu'un
--   exécuteur SQL.
--
-- CE QUE CE FICHIER FAIT
-- ────────────────────────────────────────────────────────────────────────────
--   Il DEMANDE À POSTGRESQL DE DÉCRIRE SA PROPRE STRUCTURE, et rend un unique
--   document texte — un « instantané » de schéma.
--
--     select public.capture_schema()            -- le document complet
--     select public.capture_schema(10)          -- ou par tranches de 10 tables
--
--   Puis on assemble les tranches à la main (voir le commentaire à la fin).
--
-- ⚠️ LECTURE SEULE ABSOLUE. Ces fonctions ne créent, ne modifient et ne
--    suppriment RIEN. Elles lisent le catalogue système et rendent du texte.
--    Elles se suppriment d'un `drop function`, sans aucune trace.
--
-- CE QUE LA CAPTURE CONTIENT
-- ────────────────────────────────────────────────────────────────────────────
--   • chaque table : colonnes (type, taille, NOT NULL, défaut), contraintes
--     (clé primaire, unicité, clé étrangère, vérifications), index ;
--   • les politiques RLS de chaque table, avec leur commande et leur expression ;
--   • les vues, les séquences ;
--   • la liste des fonctions (nom, arguments, carrosserie) — SANS leur code.
--
-- ⚠️ CE QU'ELLE NE CONTIENT PAS, ET QUI COMPTE
--   • le CORPS des fonctions (le texte interne des 322 fonctions) ;
--   • les GRANT précis par objet, par rôle ;
--   • les données elles-mêmes.
--   C'est une capture de STRUCTURE, pas une sauvegarde complète. Elle permet de
--   reconstruire les tables vides — pas de retrouver vos données.
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
-- 0. LA LISTE DES TABLES À CAPTURER
--
--    L'ordre compte : une clé étrangère exige que la table parente existe.
--    On ne peut pas simplement trier par nom. On trie donc par une estimation
--    de dépendance : priorité basse (0) pour une table qui ne dépend de
--    PERSONNE, priorité haute pour une table qui dépend de beaucoup.
--
--    Les dépendances CYCLIQUES (A dépend de B, B dépend de A) sont comptées
--    et signalées : aucune capture automatique ne peut les ordonner seule, il
--    faut poser la clé étrangère après coup par ALTER TABLE.
-- ───────────────────────────────────────────────────────────────────────────
create or replace function public.capture_plan()
returns table (
  ordre         bigint,
  table_nom     text,
  depend_de     int,
  est_dependance int
)
language sql
stable
set search_path = pg_catalog, public
as $$
  with t as (
    select c.oid, c.relname::text as nom
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
  ),
  deps as (
    select k.conrelid as enfant, k.confrelid as parent
      from pg_constraint k
     where k.contype = 'f'
       and k.conrelid <> k.confrelid
       and k.conrelid in (select oid from t)
       and k.confrelid in (select oid from t)
  )
  select (row_number() over (
            order by coalesce(dd.n, 0), t.nom
          ))::bigint                          as ordre,
         t.nom                                as table_nom,
         coalesce(dd.n, 0)::int               as depend_de,
         (select count(*)::int from deps x where x.parent = t.oid) as est_dependance
    from t
    left join (select enfant, count(*)::int as n from deps group by enfant) dd
           on dd.enfant = t.oid
   order by 1;
$$;

comment on function public.capture_plan() is
  'Liste les tables de public dans un ordre ou une cle etrangere ne peut pas manquer son parent. Lecture seule.';


-- ───────────────────────────────────────────────────────────────────────────
-- 1. LA CAPTURE D'UNE TABLE
--    Rend le DDL d'une seule table, plus ses politiques RLS séparément.
-- ───────────────────────────────────────────────────────────────────────────
create or replace function public.capture_table(p_nom text)
returns text
language plpgsql
stable
set search_path = pg_catalog, public
as $$
declare
  v_oid   oid;
  v_ddl   text;
  v_cons  text;
  v_idx   text;
  v_rls   text;
  v_pol   text;
  v_out   text;
begin
  --  ⚠️ CORRECTIF TROUVÉ PAR LE TEST : `pg_get_constraintdef` et `pg_get_expr`
  --  OMETTENT le préfixe de schéma quand l'objet est visible dans le
  --  `search_path`. Avec `search_path = public`, une clé étrangère sort en
  --  `REFERENCES employes(id)` — sans `public.`. La capture devenait alors
  --  dépendante du contexte, donc non rejouable ailleurs. Mesuré :
  --      search_path = public          -> REFERENCES employes(id)
  --      search_path = pg_catalog      -> REFERENCES public.employes(id)
  --  On force donc un search_path VIDE de public : tout sort qualifié.
  --  `is_local = true` : l'effet ne dure que le temps de l'appel.
  perform set_config('search_path', 'pg_catalog', true);

  v_oid := to_regclass(format('public.%I', p_nom));
  if v_oid is null then
    return format('-- ABSENTE : la table public.%I n''existe pas', p_nom);
  end if;

  --  COLONNES + CLAUSE TABLE
  select format(
           E'create table if not exists public.%I (\n%s\n);',
           p_nom,
           string_agg(
             E'  ' || format(
                      '%I %s%s%s',
                      a.attname,
                      format_type(a.atttypid, a.atttypmod),
                      case when a.attnotnull then ' not null' else '' end,
                      case when d.adbin is not null
                           then ' default ' || pg_get_expr(d.adbin, d.adrelid)
                           else '' end),
             E',\n' order by a.attnum))
    into v_ddl
    from pg_attribute a
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attrelid = v_oid
     and a.attnum > 0
     and not a.attisdropped;

  --  CONTRAINTES
  --  ⚠️ ORDRE CRITIQUE : p(rimaire) et u(nique) d'abord, puis c(heck),
  --  puis f(oreign). Une clé étrangère vers une AUTRE table doit trouver sa
  --  cible déjà créée ; une clé étrangère réflexive doit trouver sa propre clé
  --  primaire. Sans cet ordre : « there is no unique constraint matching
  --  given keys ». Ce n'est pas théorique — c'est un bug que le test
  --  d'aller-retour a trouvé dans une version précédente de cet outil.
  --
  --  ⚠️ NOT NULL est, depuis PG 12, une CONTRAINTE (contype='n') rendue par
  --  pg_get_constraintdef comme « NOT NULL id » — syntaxe INVALIDE dans un
  --  ADD CONSTRAINT. Elle est déjà portée par la définition de colonne :
  --  on l'exclut.
  select string_agg(
           format('alter table only public.%I add constraint %I %s;',
                  p_nom, k.conname, pg_get_constraintdef(k.oid)),
           E'\n' order by case k.contype
                           when 'p' then 1 when 'u' then 2
                           when 'c' then 3 when 'f' then 4 else 5 end,
                         k.conname)
    into v_cons
    from pg_constraint k
   where k.conrelid = v_oid
     and k.contype <> 'n';

  --  INDEX (hors ceux qui portent déjà une contrainte : ils seraient créés
  --  deux fois et le second échouerait)
  select string_agg(indexdef || ';', E'\n')
    into v_idx
    from pg_indexes
   where schemaname = 'public'
     and tablename = p_nom
     and indexname not in (select conname from pg_constraint where conrelid = v_oid);

  --  RLS — l'activation ET la force
  select format(E'\nalter table public.%I %s row level security;',
                p_nom,
                case when c.relforcerowsecurity
                     then 'force' else 'enable' end)
    into v_rls
    from pg_class c
   where c.oid = v_oid;

  --  POLITIQUES
  select string_agg(
           format(E'create policy %I on public.%I as %s for %s to %s%s;',
                  p.polname, p_nom,
                  case when p.polpermissive then 'permissive' else 'restrictive' end,
                  case p.polcmd
                    when 'r' then 'select' when 'a' then 'insert'
                    when 'w' then 'update' when 'd' then 'delete'
                    else 'all' end,
                  coalesce(
                    (select string_agg(
                              case when r = 0 then 'public'
                                   else pg_get_userbyid(r) end, ', ')
                       from unnest(p.polroles) as r),
                    'public'),
                  coalesce(' using (' || pg_get_expr(p.polqual, p.polrelid) || ')', '')
                  || coalesce(' with check (' || pg_get_expr(p.polwithcheck, p.polrelid) || ')', '')),
           E'\n' order by p.polname)
    into v_pol
    from pg_policy p
   where p.polrelid = v_oid;

  v_out := format(E'\n-- ══ TABLE public.%s ══', p_nom)
        || E'\n' || coalesce(v_ddl, '')
        || E'\n' || coalesce(v_cons, '')
        || E'\n' || coalesce(v_idx, '')
        || E'\n' || coalesce(v_rls, '')
        --  🐛 CORRECTIF : sans le `case when v_pol is not null`, un
        --  `coalesce(v_pol, '')` concaténé à un E'\n' littéral produisait une
        --  ligne vide contenant un antislash-n visible. Trouvé par le test.
        || case when v_pol is not null then E'\n' || v_pol else '' end;

  return v_out;
end;
$$;

comment on function public.capture_table(text) is
  'Rend le DDL reconstruit d''une table de public : colonnes, contraintes, index, politiques RLS. Lecture seule.';


-- ───────────────────────────────────────────────────────────────────────────
-- 2. LA CAPTURE GLOBALE, PAR TRANCHES
--    Un seul appel de 61 tables rendrait un texte trop long pour être relu.
--    On découpe : on peut demander les tables 1 à 10, 11 à 20, etc.
-- ───────────────────────────────────────────────────────────────────────────
create or replace function public.capture_schema(
  p_debut int default 1,
  p_fin   int default 1000
)
returns text
language plpgsql
stable
set search_path = pg_catalog, public
as $$
declare
  r     record;
  v_out text := '';
begin
  --  Même raison que dans capture_table : sans cela, les vues ressortiraient
  --  avec des noms de tables non qualifiés.
  perform set_config('search_path', 'pg_catalog', true);

  v_out := format(E'-- capture_schema : tables %s a %s\n', p_debut, p_fin);

  --  ⚠️ LES SÉQUENCES D'ABORD. Trouvé par le test d'aller-retour : une colonne
  --  `bigserial` porte le défaut `nextval('employes_id_seq'::regclass)`. Si la
  --  séquence n'existe pas encore, le `create table` échoue avec
  --  « relation "employes_id_seq" does not exist ». Elle doit donc être créée
  --  avant la table, pas après.
  for r in
    select c.relname as nom from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'S'
     order by c.relname
  loop
    v_out := v_out || format('create sequence if not exists public.%I;', r.nom)
                     || E'\n';
  end loop;

  for r in
    select * from public.capture_plan()
     where ordre between p_debut and p_fin
     order by ordre
  loop
    v_out := v_out || public.capture_table(r.table_nom);
  end loop;

  --  LES VUES
  for r in
    select table_name as nom from information_schema.views
     where table_schema = 'public' order by table_name
  loop
    v_out := v_out || E'\n'
      || coalesce((select 'create or replace view public.' || quote_ident(r.nom)
                          || ' as ' || pg_get_viewdef(format('public.%I', r.nom)::regclass, true) || ';'
                     from (select 1) x), '');
  end loop;

  --  LES FONCTIONS — NOM ET SIGNATURE SEULEMENT.
  --  ⚠️ Le corps n'est PAS inclus : décision assumée. Il exigerait de gérer
  --  les droits d'écriture sur pg_proc, et un corps recopié sans son contexte
  --  donne une fausse impression de sauvegarde.
  for r in
    select p.oid, p.proname, pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f'
     order by p.proname
  loop
    v_out := v_out || E'\n' || format('-- fonction : public.%I(%s)  [corps NON capture]',
                                      r.proname, r.args);
  end loop;

  return v_out;
end;
$$;

comment on function public.capture_schema(int, int) is
  'Rend un instantane texte du schema public par tranches de tables. Lecture seule.';
