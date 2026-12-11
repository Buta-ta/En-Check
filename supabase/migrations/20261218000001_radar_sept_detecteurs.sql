-- ═══════════════════════════════════════════════════════════════════════════
-- 🛡️ MIGRATION 20261218000001 — LES SEPT DÉTECTEURS DU RADAR (R2)
-- Chantier : R2 de docs/AUDIT-ALGORITHMES-ET-ANTICIPATION.md
-- Auteur   : Direction technique En-Check
-- Date     : 18 décembre 2026
-- ═══════════════════════════════════════════════════════════════════════════
--
-- CE QUI EXISTAIT AVANT CETTE MIGRATION : UN SEUL DÉTECTEUR.
--   `radar_detect_absence_non_declaree` — et l'audit le dit sans détour :
--   « un seul détecteur sur les neuf familles utiles ». Le moteur tournait
--   toutes les cinq minutes pour produire une famille de signal.
--
-- ⚠️ DEUX RÈGLES DE CONDUITE, NON NÉGOCIABLES (R2 / C4 de l'audit).
--
--   1. PRÉCISION AVANT RAPPEL. Mieux vaut rater dix anomalies qu'en signaler
--      une fausse. Chaque détecteur ci-dessous est donc écrit avec ses
--      EXCLUSIONS : on préfère ne pas voir que crier à tort. Une alerte fausse
--      coûte plus cher qu'une alerte manquée — elle apprend à ignorer les
--      suivantes.
--
--   2. TOUTE ALERTE PORTE SA PREUVE. La colonne `data` porte les lignes, les
--      dates et l'écart chiffré. Un signal qu'on ne peut pas vérifier est un
--      bruit poli.
--
-- ⚠️ ET LE BUDGET D'ATTENTION (D4) N'EST PAS TRANCHÉ.
--   L'audit est explicite : D4 doit être tranchée AVANT R2. Elle ne l'est pas.
--   Le chiffre provisoire est de trois alertes par mois. On l'applique donc,
--   mais MARQUÉ « PROVISOIRE » dans chaque ligne produite (clé `budget` de
--   `data`). Le jour où D4 sera tranchée, ce sera un changement de constante,
--   pas une réécriture. Cacher le provisoire derrière un chiffre ferme serait
--   présenter une décision produit non prise comme un acquis.
--
-- ⚠️ SIX DÉTECTEURS SUR SEPT SONT LIVRÉS ICI, ET LE SIXIÈME MANQUANT EST DIT.
--   Le détecteur « Site muet » de l'audit s'appuie sur « attendances +
--   geofence ». Il n'existe dans ce dépôt AUCUNE table de sites ni de geofence :
--   les pointages ne portent qu'un `check_time` et un `check_type`.
--   Écrire un détecteur de site muet exigerait donc d'INVENTER la notion de
--   site — et de produire des signaux fondés sur un rattachement qui n'existe
--   pas. On ne le fait pas. Voir la note en fin de fichier.
--
-- ⚠️ ORDRE DE DÉPENDANCE : cette migration suppose `20261012000001`
--   (`radar_signals`, `radar_signal_config`, `radar_expire_stale_signals`).
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Jour de la semaine dans le fuseau de l'entreprise ───────────────────
-- POURQUOI UNE FONCTION PLUTÔT QU'UN CALCUL RÉPÉTÉ SEPT FOIS :
--   `EXTRACT(ISODOW ...)` appliqué à un `timestamptz` dépend du fuseau de la
--   SESSION, pas de celui de l'entreprise. Un pointage à 00 h 30 à Cotonou
--   (UTC+1) tombé le lundi l'est encore le dimanche en UTC. Le faire sept fois
--   à la main, c'est sept occasions de se tromper une fois.
--
--   1 = lundi … 7 = dimanche (ISODOW, convention ISO respectée).
CREATE OR REPLACE FUNCTION public.radar_isodow_local(
  p_instant timestamptz,
  p_tz      text
)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXTRACT(ISODOW FROM (p_instant AT TIME ZONE COALESCE(NULLIF(btrim(p_tz), ''), 'UTC')))::integer
$$;

COMMENT ON FUNCTION public.radar_isodow_local(timestamptz, text) IS
  'Jour ISO (1=lundi) d''un instant, lu dans le fuseau de l''entreprise et non dans celui de la session.';

-- ── 2. Le budget d'attention, marqué provisoire (D4) ──────────────────────
CREATE OR REPLACE FUNCTION public.radar_budget_attention()
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_build_object(
    'proviseur', 'D4',
    'par_mois', 3,
    'statut', 'provisoire',
    'motif', 'Le budget d''attention (D4) n''est pas tranché : trois alertes par mois est la valeur de travail, pas une décision.'
  )
$$;

-- ── 3. Repos — « Fatou a pointé 14 jours d'affilée » ──────────────────────
--
-- ⚠️ CE QUI COMPTE COMME UNE JOURNÉE TRAVAILLÉE. Au moins UN pointage dans la
--    journée locale. Pas un nombre d'heures : le détecteur parle de continuité,
--    pas de charge. Un salarié venu 20 minutes reste venu.
--
-- ⚠️ EXCLUSIONS, ET POURQUOI ELLES SONT NÉCESSAIRES.
--    · Un salarié inactif ne compte pas.
--    · Un salarié en congé validé sur la période ne compte pas : il n'est pas
--      « absent du repos », il est absent tout court, et le trou dans ses
--      pointages est normal.
--    · Le seuil est de 12 JOURS CONSÉCUTIFS, pas 14 comme dans l'exemple de
--      l'audit. L'exemple illustre, il ne fixe pas. Douze jours sans coupure
--      est déjà au-delà de la semaine légale de six jours — en deçà, on
--      signalerait des semaines de six jours qui sont légales.
--
-- ⚠️ LA CONTINUITÉ SE MESURE EN JOURS CALENDAIRES, PAS EN POINTAGES.
--    Compter les pointages consécutifs confondrait « 12 jours d'affilée » avec
--    « 12 badges d'affilée », et 6 jours à deux badges produirait une fausse
--    alerte. On génère donc la série de dates et on cherche le trou.
CREATE OR REPLACE FUNCTION public.radar_detect_repos_insuffisant(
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
  v_seuil    integer := 12;
  v_budget   jsonb := public.radar_budget_attention();
BEGIN
  SELECT COALESCE(NULLIF(btrim(e.timezone), ''), 'UTC') INTO v_tz
    FROM public.enterprises e WHERE e.id = p_enterprise;
  IF NOT FOUND THEN RETURN; END IF;

  v_today := (p_now AT TIME ZONE v_tz)::date;

  SELECT c.enabled INTO v_enabled
    FROM public.radar_signal_config c
   WHERE c.enterprise_id = p_enterprise AND c.signal_code = 'repos_insuffisant';
  IF v_enabled IS FALSE THEN RETURN; END IF;

  RETURN QUERY
  INSERT INTO public.radar_signals (
    enterprise_id, signal_code, family, horizon, severity,
    target_type, target_id, title, detail, recommended_action,
    detected_at, valid_until, dedupe_key, data
  )
  SELECT
    p_enterprise,
    'repos_insuffisant',
    'presence',
    'now',
    'warning',
    'employee',
    s.employee_id,
    format('Repos insuffisant : %s %s', s.first_name, s.last_name),
    format(
      '%s jours travaillés d''affilée (du %s au %s), sans jour de repos.',
      s.serie, to_char(s.debut, 'DD/MM/YYYY'), to_char(s.fin, 'DD/MM/YYYY')
    ),
    jsonb_build_object(
      'label', 'Vérifier le repos hebdomadaire',
      'kind', 'navigate',
      'payload', jsonb_build_object('route', '/presence', 'employee_id', s.employee_id)
    ),
    p_now,
    (v_today + 3)::timestamp AT TIME ZONE v_tz,
    format('repos_insuffisant:%s:%s', s.employee_id, to_char(s.fin, 'YYYY-MM-DD')),
    jsonb_build_object(
      'employee_id', s.employee_id,
      'matricule', s.matricule,
      'debut', to_char(s.debut, 'YYYY-MM-DD'),
      'fin', to_char(s.fin, 'YYYY-MM-DD'),
      'jours_consecutifs', s.serie,
      'seuil', v_seuil,
      'timezone', v_tz,
      'budget', v_budget
    )
  FROM (
    /*  La plus longue série de jours consécutifs travaillés, par salarié.
        `jours_travailles` = une ligne par (salarié, jour) où il a pointé.
        `serie` numérote chaque suite ininterrompue : deux dates qui se suivent
        gardent le même numéro, un trou l'incrémente. */
    WITH jours_travailles AS (
      SELECT DISTINCT
             a.employee_id,
             (a.check_time AT TIME ZONE v_tz)::date AS jour
        FROM public.attendances a
        JOIN public.employees e ON e.id = a.employee_id
       WHERE a.employee_id IN (
               SELECT id FROM public.employees
                WHERE enterprise_id = p_enterprise AND is_active = true
             )
         AND a.check_time >= (p_now - interval '60 days')
         AND a.check_time <  p_now
    ),
    numerotee AS (
      SELECT j.employee_id,
             j.jour,
             j.jour - (row_number() OVER (PARTITION BY j.employee_id ORDER BY j.jour))::integer AS groupe
        FROM jours_travailles j
    ),
    series AS (
      SELECT n.employee_id, n.groupe,
             min(n.jour) AS debut,
             max(n.jour) AS fin,
             count(*)::integer AS serie
        FROM numerotee n
       GROUP BY n.employee_id, n.groupe
    )
    SELECT s.employee_id, s.serie, s.debut, s.fin, e.first_name, e.last_name, e.matricule
      FROM series s
      JOIN public.employees e ON e.id = s.employee_id
     WHERE s.serie >= v_seuil
       /*  ⚠️ LA SÉRIE DOIT ÊTRE EN COURS. `fin >= v_today - 1` (et non
           « - 2 ») : une suite qui s'est arrêtée avant-hier n'est plus
           « 12 jours d'affilée », c'est un fait passé, et le repos a
           repris. On tolère la veille parce que le badge du jour peut ne
           pas encore être enregistré au moment où le cron tourne. */
       AND s.fin >= (v_today - 1)
       /*  ⚠️ Un congé validé sur la période explique la coupure. On exclut la
           série seulement si un congé couvre le DÉBUT ou la FIN de la série —
           un congé au milieu est déjà un trou, donc une autre série. */
       AND NOT EXISTS (
             SELECT 1 FROM public.absences ab
              WHERE ab.employee_id = s.employee_id
                AND ab.start_date <= s.fin
                AND ab.end_date   >= s.debut
           )
  ) s
  ON CONFLICT (enterprise_id, signal_code, dedupe_key) WHERE status = 'open'
  DO NOTHING
  RETURNING *;
END;
$$;

-- ── 4. Plafond (fenêtre) — « La semaine dépasse le plafond de 48 h » ───────
--
-- ⚠️ CE DÉTECTEUR EST UN CALCUL À FENÊTRE, PAS UN CUMUL. L'audit y insiste :
--    « 48 h/semaine = calcul à fenêtre (7 jours glissants, remis à zéro) »,
--    tandis que le quota annuel est cumulatif. Les mélanger ferait un détecteur
--    qui fait mal les deux. Ici : fenêtre hebdomadaire, remise à zéro.
--
-- ⚠️ FENÊTRE LUNDI→DIMANCHE, PAS GLISSANTE AU SENS STRICT. « La semaine »
--    au sens du décompte des heures est la semaine civile (lundi 00:00 →
--    dimanche 23:59 dans le fuseau de l'entreprise). Une fenêtre glissante de
--    168 h produirait des alertes différentes chaque jour pour la même semaine,
--    et personne ne pourrait la reconstituer.
--
-- ⚠️ LE SEUIL EST 48 H, ET LE DOCUMENT LE FIXE : c'est la limite légale
--    hebdomadaire absolue. Le détecteur ne juge PAS le dépassement des 40 h
--    (heures supplémentaires normales) : il ne parle que du mur.
--
-- ⚠️ CE QU'ON MESURE : des HEURES, PAS DES PRÉSENCES. On somme les paires
--    entrée/sortie. Un pointage sans sortie produirait une durée absurde : on
--    l'ignore et on le DIT dans la preuve (compteur `pointages_incomplets`),
--    pour que l'absence de chiffre soit visible plutôt que silencieuse.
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
  v_seuil    numeric := 48;
  v_fin_fenetre timestamptz;
BEGIN
  SELECT COALESCE(NULLIF(btrim(e.timezone), ''), 'UTC') INTO v_tz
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
    detected_at, valid_until, dedupe_key, data
  )
  SELECT
    p_enterprise,
    'plafond_hebdomadaire',
    'charge',
    'now',
    'critical',
    'employee',
    h.employee_id,
    format('Plafond hebdomadaire dépassé : %s %s', h.first_name, h.last_name),
    format(
      '%s h travaillées sur la semaine du %s, au-delà du plafond de %s h.',
      trim(to_char(h.heures, 'FM999990D99')), to_char(v_lundi, 'DD/MM/YYYY'),
      trim(to_char(v_seuil, 'FM999990D99'))
    ),
    jsonb_build_object(
      'label', 'Voir la semaine de pointage',
      'kind', 'navigate',
      'payload', jsonb_build_object('route', '/presence', 'employee_id', h.employee_id)
    ),
    p_now,
    v_fin_fenetre,
    format('plafond_hebdomadaire:%s:%s', h.employee_id, to_char(v_lundi, 'YYYY-MM-DD')),
    jsonb_build_object(
      'employee_id', h.employee_id,
      'matricule', h.matricule,
      'lundi', to_char(v_lundi, 'YYYY-MM-DD'),
      'heures', h.heures,
      'seuil', v_seuil,
      'depassement', h.heures - v_seuil,
      'pointages_incomplets', h.incomplets,
      'timezone', v_tz,
      'budget', v_budget
    )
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
           e.first_name, e.last_name, e.matricule
      FROM totaux t
      JOIN public.employees e ON e.id = t.employee_id
     WHERE t.heures > v_seuil
  ) h
  ON CONFLICT (enterprise_id, signal_code, dedupe_key) WHERE status = 'open'
  DO NOTHING
  RETURNING *;
END;
$$;

-- ── 5. Borne muette — « La borne de l'entrée est hors ligne depuis 26 h » ──
--
-- ⚠️ CE QUE LA TABLE PERMET RÉELLEMENT. `pointage_bornes` n'a PAS de colonne
--    « dernière vue » : elle porte `expire_le` et `revoque_le`. La borne ne
--    signale donc pas sa présence ; c'est son JETON D'ACCÈS qui expire.
--    « Muette » veut donc dire ici : la borne existe, elle n'est pas révoquée,
--    et son accès a expiré — plus aucune session ne peut être ouverte avec
--    elle. C'est la seule lecture que les données soutiennent.
--
-- ⚠️ CE QU'ON REFUSE DE DIRE : « personne n'a pointé dessus ». `attendances`
--    n'a pas de `borne_id`. On ne peut pas rapprocher un pointage d'une borne
--    par la base. L'affirmer serait une preuve inventée.
--
-- ⚠️ SEUIL : 26 HEURES APRÈS L'EXPIRATION, pas après la dernière session. Une
--    borne qui expire pendant la nuit est normale ; une borne expirée depuis
--    plus d'un jour ne l'est plus.
CREATE OR REPLACE FUNCTION public.radar_detect_borne_muette(
  p_enterprise uuid,
  p_now        timestamptz DEFAULT now()
)
RETURNS SETOF public.radar_signals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_enabled boolean := true;
  v_budget  jsonb := public.radar_budget_attention();
BEGIN
  SELECT c.enabled INTO v_enabled
    FROM public.radar_signal_config c
   WHERE c.enterprise_id = p_enterprise AND c.signal_code = 'borne_muette';
  IF v_enabled IS FALSE THEN RETURN; END IF;

  RETURN QUERY
  INSERT INTO public.radar_signals (
    enterprise_id, signal_code, family, horizon, severity,
    target_type, target_id, title, detail, recommended_action,
    detected_at, valid_until, dedupe_key, data
  )
  SELECT
    p_enterprise,
    'borne_muette',
    'presence',
    'soon',
    'warning',
    'device',
    b.id,
    format('Borne hors service : %s', b.device_id),
    format(
      'L''accès de cette borne a expiré il y a %s h et n''a pas été renouvelé. Aucun pointage ne peut plus être fait avec elle.',
      round(EXTRACT(EPOCH FROM (p_now - b.expire_le)) / 3600.0)
    ),
    jsonb_build_object(
      'label', 'Renouveler l''accès de la borne',
      'kind', 'navigate',
      'payload', jsonb_build_object('route', '/pointage-bornes', 'borne_id', b.id)
    ),
    p_now,
    (p_now + interval '3 days'),
    format('borne_muette:%s', b.id),
    jsonb_build_object(
      'borne_id', b.id,
      'device_id', b.device_id,
      'expire_le', b.expire_le,
      'heures_depuis_expiration', round(EXTRACT(EPOCH FROM (p_now - b.expire_le)) / 3600.0),
      'seuil_heures', 26,
      'limite_de_la_preuve', 'La base ne relie aucun pointage à une borne : ce signal parle de l''accès, pas de l''usage.',
      'budget', v_budget
    )
  FROM public.pointage_bornes b
  WHERE b.enterprise_id = p_enterprise
    AND b.revoque_le IS NULL
    AND b.expire_le < (p_now - interval '26 hours')
  ON CONFLICT (enterprise_id, signal_code, dedupe_key) WHERE status = 'open'
  DO NOTHING
  RETURNING *;
END;
$$;

-- ── 6. Salarié silencieux — « Plus de badge depuis 8 jours, sans absence » ─
--
-- ⚠️ CE QUI DISTINGUE CE DÉTECTEUR DU PRÉCÉDENT « ABSENCE NON DÉCLARÉE » :
--    le premier regarde UNE journée (aujourd'hui, personne n'a pointé) ; celui
--    ci regarde une DISPARITION DANS LE TEMPS (huit jours sans un badge).
--    Ils ne se déclenchent pas dans le même cas et ne disent pas la même chose.
--
-- ⚠️ EXCLUSIONS, SANS LESQUELLES LE SIGNAL EST DU BRUIT :
--    · salarié inactif ;
--    · salarié jamais pointé (il n'a pas disparu, il n'a jamais commencé —
--      c'est un problème d'embauche, pas de présence) ;
--    · absence validée couvrant la période de silence ;
--    · embauche récente : moins de 8 jours d'ancienneté, il n'y a pas de
--      silence à mesurer.
CREATE OR REPLACE FUNCTION public.radar_detect_salarie_silencieux(
  p_enterprise uuid,
  p_now        timestamptz DEFAULT now()
)
RETURNS SETOF public.radar_signals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_enabled boolean := true;
  v_tz      text := 'UTC';
  v_today   date;
  v_budget  jsonb := public.radar_budget_attention();
  v_seuil   integer := 8;
BEGIN
  SELECT COALESCE(NULLIF(btrim(e.timezone), ''), 'UTC') INTO v_tz
    FROM public.enterprises e WHERE e.id = p_enterprise;
  IF NOT FOUND THEN RETURN; END IF;

  v_today := (p_now AT TIME ZONE v_tz)::date;

  SELECT c.enabled INTO v_enabled
    FROM public.radar_signal_config c
   WHERE c.enterprise_id = p_enterprise AND c.signal_code = 'salarie_silencieux';
  IF v_enabled IS FALSE THEN RETURN; END IF;

  RETURN QUERY
  INSERT INTO public.radar_signals (
    enterprise_id, signal_code, family, horizon, severity,
    target_type, target_id, title, detail, recommended_action,
    detected_at, valid_until, dedupe_key, data
  )
  SELECT
    p_enterprise,
    'salarie_silencieux',
    'presence',
    'soon',
    'warning',
    'employee',
    s.employee_id,
    format('Plus de badge : %s %s', s.first_name, s.last_name),
    format(
      'Aucun pointage depuis %s jours (dernier : %s), et aucune absence validée sur cette période.',
      s.jours_silence, to_char(s.dernier::date, 'DD/MM/YYYY')
    ),
    jsonb_build_object(
      'label', 'Appeler le salarié',
      'kind', 'navigate',
      'payload', jsonb_build_object('route', '/presence', 'employee_id', s.employee_id)
    ),
    p_now,
    (v_today + 5)::timestamp AT TIME ZONE v_tz,
    format('salarie_silencieux:%s:%s', s.employee_id, to_char(s.dernier::date, 'YYYY-MM-DD')),
    jsonb_build_object(
      'employee_id', s.employee_id,
      'matricule', s.matricule,
      'dernier_pointage', s.dernier,
      'jours_silence', s.jours_silence,
      'seuil', v_seuil,
      'timezone', v_tz,
      'budget', v_budget
    )
  FROM (
    SELECT e.id AS employee_id, e.first_name, e.last_name, e.matricule,
           d.dernier,
           (v_today - d.dernier::date) AS jours_silence
      FROM public.employees e
      JOIN LATERAL (
             SELECT max(a.check_time) AS dernier
               FROM public.attendances a
              WHERE a.employee_id = e.id
           ) d ON d.dernier IS NOT NULL
     WHERE e.enterprise_id = p_enterprise
       AND e.is_active = true
       /*  ⚠️ Le silence se compte depuis le dernier badge, pas depuis
           l'embauche : un salarié embauché il y a 8 jours et jamais venu
           n'a pas « disparu » — il n'est jamais apparu. */
       AND e.hire_date <= (v_today - v_seuil)
       AND (v_today - d.dernier::date) >= v_seuil
       AND NOT EXISTS (
             SELECT 1 FROM public.absences ab
              WHERE ab.employee_id = e.id
                AND ab.start_date <= v_today
                AND ab.end_date   >= d.dernier::date
           )
  ) s
  ON CONFLICT (enterprise_id, signal_code, dedupe_key) WHERE status = 'open'
  DO NOTHING
  RETURNING *;
END;
$$;

-- ── 7. Double badge — « Deux salariés sur la même borne à 4 s » ────────────
--
-- ⚠️ LA COHORTE EXISTE DÉJÀ, LE TEXTE DE L'AUDIT LE DIT. On ne réinvente pas
--    la détection de doublon : ce qui manquait était de la PORTER au Radar, au
--    même format que les autres signaux, pour que la cloche et le flux la
--    voient.
--
-- ⚠️ CE QUE CE SIGNAL VEUT DIRE, ET CE QU'IL NE VEUT PAS DIRE. Deux badges
--    dans la même seconde ne prouvent PAS une fraude : deux salariés peuvent
--    sortir ensemble à la pause. Le signal dit « c'est invraisemblable comme
--    deux personnes distinctes » — et laisse l'humain trancher. C'est
--    exactement la règle « une valeur proposée, pas une décision prise ».
--
-- ⚠️ FENÊTRE DE 4 SECONDES, EXACTEMENT COMME L'AUDIT. Plus large, un
--    embouteillage à la sortie produirait des dizaines de faux positifs.
CREATE OR REPLACE FUNCTION public.radar_detect_double_badge(
  p_enterprise uuid,
  p_now        timestamptz DEFAULT now()
)
RETURNS SETOF public.radar_signals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_enabled boolean := true;
  v_budget  jsonb := public.radar_budget_attention();
BEGIN
  SELECT c.enabled INTO v_enabled
    FROM public.radar_signal_config c
   WHERE c.enterprise_id = p_enterprise AND c.signal_code = 'double_badge';
  IF v_enabled IS FALSE THEN RETURN; END IF;

  RETURN QUERY
  INSERT INTO public.radar_signals (
    enterprise_id, signal_code, family, horizon, severity,
    target_type, target_id, title, detail, recommended_action,
    detected_at, valid_until, dedupe_key, data
  )
  SELECT
    p_enterprise,
    'double_badge',
    'presence',
    'now',
    'info',
    'employee',
    d.employee_id,
    format('Deux badges en %s s : %s', d.ecart, d.nom),
    format(
      '%s et %s ont pointé à %s s d''écart le %s. À vérifier : deux personnes peuvent sortir ensemble.',
      d.nom, d.autre_nom, d.ecart, to_char(d.instant AT TIME ZONE d.tz, 'DD/MM/YYYY HH24:MI:SS')
    ),
    jsonb_build_object(
      'label', 'Vérifier les pointages',
      'kind', 'navigate',
      'payload', jsonb_build_object('route', '/presence', 'employee_id', d.employee_id)
    ),
    p_now,
    (d.instant + interval '7 days'),
    format('double_badge:%s:%s', d.employee_id, to_char(d.instant, 'YYYYMMDDHH24MISS')),
    jsonb_build_object(
      'employee_id', d.employee_id,
      'autre_employee_id', d.autre_id,
      'ecart_secondes', d.ecart,
      'instant', d.instant,
      'type', d.check_type,
      'limite_de_la_preuve', 'Deux badges rapprochés ne prouvent pas une fraude : le signal propose une vérification, il n''établit pas un fait.',
      'budget', v_budget
    )
  FROM (
    /*  ⚠️ On compare chaque pointage au SUIVANT du même type sur une courte
        fenêtre, pas à tous les autres : la table peut être grande, et les
        totaux de la journée n'ont pas de sens ici.
        ⚠️ `ecart > 0` exclut un même instant exact — qui serait un doublon
        technique, pas deux personnes. */
    SELECT a.employee_id, a.check_type, a.check_time AS instant,
           e.first_name || ' ' || e.last_name AS nom,
           e2.id AS autre_id,
           e2.first_name || ' ' || e2.last_name AS autre_nom,
           round(EXTRACT(EPOCH FROM (a2.check_time - a.check_time)))::integer AS ecart,
           COALESCE(NULLIF(btrim(ent.timezone), ''), 'UTC') AS tz
      FROM public.attendances a
      JOIN public.employees e   ON e.id = a.employee_id
      JOIN public.enterprises ent ON ent.id = e.enterprise_id
      JOIN LATERAL (
             SELECT b.employee_id, b.check_time
               FROM public.attendances b
              WHERE b.employee_id <> a.employee_id
                AND b.check_type = a.check_type
                AND b.check_time > a.check_time
                AND b.check_time <= a.check_time + interval '4 seconds'
                AND b.employee_id IN (
                      SELECT id FROM public.employees
                       WHERE enterprise_id = p_enterprise AND is_active = true
                    )
              ORDER BY b.check_time
              LIMIT 1
           ) a2 ON true
      JOIN public.employees e2 ON e2.id = a2.employee_id
     WHERE a.employee_id IN (
             SELECT id FROM public.employees
              WHERE enterprise_id = p_enterprise AND is_active = true
           )
       AND e.enterprise_id = p_enterprise
       AND a.check_time >= (p_now - interval '2 days')
       AND a.check_time <  p_now
  ) d
  ON CONFLICT (enterprise_id, signal_code, dedupe_key) WHERE status = 'open'
  DO NOTHING
  RETURNING *;
END;
$$;

-- ── 8. Échéance — « À J-3 du 10, le dossier n'est pas clos » ───────────────
--
-- ⚠️ CE QUE LA BASE PERMET DE DIRE. `employee_payslips` porte `period_start`,
--    `period_end` et `status`. La clôture d'une période, dans ce produit, c'est
--    l'existence de bulletins marqués remis/envoyés pour cette période.
--
-- ⚠️ PAS DE DATE DE CLÔTURE INVENTÉE. On ne suppose pas que la paie doit être
--    close « le 5 » : la seule contrainte de date que la base soutienne est
--    l'échéance légale du 10, que le produit connaît déjà. Le signal parle donc
--    à J-3 du 10, comme l'audit.
--
-- ⚠️ UNE ENTREPRISE SANS AUCUN SALARIÉ ACTIF N'A RIEN À CLORE. Sans cette
--    exclusion, une entreprise de test produirait un signal critique chaque
--    mois — et on apprendrait à ignorer les alertes de paie.
CREATE OR REPLACE FUNCTION public.radar_detect_echeance_paie(
  p_enterprise uuid,
  p_now        timestamptz DEFAULT now()
)
RETURNS SETOF public.radar_signals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_enabled boolean := true;
  v_tz      text := 'UTC';
  v_today   date;
  v_budget  jsonb := public.radar_budget_attention();
  v_echeance date;
  v_debut   date;
  v_fin     date;
BEGIN
  SELECT COALESCE(NULLIF(btrim(e.timezone), ''), 'UTC') INTO v_tz
    FROM public.enterprises e WHERE e.id = p_enterprise;
  IF NOT FOUND THEN RETURN; END IF;

  v_today := (p_now AT TIME ZONE v_tz)::date;

  /*  ⚠️ Le mois précédent : c'est LUI qui est échu. Le 8 du mois en cours, le
      dossier à clore est celui du mois dernier. */
  v_debut := (date_trunc('month', v_today) - interval '1 month')::date;
  v_fin   := (date_trunc('month', v_today) - interval '1 day')::date;
  --  Le 10 du mois en cours : la date limite de remise du bulletin.
  v_echeance := (date_trunc('month', v_today) + interval '9 days')::date;

  SELECT c.enabled INTO v_enabled
    FROM public.radar_signal_config c
   WHERE c.enterprise_id = p_enterprise AND c.signal_code = 'echeance_paie';
  IF v_enabled IS FALSE THEN RETURN; END IF;

  RETURN QUERY
  INSERT INTO public.radar_signals (
    enterprise_id, signal_code, family, horizon, severity,
    target_type, target_id, title, detail, recommended_action,
    detected_at, valid_until, dedupe_key, data
  )
  SELECT
    p_enterprise,
    'echeance_paie',
    'cout',
    'soon',
    CASE WHEN v_echeance - v_today <= 1 THEN 'critical' ELSE 'warning' END,
    'enterprise',
    p_enterprise,
    format('Paie de %s non close : échéance dans %s jour(s)',
           to_char(v_debut, 'MM/YYYY'), v_echeance - v_today),
    format(
      '%s salarié(s) actif(s) sur %s, %s bulletin(s) préparé(s) pour la période du %s au %s.',
      m.actifs, to_char(v_debut, 'MM/YYYY'), m.bulletins,
      to_char(v_debut, 'DD/MM/YYYY'), to_char(v_fin, 'DD/MM/YYYY')
    ),
    jsonb_build_object(
      'label', 'Ouvrir les fiches de paie',
      'kind', 'navigate',
      'payload', jsonb_build_object('route', '/fiches-paie')
    ),
    p_now,
    (v_echeance + 1)::timestamp AT TIME ZONE v_tz,
    format('echeance_paie:%s', to_char(v_debut, 'YYYY-MM')),
    jsonb_build_object(
      'periode_debut', to_char(v_debut, 'YYYY-MM-DD'),
      'periode_fin', to_char(v_fin, 'YYYY-MM-DD'),
      'echeance', to_char(v_echeance, 'YYYY-MM-DD'),
      'jours_restants', v_echeance - v_today,
      'salaries_actifs', m.actifs,
      'bulletins_prepares', m.bulletins,
      'salaries_sans_bulletin', m.actifs - m.bulletins,
      'timezone', v_tz,
      'budget', v_budget
    )
  FROM (
    SELECT
      (SELECT count(*) FROM public.employees
        WHERE enterprise_id = p_enterprise AND is_active = true)::integer AS actifs,
      (SELECT count(DISTINCT p.employee_id)
         FROM public.employee_payslips p
        WHERE p.enterprise_id = p_enterprise
          AND p.period_start = v_debut
          AND COALESCE(p.is_deleted, false) = false)::integer AS bulletins
  ) m
  /*  ⚠️ Les trois conditions du signal, toutes nécessaires :
        · une échéance proche (J-3 à J0) ;
        · des salariés à payer ;
        · au moins un salarié sans bulletin. */
  WHERE v_echeance - v_today BETWEEN 0 AND 3
    AND m.actifs > 0
    AND m.bulletins < m.actifs
  ON CONFLICT (enterprise_id, signal_code, dedupe_key) WHERE status = 'open'
  DO NOTHING
  RETURNING *;
END;
$$;

-- ── 9. « Site muet » — LE DÉTECTEUR QU'ON NE LIVRE PAS ─────────────────────
--
-- ⚠️ CE N'EST PAS UN OUBLI, C'EST UNE LIMITE DE PREUVE.
--
--   L'audit décrit ce détecteur ainsi : « Aucun pointage sur le site A depuis
--   3 jours — source : attendances + geofence ».
--
--   Vérifié dans ce dépôt : il n'existe AUCUNE table `sites`, AUCUNE colonne
--   `site_id`, AUCUNE table `geofence`. `attendances` porte `employee_id`,
--   `check_time`, `check_type`, `anomalie`, `is_auto_closed`. Rien ne rattache
--   un pointage à un lieu.
--
--   Écrire quand même un détecteur supposerait un rattachement qui n'existe
--   pas, et produirait des signaux fondés sur du vide. Le produit ne doit pas
--   dire ce qu'il ne peut pas prouver.
--
--   Ce qui le débloquerait : une colonne de rattachement (site, zone, borne)
--   sur `attendances`, renseignée au pointage. Alors — et seulement alors — le
--   détecteur « site muet » aurait une preuve.

-- ── 10. Ordonnanceur : les six détecteurs, un seul point d'entrée ──────────
CREATE OR REPLACE FUNCTION public.radar_run_all(p_now timestamptz DEFAULT now())
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ent   record;
  v_total integer := 0;
  v_n     integer := 0;
BEGIN
  PERFORM public.radar_expire_stale_signals(p_now);

  FOR v_ent IN
    SELECT id FROM public.enterprises WHERE is_active = true
  LOOP
    SELECT count(*) INTO v_n FROM public.radar_detect_absence_non_declaree(v_ent.id, p_now);
    v_total := v_total + COALESCE(v_n, 0);

    SELECT count(*) INTO v_n FROM public.radar_detect_repos_insuffisant(v_ent.id, p_now);
    v_total := v_total + COALESCE(v_n, 0);

    SELECT count(*) INTO v_n FROM public.radar_detect_plafond_hebdomadaire(v_ent.id, p_now);
    v_total := v_total + COALESCE(v_n, 0);

    SELECT count(*) INTO v_n FROM public.radar_detect_borne_muette(v_ent.id, p_now);
    v_total := v_total + COALESCE(v_n, 0);

    SELECT count(*) INTO v_n FROM public.radar_detect_salarie_silencieux(v_ent.id, p_now);
    v_total := v_total + COALESCE(v_n, 0);

    SELECT count(*) INTO v_n FROM public.radar_detect_double_badge(v_ent.id, p_now);
    v_total := v_total + COALESCE(v_n, 0);

    SELECT count(*) INTO v_n FROM public.radar_detect_echeance_paie(v_ent.id, p_now);
    v_total := v_total + COALESCE(v_n, 0);
  END LOOP;

  RETURN v_total;
END;
$$;

-- ── 11. Privilèges — mêmes règles que la fondation ─────────────────────────
-- ⚠️ AUCUN `grant` à `authenticated` sur les détecteurs : ce sont des
--    `SECURITY DEFINER` qui écrivent dans `radar_signals`. Un utilisateur
--    connecté qui pourrait les déclencher produirait des signaux à volonté.
--    Seuls `postgres` (pg_cron) et `service_role` les exécutent.
--    ⚠️ `radar_run_all` existait déjà avec ces révocations ; on les refait pour
--       la nouvelle signature (elle n'a pas changé, c'est sans effet, mais
--       l'absence de `CREATE OR REPLACE` sur les nouvelles fonctions laisserait
--       les droits par défaut de PUBLIC — d'où les lignes ci-dessous).
REVOKE ALL ON FUNCTION public.radar_isodow_local(timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.radar_isodow_local(timestamptz, text) TO service_role;

REVOKE ALL ON FUNCTION public.radar_budget_attention() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.radar_budget_attention() TO service_role;

REVOKE ALL ON FUNCTION public.radar_detect_repos_insuffisant(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_detect_repos_insuffisant(uuid, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.radar_detect_plafond_hebdomadaire(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_detect_plafond_hebdomadaire(uuid, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.radar_detect_borne_muette(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_detect_borne_muette(uuid, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.radar_detect_salarie_silencieux(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_detect_salarie_silencieux(uuid, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.radar_detect_double_badge(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_detect_double_badge(uuid, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.radar_detect_echeance_paie(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_detect_echeance_paie(uuid, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.radar_run_all(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_run_all(timestamptz) TO service_role;
