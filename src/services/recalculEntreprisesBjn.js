import { elementsPaieHistoriques, photographierElementsPaie } from '../lib/elementsPaieHistorique'
import { correctionsTempsHistoriques } from '../lib/variablesPaieTemps'
import { profilAvecRemunerationHistorique } from '../lib/remunerationHistorique'
import { diagnostiquerPointagesCnss } from '../lib/diagnosticPointagesCnss'
import { qualifierGainsConnusCnss } from '../lib/ventilationCnss'
import { qualiteSourcesCnss } from '../lib/qualiteSourcesCnss'
// src/services/recalculEntreprisesBjn.js
// ═══════════════════════════════════════════════════════════════════════════
//  LE RECALCUL DES ENTREPRISES BÉNINOISES — TOUTES LES PÉRIODES POSSIBLES
// ═══════════════════════════════════════════════════════════════════════════
//
//  DÉCISION DU FONDATEUR (24/10/2026) : « il s'agit de la branche bénin donc
//  concerne que les entreprises enregistrées au Bénin dans En-Check. Toutes
//  les périodes possibles. »
//
//  ⚠️ « TOUTES LES PÉRIODES POSSIBLES » NE VEUT PAS DIRE « TOUS LES JOURS ».
//     Il n'existe pas de bulletin pour le 3 février : il en existe un pour
//     février. Le périmètre est donc l'ensemble des PÉRIODES DE PAIE DÉJÀ
//     REMISES, lues en base. Recalculler des périodes qui n'ont jamais eu de
//     bulletin créerait des documents que personne n'a demandés.
//
//  ───────────────────────────────────────────────────────────────────────────
//  ⚠️ CE MODULE NE CALCULE PAS LA PAIE. IL N'EN EXISTE QU'UNE.
//  ───────────────────────────────────────────────────────────────────────────
//     Le calcul vit dans `payrollService.buildPayrollSlip`, et nulle part
//     ailleurs. Ce module :
//       ① lit les périodes réellement remises pour les entreprises BJ ;
//       ② appelle le MÊME chemin que la page Fiches de paie ;
//       ③ compare avec ce qui a été payé (`recalculPays.preparerRecalcul`) ;
//       ④ écrit via `rectifierBulletin` (`recalculPays.appliquerRecalcul`).
//
//     ⚠️ Une deuxième implémentation de la paie divergerait de la première au
//        premier correctif. C'est la façon la plus sûre de produire des
//        rectifications fausses tout en ayant l'air de fonctionner.
//
//  ───────────────────────────────────────────────────────────────────────────
//  ⚠️ CE QUI N'EST PAS RECALCULÉ, ET POURQUOI
//  ───────────────────────────────────────────────────────────────────────────
//     · Les bulletins déjà RECTIFIÉS (`is_rectification`, ou `est_vivant`
//       faux) : ils ont déjà été repris. Les reprendre empilerait les
//       corrections sur les corrections.
//     · Les entreprises dont le pays n'est pas EXACTEMENT `BJ`.
//     · Les périodes où le calcul échoue : l'échec est COMPTÉ et RENDU, jamais
//       avalé — un lot à moitié traité qui se présente comme complet est pire
//       qu'un lot qui échoue franchement.

import { db } from '../lib/db'
import PayrollService from './payrollService'
import { tauxPourPeriode } from './tauxHeuresComplementairesService'
import { heuresHebdomadairesDepuisMensuel } from '../lib/contratTravail'
import { perimetrePays, appliquerRecalcul } from './recalculPays'
import { rectifierBulletin } from './rectificationBulletins'

/**
 * Les périodes de paie réellement remises, par entreprise béninoise.
 *
 * @param {Array<string>} entrepriseIds
 * @returns {Promise<Map<string, Array<{debut: string, fin: string}>>>}
 */
export async function lirePeriodesRemises(entrepriseIds = []) {
  const map = new Map()
  if (!entrepriseIds.length) return map

  const { data, error } = await db()
    .from('employee_payslips')
    .select('enterprise_id, period_start, period_end')
    .in('enterprise_id', entrepriseIds)
    .eq('est_vivant', true)
    .or('is_deleted.is.null,is_deleted.eq.false')

  if (error) throw new Error(`Périodes illisibles : ${error.message}`)

  //  ⚠️ On dédoublonne (période × entreprise) : une entreprise de 40 salariés
  //     rend 40 lignes identiques par mois. Sans dédoublonnage, on recalculerait
  //     40 fois la même période — et le premier passage créerait déjà les
  //     rectifications du second.
  for (const l of data || []) {
    if (!l.enterprise_id || !l.period_start || !l.period_end) continue
    const liste = map.get(l.enterprise_id) || []
    if (!liste.some((p) => p.debut === l.period_start && p.fin === l.period_end)) {
      liste.push({ debut: l.period_start, fin: l.period_end })
    }
    map.set(l.enterprise_id, liste)
  }

  //  Ordre chronologique : un rapport se lit du plus ancien au plus récent.
  for (const [id, liste] of map) {
    liste.sort((a, b) => (a.debut < b.debut ? -1 : a.debut > b.debut ? 1 : 0))
    map.set(id, liste)
  }
  return map
}

/**
 * Recalcule UNE période d'UNE entreprise, sous forme de lignes comparables.
 *
 * ⚠️ C'est le chemin de la page Fiches de paie, à l'identique. Si un jour
 *    l'écran change de calcul, le recalcul le suivra — et inversement. C'est
 *    exactement ce qu'on veut : un seul calcul, deux usages.
 */
export async function recalculerPeriode(enterpriseId, periodStart, periodEnd, { originaux = new Map() } = {}) {
  const settings = await PayrollService.getPayrollSettings(enterpriseId)
  const sourceData = await PayrollService.loadPayrollSourceData(enterpriseId, periodStart, periodEnd)
  const importedMap = settings.use_imported_variables
    ? await PayrollService.getImportedVariablesMap(enterpriseId, periodStart, periodEnd, { strict: true })
    : new Map()
  const profiles = await PayrollService.getEmployeePayrollProfiles(enterpriseId)

  /*  ⚖️ ROUND 192 — LE TAUX, LU UNE FOIS POUR TOUTE LA PÉRIODE.
      ⚠️ Même lecture que la page Fiches de paie (`tauxPourPeriode`), pour
         que les deux chemins appliquent le même taux au même mois. */
  let tauxHeuresComplementaires = null
  try {
    /*  ⚠️ MÊME DÉFAUT QUE DANS `FichesPaie.jsx`, ET C'ÉTAIT LE PIRE ENDROIT POUR
        LE COMMETTRE. Le paramètre de cette fonction s'écrit à l'anglaise
        (`enterpriseId`), la clé attendue par `tauxPourPeriode` à la française
        (`entrepriseId`). Le shorthand `{ entrepriseId }` cherchait donc une
        variable qui n'existe pas : c'était un `ReferenceError` AVALÉ par le
        `try/catch` juste en dessous, qui se contentait d'un
        « Taux illisible — aucune valorisation ».
        ⚠️ Le recalcul aurait donc payé ZÉRO heure complémentaire, en silence,
        sur des bulletins de rectification — alors que la paie ordinaire les
        paie. Deux bulletins, deux vérités, sur le même salarié et le même
        mois : exactement le défaut que ce module existe pour éviter.
        Un `try/catch` autour d'une faute de frappe ne protège de rien : il la
        rend invisible. */
    const lu = await tauxPourPeriode({ entrepriseId: enterpriseId, debut: periodStart, fin: periodEnd })
    if (lu.ok) tauxHeuresComplementaires = lu.taux || null
  } catch (errTaux) {
    console.warn('Taux des heures complémentaires illisible — aucune valorisation.', errTaux)
  }

  const lignes = []
  const echecs = []

  for (const emp of sourceData.employees || []) {
    try {
      const profilObserve = (profiles || []).find((p) => p.employee_id === emp.id)
      if (!profilObserve) throw new Error('Profil de paie à compléter.')
      const profile = profilAvecRemunerationHistorique(emp, profilObserve, originaux.get(emp.id))

      /*  ⚖️ ROUND 192 — LE RECALCUL PAIE COMME LA PAIE.
          ⚠️ Ce chemin produit de vrais bulletins (rectification d'un mois
             déjà remis). S'il ne recevait pas la durée contractuelle et le
             taux, il paierait ZÉRO heure complémentaire là où la paie
             ordinaire les paie — deux bulletins, deux vérités, sur le même
             salarié et le même mois. C'est exactement le défaut que le round
             178 avait corrigé pour le pays.
          ⚠️ Le taux est lu une fois pour l'entreprise, avant la boucle. */
      const enCheckData = PayrollService.getEmployeeEnCheckData(
        emp, sourceData.attendances, sourceData.absences, sourceData.overtimeSettings,
        sourceData.schedules, sourceData.holidaySet, sourceData.holidayMap,
        periodStart, periodEnd,
        {
          countryCode: sourceData.countryCode,
          seuils: sourceData.seuilsPointage || null,
          //  ⚠️ La colonne est MENSUELLE en base : la convertir, jamais la
          //     passer telle quelle (86,67 h/mois ne sont pas 86,67 h/semaine).
          heuresContractuelles: heuresHebdomadairesDepuisMensuel(
            profile?.contract_hours_per_month,
          ),
          tauxHeuresComplementaires,
        },
      )

      const [recurringAllowances, recurringDeductions, pBonuses, pDeductions] = await Promise.all([
        PayrollService.getActiveAllowancesForPeriod(enterpriseId, emp.id, periodStart, periodEnd, { strict: true }),
        PayrollService.getActiveDeductionsForPeriod(enterpriseId, emp.id, periodStart, periodEnd, { strict: true }),
        PayrollService.getPayrollBonuses(enterpriseId, periodStart, periodEnd, emp.id, { strict: true }),
        PayrollService.getPayrollDeductions(enterpriseId, periodStart, periodEnd, emp.id, { strict: true }),
      ])

      const historiques = elementsPaieHistoriques(originaux.get(emp.id))
      const elements = historiques || { recurringAllowances, periodBonuses: pBonuses, recurringDeductions, periodDeductions: pDeductions }
      const slip = await PayrollService.buildPayrollSlip({
        employee: emp, profile, settings, enCheckData,
        correctionsTemps: correctionsTempsHistoriques(originaux.get(emp.id)),
        importedData: importedMap.get(emp.id) || {},
        periodStart, periodEnd,
        overtimeSettings: sourceData.overtimeSettings,
        ...elements,
      })

      if (!slip || slip.impot_a_verifier || slip.taxation?.impot_a_verifier) throw new Error('Contrôle fiscal à vérifier avant rectification.')
      slip.earnings = qualifierGainsConnusCnss(slip.earnings, sourceData.countryCode)
      slip.sources = { ...slip.sources, cnss_qualite: qualiteSourcesCnss({
        pointages: sourceData.lecturePointagesCnss, profilObserve: Boolean(profilObserve),
        diagnosticPointages: sourceData.countryCode === 'BJ' ? diagnostiquerPointagesCnss({
          attendances: sourceData.lecturePointagesCnss === 'reussie' ? sourceData.attendances : null,
          employeeId: emp.id, seuils: sourceData.seuilsPointage,
        }) : null,
      }) }
      if (historiques) slip.elementsPaieSnapshot = photographierElementsPaie(historiques)
      else slip.elementsPaieHistoriqueNonEtabli = true
      lignes.push({ employee: emp, slip })
    } catch (e) {
      //  ⚠️ Un salarié qui échoue n'empêche pas les autres — mais il sort du
      //     lot avec sa raison. Le compter, c'est pouvoir le reprendre.
      echecs.push({ employeeId: emp.id, nom: `${emp.last_name || ''} ${emp.first_name || ''}`.trim(), erreur: e?.message || String(e) })
    }
  }

  return { lignes, echecs, settings, sourceData }
}

/**
 * Prépare le recalcul de TOUTES les périodes d'UNE entreprise.
 *
 * ⚠️ Rend des lignes SANS écrire. La décision d'écrire est celle de
 *    `appliquerRecalcul`, qui exige le drapeau de régularisation.
 *
 * @param {string} enterpriseId
 * @param {object} [options]
 * @param {Function} [options.journal] appelé après chaque période traitée
 */
export async function preparerEntreprise(enterpriseId, { journal = null, periodes = null } = {}) {
  const aTraiter = periodes || (await lirePeriodesRemises([enterpriseId])).get(enterpriseId) || []
  const lignes = []
  const echecs = []
  const periodesTraitees = []

  for (const p of aTraiter) {
    // Lire d'abord les originaux : un recalcul de période sans photographie
    // historique ne doit jamais utiliser implicitement le salaire actuel.
    const { data: remis, error } = await db()
      .from('employee_payslips')
      .select('id, employee_id, gross_salary, net_salary, overtime_hours, est_vivant, is_rectification, is_deleted, status, slip_number, currency, details')
      .eq('enterprise_id', enterpriseId)
      .eq('period_start', p.debut)
      .eq('period_end', p.fin)
      .eq('est_vivant', true)
    if (error) {
      echecs.push({ periode: p, erreur: `Bulletins illisibles : ${error.message}` })
      continue
    }
    const parEmploye = new Map()
    const ambigus = new Set()
    for (const bulletin of remis || []) {
      if (parEmploye.has(bulletin.employee_id)) ambigus.add(bulletin.employee_id)
      else parEmploye.set(bulletin.employee_id, bulletin)
    }
    for (const id of ambigus) parEmploye.delete(id)
    for (const [id, bulletin] of parEmploye) {
      if (bulletin.is_rectification !== false || bulletin.is_deleted !== false || bulletin.status !== 'sent') parEmploye.delete(id)
    }
    let resultat
    try {
      resultat = await recalculerPeriode(enterpriseId, p.debut, p.fin, { originaux: parEmploye })
    } catch (e) {
      echecs.push({ periode: p, erreur: e?.message || String(e) })
      if (journal) journal({ enterpriseId, periode: p, echec: true })
      continue
    }
    echecs.push(...resultat.echecs.map((e) => ({ periode: p, ...e })))
    periodesTraitees.push(p)

    for (const { employee, slip } of resultat.lignes) {
      const original = parEmploye.get(employee.id)
      //  ⚠️ Pas de bulletin remis pour ce salarié sur cette période : il n'y a
      //     rien à rectifier. Créer un bulletin « de rattrapage » ici serait
      //     une paie rétroactive que personne n'a demandée.
      if (!original) continue

      lignes.push({
        bulletinId: original.id,
        employeeId: employee.id,
        employeeNom: `${employee.last_name || ''} ${employee.first_name || ''}`.trim() || employee.matricule || employee.id,
        periode: p.debut,
        periodEnd: p.fin,
        slipNumber: original.slip_number || null,
        //  ⚠️ L'ORIGINAL ENTIER voyage avec la ligne : `construireChamps` en
        //     tire l'en-tête, les signatures, la devise et la mention légale.
        //     Sans ça, la rectification « réussirait » en produisant un
        //     document amputé.
        originalComplet: original,
        avant: {
          brut: original.gross_salary,
          net: original.net_salary,
          heuresSupp: original.overtime_hours || 0,
        },
        apres: {
          brut: slip.grossSalary,
          net: slip.netSalary,
          heuresSupp: (slip.sources?.encheck?.totalOvertimeAllMinutes || 0) / 60,
        },
        //  ⚠️ LE DIAGNOSTIC DES DONNÉES — LE CAS QUI M'A ARRÊTÉ SUR LES VRAIES
        //     DONNÉES, ET QU'IL NE FAUT PAS LAISSER PASSER.
        //
        //  Constaté sur EN-NOUS, octobre 2026 : le bulletin remis porte 33 h
        //  supplémentaires pour 55 434 F, et le recalcul en trouve ZÉRO. Ce
        //  n'est pas une erreur de taux : les pointages d'octobre contiennent
        //  6 journées sans sortie, et le calcul ne paie qu'une journée sur
        //  deux quand le premier pointage est une entrée.
        //
        //  ⚠️ Une baisse de 55 434 F causée par un pointage incomplet n'est PAS
        //     la même chose qu'une baisse causée par un barème faux. Sans ce
        //     drapeau, l'écran afficherait « trop-perçu » et un humain
        //     validerait un remboursement que rien ne justifie.
        diagnostic: diagnostiquer(original, slip),
        //  ⚠️ Le bulletin complet est gardé : `construireChamps` en aura besoin
        //     pour écrire une rectification aussi complète que l'original.
        slipRecalcule: slip,
      })
    }

    if (journal) journal({ enterpriseId, periode: p })
  }

  return { lignes, echecs, periodesTraitees, periodesDemandees: aTraiter }
}

/**
 * Le recalcul complet, toutes entreprises BJ, toutes leurs périodes remises.
 *
 * ⚠️ TROIS TEMPS, ET ILS SONT SÉPARÉS :
 *    ① `preparer` — calcule et compare, n'écrit RIEN ;
 *    ② le rapport — un humain lit, surtout les baisses ;
 *    ③ `appliquer` — écrit, et seulement sur décision explicite.
 *
 *    Un appelant qui fusionne les trois obtient un bouton qui réécrit la paie
 *    de toutes les entreprises d'un clic. Ce round ne le fournit pas.
 */
export async function recalculerEntreprisesBenin({ entreprises = null, journal = null } = {}) {
  //  ⚠️ Le périmètre vient de `perimetrePays` : `BJ` n'attrape ni `CG`, ni
  //     `BJF`, ni un pays vide. La même fonction que le reste du module.
  let liste = entreprises
  if (!liste) {
    const { data, error } = await db()
      .from('enterprises')
      .select('id, name, country_code')
    if (error) throw new Error(`Entreprises illisibles : ${error.message}`)
    liste = data || []
  }

  const perimetre = perimetrePays(liste, 'BJ')
  const periodesParEntreprise = await lirePeriodesRemises(perimetre.ids)

  const parEntreprise = []
  const toutesLesLignes = []
  const tousLesEchecs = []

  for (const ent of perimetre.entreprises) {
    const res = await preparerEntreprise(ent.id, {
      journal,
      periodes: periodesParEntreprise.get(ent.id) || [],
    })
    parEntreprise.push({
      enterpriseId: ent.id,
      nom: ent.name,
      periodes: res.periodesTraitees.length,
      lignes: res.lignes.length,
      echecs: res.echecs.length,
    })
    toutesLesLignes.push(...res.lignes.map((l) => ({ ...l, enterpriseId: ent.id, entrepriseNom: ent.name })))
    tousLesEchecs.push(...res.echecs.map((e) => ({ ...e, enterpriseId: ent.id })))
  }

  return {
    perimetre,
    periodesParEntreprise,
    lignes: toutesLesLignes,
    echecs: tousLesEchecs,
    parEntreprise,
  }
}

/**
 * Écrit les rectifications, selon la décision du fondateur (« on régularise »).
 *
 * ⚠️ `confirmer` est OBLIGATOIRE. Sans lui, rien n'est écrit — pas même les
 *    hausses. Un recalcul qui s'applique tout seul sur des documents remis
 *    n'est pas un recalcul, c'est une réécriture.
 */
export async function appliquerRecalculEntreprises({ lignes = [], construitChamps, confirmer = false, journaliser = null } = {}) {
  if (!confirmer) {
    throw new Error(
      'Recalcul refusé : l’écriture sur des bulletins remis exige une confirmation explicite.',
    )
  }

  return appliquerRecalcul({
    lignes,
    construireChamps: construitChamps,
    rectifier: rectifierBulletin,
    regulariserBaisse: true,
    journaliser,
  })
}

// ═══════════════════════════════════════════════════════════════════════════
//  LES CHAMPS ÉCRITS DANS LA RECTIFICATION
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CE QUI SE JOUE ICI : UNE RECTIFICATION INCOMPLÈTE EFFACE DES DONNÉES.
//
//     `rectifierBulletin` insère une NOUVELLE ligne. Les colonnes qu'on ne
//     fournit pas sont absentes de la ligne — et un bulletin rectificatif sans
//     `total_earnings` ni `taxation` n'est pas « moins détaillé » : il est
//     FAUX. Le PDF régénéré afficherait zéro retenue, et le salarié recevrait
//     un document qui ne correspond ni à l'original ni au nouveau calcul.
//
//     On construit donc la ligne ENTIÈRE, avec :
//       · les montants recalculés (la raison d'être de la rectification) ;
//       · la ventilation recalculée (`earnings`, `deductions`, `taxation`) ;
//       · les métadonnées que le calcul ne produit pas mais que l'original
//         porte déjà : en-tête société, signatures, mention légale, devise.
//
//  ⚠️ CE QU'ON NE RECOPIE PAS, ET POURQUOI
//     · `slip_number` : le numéro appartient à l'original. La rectification en
//       reçoit un nouveau, sinon deux documents partagent un numéro.
//     · `sent_at`, `sent_by`, `status` : la rectification n'a pas encore été
//       remise. La dater de l'envoi de l'original ferait croire qu'elle a été
//       portée à la connaissance du salarié le même jour.
//     · `id`, `created_at` : la base les attribue.

/**
 * Construit la ligne complète d'une rectification.
 *
 * @param {object} ligne          sortie de `preparerEntreprise`
 * @param {object} options
 * @param {object} options.original  la ligne `employee_payslips` d'origine
 * @param {object} options.enterprise la fiche entreprise (en-tête, devise)
 * @param {object} options.settings   les réglages de paie de l'entreprise
 * @param {object} [options.cumuls]   cumuls annuels (facultatif)
 */
export function construireChampsRectification(ligne, { original = {}, enterprise = {}, cumuls = null } = {}) {
  const slip = ligne.slipRecalcule || {}
  const encheck = slip.sources?.encheck || {}
  const detailsOriginal = original.details || {}

  //  ⚠️ UNE SEULE SOURCE POUR LES MÉTADONNÉES : L'ORIGINAL.
  //     Si une valeur manque des deux côtés, elle reste absente — on n'invente
  //     ni en-tête ni signature.
  const settingsSnapshot = detailsOriginal.settings_snapshot || {}

  return {
    //  ── Ce qui change réellement ────────────────────────────────────────
    gross_salary: slip.grossSalary || 0,
    net_salary: slip.netSalary || 0,
    total_earnings: slip.totalEarnings || 0,
    total_deductions: slip.totalDeductions || 0,
    taxable_income: slip.taxation?.taxableIncome || 0,
    income_tax: slip.taxation?.tax?.totalTax || 0,
    employee_contributions: slip.taxation?.contributions?.totalEmployee || 0,
    employer_contributions: slip.taxation?.contributions?.totalEmployer || 0,
    employer_cost: slip.employerCost || 0,
    worked_days: encheck.workedDays || 0,
    worked_hours: (encheck.totalWorkedMinutes || 0) / 60,
    overtime_hours: (encheck.totalOvertimeAllMinutes || 0) / 60,
    overtime_amount: (slip.earnings || [])
      .filter((e) => String(e.code || '').startsWith('overtime'))
      .reduce((a, e) => a + (e.amount || 0), 0),
    absence_days: encheck.absencesDays || 0,
    bonuses_total: (slip.earnings || [])
      .filter((e) => ['recurring_allowance', 'period_bonus'].includes(e.source))
      .reduce((a, e) => a + (e.amount || 0), 0),
    deductions_total: slip.totalDeductions || 0,

    //  ── Ce que le calcul ne produit pas, et qu'on reprend de l'original ──
    currency: original.currency || detailsOriginal.currency || null,
    details: {
      profile: slip.profile || detailsOriginal.profile || null,
      brut_non_arrondi: Number.isFinite(slip.grossSalaryNonArrondi) ? slip.grossSalaryNonArrondi : null,
      elements_paie_snapshot: slip.elementsPaieSnapshot || null,
      elements_paie_historique_non_etabli: slip.elementsPaieHistoriqueNonEtabli === true,
      earnings: slip.earnings || [],
      deductions: slip.deductions || [],
      taxation: slip.taxation || null,
      sources: slip.sources || null,
      settings_snapshot: settingsSnapshot,
      enterprise_name: detailsOriginal.enterprise_name || enterprise.name || null,
      enterprise_data: detailsOriginal.enterprise_data || enterprise || null,
      employee_extra: detailsOriginal.employee_extra || null,
      annual_cumuls: cumuls || detailsOriginal.annual_cumuls || null,
      leave_balance: detailsOriginal.leave_balance || null,
      working_days_in_month: detailsOriginal.working_days_in_month || null,
      //  ⚖️ La trace du recalcul : un contrôleur doit pouvoir dire d'où vient
      //     ce document sans ouvrir le code.
      recalcul: {
        motif: 'decompte_hebdomadaire_legal',
        article: 'art. 142 et 147 du Code du travail béninois',
        bareme: encheck.remunerationLegale?.bareme || null,
        heuresSupp: encheck.remunerationLegale?.heuresSupp ?? null,
        heuresDejaPayees: encheck.remunerationLegale?.heuresDejaPayees ?? null,
        parSemaine: encheck.remunerationLegale?.parSemaine || [],
      },
    },

    //  ── L'état d'un document qui n'a pas encore été remis ───────────────
    is_deleted: false,
    deleted_at: null,
    deleted_by: null,
    status: 'draft',
    sent_at: null,
    sent_by: null,
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  LE DIAGNOSTIC D'UN ÉCART — POURQUOI IL BAISSE, ET SI C'EST LÉGITIME
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CE BLOC EST NÉ D'UN CONSTAT SUR LES VRAIES DONNÉES, PAS D'UNE IDÉE.
//
//     EN-NOUS, octobre 2026 : le bulletin remis porte 33 h supplémentaires
//     (55 434 F). Le recalcul en trouve zéro. Un « trop-perçu » de 55 434 F
//     affiché tel quel aurait conduit à réclamer de l'argent à un salarié
//     parce que ses pointages étaient incomplets — pas parce que la loi disait
//     autre chose.
//
//  ⚠️ TROIS CAUSES DOIVENT SE DISTINGUER, PARCE QU'ELLES N'APPELLENT PAS LA
//     MÊME DÉCISION :
//
//       ① `barème`      — la loi décompte autrement. Régularisation légitime.
//       ② `pointages`   — les données sont incomplètes (journée sans sortie,
//                         journée sans entrée). Il faut CORRIGER LES POINTAGES
//                         avant de recalculer, jamais rectifier d'abord.
//       ③ `taux`        — le taux horaire ou le diviseur diffère. À vérifier
//                         entreprise par entreprise.
//
//     Une baisse sans cause identifiée n'est pas une régularisation : c'est un
//     défaut de données déguisé en décision de gestion.

/**
 * Décrit l'écart d'un bulletin et nomme sa cause probable.
 *
 * @param {object} original  le bulletin remis (gross, net, overtime_hours)
 * @param {object} slip      le bulletin recalculé
 */
export function diagnostiquer(original = {}, slip = {}) {
  const heuresPayees = Number(original.overtime_hours) || 0
  const heuresRecalculees = (slip.sources?.encheck?.totalOvertimeAllMinutes || 0) / 60
  const ecartHeures = heuresRecalculees - heuresPayees

  const brutPaye = Number(original.gross_salary) || 0
  const brutRecalcule = Number(slip.grossSalary) || 0
  const ecartBrut = brutRecalcule - brutPaye

  //  ⚠️ Une journée sans sortie n'est pas une journée de travail : c'est une
  //     donnée manquante. On compte ces journées pour que l'écran puisse dire
  //     « ce n'est pas le barème, c'est le pointage ».
  const joursIncomplets = Number(slip.sources?.encheck?.joursIncomplets) || 0
  const joursTravailles = Number(slip.sources?.encheck?.workedDays) || 0

  let cause = null
  if (Math.abs(ecartHeures) < 1 / 60 && Math.abs(ecartBrut) <= 1) {
    cause = 'aucun'
  } else if (joursTravailles === 0 && heuresPayees > 0) {
    //  ⚠️ CETTE RÈGLE PASSE AVANT CELLE DU BARÈME, ET L'ORDRE COMPTE.
    //     Un premier jet la plaçait après : le cas « pointages disparus »
    //     tombait alors dans « toutes les heures disparaissent = barème »,
    //     c'est-à-dire dans la seule branche qui AUTORISE l'écriture. Un test
    //     l'a attrapé (expected 'bareme' to be 'pointages').
    //
    //     Aucun jour payable alors que le bulletin en portait : les pointages
    //     ont disparu. Ce n'est pas un recalcul, c'est une perte de données.
    cause = 'pointages'
  } else if (joursIncomplets > 0) {
    cause = 'pointages'
  } else if (heuresPayees > 0 && heuresRecalculees === 0) {
    //  ⚠️ Toutes les heures disparaissent ET les pointages sont complets :
    //     c'est le barème qui ne les reconnaît pas. C'est le seul cas où une
    //     régularisation en baisse est pleinement justifiée.
    cause = 'bareme'
  } else if (Math.abs(ecartHeures) > 1 / 60) {
    cause = 'bareme'
  } else if (Math.abs(ecartBrut) > 1) {
    cause = 'taux'
  }

  const textes = {
    aucun: 'Aucun écart : rien à rectifier.',
    bareme: 'Écart expliqué par le décompte hebdomadaire de l’article 147.',
    pointages: `Écart lié aux pointages : ${joursIncomplets || joursTravailles === 0 ? 'journée(s) incomplète(s) ou absente(s)' : 'données incomplètes'}. `
      + 'Corrigez les pointages avant de recalculer : une rectification ici régulariserait une donnée manquante, pas un trop-perçu.',
    taux: 'Écart de taux ou de diviseur horaire : à vérifier entreprise par entreprise avant toute écriture.',
    inconnu: 'Cause non identifiée : à ne pas rectifier sans vérification.',
  }

  return {
    cause: cause || 'inconnu',
    texte: textes[cause || 'inconnu'],
    //  ⚠️ `rectifiable` n'est PAS « on peut techniquement écrire ». C'est « on
    //     peut écrire sans régulariser un défaut de données ».
    rectifiable: cause === 'bareme' || cause === 'taux',
    ecartHeures: Math.round(ecartHeures * 100) / 100,
    ecartBrut,
    joursIncomplets,
    heuresPayees,
    heuresRecalculees: Math.round(heuresRecalculees * 100) / 100,
  }
}

export default {
  lirePeriodesRemises,
  recalculerPeriode,
  preparerEntreprise,
  recalculerEntreprisesBenin,
  appliquerRecalculEntreprises,
  construireChampsRectification,
  diagnostiquer,
}
