-- ═══════════════════════════════════════════════════════════════════════════
-- 🔒 DEUX TABLES QUE J'AI CRÉÉES HIER ÉTAIENT OUVERTES À TOUT LE MONDE
--
-- LA MESURE, 10 DÉCEMBRE 2026, avant d'écrire le moindre écran de groupe :
--
--   select relrowsecurity, has_table_privilege('anon', …, 'INSERT')
--     from pg_class where relname in ('encheck_groupes',
--                                     'encheck_pays_config_versions');
--
--   encheck_groupes              RLS = false   anon SELECT = true  anon INSERT = true
--   encheck_pays_config_versions RLS = false   anon SELECT = true  anon INSERT = true
--
--   « anon », c'est la clé publique embarquée dans le navigateur. Elle ne
--   prouve rien : elle est lisible par quiconque ouvre les outils de
--   développement du site. Depuis un poste quelconque, sans compte, on
--   pouvait donc :
--
--     · créer un groupe de sociétés, le renommer, le désactiver ;
--     · INSÉRER une version de configuration pays — c'est-à-dire écrire un
--       barème d'impôt qui n'a jamais été voté, et le faire résoudre comme
--       « la loi en vigueur au 1er janvier » par un simple effective_date
--       antidaté.
--
--   Le second point est le plus grave. Toute la valeur du versionnage
--   (« ce qui s'appliquait en mars ») repose sur le fait qu'une version est
--   une DONNÉE DE RÉFÉRENCE, écrite par l'éditeur. Une table que le premier
--   venu peut compléter ne prouve rien : elle donne l'illusion de la preuve.
--
-- UN DÉFAUT QUI N'ÉTAIT PAS DANS LE CODE, MAIS DANS SON ABSENCE
-- ─────────────────────────────────────────────────────────────────────────
--   Les deux migrations créaient des tables sans `enable row level security`.
--   Sur Supabase, une table sans RLS n'est PAS fermée : elle est ouverte à
--   tous les rôles qui ont le privilège par défaut sur le schéma public.
--   L'oubli est silencieux — rien ne casse, aucun test ne rougit, et l'écran
--   fonctionne parfaitement. C'est précisément pour cela qu'il faut le
--   mesurer au lieu de le supposer.
--
-- ─── CE QUE CETTE MIGRATION FAIT ─────────────────────────────────────────
--
--   ① `encheck_groupes` : RLS activée.
--        · LECTURE : un administrateur voit les groupes dont il administre
--          AU MOINS UNE société (sinon il ne pourrait pas nommer le sien).
--        · ÉCRITURE : aucune politique pour `anon`. Création et modification
--          passent par deux fonctions SECURITY DEFINER qui vérifient le rôle.
--   ② `encheck_pays_config_versions` : RLS activée.
--        · LECTURE : tout utilisateur CONNECTÉ peut lire le référentiel
--          (les taux sont publics, c'est la loi) — mais `anon` ne lit plus.
--        · ÉCRITURE : AUCUNE politique, pour personne. Une version pays ne
--          s'écrit que par une migration, c'est-à-dire par l'éditeur. C'est
--          la seule façon que « la version 1.0 du Bénin » veuille dire
--          quelque chose.
--   ③ Enfin, la trace de version dans le bulletin : `encheck_config_utilisee`
--      garde, à côté de l'instantané, la RÉFÉRENCE (pays, version, date
--      d'effet, identifiant de la version). L'instantané prouve les chiffres ;
--      la référence nomme la règle. Sans elle, on sait ce qu'on a appliqué,
--      pas de quelle version ça venait.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. LES GROUPES ───────────────────────────────────────────────────────

alter table public.encheck_groupes enable row level security;

drop policy if exists encheck_groupes_lecture on public.encheck_groupes;

--  ⚠️ « au moins une société du groupe » et non « super_admin seulement » :
--     un administrateur qui crée un groupe n'est pas forcément super_admin,
--     et il doit pouvoir le relire. La fonction de synthèse, elle, exige
--     TOUTES les sociétés — les deux règles ne se contredisent pas : voir le
--     nom d'un groupe n'est pas voir les salaires qu'il contient.
create policy encheck_groupes_lecture on public.encheck_groupes
  for select to authenticated
  using (
    exists (
      select 1
        from public.enterprises e
       where e.groupe_id = encheck_groupes.id
         and coalesce(public.admin_has_access_to_enterprise(e.id), false)
    )
    --  Un groupe encore vide reste lisible par celui qui l'a créé.
    or coalesce(public.current_admin_id(), '00000000-0000-0000-0000-000000000000'::uuid)
       = encheck_groupes.cree_par
  );

--  Aucune politique d'écriture : on ne peut écrire que par les fonctions
--  ci-dessous, qui disent en français pourquoi elles refusent.
revoke insert, update, delete on public.encheck_groupes from anon, authenticated;

--  ⚠️ UNE POLITIQUE RLS NE RETIRE PAS UN PRIVILÈGE DE TABLE : ELLE FILTRE
--     LES LIGNES d'un rôle qui l'a déjà. Sur Supabase, `anon` a le SELECT par
--     défaut. On le lui retire explicitement, sinon `anon` continue de lire
--     — RLS ou pas.
revoke select on public.encheck_groupes from anon;

--  ⚠️ UNE POLITIQUE RLS NE DONNE PAS LE PRIVILÈGE : ELLE LE RESTREINT.
--     Sans le GRANT ci-dessous, `authenticated` ne pourrait pas lire du tout,
--     et la politique ne servirait à rien. Sur Supabase, un privilège par
--     défaut existe souvent — mais il dépend d'un réglage de projet qu'on ne
--     maîtrise pas depuis une migration. On l'écrit donc explicitement.
grant select on public.encheck_groupes to authenticated;

-- ─── 2. LES VERSIONS DE CONFIGURATION PAYS ────────────────────────────────

alter table public.encheck_pays_config_versions enable row level security;

drop policy if exists encheck_pays_versions_lecture on public.encheck_pays_config_versions;

--  ⚠️ LECTURE : réservée aux utilisateurs CONNECTÉS. `anon` perd l'accès.
--     Un barème d'impôt n'est pas un secret (c'est la loi), mais il n'a
--     aucune raison d'être servi à une session non authentifiée : c'est une
--     surface d'attaque gratuite.
create policy encheck_pays_versions_lecture on public.encheck_pays_config_versions
  for select to authenticated
  using (true);

--  ⚠️ ÉCRITURE : AUCUNE POLITIQUE, ET LE PRIVILÈGE EST RETIRÉ.
--     Une version de pays s'écrit par migration. Si un jour un écran doit
--     publier une version, il le fera par une fonction qui vérifie
--     `super_admin` ET qui sera relue ici. Tant que ce n'est pas le cas,
--     la table est en lecture seule pour tout le monde.
revoke insert, update, delete on public.encheck_pays_config_versions from anon, authenticated;
revoke select on public.encheck_pays_config_versions from anon;

--  Même remarque que pour les groupes : la politique de lecture a besoin du
--  privilège explicite, sinon elle ne s'applique à rien.
grant select on public.encheck_pays_config_versions to authenticated;

-- ─── 3. LA TRACE DE LA VERSION DANS LE BULLETIN ───────────────────────────
--
--  ⚠️ LE BULLETIN GARDE DÉJÀ L'INSTANTANÉ COMPLET (barème, cotisations,
--     règles) dans `details->'taxation'->'config'`. Mesuré le 10/12/2026 :
--     4 bulletins sur 5 le portent. C'est ce qui a permis de PROUVER, ce
--     matin, que le bulletin d'avril avait été calculé avec un barème maison
--     (50 % de 200 000 à 300 000) et non avec le barème camerounais.
--
--  Ce qui manquait n'est pas la preuve des CHIFFRES, c'est le NOM DE LA
--  RÈGLE. « Voici les tranches utilisées » ne dit pas « voici la version qui
--  les portait ». Sans ce nom :
--    · on ne peut pas dater un recalcul (« le barème de mars » est ambigu si
--      deux versions ont coexisté) ;
--    · on ne peut pas répondre à un contrôle (« quelle version appliquiez-vous
--      en avril ? ») autrement qu'en montrant un JSON ;
--    · le branchement des règles datées, qui vient ensuite, serait
--      invérifiable : on daterait des calculs sans pouvoir le prouver.

create or replace function public.encheck_config_utilisee(
  p_pays varchar,
  p_date date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v record;
begin
  select * into v
    from public.encheck_config_pays_a_la_date(p_pays, p_date)
   limit 1;

  --  ⚠️ AUCUNE VERSION N'EST PAS « LA VERSION ACTUELLE ».
  --     On rend un objet qui DIT qu'on ne sait pas, plutôt qu'un objet vide
  --     que l'appelant lirait comme « aucun problème ». C'est la même règle
  --     que la fonction de résolution : zéro ligne = on ne sait pas.
  if not found then
    return jsonb_build_object(
      'connue', false,
      'pays', p_pays,
      'date_reference', p_date,
      'motif', 'Aucune version de configuration connue pour ce pays à cette date.'
    );
  end if;

  return jsonb_build_object(
    'connue', true,
    'pays', p_pays,
    'version', v.version,
    'date_effet', v.effective_date,
    'regle_id', v.regle_id,
    'source', v.source,
    --  La date demandée n'est pas forcément celle de la version : un bulletin
    --  de mars peut légitimement appliquer une version entrée en vigueur en
    --  janvier. On garde les deux, sinon on confondrait « publiée le » et
    --  « appliquée en ».
    'date_reference', p_date
  );
end;
$$;

comment on function public.encheck_config_utilisee(varchar, date) is
  'LA RÉFÉRENCE de la version de configuration pays applicable à une date :
   pays, version, date d''effet, identifiant. À ranger dans le bulletin à côté
   de l''instantané des chiffres. `connue:false` = on ne sait pas, jamais un
   défaut inventé.';

revoke all on function public.encheck_config_utilisee(varchar, date) from public, anon;
grant execute on function public.encheck_config_utilisee(varchar, date) to authenticated;

-- ─── 4. VÉRIFICATION APRÈS COUP ───────────────────────────────────────────
--
--  Ce bloc échoue si l'une des deux tables est encore ouverte. Une migration
--  qui « a l'air » d'avoir fermé quelque chose ne suffit pas : elle doit le
--  prouver, sinon on la relit dans six mois en croyant que c'est fait.
do $$
declare
  v_table text;
begin
  foreach v_table in array array['encheck_groupes', 'encheck_pays_config_versions'] loop
    if not (select c.relrowsecurity from pg_class c
              join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relname = v_table) then
      raise exception 'RLS non activée sur % — la migration s''annule', v_table;
    end if;
    if has_table_privilege('anon', 'public.' || v_table, 'INSERT') then
      raise exception 'anon peut encore INSÉRER dans % — la migration s''annule', v_table;
    end if;
    --  ⚠️ Et la LECTURE aussi : une RLS active avec un SELECT encore accordé
    --     laisse `anon` lire. Le premier jet de cette migration l'avait
    --     manqué, et la vérification ne l'aurait pas vu.
    if has_table_privilege('anon', 'public.' || v_table, 'SELECT') then
      raise exception 'anon peut encore LIRE % — la migration s''annule', v_table;
    end if;
  end loop;
end $$;
