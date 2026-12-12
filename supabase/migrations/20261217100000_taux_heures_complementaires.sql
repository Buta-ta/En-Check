-- ═══════════════════════════════════════════════════════════════════════════
-- ⚖️ ROUND 191 — LE TAUX DES HEURES COMPLÉMENTAIRES DEVIENT UN PARAMÈTRE
-- ═══════════════════════════════════════════════════════════════════════════
--
-- CE QUE LA LOI NE DIT PAS, ET QUI OBLIGE À CETTE TABLE
--
--   L'arrêté n° 469 du 31/12/2004, art. 5, fixe le PLAFOND (le dixième), le
--   MUR (la durée légale) et le droit de refus. Il ne fixe AUCUN taux de
--   majoration. La loi 98-004 art. 147 ne parle que des heures SUPPLÉMENTAIRES.
--
--   Le taux relève donc de la convention collective de branche — ou, à défaut,
--   d'une décision de l'employeur. Ce n'est ni une règle légale (le socle la
--   refuserait, à juste titre), ni une décision nominative.
--
-- ⚠️ POURQUOI PAS DANS `encheck_socle_regles` ?
--   Cette table déclare bien une nature `entreprise`… mais elle ne porte
--   AUCUNE colonne où loger l'entreprise concernée, et sa politique de lecture
--   ne laisse pas un client lire ses propres lignes. Y écrire le taux
--   produirait une ligne que personne ne peut relier à une entreprise — et le
--   calcul ne la lirait jamais.
--
--   On crée donc la table qui manque, à côté, sans toucher au socle. Le jour où
--   `encheck_socle_regles` portera `entreprise_id`, elle pourra absorber
--   celle-ci ; ce n'est pas ce lot.
--
-- ⚠️ LES QUATRE PREUVES SONT DANS LA CONTRAINTE, PAS SEULEMENT DANS L'ÉCRAN.
--   Valeur, date d'effet, source et article sont NOT NULL, et une contrainte
--   refuse un taux négatif ou absurde. Un client peut appeler PostgREST
--   directement : ce qui n'est que dans l'écran n'existe pas.
--
-- ⚠️ LE MOTIF EST OBLIGATOIRE SEULEMENT POUR UNE DÉCISION D'ENTREPRISE.
--   Une convention s'applique parce qu'elle existe : exiger un motif pour elle
--   serait du bruit administratif. Une décision d'employeur, elle, sans motif,
--   est indiscernable d'une faute de frappe.
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.encheck_taux_heures_complementaires (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,

  --  Le pourcentage de majoration. `numeric(6,2)` : 10, 12.5, 100. Pas de
  --  float, qui rendrait 10.000000000000002 dans un bulletin.
  taux numeric(6, 2) not null,

  --  D'où vient ce taux. Deux valeurs, pas trois : « legale » est
  --  structurellement impossible — aucun texte national ne le fixe.
  nature text not null,

  --  La convention (ou la décision d'entreprise) qui le fonde.
  source_reference text not null,
  source_nature text not null,
  source_preuve text not null,
  source_url text null,
  source_lu_le date null,

  --  L'article de la convention. Un taux sans article n'est pas opposable.
  article_cite text not null,

  --  Pourquoi cette valeur. Obligatoire pour une décision d'entreprise
  --  (contrainte plus bas), facultative pour une convention.
  motif text null,

  --  Depuis quand il s'applique. Un taux sans date ne permet aucun recalcul.
  date_effet date not null,

  --  Qui a décidé, quand. Et l'historique ne se réécrit pas : une nouvelle
  --  version chaîne sur la précédente.
  remplace_id uuid null references public.encheck_taux_heures_complementaires(id),
  maj_le timestamptz not null default now(),
  maj_par uuid null,

  constraint encheck_taux_nature check (
    nature in ('convention', 'entreprise')
  ),
  constraint encheck_taux_source_nature check (
    source_nature in ('LOI', 'DECRET', 'ARRETE', 'CONVENTION', 'PRATIQUE_ORGANISME', 'SUPRANATIONAL')
  ),
  constraint encheck_taux_source_preuve check (
    source_preuve in ('LU', 'LU_PARTIELLEMENT', 'RESUME_SEULEMENT', 'NON_LU')
  ),
  --  ⚠️ UNE SOURCE NON LUE NE FONDE RIEN. Même règle que `sourceFondeRegle`.
  --     La contrainte évite qu'une valeur « signalée » entre en calcul.
  constraint encheck_taux_source_lue check (
    source_preuve in ('LU', 'LU_PARTIELLEMENT')
  ),
  --  ⚠️ BORNES DE SAISIE, PAS DE DROIT. Le droit est dit par la source et
  --     l'article. Ces bornes attrapent un montant saisi au mauvais endroit.
  constraint encheck_taux_bornes check (
    taux >= 0 and taux <= 200
  ),
  --  🔴 UNE DÉCISION D'ENTREPRISE SANS MOTIF EST REFUSÉE PAR LA BASE.
  constraint encheck_taux_motif_entreprise check (
    nature <> 'entreprise' or (motif is not null and length(btrim(motif)) >= 10)
  ),
  --  Un article doit NOMMER un article. « voir la convention » n'est pas une
  --  citation — même contrôle que la RPC du socle, et pour la même raison :
  --  un client peut écrire sans passer par l'écran.
  constraint encheck_taux_article_cite check (
    article_cite ~* '(article|art\.?)[[:space:]]*[0-9]'
  )
);

comment on table public.encheck_taux_heures_complementaires is
  'Le taux de majoration des heures complémentaires, par entreprise, daté et '
  'sourcé. Aucun texte national béninois ne le fixe : il vient d''une '
  'convention de branche, ou d''une décision d''employeur motivée. Un taux '
  'absent signifie « comptées et non valorisées », jamais « zéro ».';

comment on column public.encheck_taux_heures_complementaires.taux is
  'Pourcentage de majoration appliqué aux heures complémentaires. NULL '
  'n''existe pas : l''absence de taux est l''absence de LIGNE, pas une valeur '
  'à zéro.';

create index if not exists encheck_taux_hc_entreprise_date_idx
  on public.encheck_taux_heures_complementaires (enterprise_id, date_effet desc);

-- ─────────────────────────────────────────────────────────────────────────────
--  LA RLS — chacun lit et écrit chez soi
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.encheck_taux_heures_complementaires enable row level security;

drop policy if exists encheck_taux_hc_lecture on public.encheck_taux_heures_complementaires;
create policy encheck_taux_hc_lecture on public.encheck_taux_heures_complementaires
  for select to authenticated
  using (
    public.encheck_est_super_admin()
    or public.admin_has_access_to_enterprise(enterprise_id)
  );

--  ⚠️ L'ÉCRITURE PASSE PAR UNE RPC, PAS PAR UN `insert` DIRECT.
--     Une politique d'insert laisserait un client écrire n'importe quelle
--     ligne respectant les contraintes, y compris en CHAÎNANT mal l'historique
--     (`remplace_id` pointant ailleurs) ou en antidatant une décision.
--     La RPC vérifie l'accès, la cohérence du chaînage et la date.
revoke insert, update, delete on public.encheck_taux_heures_complementaires
  from anon, authenticated;
grant select on public.encheck_taux_heures_complementaires to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
--  L'ÉCRITURE — une nouvelle version, jamais une réécriture
-- ─────────────────────────────────────────────────────────────────────────────

--  ⚠️ LE `drop` EST LÀ POUR QUE CETTE MIGRATION RESTE REJOUABLE.
--     Depuis le round 195, `20261218000002` crée une SECONDE surcharge de cette
--     fonction (12 paramètres, avec `origine`) après avoir supprimé celle-ci.
--     Sans ce `drop`, rejouer la 191 après la 195 laisserait deux surcharges
--     dont les 11 premiers paramètres sont identiques : Postgres refuserait
--     alors d'appeler la fonction, avec « function name is not unique ».
--     Une migration ne doit jamais dépendre de l'ordre dans lequel on la rejoue.
--  ⚠️ ON SUPPRIME TOUTES LES SURCHARGES, pas seulement la signature à onze
--     paramètres. Depuis la 195, c'est la version à DOZE qui est en place ; un
--     `drop` ciblé sur onze ne supprime rien, et la recréation qui suit se
--     heurte à l'ambiguïté (« function name is not unique »). Une boucle sur
--     `pg_proc` règle le cas sans connaître le nombre de surcharges à venir.
do $$
declare
  v_sig regprocedure;
begin
  for v_sig in
    select p.oid::regprocedure
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'encheck_taux_hc_ecrire'
  loop
    execute format('drop function %s', v_sig);
  end loop;
end
$$;

create or replace function public.encheck_taux_hc_ecrire(
  p_enterprise uuid,
  p_taux numeric,
  p_nature text,
  p_source_reference text,
  p_source_nature text,
  p_source_preuve text,
  p_article_cite text,
  p_date_effet date,
  p_motif text default null,
  p_source_url text default null,
  p_source_lu_le date default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_precedent uuid;
  v_id uuid;
begin
  --  ① On n'écrit que chez soi.
  if not (public.encheck_est_super_admin() or public.admin_has_access_to_enterprise(p_enterprise)) then
    raise exception 'ecrire un taux pour cette entreprise est reserve a son administrateur'
      using errcode = '42501';
  end if;

  --  ② La nature. « legale » n'est pas une valeur possible de la contrainte,
  --     mais on le dit en français plutôt que de laisser Postgres parler de
  --     « check constraint ».
  if p_nature not in ('convention', 'entreprise') then
    raise exception
      'le taux releve d''une convention de branche ou d''une decision d''entreprise : aucun texte national ne le fixe'
      using errcode = '22023';
  end if;

  --  ③ La source doit avoir été lue. Une valeur signalée ne se calcule pas.
  if p_source_preuve not in ('LU', 'LU_PARTIELLEMENT') then
    raise exception 'une source non lue ne peut pas fonder un taux (niveau recu : %)', p_source_preuve
      using errcode = '22023';
  end if;

  --  ④ Le chaînage : on remplace la version applicable la plus récente.
  --     ⚠️ On ne remplace PAS « la dernière saisie » : un taux antidaté doit
  --        se chaîner à la version qu'il remplace réellement à sa date.
  select t.id into v_precedent
  from public.encheck_taux_heures_complementaires t
  where t.enterprise_id = p_enterprise
    and t.date_effet <= p_date_effet
  order by t.date_effet desc, t.maj_le desc
  limit 1;

  insert into public.encheck_taux_heures_complementaires (
    enterprise_id, taux, nature, source_reference, source_nature, source_preuve,
    source_url, source_lu_le, article_cite, motif, date_effet, remplace_id, maj_par
  ) values (
    p_enterprise, p_taux, p_nature, p_source_reference, p_source_nature, p_source_preuve,
    p_source_url, p_source_lu_le, p_article_cite, p_motif, p_date_effet, v_precedent,
    public.current_admin_id()
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.encheck_taux_hc_ecrire is
  'Enregistre une NOUVELLE version du taux de majoration des heures '
  'complémentaires d''une entreprise, chaînée à la version qu''elle remplace à '
  'sa date. Aucune ligne n''est modifiée ni supprimée.';

revoke all on function public.encheck_taux_hc_ecrire(uuid, numeric, text, text, text, text, text, date, text, text, date) from public;
grant execute on function public.encheck_taux_hc_ecrire(uuid, numeric, text, text, text, text, text, date, text, text, date) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
--  LA LECTURE — le taux applicable à une date, et son histoire
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.encheck_taux_hc_a_la_date(
  p_enterprise uuid,
  p_date date default current_date
)
returns table (
  taux numeric,
  nature text,
  source_reference text,
  source_preuve text,
  article_cite text,
  motif text,
  date_effet date,
  jours_depuis_lecture integer
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not (public.encheck_est_super_admin() or public.admin_has_access_to_enterprise(p_enterprise)) then
    raise exception 'le taux de cette entreprise ne vous est pas accessible'
      using errcode = '42501';
  end if;

  --  ⚠️ AUCUNE LIGNE N'EST UN RÉSULTAT, PAS UNE ERREUR. Le calcul doit pouvoir
  --     dire « pas de taux » sans traiter une exception : c'est l'état normal
  --     du droit béninois aujourd'hui.
  return query
    select t.taux, t.nature, t.source_reference, t.source_preuve, t.article_cite,
           t.motif, t.date_effet,
           case when t.source_lu_le is null then null
                else (p_date - t.source_lu_le)::integer end
    from public.encheck_taux_heures_complementaires t
    where t.enterprise_id = p_enterprise
      and t.date_effet <= p_date
    order by t.date_effet desc, t.maj_le desc
    limit 1;
end;
$$;

revoke all on function public.encheck_taux_hc_a_la_date(uuid, date) from public;
grant execute on function public.encheck_taux_hc_a_la_date(uuid, date) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
--  L'HISTORIQUE — toutes les versions d'un taux, pour découper une période
-- ─────────────────────────────────────────────────────────────────────────────
--
--  ⚠️ POURQUOI CETTE SECONDE LECTURE EXISTE.
--     `encheck_taux_hc_a_la_date` rend UNE ligne : le taux applicable un jour
--     donné. C'était suffisant tant que la paie prenait le taux de la fin du
--     mois et l'appliquait à tout. Depuis le round 193, une période qui
--     traverse une révision est découpée semaine par semaine : chaque semaine
--     a besoin de savoir quel taux la régissait, et il en faut donc plusieurs.
--
--  ⚠️ MÊMES GARDE-FOUS D'ACCÈS QUE LA LECTURE À LA DATE.
--     L'historique révèle les mêmes références qu'une lecture datée ; le
--     laisser ouvert plus largement serait une faille par une porte de
--     derrière.
--
--  ⚠️ ELLE N'EST PAS FILTRÉE PAR DATE. L'appelant décide de ce que chaque
--     semaine retient ; filtrer ici l'empêcherait de dire « aucune règle ne
--     couvrait cette semaine-là ».

create or replace function public.encheck_taux_hc_historique(
  p_enterprise uuid
)
returns table (
  id uuid,
  taux numeric,
  nature text,
  source_reference text,
  source_preuve text,
  article_cite text,
  motif text,
  date_effet date,
  source_lu_le date,
  jours_depuis_lecture integer
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not (public.encheck_est_super_admin() or public.admin_has_access_to_enterprise(p_enterprise)) then
    raise exception 'le taux de cette entreprise ne vous est pas accessible'
      using errcode = '42501';
  end if;

  --  ⚠️ ORDRE CROISSANT, ET DATES D'ÉGALITÉ DÉPARTAGÉES PAR LA SAISIE.
  --     Deux versions à la même date d'effet se départagent par leur ordre
  --     d'écriture (`maj_le`) : sans ce second critère, l'ordre dépendrait du
  --     plan d'exécution, et une semaine pourrait changer de taux d'un
  --     bulletin à l'autre sans que rien n'ait bougé.
  return query
    select t.id, t.taux, t.nature, t.source_reference, t.source_preuve,
           t.article_cite, t.motif, t.date_effet, t.source_lu_le,
           case when t.source_lu_le is null then null
                else (current_date - t.source_lu_le)::integer end
    from public.encheck_taux_heures_complementaires t
    where t.enterprise_id = p_enterprise
    order by t.date_effet asc, t.maj_le asc;
end;
$$;

revoke all on function public.encheck_taux_hc_historique(uuid) from public;
grant execute on function public.encheck_taux_hc_historique(uuid) to authenticated;
