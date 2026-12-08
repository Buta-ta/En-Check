-- ═══════════════════════════════════════════════════════════════════════════
-- 🔒 SUPPRIMER UNE BORNE NE REND PAS LA PAROLE À SA TABLETTE
--
-- Le défaut, constaté le 8 décembre en suivant la base plutôt que l'écran :
--
--   1. on révoque « Borne 1 »           → ses pointages sont coupés
--   2. l'écran propose « Supprimer »    → et ne l'empêche pas
--   3. la ligne `pointage_bornes` part  → plus aucun `device_alias`
--   4. la tablette reporte              → le déclencheur ne trouve plus de
--                                         borne révoquée, LAISSE PASSER
--
-- L'information qui permettait de refuser était détruite avec la borne.
-- La révocation s'évaporait au moment le plus naturel : le nettoyage.
--
-- ⚠️ POURQUOI NE PAS EMPÊCHER LA SUPPRESSION, TOUT SIMPLEMENT ?
--
--    Parce que la suppression est ce qu'on fait d'une borne volée, perdue,
--    ou d'un ancien emplacement. La refuser obligerait à garder à vie des
--    lignes mortes dans le parc. On préfère garder le SOUVENIR, pas la borne.
--
-- ⚠️ CE QU'ON GARDE, ET CE QU'ON NE GARDE PAS.
--
--    On garde : l'identifiant que la tablette envoie, la date où le refus a
--    commencé, l'entreprise. Rien de plus.
--    On ne garde PAS : le moindre secret, la moindre empreinte de jeton.
--    Cette table ne permet pas d'ouvrir une porte — seulement de constater
--    qu'une porte a été fermée, et de continuer à la fermer.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. LE SOUVENIR ────────────────────────────────────────────────────────
create table if not exists public.pointage_bornes_revoquees (
  device_alias   text        primary key,
  enterprise_id  uuid        not null references public.enterprises(id) on delete cascade,
  borne_id       uuid        not null,
  refus_depuis   timestamptz not null,
  supprimee_le   timestamptz not null default now()
);

comment on table public.pointage_bornes_revoquees is
  'Ce qu''il reste d''une borne supprimée : l''identifiant que sa tablette envoie, pour que le refus de pointage lui survive. Aucun secret, aucune empreinte de jeton.';

comment on column public.pointage_bornes_revoquees.device_alias is
  'L''identifiant envoyé par la PWA au pointage. C''est la seule chose qui relie la tablette à sa borne — la garder, c''est garder le refus.';

comment on column public.pointage_bornes_revoquees.borne_id is
  'Identifiant de la borne disparue. Volontairement SANS clé étrangère : la borne n''existe plus, c''est tout l''objet de cette table.';

comment on column public.pointage_bornes_revoquees.refus_depuis is
  'Le moment où cette tablette a commencé d'être refusée : sa révocation, ou la fin de son bail si elle avait seulement expiré. On ne prétend pas qu''elle a été révoquée quand elle ne l''a pas été — mais elle était bien refusée.';

--  Interdite au public, comme les trois tables du parc.
alter table public.pointage_bornes_revoquees enable row level security;
revoke all on public.pointage_bornes_revoquees
  from public, anon, authenticated;

-- ─── 2. LE REFUS COUVRE AUSSI LES BORNES DISPARUES ─────────────────────────
--  Une seule question posée à deux endroits : la borne refuse-t-elle encore,
--  qu'elle soit là ou qu'elle ait été supprimée ?
create or replace function public.encheck_borne_revoquee_pour(p_device_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.pointage_bornes b
     where b.device_alias = btrim(coalesce(p_device_id, ''))
       and (b.revoque_le is not null or b.expire_le <= now())
  ) or exists (
    select 1
      from public.pointage_bornes_revoquees r
     where r.device_alias = btrim(coalesce(p_device_id, ''))
  );
$$;

comment on function public.encheck_borne_revoquee_pour(text) is
  'Vrai si cet appareil est une borne révoquée ou expirée — vivante OU supprimée. Appelé par le déclencheur d''attendances : c''est lui qui coupe le pointage.';

--  ⚠️ La ligne du souvenir vaut refus, qu'elle vienne d'une révocation ou
--     d'une expiration : les deux état ferment le pointage, et supprimer une
--     borne ne doit pas rouvrir ce que l'un ou l'autre avait fermé.

-- ─── 3. LA SUPPRESSION SE SOUVIENT ─────────────────────────────────────────
--  Réécriture du corps, à l'identique, PLUS la transmission du souvenir.
--  Le reste du geste ne bouge pas : même garde super-admin + MFA, même refus
--  d'une borne encore active, même ordre d'écriture (le journal d'abord, la
--  suppression ensuite).
create or replace function public.encheck_borne_supprimer(
  p_borne_id uuid,
  p_motif text
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  actor  uuid;
  b      public.pointage_bornes%rowtype;
begin
  actor := public.encheck_borne_admin_guard();
  if p_motif is null or length(btrim(p_motif)) not between 5 and 500
     or p_motif ~ '(bs1_|bk1_)' then
    raise exception 'Motif requis.';
  end if;

  select * into b
    from public.pointage_bornes
   where id = p_borne_id;
  --  Même garde qu'avant : on ne supprime pas une borne qui pourrait encore
  --  servir. Seulement une borne révoquée, ou dont le bail est passé.
  if not found or (b.revoque_le is null and b.expire_le > now()) then
    raise exception 'Borne introuvable ou encore active : révoquez-la d''abord.';
  end if;

  --  ⚠️ LE MAILLON QUI MANQUAIT. Sans `device_alias`, cette borne n'a jamais
  --  coupé de pointage : il n'y a rien à transmettre, et la table du
  --  souvenir n'a pas à apprendre un nom qu'elle n'aurait pas su garder.
  if b.device_alias is not null then
    insert into public.pointage_bornes_revoquees
      (device_alias, enterprise_id, borne_id, refus_depuis)
    values
      (b.device_alias, b.enterprise_id, b.id, coalesce(b.revoque_le, b.expire_le))
    on conflict (device_alias) do update
      set refus_depuis = least(
                           public.pointage_bornes_revoquees.refus_depuis,
                           excluded.refus_depuis
                         ),
          supprimee_le = now();
  end if;

  insert into public.pointage_borne_events (actor_id, borne_id, action, motif)
  values (actor, p_borne_id, 'deleted', btrim(p_motif));

  delete from public.pointage_borne_sessions where borne_id = p_borne_id;
  delete from public.pointage_bornes where id = p_borne_id;

  return jsonb_build_object('ok', true);
end
$$;

comment on function public.encheck_borne_supprimer(uuid, text) is
  'Supprime une borne déjà révoquée ou expirée. Si elle était reliée, son identifiant entre dans pointage_bornes_revoquees : supprimer ne rend pas la parole à la tablette.';

--  Même surface d'appel qu'avant : le geste reste super-admin + MFA.
revoke execute on function public.encheck_borne_supprimer(uuid, text)
  from anon, public;
grant execute on function public.encheck_borne_supprimer(uuid, text)
  to authenticated;

-- ─── 4. ET SI ON RELIE LE MÊME APPAREIL PLUS TARD ? ────────────────────────
--  Le souvenir est une DETTE, pas une prison. Une tablette qui redevient une
--  borne autorisée doit pouvoir pointer de nouveau — sinon on aurait créé la
--  borne éternellement maudite, et le premier réflexe serait de purger la
--  table à la main, ce qui ramènerait exactement le défaut.
--
--  Même geste humain, mêmes gardes : super-admin + MFA + motif.
create or replace function public.encheck_borne_lier_appareil(
  p_borne_id uuid,
  p_device_id text,
  p_motif text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.encheck_borne_admin_guard();
  v_alias text := btrim(coalesce(p_device_id, ''));
  v_prise text;
begin
  if p_motif is null or length(btrim(p_motif)) not between 5 and 500
     or p_motif ~ '(bs1_|bk1_)' then
    raise exception 'Motif requis.';
  end if;

  if v_alias = '' or length(v_alias) > 128 then
    raise exception 'Identifiant d''appareil invalide.';
  end if;

  select b.device_id into v_prise
    from public.pointage_bornes b
   where b.device_alias = v_alias
     and b.id <> p_borne_id
   limit 1;
  if v_prise is not null then
    return jsonb_build_object(
      'ok', false,
      'raison', 'appareil_deja_lie',
      'a_la_borne', v_prise);
  end if;

  update public.pointage_bornes
     set device_alias = v_alias
   where id = p_borne_id;
  if not found then
    raise exception 'Borne introuvable.';
  end if;

  --  ⚠️ La dette s'efface APRÈS la pose du lien, jamais avant : si l'UPDATE
  --  échoue, la tablette reste refusée. On préfère un refus de trop qu'un
  --  pointage qu'on croyait fermé.
  delete from public.pointage_bornes_revoquees where device_alias = v_alias;

  insert into public.pointage_borne_events (actor_id, borne_id, action, motif)
  values (v_actor, p_borne_id, 'liee', btrim(p_motif));

  return jsonb_build_object('ok', true, 'device_alias', v_alias);
end
$$;

comment on function public.encheck_borne_lier_appareil(uuid, text, text) is
  'Relie une borne autorisée à l''identifiant que sa PWA envoie au pointage, et efface la dette de refus laissée par une borne supprimée du même identifiant.';
