import { elementsPaieHistoriques, photographierElementsPaie } from '../lib/elementsPaieHistorique'
import { correctionsTempsHistoriques } from '../lib/variablesPaieTemps'
import { supabase } from '../lib/supabase'
import { profilAvecRemunerationHistorique } from '../lib/remunerationHistorique'
import { enrichirBulletinCnss } from '../lib/enrichirBulletinCnss'
import PayrollService from './payrollService'
import { optionsHeuresComplementaires as optionsHC } from './tauxHeuresComplementairesService'

// Recalcule sans réutiliser les montants de l'aperçu ordinaire : son salaire
// correspond à la fiche actuelle, pas nécessairement à la période originale.
export async function recalculerRectificationHistorique({ protection, employeeId, contexte, contexteRef, requestRef, enterpriseId, periodStart, periodEnd }) {
  const originalId = protection?.bulletin?.id
  if (!contexte || !originalId || contexte.request !== requestRef.current ||
      contexte.enterpriseId !== enterpriseId || contexte.periodStart !== periodStart || contexte.periodEnd !== periodEnd) {
    throw new Error('L’aperçu a changé. Recalculez avant de corriger.')
  }
  const { data: original, error } = await supabase.from('employee_payslips')
    .select('id, employee_id, enterprise_id, period_start, period_end, status, is_deleted, is_rectification, est_vivant, details')
    .eq('id', originalId).eq('enterprise_id', enterpriseId).eq('employee_id', employeeId).eq('period_start', periodStart).eq('period_end', periodEnd).maybeSingle()
  if (error || !original || original.status !== 'sent' || original.is_deleted !== false || original.is_rectification !== false || original.est_vivant !== true) {
    throw new Error('Bulletin original inaccessible ou modifié. Relisez les conflits.')
  }
  const valeurs = contexte.contextes.get(original.employee_id)
  if (!valeurs) throw new Error('Salarié absent de l’aperçu. Recalculez avant de corriger.')
  const { argsCalcul, profilObserve } = valeurs
  const profile = profilAvecRemunerationHistorique(argsCalcul.employee, profilObserve, original)
  const source = contexte.sourceData
  const enCheckData = PayrollService.getEmployeeEnCheckData(
    argsCalcul.employee, source.attendances, source.absences, source.overtimeSettings,
    source.schedules, source.holidaySet, source.holidayMap, periodStart, periodEnd,
    optionsHC({ heuresParMois: profile.contract_hours_per_month, taux: contexte.tauxHC,
      historique: contexte.historiqueHC, countryCode: source.countryCode, seuils: source.seuilsPointage }),
  )
  const historiques = elementsPaieHistoriques(original)
  const argumentsHistoriques = { ...argsCalcul, ...(historiques || {}), profile, enCheckData, correctionsTemps: correctionsTempsHistoriques(original) }
  const slip = await PayrollService.buildPayrollSlip(argumentsHistoriques)
  if (historiques) slip.elementsPaieSnapshot = photographierElementsPaie(historiques)
  else slip.elementsPaieHistoriqueNonEtabli = true
  if (contexteRef.current !== contexte || contexte.request !== requestRef.current) throw new Error('L’aperçu a changé. Recalculez avant de corriger.')
  if (slip?.impot_a_verifier || slip?.taxation?.impot_a_verifier) throw new Error('Contrôle fiscal à vérifier avant rectification.')
  return enrichirBulletinCnss({ slip, sourceData: source, profilObserve, employeeId: original.employee_id })
}

export function joursOuvrablesPeriode(periodStart, periodEnd) {
  if (!periodStart || !periodEnd) return 0
  const current = new Date(periodStart + 'T12:00:00Z')
  const end = new Date(periodEnd + 'T12:00:00Z')
  let count = 0
  while (current <= end) {
    const day = current.getDay()
    if (day !== 0 && day !== 6) count++
    current.setDate(current.getDate() + 1)
  }
  return count
}

// Isoler chaque échec sans annoncer un lot partiel comme complet.
export function separerCalculsPaie(resultats, employes) {
  const rows = [], echecs = []
  resultats.forEach((resultat, index) => {
    if (resultat.status === 'fulfilled') rows.push(resultat.value)
    else {
      const emp = employes[index] || {}
      const nom = [emp.first_name, emp.last_name].filter(Boolean).join(' ') || 'Salarié'
      const raison = resultat.reason?.message || 'calcul impossible'
      echecs.push(raison.startsWith(`${nom} :`) ? raison : `${nom} : ${raison}`)
    }
  })
  return { rows, echecs }
}
