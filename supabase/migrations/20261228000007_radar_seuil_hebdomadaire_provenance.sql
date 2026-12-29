-- Révision du détecteur hebdomadaire : seuil/activation versionnés à la date du lundi,
-- preuve chiffrée et contextualisée; aucune conclusion juridique issue du seul seuil.
begin;
CREATE OR REPLACE FUNCTION public.radar_detect_plafond_hebdomadaire(
  p_enterprise uuid,
  p_now        timestamptz DEFAULT now()
)
RETURNS SETOF public.radar_signals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_enabled  boolean := true;
  v_tz       text := 'UTC';
  v_today    date;
  v_lundi    date;
  v_budget   jsonb := public.radar_budget_attention();
  v_pays     text;
  v_fin_fenetre timestamptz;
BEGIN
  SELECT COALESCE(NULLIF(btrim(e.timezone), ''), 'UTC'),e.country_code INTO v_tz,v_pays
    FROM public.enterprises e WHERE e.id = p_enterprise;
  IF NOT FOUND THEN RETURN; END IF;

  v_today := (p_now AT TIME ZONE v_tz)::date;
  --  ⚠️ La semaine EN COURS de la semaine civile : son lundi.
  v_lundi := v_today - (public.radar_isodow_local(p_now, v_tz) - 1);
  v_fin_fenetre := ((v_lundi + 7)::timestamp AT TIME ZONE v_tz);

  SELECT c.enabled INTO v_enabled
    FROM public.radar_signal_config c
   WHERE c.enterprise_id = p_enterprise AND c.signal_code = 'plafond_hebdomadaire';
  IF v_enabled IS FALSE THEN RETURN; END IF;

  RETURN QUERY
  INSERT INTO public.radar_signals (
    enterprise_id, signal_code, family, horizon, severity,
    target_type, target_id, title, detail, recommended_action,
    detected_at, valid_until, dedupe_key, data,
    source_status,source_code,jurisdiction_code,source_observed_at
  )
  SELECT
    p_enterprise,
    h.signal_code,
    'charge',
    'now',
    'warning',
    'employee',
    h.employee_id,
    format('%s : %s %s', CASE WHEN h.niveau_alerte=2 THEN 'Second palier d’heures dépassé' ELSE 'Seuil d’alerte hebdomadaire dépassé' END,h.first_name,h.last_name),
    format(
      '%s h mesurées sur la semaine du %s, au-dessus du seuil configuré de %s h. Vérifiez les pointages et le contexte applicable.',
      trim(to_char(h.heures, 'FM999990D99')), to_char(v_lundi, 'DD/MM/YYYY'),
      trim(to_char(h.seuil_effectif, 'FM999990D99'))
    ),
    jsonb_build_object(
      'label', 'Voir la semaine de pointage',
      'kind', 'navigate',
      'payload', jsonb_build_object('route', '/presence', 'employee_id', h.employee_id)
    ),
    p_now,
    v_fin_fenetre,
    format('%s:%s:%s',h.signal_code,h.employee_id,to_char(v_lundi,'YYYY-MM-DD')),
    jsonb_build_object(
      'employee_id', h.employee_id,
      'matricule', h.matricule,
      'lundi', to_char(v_lundi, 'YYYY-MM-DD'),
      'heures', h.heures,
      'seuil_alerte_principal', h.seuil,
      'seuil_alerte_niveau2', h.seuil_niveau2,
      'seuil_alerte_configure', h.seuil_effectif,
      'niveau_alerte', h.niveau_alerte,
      'depassement_du_seuil', h.heures - h.seuil_effectif,
      'origine_seuil', h.origine_seuil,
      'date_effet_seuil', h.date_effet_seuil,
      'regle_seuil_id', h.regle_seuil_id,
      'activation_alerte', h.activation_alerte,
      'source_status', case when h.incomplets > 0 then 'partial' else 'complete' end,
      'pointages_incomplets', h.incomplets,
      'timezone', v_tz,
      'jurisdiction_code', v_pays,
      'interpretation', 'Comparaison au seuil d’alerte configuré, pas une conclusion juridique.',
      'budget', v_budget
    ),
    CASE WHEN h.incomplets > 0 THEN 'partial' ELSE 'complete' END,
    'attendance_pair_hours',v_pays,p_now
  FROM (
    /*  ⚠️ Somme des paires entrée→sortie DANS LA FENÊTRE. On ne compte une
        paire que si la sortie est connue : une entrée sans sortie ne prouve
        pas des heures, elle prouve l'absence de preuve. */
    WITH paires AS (
      SELECT a.employee_id, a.check_time, a.check_type,
             lead(a.check_time) OVER (PARTITION BY a.employee_id ORDER BY a.check_time) AS sortie,
             lead(a.check_type) OVER (PARTITION BY a.employee_id ORDER BY a.check_time) AS type_suivant
        FROM public.attendances a
       WHERE a.check_time >= (v_lundi::timestamp AT TIME ZONE v_tz)
         AND a.check_time <  v_fin_fenetre
         AND a.employee_id IN (
               SELECT id FROM public.employees
                WHERE enterprise_id = p_enterprise AND is_active = true
             )
    ),
    totaux AS (
      SELECT p.employee_id,
             sum(EXTRACT(EPOCH FROM (p.sortie - p.check_time)) / 3600.0)
               FILTER (WHERE p.check_type = 'in' AND p.type_suivant = 'out'
                         AND p.sortie > p.check_time
                         AND p.sortie - p.check_time <= interval '16 hours') AS heures,
             count(*) FILTER (WHERE p.check_type = 'in'
                                AND (p.type_suivant IS DISTINCT FROM 'out'
                                     OR p.sortie - p.check_time > interval '16 hours'))::integer AS incomplets
        FROM paires p
       GROUP BY p.employee_id
    )
    SELECT t.employee_id, round(t.heures, 2) AS heures, t.incomplets,
           e.first_name, e.last_name, e.matricule,
           seuil.valeur AS seuil, niveau2.valeur AS seuil_niveau2,
           CASE WHEN niveau2.valeur > seuil.valeur AND t.heures > niveau2.valeur THEN niveau2.valeur ELSE seuil.valeur END AS seuil_effectif,
           CASE WHEN niveau2.valeur > seuil.valeur AND t.heures > niveau2.valeur THEN 2 ELSE 1 END AS niveau_alerte,
           CASE WHEN niveau2.valeur > seuil.valeur AND t.heures > niveau2.valeur THEN 'alerte_hebdo_niveau2' ELSE 'plafond_hebdomadaire' END AS signal_code,
           CASE WHEN seuil.employe_id IS NULL THEN 'entreprise' ELSE 'employe' END AS origine_seuil,
           seuil.date_effet AS date_effet_seuil, seuil.id AS regle_seuil_id,
           activation.activation_alerte
      FROM totaux t
      JOIN public.employees e ON e.id = t.employee_id
      LEFT JOIN LATERAL (
        SELECT r.* FROM public.encheck_regles_temps_travail r
         WHERE r.entreprise_id=p_enterprise AND r.employe_id=e.id
           AND r.cle='alerte_hebdo_heures' AND r.date_effet<=v_lundi
         ORDER BY r.date_effet DESC,r.maj_le DESC,r.id DESC LIMIT 1
      ) personnelle ON true
      CROSS JOIN LATERAL (
        SELECT r.* FROM public.encheck_regles_temps_travail r
         WHERE r.entreprise_id=p_enterprise AND r.cle='alerte_hebdo_heures'
           AND r.date_effet<=v_lundi
           AND (r.employe_id IS NULL OR r.employe_id=e.id)
           AND CASE
             WHEN personnelle.verrouille IS TRUE THEN r.id=personnelle.id
             WHEN personnelle.valeur IS NULL THEN r.employe_id IS NULL
             ELSE true
           END
         ORDER BY r.date_effet DESC,r.maj_le DESC,
           CASE WHEN r.employe_id IS NOT NULL THEN 0 ELSE 2 END,r.id DESC LIMIT 1
      ) seuil
      CROSS JOIN LATERAL (
        SELECT public.encheck_regles_tt_valeur(p_enterprise,e.id,'alerte_hebdo_niveau2_heures',v_lundi) AS valeur
      ) niveau2
      CROSS JOIN LATERAL (
        SELECT public.encheck_regles_tt_valeur(p_enterprise,e.id,'alerte_hebdo_activee',v_lundi) AS activation_alerte
      ) activation
     WHERE activation.activation_alerte = 1
       AND seuil.valeur > 0
       AND t.heures > seuil.valeur
  ) h
  ON CONFLICT (enterprise_id, signal_code, dedupe_key) WHERE status = 'open'
  DO NOTHING
  RETURNING *;
END;
$$;
revoke all on function public.radar_detect_plafond_hebdomadaire(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.radar_detect_plafond_hebdomadaire(uuid,timestamptz) to service_role;
commit;
