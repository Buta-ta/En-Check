-- ═══════════════════════════════════════════════════════════════════════════
-- ⚖️ MIGRATION 20261218000003 — L'ACTE DE CHANGEMENT DE FONDEMENT
-- Décisions du 24 octobre 2026, validées par le fondateur
-- Auteur   : Direction technique En-Check
-- Date     : 18 décembre 2026
-- ═══════════════════════════════════════════════════════════════════════════
--
-- LE PROBLÈME QUE CE LOT RÉSOUT
--
--   Une entreprise fixe sa règle faute de loi ni de convention (marche 5 du
--   principe de construction). Un jour, on retrouve le texte — convention
--   signée entre-temps, arrêté publié, article mal cherché.
--
--   La tentation est de « promouvoir » la règle : changer sa nature en base, et
--   elle devient du droit. C'est faux POUR TOUJOURS : la paie de mars aurait
--   été calculée selon une règle présentée comme conventionnelle alors
--   qu'aucune convention n'existait en mars. On réécrit le passé, et l'écart
--   ne se voit plus nulle part.
--
-- ⚠️ ON NE TOUCHE AUCUNE LIGNE EXISTANTE.
--   La règle d'entreprise reste `entreprise`, datée, avec son motif. L'acte
--   produit une NOUVELLE version, sous nature `convention`, à la date choisie
--   par le superadministrateur — et jamais dans le passé. Les deux versions
--   coexistent : on peut toujours répondre à « pourquoi ce salarié a-t-il été
--   payé ainsi en mars ? ».
--
-- ───────────────────────────────────────────────────────────────────────────
-- LES TROIS DÉCISIONS, TELLES QUE VALIDÉES
-- ───────────────────────────────────────────────────────────────────────────
--
--   ① QUI DEMANDE. L'administrateur de l'entreprise fait la demande au
--      superadministrateur.
--
--   ② QUAND ÇA S'APPLIQUE. Le superadministrateur choisit la date, mais la
--      nouvelle règle NE VAUT PAS POUR LE PASSÉ. Une date antérieure au jour
--      de la demande est refusée par la base — pas corrigée, refusée.
--
--   ③ QUI ACCEPTE. Hausse comme baisse : demande de confirmation à
--      l'entreprise, qui doit confirmer. Une fois confirmée, le
--      superadministrateur applique. Il peut aussi appliquer SANS
--      confirmation — mais alors il doit motiver (20 caractères minimum) et
--      l'entreprise est informée quand même.
--
-- ⚠️ ET UN POINT DE SÉCURITÉ : la base ne fait pas confiance à l'écran.
--   L'étape est contrainte, l'acte appliqué ne peut plus changer, et
--   l'application vérifie elle-même ce que le JS vérifie. Un client peut
--   appeler PostgREST directement : ce qui n'est que dans l'écran n'existe pas.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. La table des actes ─────────────────────────────────────────────────
create table if not exists public.encheck_changements_fondement (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,

  --  La version d'entreprise que l'acte vient remplacer par un fondement de
  --  droit. Elle n'est NI modifiée NI supprimée : c'est le point de départ de
  --  la traçabilité, et la réponse à « comment payait-on avant ? ».
  regle_id uuid not null references public.encheck_taux_heures_complementaires(id),

  --  Le fondement retrouvé : une convention, lue, avec son article.
  fondement_nature text not null,
  fondement_reference text not null,
  fondement_article text not null,
  fondement_preuve text not null,
  fondement_url text null,
  fondement_lu_le date null,

  --  Ce qui change, et de combien. ⚠️ Le chiffre est STOCKÉ, pas recalculé :
  --  c'est ce que l'entreprise a lu au moment de confirmer.
  ancien_taux numeric(6, 2) not null,
  nouveau_taux numeric(6, 2) not null,
  sens text not null,

  --  La date d'effet, choisie par le superadministrateur. Contrainte plus bas :
  --  jamais dans le passé.
  date_effet date not null,

  etape text not null default 'demandee'
    check (etape in ('demandee', 'a_confirmer', 'confirmee', 'refusee', 'appliquee')),

  --  Qui a demandé, qui a confirmé, qui a appliqué. Une décision sans auteur
  --  n'est pas une décision, c'est un état.
  demandee_par uuid null,
  demandee_le timestamptz not null default now(),
  confirmee_par uuid null,
  confirmee_le timestamptz null,
  refusee_motif text null,
  appliquee_par uuid null,
  appliquee_le timestamptz null,

  --  La voie exceptionnelle : motif obligatoire, trace obligatoire.
  sans_confirmation boolean not null default false,
  motif_sans_confirmation text null,

  --  La version produite par l'acte, une fois appliqué.
  regle_produite_id uuid null references public.encheck_taux_heures_complementaires(id),

  constraint encheck_cf_fondement_nature check (fondement_nature = 'CONVENTION'),
  constraint encheck_cf_fondement_article check (
    fondement_article ~* '(article|art\.?)[[:space:]]*[0-9]'
  ),
  constraint encheck_cf_fondement_preuve check (
    fondement_preuve in ('LU', 'LU_PARTIELLEMENT')
  ),
  constraint encheck_cf_sens check (sens in ('hausse', 'baisse', 'identique')),
  --  ⚠️ Une hausse ET une baisse exigent la confirmation de l'entreprise.
  --     Le champ existe pour cela, pas pour décorer.
  constraint encheck_cf_application_coherente check (
    etape <> 'appliquee'
    or confirmee_par is not null
    or (sans_confirmation and length(btrim(coalesce(motif_sans_confirmation, ''))) >= 20)
  ),
  constraint encheck_cf_motif_sans_confirmation check (
    not sans_confirmation
    or length(btrim(coalesce(motif_sans_confirmation, ''))) >= 20
  ),
  constraint encheck_cf_regle_produite check (
    etape <> 'appliquee' or regle_produite_id is not null
  )
);

create index if not exists encheck_cf_entreprise
  on public.encheck_changements_fondement (enterprise_id, demandee_le desc);

--  ⚠️ UN SEUL ACTE EN COURS PAR ENTREPRISE ET PAR RÈGLE. Deux demandes
--     concurrentes sur la même règle produiraient deux versions à la même
--     date : la seconde écraserait la première sans que personne ne l'ait vu.
create unique index if not exists encheck_cf_un_seul_en_cours
  on public.encheck_changements_fondement (enterprise_id, regle_id)
  where etape in ('demandee', 'a_confirmer', 'confirmee');

comment on table public.encheck_changements_fondement is
  'Un acte constate qu''une règle fixée par l''entreprise, faute de texte, '
  'trouve enfin un fondement conventionnel. Il ne modifie AUCUNE ligne '
  'existante : la version d''entreprise reste lisible avec sa nature d''origine.';

comment on column public.encheck_changements_fondement.date_effet is
  'Choisie par le superadministrateur, JAMAIS antérieure au jour de la demande : '
  'la nouvelle règle ne vaut pas pour le passé, et les bulletins déjà établis '
  'gardent leur fondement d''origine.';

-- ── 2. RLS : la lecture par l'entreprise, l'écriture par l'admin ──────────
alter table public.encheck_changements_fondement enable row level security;
grant select on public.encheck_changements_fondement to authenticated;

drop policy if exists encheck_cf_select on public.encheck_changements_fondement;
create policy encheck_cf_select
  on public.encheck_changements_fondement
  for select
  to authenticated
  using (public.admin_has_access_to_enterprise(enterprise_id));

drop policy if exists encheck_cf_insert on public.encheck_changements_fondement;
create policy encheck_cf_insert
  on public.encheck_changements_fondement
  for insert
  to authenticated
  with check (public.admin_has_access_to_enterprise(enterprise_id));

--  ⚠️ AUCUNE POLITIQUE `UPDATE` NI `DELETE`. Tout passe par les RPC
--     ci-dessous, qui vérifient l'étape et l'auteur. Une mise à jour directe
--     pourrait sauter une étape (passer de « demandee » à « appliquee » sans
--     jamais confirmer), ce que toute la conception interdit.

-- ── 3. La demande ─────────────────────────────────────────────────────────
create or replace function public.encheck_cf_demander(
  p_enterprise uuid,
  p_regle uuid,
  p_fondement_reference text,
  p_fondement_article text,
  p_fondement_preuve text,
  p_nouveau_taux numeric,
  p_date_effet date,
  p_fondement_url text default null,
  p_fondement_lu_le date default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_regle record;
  v_id uuid;
  v_sens text;
begin
  --  ① L'administrateur de l'entreprise (ou le superadmin) demande.
  if not (public.encheck_est_super_admin() or public.admin_has_access_to_enterprise(p_enterprise)) then
    raise exception 'la demande de changement de fondement est reservee a l''administrateur de l''entreprise'
      using errcode = '42501';
  end if;

  --  ② On ne promeut qu'une règle d'ENTREPRISE, et elle doit exister chez nous.
  select * into v_regle
  from public.encheck_taux_heures_complementaires t
  where t.id = p_regle and t.enterprise_id = p_enterprise;

  if not found then
    raise exception 'cette regle n''existe pas pour cette entreprise'
      using errcode = '22023';
  end if;
  if v_regle.nature <> 'entreprise' then
    raise exception
      'seule une regle fixee par l''entreprise, faute de texte, peut changer de fondement'
      using errcode = '22023';
  end if;

  --  ③ Le fondement retrouvé doit être complet. C'est la même exigence que
  --     pour toute convention : c'est ce qui rend la promotion opposable.
  if p_fondement_article is null
     or p_fondement_article !~* '(article|art\.?)[[:space:]]*[0-9]' then
    raise exception 'une promotion sans article cite n''est pas opposable'
      using errcode = '22023';
  end if;
  if p_fondement_preuve not in ('LU', 'LU_PARTIELLEMENT') then
    raise exception 'une source non lue ne fonde rien, y compris une promotion (niveau recu : %)',
      coalesce(p_fondement_preuve, 'aucun')
      using errcode = '22023';
  end if;
  if p_fondement_reference is null or length(btrim(p_fondement_reference)) = 0 then
    raise exception 'une promotion doit nommer la convention retrouvee'
      using errcode = '22023';
  end if;

  --  ④ 🔴 LA NOUVELLE RÈGLE NE VAUT PAS POUR LE PASSÉ.
  --     ⚠️ Refusée, pas corrigée. Corriger en silence ferait croire au
  --        demandeur qu'il a choisi une date qu'il n'a pas choisie.
  if p_date_effet is null then
    raise exception 'choisissez la date a partir de laquelle la regle retrouvee s''applique'
      using errcode = '22023';
  end if;
  if p_date_effet < current_date then
    raise exception
      'la nouvelle regle ne vaut pas pour le passe : % est anterieure a aujourd''hui (%). Les bulletins deja etablis gardent leur fondement d''origine.',
      p_date_effet, current_date
      using errcode = '22023';
  end if;

  --  ⑤ Le sens. ⚠️ Il est FIGÉ à la demande : c'est ce que l'entreprise lira
  --     en confirmant, et le recalculer plus tard pourrait dire autre chose si
  --     le taux avait bougé entre-temps.
  v_sens := case
    when p_nouveau_taux > v_regle.taux then 'hausse'
    when p_nouveau_taux < v_regle.taux then 'baisse'
    else 'identique'
  end;

  insert into public.encheck_changements_fondement (
    enterprise_id, regle_id,
    fondement_nature, fondement_reference, fondement_article, fondement_preuve,
    fondement_url, fondement_lu_le,
    ancien_taux, nouveau_taux, sens, date_effet,
    etape, demandee_par
  ) values (
    p_enterprise, p_regle,
    'CONVENTION', btrim(p_fondement_reference), p_fondement_article, p_fondement_preuve,
    p_fondement_url, p_fondement_lu_le,
    v_regle.taux, p_nouveau_taux, v_sens, p_date_effet,
    --  ⚠️ Un écart nul n'a pas besoin de confirmation d'entreprise : il n'y a
    --     pas d'impact financier à consentir. Il passe directement à
    --     « confirmee » ? Non : la décision validée exige une confirmation
    --     pour TOUT changement de fondement. On la demande donc aussi — mais
    --     l'écran dira « aucun changement de montant ».
    'a_confirmer', public.current_admin_id()
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.encheck_cf_demander(uuid, uuid, text, text, text, numeric, date, text, date) is
  'Ouvre un acte de changement de fondement. Refuse une date d''effet '
  'anterieure a aujourd''hui : la nouvelle regle ne vaut pas pour le passe.';

-- ── 4. La confirmation (ou le refus) par l'entreprise ─────────────────────
create or replace function public.encheck_cf_confirmer(
  p_acte uuid,
  p_accepter boolean,
  p_motif text default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_acte record;
begin
  select * into v_acte
  from public.encheck_changements_fondement a
  where a.id = p_acte;

  if not found then
    raise exception 'cet acte n''existe pas' using errcode = '22023';
  end if;

  if not (public.encheck_est_super_admin() or public.admin_has_access_to_enterprise(v_acte.enterprise_id)) then
    raise exception 'cette confirmation est reservee a l''entreprise concernee'
      using errcode = '42501';
  end if;

  --  ⚠️ ON NE CONFIRME QUE CE QUI ATTEND. Un acte déjà appliqué ou refusé
  --     est figé : revenir dessus serait réécrire l'histoire des décisions.
  if v_acte.etape not in ('demandee', 'a_confirmer') then
    raise exception 'cet acte est deja au stade « % » : il ne peut plus etre confirme ni refuse', v_acte.etape
      using errcode = '22023';
  end if;

  if p_accepter then
    update public.encheck_changements_fondement
       set etape = 'confirmee',
           confirmee_par = public.current_admin_id(),
           confirmee_le = now()
     where id = p_acte;
    return 'confirmee';
  end if;

  if p_motif is null or length(btrim(p_motif)) < 10 then
    raise exception 'un refus sans motif ne permet aucune nouvelle demande : expliquez en dix caracteres au moins'
      using errcode = '22023';
  end if;

  update public.encheck_changements_fondement
     set etape = 'refusee',
         refusee_motif = btrim(p_motif),
         confirmee_par = public.current_admin_id(),
         confirmee_le = now()
   where id = p_acte;
  return 'refusee';
end;
$$;

-- ── 5. L'application : produire la nouvelle version, sans toucher l'ancienne
create or replace function public.encheck_cf_appliquer(
  p_acte uuid,
  p_sans_confirmation boolean default false,
  p_motif text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_acte record;
  v_regle uuid;
begin
  select * into v_acte
  from public.encheck_changements_fondement a
  where a.id = p_acte;

  if not found then
    raise exception 'cet acte n''existe pas' using errcode = '22023';
  end if;

  --  ① Le superadministrateur applique — c'est la décision validée. Une
  --     entreprise ne peut pas appliquer elle-même une promotion : elle
  --     pourrait se donner un fondement de droit sans que personne ne le
  --     vérifie.
  if not public.encheck_est_super_admin() then
    raise exception 'la promotion d''une regle est reservee au superadministrateur'
      using errcode = '42501';
  end if;

  if v_acte.etape = 'appliquee' then
    raise exception 'cet acte est deja applique : il ne s''applique pas deux fois'
      using errcode = '22023';
  end if;
  if v_acte.etape = 'refusee' then
    raise exception 'l''entreprise a refuse cet acte (motif : %) : il faut une nouvelle demande, pas une application forcee',
      coalesce(v_acte.refusee_motif, 'aucun')
      using errcode = '22023';
  end if;

  --  ② 🔴 LA DATE EST REVÉRIFIÉE ICI. Entre la demande et l'application, des
  --     jours ont passé : une date qui était future peut être devenue passée.
  if v_acte.date_effet < current_date then
    raise exception
      'la date d''effet (%) est desormais passee : renvoyez l''acte avec une date a partir d''aujourd''hui. On ne regularise pas le passe.',
      v_acte.date_effet
      using errcode = '22023';
  end if;

  --  ③ La confirmation, ou la voie exceptionnelle motivée.
  if not p_sans_confirmation then
    if v_acte.etape <> 'confirmee' or v_acte.confirmee_par is null then
      raise exception
        'l''entreprise n''a pas encore confirme. Envoyez la demande de confirmation, ou appliquez par la voie exceptionnelle en la motivant.'
        using errcode = '22023';
    end if;
  else
    if p_motif is null or length(btrim(p_motif)) < 20 then
      raise exception
        'appliquer sans confirmation exige un motif d''au moins vingt caracteres. Une regle changee sans accord et sans raison est indistinguable d''une erreur.'
        using errcode = '22023';
    end if;
  end if;

  --  ④ On écrit la NOUVELLE version, sous nature convention, à la date
  --     choisie. L'ancienne n'est ni modifiée ni supprimée : elle reste
  --     lisible avec sa nature d'entreprise, pour tous les bulletins déjà
  --     établis sous elle.
  insert into public.encheck_taux_heures_complementaires (
    enterprise_id, taux, nature,
    source_reference, source_nature, source_preuve, source_url, source_lu_le,
    article_cite, motif, date_effet, remplace_id, maj_par
  ) values (
    v_acte.enterprise_id, v_acte.nouveau_taux, 'convention',
    v_acte.fondement_reference, v_acte.fondement_nature, v_acte.fondement_preuve,
    v_acte.fondement_url, v_acte.fondement_lu_le,
    v_acte.fondement_article,
    format('Fondement retrouve par acte du %s : %s, %s. Ancienne regle d''entreprise conservee pour le passe.',
           to_char(current_date, 'DD/MM/YYYY'), v_acte.fondement_reference, v_acte.fondement_article),
    v_acte.date_effet, v_acte.regle_id, public.current_admin_id()
  )
  returning id into v_regle;

  update public.encheck_changements_fondement
     set etape = 'appliquee',
         appliquee_par = public.current_admin_id(),
         appliquee_le = now(),
         sans_confirmation = coalesce(p_sans_confirmation, false),
         motif_sans_confirmation = case when p_sans_confirmation then btrim(p_motif) else null end,
         regle_produite_id = v_regle
   where id = p_acte;

  return v_regle;
end;
$$;

-- ── 6. Privilèges ─────────────────────────────────────────────────────────
--  ⚠️ Les RPC sont en `security definer` : on les révoque de PUBLIC et on les
--     accorde à `authenticated` seulement. Un `anon` ne doit pas pouvoir ouvrir
--     un acte de changement de fondement.
revoke all on function public.encheck_cf_demander(uuid, uuid, text, text, text, numeric, date, text, date) from public;
grant execute on function public.encheck_cf_demander(uuid, uuid, text, text, text, numeric, date, text, date) to authenticated;

revoke all on function public.encheck_cf_confirmer(uuid, boolean, text) from public;
grant execute on function public.encheck_cf_confirmer(uuid, boolean, text) to authenticated;

revoke all on function public.encheck_cf_appliquer(uuid, boolean, text) from public;
grant execute on function public.encheck_cf_appliquer(uuid, boolean, text) to authenticated;
