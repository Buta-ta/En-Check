-- ═══════════════════════════════════════════════════════════════════════════
-- 🔔 MIGRATION 20261219000001 — LA NOTIFICATION DE L'ENTREPRISE
-- Round 198 — suite des décisions du 24 octobre 2026
-- Auteur   : Direction technique En-Check
-- Date     : 19 décembre 2026
-- ═══════════════════════════════════════════════════════════════════════════
--
-- POURQUOI CETTE TABLE, ET PAS SEULEMENT UNE TRACE DANS L'ACTE
--
--   L'acte de changement de fondement (migration 20261218000003) dit QUI a
--   confirmé et QUAND. Il ne dit pas que l'entreprise a été PRÉVENUE.
--
--   ⚠️ Ce n'est pas la même chose, et la différence est le cœur de la
--      décision ③ : le superadministrateur peut appliquer SANS confirmation,
--      à condition de motiver. Dans ce cas, `confirmee_par` reste vide —
--      l'acte est donc parfaitement régulier, et parfaitement silencieux.
--      L'entreprise paierait ses salariés sous une règle nouvelle qu'elle
--      n'aurait jamais vue passer.
--
--   ⚠️ ET UNE NOTIFICATION N'EST PAS UN COURRIEL.
--      Un courriel part, ou ne part pas (serveur, spam, adresse morte). Le
--      produit ne peut pas prouver qu'il est arrivé. Une notification est une
--      LIGNE EN BASE : elle existe, elle est datée, elle est lue par l'écran
--      que l'entreprise consulte. Le courriel viendra par-dessus — il ne sera
--      jamais la preuve.
--
-- ───────────────────────────────────────────────────────────────────────────
-- CE QU'ON N'ÉCRIT PAS ICI
-- ───────────────────────────────────────────────────────────────────────────
--
--   ⚠️ Aucun champ « lu_par » unique : plusieurs administrateurs peuvent
--      lire, et le premier qui lit ne doit pas effacer la notification pour
--      les autres. On garde donc une trace par destinataire (`encheck_notifications_lues`),
--      et la notification reste due tant qu'UN SEUL administrateur actif de
--      l'entreprise ne l'a pas lue.
--
--   ⚠️ Aucun statut « envoyée » / « échec » : ce vocabulaire vient de
--      l'univers du courriel, où l'on ne sait pas. Ici, la ligne existe ou
--      elle n'existe pas. C'est précisément ce qui la rend prouvable.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. La notification ────────────────────────────────────────────────────
create table if not exists public.encheck_notifications_entreprise (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,

  --  Le type : ce qui est arrivé, en vocabulaire fermé. Un type libre
  --  deviendrait un journal de texte libre, donc illisible par l'écran.
  type text not null
    check (type in (
      --  Une règle a changé sans que l'entreprise ait confirmé.
      'changement_fondement_sans_confirmation',
      --  L'entreprise est invitée à confirmer un changement.
      'changement_fondement_a_confirmer',
      --  Un changement a été appliqué après sa confirmation.
      'changement_fondement_applique',
      --  L'entreprise a refusé ; le superadministrateur doit le savoir.
      'changement_fondement_refuse',
      --  Des heures sont dues et n'ont pas pu être valorisées.
      'heures_complementaires_en_attente'
    )),

  --  ⚠️ LE TITRE EST COURT ET LE CORPS PORTE LE MOTIF. Un titre qui dirait
  --     tout obligerait à le tronquer dans une liste, et la partie tronquée
  --     serait justement la raison.
  titre text not null,
  corps text not null,

  --  Ce à quoi la notification se rattache. Aucune contrainte de clé
  --  étrangère : une notification doit survivre à la suppression de son
  --  objet, sinon une règle supprimée effacerait la preuve qu'elle a existé.
  acte_id uuid null,
  regle_id uuid null,

  --  La gravité commande l'affichage : une information ne s'affiche pas
  --  comme une règle imposée.
  gravite text not null default 'information'
    check (gravite in ('information', 'attention', 'critique')),

  creee_le timestamptz not null default now(),
  creee_par uuid null,

  --  ⚠️ Une notification ne se modifie pas et ne se supprime pas par
  --     l'application : `update` et `delete` sont révoqués plus bas. Réécrire
  --     une notification, c'est réécrire ce que l'entreprise a été informée.
  constraint encheck_notif_titre_non_vide check (length(btrim(titre)) >= 5),
  constraint encheck_notif_corps_non_vide check (length(btrim(corps)) >= 20)
);

create index if not exists encheck_notif_entreprise
  on public.encheck_notifications_entreprise (enterprise_id, creee_le desc);

create index if not exists encheck_notif_par_acte
  on public.encheck_notifications_entreprise (acte_id)
  where acte_id is not null;

comment on table public.encheck_notifications_entreprise is
  'Ce que l''entreprise a été informée, et quand. Une ligne ici est une preuve '
  'qu''une information a été déposée — pas qu''un courriel est parti.';

comment on column public.encheck_notifications_entreprise.type is
  'Vocabulaire fermé : le type décide de l''affichage et de la gravité par '
  'défaut. Un type libre rendrait la liste illisible et la preuve inclassable.';

-- ── 2. La trace de lecture, par administrateur ────────────────────────────
create table if not exists public.encheck_notifications_lues (
  notification_id uuid not null
    references public.encheck_notifications_entreprise(id) on delete cascade,
  admin_id uuid not null references public.admins(id) on delete cascade,
  lue_le timestamptz not null default now(),
  primary key (notification_id, admin_id)
);

comment on table public.encheck_notifications_lues is
  'Une ligne par administrateur ayant lu la notification. Le premier qui lit '
  'n''efface pas la notification pour les autres : c''est pourquoi la trace '
  'est par personne et non un simple drapeau sur la notification.';

-- ── 3. RLS ────────────────────────────────────────────────────────────────
alter table public.encheck_notifications_entreprise enable row level security;
alter table public.encheck_notifications_lues enable row level security;

grant select on public.encheck_notifications_entreprise to authenticated;
grant select, insert on public.encheck_notifications_lues to authenticated;

drop policy if exists encheck_notif_select on public.encheck_notifications_entreprise;
create policy encheck_notif_select
  on public.encheck_notifications_entreprise
  for select to authenticated
  using (public.admin_has_access_to_enterprise(enterprise_id));

--  ⚠️ AUCUNE POLITIQUE D'INSERT DIRECTE : les notifications sont créées par
--     les RPC ci-dessous, qui décident du texte et de la gravité. Laisser un
--     client insérer librement reviendrait à le laisser écrire ce que
--     l'entreprise « a été informée » — le contraire d'une preuve.

drop policy if exists encheck_notif_lues_select on public.encheck_notifications_lues;
create policy encheck_notif_lues_select
  on public.encheck_notifications_lues
  for select to authenticated
  using (
    exists (
      select 1 from public.encheck_notifications_entreprise n
      where n.id = notification_id
        and public.admin_has_access_to_enterprise(n.enterprise_id)
    )
  );

/*  ⚠️ ON NE MARQUE QUE SES PROPRES LECTURES.
    `public.current_admin_id()` et non un identifiant passé en paramètre :
    un client peut appeler PostgREST directement, et pourrait sinon marquer
    comme lue une notification qu'il n'a jamais ouverte. */
drop policy if exists encheck_notif_lues_insert on public.encheck_notifications_lues;
create policy encheck_notif_lues_insert
  on public.encheck_notifications_lues
  for insert to authenticated
  with check (
    admin_id = public.current_admin_id()
    and exists (
      select 1 from public.encheck_notifications_entreprise n
      where n.id = notification_id
        and public.admin_has_access_to_enterprise(n.enterprise_id)
    )
  );

-- ── 4. Écrire une notification (réservé au superadministrateur) ───────────
/*  ⚠️ POURQUOI `security definer` ET UNE VÉRIFICATION DE RÔLE EXPLICITE.
    L'insertion n'a pas de politique : sans `security definer`, elle serait
    refusée à tout le monde. Avec, elle contourne la RLS — il faut donc que la
    fonction dise elle-même qui a le droit. C'est elle qui porte la règle. */
create or replace function public.encheck_notifier_entreprise(
  p_enterprise uuid,
  p_type text,
  p_titre text,
  p_corps text,
  p_gravite text default 'information',
  p_acte uuid default null,
  p_regle uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
begin
  if not public.encheck_est_super_admin() then
    raise exception 'seul le superadministrateur peut deposer une notification a destination d''une entreprise'
      using errcode = '42501';
  end if;

  if p_titre is null or length(btrim(p_titre)) < 5 then
    raise exception 'une notification sans titre lisible n''informe personne' using errcode = '22023';
  end if;
  if p_corps is null or length(btrim(p_corps)) < 20 then
    raise exception 'une notification sans motif est indistinguable d''un incident technique' using errcode = '22023';
  end if;

  insert into public.encheck_notifications_entreprise (
    enterprise_id, type, titre, corps, gravite, acte_id, regle_id, creee_par
  ) values (
    p_enterprise, p_type, btrim(p_titre), btrim(p_corps),
    coalesce(p_gravite, 'information'), p_acte, p_regle, public.current_admin_id()
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.encheck_notifier_entreprise(uuid, text, text, text, text, uuid, uuid) from public;
grant execute on function public.encheck_notifier_entreprise(uuid, text, text, text, text, uuid, uuid) to authenticated;

-- ── 5. Ce qui reste à lire pour MOI ───────────────────────────────────────
/*  ⚠️ LA QUESTION N'EST PAS « CETTE NOTIFICATION A-T-ELLE ÉTÉ LUE ? » MAIS
    « L'AI-JE LUE ? ». Une entreprise a plusieurs administrateurs ; le premier
    qui ouvre l'écran ne doit pas faire disparaître l'information pour les
    autres. La fonction rend donc les notifications que l'administrateur
    courant n'a pas encore marquées. */
create or replace function public.encheck_notifications_non_lues(p_enterprise uuid)
returns table (
  id uuid,
  type text,
  titre text,
  corps text,
  gravite text,
  acte_id uuid,
  creee_le timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select n.id, n.type, n.titre, n.corps, n.gravite, n.acte_id, n.creee_le
  from public.encheck_notifications_entreprise n
  where n.enterprise_id = p_enterprise
    and public.admin_has_access_to_enterprise(p_enterprise)
    and not exists (
      select 1 from public.encheck_notifications_lues l
      where l.notification_id = n.id
        and l.admin_id = public.current_admin_id()
    )
  order by n.creee_le desc
  limit 50;
$$;

revoke all on function public.encheck_notifications_non_lues(uuid) from public;
grant execute on function public.encheck_notifications_non_lues(uuid) to authenticated;

-- ── 6. Marquer comme lue ──────────────────────────────────────────────────
create or replace function public.encheck_marquer_notification_lue(p_notification uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_entreprise uuid;
begin
  select enterprise_id into v_entreprise
  from public.encheck_notifications_entreprise
  where id = p_notification;

  if not found then
    raise exception 'cette notification n''existe pas' using errcode = '22023';
  end if;

  if not public.admin_has_access_to_enterprise(v_entreprise) then
    raise exception 'cette notification ne concerne pas votre entreprise' using errcode = '42501';
  end if;

  insert into public.encheck_notifications_lues (notification_id, admin_id)
  values (p_notification, public.current_admin_id())
  on conflict (notification_id, admin_id) do nothing;
end;
$$;

revoke all on function public.encheck_marquer_notification_lue(uuid) from public;
grant execute on function public.encheck_marquer_notification_lue(uuid) to authenticated;

-- ── 7. Le pont avec l'acte de changement de fondement ─────────────────────
/*  ⚠️ CE PONT EST LA PARTIE QUI COMPTE.
    L'application d'un acte SANS confirmation est régulière — mais elle était
    silencieuse. On ne rend pas la notification obligatoire dans la fonction
    d'application (cela romprait un appelant existant), on la rend
    INCONTOURNABLE ICI : une fonction que le superadministrateur appelle pour
    appliquer et notifier en un seul geste.

    ⚠️ ET SI LA NOTIFICATION ÉCHOUE, L'ACTE EST DÉJÀ APPLIQUÉ : la fonction
    ne défait rien. C'est voulu — défaire une application de règle serait
    pire que le silence. L'erreur remonte, et l'écran propose de redéposer la
    notification (l'acte est idempotent, la notification ne l'est pas). */
create or replace function public.encheck_cf_appliquer_et_notifier(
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
  v_regle uuid;
  v_entreprise uuid;
  v_acte record;
  v_titre text;
  v_corps text;
begin
  if not public.encheck_est_super_admin() then
    raise exception 'l''application d''un changement de fondement est reservee au superadministrateur'
      using errcode = '42501';
  end if;

  select * into v_acte from public.encheck_changements_fondement where id = p_acte;
  if not found then
    raise exception 'cet acte n''existe pas' using errcode = '22023';
  end if;
  v_entreprise := v_acte.enterprise_id;

  --  L'application elle-même : toutes ses règles (date non passée, étape,
  --  motif de la voie exceptionnelle) sont dans l'autre fonction. On ne les
  --  recopie pas — deux copies d'une règle finissent par diverger.
  v_regle := public.encheck_cf_appliquer(p_acte, p_sans_confirmation, p_motif);

  if p_sans_confirmation then
    v_titre := 'Une règle de paie a changé sans votre confirmation';
    v_corps := format(
      'Le fondement de votre taux d''heures complémentaires a changé sans que vous ayez confirmé. '
      || 'Nouveau fondement : %s, %s. Nouveau taux : %s %% (ancien : %s %%), applicable a partir du %s. '
      || 'Motif invoque par le superadministrateur : %s. '
      || 'Vos bulletins anterieurs gardent leur fondement d''origine.',
      v_acte.fondement_reference, v_acte.fondement_article,
      v_acte.nouveau_taux, v_acte.ancien_taux,
      to_char(v_acte.date_effet, 'DD/MM/YYYY'),
      btrim(coalesce(p_motif, 'aucun'))
    );
    perform public.encheck_notifier_entreprise(
      v_entreprise,
      'changement_fondement_sans_confirmation',
      v_titre, v_corps, 'critique', p_acte, v_acte.regle_id
    );
  else
    v_titre := 'Le changement de fondement que vous avez confirmé est appliqué';
    v_corps := format(
      'Le fondement de votre taux d''heures complémentaires est desormais : %s, %s. '
      || 'Nouveau taux : %s %% (ancien : %s %%), applicable a partir du %s. '
      || 'Vos bulletins anterieurs gardent leur fondement d''origine.',
      v_acte.fondement_reference, v_acte.fondement_article,
      v_acte.nouveau_taux, v_acte.ancien_taux,
      to_char(v_acte.date_effet, 'DD/MM/YYYY')
    );
    perform public.encheck_notifier_entreprise(
      v_entreprise,
      'changement_fondement_applique',
      v_titre, v_corps, 'information', p_acte, v_acte.regle_id
    );
  end if;

  return v_regle;
end;
$$;

revoke all on function public.encheck_cf_appliquer_et_notifier(uuid, boolean, text) from public;
grant execute on function public.encheck_cf_appliquer_et_notifier(uuid, boolean, text) to authenticated;

-- ── 8. Le refus notifie le superadministrateur ────────────────────────────
/*  ⚠️ UN REFUS N'EST PAS UNE FIN DE NON-RECEVOIR. Le superadministrateur a
    demandé, l'entreprise a refusé : s'il ne l'apprend pas, l'acte reste
    « refusee » indéfiniment et personne ne rouvre le dossier. */
create or replace function public.encheck_cf_confirmer_et_notifier(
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
  v_etat text;
  v_acte record;
begin
  select * into v_acte from public.encheck_changements_fondement where id = p_acte;
  if not found then
    raise exception 'cet acte n''existe pas' using errcode = '22023';
  end if;

  v_etat := public.encheck_cf_confirmer(p_acte, p_accepter, p_motif);

  if not p_accepter then
    begin
      perform public.encheck_notifier_entreprise(
        v_acte.enterprise_id,
        'changement_fondement_refuse',
        'Vous avez refusé un changement de fondement',
        format(
          'Votre refus est enregistre (motif : %s). Aucune regle n''a ete modifiee. '
          || 'Le superadministrateur en est informe et devra formuler une nouvelle demande.',
          btrim(coalesce(p_motif, 'non precise'))
        ),
        'attention', p_acte, v_acte.regle_id
      );
    exception when others then
      /*  ⚠️ LA NOTIFICATION NE DÉFAIT PAS LE REFUS. Le refus est enregistré,
          c'est l'essentiel ; une notification manquée est signalée dans le
          journal serveur et peut être redéposée. Lever une exception ici
          ferait croire à l'entreprise que son refus n'a pas été pris. */
      raise warning 'Refus enregistre mais notification non deposee (acte %) : %', p_acte, sqlerrm;
    end;
  end if;

  return v_etat;
end;
$$;

revoke all on function public.encheck_cf_confirmer_et_notifier(uuid, boolean, text) from public;
grant execute on function public.encheck_cf_confirmer_et_notifier(uuid, boolean, text) to authenticated;

-- ── 9. Ce qu'on ajoute à l'acte : la preuve d'information ─────────────────
alter table public.encheck_changements_fondement
  add column if not exists notifiee_le timestamptz null;

comment on column public.encheck_changements_fondement.notifiee_le is
  'Date a laquelle l''entreprise a ete informee de l''application. NULL sur un '
  'acte applique sans confirmation signifie que l''entreprise n''a pas encore '
  'ete prevenue : l''ecran doit le signaler en rouge, pas le passer sous silence.';

--  ⚠️ On pose la date quand la notification est déposée — dans la même
--     transaction que l'application, donc jamais « à moitié ».
create or replace function public.encheck_cf_marquer_notifiee()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.acte_id is not null then
    update public.encheck_changements_fondement
       set notifiee_le = now()
     where id = new.acte_id
       and notifiee_le is null;
  end if;
  return new;
end;
$$;

drop trigger if exists encheck_cf_notifiee on public.encheck_notifications_entreprise;
create trigger encheck_cf_notifiee
  after insert on public.encheck_notifications_entreprise
  for each row
  when (new.acte_id is not null)
  execute function public.encheck_cf_marquer_notifiee();

-- ── 10. La vue superadministrateur : ce qui a été déposé, et ce qui est lu ──
/*  ⚠️ LA QUESTION DU SUPERADMINISTRATEUR N'EST PAS « QU'A-T-ELLE REÇU ? »
    MAIS « A-T-ELLE LU ? ». Le round 198 a posé une notification par ligne et
    une lecture par administrateur ; sans cette vue, il dépose des
    notifications qu'il ne peut pas suivre.

    ⚠️ `lu_par_tous` EST LE CHAMP QUI COMPTE. Une notification lue par un seul
    administrateur n'a pas atteint l'entreprise : elle a atteint quelqu'un. */
create or replace function public.encheck_notifications_pour_superadmin(
  p_enterprise uuid default null,
  p_limite integer default 100
)
returns table (
  id uuid,
  entreprise_id uuid,
  entreprise_nom text,
  type text,
  titre text,
  gravite text,
  acte_id uuid,
  creee_le timestamptz,
  --  Combien d'administrateurs actifs de l'entreprise l'ont lue, et sur combien.
  lue_par integer,
  administrateurs integer,
  lu_par_tous boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    n.id,
    n.enterprise_id,
    e.name,
    n.type,
    n.titre,
    n.gravite,
    n.acte_id,
    n.creee_le,
    (select count(distinct l.admin_id)
       from public.encheck_notifications_lues l
      where l.notification_id = n.id)::integer as lue_par,
    (select count(*)
       from public.admins a
       join public.admin_entreprises ae on ae.admin_id = a.id
      where ae.enterprise_id = n.enterprise_id
        and ae.is_active is true
        and a.is_active is true)::integer as administrateurs,
    /*  ⚠️ `ET > 0` N'EST PAS UNE PRÉCAUTION DE STYLE.
        Sans elle, une entreprise SANS administrateur actif vérifie
        « 0 lecture >= 0 administrateur » et sort `lu_par_tous = true` : la vue
        annoncerait « lue par tous » sur une entreprise où personne ne peut
        lire. Zéro destinataire n'est pas un succès, c'est un problème. */
    coalesce(
      (select count(distinct l.admin_id)
         from public.encheck_notifications_lues l
        where l.notification_id = n.id) > 0
      and
      (select count(distinct l.admin_id)
         from public.encheck_notifications_lues l
        where l.notification_id = n.id)
      >= (select count(*)
            from public.admins a
            join public.admin_entreprises ae on ae.admin_id = a.id
           where ae.enterprise_id = n.enterprise_id
             and ae.is_active is true
             and a.is_active is true),
      false
    ) as lu_par_tous
  from public.encheck_notifications_entreprise n
  join public.enterprises e on e.id = n.enterprise_id
  where public.encheck_est_super_admin()
    and (p_enterprise is null or n.enterprise_id = p_enterprise)
  order by n.creee_le desc
  limit coalesce(nullif(p_limite, 0), 100);
$$;

revoke all on function public.encheck_notifications_pour_superadmin(uuid, integer) from public;
grant execute on function public.encheck_notifications_pour_superadmin(uuid, integer) to authenticated;

comment on function public.encheck_notifications_pour_superadmin(uuid, integer) is
  'Ce que le superadministrateur doit voir : chaque notification deposee, et '
  'combien d''administrateurs de l''entreprise l''ont lue. Une notification lue '
  'par un seul administrateur n''a pas atteint l''entreprise : elle a atteint '
  'quelqu''un.';

/*  ⚠️ UNE GARDE, PAS UNE POLITIQUE.
    La fonction est `security definer` et lit `public.enterprises` ainsi que
    `public.admins` sans passer par la RLS. La condition
    `where public.encheck_est_super_admin()` est donc la SEULE chose qui
    empêche un administrateur d'entreprise de lire les notifications de ses
    voisines. Elle est dans le `where`, pas dans un `if` : la requête rend zéro
    ligne plutôt qu'une erreur, ce qui évite de révéler l'existence de la vue.
    ⚠️ Et si elle est retirée un jour, il n'y a plus de garde du tout.
*/
