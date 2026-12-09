-- ═══════════════════════════════════════════════════════════════════════════
-- 🔧 UNE SEULE VERSION DE `encheck_borne_lier_appareil`
--
-- Le défaut, constaté le 9 décembre en interrogeant `pg_proc` plutôt qu'en
-- relisant mes migrations :
--
--   la base contenait DEUX fonctions du même nom :
--
--     (uuid, text, text)            ← celle que le client appelle
--     (uuid, text, text, boolean)   ← celle qui porte les gardes
--
--   La première est plus spécifique pour un appel à trois arguments : c'est
--   donc ELLE qui répondait. Or c'est un RETOUR EN ARRIÈRE sur deux gardes
--   du 8 décembre :
--
--     · relier « Borne 1 » — le NOM de la borne — ne levait plus. C'était
--       le bug d'origine : un nom ne coupe aucun pointage ;
--     · un identifiant jamais observé passait sans avertissement : on
--       pouvait croire la révocation armée alors qu'elle ne couvrait rien.
--
-- ⚠️ LA CAUSE, ET ELLE EST DE MOI.
--
--   Dans la migration `20261209000001`, j'ai écrit
--   `create or replace function ... (uuid, text, text)`. Or `create or
--   replace` ne remplace que les fonctions de MÊME SIGNATURE. Avec trois
--   arguments, il en a créé une SECONDE, à côté de celle qui existe.
--   La migration 000004 avait pris soin de `drop` l'ancienne avant de
--   changer de signature ; je ne l'ai pas fait.
--
-- ⚠️ ET POURQUOI AUCUN TEST NE L'A VU.
--
--   `borneRattachementVeridique.test.js` lit la migration 000004 — un
--   fichier. Il reste vert quoi qu'il arrive dans la base. Un test vert ne
--   prouve pas que PostgreSQL est d'accord ; il prouve qu'un fichier
--   contient ce qu'on attend. C'est exactement le piège de la page blanche.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. RETIRER L'ORPHELINE ────────────────────────────────────────────────
--  ⚠️ Sans ce `drop`, recréer la version à quatre arguments laisserait les
--  deux en place, et l'ambiguïté reviendrait au premier appel.
drop function if exists public.encheck_borne_lier_appareil(uuid, text, text);

-- ─── 2. LA SEULE FONCTION, AVEC LES DEUX COMPORTEMENTS ─────────────────────
--  Corps repris à l'identique de la migration 000004 (gardes du 8/12),
--  PLUS l'effacement de la dette ajouté par 20261209000001. Rien d'autre :
--  aucune garde retirée, aucun message réécrit.
create or replace function public.encheck_borne_lier_appareil(
  p_borne_id uuid,
  p_device_id text,
  p_motif text,
  p_confirme boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor   uuid := public.encheck_borne_admin_guard();
  v_alias   text := btrim(coalesce(p_device_id, ''));
  v_prise   text;
  v_ent     uuid;
  v_nom     text;
  v_connu   boolean;
begin
  if p_motif is null or length(btrim(p_motif)) not between 5 and 500
     or p_motif ~ '(bs1_|bk1_)' then
    raise exception 'Motif requis.';
  end if;

  if v_alias = '' or length(v_alias) > 128 then
    raise exception 'Identifiant d''appareil invalide.';
  end if;

  select b.enterprise_id, b.device_id into v_ent, v_nom
    from public.pointage_bornes b
   where b.id = p_borne_id;
  if v_ent is null then
    raise exception 'Borne introuvable.';
  end if;

  --  ⚠️ LE PIÈGE DU 7 DÉCEMBRE, FERMÉ ICI.
  --  « Borne 1 » est le NOM que l'administrateur a donné à la borne. La
  --  tablette, elle, s'annonce sous un UUID. Rattacher une borne à son
  --  propre nom produit un lien vert qui ne couvre rien — le pire état :
  --  révoquer devient inoffensif sans que personne ne s'en aperçoive.
  if lower(v_alias) = lower(v_nom) then
    raise exception
      '« % » est le nom de cette borne, pas l''identifiant qu''envoie la tablette. Choisissez un appareil proposé, ou l''identifiant affiché par la tablette.',
      v_nom;
  end if;

  if exists (select 1 from public.pointage_bornes b
              where lower(b.device_id) = lower(v_alias)) then
    raise exception
      '« % » est le nom d''une autre borne. Rattacher à un nom ne couvre aucun pointage.',
      v_alias;
  end if;

  --  Déjà pris par une AUTRE borne ? On refuse, et on dit laquelle.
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

  --  Cet identifiant a-t-il DÉJÀ été vu ? Un appareil jamais observé n'est
  --  pas forcément faux — il peut être neuf. Mais on ne l'accepte pas sans
  --  un « oui » explicite, sinon on réintroduit le défaut par la porte d'à
  --  côté : un lien qu'on croit vrai et qui ne couvre rien.
  select exists (
    select 1 from public.mobile_devices d
     where d.device_id = v_alias
    union all
    select 1 from public.attendances a
     where a.device_id = v_alias and a.enterprise_id = v_ent
    union all
    select 1 from public.employee_sessions s
     where s.device_id = v_alias and s.enterprise_id = v_ent
  ) into v_connu;

  if not v_connu and not coalesce(p_confirme, false) then
    return jsonb_build_object(
      'ok', false,
      'raison', 'appareil_inconnu',
      'avertissement', 'Cet identifiant n''a jamais été observé pour cette entreprise. Si vous le rattachez, révoquer la borne ne coupera rien tant qu''il ne correspondra pas à un appareil réel.');
  end if;

  update public.pointage_bornes
     set device_alias = v_alias
   where id = p_borne_id;

  --  ⚠️ LA DETTE S'EFFACE APRÈS LA POSE DU LIEN, JAMAIS AVANT.
  --  Si l'UPDATE échoue, la tablette reste refusée : on préfère un refus de
  --  trop qu'un pointage qu'on croyait fermé. Sans cet effacement, une
  --  tablette réinstallée pointerait dans le vide pour toujours, et le
  --  premier réflexe serait de purger la table à la main — ce qui ramènerait
  --  le défaut du 8 décembre.
  delete from public.pointage_bornes_revoquees where device_alias = v_alias;

  insert into public.pointage_borne_events(actor_id, borne_id, action, motif)
  values (v_actor, p_borne_id, 'liee', btrim(p_motif));

  return jsonb_build_object(
    'ok', true,
    'device_alias', v_alias,
    'connu', v_connu);
end;
$$;

comment on function public.encheck_borne_lier_appareil(uuid, text, text, boolean) is
  'Rattache une borne à l''identifiant que sa PWA envoie au pointage. Refuse un nom de borne, exige une confirmation pour un appareil jamais observé, et efface la dette de refus laissée par une borne supprimée du même identifiant.';

-- ─── 3. LES DROITS ─────────────────────────────────────────────────────────
--  ⚠️ `from public` NE SUFFIT PAS — mesuré le 7 décembre : `anon` gardait
--  l'exécution. On retire aussi explicitement à `anon`.
revoke all on function public.encheck_borne_lier_appareil(uuid, text, text, boolean)
  from public;
revoke execute on function public.encheck_borne_lier_appareil(uuid, text, text, boolean)
  from anon;
grant execute on function public.encheck_borne_lier_appareil(uuid, text, text, boolean)
  to authenticated, service_role;

-- ─── 4. LA SONDE INTERNE N'EST PAS UNE PORTE PUBLIQUE ──────────────────────
--  `encheck_borne_revoquee_pour` répond « cet identifiant est-il une borne
--  révoquée ? ». Un visiteur non connecté pouvait la poser à `anon` et
--  obtenir oui/non : de quoi sonder quels identifiants sont des bornes
--  d'une entreprise. Elle n'est appelée QUE par le déclencheur d'`attendances`
--  et par la supervision, tous deux en SECURITY DEFINER. On la ferme.
--
--  ⚠️ Le déclencheur continue de fonctionner : un déclencheur s'exécute avec
--  les droits de la fonction qu'il appelle (SECURITY DEFINER), jamais avec
--  ceux de l'appelant.
revoke execute on function public.encheck_borne_revoquee_pour(text) from anon;

-- ─── 5. LE CONSTAT, ÉCRIT POUR QUE LA BASE LE DISE ─────────────────────────
comment on schema public is
  'Migration 20261209000002 : une seule version de encheck_borne_lier_appareil (4 arguments), ancienne version à 3 arguments retirée. encheck_borne_revoquee_pour retirée à anon.';
