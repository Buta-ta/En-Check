-- ═══════════════════════════════════════════════════════════════════════════
-- 🏢 LE GROUPE — plusieurs sociétés, un seul regard
--
-- DÉCISION DU FONDATEUR, 9 DÉCEMBRE 2026
-- ─────────────────────────────────────────────────────────────────────────
-- « Je choisis la règle "société par pays" et non établissement. »
--
-- Cette migration applique cette décision, et elle l'applique DANS LE
-- SCHÉMA : une société a UN pays, jamais plusieurs. Ce n'est pas une
-- convention d'usage qu'un écran pourrait oublier — c'est la structure.
--
-- ⚠️ POURQUOI PAS DES ÉTABLISSEMENTS MULTI-PAYS
-- ─────────────────────────────────────────────────────────────────────────
--   · 98 lectures de `country_code` dans 21 fichiers, dont hors paie
--     (jours fériés, devise, heures supplémentaires, analytique) ;
--   · 90 tables portent `enterprise_id` ;
--   · la devise, les jours fériés, les matricules et les déclarations sont
--     déjà « par société » : les déplacer serait une refonte ;
--   · et AUCUN concurrent ne fait ça : Odoo écrit que les branches suivent
--     la localisation du siège et qu'il faut une société par pays ; Lucca
--     lie un plan de paie à un pays ; SAP lie une zone de paie à un pays.
--
--   Le prix à payer, on le dit : un salarié muté de Cotonou à Lomé change de
--   société. Son historique reste dans la première. C'est la contrepartie
--   d'un calcul qui ne mélange jamais deux fiscalités.
--
-- ─── CE QUE CETTE MIGRATION FAIT ──────────────────────────────────────────
--
--   ① Une table `encheck_groupes` : le nom du groupe, sa devise de
--      consolidation, son pays de rattachement.
--
--   ② Un lien `enterprises.groupe_id`. NULL = société indépendante : c'est
--      l'état de vos 5 sociétés aujourd'hui, et ça ne change rien.
--
--   ③ Une vue `encheck_groupe_synthese` : effectifs, masse salariale, coût,
--      par société et par pays.
--
-- ─── CE QUE CETTE MIGRATION NE FAIT PAS ───────────────────────────────────
--
--   · Elle ne modifie AUCUN calcul. Le moteur de paie ne lit même pas
--     `groupe_id` : consolider est une lecture, jamais une règle.
--   · Elle ne fusionne rien. Deux sociétés d'un groupe restent deux sociétés,
--     avec leurs bulletins, leurs déclarations et leurs numéros.
--   · Elle ne convertit pas les devises : elle somme dans la devise du
--     groupe SEULEMENT si toutes les sociétés partagent la devise. Sinon
--     elle rend les totaux par devise, et le dit. Inventer un taux de change
--     serait une fausse précision.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. LE GROUPE ─────────────────────────────────────────────────────────

create table if not exists public.encheck_groupes (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  --  Devise de consolidation. NULL = « on ne consolide pas » : la synthèse
  --  rend alors les totaux par devise au lieu d'inventer un taux.
  devise_consolidation varchar(3) null,
  pays_rattachement varchar(3) null,
  cree_le timestamptz not null default now(),
  cree_par uuid null,
  is_active boolean not null default true,
  constraint encheck_groupes_nom_non_vide check (length(trim(nom)) > 0)
);

comment on table public.encheck_groupes is
  'Groupe de sociétés. Consolider est une LECTURE : le groupe ne porte aucune règle de calcul.';

-- ─── 2. LE LIEN ───────────────────────────────────────────────────────────

alter table public.enterprises
  add column if not exists groupe_id uuid null references public.encheck_groupes(id) on delete set null;

comment on column public.enterprises.groupe_id is
  'Groupe de rattachement. NULL = société indépendante. N''affecte PAS le pays : une société garde UN seul pays (décision du 9/12/2026, société par pays).';

create index if not exists idx_enterprises_groupe on public.enterprises (groupe_id);

-- ─── 3. LA RÈGLE, INSCRITE DANS LE SCHÉMA ─────────────────────────────────
--
--  ⚠️ « UNE SOCIÉTÉ = UN PAYS » n'a pas besoin d'un déclencheur : le pays
--     est une colonne scalaire, il ne peut pas y en avoir deux. Ce qui
--     mérite d'être écrit, c'est ce qu'on REFUSE de faire un jour : ajouter
--     un pays par établissement à côté de celui-ci. On le consigne ici pour
--     que la question ne se rouvre pas par inadvertance — et un commentaire
--     de colonne est lu par plus de gens qu'un document.

comment on column public.enterprises.country_code is
  'LE pays fiscal de la société — unique et non ambigu. Décision du 9/12/2026 : une société par pays, PAS de pays par établissement (les établissements ne portent aucune fiscalité).';

-- ─── 4. LA SYNTHÈSE DE GROUPE ─────────────────────────────────────────────
--
--  ⚠️ ADMIN SEULEMENT. La fonction vérifie l'accès à CHAQUE société du
--     groupe : avoir accès à une société ne donne pas le droit de voir les
--     salaires des autres. C'est la règle de confidentialité avant la règle
--     de reporting.
--
--  ⚠️ UNE SEULE DEVISE OU RIEN. Si les sociétés du groupe n'ont pas toutes
--     la même devise, on ne convertit pas : on rend les lignes par devise.
--     Un total mélangé serait faux et personne ne le verrait.

create or replace function public.encheck_groupe_synthese(p_groupe uuid)
returns table (
  entreprise_id uuid,
  entreprise text,
  pays varchar,
  devise varchar,
  effectif bigint,
  masse_salariale_brute numeric,
  cotisations_salariales numeric,
  cotisations_patronales numeric,
  cout_employeur numeric
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not exists (select 1 from public.encheck_groupes g where g.id = p_groupe) then
    raise exception 'Groupe inconnu' using errcode = '42501';
  end if;

  --  ⚠️ On REFUSE la lecture si l'on n'a pas accès à une seule des sociétés.
  --     Rendre une synthèse partielle serait pire que refuser : elle aurait
  --     l'air complète.
  if exists (
    select 1 from public.enterprises e
     where e.groupe_id = p_groupe
       and not coalesce(public.admin_has_access_to_enterprise(e.id), false)
  ) then
    raise exception 'Accès refusé : vous n''administrez pas toutes les sociétés de ce groupe'
      using errcode = '42501';
  end if;

  return query
  select e.id,
         e.name::text,
         e.country_code::varchar,
         coalesce(e.currency, 'XOF')::varchar,
         count(distinct emp.id)::bigint,
         --  On somme les BULLETINS NON SUPPRIMÉS. Un bulletin supprimé n'a
         --  jamais été payé : le compter gonflerait la masse salariale.
         coalesce(sum(s.gross_salary), 0)::numeric,
         coalesce(sum(s.employee_contributions), 0)::numeric,
         coalesce(sum(s.employer_contributions), 0)::numeric,
         coalesce(sum(s.gross_salary + s.employer_contributions), 0)::numeric
    from public.enterprises e
    left join public.employees emp on emp.enterprise_id = e.id
    left join public.employee_payslips s
           on s.enterprise_id = e.id
          and coalesce(s.is_deleted, false) = false
   where e.groupe_id = p_groupe
   group by e.id, e.name, e.country_code, e.currency
   order by e.name;
end;
$$;

comment on function public.encheck_groupe_synthese(uuid) is
  'Synthèse d''un groupe par société. Refuse si l''appelant n''administre pas TOUTES les sociétés (une synthèse partielle aurait l''air complète).';

-- ─── 5. LA DEVISE DU GROUPE, QUAND ELLE EXISTE ────────────────────────────

create or replace function public.encheck_groupe_devise_unique(p_groupe uuid)
returns varchar
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  --  Rend la devise commune, ou NULL si les sociétés en ont plusieurs.
  --  NULL veut dire « ne consolidez pas en un seul chiffre ».
  select case when count(distinct coalesce(e.currency, 'XOF')) = 1
              then min(coalesce(e.currency, 'XOF'))::varchar
              else null end
    from public.enterprises e
   where e.groupe_id = p_groupe;
$$;

comment on function public.encheck_groupe_devise_unique(uuid) is
  'La devise commune du groupe, ou NULL si plusieurs devises (ne pas consolider en un seul chiffre).';
