-- Réapplique la règle de fin de poste et assainit les anciennes alertes
-- créées par la version qui signalait à minuit, avant que la journée prévue
-- soit terminée. Les livraisons encore en attente sont annulées aussi.
BEGIN;

CREATE OR REPLACE FUNCTION public.radar_detect_absence_non_declaree(
  p_enterprise uuid,
  p_now timestamptz DEFAULT now()
)
RETURNS SETOF public.radar_signals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_enabled       boolean := true;
  v_tz            text := 'UTC';
  v_today         date;
  v_day_start_utc timestamptz;
  v_day_end_utc   timestamptz;
BEGIN
  SELECT COALESCE(NULLIF(btrim(e.timezone), ''), 'UTC')
    INTO v_tz
    FROM public.enterprises e
   WHERE e.id = p_enterprise;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_today         := (p_now AT TIME ZONE v_tz)::date;
  v_day_start_utc := (v_today::timestamp AT TIME ZONE v_tz);
  v_day_end_utc   := ((v_today + 1)::timestamp AT TIME ZONE v_tz);

  SELECT c.enabled INTO v_enabled
    FROM public.radar_signal_config c
   WHERE c.enterprise_id = p_enterprise
     AND c.signal_code = 'absence_non_declaree';

  IF v_enabled IS FALSE THEN
    RETURN;
  END IF;

  RETURN QUERY
  INSERT INTO public.radar_signals (
    enterprise_id, signal_code, family, horizon, severity, target_type, target_id,
    title, detail, recommended_action, detected_at, valid_until, dedupe_key, data
  )
  SELECT
    p_enterprise,
    'absence_non_declaree',
    'presence',
    'now',
    'critical',
    'employee',
    e.id,
    format('Absence non déclarée : %s %s', e.first_name, e.last_name),
    format('Aucun pointage enregistré ce jour (%s, fuseau %s) et aucun congé/absence validé.', to_char(v_today, 'DD/MM/YYYY'), v_tz),
    jsonb_build_object(
      'label', 'Contacter ou déclarer l’absence',
      'kind', 'navigate',
      'payload', jsonb_build_object('route', '/absences', 'employee_id', e.id)
    ),
    p_now,
    v_day_end_utc,
    format('absence_non_declaree:%s:%s', e.id, to_char(v_today, 'YYYY-MM-DD')),
    jsonb_build_object(
      'employee_id', e.id,
      'matricule', e.matricule,
      'date', to_char(v_today, 'YYYY-MM-DD'),
      'timezone', v_tz,
      'fin_journee_prevue', (v_today + g.end_time)::timestamp AT TIME ZONE v_tz
    )
  FROM public.employees e
  CROSS JOIN LATERAL public.encheck_resoudre_grille_employe(e.id, p_enterprise, v_today) AS g
  WHERE e.enterprise_id = p_enterprise
    AND e.is_active = true
    -- 1. un planning est connu, le jour est travaillé
    AND g.trouvee IS TRUE
    AND g.est_jour_ouvre IS TRUE
    AND g.start_time IS NOT NULL
    AND g.end_time IS NOT NULL
    AND g.end_time > g.start_time
    -- 2. la journée prévue est terminée (heure locale de l'entreprise)
    AND p_now >= ((v_today + g.end_time) AT TIME ZONE v_tz)
    -- 3. pas un jour férié chômé de l'entreprise ou du pays
    AND NOT EXISTS (
      SELECT 1
        FROM public.public_holidays h
        JOIN public.enterprises en ON en.id = p_enterprise
       WHERE h.is_worked = false
         AND (h.enterprise_id = p_enterprise OR h.enterprise_id IS NULL)
         AND upper(h.country_code) = upper(en.country_code)
         AND (h.date = v_today
              OR (h.is_recurring AND to_char(h.date, 'MM-DD') = to_char(v_today, 'MM-DD')))
    )
    -- 4. aucun pointage ce jour
    AND NOT EXISTS (
      SELECT 1
        FROM public.attendances a
       WHERE a.employee_id = e.id
         AND a.check_time >= v_day_start_utc
         AND a.check_time < v_day_end_utc
    )
    -- 5. aucune absence déclarée ce jour
    AND NOT EXISTS (
      SELECT 1
        FROM public.absences ab
       WHERE ab.employee_id = e.id
         AND ab.start_date <= v_today
         AND ab.end_date >= v_today
    )
  ON CONFLICT (enterprise_id, signal_code, dedupe_key) WHERE status = 'open'
  DO NOTHING
  RETURNING *;
END;
$$;

UPDATE public.radar_alert_catalog
   SET description = 'Journée travaillée terminée sans pointage ni absence enregistrée; détection après l’heure de fin prévue.'
 WHERE signal_code = 'absence_non_declaree';

-- Fermer les signaux ouverts incompatibles avec la règle corrigée : signal
-- créé avant la fin prévue, jour non travaillé/férié, salarié inactif, pointage
-- ou absence présents. Résoudre plutôt que supprimer conserve la traçabilité
-- et libère la clé de dédoublonnage pour une alerte légitime après la fin.
WITH candidats AS (
  SELECT
    s.id,
    s.enterprise_id,
    s.target_id,
    s.detected_at,
    COALESCE(NULLIF(btrim(en.timezone), ''), 'UTC') AS tz,
    en.country_code,
    CASE
      WHEN s.data->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        THEN (s.data->>'date')::date
      ELSE (s.detected_at AT TIME ZONE COALESCE(NULLIF(btrim(en.timezone), ''), 'UTC'))::date
    END AS jour_local
  FROM public.radar_signals s
  JOIN public.enterprises en ON en.id = s.enterprise_id
  WHERE s.signal_code = 'absence_non_declaree'
    AND s.status = 'open'
    AND s.valid_until > now()
    AND s.target_type = 'employee'
), evalues AS (
  SELECT
    c.*,
    e.is_active,
    g.start_time,
    g.end_time,
    g.est_jour_ouvre,
    g.trouvee,
    (c.jour_local + g.end_time) AT TIME ZONE c.tz AS fin_prevue
  FROM candidats c
  LEFT JOIN public.employees e
    ON e.id = c.target_id
   AND e.enterprise_id = c.enterprise_id
  LEFT JOIN LATERAL public.encheck_resoudre_grille_employe(
    c.target_id, c.enterprise_id, c.jour_local
  ) AS g ON true
), faux_signaux AS (
  SELECT ev.id
  FROM evalues ev
  WHERE ev.is_active IS DISTINCT FROM true
     OR ev.trouvee IS DISTINCT FROM true
     OR ev.est_jour_ouvre IS DISTINCT FROM true
     OR ev.start_time IS NULL
     OR ev.end_time IS NULL
     OR ev.end_time <= ev.start_time
     OR ev.fin_prevue IS NULL
     OR ev.detected_at < ev.fin_prevue
     OR EXISTS (
       SELECT 1
       FROM public.public_holidays h
       WHERE h.is_worked = false
         AND (h.enterprise_id = ev.enterprise_id OR h.enterprise_id IS NULL)
         AND upper(h.country_code) = upper(ev.country_code)
         AND (h.date = ev.jour_local
              OR (h.is_recurring AND to_char(h.date, 'MM-DD') = to_char(ev.jour_local, 'MM-DD')))
     )
     OR EXISTS (
       SELECT 1
       FROM public.attendances a
       WHERE a.employee_id = ev.target_id
         AND a.check_time >= (ev.jour_local::timestamp AT TIME ZONE ev.tz)
         AND a.check_time < ((ev.jour_local + 1)::timestamp AT TIME ZONE ev.tz)
     )
     OR EXISTS (
       SELECT 1
       FROM public.absences ab
       WHERE ab.employee_id = ev.target_id
         AND ab.start_date <= ev.jour_local
         AND ab.end_date >= ev.jour_local
     )
), resolus AS (
  UPDATE public.radar_signals s
     SET status = 'resolved',
         resolved_at = now()
    FROM faux_signaux f
   WHERE s.id = f.id
   RETURNING s.id
)
UPDATE public.radar_notification_deliveries d
   SET status = 'cancelled',
       updated_at = now()
  FROM resolus r
 WHERE d.signal_id = r.id
   AND d.status = 'pending';

COMMIT;
