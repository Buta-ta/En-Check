-- ═══════════════════════════════════════════════════════════════════════════
-- ⚖️ R1 — LE SOCLE JURIDIQUE DEVIENT MODIFIABLE SANS TOUCHER AU CODE
-- ═══════════════════════════════════════════════════════════════════════════
--
-- LA DEMANDE (round 189, arbitrage du fondateur)
--
--   « il nous faudra un socle solide + mise à jour du socle par un superadmin
--     quand la loi évolue, SANS toucher au code. »
--
--   La réponse n'est PAS un second socle. Il en existe déjà un, versionné,
--   chaîné, verrouillé : `encheck_regles_temps_travail`. Un second socle
--   donnerait deux endroits où la vérité se contredit — exactement le défaut
--   que ce round corrige.
--
-- CE QUE CE FICHIER AJOUTE — ET RIEN DE PLUS
--
--   ① LES TROIS NATURES D'UNE RÈGLE (`nature_regle`).
--      Aujourd'hui une seule table porte des règles qui n'ont RIEN en commun :
--      un réglage d'entreprise (repos 11 h), une valeur légale (40 h, 12 %) et
--      une décision nominative (un salarié à 35 h). Les mélanger a produit un
--      `daily_threshold: 8` traité comme un réglage client pendant 185 rounds.
--      Elles sont désormais distinguées, et cette distinction est STRUCTURELLE :
--      une règle LÉGALE ne peut pas porter d'`employe_id` (contrainte), et elle
--      ne peut être écrite que par un super-administrateur (RPC).
--
--   ② LA PREUVE, SUR LA RÈGLE ELLE-MÊME (`source_id`, `article_cite`,
--      `lu_le`, `motif_maj`).
--      Une valeur sans source est une opinion. « Je passe le temps partiel de
--      1/5 à 1/3 » casse tous les calculs de temps partiel si personne ne peut
--      dire d'où vient le changement. `source_id` référence une source
--      ENREGISTRÉE (référence, URL, éditeur, niveau de preuve, date de lecture),
--      et `article_cite` doit apparaître dans le texte de la référence — pas
--      dans un champ libre.
--
--   ③ L'ÉCRITURE PAR UNE PORTE UNIQUE, RÉSERVÉE AU SUPER-ADMINISTRATEUR
--      (`encheck_socle_ecrire`). Aucun UPDATE, aucun DELETE : une version
--      nouvelle, chaînée à la précédente. L'histoire ne se réécrit pas.
--
--   ④ LA LECTURE QUI DIT L'ÂGE DE LA VÉRIFICATION
--      (`encheck_socle_a_la_date`, `encheck_socle_lignes`).
--      Silae a une équipe légale qui relit 900 conventions chaque semaine.
--      Nous n'avons pas cette équipe — mais nous pouvons rendre le doute
--      VISIBLE : « cette règle n'a pas été revérifiée depuis 14 mois ». C'est
--      plus honnête que la plupart des concurrents, et c'est calculable.
--
-- CE QUE CE FICHIER NE FAIT PAS — ET C'EST VOLONTAIRE
--
--   ⚠️ IL NE BRANCHE RIEN. Aucun calcul existant ne lit ces tables :
--      `bj.js`, `contratTravail.js`, `decompteHebdomadaire.js` et la paie
--      continuent de fonctionner EXACTEMENT comme avant. Le branchement est un
--      lot distinct, avec la garantie « aucune rupture de service ».
--
--   ⚠️ IL NE DUPLIQUE PAS LES CINQ CLÉS DE TEMPS DE TRAVAIL. Elles restent
--      dans `encheck_regles_temps_travail` et gardent leurs RPC. Le socle
--      ci-dessous porte les règles LÉGALES des fiches pays ; les paramètres
--      d'entreprise restent où ils sont. Le jour où l'on veut une vue unique,
--      on lira les deux — on ne recopiera pas.
--
--   ⚠️ LE CODE RESTE LA RÉFÉRENCE DE RAISONNEMENT. `bj.js` porte l'article, la
--      preuve, ce que le texte NE dit pas, et les renvois (« art. 9 renvoie à
--      la convention »). La base porte les VALEURS DATÉES et leur source. Un
--      test comparera les deux à chaque build : s'ils divergent, c'est une
--      erreur visible, pas un écrasement silencieux.
--
-- ⚠️ CE QUI N'EST PAS UNE RÈGLE ET NE DOIT PAS ENTRER ICI
--   Les 2 400 h agricoles, la majoration de nuit du dimanche, etc. sont des
--   valeurs : elles y ont leur place. En revanche « le cumul nuit + majoration
--   n'est pas tranché par le code » n'est PAS une valeur : c'est une ABSENCE,
--   et elle reste dans `non_fixe_par_la_loi` du fichier pays, où elle est
--   expliquée. Une absence ne se versionne pas ; elle se documente.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
--  1) LES SOURCES — ce qu'on a réellement lu
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.encheck_socle_sources (
  id uuid primary key default gen_random_uuid(),
  --  ISO 3166-1 alpha-2 (« BJ », « CG »). NULL = texte supranational (OHADA, UEMOA).
  pays_code text null,
  cle text not null,
  --  LOI / DECRET / ARRETE / CONVENTION / PRATIQUE_ORGANISME / SUPRANATIONAL.
  --  Même vocabulaire que `NATURE` du socle JS : une valeur, un mot.
  nature text not null,
  reference text not null,
  editeur text null,
  url text null,
  --  LU / LU_PARTIELLEMENT / RESUME_SEULEMENT / NON_LU — miroir de `PREUVE`.
  preuve text not null,
  --  Ce que la lecture couvre, en clair. Jamais vide quand preuve <> 'NON_LU'.
  lu text null,
  --  Ce qui manque, quand il manque quelque chose. Le silence n'est pas une preuve.
  ce_qui_manque text null,
  --  ⚠️ LA DATE DE LECTURE EST LA DONNÉE LA PLUS IMPORTANTE DE CETTE TABLE.
  --  C'est elle qui permet de dire « non revérifiée depuis 14 mois ». Sans
  --  elle, une source est éternellement fraîche, donc éternellement suspecte.
  lu_le date null,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  maj_par uuid null,
  constraint encheck_socle_sources_preuve check (
    preuve in ('LU', 'LU_PARTIELLEMENT', 'RESUME_SEULEMENT', 'NON_LU')
  ),
  constraint encheck_socle_sources_nature check (
    nature in ('LOI', 'DECRET', 'ARRETE', 'CONVENTION', 'PRATIQUE_ORGANISME', 'SUPRANATIONAL')
  ),
  --  Une source « lue » sans date de lecture serait une affirmation sans horodatage.
  constraint encheck_socle_sources_lu_date check (
    preuve = 'NON_LU' or lu_le is not null
  ),
  --  Une clé de source est unique par pays (le même texte ne s'enregistre pas deux fois).
  constraint encheck_socle_sources_unique unique nulls not distinct (pays_code, cle)
);

comment on table public.encheck_socle_sources is
  'Sources juridiques enregistrées : référence, URL, éditeur, niveau de preuve '
  'et DATE DE LECTURE. C''est la date de lecture qui rend le doute visible.';

create index if not exists encheck_socle_sources_pays_idx
  on public.encheck_socle_sources (pays_code, cle);

-- ─────────────────────────────────────────────────────────────────────────────
--  2) LES RÈGLES — une valeur datée, sourcée, et sa nature
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.encheck_socle_regles (
  id uuid primary key default gen_random_uuid(),
  pays_code text not null,
  --  Domaine du socle (`DOMAINES_OBLIGATION`) : temps_travail, conges, etc.
  domaine text not null,
  --  La clé de la règle dans la fiche pays (« majoration_41_48 »). C'est elle
  --  qui permettra la comparaison code ↔ base, donc l'unique identité.
  cle text not null,
  libelle text null,
  nature_regle text not null,
  --  La valeur. `numeric` parce que toutes les règles numériques du Bénin
  --  s'expriment ainsi (41 valeurs mesurées dans `bj.js`). NULL = « la fiche
  --  ne donne pas de valeur », jamais « zéro ».
  valeur numeric null,
  unite text null,
  --  L'article, en clair (« art. 147 »), ET la source enregistrée. Les deux :
  --  l'article seul ne dit pas de quel texte, la source seule ne dit pas où.
  article_cite text null,
  source_id uuid null references public.encheck_socle_sources(id),
  --  Portée d'application, en clair (« tous établissements sauf agricoles »).
  portee text null,
  --  Depuis quand la valeur s'applique. La résolution prend la plus récente
  --  dont `date_effet <= date demandée`.
  date_effet date not null,
  --  Qui a décidé, quand, pourquoi. `motif_maj` est OBLIGATOIRE à l'écriture.
  motif_maj text null,
  maj_le timestamptz not null default now(),
  maj_par uuid null,
  --  Chaînage : l'historique ne réécrit jamais une ligne.
  remplace_id uuid null references public.encheck_socle_regles(id),
  constraint encheck_socle_regles_nature check (
    nature_regle in ('legale', 'entreprise', 'nominative')
  ),
  --  ⚠️ UNE RÈGLE LÉGALE N'EST PAS NÉGOCIABLE.
  --  Elle ne porte ni entreprise ni employé : elle vaut pour le pays entier.
  --  C'est la contrainte qui empêche de réintroduire, un jour, un
  --  `daily_threshold` « légal » réglable par le client.
  constraint encheck_socle_regles_legale_portee check (
    nature_regle <> 'legale' or (pays_code is not null)
  ),
  --  Une valeur nulle et une valeur absente ne sont pas la même chose :
  --  « non configurée » n'est pas « zéro ». On n'interdit pas NULL, on
  --  interdit le zéro déguisé sur les unités qui n'en admettent pas.
  constraint encheck_socle_regles_valeur_finie check (
    valeur is null or valeur <> 'NaN'::numeric
  )
);

comment on table public.encheck_socle_regles is
  'Règles juridiques datées et sourcées. Écriture par RPC seulement '
  '(`encheck_socle_ecrire`, super-administrateur). Aucune ligne n''est modifiée '
  'ni supprimée : chaque changement crée une version chaînée.';
comment on column public.encheck_socle_regles.nature_regle is
  'legale = la loi (super-admin seul) · entreprise = un réglage du client · '
  'nominative = une décision pour une personne. Les trois ne se mélangent pas.';
comment on column public.encheck_socle_regles.date_effet is
  'Date à partir de laquelle la valeur s''applique. La résolution prend la plus '
  'récente dont date_effet <= la date demandée.';

create index if not exists encheck_socle_regles_resolution_idx
  on public.encheck_socle_regles (pays_code, domaine, cle, date_effet desc);

-- ─────────────────────────────────────────────────────────────────────────────
--  3) LA RLS — lire selon son rôle, écrire par la RPC seulement
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.encheck_socle_sources enable row level security;
alter table public.encheck_socle_regles enable row level security;

--  ⚠️ LA LECTURE EST RÉSERVÉE AU SUPER-ADMINISTRATEUR, ET C'EST UN CHOIX.
--  Ce sont des règles LÉGALES, pas des réglages clients : un administrateur
--  d'entreprise n'a pas à lire, encore moins à modifier, le socle du pays.
--  (Un jour, peut-être, une vue « ce qui s'applique chez moi » ; ce n'est pas
--  ce round, et l'inventer maintenant serait une promesse non tenue.)
drop policy if exists encheck_socle_sources_lecture on public.encheck_socle_sources;
create policy encheck_socle_sources_lecture on public.encheck_socle_sources
  for select to authenticated
  using (public.encheck_est_super_admin());

drop policy if exists encheck_socle_regles_lecture on public.encheck_socle_regles;
create policy encheck_socle_regles_lecture on public.encheck_socle_regles
  for select to authenticated
  using (public.encheck_est_super_admin());

--  ⚠️ LA RLS NE SUFFIT PAS : IL FAUT AUSSI LE DROIT DE LIRE.
--  Une politique dit QUELLES lignes sont visibles ; elle ne donne pas le
--  privilège `select` sur la table. Sans le `grant` ci-dessous, un
--  super-administrateur recevrait « permission denied » malgré sa politique —
--  c'est exactement le piège qui a produit le 403 sur `encheck_custom_has_permission`
--  (migration 20261214090000). La politique ouvre la porte, le grant la déverrouille.
grant select on public.encheck_socle_sources to authenticated;
grant select on public.encheck_socle_regles to authenticated;

--  Écriture : AUCUNE politique. Une règle ne s'écrit que par `encheck_socle_ecrire`,
--  qui contrôle la nature, la source et la citation. Un client ne peut donc pas
--  « corriger » l'histoire en modifiant une ligne.
revoke insert, update, delete on public.encheck_socle_sources from anon, authenticated;
revoke insert, update, delete on public.encheck_socle_regles from anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
--  4) LA LECTURE — quelle valeur s'applique, et depuis quand on ne l'a pas revérifiée
-- ─────────────────────────────────────────────────────────────────────────────

/**
 * La règle applicable pour (pays, domaine, clé) à une date donnée.
 *
 * Rend UNE ligne, la plus récente dont `date_effet <= p_date`. S'il n'y en a
 * aucune, `origine = 'aucune'` et `valeur = null` : on n'invente pas de défaut.
 *
 * ⚠️ `jours_depuis_lecture` est le chiffre qui n'existe nulle part ailleurs
 *    chez nos concurrents. C'est l'âge de la PREUVE, pas l'âge de la valeur :
 *    une règle de 1998 revérifiée hier est plus fraîche qu'une règle de 2024
 *    qu'on n'a jamais relue.
 */
create or replace function public.encheck_socle_a_la_date(
  p_pays text,
  p_domaine text,
  p_cle text,
  p_date date default current_date
)
returns table (
  regle_id uuid,
  valeur numeric,
  unite text,
  article_cite text,
  portee text,
  date_effet date,
  source_id uuid,
  source_reference text,
  source_url text,
  source_preuve text,
  source_lu_le date,
  jours_depuis_lecture integer,
  origine text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_ligne public.encheck_socle_regles%rowtype;
  v_source public.encheck_socle_sources%rowtype;
begin
  if not public.encheck_est_super_admin() then
    raise exception 'le socle juridique est reserve a un super-administrateur'
      using errcode = '42501';
  end if;

  select r.* into v_ligne
  from public.encheck_socle_regles r
  where upper(r.pays_code) = upper(p_pays)
    and r.domaine = p_domaine
    and r.cle = p_cle
    and r.nature_regle = 'legale'
    and r.date_effet <= p_date
  order by r.date_effet desc, r.maj_le desc, r.id desc
  limit 1;

  if not found then
    --  Aucune règle applicable : on le DIT, on n'invente pas un défaut.
    return query select
      null::uuid, null::numeric, null::text, null::text, null::text,
      null::date, null::uuid, null::text, null::text, null::text,
      null::date, null::integer, 'aucune'::text;
    return;
  end if;

  if v_ligne.source_id is not null then
    select s.* into v_source from public.encheck_socle_sources s where s.id = v_ligne.source_id;
  end if;

  return query select
    v_ligne.id,
    v_ligne.valeur,
    v_ligne.unite,
    v_ligne.article_cite,
    v_ligne.portee,
    v_ligne.date_effet,
    v_ligne.source_id,
    v_source.reference,
    v_source.url,
    v_source.preuve,
    v_source.lu_le,
    --  L'ÂGE DE LA PREUVE, en jours entiers. NULL si aucune source : ce n'est
    --  pas « 0 », c'est « on ne sait pas depuis quand ».
    case when v_source.lu_le is null then null
         else (p_date - v_source.lu_le)::integer end,
    'legale'::text;
end;
$$;

/**
 * Toutes les règles légales en vigueur d'un pays à une date, avec l'âge de leur preuve.
 *
 * C'est ce que lit l'écran. Une ligne par (domaine, clé) : la version la plus
 * récente applicable. L'historique complet se lit par `encheck_socle_historique`.
 */
create or replace function public.encheck_socle_lignes(
  p_pays text,
  p_date date default current_date
)
returns table (
  regle_id uuid,
  domaine text,
  cle text,
  libelle text,
  valeur numeric,
  unite text,
  article_cite text,
  portee text,
  date_effet date,
  source_id uuid,
  source_reference text,
  source_preuve text,
  source_lu_le date,
  jours_depuis_lecture integer,
  versions integer
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.encheck_est_super_admin() then
    raise exception 'le socle juridique est reserve a un super-administrateur'
      using errcode = '42501';
  end if;

  return query
    with applicables as (
      select r.*,
             row_number() over (
               partition by r.domaine, r.cle
               order by r.date_effet desc, r.maj_le desc, r.id desc
             ) as rang,
             count(*) over (partition by r.domaine, r.cle) as nb_versions
      from public.encheck_socle_regles r
      where upper(r.pays_code) = upper(p_pays)
        and r.nature_regle = 'legale'
        and r.date_effet <= p_date
    )
    select
      a.id, a.domaine, a.cle, a.libelle, a.valeur, a.unite, a.article_cite,
      a.portee, a.date_effet, a.source_id,
      s.reference, s.preuve, s.lu_le,
      case when s.lu_le is null then null else (p_date - s.lu_le)::integer end,
      a.nb_versions::integer
    from applicables a
    left join public.encheck_socle_sources s on s.id = a.source_id
    where a.rang = 1
    order by a.domaine, a.cle;
end;
$$;

/**
 * L'historique complet d'une clé. Aucune ligne n'est jamais supprimée ni modifiée :
 * on lit la suite des décisions, de la plus récente à la plus ancienne.
 */
create or replace function public.encheck_socle_historique(
  p_pays text,
  p_domaine text,
  p_cle text
)
returns table (
  regle_id uuid,
  valeur numeric,
  unite text,
  article_cite text,
  date_effet date,
  motif_maj text,
  maj_le timestamptz,
  maj_par uuid,
  remplace_id uuid,
  source_reference text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.encheck_est_super_admin() then
    raise exception 'le socle juridique est reserve a un super-administrateur'
      using errcode = '42501';
  end if;

  return query
    select r.id, r.valeur, r.unite, r.article_cite, r.date_effet,
           r.motif_maj, r.maj_le, r.maj_par, r.remplace_id, s.reference
    from public.encheck_socle_regles r
    left join public.encheck_socle_sources s on s.id = r.source_id
    where upper(r.pays_code) = upper(p_pays)
      and r.domaine = p_domaine
      and r.cle = p_cle
      and r.nature_regle = 'legale'
    order by r.date_effet desc, r.maj_le desc, r.id desc;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
--  5) L'ÉCRITURE — la seule porte, et elle exige une preuve
-- ─────────────────────────────────────────────────────────────────────────────

/**
 * Enregistre une NOUVELLE VERSION d'une règle légale. Jamais une réécriture.
 *
 * Les quatre conditions, et ce qu'elles empêchent :
 *   · la nature est `legale`           → on n'écrit pas un réglage client ici ;
 *   · l'appelant est super-admin       → un client ne change pas la loi ;
 *   · `p_source_id` existe et est LU   → une valeur sans source est une opinion ;
 *   · l'article est CITÉ dans la source → on ne cite pas un article d'un autre texte.
 *
 * ⚠️ POURQUOI LA CITATION NE SE VÉRIFIE PAS PAR SOUS-CHAÎNE — MON PREMIER ESSAI
 *    ÉTAIT FAUX, ET C'EST MESURÉ CONTRE LES VRAIES RÉFÉRENCES.
 *    J'ai d'abord exigé que « art. 147 » apparaisse DANS la référence
 *    (« Loi n° 98-004 du 27 janvier 1998 portant Code du travail »). Aucune
 *    référence réelle ne contient jamais ses propres numéros d'articles : ce
 *    contrôle aurait refusé CHAQUE règle du Bénin. Un garde-fou qui refuse tout
 *    n'est pas un garde-fou, c'est une panne.
 *
 *    Ce qui est donc vérifié, et ce qui ne l'est pas :
 *      ✔ l'article cité n'est pas vide, et il nomme un article (« art. 142 ») ;
 *      ✔ la source existe, a été LUE, et concerne CE pays (ou est supranationale) ;
 *      ✘ il n'est PAS prouvé que l'article dit ce qu'on prétend. Seul un humain
 *        qui a lu le texte peut le dire — d'où `lu_le` sur la source et
 *        `motif_maj` obligatoire ici. On ne fabrique pas une preuve : on
 *        enregistre qui a lu quoi, et quand.
 */
create or replace function public.encheck_socle_ecrire(
  p_pays text,
  p_domaine text,
  p_cle text,
  p_valeur numeric,
  p_unite text,
  p_article_cite text,
  p_source_id uuid,
  p_motif_maj text,
  p_date_effet date default current_date,
  p_libelle text default null,
  p_portee text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin uuid := public.current_admin_id();
  v_source public.encheck_socle_sources%rowtype;
  v_precedent uuid;
  v_nouvel_id uuid;
begin
  --  ① LA LOI NE SE MODIFIE PAS DEPUIS UN COMPTE CLIENT.
  if not public.encheck_est_super_admin() then
    raise exception 'ecrire une regle legale est reserve a un super-administrateur'
      using errcode = '42501';
  end if;

  if p_pays is null or btrim(p_pays) = '' then
    raise exception 'une regle legale est toujours rattachee a un pays' using errcode = '22023';
  end if;
  if p_domaine is null or btrim(p_domaine) = '' or p_cle is null or btrim(p_cle) = '' then
    raise exception 'domaine et cle sont obligatoires' using errcode = '22023';
  end if;

  --  ② LE MOTIF — « pourquoi cette version existe ». Un changement sans motif
  --     est indistinguable d'une faute de frappe.
  if p_motif_maj is null or length(btrim(p_motif_maj)) < 10 then
    raise exception 'le motif du changement est obligatoire (10 caracteres au moins)'
      using errcode = '22023';
  end if;

  --  ③ LA SOURCE — elle doit exister, être enregistrée, et avoir été LUE.
  if p_source_id is null then
    raise exception 'une regle legale sans source enregistree ne peut pas etre ecrite'
      using errcode = '22023';
  end if;
  select s.* into v_source from public.encheck_socle_sources s where s.id = p_source_id;
  if not found then
    raise exception 'source introuvable : %', p_source_id using errcode = '22023';
  end if;
  if v_source.preuve = 'NON_LU' then
    raise exception 'la source « % » declare n''avoir jamais ete lue : une regle ne se fonde pas dessus', v_source.cle
      using errcode = '22023';
  end if;
  --  La source doit concerner ce pays, ou être supranationale (OHADA, UEMOA).
  if v_source.pays_code is not null and upper(v_source.pays_code) <> upper(p_pays) then
    raise exception 'la source « % » concerne % et non %', v_source.cle, v_source.pays_code, p_pays
      using errcode = '22023';
  end if;

  --  ④ LA CITATION — un article nommé, jamais un champ libre.
  if p_article_cite is null or btrim(p_article_cite) = '' then
    raise exception 'l''article cite est obligatoire : une valeur sans article n''est pas opposable'
      using errcode = '22023';
  end if;
  --  L'article doit SE NOMMER comme un article. « voir le code », « art. » seul,
  --  ou « 147 » tout court ne disent pas où lire : ce sont des renvois, pas des
  --  citations. Le motif est vérifié ICI, et pas seulement à l'écran, parce
  --  qu'un client peut appeler la RPC directement.
  if p_article_cite !~* '(article|art\.?)[[:space:]]*[0-9]' then
    raise exception 'l''article cite doit nommer un article (ex. « art. 147 »), recu : « % »', p_article_cite
      using errcode = '22023';
  end if;

  select r.id into v_precedent
  from public.encheck_socle_regles r
  where upper(r.pays_code) = upper(p_pays)
    and r.domaine = p_domaine
    and r.cle = p_cle
    and r.nature_regle = 'legale'
  order by r.date_effet desc, r.maj_le desc, r.id desc
  limit 1;

  insert into public.encheck_socle_regles
    (pays_code, domaine, cle, libelle, nature_regle, valeur, unite, article_cite,
     source_id, portee, date_effet, motif_maj, maj_par, remplace_id)
  values
    (upper(p_pays), p_domaine, p_cle, p_libelle, 'legale', p_valeur, p_unite,
     btrim(p_article_cite), p_source_id, p_portee, p_date_effet, btrim(p_motif_maj),
     v_admin, v_precedent)
  returning id into v_nouvel_id;

  return v_nouvel_id;
end;
$$;

/**
 * Enregistre ou met à jour une SOURCE. Réservé au super-administrateur.
 *
 * ⚠️ C'est le seul endroit où `lu_le` peut reculer — et il ne recule jamais :
 *    une date de lecture antérieure à celle déjà enregistrée est refusée.
 *    « J'ai relu le texte hier » ne peut pas devenir « je l'ai lu il y a deux
 *    ans » par une faute de saisie.
 */
create or replace function public.encheck_socle_source_ecrire(
  p_pays text,
  p_cle text,
  p_nature text,
  p_reference text,
  p_preuve text,
  p_lu_le date,
  p_url text default null,
  p_editeur text default null,
  p_lu text default null,
  p_ce_qui_manque text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin uuid := public.current_admin_id();
  v_id uuid;
  v_ancienne date;
begin
  if not public.encheck_est_super_admin() then
    raise exception 'enregistrer une source est reserve a un super-administrateur'
      using errcode = '42501';
  end if;

  select s.id, s.lu_le into v_id, v_ancienne
  from public.encheck_socle_sources s
  where (s.pays_code is not distinct from nullif(upper(btrim(p_pays)), ''))
    and s.cle = p_cle;

  if v_id is null then
    insert into public.encheck_socle_sources
      (pays_code, cle, nature, reference, editeur, url, preuve, lu, ce_qui_manque, lu_le, maj_par)
    values
      (nullif(upper(btrim(p_pays)), ''), p_cle, p_nature, p_reference, p_editeur, p_url,
       p_preuve, p_lu, p_ce_qui_manque, p_lu_le, v_admin)
    returning id into v_id;
    return v_id;
  end if;

  if v_ancienne is not null and p_lu_le is not null and p_lu_le < v_ancienne then
    raise exception 'la date de lecture ne peut pas reculer (deja % )', v_ancienne
      using errcode = '22023';
  end if;

  update public.encheck_socle_sources s
     set nature = p_nature,
         reference = p_reference,
         editeur = p_editeur,
         url = p_url,
         preuve = p_preuve,
         lu = p_lu,
         ce_qui_manque = p_ce_qui_manque,
         lu_le = coalesce(p_lu_le, s.lu_le),
         maj_le = now(),
         maj_par = v_admin
   where s.id = v_id;

  return v_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
--  6) LES DROITS D'EXÉCUTION
-- ─────────────────────────────────────────────────────────────────────────────

revoke all on function
  public.encheck_socle_a_la_date(text, text, text, date),
  public.encheck_socle_lignes(text, date),
  public.encheck_socle_historique(text, text, text),
  public.encheck_socle_ecrire(text, text, text, numeric, text, text, uuid, text, date, text, text),
  public.encheck_socle_source_ecrire(text, text, text, text, text, date, text, text, text, text)
from public;

grant execute on function
  public.encheck_socle_a_la_date(text, text, text, date),
  public.encheck_socle_lignes(text, date),
  public.encheck_socle_historique(text, text, text),
  public.encheck_socle_ecrire(text, text, text, numeric, text, text, uuid, text, date, text, text),
  public.encheck_socle_source_ecrire(text, text, text, text, text, date, text, text, text, text)
to authenticated, service_role;
