-- ═══════════════════════════════════════════════════════════════════════════
-- ⚖️ MIGRATION 20261218000002 — LA MARCHE 5 DEVIENT RÉELLE (A + C)
-- Chantier : docs/PRINCIPE-DE-CONSTRUCTION-DES-REGLES.md §6
-- Auteur   : Direction technique En-Check
-- Date     : 18 décembre 2026
-- ═══════════════════════════════════════════════════════════════════════════
--
-- CE QUE CE LOT RÉPARE, ET QUI ÉTAIT UNE CONTRADICTION
--
--   Le produit affirme, depuis le round 152 : « aucun texte ne fixe cette
--   règle — l'entreprise fixe la sienne, et elle est enregistrée avec son
--   auteur et sa date ».
--
--   Et la table refusait cette règle. `article_cite` était NOT NULL, avec une
--   contrainte qui exige un numéro d'article (`~* '(article|art\.?)[0-9]'`).
--   Quand il n'existe ni loi ni convention, il n'y a AUCUN article à citer.
--
--   L'entreprise avait donc deux issues, toutes deux mauvaises : ne pas
--   enregistrer sa règle (le produit ne tient pas sa promesse), ou inventer
--   un article (le produit enregistre une preuve fausse). C'est la seconde qui
--   arrive en pratique, et c'est la plus grave.
--
-- ⚠️ CE QU'ON ASSOUPLIT, ET CE QU'ON NE TOUCHE PAS
--
--   · `nature = 'entreprise'` → l'article devient FACULTATIF, la source aussi
--     peut ne désigner aucun texte : la décision est datée, motivée, et c'est
--     elle qui fait foi.
--   · `nature = 'convention'` → RIEN NE CHANGE. Article obligatoire, source
--     lue obligatoire. Une convention sans article n'est pas opposable, et
--     l'assouplir serait ouvrir la porte à ce qu'on vient de fermer.
--
-- ⚠️ CE QU'ON AJOUTE : `origine` (option C).
--
--   Quand une valeur vient du marché (marche 3-4), il faut pouvoir dire de
--   QUOI elle s'inspire. Cette origine est une TRACE, jamais une autorité :
--   la contrainte l'interdit sous une source de nature légale ou
--   conventionnelle, pour qu'on ne puisse pas glisser une pratique étrangère
--   dans le champ qui a l'air de citer un texte.
--
-- ⚠️ CE QU'ON N'A PAS FAIT, EXPRÈS
--
--   Aucune ligne existante n'est réécrite. L'historique se chaîne, il ne se
--   corrige pas — même quand on corrige un défaut de conception. Une règle
--   enregistrée hier sous l'ancien régime reste lisible telle qu'elle a été
--   saisie ; la nouvelle version, elle, naît sous le nouveau.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. La colonne d'origine (partie C) ────────────────────────────────────
alter table public.encheck_taux_heures_complementaires
  add column if not exists origine text null;

comment on column public.encheck_taux_heures_complementaires.origine is
  'D''où vient une valeur INSPIRÉE du marché (quel pays, quel produit, quelle '
  'pratique). Une trace, jamais une autorité : elle ne peut pas accompagner une '
  'source de nature légale ou conventionnelle, et ne permet aucune citation.';

-- ── 2. L'article devient facultatif — POUR LA SEULE NATURE ENTREPRISE ─────
--
--  ⚠️ ON NE SUPPRIME PAS L'ANCIENNE CONTRAINTE POUR LA RÉÉCRIRE « PLUS
--     LARGE » POUR TOUT LE MONDE. On la remplace par une contrainte qui dit
--     deux choses différentes selon la nature. Une seule règle pour les deux
--     cas finirait par affaiblir le cas conventionnel.
alter table public.encheck_taux_heures_complementaires
  drop constraint if exists encheck_taux_article_cite;

alter table public.encheck_taux_heures_complementaires
  drop constraint if exists encheck_taux_article_cite_selon_nature;

alter table public.encheck_taux_heures_complementaires
  add constraint encheck_taux_article_cite_selon_nature check (
    case
      --  Une convention DOIT citer son article : c'est ce qui la rend
      --  opposable à un contrôle. Sans article, elle n'est qu'une rumeur.
      when nature = 'convention' then
        article_cite is not null
        and article_cite ~* '(article|art\.?)[[:space:]]*[0-9]'
      --  Une décision d'entreprise PEUT citer un article si elle en a un
      --  (une convention qui ne couvre pas ce point, par exemple), mais n'y
      --  est pas tenue : quand il n'y a ni loi ni convention, il n'y a rien
      --  à citer, et exiger un article pousse à l'inventer.
      --
      --  ⚠️ MAIS SI ELLE EN CITE UN, IL DOIT NOMMER UN ARTICLE. `else true`
      --     laissait passer « voir la convention » — et le validateur JS le
      --     refuse. Les deux doivent dire la même chose : c'est exactement le
      --     défaut du round 191 (l'écran acceptait, Postgres rejetait), et il
      --     ne doit pas revenir par l'autre bout.
      else (
        article_cite is null
        or article_cite ~* '(article|art\.?)[[:space:]]*[0-9]'
      )
    end
  );

-- ── 3. La source : celle d'une décision d'entreprise n'a pas à être « lue » ─
--
--  ⚠️ LE POINT SUBTIL, ET IL A COÛTÉ UNE RELECTURE.
--     « Une source non lue ne fonde rien » reste vrai, et cette contrainte
--     protège `convention`. Mais une DÉCISION D'ENTREPRISE n'est pas fondée
--     sur une lecture : elle EST la décision. Exiger d'elle une source « lue »
--     revient à lui demander de citer un texte qu'elle n'a pas — et donc à
--     fabriquer une lecture qui n'a pas eu lieu.
--
--     On garde donc l'exigence pour `convention`, et on la retire pour
--     `entreprise` — dont la garantie est ailleurs : le MOTIF (10 caractères
--     minimum, contrainte `encheck_taux_motif_entreprise`), la DATE, et
--     l'AUTEUR (`maj_par`). Une décision se prouve par qui l'a prise et
--     quand, pas par une référence bibliographique.
alter table public.encheck_taux_heures_complementaires
  drop constraint if exists encheck_taux_source_lue;

alter table public.encheck_taux_heures_complementaires
  drop constraint if exists encheck_taux_source_lue_selon_nature;

alter table public.encheck_taux_heures_complementaires
  add constraint encheck_taux_source_lue_selon_nature check (
    case
      when nature = 'convention' then source_preuve in ('LU', 'LU_PARTIELLEMENT')
      --  Une décision d'entreprise peut porter une source lue (elle s'appuie
      --  alors sur un texte qu'elle cite), ou n'en porter aucune. Ce qui est
      --  interdit, c'est de PRÉTENDRE avoir lu : la valeur NON_LU reste
      --  interdite dans les deux cas, puisqu'elle signifie exactement le
      --  contraire de ce qu'une décision affirme.
      else source_preuve <> 'NON_LU'
    end
  );

-- ── 4. La source d'une décision d'entreprise peut ne désigner aucun texte ──
alter table public.encheck_taux_heures_complementaires
  drop constraint if exists encheck_taux_source_reference_selon_nature;

alter table public.encheck_taux_heures_complementaires
  add constraint encheck_taux_source_reference_selon_nature check (
    case
      when nature = 'convention' then
        source_reference is not null and length(btrim(source_reference)) > 0
      else true
    end
  );

-- ── 5. 🔴 L'ORIGINE NE SE MÊLE PAS AUX SOURCES DE DROIT ───────────────────
--
--  ⚠️ C'EST LA GARDE-FOU DU PRINCIPE, ET ELLE VIT EN BASE.
--     Si `origine` pouvait accompagner une source `LOI`, on pourrait écrire
--     « inspiré de la pratique française » sur une ligne qui prétend citer une
--     loi béninoise. Le champ redeviendrait ce qu'on a passé quatre rounds à
--     éviter : une pratique de marché déguisée en règle de droit.
alter table public.encheck_taux_heures_complementaires
  drop constraint if exists encheck_taux_origine_pas_droit;

alter table public.encheck_taux_heures_complementaires
  add constraint encheck_taux_origine_pas_droit check (
    origine is null
    or (
      nature = 'entreprise'
      and source_nature not in ('LOI', 'DECRET', 'ARRETE', 'CONVENTION', 'SUPRANATIONAL')
    )
  );

-- ── 6. La RPC d'écriture accepte l'origine, et applique les mêmes règles ───
--
--  ⚠️ IL FAUT LA RECRÉER, PAS LA MODIFIER : une fonction SQL ne change pas de
--     signature par `create or replace`. On la supprime et on la recrée avec
--     le douzième paramètre, en veillant à réattribuer les privilèges —
--     l'oubli du `grant` est le défaut classique de cette manœuvre.
drop function if exists public.encheck_taux_hc_ecrire(uuid, numeric, text, text, text, text, text, date, text, text, date);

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
  p_source_lu_le date default null,
  p_origine text default null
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

  --  ③ Ce qui reste obligatoire POUR TOUT LE MONDE : la date, sans laquelle
  --     aucun recalcul de bulletin passé n'est justifiable. Et une décision
  --     d'entreprise sans motif est indiscernable d'une faute de frappe.
  if p_date_effet is null then
    raise exception 'un taux sans date d''effet ne peut justifier aucun recalcul'
      using errcode = '22023';
  end if;

  if p_nature = 'entreprise'
     and (p_motif is null or length(btrim(p_motif)) < 10) then
    raise exception
      'une decision d''entreprise sans motif est indiscernable d''une faute de frappe : expliquez en dix caracteres au moins'
      using errcode = '22023';
  end if;

  --  ④ La convention garde TOUTES ses exigences. C'est le cas où l'on ne
  --     cède rien : article cité, source lue, référence nommée.
  if p_nature = 'convention' then
    if p_article_cite is null or p_article_cite !~* '(article|art\.?)[[:space:]]*[0-9]' then
      raise exception 'une convention doit citer son article : « % » n''en identifie aucun', coalesce(p_article_cite, '')
        using errcode = '22023';
    end if;
    if p_source_preuve not in ('LU', 'LU_PARTIELLEMENT') then
      raise exception 'une convention non lue ne peut pas fonder un taux (niveau recu : %)', coalesce(p_source_preuve, 'aucun')
        using errcode = '22023';
    end if;
    if p_source_reference is null or length(btrim(p_source_reference)) = 0 then
      raise exception 'une convention doit nommer sa reference'
        using errcode = '22023';
    end if;
  end if;

  --  ⑤ Une décision d'entreprise ne PRÉTEND pas avoir lu. Les autres niveaux
  --     de preuve restent libres : elle peut s'appuyer sur un texte lu comme
  --     sur aucune source.
  if p_nature = 'entreprise' and p_source_preuve = 'NON_LU' then
    raise exception
      'NON_LU signifie « rien n''a ete lu » : une decision d''entreprise ne peut pas s''en reclamer'
      using errcode = '22023';
  end if;

  --  ⑥ L'origine est une trace de MARCHÉ, jamais un fondement de droit.
  if p_origine is not null and length(btrim(p_origine)) > 0 then
    if p_nature <> 'entreprise' then
      raise exception
        'une origine de marche ne peut accompagner qu''une decision d''entreprise'
        using errcode = '22023';
    end if;
    if p_source_nature in ('LOI', 'DECRET', 'ARRETE', 'CONVENTION', 'SUPRANATIONAL') then
      raise exception
        'une origine de marche ne peut pas accompagner une source de droit (% ) : c''est une trace, pas une autorite',
        p_source_nature
        using errcode = '22023';
    end if;
  end if;

  --  ⑦ Le chaînage : on remplace la version applicable la plus récente.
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
    source_url, source_lu_le, article_cite, motif, date_effet, remplace_id, maj_par, origine
  ) values (
    p_enterprise, p_taux, p_nature, p_source_reference, p_source_nature, p_source_preuve,
    p_source_url, p_source_lu_le, p_article_cite, p_motif, p_date_effet, v_precedent,
    public.current_admin_id(), nullif(btrim(p_origine), '')
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.encheck_taux_hc_ecrire(uuid, numeric, text, text, text, text, text, date, text, text, date, text) is
  'Enregistre une NOUVELLE version du taux de majoration des heures '
  'complémentaires d''une entreprise, chaînée à la version qu''elle remplace à '
  'sa date. Une convention garde toutes ses exigences (article, source lue). '
  'Une décision d''entreprise n''a pas à citer un article quand il n''existe '
  'aucun texte : son motif, sa date et son auteur la fondent. Aucune ligne '
  'n''est modifiée ni supprimée.';

revoke all on function public.encheck_taux_hc_ecrire(uuid, numeric, text, text, text, text, text, date, text, text, date, text) from public;
grant execute on function public.encheck_taux_hc_ecrire(uuid, numeric, text, text, text, text, text, date, text, text, date, text) to authenticated;

-- ── 7. Les colonnes de source deviennent nullables — sous contrainte ──────
--
--  ⚠️ CE QUI A ÉTÉ OUBLIÉ DANS LE PREMIER PASSAGE, ET QUI A ÉTÉ VU PAR UN TEST.
--     Assouplir les CONTRAINTES ne suffit pas : les colonnes étaient
--     `NOT NULL`. Une décision d'entreprise sans source ne pouvait donc
--     toujours pas s'enregistrer — le validateur JS disait oui, Postgres disait
--     non, et l'écran aurait promis un accord suivi d'un refus serveur.
--     C'est exactement le défaut du round 191, sous une autre forme.
--
--  ⚠️ ON RETIRE LE `NOT NULL` SANS RETIRER LA GARANTIE : les contraintes
--     `..._selon_nature` ajoutées plus haut exigent une référence et une
--     preuve lue POUR LA CONVENTION. Le `NOT NULL` global n'ajoutait rien à
--     la convention ; il interdisait seulement la marche 5.
alter table public.encheck_taux_heures_complementaires
  alter column source_nature drop not null;

alter table public.encheck_taux_heures_complementaires
  alter column source_preuve drop not null;

--  ⚠️ ET UNE COLONNE NULLE SE LIT COMME TELLE. `source_nature` ne peut plus
--     valoir `NULL` pour une convention (contrainte ci-dessus), et une
--     décision d'entreprise qui s'en passe le dit par un `NULL`, jamais par
--     une chaîne vide qui aurait l'air d'une valeur.
comment on column public.encheck_taux_heures_complementaires.source_nature is
  'La nature de la source d''un taux CONVENTIONNEL. NULL pour une décision '
  'd''entreprise qui ne s''appuie sur aucun texte : elle est fondée par son '
  'motif, sa date et son auteur, pas par une référence.';

comment on column public.encheck_taux_heures_complementaires.source_preuve is
  'Le niveau de preuve de lecture, obligatoire (LU ou LU_PARTIELLEMENT) pour '
  'une convention. NULL pour une décision d''entreprise sans source : elle '
  'n''affirme aucune lecture, et NON_LU lui est interdit.';

-- ── 8. `article_cite` devient nullable — sous la même contrainte ──────────
--
--  ⚠️ DEUXIÈME FOIS QUE LA MÊME ERREUR SE PRÉSENTE, ET C'EST INSTRUCTIF.
--     On assouplit une CONTRAINTE en oubliant le `NOT NULL` de la COLONNE.
--     Les deux sont indépendants : une colonne `NOT NULL` refuse la valeur
--     avant même que la contrainte ne soit évaluée. Le remède est ici, et il
--     est vérifié par le test « la marche 5 existe enfin en base » — qui a
--     échoué deux fois avant de passer.
--
--  ⚠️ LA GARANTIE N'EST PAS PERDUE : `encheck_taux_article_cite_selon_nature`
--     exige un article numéroté POUR LA CONVENTION. Le `NOT NULL` global
--     n'ajoutait rien à la convention ; il interdisait seulement qu'une
--     décision d'entreprise existe sans texte à citer.
alter table public.encheck_taux_heures_complementaires
  alter column article_cite drop not null;

comment on column public.encheck_taux_heures_complementaires.article_cite is
  'L''article de la convention, OBLIGATOIRE pour une nature conventionnelle. '
  'NULL pour une décision d''entreprise fondée sur un motif : il n''existe '
  'alors aucun article à citer, et exiger un texte pousserait à l''inventer.';

-- ── 9. `source_reference` devient nullable — la troisième et dernière ─────
--
--  ⚠️ TROISIÈME FOIS QUE LA MÊME ERREUR SE PRÉSENTE DANS CE LOT.
--     Assouplir une contrainte ne sert à rien tant que la COLONNE est
--     `NOT NULL` : Postgres refuse la valeur avant d'évaluer la contrainte.
--     Sont tombées dans le piège, dans l'ordre : `source_nature`,
--     `article_cite`, et maintenant `source_reference`.
--
--     La leçon est écrite ici pour la troisième fois parce qu'elle se
--     reproduira : quand on relâche une exigence, il faut regarder la
--     CONTRAINTE **et** la COLONNE, et le faire pour CHAQUE colonne concernée.
--
--  ⚠️ LA GARANTIE RESTE : `encheck_taux_source_reference_selon_nature` exige
--     une référence non vide POUR LA CONVENTION. Rien n'est perdu pour elle.
alter table public.encheck_taux_heures_complementaires
  alter column source_reference drop not null;

comment on column public.encheck_taux_heures_complementaires.source_reference is
  'La convention qui fonde un taux CONVENTIONNEL (obligatoire). NULL pour une '
  'décision d''entreprise sans texte : elle est fondée par son motif, sa date '
  'et son auteur, et nommer une source inexistante serait une preuve inventée.';
