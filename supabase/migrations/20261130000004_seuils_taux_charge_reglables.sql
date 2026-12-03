-- 📊 LES BORNES DU TAUX DE CHARGE DEVIENNENT RÉGLABLES (faille n°5)
--
-- LE DÉFAUT
--   `20261124000004` a semé `surcharge_pourcent` (110) et
--   `sous_utilisation_pourcent` (70) dans `encheck_reglages_pointage`, en
--   écrivant noir sur blanc : « ce qui change, c'est qu'on peut désormais les
--   régler ». Mesure faite aujourd'hui : c'est FAUX.
--
--     · aucune fonction d'écriture ne les accepte ;
--     · aucun écran ne les montre ;
--     · `encheck_seuil_borne` ne connaît que les deux clés de pause et
--       REFUSERAIT ces deux clés avec « Réglage inconnu » ;
--     · la table est un clé/valeur sans contrainte de plage : une insertion
--       directe accepte n'importe quoi.
--
--   Une entreprise qui travaille structurellement à 115 % reçoit donc toujours
--   « Surcharge détectée », exactement comme avant F4. La promesse était dans
--   le commentaire, pas dans le code.
--
-- CE QUE CE FICHIER FAIT
--   1. `encheck_seuil_borne` apprend les deux clés, avec leurs bornes.
--   2. `encheck_seuil_charge_ecrire` les écrit, avec auteur, date et une trace
--      par champ — la même forme que `encheck_seuil_ecrire`.
--
-- ⚠️ CE SONT DES BORNES DE LECTURE, PAS DE PAIE. Aucun montant n'en dépend :
--   elles décident seulement si un message apparaît dans le bandeau.
--   La cohérence entre les deux est imposée (sous-utilisation < surcharge) :
--   une entreprise ne peut pas recevoir les deux messages pour le même taux.
--
-- ⚠️ LES VALEURS D'USAGE NE CHANGENT PAS : 110 % et 70 %. Rien n'est modifié
--   pour une entreprise qui ne règle rien — c'est vérifié par test.

--  ═════════════════════════════════════════════════════════════════════════
--  1) Les bornes. Reprise INTÉGRALE de `20261105000001`, deux branches
--     ajoutées, les deux branches existantes inchangées.
--  ═════════════════════════════════════════════════════════════════════════

--  ⚠️ Le type de retour reste `integer` : `create or replace` interdit d'en
--  changer, et les pourcentages comme les minutes sont des entiers.
CREATE OR REPLACE FUNCTION public.encheck_seuil_borne(p_cle text, p_valeur numeric)
RETURNS integer
LANGUAGE plpgsql IMMUTABLE
AS $$
BEGIN
  IF p_valeur IS NULL OR p_valeur <> p_valeur THEN  -- NULL ou NaN
    RAISE EXCEPTION 'Valeur manquante pour %', p_cle USING ERRCODE = '22023';
  END IF;

  --  Les seuils de pause sont des minutes entières. Les taux de charge sont
  --  des pourcentages, eux aussi entiers : on garde la même exigence.
  IF p_valeur <> trunc(p_valeur) THEN
    RAISE EXCEPTION 'La valeur de % doit être un nombre entier.', p_cle
      USING ERRCODE = '22023';
  END IF;

  CASE p_cle
    --  0 est permis : « signalée au premier dépassement » est un choix légitime.
    WHEN 'pause_tolerance_minutes' THEN
      IF p_valeur < 0 OR p_valeur > 240 THEN
        RAISE EXCEPTION 'La tolérance doit être comprise entre 0 et 240 minutes.' USING ERRCODE = '22023';
      END IF;
    WHEN 'pause_duree_max_minutes' THEN
      IF p_valeur < 15 OR p_valeur > 600 THEN
        RAISE EXCEPTION 'Le plafond doit être compris entre 15 et 600 minutes.' USING ERRCODE = '22023';
      END IF;
    --  ── F5 : les deux bornes du taux de charge ────────────────────────────
    --  Plancher 1 % : à 0 %, toutes les semaines seraient « en surcharge ».
    --  Plafond 1000 % : au-delà, le message ne veut plus rien dire.
    WHEN 'surcharge_pourcent' THEN
      IF p_valeur < 1 OR p_valeur > 1000 THEN
        RAISE EXCEPTION 'Le seuil de surcharge doit être compris entre 1 et 1000 %%.' USING ERRCODE = '22023';
      END IF;
    WHEN 'sous_utilisation_pourcent' THEN
      IF p_valeur < 1 OR p_valeur > 1000 THEN
        RAISE EXCEPTION 'Le seuil de sous-utilisation doit être compris entre 1 et 1000 %%.' USING ERRCODE = '22023';
      END IF;
    ELSE
      RAISE EXCEPTION 'Réglage inconnu : %', p_cle USING ERRCODE = '22023';
  END CASE;

  RETURN p_valeur::int;
END;
$$;

COMMENT ON FUNCTION public.encheck_seuil_borne(text, numeric) IS
  'Les bornes des seuils réglables, en un seul endroit : pauses (minutes) et taux de charge (pourcentages). Refuse plutôt que d''arrondir une valeur incohérente.';

--  ═════════════════════════════════════════════════════════════════════════
--  2) L'écriture, symétrique de `encheck_seuil_ecrire`.
--  ═════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.encheck_seuil_charge_ecrire(
  p_enterprise      uuid,
  p_surcharge_pct   integer,
  p_sous_util_pct   integer
)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sur   integer;
  v_sous  integer;
  v_id    uuid;
  v_avant jsonb;
  v_nom   text;
  v_qui   uuid;
BEGIN
  IF NOT public.encheck_est_admin_de(p_enterprise) THEN
    RAISE EXCEPTION 'Accès refusé.' USING ERRCODE = '42501';
  END IF;

  --  Bornes AVANT toute écriture : rien ne se pose en base puis n'est refusé.
  v_sur  := public.encheck_seuil_borne('surcharge_pourcent', p_surcharge_pct);
  v_sous := public.encheck_seuil_borne('sous_utilisation_pourcent', p_sous_util_pct);

  --  Une entreprise ne peut pas être « en surcharge » et « sous-utilisée »
  --  pour le même taux : les deux bornes doivent laisser un intervalle.
  IF v_sous >= v_sur THEN
    RAISE EXCEPTION 'Le seuil de sous-utilisation (%% %) doit rester sous le seuil de surcharge (%% %).',
      v_sous, v_sur USING ERRCODE = '22023';
  END IF;

  v_qui := public.encheck_auteur_actuel();
  SELECT NULLIF(trim(COALESCE(a.first_name, '') || ' ' || COALESCE(a.last_name, '')), '')
    INTO v_nom FROM public.admins a WHERE a.user_id = v_qui LIMIT 1;

  -- ── surcharge ──────────────────────────────────────────────────────────────
  --  ⚠️ La trace nomme la valeur EFFECTIVE : celle de l'entreprise si elle
  --  existe, sinon la valeur d'usage globale. Ne regarder que la ligne de
  --  l'entreprise ferait afficher « valeur d'usage » alors que 110 s'applique
  --  réellement — et la trace mentirait sur ce qui a changé.
  SELECT id, to_jsonb(r.*) INTO v_id, v_avant
    FROM public.encheck_reglages_pointage r
   WHERE r.cle = 'surcharge_pourcent'
     AND (r.enterprise_id = p_enterprise OR r.enterprise_id IS NULL)
   ORDER BY r.enterprise_id NULLS LAST
   LIMIT 1;

  INSERT INTO public.encheck_reglages_pointage (enterprise_id, cle, valeur, commentaire, maj_le, maj_par)
  VALUES (p_enterprise, 'surcharge_pourcent', to_jsonb(v_sur),
          'Taux de charge mensuel au-delà duquel le bandeau signale une surcharge (%). Borne de LECTURE, pas de paie. Réglée depuis l''écran Temps de travail.',
          now(), v_qui)
  ON CONFLICT (enterprise_id, cle) WHERE enterprise_id IS NOT NULL DO UPDATE
    SET valeur = EXCLUDED.valeur, maj_le = now(), maj_par = v_qui;

  SELECT id INTO v_id
    FROM public.encheck_reglages_pointage
   WHERE enterprise_id = p_enterprise AND cle = 'surcharge_pourcent';

  PERFORM public.encheck_journal_tracer(
    'encheck_reglages_pointage', v_id, p_enterprise, NULL,
    'surcharge_pourcent : ' ||
      COALESCE(v_avant #>> '{valeur}', 'valeur d''usage') || ' → ' || v_sur::text,
    'reglage_seuil');

  -- ── sous-utilisation ───────────────────────────────────────────────────────
  SELECT id, to_jsonb(r.*) INTO v_id, v_avant
    FROM public.encheck_reglages_pointage r
   WHERE r.cle = 'sous_utilisation_pourcent'
     AND (r.enterprise_id = p_enterprise OR r.enterprise_id IS NULL)
   ORDER BY r.enterprise_id NULLS LAST
   LIMIT 1;

  INSERT INTO public.encheck_reglages_pointage (enterprise_id, cle, valeur, commentaire, maj_le, maj_par)
  VALUES (p_enterprise, 'sous_utilisation_pourcent', to_jsonb(v_sous),
          'Taux de charge mensuel en dessous duquel le bandeau signale une sous-utilisation (%). Borne de LECTURE, pas de paie. Réglée depuis l''écran Temps de travail.',
          now(), v_qui)
  ON CONFLICT (enterprise_id, cle) WHERE enterprise_id IS NOT NULL DO UPDATE
    SET valeur = EXCLUDED.valeur, maj_le = now(), maj_par = v_qui;

  SELECT id INTO v_id
    FROM public.encheck_reglages_pointage
   WHERE enterprise_id = p_enterprise AND cle = 'sous_utilisation_pourcent';

  PERFORM public.encheck_journal_tracer(
    'encheck_reglages_pointage', v_id, p_enterprise, NULL,
    'sous_utilisation_pourcent : ' ||
      COALESCE(v_avant #>> '{valeur}', 'valeur d''usage') || ' → ' || v_sous::text,
    'reglage_seuil');

  RETURN jsonb_build_object(
    'ok', true,
    'surcharge_pourcent', v_sur,
    'sous_utilisation_pourcent', v_sous,
    'auteur', v_nom,
    'maj_le', now()
  );
END;
$$;

COMMENT ON FUNCTION public.encheck_seuil_charge_ecrire(uuid, integer, integer) IS
  'Écrit les deux bornes du taux de charge d''une entreprise : bornes, cohérence (sous-utilisation < surcharge), maj_par, et une trace par champ dans le journal append-only. Bornes de LECTURE, pas de paie.';

--  La lecture des réglages est déjà ouverte aux admins de l'entreprise
--  (`chargerSeuilsPointage`) ; l'écriture, elle, ne doit pas l'être.
REVOKE ALL ON FUNCTION public.encheck_seuil_charge_ecrire(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.encheck_seuil_charge_ecrire(uuid, integer, integer) TO authenticated;
