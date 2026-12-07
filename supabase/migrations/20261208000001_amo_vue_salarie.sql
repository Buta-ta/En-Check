-- ═══════════════════════════════════════════════════════════════════════════
-- LA COUVERTURE AMO, VUE PAR LE SALARIÉ
-- ═══════════════════════════════════════════════════════════════════════════
--
-- LE CONSTAT, MESURÉ LE 24 OCTOBRE 2026
--
--   La table `employee_amo` a été créée avec deux politiques RLS :
--   `employee_amo_lecture` et `employee_amo_ecriture`, toutes deux fondées sur
--   `admin_has_access_to_enterprise`. Autrement dit : SEUL UN ADMINISTRATEUR
--   peut lire la couverture d'un salarié.
--
--   Le salarié, lui, ne peut pas voir qui est couvert, pour quel montant, ni
--   à partir de quand. Or l'AMO est une couverture d'ASSURANCE qui le
--   concerne directement : sa part est retenue sur son salaire (décret
--   2025-672, art. 10). Retenir de l'argent à quelqu'un sans qu'il puisse
--   vérifier ce qu'il achète n'est pas acceptable.
--
-- POURQUOI UNE FONCTION, ET PAS UNE POLITIQUE DE PLUS
--
--   Une politique RLS s'ajouterait à celles des admins. Il faudrait exprimer
--   « cet employé est-il celui de la session ? » dans une clause `using`, en
--   joignant `employees` — une table que `anon` et `authenticated` ont appris
--   à ne plus lire depuis l'audit du 24/10.
--
--   `get_current_employee()` existe déjà dans la base et fait exactement ce
--   travail : elle déduit l'employé de `auth.uid()`, vérifie
--   `employee_portal_enabled` et `is_active`, et ne renvoie que
--   (employee_id, enterprise_id). C'est le modèle à suivre.
--
--   ⚠️ LA FONCTION NE PREND AUCUN PARAMÈTRE D'IDENTITÉ.
--      C'est le point capital : il n'y a pas d'identifiant à falsifier.
--      Changer l'URL, ajouter un `?employee_id=`, forger un jeton — rien de
--      tout cela ne change la ligne lue, parce que la ligne est choisie par
--      `auth.uid()` seul.
--
-- CE QUE LA FONCTION NE RENVOIE PAS
--
--   · aucun identifiant d'entreprise :
--   · aucun secret, aucune police complète ;
--   · RIEN quand l'employé n'a pas de couverture — `null`, jamais une ligne
--     vide qui laisserait croire à une couverture de 0 F.
--
-- ⚠️ `null` N'EST PAS « PAS D'AMO ».
--    C'est « aucune couverture enregistrée ». La distinction est portée
--    jusqu'à l'écran, comme partout dans ce dossier.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── Prérequis : la fonction d'identité doit exister ─────────────────────────
--    ⚠️ L'erreur a déjà été commise : un `if exists` a laissé une migration
--       échouer en silence et une table est restée sans aucune politique.
--       Ici, on s'arrête net et on le dit.
do $$
begin
  if not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'get_current_employee'
  ) then
    raise exception
      'get_current_employee() est absente : la vue salarié de l''AMO ne peut pas '
      'déduire l''identité de la session. Migration interrompue volontairement.';
  end if;
end $$;

-- ── La fonction ────────────────────────────────────────────────────────────
create or replace function public.encheck_ma_couverture_amo()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_employee_id uuid;
  v_amo         record;
  v_part_sal    integer;
  v_part_pat    integer;
  v_mensuelle   numeric;
begin
  -- ⭐ L'IDENTITÉ VIENT DE LA SESSION, JAMAIS D'UN PARAMÈTRE.
  select employee_id into v_employee_id
    from public.get_current_employee()
   limit 1;

  -- Pas de session employé valide : on ne dit rien. Pas même « pas de
  -- couverture », qui serait déjà une information sur quelqu'un.
  if v_employee_id is null then
    return null;
  end if;

  select * into v_amo
    from public.employee_amo
   where employee_id = v_employee_id;

  if not found then
    -- ⚠️ Aucune ligne : on renvoie un objet qui DIT l'absence, avec la raison.
    --    Renvoyer `null` ici confondrait « pas de couverture » et « pas de
    --    session », et l'écran ne pourrait plus distinguer les deux.
    return jsonb_build_object(
      'statut',            'aucune_couverture',
      'prime_annuelle',    null,
      'part_employeur_pct', null,
      'part_salariale_mensuelle', null,
      'part_employeur_mensuelle', null,
      'nb_ayants_droit',   null,
      'organisme',         null,
      'date_effet',        null,
      'explication',
        'Aucune couverture AMO n''est enregistrée à votre nom. '
        'L''AMO est obligatoire (décret 2025-672) : signalez-le à votre employeur.'
    );
  end if;

  -- Prime inconnue : l'obligation existe, le montant n'est pas saisi.
  -- ⚠️ On n'applique PAS le tarif de référence : c'est un prix de contrat
  --    collectif, pas un montant dû. L'appliquer reviendrait à annoncer une
  --    retenue que personne n'a signée.
  if v_amo.prime_annuelle is null then
    return jsonb_build_object(
      'statut',            'montant_non_renseigne',
      'prime_annuelle',    null,
      'part_employeur_pct', v_amo.part_employeur_pct,
      'part_salariale_mensuelle', null,
      'part_employeur_mensuelle', null,
      'nb_ayants_droit',   v_amo.nb_ayants_droit,
      'organisme',         v_amo.organisme,
      'date_effet',        v_amo.date_effet,
      'explication',
        'Votre couverture AMO existe, mais le montant de la prime n''est pas '
        'encore renseigné. Votre employeur doit le compléter.'
    );
  end if;

  -- Prime connue : on recalcule les deux parts avec la MÊME règle que le
  -- moteur de paie (arrondi au franc, plancher employeur de 80 %).
  v_mensuelle := v_amo.prime_annuelle / 12;
  v_part_pat := round(v_mensuelle * coalesce(v_amo.part_employeur_pct, 80) / 100);
  v_part_sal := round(v_mensuelle * (100 - coalesce(v_amo.part_employeur_pct, 80)) / 100);

  return jsonb_build_object(
    'statut',             'couvert',
    'prime_annuelle',     v_amo.prime_annuelle,
    'part_employeur_pct', v_amo.part_employeur_pct,
    'part_salariale_mensuelle', v_part_sal,
    'part_employeur_mensuelle', v_part_pat,
    'nb_ayants_droit',    v_amo.nb_ayants_droit,
    'organisme',          v_amo.organisme,
    'date_effet',         v_amo.date_effet,
    'explication',
      'Votre employeur paie la part patronale ; votre part est retenue sur '
      'votre salaire chaque mois.'
  );
end;
$function$;

comment on function public.encheck_ma_couverture_amo() is
  'Couverture AMO du salarié connecté, déduite de sa session. Ne prend aucun '
  'paramètre d''identité : rien à falsifier. Distingue « aucune couverture », '
  '« montant non renseigné » et « couvert ».';

-- ── Droits d'exécution ─────────────────────────────────────────────────────
--    `authenticated` seulement : un visiteur non connecté n'a pas de couverture.
revoke all on function public.encheck_ma_couverture_amo() from public, anon;
grant execute on function public.encheck_ma_couverture_amo() to authenticated;

-- ── Contrôle final : la fonction refuse-t-elle vraiment un anonyme ? ───────
do $$
declare
  v_anon_peut boolean;
begin
  select has_function_privilege(
           'anon', 'public.encheck_ma_couverture_amo()', 'EXECUTE')
    into v_anon_peut;

  if v_anon_peut then
    raise exception 'anon peut exécuter encheck_ma_couverture_amo : la vue salarié fuit';
  end if;
end $$;
