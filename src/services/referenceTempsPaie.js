import { supabase } from '../lib/supabase'
import PayrollService from './payrollService'
import { profilAvecRemunerationFiche } from '../lib/remunerationFiche'
import { contexteHeuresComplementaires, optionsHeuresComplementaires } from './tauxHeuresComplementairesService'

// Même source et même décompte que l'aperçu de paie. Aucun zéro de repli.
export async function lireReferencesTempsPaie(entrepriseId, debut, fin) {
  const [sources, settings, contexte, profils] = await Promise.all([
    PayrollService.loadPayrollSourceData(entrepriseId, debut, fin),
    PayrollService.getPayrollSettings(entrepriseId),
    contexteHeuresComplementaires({ entrepriseId, debut, fin }),
    supabase.from('employee_payroll_profiles').select('*').eq('enterprise_id', entrepriseId).eq('is_active', true),
  ])
  if (profils.error || !Array.isArray(profils.data)) throw new Error('Profils de paie indisponibles.')
  const resultat = new Map()
  for (const emp of sources.employees) {
    const correspondants = profils.data.filter(p => p.employee_id === emp.id)
    if (correspondants.length !== 1) continue
    try {
      const profile = profilAvecRemunerationFiche(emp, correspondants[0])
      const donnees = PayrollService.getEmployeeEnCheckData(emp, sources.attendances, sources.absences, sources.overtimeSettings, sources.schedules, sources.holidaySet, sources.holidayMap, debut, fin,
        optionsHeuresComplementaires({ heuresParMois: profile?.contract_hours_per_month, taux: contexte.taux, historique: contexte.historique, countryCode: sources.countryCode, seuils: sources.seuilsPointage }))
      resultat.set(emp.id, { donnees, profile, settings })
    } catch { /* Salarié inexploitable : la correction sera bloquée. */ }
  }
  return resultat
}
