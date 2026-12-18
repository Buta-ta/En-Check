// src/services/hoursCalculator.js
// ═══════════════════════════════════════════════════════════
// 🧮 HOURS CALCULATOR (CORRIGÉ v3.0 - Taux dynamiques)
// ✅ Fix : Taux heures sup dynamiques depuis settings entreprise
// ✅ Fix : Session ouverte plafonnée intelligemment
// ✅ Fix : Fenêtre de pointage stricte
// ✅ Fix : Attendu calculé correctement depuis planning
// ═══════════════════════════════════════════════════════════

import { supabase } from '../lib/supabase'
import { controlerSemaines, baremeHebdomadaire } from '../lib/decompteHebdomadaire'
import { heuresHebdomadairesDepuisMensuel } from '../lib/contratTravail'
import { reglesPays, DOMAINE_HS as DOMAINE_HEURES_SUPPLEMENTAIRES } from '../lib/conformiteTempsTravail'
import FeatureService, { FEATURES } from './featureService'
import HolidayService from './holidayService'
import {
  calculerDureeSecondes,
  formaterHeureLocale,
  minutesDepuisMinuit,
  jourLocal,
  getPartsLocaux,
  isValidTimezone,
  heureLocaleVersUTC,
} from '../utils/timezoneUtils'
import {
  SEUILS_PAR_DEFAUT,
  chargerSeuilsPointage,
  validerCibleEstimation,
  estEstimationNonValidee,
  estEstimationEcartee,
  estLigneHorsCalcul,
  estRebondNeutralise,
} from './seuilsPointage'
import {
  resoudreMajorationFerie,
  normaliserCodePays,
  PAYS_EXIGEANT_ZONE,
  TAUX_FERIE_PAR_DEFAUT,
} from './feriesMajoration'
import {
  agregerParSemaine,
  evaluerSeuilsHebdo,
  messageDepassement,
  semainesDeLaPeriode,
} from './plafondHebdomadaire'
import { evaluerReposQuotidien, messageRepos } from './reposQuotidien'
import { activationAlerte as encheckActivationAlerte, resoudre as resoudreRegleTemps } from './reglesTempsTravail'
import { lundiDeLaSemaine } from './seuilsHebdoParSemaine'
import { resoudrePlanCasePaie } from './casesPaie'

//  Aucun seuil de pointage n'est plus écrit en dur dans ce moteur : ils viennent
//  de `encheck_reglages_pointage` (voir src/services/seuilsPointage.js). Les
//  constantes ci-dessous ne sont que le repli contractuel, jamais un réglage.
const H = (seuils, cle) => {
  const n = Number(seuils?.[cle])
  return Number.isFinite(n) && n > 0 ? n : SEUILS_PAR_DEFAUT[cle]
}

/**
 * Fenêtre de LECTURE des pointages, plus large que l'année civile.
 *
 * POURQUOI (constat P1) : une semaine peut commencer en décembre et finir en
 * janvier ; le repos entre deux journées se mesure aussi entre un 31/12 et un
 * 01/01. Bornée à l'année de la date de référence, la lecture fait disparaître
 * ces journées sans rien dire : 50 h deviennent 30 h + 20 h, et un écart de
 * repos de 4 h 30 devient « aucun écart ».
 *
 * Ce que la fenêtre couvre : l'année civile ∪ la semaine du 1ᵉʳ du mois ∪ la
 * semaine du dernier jour du mois ∪ le lendemain du dernier jour du mois.
 * Rien de plus : les totaux mensuels et annuels continuent de boucler sur leurs
 * propres listes de jours, donc ces journées supplémentaires ne les touchent
 * jamais.
 */
export function fenetreDeLecture({ debutAnnee, finAnnee, debutMois, finMois }) {
  const debutSemaines = getWeekPeriod(debutMois).startDate
  const finSemaines = getWeekPeriod(finMois).endDate
  const lendemain = (() => {
    const d = new Date(`${finMois}T00:00:00`)
    d.setDate(d.getDate() + 1)
    return toDateKeyLocal(d)
  })()

  return {
    debut: [debutAnnee, debutSemaines].sort()[0],
    fin: [finAnnee, finSemaines, lendemain].sort().pop(),
    debutSemaines,
    finSemaines,
    lendemain,
  }
}

export async function calculateEmployeeHours(employeeId, enterpriseId, referenceDate = new Date()) {
  const ref = new Date(referenceDate)

  // ── 1) Charger employé + entreprise ───────────────────────
  const [{ data: employee, error: empErr }, { data: enterprise, error: entErr }] = await Promise.all([
    supabase
      .from('employees')
      .select('id, enterprise_id, matricule, first_name, last_name, photo_url')
      .eq('id', employeeId)
      .single(),
    supabase
      .from('enterprises')
      .select('id, currency, timezone, country_code, auto_close_enabled, auto_close_time, auto_close_grace_minutes')
      .eq('id', enterpriseId)
      .single(),
  ])

  if (empErr || !employee) throw new Error('Employé introuvable')
  if (entErr || !enterprise) throw new Error('Entreprise introuvable')
  // Un calcul ne doit jamais mélanger la personne d'une entreprise avec les
  // règles ou le fuseau d'une autre, même si les deux sont lisibles au compte.
  if (!employee.enterprise_id || employee.enterprise_id !== enterprise.id || enterprise.id !== enterpriseId) {
    throw new Error('Employé indisponible pour cette entreprise')
  }

  //  ⚙️ Les seuils viennent de la base (une seule source, décision §4.4).
  //  `chargerSeuilsPointage` ne rejette jamais : hors-ligne / base non migrée,
  //  il rend le contrat implicite, donc les chiffres affichés restent les mêmes
  //  que ceux du moteur SQL.
  const seuils = await chargerSeuilsPointage(enterprise.id)

  const enterpriseCfg = {
    id: enterprise.id,
    currency: enterprise.currency || 'XAF',
    autoCloseEnabled: enterprise.auto_close_enabled === true,
    autoCloseTime: (enterprise.auto_close_time || '23:59:00').slice(0, 8),
    autoCloseGraceMinutes: Number.isFinite(enterprise.auto_close_grace_minutes)
      ? Number(enterprise.auto_close_grace_minutes)
      : 0,
    timezone: enterprise.timezone || 'Africa/Porto-Novo',
    //  Pays de l'entreprise : nécessaire pour résoudre le plancher légal du
    //  férié. `null` n'est pas une erreur ici — la résolution le dira
    //  explicitement (avertissement `pays_inconnu`), plutôt que de deviner.
    pays: normaliserCodePays(enterprise.country_code),
    paysBrut: enterprise.country_code || null,
    zone: null,
    seuils,
  }

  // ── 2) Périodes ──────────────────────────────────────────
  const yearPeriod = getYearPeriod(ref)
  const monthPeriod = getMonthPeriod(ref)
  const weekPeriod = getWeekPeriod(ref)
  let todayKey = toDateKeyLocal(ref)

  //  ⚠️ La lecture des pointages dépasse l'année civile (voir `fenetreDeLecture`).
  const {
    debut: debutLecture,
    fin: finLecture,
    debutSemaines,
    finSemaines,
    lendemain: lendemainFinMois,
  } = fenetreDeLecture({
    debutAnnee: yearPeriod.startDate,
    finAnnee: yearPeriod.endDate,
    debutMois: monthPeriod.startDate,
    finMois: monthPeriod.endDate,
  })

  const debutLectureISO = new Date(`${debutLecture}T00:00:00`).toISOString()
  const finLectureISO = new Date(`${finLecture}T23:59:59.999`).toISOString()

  // ── 3) Charger attendances ──────────────────────────────────
  //  Les colonnes `estimation_*` arrivent avec la migration des fondations :
  //  elles servent à distinguer une sortie RÉELLE d'une sortie PRÉSUMÉE, et à
  //  exclure les présomptions non validées de tout ce qui touche l'argent.
  const { data: attendancesRaw, error: attErr } = await supabase
    .from('attendances')
    .select(
      'id, employee_id, enterprise_id, check_time, check_type, is_auto_closed, method, ' +
        'anomalie, estimation_validee_le, estimation_remplacee_le, estimation_niveau, estimation_confiance',
    )
    .eq('employee_id', employeeId)
    .gte('check_time', debutLectureISO)
    .lte('check_time', finLectureISO)
    .order('check_time', { ascending: true })

  if (attErr) throw attErr
  const attendances = attendancesRaw || []

  // ── 4) Charger absences ─────────────────────────────────────
  const { data: absencesRaw } = await supabase
    .from('absences')
    .select('id, employee_id, start_date, end_date, reason')
    .eq('employee_id', employeeId)
    .or(`start_date.lte.${yearPeriod.endDate},end_date.gte.${yearPeriod.startDate}`)

  const absences = absencesRaw || []

  // ── 4 bis) La durée contractuelle — pour les heures complémentaires ──────
  //  ⚖️ ROUND 190. Sans elle, le seuil de 40 h s'applique à un salarié qui a
  //     signé pour 20 h, et ses heures entre 20 h et 40 h n'existent pour
  //     personne.
  //
  //  ⚠️ On lit `employee_payroll_profiles` et non `employees` : c'est de là
  //     que viennent déjà les heures contractuelles (voir payrollService).
  //     Un profil absent n'est PAS une erreur : c'est une donnée manquante,
  //     et `heuresContractuelles = null` la fait dire par le constat
  //     (`contratManquant`) au lieu de supposer un temps plein.
  //
  //  ⚠️ La colonne est MENSUELLE. La conversion vit dans `contratTravail`
  //     (`heuresHebdomadairesDepuisMensuel`) : elle était recopiée ici, dans
  //     `seuilPourCeSalarie` et dans l'écran des heures sup. Une seule fonction,
  //     une seule unité.
  const { data: profilPaie, error: profilErr } = await supabase
    .from('employee_payroll_profiles')
    .select('contract_hours_per_month, is_active')
    .eq('employee_id', employeeId)
    .eq('is_active', true)
    .maybeSingle()

  //  Une erreur ici ne doit pas casser tout le calcul des heures : on la
  //  signale et on continue, la durée contractuelle sera simplement inconnue.
  const heuresContractuelles = profilErr
    ? null
    : heuresHebdomadairesDepuisMensuel(profilPaie?.contract_hours_per_month)

  // ── 5) Planning ──────────────────────────────────────────────
  //  Les grilles horaires portent des dates d'effet : on ne charge plus « la »
  //  grille de l'employé, mais celles qui peuvent s'appliquer sur la période,
  //  puis on retient pour chaque journée celle qui était en vigueur ce jour-là.
  //  Une grille changée en mars ne retouche donc jamais janvier.
  const { plansParJour, employeeScheduleRow, defaultScheduleRow } = await loadPlanningsDeLaPeriode({
    supabase,
    employeeId,
    enterpriseId: employee.enterprise_id,
    startDate: yearPeriod.startDate,
    endDate: yearPeriod.endDate,
  })

  const plan = resolvePlanForExpected(employeeScheduleRow, defaultScheduleRow)

  //  À 01:00 du matin, la journée de travail en cours est encore celle d'hier
  //  quand la bascule est à 04:00 : le tableau de bord doit montrer la garde en
  //  cours, pas une journée vide.
  if (plan) todayKey = cleJourDeTravail(ref, plan.bascule, enterprise.timezone || null)
  const scheduleResolved = resolveScheduleLikeRetards(employeeScheduleRow, defaultScheduleRow)

  // ── 6) Jours fériés ──────────────────────────────────────────
  const { set: holidaysSet, map: holidayMap } = await loadHolidayContext(
    employee.enterprise_id,
    yearPeriod.startDate,
    yearPeriod.endDate,
  )

  // ── 7) Contexte heures sup ───────────────────────────────────
  //  ⚠️ LES LUNDIS SONT CALCULÉS AVANT LE CHARGEMENT (faille n°3).
  //  Avant, les règles d'alerte étaient demandées AVANT de savoir quelles
  //  semaines seraient jugées : aucune date ne pouvait être posée, et la RPC
  //  (`date_effet <= NULL`) rendait toujours « aucune règle ». Une entreprise
  //  qui cochait la case dans le système versionné obtenait, côté moteur,
  //  « jamais décidée » — et côté écran, « activée ».
  const lundisAResoudre = lundisDeLaPeriode({
    debutSemaines,
    finSemaines,
    lundiReference: lundiDeLaSemaine(todayKey, enterprise.timezone || null),
  })
  const contextOT = await loadOvertimeContext(employee.enterprise_id)
  const { hasOvertimeFeature, overtimeSettings, reglageHebdo, allSchedules } = contextOT
  //  ⚠️ LE CHARGEMENT DES RÈGLES PORTE ENFIN UNE DATE (faille n°3).
  //  Il se faisait dans `loadOvertimeContext` SANS date ni employé : la RPC,
  //  qui filtre sur `date_effet <= p_date`, rendait donc toujours « aucune
  //  règle ». Une entreprise qui cochait la case dans le système versionné
  //  obtenait « jamais décidée » côté moteur, et « activée » côté écran.
  const reglesAlerte = await chargerReglesAlerte(
    employee.enterprise_id,
    employee.id,
    lundisAResoudre,
    { resume: true },
  )

  // ── 8) Calcul jour par jour ──────────────────────────────────
  const daySummaries = buildDaySummariesStrict({
    basculeMinutes: plan ? minutesDeBascule(plan.bascule) : 0,
    attendances,
    enterpriseCfg,
    plan,
    plansParJour,
    //  Niveau 1 = ce qui est ÉCRIT pour cet employé ; Niveau 3 = le réglage
    //  général de l'entreprise. Les séparer est ce qui permet de dire « cette
    //  clôture vient d'une décision, celle-là d'un défaut » (§5).
    planPerso: resolvePlanForExpected(employeeScheduleRow, null),
    planDefaut: resolvePlanForExpected(null, defaultScheduleRow),
    seuils: enterpriseCfg.seuils,
    //  Périodes brutes : la fonction en dérive sa fenêtre de calcul (année civile
    //  élargie aux semaines du mois). Les totaux mensuels et annuels, eux,
    //  continuent de boucler sur leurs propres listes de jours — ils ne voient
    //  donc jamais les journées en trop.
    debutAnnee: yearPeriod.startDate,
    finAnnee: yearPeriod.endDate,
    debutMois: monthPeriod.startDate,
    finMois: monthPeriod.endDate,
  })

  // ── 9) Aujourd'hui ────────────────────────────────────────────
  const todaySummary = daySummaries[todayKey] || makeEmptyDaySummary(todayKey)

  const todayData = {
    date: todayKey,
    worked: formatDurationSeconds(todaySummary.totalSeconds),
    entries: todaySummary.entries,
    break: null,
    openSessionsCount: todaySummary.openSessionsCount,
    hasAutoCloseVirtual: todaySummary.hasAutoCloseVirtual,
    anomalies: todaySummary.anomalies || [],
  }

  // ── 10) Semaine ───────────────────────────────────────────────
  //
  //  ⚠️ LA SEMAINE N'EST PLUS MUETTE SUR LES HEURES SUP.
  //  Elle écrivait `overtime: null` en dur, et le calcul hebdomadaire du
  //  service (`calculateOvertimeForEmployeeWeek`, correct et testé par
  //  12 tests) n'avait AUCUN appelant. Mesuré : ENN-0002, semaine du
  //  16/03/2026, 59,3 h pour un seuil de 48 h → un dépassement brut de
  //  11,3 h dont le service vérifie ensuite qu'il n'est pas déjà payé
  //  au journalier (voir « ce que le branchement a réellement changé »).
  //
  //  Le calcul vit maintenant dans `construireSemaine`, exportée pour être
  //  testable sans base. Le moteur se contente de lui passer ses données.
  const weekAttendus = plan
    ? computeExpectedForRange({
      startDate: weekPeriod.startDate,
      endDate: weekPeriod.endDate,
      plan,
      plansParJour,
      holidaysSet,
      absences,
    })
    : null

  const weekData = construireSemaine({
    jours: listDaysInclusive(weekPeriod.startDate, weekPeriod.endDate)
      .map((d) => ({
        dateStr: d,
        totalWorkedSeconds: (daySummaries[d] || {}).totalSeconds || 0,
      })),
    overtimeSettings,
    //  ⚠️ La règle du module est celle du moteur, pas une règle inventée
    //  ici : sans module, aucun calcul de paie. On n'affiche donc pas
    //  d'heures sup hebdomadaires — mais les heures travaillées restent.
    planningActif: !!(hasOvertimeFeature && overtimeSettings),
    seuils: enterpriseCfg.seuils,
    attendus: weekAttendus,
    //  ⚖️ ROUND 175 — le barème légal vient de la FICHE PAYS, pas des réglages
    //     d'entreprise. `enterpriseCfg.pays` est déjà normalisé plus haut ; s'il
    //     est inconnu, la liste est vide et le module le DIT (`source:
    //     'defaut_produit'`) au lieu de faire passer 25/50 % pour du droit
    //     béninois.
    reglesPaysHS: enterpriseCfg.pays
      ? reglesPays(enterpriseCfg.pays, DOMAINE_HEURES_SUPPLEMENTAIRES)
      : [],
    heuresContractuelles,
  })
  weekData.period = `${formatDateShortFR(weekPeriod.startDate)} - ${formatDateShortFR(weekPeriod.endDate)}`

  // ── 11) Mois (avec taux dynamiques) ───────────────────────────
  const monthDays = listDaysInclusive(monthPeriod.startDate, monthPeriod.endDate)

  let monthWorkedSeconds = 0
  let monthNormalSeconds = 0

  //  Chaque tranche est accumulée PAR TAUX : deux jours à 25 % et 60 % ne se
  //  moyennent pas, et un férié à 150 % ne se confond pas avec une majoration
  //  de nuit. Avant, le résumé gardait « le premier taux vu » (constat A2).
  const otNormalParTaux = new Map()
  const otMajorParTaux = new Map()
  const otFerieParTaux = new Map()

  let monthOpenSessionsCount = 0
  let monthVirtualAutoCloseDays = 0
  //  ⚠️ Les secondes issues d'une sortie PRÉSUMÉE sont comptées à part. Le
  //  moteur les inclut dans `normal_seconds` (comportement historique, non
  //  modifié ici) : ce qui change, c'est qu'on peut enfin les SÉPARER. Sans ce
  //  chiffre, une fiche affichait 8 h pour une entrée seule, sans aucun moyen
  //  de savoir que ces 8 h étaient inventées.
  let monthPresumedSeconds = 0
  //  ⚠️ B : toute réparation automatique du mois, avec sa date.
  const monthAnomalies = []

  //  Trace des fériés rencontrés : ce qui a été majoré, à quel taux, pourquoi.
  const feriesTraces = []
  const avertissementsFeries = new Set()

  for (const d of monthDays) {
    const s = daySummaries[d] || makeEmptyDaySummary(d)
    monthWorkedSeconds += s.totalSeconds
    monthOpenSessionsCount += s.openSessionsCount
    if (s.hasAutoCloseVirtual) monthVirtualAutoCloseDays += 1
    monthPresumedSeconds += Number(s.totalSecondesPresumes) || 0
    for (const a of s.anomalies || []) monthAnomalies.push({ date: d, ...a })

    const holiday = holidayMap.get(d) || null
    const ferie = resoudreFerieDuJour({
      date: d,
      holiday,
      enterpriseCfg,
      overtimeSettings,
    })

    //  Le férié est une majoration LÉGALE : elle ne dépend pas du forfait
    //  « heures supplémentaires ». On la calcule donc même si l'option est
    //  coupée — sinon un jour férié travaillé retomberait au tarif normal.
    const peutCalculer =
      (hasOvertimeFeature && overtimeSettings) || ferie.aMajorer
    const jourExploitable =
      s.totalSeconds > 0 && !s.hasAutoCloseVirtual && !s.hasAutoClosedOut
    let secondesFerieJour = 0

    if (peutCalculer && jourExploitable) {
      const overtimeData = FeatureService.calculateOvertimeForEmployeeDay({
        totalWorkedSeconds: s.totalSeconds,
        employeeSchedule: employeeScheduleRow,
        enterpriseId: employee.enterprise_id,
        dateStr: d,
        allSchedules,
        overtimeSettings,
        //  Présent seulement si le jour est férié ET majorable : c'est ce qui
        //  fait basculer le seuil du jour sur « tout le temps travaillé ».
        holiday: ferie.aMajorer ? { is_worked: false, overtime_rate: ferie.tauxPercent } : null,
      })

      const tranches = tranchesDuJour(overtimeData)
      let totalOt = 0
      for (const t of tranches) {
        totalOt += t.secondes
        if (t.type === 'ferie') {
          cumulerTaux(otFerieParTaux, t.taux, t.secondes)
          secondesFerieJour += t.secondes
        }
        else if (t.type === 'major') cumulerTaux(otMajorParTaux, t.taux, t.secondes)
        else cumulerTaux(otNormalParTaux, t.taux, t.secondes)
      }

      monthNormalSeconds += Math.max(0, s.totalSeconds - totalOt)
    } else {
      monthNormalSeconds += s.totalSeconds
      //  Un férié majorable dont les heures sont « inventées » (sortie
      //  présumée) n'est PAS majoré : on le dit, on ne l'invente pas non plus.
      if (ferie.aMajorer && s.totalSeconds > 0 && (s.hasAutoCloseVirtual || s.hasAutoClosedOut)) {
        avertissementsFeries.add('ferie_sortie_presumee')
      }
    }

    if (ferie.ferie && ferie.aMajorer) {
      feriesTraces.push({
        date: d,
        nom: ferie.nom,
        taux_percent: ferie.tauxPercent,
        niveau: ferie.niveau,
        motif: ferie.motif,
        source: ferie.source,
        secondes_majorees: secondesFerieJour,
        heures_majorees: formatDurationSeconds(secondesFerieJour),
      })
    }
    if (ferie.bloque) avertissementsFeries.add('taux_sous_plancher')
    for (const a of ferie.avertissements || []) avertissementsFeries.add(a)
  }

  const otNormalSeconds = totalSecondes(otNormalParTaux)
  const otMajorSeconds = totalSecondes(otMajorParTaux)
  const otFerieSeconds = totalSecondes(otFerieParTaux)

  //  Taux d'affichage : celui qui pèse le plus. Le calcul, lui, ne l'utilise
  //  plus (chaque tranche est valorisée à son propre taux).
  const appliedRateNormal = otNormalParTaux.size
    ? tauxDominant(otNormalParTaux, null)
    : null
  const appliedRateMajor = otMajorParTaux.size
    ? tauxDominant(otMajorParTaux, null)
    : null

  //  Répartition 50 / 100 conservée pour les écrans historiques.
  let otMajor50Seconds = 0
  let otMajor100Seconds = 0
  for (const [taux, secondes] of otMajorParTaux.entries()) {
    if (taux >= 100) otMajor100Seconds += secondes
    else otMajor50Seconds += secondes
  }

  let monthExpectedSeconds = null
  let monthExpectedDaysCount = null
  let monthAbsenceSeconds = 0

  if (plan) {
    const exp = computeExpectedForRange({
      startDate: monthPeriod.startDate,
      endDate: monthPeriod.endDate,
      plan,
      plansParJour,
      holidaysSet,
      absences,
    })
    monthExpectedSeconds = exp.expectedSeconds
    monthExpectedDaysCount = exp.expectedDaysCount
    monthAbsenceSeconds = exp.absenceSeconds
  }

  const monthRate = (monthExpectedSeconds && monthExpectedSeconds > 0)
    ? Math.round((monthWorkedSeconds / monthExpectedSeconds) * 100)
    : null

  // ── 11-bis) Fenêtres de 7 jours ───────────────────────────────
  //  ⚠️ Ce n'est PAS un cumul annuel : c'est `somme_fenetre(employé, 7 j)`.
  //  Les semaines sont calculées sur des fenêtres complètes (lundi → dimanche),
  //  y compris celles à cheval sur deux mois : sinon 50 h pourraient se cacher
  //  dans deux « semaines » de 25 h au 1ᵉʳ du mois.
  //  Les seuils de l'alerte : jamais conditionnés au module de paie (G6).
  const seuilsAlerteRegles = seuilsAlerteHebdo(reglageHebdo, reglesAlerte)
  const secondesParJour = {}
  for (const d of listDaysInclusive(debutSemaines, finSemaines)) {
    secondesParJour[d] = (daySummaries[d] || {}).totalSeconds || 0
  }
  const semainesAgregees = agregerParSemaine({
      secondesParJour,
      debut: debutSemaines,
      fin: finSemaines,
      //  La date de référence, seule à savoir ce qui a pu être vécu. Sans elle,
      //  une semaine entièrement future passait pour « 7 jours couverts » et
      //  rendait « 0 h — rien à signaler » sur des jours pas encore arrivés.
      aujourdHui: todayKey,
      //  Et la journée en cours n'est pas révolue tant qu'elle n'est pas finie
      //  (bascule + fuseau de l'entreprise). Le dimanche à 10 h, la semaine
      //  n'est PAS terminée.
      //  ⚠️ `plan.bascule` est déjà en MINUTES. Le repasser dans
      //  `minutesDeBascule` (qui attend « 04:00 ») donnait 0 : la bascule de
      //  l'entreprise était silencieusement ignorée.
      jourEnCours: jourDeTravailEnCours(
        ref,
        plan ? Number(plan.bascule) || 0 : 0,
        enterprise.timezone || null,
      ),
  })

  //  Les lundis à résoudre : un par semaine évaluée, plus le lundi de la
  //  semaine de référence (qui peut précéder la fenêtre).
  //  ⚠️ UN SEUL CHEMIN (faille n°3) — PAS DE RATTRAPAGE ICI.
  //  Les règles ont été chargées, datées, en amont (`lundisAResoudre`).
  //  J'ai d'abord ajouté ici un « rechargement des lundis manquants » : il
  //  semblait prudent. Il était nocif. Mesuré : avec la lecture sans date
  //  réintroduite, ce rattrapage rechargeait les 5 lundis AVEC date et
  //  réparait la faute en silence — la contre-épreuve restait verte.
  //  Un correctif qui se répare tout seul ne se prouve pas, et c'est
  //  exactement la « seconde vérité » que cette correction supprime.
  //  Si un lundi manque, ce doit être VISIBLE, pas comblé.
  const seuilsParLundi = reglesAlerte.parSemaine

  //  ⚠️ UNE SEMAINE, UN PALIER (décision option 3).
  //  On évalue les semaines PAR TRANCHES : toutes celles qui partagent le même
  //  lundi-applicable sont jugées ensemble, avec leur propre seuil. Une règle
  //  prenant effet un mercredi s'applique donc au lundi SUIVANT — on ne coupe
  //  jamais une semaine entre deux règles.
  const plafondHebdo = evaluerSemainesParPalier(semainesAgregees, seuilsParLundi, {
    enterpriseTimezone: enterprise.timezone || null,
    seuilsFixes: seuilsAlerteRegles,
  })

  // ── 11-ter) Repos entre deux journées ────────────────────────
  //  On inclut le premier jour du mois suivant : sans lui, le repos entre le
  //  31 et le 1ᵉʳ ne serait jamais mesuré.
  const joursRepos = [...monthDays, lendemainFinMois]
  const reposQuotidien = evaluerReposQuotidien({
    journees: joursRepos.map((d) => {
      const jour = daySummaries[d] || null
      return {
        date: d,
        debut: jour?.firstInISO || null,
        fin: jour?.lastOutISO || null,
      }
    }),
    //  Seuil d'ENTREPRISE. Aucun minimum légal n'est codé ici.
    minimumHeures: enterpriseCfg.seuils?.reposQuotidienHeures ?? null,
  })

  // ✅ NOUVEAU : Structure avec taux dynamiques
  const monthData = {
    period: formatMonthYearFR(monthPeriod.startDate),

    normal: formatDurationSeconds(monthNormalSeconds),
    //  Secondes brutes : la valorisation ne doit pas repasser par « 39h59 ».
    normal_seconds: monthNormalSeconds,

    // ✅ Heures sup avec taux réels
    overtime_normal: {
      hours: formatDurationSeconds(otNormalSeconds),
      rate: appliedRateNormal !== null ? appliedRateNormal : (overtimeSettings?.rate_normal || 25),
      par_taux: detailParTaux(otNormalParTaux),
    },

    overtime_major: {
      hours: formatDurationSeconds(otMajorSeconds),
      rate: appliedRateMajor !== null ? appliedRateMajor : (overtimeSettings?.rate_major || 50),
      par_taux: detailParTaux(otMajorParTaux),
    },

    //  🎌 Fériés travaillés : catégorie à part entière. Avant, ces heures
    //  étaient soit noyées dans « normal », soit comptées à +50 %.
    overtime_ferie: {
      hours: formatDurationSeconds(otFerieSeconds),
      rate: otFerieParTaux.size ? tauxDominant(otFerieParTaux, 0) : null,
      par_taux: detailParTaux(otFerieParTaux),
    },

    // ✅ Ancien format (rétrocompatibilité)
    overtime_25: formatDurationSeconds(otNormalSeconds),
    overtime_50: formatDurationSeconds(otMajor50Seconds),
    overtime_100: formatDurationSeconds(otMajor100Seconds),

    //  Secondes brutes : la valorisation les utilise pour ne rien perdre
    //  à l'arrondi d'affichage (« 8h30 » → 8,5 h ne perd rien, mais
    //  « 8h29 » → 8,48 h rondi à 8,5 h, sans relecture possible).
    overtime_seconds: {
      normal: otNormalSeconds,
      major: otMajorSeconds,
      ferie: otFerieSeconds,
      normal_par_taux: Object.fromEntries(otNormalParTaux),
      major_par_taux: Object.fromEntries(otMajorParTaux),
      ferie_par_taux: Object.fromEntries(otFerieParTaux),
    },

    absences: plan ? formatDurationSeconds(monthAbsenceSeconds) : '0h00',
    total_worked: formatDurationSeconds(monthWorkedSeconds),

    total_expected: (monthExpectedSeconds && monthExpectedSeconds > 0)
      ? formatDurationSeconds(monthExpectedSeconds)
      : null,

    rate: monthRate,

    openSessionsCount: monthOpenSessionsCount,
    virtualAutoCloseDays: monthVirtualAutoCloseDays,
    //  Ce que les heures affichées doivent à une ESTIMATION, et non à un
    //  badgeage. `normal_seconds` les comprend encore : ce champ permet de le
    //  dire à l'écran au lieu de laisser croire à un fait établi.
    presumed_seconds: monthPresumedSeconds,

    //  ⚠️ B — ce que le moteur a réparé tout seul ce mois-ci.
    anomalies: monthAnomalies,

    //  🌙 Repos entre deux journées : mesuré seulement si un minimum est réglé.
    repos_quotidien: {
      ...reposQuotidien,
      note: reposQuotidien.disponible
        ? 'Seuil d’entreprise (repos quotidien), pas une norme légale invoquée ici.'
        : 'Aucun minimum de repos configuré : la période n’est pas évaluée.',
    },

    //  📅 Fenêtres de 7 jours (semaine complète, même à cheval sur deux mois).
    //  `source: 'entreprise'` : ce sont les seuils d'heures sup paramétrés,
    //  pas un plafond légal — le mot importe.
    plafond_hebdo: {
      ...plafondHebdo,
      //  La date de référence, exposée pour que l'écran puisse distinguer une
      //  semaine EN COURS d'une semaine PASSÉE mais mal couverte. Sans elle,
      //  les deux se ressemblent et le message se trompe.
      aujourd_hui: todayKey,
      periode: { debut: debutSemaines, fin: finSemaines },
      //  Une valeur non choisie reste VISIBLE ici (pour pré-remplir un écran ou
      //  expliquer le silence), mais n'est jamais brandie comme un seuil.
      seuil_propose: seuilsAlerteRegles.seuilPropose,
      motif_silence: seuilsAlerteRegles.motif,
      note: plafondHebdo.disponible
        ? 'Seuil d’entreprise (heures supplémentaires hebdomadaires), pas un plafond légal.'
        : 'Aucun seuil d’entreprise confirmé : la semaine n’est pas évaluée.',
    },
  }

  // 🎌 Trace des fériés : combien de temps, à quel taux, sur quelle base.
  const feries = {
    jours: feriesTraces,
    secondes_majorees: otFerieSeconds,
    heures_majorees: formatDurationSeconds(otFerieSeconds),
    plancher_source: resoudreMajorationFerie({
      pays: enterpriseCfg.pays,
      zone: enterpriseCfg.zone,
    }).source,
    pays: enterpriseCfg.pays,
    pays_brut: enterpriseCfg.paysBrut,
    zone_requise: enterpriseCfg.pays ? PAYS_EXIGEANT_ZONE.includes(enterpriseCfg.pays) && !enterpriseCfg.zone : false,
    avertissements: [...avertissementsFeries],
  }

  // ── 12) Année ─────────────────────────────────────────────────
  const yearDays = listDaysInclusive(yearPeriod.startDate, yearPeriod.endDate)

  let yearWorkedSeconds = 0
  let yearOtSeconds = 0
  let yearPresenceDays = 0

  for (const d of yearDays) {
    const s = daySummaries[d] || makeEmptyDaySummary(d)
    yearWorkedSeconds += s.totalSeconds
    if (s.firstInISO) yearPresenceDays += 1

    //  Même résolution que dans le mois : le cumul annuel doit être la somme
    //  des mêmes journées, sinon le bulletin annuel contredit le mensuel.
    const ferieAnnee = resoudreFerieDuJour({
      date: d,
      holiday: holidayMap.get(d) || null,
      enterpriseCfg,
      overtimeSettings,
    })

    if (
      ((hasOvertimeFeature && overtimeSettings) || ferieAnnee.aMajorer) &&
      s.totalSeconds > 0 &&
      !s.hasAutoCloseVirtual &&
      !s.hasAutoClosedOut
    ) {
      const overtimeData = FeatureService.calculateOvertimeForEmployeeDay({
        totalWorkedSeconds: s.totalSeconds,
        employeeSchedule: employeeScheduleRow,
        enterpriseId: employee.enterprise_id,
        dateStr: d,
        allSchedules,
        overtimeSettings,
        holiday: ferieAnnee.aMajorer ? { is_worked: false, overtime_rate: ferieAnnee.tauxPercent } : null,
      })
      yearOtSeconds += overtimeData?.totalOvertimeSeconds || 0
    }
  }

  const avgPerDaySeconds = yearPresenceDays > 0 ? Math.round(yearWorkedSeconds / yearPresenceDays) : 0

  let yearExpectedSeconds = null
  let yearExpectedDaysCount = null

  if (plan) {
    const exp = computeExpectedForRange({
      startDate: yearPeriod.startDate,
      endDate: yearPeriod.endDate,
      plan,
      plansParJour,
      holidaysSet,
      absences,
    })
    yearExpectedSeconds = exp.expectedSeconds
    yearExpectedDaysCount = exp.expectedDaysCount
  }

  const attendanceRate = (yearExpectedDaysCount && yearExpectedDaysCount > 0)
    ? Math.round((yearPresenceDays / yearExpectedDaysCount) * 100)
    : null

  const delays = computeRetardsAlignedRetardsJSX({
    attendances,
    scheduleResolved,
    holidaysSet,
    startDate: yearPeriod.startDate,
    endDate: yearPeriod.endDate,
    timezone: enterpriseCfg.timezone,
  })

  const yearData = {
    period: new Date(`${yearPeriod.startDate}T00:00:00`).getFullYear().toString(),
    total: formatDurationSeconds(yearWorkedSeconds),
    overtime: formatDurationSeconds(yearOtSeconds),
    avg_per_day: formatDurationSeconds(avgPerDaySeconds),
    attendance_rate: attendanceRate,
    delays,
  }

  // ── 13) Valorisation (avec taux dynamiques) ───────────────────
  const valorization = await calculateValorization(employeeId, employee.enterprise_id, monthData, enterpriseCfg.currency)


  // ── 14) Alertes ───────────────────────────────────────────────
  const alerts = generateAlerts({
    today: todayData,
    month: monthData,
    year: yearData,
    hasPlan: !!plan,
    seuils: enterpriseCfg.seuils,
    feries,
  })

  return {
    employee: {
      id: employee.id,
      name: `${employee.first_name} ${employee.last_name}`,
      matricule: employee.matricule,
      photo_url: employee.photo_url,
    },
    today: todayData,
    thisWeek: weekData,
    thisMonth: monthData,
    thisYear: yearData,
    valorization,
    alerts,
    //  🎌 Ce que le moteur a réellement majoré au titre des fériés, et sur
    //  quelle base. Une paie doit pouvoir se défendre ligne par ligne.
    feries,
  }
}

// ═══════════════════════════════════════════════════════════
// ✅ CALCUL STRICT JOUR PAR JOUR
// ═══════════════════════════════════════════════════════════

function buildDaySummariesStrict({
  attendances,
  enterpriseCfg,
  plan = null,
  plansParJour = null,
  //  La fenêtre de calcul est DÉRIVÉE des périodes, jamais passée par
  //  l'appelant : c'est ce qui rend impossible de réintroduire des bornes trop
  //  étroites (le défaut d'origine). Voir `fenetreDeLecture`.
  debutAnnee,
  finAnnee,
  debutMois,
  finMois,
  basculeMinutes = 0,
  seuils = null,
  planPerso = null,
  planDefaut = null,
}) {
  //  ⚙️ Une seule source de seuils pour la journée : `encheck_reglages_pointage`.
  //  Avant, ce fichier écrivait un 16 (appariement), un 60 (anti-rebond) et un 14
  //  (plafond d'invention) en dur à quatre endroits — et le plafond de 14 h
  //  n'était même pas le même que celui du SQL.
  const { debut: borneStartDate, fin: borneEndDate } = fenetreDeLecture({
    debutAnnee,
    finAnnee,
    debutMois,
    finMois,
  })
  const s = seuils || enterpriseCfg?.seuils || SEUILS_PAR_DEFAUT
  const APPARIEMENT_H = H(s, 'appariementHeures')
  const REBOND_S = H(s, 'seuilRebondSecondes')
  const summaries = {}
  const atts = [...(attendances || [])].sort((a, b) => new Date(a.check_time) - new Date(b.check_time))

  const ensure = (dateKey) => {
    if (!summaries[dateKey]) summaries[dateKey] = makeEmptyDaySummary(dateKey)
    return summaries[dateKey]
  }

  /**
   * Note une réparation sur la journée concernée.
   *
   * Principe : le moteur peut toujours décider de ne pas payer 20 h pour une
   * session de 20 h… mais il ne peut plus le faire en silence. La ligne dit
   * ce qui a été écarté, et combien.
   */
  const noterAnomalie = (dateKey, type, detail = {}) => {
    if (!dateKey || dateKey < borneStartDate || dateKey > borneEndDate) return
    ensure(dateKey).anomalies.push({ type, ...detail })
  }

  const pushPairToDay = (inAtt, outAtt) => {
    const inDate = new Date(inAtt.check_time)
    //  Journée de travail : la bascule de la grille décide où commence la
    //  journée, donc à quelle journée appartient un pointage d'après minuit.
    const dayKey = cleJourDeTravail(inDate, basculeMinutes, enterpriseCfg?.timezone || null)

    if (dayKey < borneStartDate || dayKey > borneEndDate) return

    const s = ensure(dayKey)

    const duration = calculerDureeSecondes(inAtt.check_time, outAtt.check_time)
    const plafondSecondes = APPARIEMENT_H * 3600
    const cappedDuration = Math.min(duration, plafondSecondes)
    s.totalSeconds += cappedDuration

    //  Garde-fou : le chemin nominal rejette déjà une sortie au-delà de
    //  `appariementHeures`, donc ce plafond ne devrait jamais mordre. S'il
    //  mord un jour (seuils reconfigurés), la perte sera au moins chiffrée.
    if (duration > plafondSecondes) {
      s.anomalies.push({
        type: 'session_plafonnee',
        secondes_reelles: Math.round(duration),
        secondes_retenues: Math.round(cappedDuration),
        message: `Session de ${(duration / 3600).toFixed(1)} h ramenée à ${APPARIEMENT_H} h`,
      })
    }

    s.validPairsCount += 1
    if (!s.firstInISO) s.firstInISO = inAtt.check_time
    s.lastOutISO = outAtt.check_time

    if (outAtt?.__virtual) {
      s.openSessionsCount += 1
      s.hasAutoCloseVirtual = true
    }
    //  ⚠️ La durée d'une clôture ESTIMÉE est une estimation. Elle reste dans
    //  `totalSeconds` (comportement historique, non modifié ici : la changer
    //  modifierait des montants), mais elle est comptée à part pour que
    //  l'écran puisse la NOMMER. Sans ce chiffre, 8 h inventées et 8 h
    //  badgées s'affichaient de la même façon.
    //
    //  DEUX FORMES, UNE SEULE MESURE. Une estimation arrive soit
    //  `__virtual` (sortie fabriquée en mémoire, jamais écrite), soit
    //  persistée avec `is_auto_closed`. La seconde échappait à la mesure :
    //  une ligne auto-clôturée non validée était valorisée sans que rien ne
    //  le dise. La doctrine « on invente, on marque, on n'encaisse pas » et la
    //  borne de non-rétroactivité vivent dans `estEstimationNonValidee` : on
    //  la réutilise au lieu d'en écrire une seconde, qui divergerait.
    if (outAtt?.__virtual || estEstimationNonValidee(outAtt)) {
      s.totalSecondesPresumes = (Number(s.totalSecondesPresumes) || 0) + cappedDuration
    }
    if (outAtt?.is_auto_closed) {
      s.hasAutoClosedOut = true
    }

    // entries (limitées)
    if (s.entries.length < 4) {
      s.entries.push({
        in: formaterHeureLocale(inAtt.check_time),
        out: outAtt ? formaterHeureLocale(outAtt.check_time) : null,
        is_auto_closed: !!outAtt?.is_auto_closed,
        is_virtual: !!outAtt?.__virtual,
      })
    }
  }

  const closeOpenSessionVirtually = (openInAtt) => {
    if (!openInAtt) return
    const inDate = new Date(openInAtt.check_time)
    const dayKey = cleJourDeTravail(inDate, basculeMinutes, enterpriseCfg?.timezone || null)
    //  Cascade §5 : la grille EN VIGUEUR CE JOUR-LÀ (dates d'effet) vaut Niveau 1
    //  si elle est personnelle/liée, sinon on redescend au Niveau 3 (grille par
    //  défaut). Le JS reste un moteur D'AFFICHAGE : c'est `encheck_cloturer_pivotable`
    //  qui décide de ce qui est consigné et de ce qui est payable.
    const grilleDuJour = (plansParJour && plansParJour[dayKey]) || null
    // Avec une série datée, une journée absente ou de repos ne doit jamais
    // récupérer l'horaire courant. Les autres niveaux d'estimation restent
    // ceux de la cascade existante, explicitement marqués comme estimés.
    const grilleTravail = grilleDuJour && (!Array.isArray(grilleDuJour.work_days) || grilleDuJour.work_days.includes(getPlanDayIndex(dayKey)))
      ? grilleDuJour : null
    const finalOut = calculerSortieAutoClose(openInAtt, {
      plan: plansParJour ? grilleTravail : (planPerso || plan),
      planDefaut: plansParJour ? null : planDefaut,
      estimation: openInAtt.estimation_ombre || null,
      enterpriseCfg,
      seuils: s,
    })

    pushPairToDay(openInAtt, {
      id: `virtual-out-${openInAtt.id}`,
      check_time: finalOut.toISOString(),
      check_type: 'out',
      //  Marque de la sortie estimée : payée seulement après validation humaine.
      is_auto_closed: true,
      //  La méthode reste 'auto_close' en DUR, jamais celle du badge d'entrée :
      //  recopier `method` ferait passer une invention pour un QR (trou n°2).
      method: 'auto_close',
      estimation_niveau: finalOut.autoCloseNiveau ?? null,
      __virtual: true,
    })
  }

  let currentIn = null

  for (const att of atts) {
    //  Estimations écartées/remplacées : audit seulement, jamais appariées.
    if (estLigneHorsCalcul(att)) continue
    // ✅ on ne filtre pas sur la "date du OUT", on paire globalement
    if (att.check_type === 'in') {
      if (!currentIn) {
        currentIn = att
      } else {
        const diffHours = (new Date(att.check_time) - new Date(currentIn.check_time)) / (1000 * 60 * 60)
        const inDay = cleJourDeTravail(new Date(currentIn.check_time), basculeMinutes, enterpriseCfg?.timezone || null)
        const attDay = cleJourDeTravail(new Date(att.check_time), basculeMinutes, enterpriseCfg?.timezone || null)
        const isConsecutiveInSameShift =
          diffHours >= 0 &&
          diffHours <= APPARIEMENT_H &&
          (attDay === inDay || minutesDepuisMinuit(att.check_time, enterpriseCfg?.timezone || null) < 360)

        // Si ce n'est pas un double IN dans la même garde (ex: session oubliée la veille),
        // on clôture virtuellement la session oubliée de la veille avant d'ouvrir la nouvelle !
        if (!isConsecutiveInSameShift) {
          closeOpenSessionVirtually(currentIn)
          currentIn = att
        } else {
          //  Deux entrées dans la même garde : la seconde est ignorée pour le
          //  calcul. On le dit (elle peut être un vrai retour de pause).
          //
          //  ⚠️ La trace est rattachée à la journée de l'ENTRÉE de la garde,
          //  pas à celle du badge ignoré : une garde de nuit 22:30 → 02:55
          //  reste UNE journée. Créer une journée à 0 h le lendemain ferait
          //  apparaître un dédoublement que le calcul n'a jamais fait.
          noterAnomalie(inDay, 'entree_ignoree', {
            heure: att.check_time,
            message: 'Deuxième entrée sans sortie : ignorée dans le calcul',
          })
        }
      }
      continue
    }

    //  Sortie sans entrée en cours : rien à apparier. Aujourd'hui elle
    //  disparaît purement et simplement du total.
    if (att.check_type === 'out' && !currentIn) {
      noterAnomalie(cleJourDeTravail(new Date(att.check_time), basculeMinutes, enterpriseCfg?.timezone || null), 'sortie_orpheline', {
        heure: att.check_time,
        message: 'Sortie sans entrée correspondante : non comptée',
      })
      continue
    }

    if (att.check_type === 'out' && currentIn) {
      const diffSeconds = (new Date(att.check_time) - new Date(currentIn.check_time)) / 1000
      const diffHours = diffSeconds / 3600

      // Anti-rebond QR Code : un OUT à moins de `seuilRebondSecondes` de l'IN est un
      // double scan accidentel. ⚠️ On l'IGNORE ici, on ne le SUPPRIME nulle part :
      // `encheck_nettoyer_rebonds_qr` effaçait aussi les vraies paires courtes, la
      // fonction est donc neutralisée côté base (elle marque, elle ne détruit plus).
      if (diffSeconds >= 0 && diffSeconds < REBOND_S) {
        noterAnomalie(cleJourDeTravail(new Date(currentIn.check_time), basculeMinutes, enterpriseCfg?.timezone || null), 'rebond_ignore', {
          secondes: Math.round(diffSeconds),
          message: 'Double scan rapproché : ignoré',
        })
        continue
      }

      if (diffHours > 0 && diffHours <= APPARIEMENT_H) {
        pushPairToDay(currentIn, att)
        currentIn = null
      } else {
        // OUT trop loin (> appariement_heures) => l'ancien IN était un oubli de
        // dépointage : on le clôture virtuellement (on marque, on n'efface pas).
        noterAnomalie(cleJourDeTravail(new Date(currentIn.check_time), basculeMinutes, enterpriseCfg?.timezone || null), 'sortie_trop_lointaine', {
          heures_ecart: Math.round(diffHours * 10) / 10,
          message: diffSeconds < 0
            ? 'Sortie antérieure à l’entrée : non comptée'
            : `Sortie à ${Math.round(diffHours)} h de l’entrée : session clôturée virtuellement`,
        })
        closeOpenSessionVirtually(currentIn)
        currentIn = null
      }
    }
  }

  // ✅ Session ouverte restante en fin de période (IN sans OUT)
  if (currentIn) {
    closeOpenSessionVirtually(currentIn)
  }

  return summaries
}

function computeDayStrict(selectedDate, empAttendances, enterpriseCfg, plan = null, seuils = null) {
  const s = seuils || enterpriseCfg?.seuils || SEUILS_PAR_DEFAUT
  const APPARIEMENT_H = H(s, 'appariementHeures')
  const REBOND_S = H(s, 'seuilRebondSecondes')
  let totalSeconds = 0
  let validPairs = []
  let openSessionsCount = 0
  let hasAutoCloseVirtual = false

  const atts = [...empAttendances].sort((a, b) => new Date(a.check_time) - new Date(b.check_time))

  let currentIn = null

  for (const att of atts) {
    //  Estimations écartées/remplacées : audit seulement, jamais appariées.
    if (estLigneHorsCalcul(att)) continue
    if (att.check_type === 'in') {
      if (!currentIn) {
        currentIn = att
      } else {
        const diffHours = (new Date(att.check_time) - new Date(currentIn.check_time)) / (1000 * 60 * 60)
        if (diffHours > APPARIEMENT_H) {
          currentIn = att
        }
      }
    } else if (att.check_type === 'out' && currentIn) {
      const diffSeconds = (new Date(att.check_time) - new Date(currentIn.check_time)) / 1000
      if (diffSeconds >= 0 && diffSeconds < REBOND_S) {
        continue
      }
      const duration = calculerDureeSecondes(currentIn.check_time, att.check_time)
      const cappedDuration = Math.min(duration, APPARIEMENT_H * 3600)
      
      totalSeconds += cappedDuration
      validPairs.push({ in: currentIn, out: att })
      currentIn = null
    }
  }

  // ✅ Session ouverte (IN sans OUT)
  if (currentIn) {
    openSessionsCount = 1
    hasAutoCloseVirtual = true

    const finalOut = calculerSortieAutoClose(currentIn, {
      plan,
      enterpriseCfg,
      seuils: s,
    })

    const duration = calculerDureeSecondes(currentIn.check_time, finalOut.toISOString())
    totalSeconds += duration

    validPairs.push({
      in: currentIn,
      out: {
        id: `virtual-out-${currentIn.id}`,
        check_time: finalOut.toISOString(),
        check_type: 'out',
        is_auto_closed: true,
        __virtual: true,
      },
    })
  }

  const firstIn = validPairs.length > 0 ? validPairs[0].in : null
  const lastOut = validPairs.length > 0 ? validPairs[validPairs.length - 1].out : null

  const entries = validPairs.slice(0, 4).map(pair => ({
    in: formaterHeureLocale(pair.in.check_time),
    out: pair.out ? formaterHeureLocale(pair.out.check_time) : null,
    is_auto_closed: !!pair.out?.is_auto_closed,
    is_virtual: !!pair.out?.__virtual,
  }))

  return {
    date: selectedDate,
    totalSeconds,
    firstInISO: firstIn?.check_time || null,
    lastOutISO: lastOut?.check_time || null,
    validPairsCount: validPairs.length,
    openSessionsCount,
    hasAutoCloseVirtual,
    entries,
  }
}

/**
 * Cascade à 5 niveaux pour clôturer une entrée sans sortie — alignée sur
 * l'arbitrage n°1 (§5) et sur le moteur SQL `encheck_cloturer_pivotable`, pour
 * que l'écran admin et la base rendent EXACTEMENT la même heure.
 *
 *   Niveau 1  Horaire PERSONNEL explicite (custom_*) ou grille explicitement
 *             LIÉE à l'employé : c'est une décision écrite pour CET employé.
 *   Niveau 2  Apprentissage comportemental, via `estimation` consignés par le
 *             moteur SQL ({ heure_sortie, estimation_niveau, ... }). Le JS ne
 *             recalcule PAS le cluster : une seule source de vérité.
 *   Niveau 3  Grille PAR DÉFAUT de l'entreprise — et jamais une grille devinée
 *             « fantôme » : sans grille résolue, on descend d'un étage.
 *   Niveau 4  `auto_close_time` + `auto_close_grace_minutes` de l'entreprise.
 *   Niveau 5  Entrée + 8h00 (secours universel ; traverse minuit sans couper à
 *             23:59, donc valable aussi pour les travailleurs de nuit).
 *
 * Garde-fous, dans cet ordre, identiques côté SQL :
 *   · jamais moins de `dureeMinimaleSessionMinutes` après l'entrée (un pointage
 *     à une minute est un doublon, pas une journée de travail) ;
 *   · jamais plus de `plafondInventionHeures` (12 h — c'était 14 h avant
 *     l'arbitrage, et le dépôt pointage, lui, disait 12 h : ils sont enfin
 *     d'accord) ;
 *   · jamais dans le futur par rapport à `referenceNow` : on ne facture pas une
 *     heure qui n'a pas encore sonné.
 *
 * ⚠️ Ce que rend cette fonction sert à AFFICHER une journée en cours ou
 *    oubliée. Ce qui est PAYÉ se décide ailleurs : une sortie estimée reste
 *    `is_auto_closed = true` et ne rentre dans la paie que validée par un
 *    humain (`estimation_validee_le`) — doctrine « on invente, on marque, on
 *    n'encaisse pas » (§4.1).
 *
 * @param {Date|string|{check_time:string}} inDateOrAtt entrée à clôturer
 * @param {object} options
 * @param {object|null} options.plan          grille liée/personnelle (Niveau 1)
 * @param {object|null} options.planDefaut    grille par défaut (Niveau 3)
 * @param {object|null} options.estimation    estimation SQL (Niveau 2)
 * @param {object|null} options.enterpriseCfg cfg entreprise (+ `seuils`, `timezone`)
 * @param {object|null} options.seuils        seuils explicites (sinon ceux de la cfg)
 * @param {Date|string} options.referenceNow  « maintenant » (testable)
 * @param {string} options.fuseau             fuseau IANA (sinon celui de l'entreprise)
 * @returns {Date} instant de sortie retenu (jamais inventé au-delà des garde-fous)
 */
export function calculerSortieAutoClose(inDateOrAtt, options = {}) {
  const {
    plan = null,
    planDefaut = null,
    estimation = null,
    enterpriseCfg = null,
    seuils = null,
    referenceNow = null,
    fuseau = null,
  } = options

  const inDate = inDateOrAtt instanceof Date
    ? inDateOrAtt
    : new Date(inDateOrAtt?.check_time || inDateOrAtt)
  const now = referenceNow ? new Date(referenceNow) : new Date()
  const s = seuils || enterpriseCfg?.seuils || SEUILS_PAR_DEFAUT
  const tz = fuseau || enterpriseCfg?.timezone || null

  if (!Number.isFinite(inDate.getTime())) return new Date(now.getTime())

  const inDayStr = jourLocal(inDate, tz) || toDateKeyLocal(inDate)
  const nextDateObj = new Date(`${inDayStr}T00:00:00Z`)
  nextDateObj.setUTCDate(nextDateObj.getUTCDate() + 1)
  const nextDayStr = nextDateObj.toISOString().split('T')[0]

  // Heure de fin d'une grille, en gérant la nuit (end < start ⇒ fin à J+1) et
  // les gardes du soir (entrée APRÈS l'heure de fin d'une grille de jour ⇒ la
  // grille ne parle pas de cette journée : on descend d'un étage au lieu de
  // clôturer à une heure déjà passée).
  const finDePlanning = (pln) => {
    if (!pln || !pln.start_time || !pln.end_time) return null
    const [sH, sM] = String(pln.start_time).split(':').map(Number)
    const [eH, eM] = String(pln.end_time).split(':').map(Number)
    const startMin = (sH || 0) * 60 + (sM || 0)
    const endMin = (eH || 0) * 60 + (eM || 0)
    if (endMin === startMin) return null

    const estNuit = endMin < startMin
    const jourCible = estNuit ? nextDayStr : inDayStr
    const iso = heureLocaleVersUTC(jourCible, eH || 0, eM || 0, 0, tz)
    if (!iso) return null
    const d = new Date(iso)
    if (estNuit) return d > inDate ? d : null
    // Grille de jour : si l'entrée est déjà après la fin prévue, cette grille
    // ne décrit pas cette journée (astreinte, garde de nuit non planifiée).
    return d > inDate ? d : null
  }

  let candidateOut = null
  let niveauUtilise = null

  // ── Niveau 1 : horaire personnel / grille liée ─────────────────────────
  candidateOut = finDePlanning(plan)
  if (candidateOut) niveauUtilise = 1

  // ── Niveau 2 : apprentissage comportemental (consigné par le SQL) ──────
  if (!candidateOut && estimation?.heure_sortie) {
    const [eH, eM] = String(estimation.heure_sortie).split(':').map(Number)
    for (const jour of [inDayStr, nextDayStr]) {
      const iso = heureLocaleVersUTC(jour, eH || 0, eM || 0, 0, tz)
      const d = iso ? new Date(iso) : null
      if (d && d > inDate) {
        candidateOut = d
        niveauUtilise = 2
        break
      }
    }
  }

  // ── Niveau 3 : grille par défaut de l'entreprise ────────────────────────
  if (!candidateOut) {
    candidateOut = finDePlanning(planDefaut)
    if (candidateOut) niveauUtilise = 3
  }

  // ── Niveau 4 : auto_close de l'entreprise ───────────────────────────────
  if (!candidateOut && enterpriseCfg?.autoCloseEnabled && enterpriseCfg?.autoCloseTime) {
    const [acH, acM] = String(enterpriseCfg.autoCloseTime).split(':').map(Number)
    const graceMs = (Number(enterpriseCfg.autoCloseGraceMinutes) || 0) * 60000
    for (const jour of [inDayStr, nextDayStr]) {
      const iso = heureLocaleVersUTC(jour, acH || 0, acM || 0, 0, tz)
      const d = iso ? new Date(new Date(iso).getTime() + graceMs) : null
      if (d && d > inDate) {
        candidateOut = d
        niveauUtilise = 4
        break
      }
    }
  }

  // ── Niveau 5 : secours universel, entrée + 8h00 ────────────────────────
  if (!candidateOut) {
    candidateOut = new Date(inDate.getTime() + 8 * 3600 * 1000)
    niveauUtilise = 5
  }

  // ── Garde-fous ──────────────────────────────────────────────────────────
  const plancher = new Date(inDate.getTime() + Math.max(0, H(s, 'dureeMinimaleSessionMinutes')) * 60000)
  const plafond = new Date(inDate.getTime() + H(s, 'plafondInventionHeures') * 3600000)

  let finalOut = candidateOut
  if (finalOut > plafond) finalOut = plafond
  if (finalOut < plancher) finalOut = plancher
  // Jamais dans le futur : tant que la journée est en cours, on s'arrête à
  // « maintenant » (avant, une entrée récente pouvait déjà afficher 8 h de
  // travail fictif sur le dashboard du jour).
  if (finalOut > now && now > inDate) finalOut = now
  if (finalOut <= inDate) finalOut = inDate

  const sortie = new Date(finalOut.getTime())
  // Trace de l'étage utilisé : affichée dans les badges, et surtout dans le
  // journal SQL. Une estimation sans provenance est invérifiable.
  sortie.autoCloseNiveau = niveauUtilise
  return sortie
}

function computeVirtualAutoCloseOut(inDate, enterpriseCfg, plan = null) {
  return calculerSortieAutoClose(inDate, { plan, enterpriseCfg })
}

// ═══════════════════════════════════════════════════════════
// EXPECTED (planning)
// ═══════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════
// DATES D'EFFET DES GRILLES HORAIRES
// ═══════════════════════════════════════════════════════════
//  Une grille sans date de début vaut depuis toujours ; sans date de fin, elle
//  vaut sans fin ; et lorsque plusieurs versions couvrent une même journée,
//  c'est la plus récemment déclarée qui l'emporte.

const DATE_SANS_DEBUT = '1900-01-01'

// ═══════════════════════════════════════════════════════════
// LA JOURNÉE DE TRAVAIL ET L'HEURE DE BASCULE
// ═══════════════════════════════════════════════════════════
//  Un service qui commence à 22:00 et finit à 06:00 appartient à la journée où
//  il a COMMENCÉ : la partie qui se déroule après minuit doit donc être comptée
//  la veille. Chaque grille peut déclarer une heure de bascule — avant cette
//  heure-là, on est encore la journée précédente. Sans déclaration, la bascule
//  est à minuit et rien ne change.

function minutesDeBascule(valeur) {
  if (valeur === null || valeur === undefined || valeur === '') return 0
  if (typeof valeur === 'number') {
    return Number.isFinite(valeur) ? Math.max(0, Math.min(1439, Math.round(valeur))) : 0
  }
  const m = String(valeur).match(/^(\d{1,2}):(\d{2})/)
  if (!m) return 0
  const minutes = Number(m[1]) * 60 + Number(m[2])
  return Number.isFinite(minutes) ? Math.max(0, Math.min(1439, minutes)) : 0
}

//  Le nom de la journée de travail d'un instant, dans le fuseau de
//  l'entreprise.
//
//  ⚠️ DÉCISION B — LA BASCULE EST UNE HEURE D'HORLOGE, PAS UNE DURÉE.
//  Un pointage appartient à la journée J si son heure LOCALE a atteint la
//  bascule ; sinon, il appartient à J−1.
//
//  ⚠️ Ce que faisait le code avant (convention A, abandonnée) : reculer de
//  `bascule` minutes de TEMPS RÉEL. Aux changements d'heure, ce recul ne
//  correspond plus à un recul d'horloge. Écarts mesurés (Europe/Paris,
//  bascule 04:00) : printemps 04:00 → 04:59, automne 03:00 → 03:59.
//
//  ⚠️ `jourDeTravail` (timezoneUtils) applique la même convention : les deux
//  chemins doivent rester d'accord, sinon un même pointage change de journée
//  selon l'écran qui l'affiche.
function cleJourDeTravail(date, basculeMinutes = 0, fuseau = null) {
  const bascule = minutesDeBascule(basculeMinutes)
  const d = date instanceof Date ? date : new Date(date)
  //  ⚠️ Le fuseau de l'ENTREPRISE, jamais un réglage global d'application.
  //  Sans lui, `jourLocal` retombait sur `getActiveTimezone()` (réglage
  //  d'écran, ou UTC). Le même instant — 23:30 UTC — donnait le 25 à UTC et
  //  le 26 à Porto-Novo : la journée de travail changeait de date selon
  //  l'appareil qui regardait. Un employé du Bénin à 00:30 voyait la veille.
  if (!bascule) return jourLocal(d, fuseau) || toDateKeyLocal(d)

  const jour = jourLocal(d, fuseau) || toDateKeyLocal(d)
  //  L'horloge locale a atteint la bascule : journée du jour même.
  const p = getPartsLocaux(d, fuseau)
  if (!p?.jourISO) return jour
  if (p.heures * 60 + p.minutes >= bascule) return jour

  //  Sinon : la veille.
  const veille = new Date(`${jour}T00:00:00Z`)
  veille.setUTCDate(veille.getUTCDate() - 1)
  return veille.toISOString().slice(0, 10)
}

//  La journée de travail est-elle FINIE ?
//  Une journée n'est pas close à minuit : elle l'est quand son début + une
//  durée pleine est dépassé, en tenant compte de la bascule (04:00 ⇒ la
//  journée du lundi court jusqu'à mardi 03:59) et du fuseau de l'entreprise.
//  Sans cela, un dimanche à 10 h du matin passait pour une semaine révolue.
function jourDeTravailEnCours(ref, basculeMinutes = 0, fuseau = null) {
  //  `basculeMinutes` arrive DÉJÀ en minutes (c'est ce que rend
  //  `resolvePlanForExpected`). On ne le repasse pas dans `minutesDeBascule`,
  //  qui attend « 04:00 » et rendrait 0 pour 240.
  const bascule = Math.max(0, Math.min(1439, Number(basculeMinutes) || 0))
  const d = ref instanceof Date ? ref : new Date(ref)
  if (Number.isNaN(d.getTime())) return null
  const cle = cleJourDeTravail(d, bascule, fuseau) || jourLocal(d, fuseau) || toDateKeyLocal(d)
  if (!cle) return null

  //  Début de cette journée de travail, exprimé en UTC. La bascule est
  //  l'heure locale à laquelle la journée commence (04:00 ⇒ 4 h, 0 par défaut).
  const debut = heureLocaleVersUTC(
    cle,
    Math.floor(bascule / 60),
    bascule % 60,
    0,
    fuseau,
  )
  //  ⚠️ `heureLocaleVersUTC` rend une CHAÎNE ISO, pas un `Date`. Appeler
  //  `.getTime()` dessus levait un TypeError et faisait tomber tout
  //  `calculateEmployeeHours` — le parcours complet, pas seulement le calcul.
  //  On normalise une fois, et on ne suppose plus le type.
  const debutMs = debut ? new Date(debut).getTime() : NaN
  if (!Number.isFinite(debutMs)) return null
  const finMs = debutMs + 24 * 3600 * 1000
  return d.getTime() < finMs ? cle : null
}

function grilleValableLe(grille, jour) {
  if (!grille || !jour) return true
  const debut = grille.valide_du ? String(grille.valide_du).slice(0, 10) : DATE_SANS_DEBUT
  const fin = grille.valide_au ? String(grille.valide_au).slice(0, 10) : null
  if (jour < debut) return false
  if (fin && jour > fin) return false
  return true
}

function grilleChevauchePeriode(grille, debutPeriode, finPeriode) {
  if (!grille) return false
  const debut = grille.valide_du ? String(grille.valide_du).slice(0, 10) : null
  const fin = grille.valide_au ? String(grille.valide_au).slice(0, 10) : null
  return !(debut && finPeriode && debut > finPeriode) && !(fin && debutPeriode && fin < debutPeriode)
}

function dateEffet(grille) {
  return grille && grille.valide_du ? String(grille.valide_du).slice(0, 10) : DATE_SANS_DEBUT
}

//  La plus récente d'abord ; à date d'effet égale, la dernière créée — c'est
//  celle que quelqu'un vient de déclarer, donc celle qu'il faut lire.
function parDateEffetDecroissante(a, b) {
  const da = dateEffet(a)
  const db = dateEffet(b)
  if (da !== db) return db.localeCompare(da)

  const ca = String(a?.created_at || '')
  const cb = String(b?.created_at || '')
  if (ca !== cb) return cb.localeCompare(ca)

  return String(b?.id || '').localeCompare(String(a?.id || ''))
}

function choisirGrilleParDefaut(grilles, jour) {
  const valables = (grilles || []).filter((g) => grilleValableLe(g, jour))
  if (valables.length === 0) return null
  const parDefaut = valables.filter((g) => g.is_default === true)
  return [...(parDefaut.length ? parDefaut : valables)].sort(parDateEffetDecroissante)[0] || null
}

/**
 * Charge les grilles applicables sur la période et construit, pour chaque
 * journée, l'horaire attendu de ce jour précis.
 *
 * Si une lecture échoue, le calcul est indisponible : remplacer la période
 * par les lignes actuelles pourrait attribuer au passé un horaire plus récent.
 */
async function loadPlanningsDeLaPeriode({ supabase, employeeId, enterpriseId, startDate, endDate }) {
  const [{ data: affectations, error: errAffectations }, { data: grilles, error: errGrilles }] =
    await Promise.all([
      supabase.from('employee_schedules').select('*, work_schedules(*)').eq('employee_id', employeeId),
      supabase
        .from('work_schedules')
        .select('*')
        .eq('enterprise_id', enterpriseId)
        .eq('is_active', true)
        .or(`valide_du.is.null,valide_du.lte.${endDate}`),
    ]).catch(() => { throw new Error('Planning indisponible pour le calcul') })

  if (errGrilles || errAffectations) {
    // Ne pas journaliser l'erreur fournisseur : elle peut contenir des données
    // sensibles. L'appelant doit afficher une indisponibilité, pas un total
    // fabriqué avec la configuration actuelle.
    throw new Error('Planning indisponible pour le calcul')
  }

  const affectationsUtiles = (affectations || []).filter(
    (r) =>
      r &&
      r.is_active !== false &&
      ((r.use_custom_hours && r.custom_start_time && r.custom_end_time) ||
        (r.work_schedules && (!r.work_schedules.enterprise_id || r.work_schedules.enterprise_id === enterpriseId) && grilleChevauchePeriode(r.work_schedules, startDate, endDate)))
  )
  //  ⚠️ Une grille n'a pas besoin d'être valable AU PREMIER JOUR pour servir.
  //  Filtrer sur `startDate` seul éliminait toute grille entrant en vigueur en
  //  cours de période : la semaine du 19/10 avec une grille « 8 h jusqu'au 21,
  //  6 h ensuite » n'attendait plus que 24 h (3 jours), les 2 jours suivants
  //  passant pour du zéro attendu — 145 % de complétion au lieu de 97 %.
  //  On retient donc les grilles qui CHEVAUCHENT la période ; le choix
  //  jour par jour reste fait par `construirePlanningsParJour`.
  const grillesUtiles = (grilles || []).filter((g) => grilleChevauchePeriode(g, startDate, endDate))

  // Les champs de compatibilité représentent toujours le début de période :
  // une affectation future ne doit pas être appliquée prématurément à ces
  // lecteurs hérités. La série journalière choisit, elle, jour par jour.
  const employeeScheduleRow = affectationsUtiles.find((r) =>
    (r.use_custom_hours && r.custom_start_time && r.custom_end_time) ||
    (r.work_schedules && grilleValableLe(r.work_schedules, startDate))
  ) || null
  const defaultScheduleRow =
    choisirGrilleParDefaut(grillesUtiles, startDate) ||
    (employeeScheduleRow ? employeeScheduleRow.work_schedules : null) ||
    null

  return {
    plansParJour: construirePlanningsParJour({ affectations: affectationsUtiles, grilles: grillesUtiles, startDate, endDate }),
    employeeScheduleRow,
    defaultScheduleRow,
  }
}

export function construirePlanningsParJour({
  affectations,
  grilles,
  startDate,
  endDate,
  includeDefaultSchedule = true,
  planningCustomDefaults = false,
  onlyScheduledWorkdays = false,
  casesPlanning = null,
}) {
  const parJour = {}
  if (!startDate || !endDate) return parJour

  for (const jour of listDaysInclusive(startDate, endDate)) {
    const affectationCustom =
      (affectations || []).find(
        (r) => r && r.is_active !== false && r.use_custom_hours && (
          (r.custom_start_time && r.custom_end_time) || planningCustomDefaults
        )
      ) || null

    const affectationGrille =
      (affectations || [])
        .filter((r) => r && r.is_active !== false && r.work_schedules && grilleValableLe(r.work_schedules, jour))
        .sort((a, b) => parDateEffetDecroissante(a.work_schedules, b.work_schedules))[0] || null

    const affectation = affectationCustom || affectationGrille
    const grilleDuJour = affectation?.work_schedules || (includeDefaultSchedule ? choisirGrilleParDefaut(grilles, jour) : null)

    const plan = resolvePlanForExpected(affectation, grilleDuJour, { planningCustomDefaults })
    const planAncien = plan ? {
      ...plan,
      grilleId: affectation?.use_custom_hours
        ? `custom-${affectation.id || affectation.employee_id || 'emp'}`
        : (grilleDuJour?.id || null),
      grilleNom: affectation?.use_custom_hours ? 'Horaire personnalisé' : (grilleDuJour?.name || null),
      sourcePlanning: affectationCustom ? 'personnalise' : affectationGrille ? 'affecte' : grilleDuJour?.is_default ? 'defaut' : 'entreprise',
      valide_du: grilleDuJour?.valide_du || null,
    } : null
    let resolu = planAncien
    if (casesPlanning !== null) {
      const personnelle = (affectations || []).find(r => r && r.is_active !== false && (r.use_custom_hours || r.schedule_id)) || null
      if (personnelle && (personnelle.employee_id !== casesPlanning.employeeId || personnelle.enterprise_id !== casesPlanning.enterpriseId)) throw new Error('Affectation de paie hors périmètre')
      const defaut = includeDefaultSchedule ? choisirGrilleParDefaut((grilles || []).filter(g => g.is_default === true), jour) : null
      // Pour la recette, les données absentes ne valent pas une semaine type
      // ou une pause implicite. Le parcours historique reste inchangé.
      const brute = personnelle?.use_custom_hours ? { jours: personnelle.custom_work_days, pause: personnelle.custom_has_break, heures: Boolean(personnelle.custom_start_time && personnelle.custom_end_time) }
        : personnelle?.work_schedules ? { jours: personnelle.work_schedules.work_days, pause: personnelle.work_schedules.has_break } : null
      const valideHistorique = x => !x || (Array.isArray(x.jours) && typeof x.pause === 'boolean')
      const choixPersonnelValide = valideHistorique(brute) && brute?.heures !== false
      const generalValide = !defaut || valideHistorique({ jours: defaut.work_days, pause: defaut.has_break })
      resolu = resoudrePlanCasePaie({ lecture: casesPlanning, jour, affectation: personnelle,
        planAncien: personnelle ? (choixPersonnelValide ? planAncien : null) : (generalValide ? resolvePlanForExpected(null, defaut) : null),
        planGeneral: generalValide ? resolvePlanForExpected(null, defaut) : null,
        basePersonnelleValide: choixPersonnelValide, baseGeneraleValide: generalValide })
      if (!personnelle && !generalValide && !casesPlanning.generales[jour] && !casesPlanning.personnelles[jour]) throw new Error('Grille générale de paie illisible')
    }
    if (!resolu || (onlyScheduledWorkdays && !resolu.work_days.includes(getPlanDayIndex(jour)))) continue
    parJour[jour] = resolu
  }

  return parJour
}

function computeExpectedForRange({ startDate, endDate, plan, plansParJour, holidaysSet, absences }) {
  const days = listDaysInclusive(startDate, endDate)
  const absenceDaySet = buildAbsenceDaySet(absences, startDate, endDate)

  let expectedSeconds = 0
  let expectedDaysCount = 0
  let absenceSeconds = 0
  let joursSansGrille = 0

  //  Quel horaire a produit le total : c'est ce qui permet d'expliquer un
  //  résultat à un employé (« en mars, ta grille est passée de 8 h à 8 h 30 »).
  const heuresParGrille = new Map()

  for (const d of days) {
    if (holidaysSet && holidaysSet.has(d)) continue

    //  En mode daté, une journée sans grille en vigueur n'attend rien : on ne
    //  ressert pas l'horaire d'avant, sinon une grille terminée continuerait de
    //  compter ses heures pour toujours.
    const grilleDuJour = plansParJour ? plansParJour[d] || null : null
    if (plansParJour && !grilleDuJour) joursSansGrille += 1
    const planDuJour = plansParJour ? grilleDuJour : plan

    const dayExpected = computeExpectedForDay(d, planDuJour)
    if (!dayExpected || dayExpected <= 0) continue

    if (grilleDuJour && grilleDuJour.grilleId) {
      const cle = grilleDuJour.grilleId
      const vu = heuresParGrille.get(cle) || {
        grilleId: grilleDuJour.grilleId,
        grilleNom: grilleDuJour.grilleNom || null,
        jours: [],
        secondes: 0,
      }
      vu.jours.push(d)
      vu.secondes += dayExpected
      heuresParGrille.set(cle, vu)
    }

    if (absenceDaySet.has(d)) {
      absenceSeconds += dayExpected
      continue
    }

    expectedSeconds += dayExpected
    expectedDaysCount += 1
  }

  return {
    expectedSeconds,
    expectedDaysCount,
    absenceSeconds,
    joursSansGrille,
    //  Détail par grille, du plus ancien au plus récent : sert à afficher
    //  « du 01/01 au 28/02 : 08:00-17:00 · à partir du 01/03 : 07:00-16:00 ».
    detailParGrille: Array.from(heuresParGrille.values())
      .map((v) => ({ ...v, debut: v.jours[0], fin: v.jours[v.jours.length - 1] }))
      .sort((a, b) => String(a.debut).localeCompare(String(b.debut))),
  }
}

function computeExpectedForDay(dateKey, plan) {
  if (!plan) return 0

  const dayIndex = getPlanDayIndex(dateKey)
  const workDays = Array.isArray(plan.work_days) ? plan.work_days : null
  if (!workDays || workDays.length === 0) return 0
  if (!workDays.includes(dayIndex)) return 0

  if (!plan.start_time || !plan.end_time) return 0

  const startMin = timeToMinutes(plan.start_time)
  const endMin = timeToMinutes(plan.end_time)
  //  Départ identique à l'arrivée : rien de déclaré, on ne compte rien.
  if (endMin === startMin) return 0

  //  Un service qui traverse minuit — 22:00 → 06:00 — vaut 8 h, comptées sur la
  //  journée où il a COMMENCÉ. Avant, la base répondait 0 heure : ni retard, ni
  //  absence, ni heure supplémentaire ne pouvaient exister pour une garde de nuit.
  const minutes = endMin > startMin ? endMin - startMin : (1440 - startMin) + endMin

  let pauseMinutes = 0
  if (plan.has_break && plan.break_start && plan.break_end) {
    let bStart = timeToMinutes(plan.break_start)
    let bEnd = timeToMinutes(plan.break_end)
    if (endMin < startMin) {
      //  Service de nuit : la pause est écrite elle aussi après minuit.
      if (bStart < startMin) bStart += 1440
      if (bEnd < startMin) bEnd += 1440
    }
    if (bEnd > bStart && bStart >= startMin && bEnd <= startMin + minutes) {
      pauseMinutes = bEnd - bStart
    }
  }

  return Math.max(0, minutes - pauseMinutes) * 60
}

function resolvePlanForExpected(employeeScheduleRow, defaultScheduleRow, { planningCustomDefaults = false } = {}) {
  if (employeeScheduleRow?.use_custom_hours) {
    const start = employeeScheduleRow.custom_start_time?.slice(0, 8) || (planningCustomDefaults ? '08:00:00' : null)
    const end = employeeScheduleRow.custom_end_time?.slice(0, 8) || (planningCustomDefaults ? '17:00:00' : null)
    const hasBreak = employeeScheduleRow.custom_has_break !== false
    const breakStart = employeeScheduleRow.custom_break_start?.slice(0, 8) || (planningCustomDefaults ? '12:00:00' : null)
    const breakEnd = employeeScheduleRow.custom_break_end?.slice(0, 8) || (planningCustomDefaults ? '13:00:00' : null)
    const workDays = employeeScheduleRow.custom_work_days || (planningCustomDefaults ? [1, 2, 3, 4, 5] : null)

    if (!start || !end || !Array.isArray(workDays) || workDays.length === 0) return null

    return {
      start_time: start,
      end_time: end,
      has_break: hasBreak,
      break_start: breakStart,
      break_end: breakEnd,
      work_days: workDays,
      late_tolerance_minutes: employeeScheduleRow.custom_late_tolerance_minutes ?? null,
      bascule: minutesDeBascule(employeeScheduleRow.custom_bascule),
    }
  }

  if (employeeScheduleRow?.work_schedules) {
    const ws = employeeScheduleRow.work_schedules
    if (!ws.start_time || !ws.end_time) return null

    return {
      start_time: ws.start_time?.slice(0, 8),
      end_time: ws.end_time?.slice(0, 8),
      has_break: ws.has_break !== false,
      break_start: ws.break_start?.slice(0, 8) || null,
      break_end: ws.break_end?.slice(0, 8) || null,
      work_days: Array.isArray(ws.work_days) ? ws.work_days : [1, 2, 3, 4, 5],
      late_tolerance_minutes: ws.late_tolerance_minutes ?? null,
      bascule: minutesDeBascule(ws.bascule),
    }
  }

  if (defaultScheduleRow?.start_time && defaultScheduleRow?.end_time) {
    return {
      start_time: defaultScheduleRow.start_time?.slice(0, 8),
      end_time: defaultScheduleRow.end_time?.slice(0, 8),
      has_break: defaultScheduleRow.has_break !== false,
      break_start: defaultScheduleRow.break_start?.slice(0, 8) || null,
      break_end: defaultScheduleRow.break_end?.slice(0, 8) || null,
      work_days: Array.isArray(defaultScheduleRow.work_days) ? defaultScheduleRow.work_days : [1, 2, 3, 4, 5],
      late_tolerance_minutes: defaultScheduleRow.late_tolerance_minutes ?? null,
      bascule: minutesDeBascule(defaultScheduleRow.bascule),
    }
  }

  return null
}

// ═══════════════════════════════════════════════════════════
// OVERTIME CONTEXT
// ═══════════════════════════════════════════════════════════

/**
 * Les seuils de l'ALERTE hebdomadaire, séparés de la paie (constat G6 / P4).
 *
 * POURQUOI une fonction pure : la règle « l'alerte ne dépend pas du module de
 * paie » doit être vérifiable sans base. Ici, aucun `hasOvertimeFeature` : les
 * valeurs viennent du réglage d'entreprise, ou de ses défauts, et l'origine est
 * toujours transmise pour que le message ne mente pas (P5).
 */
/**
 * Évalue des semaines agrégées contre DES SEUILS QUI CHANGENT DANS LE TEMPS.
 *
 * Chaque semaine est jugée avec le palier en vigueur à SON lundi : une règle
 * prenant effet en milieu de semaine ne s'applique qu'au lundi suivant, et une
 * semaine passée se relit avec la règle de son époque.
 *
 * ⚠️ Aucune valeur n'est inventée. Quand un lundi n'a pas pu être résolu
 * (panne, règle future), la semaine est marquée `resolution_absente` et
 * n'affirme AUCUN dépassement ni AUCUNE conformité : le silence n'est pas un
 * feu vert.
 *
 * @param {Array} semaines      sortie d'`agregerParSemaine`
 * @param {Map} seuilsParLundi  lundi ISO → { seuil, niveau2, activation }
 * @param {object} options      { enterpriseTimezone, seuilsFixes }
 */
function evaluerSemainesParPalier(semaines, seuilsParLundi, { enterpriseTimezone = null, seuilsFixes = {} } = {}) {
  const tranches = []
  let trancheCourante = null

  for (const sem of semaines || []) {
    const lundi = lundiDeLaSemaine(sem.debut, enterpriseTimezone)
    const brut = lundi ? (seuilsParLundi?.get?.(lundi) ?? null) : null
    const porte = empreinteDeRegles(brut, seuilsFixes, lundi)
    const derniere = trancheCourante
    if (derniere && derniere.porte.cle === porte.cle) {
      derniere.semaines.push(sem)
    } else {
      trancheCourante = { porte, semaines: [sem] }
      tranches.push(trancheCourante)
    }
  }

  const partySemaines = []
  const porteGlobal = tranches[0]?.porte || null
  for (const tranche of tranches) {
    if (!tranche.porte.disponible) {
      for (const sem of tranche.semaines) {
        partySemaines.push({
          ...sem,
          heures: Math.round((Number(sem.secondes) || 0) / 3600 * 100) / 100,
          depasse: false,
          depassement_heures: 0,
          depassement_niveau_haut_heures: 0,
          niveau: 'non_evalue',
          partielle: false,
          a_venir: false,
          lundi_regle: tranche.porte.lundi,
          //  Contrat explicite : une semaine sans verdict n'a AUCUN seuil
          //  appliqué. `undefined` dirait « on ne sait pas », alors qu'on sait
          //  exactement ceci : rien n'a été appliqué.
          seuil_applique: null,
          seuil_majeur_applique: null,
          seuil_source: null,
          regle_resolue: false,
          motif: tranche.porte.motif,
        })
      }
      continue
    }

    const evaluation = evaluerSeuilsHebdo({
      semaines: tranche.semaines,
      seuil: tranche.porte.seuil,
      seuilMajeur: tranche.porte.seuilMajeur,
      source: tranche.porte.source,
    })

    for (const sem of evaluation.semaines) {
      partySemaines.push({
        ...sem,
        //  Le lundi de CETTE semaine. Le porter depuis la tranche donnait à
        //  toutes les semaines du même palier la date de la première — une
        //  semaine de janvier se serait lue « règle du 28 décembre ».
        lundi_regle: lundiDeLaSemaine(sem.debut, enterpriseTimezone),
        regle_resolue: true,
        seuil_applique: tranche.porte.seuil,
        seuil_majeur_applique: tranche.porte.seuilMajeur,
        seuil_source: tranche.porte.source,
      })
    }
  }

  const depassees = partySemaines.filter((sem) => sem.depasse)
  const max = partySemaines.reduce(
    (acc, sem) => (!acc || sem.secondes > acc.secondes ? sem : acc),
    null,
  )
  const nonResolues = partySemaines.filter((sem) => sem.regle_resolue === false)
  //  ⚠️ TROIS CAUSES, TROIS PHRASES — et la plus délicate est celle du milieu.
  //
  //   · « aucune règle résolue »        : la lecture a échoué (migration, RPC) ;
  //   · « seuil non confirmé »          : la ligne EXISTE, avec une valeur qui
  //                                       est celle d'un défaut connu — on ne
  //                                       sait pas si un humain l'a choisie ;
  //   · « aucun seuil choisi »          : seule la valeur par défaut du produit
  //                                       existe, rien n'a été enregistré.
  //
  //  Les confondre envoie chercher au mauvais endroit : annoncer « aucun seuil
  //  choisi » à une entreprise dont la ligne existe, avec 40 h enregistrés,
  //  lui fait croire qu'il n'y a rien à reconfirmer. C'est exactement le cas
  //  que les lignes héritées à 40 h ont révélé.
  //
  //  Le discriminant est le motif de la SEMAINE, pas une liste de valeurs : on
  //  ne juge jamais sur le nombre, seulement sur ce que la résolution a dit.
  const motifs = nonResolues.map((sem) => String(sem.motif || ''))
  const sansRegle = motifs.filter((m) => /r[eè]gle n.a pu être r[eé]solue/i.test(m)).length
  const nonConfirmees = motifs.filter((m) => /non confirm[ée]/i.test(m)).length

  const motifAgrege = nonResolues.length === 0
    ? null
    : (sansRegle === nonResolues.length
      ? `${nonResolues.length} semaine(s) sans règle résolue : aucun verdict n'est prononcé pour elles`
      : nonConfirmees > 0
        ? `${nonResolues.length} semaine(s) au seuil non confirmé : aucun verdict n'est prononcé pour elles`
        : `${nonResolues.length} semaine(s) sans seuil choisi : aucun verdict n'est prononcé pour elles`)

  return {
    disponible: nonResolues.length === 0 && partySemaines.length > 0,
    motif: motifAgrege,
    seuil: porteGlobal?.seuil ?? null,
    seuil_majeur: porteGlobal?.seuilMajeur ?? null,
    source: porteGlobal?.source ?? null,
    seuils_par_semaine: partySemaines.map((sem) => ({
      lundi_regle: sem.lundi_regle ?? null,
      seuil: sem.seuil_applique ?? null,
      seuil_majeur: sem.seuil_majeur_applique ?? null,
      source: sem.seuil_source ?? null,
      resolu: sem.regle_resolue !== false,
    })),
    semaines: partySemaines,
    nb_depassees: depassees.length,
    max: max ? { debut: max.debut, fin: max.fin, heures: max.heures } : null,
  }
}

/**
 * Ce qui distingue deux semaines du point de vue de la règle.
 * Sert à regrouper les semaines consécutives qui partagent le même palier.
 */
function empreinteDeRegles(brut, seuilsFixes, lundi) {
  //  Résolution absente : la semaine ne reçoit AUCUN verdict.
  if (!brut) {
    return {
      cle: `absente:${lundi ?? 'inconnu'}`,
      disponible: false,
      motif: 'aucune règle n’a pu être résolue pour ce lundi',
      lundi: lundi ?? null,
    }
  }

  const valeurSeuil = brut.seuil?.valeur !== null && brut.seuil?.valeur !== undefined
    ? Number(brut.seuil.valeur)
    : null
  const valeurNiveau2 = brut.niveau2?.valeur !== null && brut.niveau2?.valeur !== undefined
    ? Number(brut.niveau2.valeur)
    : null

  //  Le repli (réglage d'entreprise) ne s'applique QUE si la table versionnée
  //  ne porte aucune valeur — exactement la règle de `seuilsAlerteHebdo`.
  const seuil = valeurSeuil !== null ? valeurSeuil : (Number(seuilsFixes.seuil) || null)
  const seuilMajeur = valeurSeuil !== null
    ? valeurNiveau2
    : (Number(seuilsFixes.seuilMajeur) || null)

  const activeVersionnee = brut.activation?.active
  const alerteActivee = activeVersionnee === true
    || (activeVersionnee === null || activeVersionnee === undefined
      ? seuilsFixes.alerteActivee === true
      : false)

  const source = brut.seuil?.origine === 'aucune' || brut.seuil?.origine === undefined
    ? (seuilsFixes.source || 'entreprise')
    : brut.seuil.origine

  //  ⚠️ B — UN SEUIL PROPOSÉ N'EST PAS UN SEUIL APPLIQUÉ.
  //
  //  Le réglage d'entreprise fusionne toujours les défauts du produit : sans
  //  aucune ligne enregistrée, `weekly_threshold` vaut 48. Cette valeur sert à
  //  PRÉ-REMPLIR un formulaire — elle ne doit jamais servir à comparer des
  //  heures. Avant ce correctif, une alerte cochée sans seuil enregistré
  //  produisait un dépassement « contre 48 h » qu'aucun humain n'avait choisi.
  //
  //  D'où vient la preuve qu'un seuil a été CHOISI ? De la TABLE VERSIONNÉE.
  //
  //  `brut.seuil.valeur` n'est non nul que si une version existe pour ce lundi
  //  (`normaliserResolution` ramène `null` quand aucune ligne n'est résolue).
  //  Une version, c'est un acte daté : quelqu'un l'a écrite, on sait quand.
  //
  //  À l'inverse, le repli sur le réglage d'entreprise (`seuilsFixes`) est
  //  TOUJOURS servi, même sans aucune ligne : `getOvertimeSettingsAvecOrigine`
  //  fusionne les défauts du produit (`weekly_threshold: 48`). Ce repli ne
  //  prouve donc rien par lui-même. `origineEnregistree` le qualifie :
  //  `defaut_produit`, `historique_incertain` et `inconnue` disent toutes
  //  qu'aucune décision n'est établie — une valeur identique à un défaut du
  //  produit ne prouve rien, c'est exactement ce que `historique_incertain`
  //  signifie.
  //
  //  ⚠️ On ne teste PAS `brut.seuil.origine` : elle vaut `'aucune'` quand la
  //  table ne rend rien, mais un appelant peut fournir une version sans ce
  //  champ. La VALEUR est le fait ; l'étiquette n'en est qu'un commentaire.
  const seuilVientDeLaTable = valeurSeuil !== null
  const provenance = String(seuilsFixes.origineEnregistree || 'inconnue')
  const provenanceEtablie = provenance === 'entreprise' || provenance === 'employe'
  const seuilChoisi = seuilVientDeLaTable || provenanceEtablie

  //  Aucun seuil choisi : la semaine n'est pas évaluée. `disponible: false`
  //  n'est pas un silence — c'est le constat qu'aucune comparaison n'est
  //  possible, et le motif le dit.
  //
  //  ⚠️ Le motif nomme la VRAIE raison. `defaut_produit` (la valeur n'existe
  //  qu'en mémoire), `historique_incertain` (une valeur égale à un défaut connu
  //  a pu être écrite sans décision) et `inconnue` ne se corrigent pas de la
  //  même façon : annoncer « défaut du produit » à un client dont la ligne
  //  existe mais n'est pas qualifiable l'enverrait chercher au mauvais endroit.
  if (!seuilChoisi) {
    const motif = provenance === 'defaut_produit'
      ? 'aucun seuil hebdomadaire choisi : seule la valeur par défaut du produit existe, elle ne sert pas à comparer'
      : provenance === 'historique_incertain'
        ? 'seuil hebdomadaire non confirmé : sa valeur est celle d’un défaut connu, aucun humain ne l’a validée'
        : 'seuil hebdomadaire introuvable ou illisible : aucun seuil n’a pu être établi'
    return {
      cle: `sans_seuil:${lundi ?? 'inconnu'}`,
      disponible: false,
      motif,
      lundi: lundi ?? null,
      seuil: null,
      seuilMajeur: null,
      source: provenance,
    }
  }

  //  Un seuil nul alors qu'une valeur a été choisie : il n'y a rien à comparer.
  //  Le motif le dit — sans confondre ce cas avec « aucun seuil choisi ».
  //  L'alerte désactivée est un cas VOULU : le seuil existe, c'est la
  //  comparaison qui n'a pas lieu. Elle garde son motif connu.
  if (seuil === null) {
    return {
      cle: `sans_seuil:${lundi ?? 'inconnu'}`,
      disponible: false,
      motif: 'aucun seuil hebdomadaire valide enregistré : la semaine n’est pas évaluée',
      lundi: lundi ?? null,
      seuil: null,
      seuilMajeur: null,
      source: provenance,
    }
  }

  return {
    cle: `${seuil}|${seuilMajeur}|${alerteActivee}|${source}`,
    disponible: true,
    motif: null,
    lundi: lundi ?? null,
    seuil: alerteActivee ? seuil : null,
    seuilMajeur: alerteActivee ? seuilMajeur : null,
    source,
  }
}

export function seuilsAlerteHebdo(reglageHebdo, reglesAlerte = null) {
  const settings = reglageHebdo?.settings || null
  const origineEnregistree = reglageHebdo?.provenance?.origine || 'inconnue'

  //  ⚠️ DEUX SOURCES, UNE SEULE VÉRITÉ (lot 2b).
  //  La table versionnée `encheck_regles_temps_travail` fait autorité dès qu'elle
  //  porte une valeur pour `alerte_hebdo_heures` : elle sait depuis quand, et qui
  //  a décidé. Tant qu'aucune règle n'y est écrite, on retombe EXACTEMENT sur le
  //  comportement d'avant (réglage d'entreprise, ou défaut produit 48 h) : aucune
  //  rupture de service, aucun client ne voit son alerte changer sans acte.
  const valeurRegle = reglesAlerte?.seuil?.valeur ?? null
  const valeurMajeurRegle = reglesAlerte?.niveau2?.valeur ?? null
  const seuilEnregistre = valeurRegle !== null ? valeurRegle : (settings?.weekly_threshold ?? null)
  const majeurEnregistre = valeurRegle !== null ? valeurMajeurRegle : (settings?.weekly_threshold_major ?? null)

  //  ⚠️ LA CASE EST LA PREUVE (décision du 24/10/2026).
  //
  //  Une alerte est une affirmation : « vous avez dépassé VOTRE seuil ». Elle
  //  exige donc un acte humain explicite, jamais une déduction. La colonne
  //  `alerte_hebdo_activee` naît à `false` et n'est écrite que si un formulaire
  //  l'a transmise : la cocher EST cet acte, posé avec le seuil affiché à côté.
  //
  //  Pourquoi la provenance ne sert plus de seconde barrière : un client qui
  //  choisit 48 h — la valeur du défaut — resterait sinon éternellement muet,
  //  case cochée comprise. La case lève exactement l'ambiguïté que
  //  `historique_incertain` décrivait : « impossible de savoir si elle a été
  //  choisie » devient « un humain l'a confirmée ».
  //
  //  Il reste une seule condition de fond : un seuil valide doit exister. Une
  //  case cochée sans seuil n'allume rien.
  //  ⚠️ L'ACTIVATION SUIT LA MÊME RÈGLE QUE LA VALEUR (G5-bis).
  //  Une activation VERSIONNÉE fait autorité dès qu'elle existe : elle sait
  //  qui a coché et quand. Tant qu'aucune version n'existe, on retombe sur la
  //  colonne booléenne d'avant — comportement identique, aucune rupture.
  //  Et « jamais décidée » ne se lit pas comme « désactivée » : `null` n'est
  //  pas `false`, et la source le dira (`reglage_entreprise` vs table).
  const activationVersionnee = reglesAlerte?.activation?.active
  const alerteActivee = activationVersionnee === true
    || (activationVersionnee === null || activationVersionnee === undefined
      ? settings?.alerte_hebdo_activee === true
      : false)
  const valeur = Number(seuilEnregistre)
  const seuilValide =
    seuilEnregistre !== null && seuilEnregistre !== '' && Number.isFinite(valeur) && valeur > 0
  const actif = alerteActivee && seuilValide

  return {
    //  Ce que l'alerte a le DROIT d'utiliser : null = pas d'alerte.
    seuil: actif ? valeur : null,
    seuilMajeur: actif ? majeurEnregistre : null,
    //  Une valeur confirmée par la case est, de fait, une règle d'entreprise.
    //  Quand la valeur vient de la table versionnée, c'est ELLE qui nomme
    //  l'origine (entreprise ou employé) — on ne l'écrase pas par 'entreprise'.
    source: valeurRegle !== null
      ? (reglesAlerte?.seuil?.origine || 'entreprise')
      : (actif ? 'entreprise' : (seuilEnregistre === null ? 'inconnue' : origineEnregistree)),
    origineEnregistree,
    //  Traçabilité de la version retenue : le message peut dire « depuis le ».
    dateEffetRegle: valeurRegle !== null ? (reglesAlerte?.seuil?.dateEffet || null) : null,
    sourceValeur: valeurRegle !== null ? 'table_versionnee' : 'reglage_entreprise',
    actif,
    alerteActivee,
    //  D'où vient l'ACTIVATION, et depuis quand. `null` quand personne n'a
    //  décidé : l'écran doit pouvoir dire « jamais décidée », pas « désactivée ».
    sourceActivation: activationVersionnee === null || activationVersionnee === undefined
      ? 'reglage_entreprise'
      : 'table_versionnee',
    dateEffetActivation: reglesAlerte?.activation?.dateEffet || null,
    activationJamaisDecidee: activationVersionnee === null || activationVersionnee === undefined,
    //  La valeur telle qu'enregistrée (ou le défaut) : pour pré-remplir un
    //  formulaire ou expliquer le silence. Jamais pour déclencher une alerte.
    seuilPropose: seuilEnregistre,
    motif: actif
      ? null
      : (!seuilValide
        ? 'aucun seuil hebdomadaire valide enregistré'
        : activationVersionnee === false
          ? 'alerte désactivée par une décision enregistrée'
          : 'alerte non activée : la case « m’alerter au-delà de ce seuil » n’est pas cochée'),
  }
}

async function loadOvertimeContext(enterpriseId) {
  let hasOvertimeFeature = false
  let overtimeSettings = null
  let reglageHebdo = null

  try {
    hasOvertimeFeature = await FeatureService.hasFeature(enterpriseId, FEATURES.HEURES_SUPPLEMENTAIRES)
  } catch {
    hasOvertimeFeature = false
  }

  //  ⚠️ DEUX lectures distinctes, et c'est volontaire (constat G6).
  //
  //  `overtimeSettings` sert à la PAIE : il reste conditionné au module, parce
  //  que `resoudreFerieDuJour` s'en sert pour savoir si l'entreprise a configuré
  //  une majoration de férié (`settingsConfigurees`, l. 1555). Le charger sans
  //  condition changerait des montants — donc on ne le charge pas.
  //
  //  `reglageHebdo` sert à l'ALERTE : elle ne doit pas mourir avec la paie.
  //  Couper le module « heures supplémentaires » n'est pas une décision de
  //  renoncer au contrôle du temps de travail. Il est donc lu dans tous les cas.
  try {
    const lecture = await FeatureService.getOvertimeSettingsAvecOrigine(enterpriseId)
    reglageHebdo = { settings: lecture.settings, provenance: lecture.provenance }
    if (hasOvertimeFeature) overtimeSettings = lecture.settings
  } catch {
    reglageHebdo = null
    if (hasOvertimeFeature) overtimeSettings = null
  }

  //  ⚠️ LA LECTURE DES RÈGLES D'ALERTE A QUITTÉ CETTE FONCTION (faille n°3).
  //  Elle se faisait ici SANS date, donc la RPC (`date_effet <= NULL`) rendait
  //  toujours « aucune règle ». Or la date ne peut être connue qu'après le
  //  calcul des semaines à évaluer, qui n'est pas disponible à ce stade.
  //  Le calcul demande donc ses règles lui-même, datées (voir §7 de `calculer`).
  const allSchedules = await FeatureService.loadSchedules([enterpriseId])

  return { hasOvertimeFeature, overtimeSettings, reglageHebdo, allSchedules }
}

/**
 * Les lundis à résoudre pour une période mensuelle.
 *
 * ⚠️ C'est CETTE liste qui rend la lecture datée possible. Avant, le calcul
 * demandait les règles AVANT de savoir quelles semaines il allait juger : il
 * ne pouvait donc poser aucune date, et la RPC rendait toujours « aucune ».
 *
 * ⚠️ MÊME SOURCE QUE LES SEMAINES JUGÉES (constat : carte « Contrôle
 * hebdomadaire » en décembre 2026, semaine du 28/12 au 3/01).
 *
 * La liste était construite à part, en repartant de `debutSemaines` de sept
 * jours en sept jours. Or ces clés `AAAA-MM-JJ` sont des ÉTIQUETTES de
 * calendrier, pas des instants : `new Date('2026-11-30T00:00:00')` (sans `Z`)
 * est minuit LOCAL, et `.toISOString()` le relit en UTC. Au Bénin (UTC+1),
 * minuit le 30/11 devient 23 h UTC le 29/11 — un DIMANCHE — et
 * `lundiDeLaSemaine` rendait le lundi 23/11. Chaque pas reculait donc d'une
 * semaine : la dernière semaine de la fenêtre n'était jamais demandée à la
 * base, et se retrouvait « sans règle résolue » alors que le seuil existait
 * (60 h pour l'employé). En UTC — la CI — le décalage n'existait pas : c'est
 * pourquoi aucun test ne l'avait vu.
 *
 * On dérive désormais la liste des MÊMES semaines que `agregerParSemaine`
 * juge : les deux ne peuvent plus diverger. `timezone` n'a plus de rôle ici —
 * il ne sert qu'à convertir un horodatage de pointage en clé, jamais une clé
 * en elle-même.
 */
function lundisDeLaPeriode({ debutSemaines, finSemaines, lundiReference = null }) {
  const lundis = new Set()
  if (lundiReference) lundis.add(lundiReference)
  if (!debutSemaines || !finSemaines) return [...lundis].sort()
  for (const semaine of semainesDeLaPeriode(debutSemaines, finSemaines)) {
    lundis.add(semaine.debut)
  }
  return [...lundis].sort()
}

/**
 * Les règles VERSIONNÉES du seuil d'alerte, s'il y en a.
 *
 * POURQUOI un `catch` total : cette lecture dépend d'une migration qui peut ne
 * pas être installée sur un serveur donné. Son absence ne doit empêcher ni un
 * calcul de paie ni l'affichage d'une fiche — on retombe alors sur le réglage
 * existant, exactement comme avant ce lot. Le silence est un repli, pas une
 * conclusion : `reglesAlerte` vaut `null`, et l'origine affichée le dira.
 */
/**
 * L'activation versionnée de l'alerte, ou `null` si elle n'a jamais été décidée.
 *
 * ⚠️ `null` n'est PAS `false` : « personne n'a décidé » n'est pas « un humain a
 *    dit non ». La différence est celle que G5-bis rend visible à l'écran, et
 *    c'est pour ça que la fonction rend l'objet entier plutôt qu'un booléen.
 */
async function activationAlerteRegle(entrepriseId) {
  const etat = await encheckActivationAlerte({ entrepriseId })
  return etat && etat.active !== null ? etat : null
}

/**
 * Les règles d'alerte, résolues POUR UN EMPLOYÉ ET POUR DES LUNDIS.
 *
 * ⚠️ Décision du fondateur (option 3) : chaque semaine se lit avec la règle en
 * vigueur LE LUNDI de cette semaine. On interroge donc la RPC datée, lundi par
 * lundi, au lieu d'une résolution unique « aujourd'hui ».
 *
 * Pourquoi la RPC datée plutôt qu'un filtrage des versions côté JS : la
 * PRIORITÉ d'une règle personnelle VERROUILLÉE sur celle de l'entreprise est
 * tranchée par Postgres (`encheck_regles_tt_personnelle_verrouillee`). La
 * refaire en JS, c'est prendre le risque de deux vérités. On lui pose donc la
 * question à la bonne date, avec le bon employé.
 *
 * @param {string} entrepriseId
 * @param {string|null} employeId
 * @param {string[]} lundis  dates 'AAAA-MM-JJ', une par semaine à évaluer
 * @returns {Promise<Map<string, object>>} lundi → règles applicables
 */
//  Ce que rend une résolution ABSENTE — « aucune règle », pas « une erreur ».
//  Doit garder la même forme que `normaliserResolution`, pour que les appelants
//  n'aient pas deux contrats à connaître.
const VIDE = Object.freeze({
  valeur: null, origine: 'aucune', dateEffet: null,
  majPar: null, majLe: null, verrouille: false, regleId: null,
})
//  Idem pour l'activation : `active: null` = « personne n'a décidé », ce qui
//  n'est PAS `false`.
const ACTIVATION_VIDE = Object.freeze({
  active: null, etat: 'jamais_decidee', depuis: null,
  majPar: null, majLe: null, regleId: null,
})

async function chargerReglesAlerte(entrepriseId, employeId = null, lundis = [], { resume = false } = {}) {
  const dates = [...new Set((lundis || []).filter(Boolean))].sort()

  //  Aucune semaine à évaluer : aucune question à poser. Ce n'est pas une
  //  erreur, c'est le constat qu'il n'y a rien à résoudre.
  if (dates.length === 0) {
    return {
      parSemaine: new Map(),
      echecs: [],
      seuil: VIDE,
      niveau2: VIDE,
      activation: ACTIVATION_VIDE,
    }
  }

  const echecs = []
  const resultats = await Promise.all(
    dates.map(async (date) => {
      try {
        const [seuil, niveau2, activation] = await Promise.all([
          resoudreRegleTemps({ entrepriseId, employeId, cle: 'alerte_hebdo_heures', date }),
          resoudreRegleTemps({ entrepriseId, employeId, cle: 'alerte_hebdo_niveau2_heures', date }),
          //  ⚠️ LA PANNE D'ACTIVATION EST ISOLÉE, MAIS NOMMÉE.
          //  Sans `catch` local, un échec de la RPC d'activation faisait tomber
          //  TOUT le `Promise.all` : le seuil, pourtant lisible, disparaissait
          //  avec elle. Une panne d'un réglage ne doit pas emporter l'autre.
          //  `null` = « non lu », ce qui n'est PAS `false` — et l'échec est
          //  consigné, pour qu'un silence ne se confonde pas avec une absence.
          encheckActivationAlerte({ entrepriseId, date }).catch((err) => {
            echecs.push({
              lundi: date,
              champ: 'activation',
              message: err?.message || 'activation illisible',
            })
            return null
          }),
        ])
        return [date, { seuil, niveau2, activation }]
      } catch (e) {
        //  ⚠️ L'ÉCHEC EST NOMMÉ, PLUS JAMAIS AVALÉ.
        //  Avant, un `catch` total rendait `null` : la semaine n'était pas
        //  jugée, et le repli vide s'appliquait sans que personne ne sache
        //  qu'une lecture avait échoué. Un silence ne se distingue pas d'une
        //  absence de règle — et les deux ne se corrigent pas de la même façon.
        echecs.push({ lundi: date, message: e?.message || 'lecture impossible' })
        return [date, null]
      }
    }),
  )

  //  ⚠️ L'ORDRE EST CELUI DES DATES, PAS CELUI DES RÉPONSES.
  //  `Promise.all` conserve l'ordre du tableau d'entrée, mais on le refait
  //  explicitement : c'est sur ce tri que reposent « quel lundi est le plus
  //  récent » et le résumé ci-dessous.
  resultats.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))

  const parSemaine = new Map(resultats)

  if (!resume) {
    return { parSemaine, echecs }
  }

  //  Le dernier lundi RÉSOLU, pour la lecture ponctuelle (« quel seuil
  //  s'applique ? ») qui n'a pas de semaine à désigner.
  const dernier = [...resultats].reverse().find(([, r]) => r) || null
  return {
    parSemaine,
    echecs,
    seuil: dernier ? dernier[1].seuil : VIDE,
    niveau2: dernier ? dernier[1].niveau2 : VIDE,
    activation: dernier ? dernier[1].activation : ACTIVATION_VIDE,
    lundiDuResume: dernier ? dernier[0] : null,
  }
}

// ═══════════════════════════════════════════════════════════
// HOLIDAYS
// ═══════════════════════════════════════════════════════════

/**
 * Charge les fériés de la période, sous deux formes :
 *   · `set`  : dates fériées NON travaillées — sert à l'attendu et aux retards,
 *              comme avant (aucun changement de comportement) ;
 *   · `map`  : date → férié complet (`overtime_rate`, `is_worked`, `name`,
 *              dérogations) — sert à la MAJORATION, qui a besoin du taux.
 *
 *  Les deux viennent du même appel : une seule requête, donc aucun risque que
 *  l'attendu et la majoration lisent deux vérités différentes.
 */
async function loadHolidayContext(enterpriseId, startDate, endDate) {
  try {
    const holidays = await HolidayService.getHolidaysForRange(enterpriseId, startDate, endDate)
    const tous = holidays || []
    const nonWorked = tous.filter(h => !h.is_worked)
    return {
      set: HolidayService.buildHolidaySet(nonWorked),
      map: HolidayService.buildHolidayMap(tous),
    }
  } catch {
    return { set: new Set(), map: new Map() }
  }
}

/**
 * Résout la majoration applicable à UNE date, et dit quoi transmettre au
 * calcul d'heures supplémentaires.
 *
 * Rend toujours un objet — jamais `undefined` — pour que la trace soit
 * possible même quand il n'y a rien à majorer.
 */
function resoudreFerieDuJour({ date, holiday, enterpriseCfg, overtimeSettings }) {
  const base = {
    date,
    ferie: holiday || null,
    nom: holiday?.name || null,
    aMajorer: false,
    tauxPercent: 0,
    niveau: 'aucun',
    motif: holiday ? '' : 'jour ordinaire',
    source: null,
    bloque: false,
    avertissements: [],
  }
  if (!holiday) return base

  const settingsConfigurees = Boolean(overtimeSettings && overtimeSettings.id)
  const resolution = resoudreMajorationFerie({
    pays: enterpriseCfg?.pays ?? null,
    zone: enterpriseCfg?.zone ?? null,
    tauxEntreprise: overtimeSettings?.rate_holiday ?? null,
    entrepriseConfiguree: settingsConfigurees,
    ferie: holiday,
  })

  const aMajorer = !resolution.bloque && Number(resolution.tauxPercent) > 0
  return {
    ...base,
    ...resolution,
    aMajorer,
    nom: holiday.name || null,
  }
}

/**
 * Découpe le résultat d'un calcul d'heures supplémentaires en TRANCHES.
 *
 * POURQUOI : le résumé mensuel gardait « le premier taux vu » et fusionnait
 * 50 % avec 100 %. Ici, chaque tranche porte son taux, donc la valorisation
 * n'a plus à deviner — et un férié ne peut plus être payé au taux des heures
 * sup ordinaires.
 *
 * @returns {Array<{type: string, secondes: number, taux: number}>}
 */
/**
 * 🔌 LA SEMAINE, CALCULÉE — ET NON PLUS MUETTE
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * CE QUI ÉTAIT CASSÉ
 * ────────────────────────────────────────────────────────────────────────────
 *   La section semaine du moteur écrivait `overtime: null` en dur. Le calcul
 *   hebdomadaire vivait dans `FeatureService.calculateOvertimeForEmployeeWeek`,
 *   correct, couvert par 12 tests… et SANS AUCUN APPELANT.
 *
 *   Coût mesuré en production : ENN-0002, semaine du 16/03/2026, 59,3 h
 *   travaillées pour un seuil réglé à 48 h → 11,3 h jamais calculées.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CE QUI EST DÉCIDÉ ICI, ET CE QUI NE L'EST PAS
 *   · Le calcul lui-même n'est PAS réécrit : on appelle le service. Deux
 *     implémentations d'une règle de paie finiraient par diverger.
 *   · La règle du module n'est PAS réinventée : `planningActif` vient de
 *     l'appelant, qui applique déjà `hasOvertimeFeature && overtimeSettings`.
 *     Quand c'est faux, on rend `supplementaires: null` — les heures
 *     travaillées restent affichées, la paie se tait.
 *
 * @param {object}   options
 * @param {Array}    options.jours            [{ dateStr, totalSeconds }]
 * @param {object}   options.overtimeSettings réglages d'entreprise (ou null)
 * @param {boolean}  options.planningActif    le module autorise-t-il la paie ?
 * @param {object}   options.attendus         résultat de computeExpectedForRange
 * @returns {object} { total, expected, completion, days, supplementaires }
 */
export function construireSemaine({
  jours = [],
  overtimeSettings = null,
  planningActif = false,
  attendus = null,
  //  ⚠️ ROUND 175 — DÉCISION DU FONDATEUR : décompte à la SEMAINE.
  //     `reglesPaysHS` porte le barème légal (12 % puis 35 % pour le Bénin).
  //     Absent, le module retombe sur son barème de repli ET LE DIT : il ne
  //     présente jamais 25/50 % comme un taux légal béninois.
  reglesPaysHS = [],
  //  ⚖️ ROUND 190 — LA DURÉE DU CONTRAT, PAS SEULEMENT LA DURÉE LÉGALE.
  //     Sans elle, un salarié à 20 h/semaine est jugé au seuil de 40 h : ses
  //     heures entre 20 h et 40 h n'apparaissent nulle part. `null` = durée
  //     inconnue, et le constat le DIT (`contratManquant`) au lieu de
  //     supposer un temps plein.
  heuresContractuelles = null,
} = {}) {
  //  ⚠️ `totalWorkedSeconds` — c'est la clé que lit le service. Écrire
  //  `totalSeconds` ici ne provoque AUCUNE erreur : le calcul reçoit des
  //  zéros et rend une semaine vide. C'est exactement le zéro silencieux
  //  qu'on vient de corriger ailleurs.
  const totalSecondes = jours.reduce(
    (acc, j) => acc + Math.max(0, Number(j?.totalWorkedSeconds) || 0),
    0,
  )

  //  Le calcul hebdomadaire, quand la paie est autorisée.
  //  ⚠️ `planningActif` seul ne suffit pas : sans réglages, le service
  //  retomberait sur des valeurs par défaut que personne n'a choisies.
  //  Le moteur applique déjà `hasOvertimeFeature && overtimeSettings` ;
  //  on ne le contourne pas ici.
  const supplementaires = (planningActif && overtimeSettings)
    ? FeatureService.calculateOvertimeForEmployeeWeek({
      jours,
      overtimeSettings,
    })
    : null

  //  ⚖️ LE CONSTAT LÉGAL — à côté du calcul, jamais à sa place.
  //
  //  ⚠️ CE BLOC N'ÉCRIT DANS AUCUN BULLETIN. Il rend ce que la loi demande,
  //     semaine par semaine, pour que l'écart soit VISIBLE. Basculer le payé
  //     sur ce constat est une décision séparée (voir
  //     docs/AVANTAGES-DECOMPTE-SEMAINE-vs-JOUR.md §5, étape 3).
  //
  //  ⚠️ Et il n'est calculé QUE si la paie est autorisée : un constat affiché
  //     sur une entreprise sans module paie ferait croire à une dette.
  const constatLegal = (planningActif && overtimeSettings)
    ? controlerSemaines({
      jours: jours.map((j) => ({
        dateStr: j.dateStr,
        totalSeconds: j.totalWorkedSeconds,
      })),
      bareme: baremeHebdomadaire(reglesPaysHS),
      heuresContractuelles,
    })
    : null

  //  Le détail par jour : on garde une CHAÎNE, jamais un objet.
  //  ⚠️ Un écran peut afficher `jour.overtime` directement ; un objet s'y
  //  afficherait « [object Object] ».
  const parDate = new Map(
    (supplementaires?.joursDetail || []).map((d) => [d.dateStr, d]),
  )

  const days = jours.map((j) => {
    const detail = parDate.get(j.dateStr)
    return {
      day: new Date(`${j.dateStr}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'long' }),
      hours: formatDurationSeconds(j.totalSeconds),
      overtime: detail && detail.heuresSuppJour > 0
        ? formatDurationSeconds(detail.heuresSuppJour)
        : null,
    }
  })

  const attenduSecondes = attendus?.expectedSeconds ?? null
  const completion = (attenduSecondes && attenduSecondes > 0)
    ? (totalSecondes / attenduSecondes) * 100
    : null

  return {
    period: null, // rempli par l'appelant, qui seul connaît ses bornes
    total: formatDurationSeconds(totalSecondes),
    //  ⚠️ `null` et non `0` : « on ne sait pas » n'est pas « zéro prévu ».
    expected: (attenduSecondes && attenduSecondes > 0)
      ? formatDurationSeconds(attenduSecondes)
      : null,
    completion: (completion !== null) ? Math.round(completion * 10) / 10 : null,
    days,
    supplementaires: supplementaires
      ? {
        totalTravailleSecondes: supplementaires.heuresTravaillees,
        supplementairesJournalieresSecondes: supplementaires.heuresSuppJournalieres,
        supplementairesHebdoSecondes: supplementaires.heuresSuppHebdo,
        supplementairesTotalesSecondes: supplementaires.heuresSuppTotales,
        seuilHebdoSecondes: supplementaires.seuilHebdoSecondes,
        depassementHebdoSecondes: supplementaires.depassementHebdoSecondes,
        totalTravaille: formatDurationSeconds(supplementaires.heuresTravaillees),
        supplementairesJournalieres: formatDurationSeconds(supplementaires.heuresSuppJournalieres),
        supplementairesHebdo: formatDurationSeconds(supplementaires.heuresSuppHebdo),
        supplementairesTotales: formatDurationSeconds(supplementaires.heuresSuppTotales),
      }
      : null,
    //  ⚖️ Le constat légal, formaté pour un écran. `null` quand la paie n'est
    //     pas autorisée — pas « 0 h », qui voudrait dire « rien à payer ».
    constat_legal: constatLegal
      ? {
        source: constatLegal.bareme.source,
        article: constatLegal.bareme.article,
        seuilHebdo: constatLegal.bareme.seuilHebdo,
        tauxPalier1: constatLegal.bareme.tauxPalier1,
        tauxPalier2: constatLegal.bareme.tauxPalier2,
        totalHeuresSupp: constatLegal.total.heuresSupp,
        totalPalier1: constatLegal.total.palier1,
        totalPalier2: constatLegal.total.palier2,
        totalHeuresSuppTexte: formatDurationSeconds(
          Math.round(constatLegal.total.heuresSupp * 3600),
        ),
        contrat: constatLegal.contrat,
        heuresComplementaires: constatLegal.total.heuresComplementaires,
        depassementDixieme: constatLegal.total.depassementDixieme,
        semainesHorsPlafond: constatLegal.total.semainesHorsPlafond,
        semainesAuMur: constatLegal.total.semainesAuMur,
        semaines: constatLegal.semaines.map((sem) => ({
          lundi: sem.lundi,
          heuresTravaillees: Math.round(sem.heuresTravaillees * 100) / 100,
          heuresSupp: Math.round(sem.heuresSupp * 100) / 100,
          palier1: Math.round(sem.palier1 * 100) / 100,
          palier2: Math.round(sem.palier2 * 100) / 100,
          tauxParTranche: sem.tauxParTranche,
        })),
      }
      : null,
  }
}

export function tranchesDuJour(overtimeData) {
  if (!overtimeData) return []
  const total = Number(overtimeData.totalOvertimeSeconds) || 0
  if (total <= 0) return []

  //  Jour férié : tout le temps travaillé est majoré au taux résolu.
  if (overtimeData.thresholdSource === 'holiday') {
    return [{ type: 'ferie', secondes: total, taux: Number(overtimeData.rateApplied) || 0 }]
  }

  const tranches = []
  const major = Math.max(0, Number(overtimeData.overtimeMajorSeconds) || 0)
  const normal = Math.max(
    0,
    Number.isFinite(Number(overtimeData.overtimeSeconds))
      ? Number(overtimeData.overtimeSeconds)
      : total - major,
  )
  if (normal > 0) {
    tranches.push({ type: 'normal', secondes: normal, taux: Number(overtimeData.rateApplied) || 0 })
  }
  if (major > 0) {
    const taux = Number(overtimeData.rateMajorApplied) || 0
    tranches.push({ type: 'major', secondes: major, taux })
  }
  return tranches
}

/** Accumule `secondes` dans une Map<tau, secondes>. */
function cumulerTaux(map, taux, secondes) {
  if (!(secondes > 0)) return
  const cle = Number.isFinite(Number(taux)) ? Number(taux) : 0
  map.set(cle, (map.get(cle) || 0) + secondes)
}

/** Total des secondes d'une Map<tau, secondes>. */
function totalSecondes(map) {
  let total = 0
  for (const v of map.values()) total += v
  return total
}

/**
 * Taux dominant d'une Map<tau, secondes> (celui qui pèse le plus).
 * Sert UNIQUEMENT à l'affichage : le calcul, lui, valorise chaque tranche.
 */
function tauxDominant(map, defaut = 0) {
  let meilleur = null
  let max = -1
  for (const [taux, secondes] of map.entries()) {
    if (secondes > max) { max = secondes; meilleur = taux }
  }
  return meilleur === null ? defaut : meilleur
}

/** Détail par taux, trié, pour l'écran et la preuve. */
function detailParTaux(map) {
  return [...map.entries()]
    .filter(([, secondes]) => secondes > 0)
    .sort((a, b) => a[0] - b[0])
    .map(([taux, secondes]) => ({
      taux_percent: taux,
      secondes,
      heures: formatDurationSeconds(secondes),
    }))
}

// ═══════════════════════════════════════════════════════════
// RETARDS
// ═══════════════════════════════════════════════════════════

function computeRetardsAlignedRetardsJSX({ attendances, scheduleResolved, schedulesParJour = null, holidaysSet, startDate, endDate, timezone }) {
  const { heureArrivee, bascule } = scheduleResolved || {}
  if (!schedulesParJour && !heureArrivee) {
    return { count: 0, total_minutes: 0, ignored_no_schedule: true }
  }
  // Le moteur ne sait encore regrouper qu'avec une seule bascule par période.
  // Le pont versionné doit l'avoir vérifiée : refuser plutôt que la deviner.
  if (schedulesParJour && (!Number.isInteger(bascule) || bascule < 0 || bascule > 1439)) {
    throw new Error('Retards indisponibles')
  }

  const inAtts = attendances
    .filter(a => a.check_type === 'in')
    .filter(a => {
      const d = cleJourDeTravail(new Date(a.check_time), bascule, timezone)
      return d >= startDate && d <= endDate
    })
    .sort((a, b) => new Date(a.check_time) - new Date(b.check_time))

  const firstInByDay = {}
  for (const a of inAtts) {
    const jour = cleJourDeTravail(new Date(a.check_time), bascule, timezone)
    if (!firstInByDay[jour]) firstInByDay[jour] = a
  }

  let count = 0
  let totalMinutes = 0

  for (const [jour, premierPointage] of Object.entries(firstInByDay)) {
    if (holidaysSet && holidaysSet.has(jour)) continue
    let grille = scheduleResolved
    if (schedulesParJour) {
      if (!Object.hasOwn(schedulesParJour, jour)) throw new Error('Retards indisponibles')
      grille = schedulesParJour[jour]
      if (!grille || grille.bascule !== bascule || !Array.isArray(grille.workDays) ||
          !Number.isInteger(grille.tolerance) || grille.tolerance < 0 ||
          (grille.workDays.length > 0 && (typeof grille.heureArrivee !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(grille.heureArrivee)))) {
        throw new Error('Retards indisponibles')
      }
    }
    const { heureArrivee: arrivee, tolerance, workDays } = grille || {}
    if (!Array.isArray(workDays) || !workDays.includes(getPlanDayIndex(jour))) continue
    if (!arrivee) continue
    const [hA, mA] = arrivee.split(':').map(Number)
    const arriveeCivile = hA * 60 + mA
    const minutesArriveeBase = arriveeCivile + (arriveeCivile < (bascule || 0) ? 1440 : 0)
    const minutesArriveeMax = minutesArriveeBase + (tolerance ?? 15)
    // Le fuseau de l'entreprise calculée prime sur la session du navigateur.
    const minutesCiviles = minutesDepuisMinuit(premierPointage.check_time, timezone)
    const minutesPointage = minutesCiviles + (minutesCiviles < (bascule || 0) ? 1440 : 0)
    const retardMinutes = minutesPointage - minutesArriveeBase
    if (minutesPointage > minutesArriveeMax && retardMinutes > 0) {
      count++
      totalMinutes += retardMinutes
    }
  }

  return { count, total_minutes: totalMinutes, ignored_no_schedule: false }
}

function resolveScheduleLikeRetards(employeeScheduleRow, defaultScheduleRow) {
  const perso = employeeScheduleRow?.is_active === false ? null : employeeScheduleRow
  let selected = null
  if (perso?.use_custom_hours) {
    // Un jour de repos personnel n'est PAS une absence de planning.
    selected = {
      start_time: perso.custom_start_time,
      late_tolerance_minutes: perso.custom_late_tolerance_minutes,
      bascule: perso.custom_bascule,
      work_days: perso.custom_work_days,
    }
  } else if (perso?.schedule_id && perso.work_schedules) {
    selected = perso.work_schedules
  } else if (defaultScheduleRow?.is_active !== false) {
    selected = defaultScheduleRow
  }
  return {
    heureArrivee: selected?.start_time?.slice(0, 5) || null,
    tolerance: selected?.late_tolerance_minutes ?? 15,
    bascule: minutesDeBascule(selected?.bascule),
    workDays: Array.isArray(selected?.work_days) ? selected.work_days.map(Number) : [1, 2, 3, 4, 5],
  }
}

// ═══════════════════════════════════════════════════════════
// VALORISATION (avec taux dynamiques)
// ═══════════════════════════════════════════════════════════

/**
 * Construit la liste des tranches à valoriser à partir du résumé mensuel.
 *
 * Source de vérité : les SECONDES brutes (`overtime_seconds`), quand elles
 * sont là. Sinon, repli sur les chaînes (« 8h30 ») pour les données déjà en
 * mémoire — mais on ne fait plus du texte la source principale (constat A3).
 *
 * @returns {Array<{libelle: string, secondes: number, taux: number}>}
 */
export function tranchesValorisation(monthData) {
  const tranches = []
  const sec = monthData?.overtime_seconds

  const ajouter = (libelle, parTaux, fallbackHeures, fallbackTaux) => {
    if (parTaux && typeof parTaux === 'object') {
      for (const [tauxTexte, secondes] of Object.entries(parTaux)) {
        const s = Number(secondes)
        if (s > 0) tranches.push({ libelle, secondes: s, taux: Number(tauxTexte) })
      }
      return
    }
    const heures = parseDurationToHours(fallbackHeures)
    if (heures > 0) tranches.push({ libelle, secondes: heures * 3600, taux: Number(fallbackTaux) || 0 })
  }

  ajouter('normal', sec?.normal_par_taux, monthData?.overtime_25, monthData?.overtime_normal?.rate ?? 25)
  ajouter('major', sec?.major_par_taux, monthData?.overtime_50, monthData?.overtime_major?.rate ?? 50)

  //  🎌 Le férié est une tranche à part : avant, ces heures étaient payées au
  //  taux des heures sup ordinaires — ou pas majorées du tout (constat A1).
  const ferieDepuisChaine = monthData?.overtime_ferie?.hours
  if (sec?.ferie_par_taux && Object.keys(sec.ferie_par_taux).length) {
    ajouter('ferie', sec.ferie_par_taux, null, 0)
  } else if (ferieDepuisChaine) {
    ajouter('ferie', null, ferieDepuisChaine, monthData?.overtime_ferie?.rate ?? TAUX_FERIE_PAR_DEFAUT)
  }

  return tranches
}

/**
 * Prix des tranches. PURE : aucune requête, aucun arrondi intermédiaire.
 *
 * Montant tranche = secondes / 3600 × taux horaire × (1 + taux majoration / 100).
 *
 * Exemple (Awa, 1 500 FCFA/h, férié de 8 h à +100 %) :
 *   8 × 1 500 × 2 = 24 000  — et non 12 000 comme aujourd'hui.
 */
export function valoriserTranches(tranches, hourlyRate) {
  const tauxHoraire = Number(hourlyRate)
  if (!Number.isFinite(tauxHoraire) || tauxHoraire <= 0) return []
  return (tranches || []).map(t => ({
    libelle: t.libelle,
    heures: Math.round((t.secondes / 3600) * 100) / 100,
    taux_percent: t.taux,
    taux_horaire_majore: Math.round(tauxHoraire * (1 + t.taux / 100) * 100) / 100,
    montant: Math.round((t.secondes / 3600) * tauxHoraire * (1 + t.taux / 100)),
  }))
}

async function calculateValorization(employeeId, enterpriseId, monthData, currency) {
  try {
    const { data: profile } = await supabase
      .from('employee_payroll_profiles')
      .select('hourly_rate')
      .eq('employee_id', employeeId)
      .eq('enterprise_id', enterpriseId)
      .maybeSingle()

    const hourlyRate = profile?.hourly_rate ? Number(profile.hourly_rate) : null
    if (!hourlyRate || !Number.isFinite(hourlyRate) || hourlyRate <= 0) return null

    //  ⚠️ A3 : les heures normales étaient relues depuis « 39h59 », qui perd
    //  les secondes. On préfère la valeur brute quand elle existe.
    const normalHours = Number.isFinite(monthData.normal_seconds)
      ? monthData.normal_seconds / 3600
      : parseDurationToHours(monthData.normal)
    const normalAmount = normalHours * hourlyRate

    const tranches = tranchesValorisation(monthData)
    const valorisees = valoriserTranches(tranches, hourlyRate)

    const bloc = (libelle) => {
      const lignes = valorisees.filter(v => v.libelle === libelle)
      if (!lignes.length) return null
      const secondes = (lignes || []).reduce((acc, l) => acc + Math.round(l.heures * 3600), 0)
      return {
        hours: formatDurationSeconds(secondes),
        rate: Math.round((lignes.reduce((a, l) => a + l.taux_horaire_majore, 0) / lignes.length) * 100) / 100,
        ratePercent: lignes.length === 1 ? lignes[0].taux_percent : null,
        amount: lignes.reduce((a, l) => a + l.montant, 0),
        lignes,
      }
    }

    const otNormal = bloc('normal')
    const otMajor = bloc('major')
    const otFerie = bloc('ferie')

    const totalSup = valorisees.reduce((acc, l) => acc + l.montant, 0)

    return {
      normal: {
        hours: monthData.normal,
        rate: hourlyRate,
        amount: Math.round(normalAmount),
      },
      overtime_normal: otNormal || {
        hours: monthData.overtime_normal?.hours || monthData.overtime_25,
        rate: hourlyRate * (1 + (monthData.overtime_normal?.rate ?? 25) / 100),
        ratePercent: monthData.overtime_normal?.rate ?? 25,
        amount: 0,
        lignes: [],
      },
      overtime_major: otMajor || {
        hours: monthData.overtime_major?.hours || monthData.overtime_50,
        rate: hourlyRate * (1 + (monthData.overtime_major?.rate ?? 50) / 100),
        ratePercent: monthData.overtime_major?.rate ?? 50,
        amount: 0,
        lignes: [],
      },
      //  🎌 Nouveau : le férié a sa ligne sur le bulletin.
      overtime_ferie: otFerie || {
        hours: '0h00',
        rate: hourlyRate,
        ratePercent: null,
        amount: 0,
        lignes: [],
      },
      total_gross: Math.round(normalAmount + totalSup),
      currency: currency || 'XAF',
    }
  } catch {
    return null
  }
}

// ═══════════════════════════════════════════════════════════
// ALERTES
// ═══════════════════════════════════════════════════════════

function generateAlerts({ today, month, year, hasPlan, seuils, feries }) {
  const alerts = []

  if (today?.openSessionsCount > 0) {
    //  Le plafond vient des seuils (12 h par défaut), plus d'un littéral
    //  « 14h » qui ne correspondait à aucune règle réelle (constat F1).
    const plafond = Number(seuils?.plafondInventionHeures)
    const borne = Number.isFinite(plafond) && plafond > 0 ? `${plafond}h max` : 'plafonné'
    alerts.push({ type: 'warning', message: `⚠ 1 session ouverte (auto-close ${borne})` })
  }

  if (month?.openSessionsCount > 0) {
    alerts.push({ type: 'warning', message: `${month.openSessionsCount} session(s) ouverte(s) sur la période (auto-close plafonné)` })
  }

  //  ⚠️ Fait établi ≠ estimation. Un mois dont une partie des heures vient
  //  d'une sortie PRÉSUMÉE doit le dire : sans ce message, 8 h badgées et 8 h
  //  inventées se lisent exactement pareil.
  const presumees = Number(month?.presumed_seconds) || 0
  if (presumees > 0) {
    const heures = Math.round((presumees / 3600) * 100) / 100
    alerts.push({
      type: 'info',
      message: `${heures} h de ce mois proviennent d’une sortie présumée (aucun badgeage) — `
        + 'à confirmer avant paie. Elles ne sont pas un fait établi.',
    })
  }

  if (month?.anomalies?.length > 0) {
    const plafonnees = month.anomalies.filter(a => a.type === 'session_plafonnee').length
    const detail = plafonnees > 0 ? ` dont ${plafonnees} session(s) plafonnée(s)` : ''
    alerts.push({
      type: 'warning',
      message: `${month.anomalies.length} pointage(s) réparé(s) automatiquement ce mois${detail} — à vérifier avant paie`,
    })
  }

  if (!hasPlan) {
    alerts.push({ type: 'info', message: 'Aucun planning configuré — attendu non calculé' })
  } else if (year?.delays?.count > 0) {
    alerts.push({ type: 'warning', message: `${year.delays.count} retard(s) cette année` })
  }

  const messageReposQuotidien = messageRepos(month?.repos_quotidien)
  if (messageReposQuotidien) {
    alerts.push({ type: 'warning', message: messageReposQuotidien })
  }

  const messageHebdo = messageDepassement(month?.plafond_hebdo)
  if (messageHebdo) {
    alerts.push({ type: 'warning', message: messageHebdo })
  }

  if (month?.rate !== null && month?.rate !== undefined) {
    //  F4 : les bornes 110 / 70 étaient écrites en dur ici. Elles viennent
    //  désormais des réglages, avec CES VALEURS POUR DÉFAUT — donc aucun
    //  comportement ne change tant que personne ne les modifie.
    const surcharge = Number(seuils?.surchargePourcent) || 110
    const sousUtilisation = Number(seuils?.sousUtilisationPourcent) || 70
    if (month.rate > surcharge) alerts.push({ type: 'warning', message: `Surcharge détectée : ${month.rate}% de la capacité` })
    if (month.rate < sousUtilisation && month.rate > 0) alerts.push({ type: 'warning', message: `Sous-utilisation : seulement ${month.rate}% de la capacité` })
    if (alerts.length === 0 && month.rate >= 90 && month.rate <= 105) alerts.push({ type: 'success', message: 'Performance optimale ce mois' })
  }

  //  🎌 Fériés : on ne peut pas « majorer » ce qu'on ne sait pas chiffrer.
  //  L'alerte dit exactement pourquoi, et n'invente pas de taux.
  if (feries) {
    const ligneDefaut = (feries.jours || []).find(j => j.niveau === 'defaut')
    if (ligneDefaut) {
      alerts.push({
        type: 'info',
        message: `Férié travaillé majoré au taux par défaut (${ligneDefaut.taux_percent ?? TAUX_FERIE_PAR_DEFAUT} %) — plancher ${feries.pays || 'pays inconnu'} non sourcé`,
      })
    }
    if (feries.avertissements?.includes('taux_sous_plancher')) {
      alerts.push({ type: 'warning', message: 'Taux férié de l’entreprise inférieur au plancher légal — vérifier avant paie' })
    }
    if (feries.avertissements?.includes('ferie_sortie_presumee')) {
      alerts.push({ type: 'warning', message: 'Férié avec sortie présumée : heures non majorées (à confirmer)' })
    }
    if (feries.zone_requise) {
      alerts.push({ type: 'warning', message: 'Pays à zones (canton) : le plancher férié ne peut pas être résolu sans la zone' })
    }
  }

  return alerts
}

// ═══════════════════════════════════════════════════════════
// ABSENCES
// ═══════════════════════════════════════════════════════════

function buildAbsenceDaySet(absences, startDateStr, endDateStr) {
  const set = new Set()
  if (!absences?.length) return set

  const startBound = new Date(`${startDateStr}T00:00:00`)
  const endBound = new Date(`${endDateStr}T00:00:00`)

  for (const abs of absences) {
    const absStart = new Date(`${abs.start_date}T00:00:00`)
    const absEnd = new Date(`${abs.end_date}T00:00:00`)

    const start = absStart > startBound ? absStart : startBound
    const end = absEnd < endBound ? absEnd : endBound
    if (end < start) continue

    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      set.add(toDateKeyLocal(d))
    }
  }

  return set
}

// ═══════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════

function getWeekPeriod(date) {
  const d = new Date(date)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  const monday = new Date(d.setDate(diff))
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)

  return {
    startDate: toDateKeyLocal(monday),
    endDate: toDateKeyLocal(sunday),
  }
}

function getMonthPeriod(date) {
  const d = new Date(date)
  const start = new Date(d.getFullYear(), d.getMonth(), 1)
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  return {
    startDate: toDateKeyLocal(start),
    endDate: toDateKeyLocal(end),
  }
}

function getYearPeriod(date) {
  const d = new Date(date)
  const start = new Date(d.getFullYear(), 0, 1)
  const end = new Date(d.getFullYear(), 11, 31)
  return {
    startDate: toDateKeyLocal(start),
    endDate: toDateKeyLocal(end),
  }
}

function toDateKeyLocal(date) {
  const d = new Date(date)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function listDaysInclusive(startDateStr, endDateStr) {
  const days = []
  const start = new Date(`${startDateStr}T00:00:00`)
  const end = new Date(`${endDateStr}T00:00:00`)
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    days.push(toDateKeyLocal(d))
  }
  return days
}

function makeEmptyDaySummary(dateStr) {
  return {
    date: dateStr,
    totalSeconds: 0,
    firstInISO: null,
    lastOutISO: null,
    validPairsCount: 0,
    openSessionsCount: 0,
    hasAutoCloseVirtual: false,
    hasAutoClosedOut: false,
    //  La part des secondes qui vient d'une ESTIMATION, pas d'un badgeage.
    //  Déclarée ici pour que l'agrégat du mois puisse la séparer sans deviner.
    totalSecondesPresumes: 0,
    entries: [],
    //  ⚠️ B — un pointage réparé sans trace est invisible à l'inspection.
    //  Chaque réparation laisse une ligne ici, au lieu d'un silence.
    anomalies: [],
  }
}

function formatDurationSeconds(seconds) {
  const s = Math.max(0, Math.round(seconds || 0))
  const hours = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  return `${hours}h${String(mins).padStart(2, '0')}`
}

function parseDurationToHours(durationStr) {
  if (!durationStr) return 0
  //  « 8h » (sans minutes) valait 0 avant : un zéro silencieux, exactement le
  //  genre de perte qu'on cherche à supprimer sur le chemin de l'argent.
  const match = String(durationStr).match(/(\d+)h(\d*)/)
  if (!match) return 0
  const heures = parseInt(match[1], 10) || 0
  const minutes = parseInt(match[2], 10) || 0
  return heures + minutes / 60
}

function formatDateShortFR(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
}

function formatMonthYearFR(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
}

function getPlanDayIndex(dateKey) {
  const d = new Date(`${dateKey}T00:00:00`)
  const js = d.getDay()
  return js === 0 ? 7 : js
}

function timeToMinutes(t) {
  const s = String(t).slice(0, 5)
  const [h, m] = s.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

// ═══════════════════════════════════════════════════════════════════════════
// 🌙 RÉSOLUTION D'UNE JOURNÉE DE POINTAGE (JOUR LOCAL + GARDE DE NUIT + ANTI-REBOND QR + AUTO-CLOSE)
// ═══════════════════════════════════════════════════════════════════════════
//  Le temps de pause n'est pas du travail : la déduction est portée par le
//  service des pauses (une seule règle, un seul endroit, testable).
import { minutesPausesDeductibles } from './pausesService'

export function resoudrePointagesJournee(rawAttendances, selectedDate, options = {}) {
  // Ce contrat explicite ne s'applique qu'au nouveau parcours : les anciens
  // appels conservent leurs règles historiques. L'appelant doit fournir les
  // lectures datées couvrant tous les badges et refuser une source inconnue.
  const versionne = options.jourTravailVersionne
  if (versionne && (!isValidTimezone(versionne.fuseau) || typeof versionne.resoudreEntree !== 'function' || options.enableAutoClose)) {
    throw new Error('Journée versionnée indisponible')
  }
  if (options.fuseauPointages && !isValidTimezone(options.fuseauPointages)) throw new Error('Fuseau des pointages indisponible')
  const fuseau = versionne?.fuseau || options.fuseauPointages
  const sorted = [...(rawAttendances || [])].sort(
    (a, b) => new Date(a.check_time) - new Date(b.check_time)
  )
  if (versionne) {
    let precedent = null
    for (const a of sorted) {
      const t = new Date(a?.check_time).getTime()
      if (!a?.check_time || !Number.isFinite(t) || t === precedent || !['in', 'out'].includes(a.check_type) ||
          a.anomalie != null || a.is_auto_closed || a.estimation_source_id != null || a.estimation_remplacee_le != null || estLigneHorsCalcul(a)) {
        throw new Error('Pointages versionnés indisponibles')
      }
      precedent = t
    }
  }
  //  ⚙️ Même contrat que le moteur SQL : les seuils viennent de la base.
  //  (Arbitrage n°2, faille 1 : la page Pointages ne passait AUCUN seuil ici —
  //  le réglage `appariement_heures = 20` écrit en base n'était jamais lu, et
  //  `resoudrePointagesJournee` ne consultait même pas `enterpriseCfg.seuils`.)
  const s = options.seuils || options.enterpriseCfg?.seuils || SEUILS_PAR_DEFAUT
  const APPARIEMENT_H = H(s, 'appariementHeures')
  const REBOND_S = H(s, 'seuilRebondSecondes')
  //  R2 — règle « garde de nuit » (arbitrage n°2) : sortie avant 06:00 le
  //  lendemain → fin de la garde ouverte la veille, dans la limite GARDE_MAX_H.
  const GARDE_MAX_H = H(s, 'gardeMaxHeures')
  const OUBLI_H = H(s, 'oubliSortieHeures')
  //  Garde-fou « date future » : un badge ne peut pas se trouver dans le futur
  //  (marge de 10 min pour la dérive des horloges de boîtier). Le bouton « J+1 »
  //  de ModifierPointage a déjà envoyé une sortie au lendemain par erreur :
  //  la journée s'était nouée sur un instant qui n'était pas encore arrivé.
  const TOLERANCE_FUTUR_MS = 10 * 60 * 1000
  const maintenantMs = options.referenceNow ? new Date(options.referenceNow).getTime() : Date.now()

  let openIn = null
  let lastOpenIn = null
  let openDay = null
  let lastClosedOut = null
  let lastClosedDay = null

  //  Arbitrage n°3 — états qui ne doivent jamais disparaître silencieusement :
  let totalSecondesPresumes = 0   // durées d'estimations (non payées tant que non validées)
  let nuitRattachee = null        // fin de garde de nuit tombée sur CE jour (A6)
  let estimationEcartee = null    // estimation qu'un admin a écartée sur cette journée
  const sortiesNonRetenues = []   // réelles, conservées à l’audit ; jamais supprimées
  const nonRattachees = []        // sorties réelles impossibles à rattacher (A4)
  const horsCalcul = []           // estimations écartées/remplacées (audit, jamais comptées)

  const attendancesDuJour = []
  const validPairs = []
  let totalSecondes = 0

  //  Sessions ouvertes jamais fermées, rangées par jour : un badge d'entrée
  //  postérieur ne les efface PLUS. Sans cette mémoire, une journée dont la
  //  sortie manque restait « en cours » à vie — et la case du planning
  //  clignotait sans fin — alors que la page Pointages, elle, applique la
  //  règle d'auto-clôture (voir plus bas).
  const sessionsOuvertesAbandonnees = new Map()

  for (const [indexAtt, att] of sorted.entries()) {
    const attTime = new Date(att.check_time)
    const attDateStr = jourLocal(att.check_time, fuseau) || att.check_time.split('T')[0]
    const attMinutes = minutesDepuisMinuit(att.check_time, fuseau)

    // ── LIGNE HORS CALCUL (estimation ÉCARTÉE ou REMPLACÉE) ──────────────
    //  Ces lignes restent en base pour l'audit et la mesure d'erreur, mais ce
    //  ne sont pas des badges : jamais appariées, jamais comptées. (Cas Mercia
    //  16/10 : une estimation écartée continuait de gonfler la journée.)
    if (estLigneHorsCalcul(att)) {
      horsCalcul.push(att)
      if (estEstimationEcartee(att)) {
        estimationEcartee = estimationEcartee || {
          heure: att.check_time,
          sourceId: att.estimation_source_id || null,
        }
      }
      if (attDateStr === selectedDate) {
        attendancesDuJour.push(att)
      }
      continue
    }

    // ── GARDE-FOU « DATE FUTURE » ────────────────────────────────────────
    //  Un pointage ne peut pas se trouver dans le futur. On l'affiche (pour que
    //  l'admin le voie et le corrige via Modifier) mais on ne l'apparie jamais :
    //  sinon la journée se noue sur un instant qui n'est pas encore arrivé
    //  (cas Hippo 16/10 : entrée 10:57 appariée à une sortie « datée » du 17 →
    //  14h15 de service inventées + 2 fausses alertes).
    if (attTime.getTime() > maintenantMs + (versionne ? 0 : TOLERANCE_FUTUR_MS)) {
      if (versionne) throw new Error('Pointages versionnés indisponibles')
      if (attDateStr === selectedDate) {
        attendancesDuJour.push({ ...att, __futur: true })
      }
      continue
    }

    if (att.check_type === 'in') {
      let jourEntree = attDateStr
      if (versionne) {
        const resolution = versionne.resoudreEntree(att.check_time)
        const dateJour = /^\d{4}-\d{2}-\d{2}$/.test(resolution?.jour || '') ? new Date(`${resolution.jour}T00:00:00Z`) : null
        if (resolution?.etat !== 'connu' || !dateJour || !Number.isFinite(dateJour.getTime()) || dateJour.toISOString().slice(0, 10) !== resolution.jour) {
          throw new Error('Journée versionnée indisponible')
        }
        jourEntree = resolution.jour
      }
      if (openIn) {
        const diffHoursFromOpen = (attTime - new Date(openIn.check_time)) / (1000 * 60 * 60)
        const continuation = !versionne && options.continuationNuitCase && attDateStr > openDay && diffHoursFromOpen >= 0 && diffHoursFromOpen <= APPARIEMENT_H
          ? options.continuationNuitCase({ jourOrigine:openDay, dateEntree:attDateStr, instant:att.check_time }) : null
        const isConsecutiveInSameShift =
          diffHoursFromOpen >= 0 &&
          diffHoursFromOpen <= APPARIEMENT_H &&
          (versionne ? (jourEntree === openDay || attMinutes < 360)
            : (attDateStr === openDay || (attDateStr > openDay && (options.continuationNuitCase ? continuation : attMinutes < 360))))

        if (isConsecutiveInSameShift) {
          lastOpenIn = att
          if (openDay === selectedDate) {
            attendancesDuJour.push(att)
          }
          continue
        }
        if (versionne) throw new Error('Pointages versionnés indisponibles')
      }

      if (!versionne && !openIn && lastClosedOut && lastClosedDay && attDateStr > lastClosedDay) {
        const diffSinceLastOut = (attTime - new Date(lastClosedOut.check_time)) / (1000 * 60 * 60)
        const dansFenetre = diffSinceLastOut >= 0 && diffSinceLastOut < 8
        const continuation = dansFenetre && (options.continuationNuitCase
          ? options.continuationNuitCase({ jourOrigine:lastClosedDay, dateEntree:attDateStr, instant:att.check_time })
          : lastClosedDay === selectedDate && attMinutes < 360)
        if (continuation) {
          openIn = att
          lastOpenIn = att
          openDay = lastClosedDay
          if (openDay === selectedDate) attendancesDuJour.push(att)
          continue
        }
      }

      // Une paire entièrement antérieure au jour affiché, suivie d'aucune
      // reprise dans les 8 h, ne peut influencer ce jour par continuation.
      // Son origine reste inconnue : on ne l'attribue pas sur cette preuve.
      if (!versionne && !openIn && options.entreeIsoleeNuitCase) {
        const suivant = sorted[indexAtt + 1]
        const ecart = suivant ? (new Date(suivant.check_time) - attTime) / 1000 : NaN
        const reprise = sorted.slice(indexAtt + 2).find(a => a.check_type === 'in' && !estLigneHorsCalcul(a))
        const termineeSansEffet = attDateStr < selectedDate && suivant?.check_type === 'out' &&
          !estLigneHorsCalcul(suivant) && jourLocal(suivant.check_time, fuseau) === attDateStr &&
          ecart >= REBOND_S && ecart <= APPARIEMENT_H * 3600 &&
          (!reprise || new Date(reprise.check_time) - new Date(suivant.check_time) >= 8 * 3600000)
        options.entreeIsoleeNuitCase({ dateEntree:attDateStr, instant:att.check_time, termineeSansEffet })
      }

      //  Avant d'écraser une session restée ouverte, on la met de côté pour
      //  SON jour : la règle d'auto-clôture pourra la fermer (sortie manquante)
      //  au lieu de la laisser « en cours » indéfiniment.
      if (openIn && openDay && openDay !== jourEntree && !sessionsOuvertesAbandonnees.has(openDay)) {
        sessionsOuvertesAbandonnees.set(openDay, openIn)
      }

      openIn = att
      lastOpenIn = att
      openDay = jourEntree
      if (openDay === selectedDate) {
        attendancesDuJour.push(att)
      }
    } else if (att.check_type === 'out') {
      if (openIn) {
        const diffSecondsFromFirst = (attTime - new Date(openIn.check_time)) / 1000
        const diffFromFirst = diffSecondsFromFirst / 3600
        const diffFromLast = lastOpenIn
          ? (attTime - new Date(lastOpenIn.check_time)) / (1000 * 60 * 60)
          : diffFromFirst

        // Anti-rebond QR Code (< 60s) : un OUT enregistré à moins de 60s de l'IN (ex: 06:32:20 -> 06:32:32)
        // est un double scan accidentel. On le conserve dans attendancesDuJour pour l'audit/modal Modifier,
        // mais il ne ferme PAS la session ouverte !
        if (diffSecondsFromFirst >= 0 && diffSecondsFromFirst < REBOND_S && (versionne || (!att.is_auto_closed && !att.modifie_le))) {
          if (openDay === selectedDate) {
            attendancesDuJour.push(att)
            sortiesNonRetenues.push({ id: att.id, check_time: att.check_time, entry_id: openIn.id, ecartSecondes: diffSecondsFromFirst, seuilSecondes: REBOND_S, raison: 'anti_rebond' })
          }
          continue
        }

        //  R1 : tolérance d'appariement normale. R2 (arbitrage n°2) : une sortie
        //  avant 06:00 dans les GARDE_MAX_H après une entrée ouverte est la fin
        //  de la garde de la veille — deux VRAIS badges ne se perdent plus.
        const matchedIn = versionne
          ? (diffFromFirst > 0 && diffFromFirst <= APPARIEMENT_H ? openIn : null)
          : diffFromFirst >= 0 && diffFromFirst <= APPARIEMENT_H
            ? openIn
            : diffFromLast >= 0 && diffFromLast <= APPARIEMENT_H
              ? lastOpenIn
              : attMinutes < 360 && diffFromFirst > APPARIEMENT_H && diffFromFirst <= GARDE_MAX_H
                ? openIn
                : attMinutes < 360 && diffFromLast > APPARIEMENT_H && diffFromLast <= GARDE_MAX_H
                  ? lastOpenIn
                  : null

        if (matchedIn) {
          const payable = !att.is_auto_closed || !!att.estimation_validee_le
          if (openDay === selectedDate) {
            attendancesDuJour.push(att)
            const duree = calculerDureeSecondes(matchedIn.check_time, att.check_time)
            //  Une estimation non validée ne gonfle JAMAIS la durée travaillée
            //  (décision « on invente, on marque, on n'encaisse pas ») : elle
            //  est comptée à part, en attendant la décision humaine.
            if (payable) totalSecondes += duree
            else totalSecondesPresumes += duree
            validPairs.push({ in: matchedIn, out: att })
          } else if (attDateStr === selectedDate && openDay && openDay < selectedDate) {
            //  A6 — la garde de la veille s'est terminée dans la nuit de CE jour :
            //  l'écran affichera « Fin de garde de nuit » au lieu de « Absent ».
            if (options.continuationNuitCase && nuitRattachee && nuitRattachee.jourOrigine !== openDay) {
              throw new Error('Pointages nocturnes ambigus : plusieurs journées d’origine')
            }
            nuitRattachee = {
              heure: att.check_time,
              jourOrigine: openDay,
              dureeSecondes: calculerDureeSecondes(matchedIn.check_time, att.check_time) +
                (options.continuationNuitCase && nuitRattachee?.jourOrigine === openDay ? nuitRattachee.dureeSecondes : 0),
            }
          }
          lastClosedOut = att
          lastClosedDay = openDay
          openIn = null
          lastOpenIn = null
          openDay = null
          continue
        } else {
          // Les moteurs historiques ne réparent pas de la même manière une
          // sortie trop lointaine. En mode versionné, ne pas afficher un total
          // prétendument commun avant résolution explicite de ce cas.
          if (versionne) throw new Error('Pointages versionnés indisponibles')
          //  A4 — NE JAMAIS effacer la session ouverte ici (arbitrage n°2,
          //  faille 4). Avant, ce bloc vidait `openIn` : la journée n'était ni
          //  fermée par le badge ni par l'estimation → « 0 sec » à vie. La
          //  sortie devient « non rattachée » (visible, corrigeable en 1 clic)
          //  et la session reste ouverte pour l'auto-clôture/estimation.
          nonRattachees.push(att)
          if (attDateStr === selectedDate) {
            attendancesDuJour.push({ ...att, __nonRattachee: true })
          }
          continue
        }
      }

      if (versionne) throw new Error('Pointages versionnés indisponibles')
      if (lastClosedOut && (attTime - new Date(lastClosedOut.check_time)) / (1000 * 60 * 60) <= 4 && attMinutes < 360) {
        if (lastClosedDay === selectedDate) {
          attendancesDuJour.push(att)
        }
      } else if (attDateStr === selectedDate) {
        attendancesDuJour.push(att)
      }
    }
  }

  //  La session ouverte de `selectedDate` : soit celle qui l'est encore, soit
  //  celle qu'un badge d'entrée d'un jour postérieur a écrasée (mise de côté
  //  plus haut). Même règle que la page Pointages dans les deux cas.
  const openInDuJour =
    openIn && openDay === selectedDate ? openIn : sessionsOuvertesAbandonnees.get(selectedDate) || null
  let openInDuJourFermee = false

  // Gestion des sessions restées ouvertes sur `selectedDate` (Oubli de dépointage vs Session en cours)
  if (openInDuJour && options?.enableAutoClose) {
    const now = options.referenceNow ? new Date(options.referenceNow) : new Date()
    const nowDayStr = jourLocal(now, fuseau) || now.toISOString().split('T')[0]
    const inDate = new Date(openInDuJour.check_time)
    const elapsedHours = (now - inDate) / (1000 * 60 * 60)
    const inMinutes = minutesDepuisMinuit(openInDuJour.check_time, fuseau)

    // Oubli de dépointage avéré :
    // - soit plus de `oubliSortieHeures` se sont écoulées sans sortie (jour ou nuit),
    // - soit la journée est passée (selectedDate < nowDayStr) et l'entrée était un service de jour (< 16:00).
    // (Si l'employé est entré à 22:00 la veille et qu'il est 02:00 du matin, elapsed < oubli et inMinutes >= 960 :
    //  sa garde de nuit est toujours en cours, on ne la coupe pas !)
    const estOubliSortie =
      elapsedHours >= OUBLI_H || (selectedDate < nowDayStr && inMinutes < 960 && elapsedHours >= 4)

    //  Ne JAMAIS ré-inventer une sortie sur une session dont l'estimation a déjà
    //  été ÉCARTÉE par un admin : il a dit « cette heure est fausse ». On montre
    //  la journée comme non fermée, on ne redevine pas à l'identique.
    const estimationDejaTraitee = horsCalcul.some(
      (a) => (a.estimation_source_id && a.estimation_source_id === openInDuJour.id) ||
        (!a.estimation_source_id && estEstimationEcartee(a) && a.check_type === 'out')
    )

    if (estOubliSortie && !estimationDejaTraitee) {
      const resolvedPlan =
        options.plan ||
        resolvePlanForExpected(options.employeeSchedule || null, options.defaultSchedule || null)

      const virtualOutDate = calculerSortieAutoClose(openInDuJour, {
        plan: resolvedPlan,
        enterpriseCfg: options.enterpriseCfg || null,
        referenceNow: now,
      })

      if (virtualOutDate > inDate) {
        const virtualOut = {
          id: `virtual-out-${openInDuJour.id}`,
          estimation_niveau: virtualOutDate.autoCloseNiveau,
          employee_id: openInDuJour.employee_id,
          enterprise_id: openInDuJour.enterprise_id,
          check_time: virtualOutDate.toISOString(),
          check_type: 'out',
          is_auto_closed: true,
          __virtual: true,
        }
        //  Durée INVENTÉE = jamais dans le total « travaillé » (décision §4.1) :
        //  comptée dans `totalSecondesPresumes`, affichée à part, non payée.
        totalSecondesPresumes += calculerDureeSecondes(openInDuJour.check_time, virtualOut.check_time)
        validPairs.push({ in: openInDuJour, out: virtualOut })
        openInDuJourFermee = true
        //  On ne vide l'état courant que s'il s'agit de la session en cours :
        //  une session écrasée n'a jamais été dans `openIn` à ce stade.
        if (openIn === openInDuJour) {
          openIn = null
          lastOpenIn = null
          openDay = null
        }
      }
    }
  }

  //  La session du jour est encore ouverte si aucun badge et aucune
  //  auto-clôture ne l'ont fermée — y compris une session écrasée pour
  //  laquelle l'auto-clôture n'a pas (encore) pu s'appliquer.
  const sessionDuJourOuverte =
    (openIn && openDay === selectedDate) || Boolean(openInDuJour && !openInDuJourFermee)

  let firstIn = validPairs.length > 0 ? validPairs[0].in : null
  // Si une nouvelle session est actuellement ouverte sur selectedDate (openIn non clôturé),
  // l'employé est actuellement en service : lastOut reste null (--:--:--) au lieu d'afficher une sortie passée.
  let lastOut =
    sessionDuJourOuverte
      ? null
      : validPairs.length > 0
        ? validPairs[validPairs.length - 1].out
        : null

  if (!firstIn && openIn && openDay === selectedDate) {
    firstIn = openIn
  }
  if (!firstIn) {
    firstIn = attendancesDuJour.find(a => a.check_type === 'in') || null
  }

  // ── PAUSES : ce qui a été pris n'est pas du travail ─────────────────────
  //  Avant, le temps de pause pointé depuis l'application (bouton Pause, sans
  //  badge de sortie) restait compté comme travaillé : un employé qui prenait
  //  90 min au lieu des 60 prévues était payé pour les 30 min de trop. La
  //  déduction se fait ICI, donc elle profite au temps travaillé affiché, aux
  //  heures supplémentaires et aux exports.
  //  Une pause déjà matérialisée par un badge Sortie → Entrée n'est pas
  //  redéduite : l'intervalle ne compte déjà pas comme travaillé.
  const deduction = minutesPausesDeductibles(options.pauses || [], sorted, {
    toleranceMinutes: options.tolerancePauseMinutes ?? 5,
  })
  const pauseDeduitesSecondes = Math.max(0, deduction.minutes) * 60
  const totalSecondesNet = Math.max(0, totalSecondes - pauseDeduitesSecondes)

  return {
    attendances: attendancesDuJour,
    validPairs,
    totalSecondes: totalSecondesNet,
    totalSecondesBrut: totalSecondes,
    pauseDeduitesSecondes,
    pausesDeductibles: deduction.retenues,
    totalSecondesPresumes,
    nuitRattachee,
    estimationEcartee,
    nonRattachees,
    sortiesNonRetenues,
    firstIn,
    lastOut,
  }
}

export function compterRetardsDuJour(
  retardEntries = [],
  employeeSchedulesData = [],
  defaultSchedulesData = [],
  todayStr = null
) {
  const empSchedulesMap = {}
  ;[...(employeeSchedulesData || [])].filter(Boolean).sort(parDateEffetDecroissante).forEach(es => {
    if (es.employee_id && es.is_active !== false && grilleValableLe(es, todayStr) && !empSchedulesMap[es.employee_id]) {
      empSchedulesMap[es.employee_id] = es
    }
  })

  const defaultByEnterprise = {}
  ;[...(defaultSchedulesData || [])].filter(Boolean).sort(parDateEffetDecroissante).forEach(ws => {
    if (ws.enterprise_id && ws.is_active !== false && grilleValableLe(ws, todayStr) && !defaultByEnterprise[ws.enterprise_id]) {
      defaultByEnterprise[ws.enterprise_id] = ws
    }
  })

  const grouped = new Map()
  for (const att of retardEntries || []) {
    if (!att?.employee_id || att.check_type !== 'in') continue
    const key = `${att.enterprise_id}:${att.employee_id}`
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key).push(att)
  }
  let count = 0
  for (const entries of grouped.values()) {
    const att = entries[0]
    const perso = empSchedulesMap[att.employee_id]
    const defaultSchedule = defaultByEnterprise[att.enterprise_id] || null
    const resolved = resolveScheduleLikeRetards(
      perso && (!todayStr || grilleValableLe(perso, todayStr)) ? perso : null,
      defaultSchedule && (!todayStr || grilleValableLe(defaultSchedule, todayStr)) ? defaultSchedule : null,
    )
    const result = computeRetardsAlignedRetardsJSX({
      attendances: entries,
      scheduleResolved: resolved,
      startDate: todayStr || '0000-01-01',
      endDate: todayStr || '9999-12-31',
    })
    if (result.count > 0) count += 1
  }

  return count
}

// ═══════════════════════════════════════════════════════════════════════════
// 🧪 EXPORTS POUR TESTS UNITAIRES (VD-15 — Gardien des fondations)
// ═══════════════════════════════════════════════════════════════════════════
// POURQUOI : La règle 4.4 de la Roadmap technique v1.1 et la règle 5.2 n°2
// du Cap CEO v2.1 imposent de couvrir à ≥ 80 % toutes les branches de calcul
// (chevauchement de nuit, bascule, jour férié, pause, heures sup et
// majorations, grilles horaires multi-versions) sans dépendre de la base de
// production.
export const __internal = {
  buildDaySummariesStrict,
  loadOvertimeContext,
  chargerReglesAlerte,
  seuilsAlerteHebdo,
  fenetreDeLecture,
  //  🧭 La liste des lundis interrogés : elle doit couvrir TOUTES les semaines
  //  de la fenêtre, dernier lundi compris. Exportée pour être figée par un test
  //  qui tourne dans le fuseau de l'entreprise (Africa/Porto-Novo) — le défaut
  //  corrigé ne se reproduisait qu'en UTC+1.
  lundisDeLaPeriode,
  computeDayStrict,
  computeVirtualAutoCloseOut,
  calculerSortieAutoClose,
  minutesDeBascule,
  cleJourDeTravail,
  grilleValableLe,
  choisirGrilleParDefaut,
  construirePlanningsParJour,
  loadPlanningsDeLaPeriode,
  computeExpectedForRange,
  computeExpectedForDay,
  resolvePlanForExpected,
  computeRetardsAlignedRetardsJSX,
  resolveScheduleLikeRetards,
  buildAbsenceDaySet,
  formatDurationSeconds,
  parseDurationToHours,
  getPlanDayIndex,
  timeToMinutes,
  resoudrePointagesJournee,
  compterRetardsDuJour,
  //  🎌 Fériés : résolution de la majoration et valorisation par tranche.
  resoudreFerieDuJour,
  generateAlerts,
  //  💰 Testé de bout en bout (constat A0 : zéro test sur l'argent).
  calculateValorization,
}
