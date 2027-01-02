-- Indices du groupe : l'heure de fin prévue suit le planning réel.
-- Ordre : exception datée du jour, puis horaire récurrent (encheck_grille_au_jour).
-- Une exception « repos » ou « entreprise » ne fournit aucune heure de fin : pas de conflit planning.
-- Aucune lecture directe de la table par le client : seule la fonction SECURITY DEFINER lit les exceptions.
-- À exécuter après 20261017000008. Ne rien réécrire dans les badges historiques.

CREATE OR REPLACE FUNCTION public.encheck_grille_au_jour_datee(
  p_employee uuid,
  p_enterprise uuid,
  p_date date
)
RETURNS jsonb
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_exc    record;
  v_debut  text;
  v_fin    text;
  v_pause  integer := 0;
  v_amp    integer;
BEGIN
  SELECT e.etat, e.horaire INTO v_exc
    FROM public.encheck_horaire_exception_datee e
   WHERE e.enterprise_id = p_enterprise
     AND e.employee_id = p_employee
     AND e.date_travail = p_date;

  IF NOT FOUND THEN
    RETURN public.encheck_grille_au_jour(p_employee, p_enterprise, p_date);
  END IF;

  IF v_exc.etat IN ('repos', 'entreprise') THEN
    RETURN jsonb_build_object(
      'trouvee', false,
      'source', 'exception_datee',
      'etat_exception', v_exc.etat,
      'date_jour', p_date::text
    );
  END IF;

  v_debut := left(v_exc.horaire->>'debut', 5);
  v_fin   := left(v_exc.horaire->>'fin', 5);
  IF COALESCE((v_exc.horaire->>'pause')::boolean, false)
     AND v_exc.horaire->>'pause_debut' IS NOT NULL AND v_exc.horaire->>'pause_fin' IS NOT NULL THEN
    v_pause := COALESCE(public.encheck_duree_circulaire(left(v_exc.horaire->>'pause_debut', 5),
                                                         left(v_exc.horaire->>'pause_fin', 5)), 0);
  END IF;
  v_amp := COALESCE(public.encheck_duree_circulaire(v_debut, v_fin), 0);

  RETURN jsonb_build_object(
    'trouvee',                 true,
    'explicite',               true,
    'source',                  'exception_datee',
    'nom',                     'Horaire exceptionnel',
    'start_time',              v_debut,
    'end_time',                v_fin,
    'start_minutes',           COALESCE(public.encheck_duree_circulaire('00:00', v_debut), 0),
    'end_minutes',             COALESCE(public.encheck_duree_circulaire('00:00', v_fin), 0),
    'amplitude_minutes',       v_amp,
    'pause_minutes',           v_pause,
    'service_attendu_minutes', GREATEST(0, v_amp - v_pause),
    'bascule_minutes',         0,
    'tolerance_minutes',       15,
    'work_days',               to_jsonb(ARRAY[EXTRACT(ISODOW FROM p_date)::int]),
    'est_jour_ouvre',          true,
    'date_jour',               p_date::text
  );
END;
$$;

REVOKE ALL ON FUNCTION public.encheck_grille_au_jour_datee(uuid, uuid, date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.encheck_proposer_pointage(p_source uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s public.attendances%ROWTYPE; r jsonb; g jsonb; tz text; plan timestamptz;
 candidate timestamptz; history timestamptz; tolerance numeric; days integer; minimum integer;
 arrival_window numeric; max_hours numeric; min_minutes numeric; n integer; spread numeric;
 median_seconds double precision; proofs jsonb; candidate_day date; entry_seconds numeric;
BEGIN
 SELECT * INTO s FROM public.attendances WHERE id=p_source;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pointage inaccessible' USING ERRCODE='42501'; END IF;
 IF NOT public.encheck_est_admin_de(s.enterprise_id) THEN RAISE EXCEPTION 'Pointage inaccessible' USING ERRCODE='42501'; END IF;
 IF public.encheck_mode_estimation(s.enterprise_id)='desactive' THEN
   RETURN jsonb_build_object('kind','desactive','eligible',false,'reason','Les estimations sont désactivées pour cette entreprise.');
 END IF;
 IF EXISTS(SELECT 1 FROM public.attendances WHERE estimation_source_id=p_source) THEN
   RETURN jsonb_build_object('kind','deja_consignee','eligible',false,'reason','Une estimation existe déjà : conserver sa décision et recharger la fiche.');
 END IF;
 r:=public.encheck_analyser_pointage(p_source);
 -- Ne pas transformer un départ suspect ou une divergence en journée forfaitaire.
 IF r->>'kind' IS DISTINCT FROM 'sortie_cohorte' THEN RETURN r||jsonb_build_object('eligible',false); END IF;
 -- Vérifier tous les témoins retenus ; on s’abstient plutôt que sélectionner après coup.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r->'evidence') x
   LEFT JOIN public.attendances a ON a.id=(x->>'entree_id')::uuid
   WHERE a.id IS NULL
     OR nullif(to_jsonb(a)->>'geofence_id','') IS DISTINCT FROM nullif(to_jsonb(s)->>'geofence_id','')
     OR NOT public.encheck_perimetre_compatible(s.employee_id,a.employee_id,s.enterprise_id,s.check_time)) THEN
   RETURN r||jsonb_build_object('kind','perimetre_incompatible','eligible',false,
     'reason','Les collègues retenus ne partagent pas les mêmes sites/équipes renseignés. Confirmation manuelle nécessaire.');
 END IF;
 tz:=public.encheck_fuseau(s.enterprise_id);
 candidate_day:=(s.check_time AT TIME ZONE tz)::date;
 IF candidate_day >= (now() AT TIME ZONE tz)::date THEN
   RETURN r||jsonb_build_object('kind','en_cours','eligible',false,'reason','Journée encore en cours : aucune proposition activée.');
 END IF;
 tolerance:=public.encheck_seuil(s.enterprise_id,'contexte_ecart_minutes',30);
 days:=public.encheck_seuil(s.enterprise_id,'contexte_historique_jours',28)::integer;
 minimum:=public.encheck_seuil(s.enterprise_id,'contexte_historique_min',3)::integer;
 arrival_window:=public.encheck_seuil(s.enterprise_id,'contexte_historique_arrivee_minutes',90);
 max_hours:=public.encheck_seuil(s.enterprise_id,'plafond_invention_heures',12);
 min_minutes:=public.encheck_seuil(s.enterprise_id,'duree_minimale_session_minutes',30);
 IF tolerance<=0 OR days NOT BETWEEN 1 AND 366 OR minimum<3 OR arrival_window<=0 OR max_hours<=0 OR min_minutes<=0 THEN
   RETURN jsonb_build_object('kind','reglages_invalides','eligible',false,'reason','Réglages de contexte incohérents.');
 END IF;
 candidate:=(r->>'proposed_out')::timestamptz;
 IF EXISTS(SELECT 1 FROM public.attendances a WHERE a.employee_id=s.employee_id AND a.enterprise_id=s.enterprise_id
   AND a.check_type='in' AND a.check_time>s.check_time AND a.check_time<=candidate) THEN
   RETURN r||jsonb_build_object('eligible',false,'reason','Une autre entrée apparaît avant la sortie proposée : vérifier les sessions.');
 END IF;
 g:=public.encheck_grille_au_jour_datee(s.employee_id,s.enterprise_id,candidate_day);
 plan:=public.encheck_heure_de_fin_prevue(s.check_time,g,tz);
 r:=r||jsonb_build_object('planning',plan,'planning_source',g->>'source');
 IF plan IS NOT NULL AND abs(extract(epoch FROM plan-candidate))>tolerance*60 THEN
   RETURN r||jsonb_build_object('kind','conflit_planning','eligible',false,
     'reason','Le planning et les départs du groupe divergent. Aucune heure activée : vérifier avec le responsable.');
 END IF;
 entry_seconds:=extract(epoch FROM (s.check_time AT TIME ZONE tz)::time);
 -- Historique PERSONNEL uniquement, sessions consécutives, avant le jour examiné.
 WITH events AS (
   SELECT a.*,lead(check_time) OVER w out_time,lead(check_type) OVER w out_type,
     lead(is_auto_closed) OVER w out_auto,lead(method) OVER w out_method,
     lead(modifie_le) OVER w out_modified,lead(anomalie) OVER w out_anomaly
   FROM public.attendances a WHERE employee_id=s.employee_id AND enterprise_id=s.enterprise_id
     AND check_time>=s.check_time-make_interval(days=>days)
     AND check_time<(candidate_day::timestamp AT TIME ZONE tz)
   WINDOW w AS (ORDER BY check_time,id)
 ), samples AS (
   SELECT *, (check_time AT TIME ZONE tz)::date d,
     extract(epoch FROM (out_time AT TIME ZONE tz)-((check_time AT TIME ZONE tz)::date)::timestamp) seconds
   FROM events WHERE check_type='in' AND out_type='out'
     AND is_auto_closed IS NOT TRUE AND out_auto IS NOT TRUE
     AND method IS DISTINCT FROM 'auto_close' AND out_method IS DISTINCT FROM 'auto_close'
     AND modifie_le IS NULL AND out_modified IS NULL AND anomalie IS NULL AND out_anomaly IS NULL
     AND extract(epoch FROM out_time-check_time) BETWEEN min_minutes*60 AND max_hours*3600
     AND least(abs(extract(epoch FROM (check_time AT TIME ZONE tz)::time)-entry_seconds),
       86400-abs(extract(epoch FROM (check_time AT TIME ZONE tz)::time)-entry_seconds))<=arrival_window*60
 ), single_days AS (
   SELECT * FROM samples WHERE d IN (SELECT d FROM samples GROUP BY d HAVING count(*)=1)
 ) SELECT count(*),max(seconds)-min(seconds),percentile_cont(0.5) WITHIN GROUP(ORDER BY seconds::double precision),
   jsonb_agg(jsonb_build_object('entree',check_time,'sortie',out_time)) INTO n,spread,median_seconds,proofs FROM single_days;
 IF n>=minimum THEN
   IF spread>tolerance*60 THEN
     RETURN r||jsonb_build_object('kind','historique_variable','eligible',false,'history_count',n,
       'reason','Historique personnel variable : aucune proposition activée sans vérification.');
   END IF;
   history:=(candidate_day::timestamp+make_interval(secs=>median_seconds)) AT TIME ZONE tz;
   r:=r||jsonb_build_object('history_out',history,'history_count',n,'history_evidence',proofs);
   IF abs(extract(epoch FROM history-candidate))>tolerance*60 THEN
     RETURN r||jsonb_build_object('kind','conflit_historique','eligible',false,
       'reason','Les habitudes personnelles et les départs du groupe divergent. Vérification nécessaire.');
   END IF;
 END IF;
 IF candidate>now() OR extract(epoch FROM candidate-s.check_time) NOT BETWEEN min_minutes*60 AND max_hours*3600 THEN
   RETURN r||jsonb_build_object('eligible',false,'reason','Proposition hors des limites de durée autorisées.');
 END IF;
 RETURN r||jsonb_build_object('eligible',true,'source_id',p_source,'history_count',n,'payable',false,
   'reason','Sorties concordantes du groupe, sans contradiction détectée. Planning et historique vérifiés lorsqu’ils sont disponibles ; périmètre limité aux informations renseignées. Validation humaine requise.');
END $$;
-- (fonction reprise de 20261017000008, seul l'appel à la grille change)
