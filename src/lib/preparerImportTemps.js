import { appliquerCorrectionsTemps } from './variablesPaieTemps'

// Prépare exclusivement des quantités et vérifie le même moteur que la paie.
export function preparerImportTemps({ resultat, colonnes, references, debut, fin, motif }) {
  if (!resultat?.valide || !(references instanceof Map)) throw new Error('Références de temps indisponibles.')
  const lignes = [], apercus = []
  for (const ligne of resultat.lignes) {
    if (!ligne.quantitesTemps?.length) continue
    const ref = references.get(ligne.employee?.id)
    if (!ref) throw new Error(`Ligne ${ligne.numero} : décompte ou profil de paie indisponible.`)
    const corrections = [], heures = []
    for (const q of ligne.quantitesTemps) {
      const col = colonnes.find(c => c.index === q.index)
      if (q.type === 'absence') {
        const base = ref.donnees.absencesDays
        corrections.push({ type: 'absence', action: q.action, base, quantite: q.quantite, motif })
        lignes.push({ employee_id: ligne.employee.id, nature: q.type, action: q.action, base, quantite: q.quantite, motif: motif.trim() })
      } else {
        const semaine = ref.donnees.remunerationLegale?.parSemaine?.find(s => s.lundi === col?.lundi)
        if (!semaine || !['palier1', 'palier2'].includes(col?.palier)) throw new Error(`Ligne ${ligne.numero} : semaine ou palier de référence indisponible.`)
        const base = Math.round(semaine[col.palier] * 60)
        heures.push({ lundi: col.lundi, palier: col.palier, action: q.action, base, minutes: q.quantite, motif })
        lignes.push({ employee_id: ligne.employee.id, nature: q.type, action: q.action, base, quantite: q.quantite, lundi: col.lundi, palier: col.palier, motif: motif.trim() })
      }
    }
    if (heures.length) corrections.push({ type: 'heures_supplementaires', lignes: heures })
    const calcule = appliquerCorrectionsTemps(ref.donnees, corrections, { salaryType: ref.profile.salary_type, deductAbsence: ref.settings.deduct_absence, includeOvertime: ref.settings.include_overtime_in_payroll, periodStart: debut, periodEnd: fin })
    apercus.push({ employee: ligne.employee, corrections: calcule.correctionsTemps })
  }
  if (!lignes.length || lignes.length > 2000) throw new Error('Aucune correction ou lot trop volumineux.')
  return { lignes, apercus }
}
