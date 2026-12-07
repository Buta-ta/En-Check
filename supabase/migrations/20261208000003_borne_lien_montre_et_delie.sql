-- ═══════════════════════════════════════════════════════════════════════════
-- LE LIEN SE VOIT, ET LA DÉLIAISON SE CONSIGNE
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Suite de `20261207210321_borne_lien_appareil_et_revocation`.
--
-- CE QUI MANQUAIT
--
--   La colonne `device_alias` existe, le geste `encheck_borne_lier_appareil`
--   aussi, le déclencheur mord. Mais AUCUN écran ne peut poser le lien :
--   `encheck_bornes_lister` ne rend pas `device_alias`, et l'écran ne sait
--   donc pas si une borne est liée — ni qu'elle ne le sera jamais tant que
--   personne n'agit.
--
--   Un bouton « Révoquer » qui ne dit pas qu'il ne coupera rien est
--   exactement le défaut qu'on vient de corriger. Il faut que l'écran le
--   sache, et qu'il puisse le réparer.
--
-- ⚠️ POURQUOI `encheck_bornes_lister` ET PAS `encheck_bornes_etat`
--
--   La supervision d'entreprise lit `encheck_bornes_etat` : elle ne doit pas
--   apprendre l'identifiant interne d'un appareil. Le registre super-admin
--   lit `encheck_bornes_lister`, déjà derrière `encheck_borne_admin_guard`
--   (super-admin + MFA). C'est là que le geste vit, c'est là que le lien
--   s'affiche.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. LE REGISTRE DIT SI LA BORNE EST LIÉE ───────────────────────────────
create or replace function public.encheck_bornes_lister()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.encheck_borne_admin_guard();
  return jsonb_build_object('ok', true, 'bornes', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', id,
             'device_id', device_id,
             'enterprise_id', enterprise_id,
             'expire_le', expire_le,
             'revoque_le', revoque_le,
             'cree_le', cree_le,
             --  L'identifiant sous lequel la PWA écrit ses pointages.
             --  NULL = pas encore liée : révoquer ne coupera PAS le pointage.
             'device_alias', device_alias,
             'liee', device_alias is not null
           ) order by cree_le, id), '[]')
      from public.pointage_bornes));
end
$$;

comment on function public.encheck_bornes_lister() is
  'Le registre super-admin des bornes autorisées. Rend aussi device_alias : sans lui, l''écran ne peut pas dire si révoquer coupera le pointage.';

-- ─── 2. DÉLIER, POUR POUVOIR SE TROMPER ET LE RÉPARER ──────────────────────
--  Une liaison posée sur le mauvais appareil doit pouvoir être défaite.
--  Sans ce geste, la seule sortie serait de supprimer la borne — ce qui
--  efface la trace de l'intervention au lieu de la consigner.
create or replace function public.encheck_borne_delier_appareil(
  p_borne_id uuid,
  p_motif text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor  uuid := public.encheck_borne_admin_guard();
  v_ancien text;
begin
  if p_motif is null or length(btrim(p_motif)) not between 5 and 500
     or p_motif ~ '(bs1_|bk1_)' then
    raise exception 'Motif requis.';
  end if;

  select b.device_alias into v_ancien
    from public.pointage_bornes b
   where b.id = p_borne_id;
  if not found then
    raise exception 'Borne introuvable.';
  end if;
  if v_ancien is null then
    return jsonb_build_object('ok', false, 'raison', 'deja_deliee');
  end if;

  update public.pointage_bornes
     set device_alias = null
   where id = p_borne_id;

  insert into public.pointage_borne_events(actor_id, borne_id, action, motif)
  values (v_actor, p_borne_id, 'deliee', btrim(p_motif));

  --  ⚠️ DÉLIER NE RÉVOQUE PAS. La borne redevient simplement « non liée » :
  --  ses pointages passent de nouveau, comme avant la liaison. C'est un
  --  retour en arrière assumé, et le motif doit le dire — l'écran le
  --  rappelle au moment du geste.
  return jsonb_build_object('ok', true, 'ancien_device_alias', v_ancien);
end;
$$;

comment on function public.encheck_borne_delier_appareil(uuid, text) is
  'Défait la liaison borne ↔ appareil, avec motif consigné. Ne révoque rien : la borne redevient simplement non liée.';

--  ⚠️ `from public` NE SUFFIT PAS. Mesuré en base juste après la première
--  application : `anon` pouvait encore exécuter cette fonction. Un `revoke
--  ... from public` retire le droit au pseudo-rôle PUBLIC, mais `anon` et
--  `authenticated` reçoivent leurs droits par des GRANT explicites posés
--  par Supabase. Il faut les nommer.
revoke all on function public.encheck_borne_delier_appareil(uuid, text) from public;
revoke execute on function public.encheck_borne_delier_appareil(uuid, text) from anon;

grant execute on function public.encheck_borne_delier_appareil(uuid, text)
  to authenticated, service_role;

-- ─── 3. LE MÊME PIÈGE, CORRIGÉ SUR LES GESTES VOISINS ─────────────────────
--  `encheck_borne_lier_appareil` et `encheck_borne_revoquer` étaient
--  exécutables par `anon` : leurs gardes les refusaient, mais laisser une
--  porte fermée à clé reste moins sûr que de ne pas avoir de porte.
revoke execute on function public.encheck_borne_lier_appareil(uuid, text, text) from anon;
revoke execute on function public.encheck_borne_revoquer(uuid, text) from anon, public;
