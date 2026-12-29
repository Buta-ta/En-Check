import { expect, it } from 'vitest'
import { analyserVariablesPaie, proposerColonnesVariables } from '../variablesPaieImport'
import { preparerImportTemps } from '../preparerImportTemps'

const emp = { id: '1', matricule: 'A' }
const refs = new Map([['1', { donnees: { absencesDays: 2 }, profile: { salary_type: 'monthly' }, settings: { deduct_absence: true } }]])
function analyser(action, quantite) {
  const entetes = ['Matricule', 'Absences (j)']
  const colonnes = proposerColonnesVariables(entetes).map(c => c.index === 1 ? { ...c, nature: action } : c)
  return { colonnes, resultat: analyserVariablesPaie({ entetes, lignes: [['A', quantite]], colonnes, employees: [emp] }) }
}
it('prépare un ajustement en jours depuis la base, sans en faire une prime', () => {
  const { colonnes, resultat } = analyser('ajustement', -0.5)
  const { lignes, apercus } = preparerImportTemps({ resultat, colonnes, references: refs, debut: '2026-10-01', fin: '2026-10-31', motif: 'Vérifié' })
  expect(lignes).toEqual([{ employee_id: '1', nature: 'absence', action: 'ajustement', base: 2, quantite: -0.5, motif: 'Vérifié' }])
  expect(apercus[0].corrections[0].apres).toBe(1.5)
})
it('refuse une référence absente et un résultat négatif', () => {
  const { colonnes, resultat } = analyser('ajustement', -3)
  expect(() => preparerImportTemps({ resultat, colonnes, references: refs, debut: '2026-10-01', fin: '2026-10-31', motif: 'Vérifié' })).toThrow()
  expect(() => preparerImportTemps({ resultat, colonnes, references: new Map(), debut: '2026-10-01', fin: '2026-10-31', motif: 'Vérifié' })).toThrow(/indisponible/)
})
it('refuse de mélanger montants et temps dans deux transactions prétendument atomiques', () => {
  const entetes = ['Matricule', 'Prime', 'Absences (j)']
  const colonnes = proposerColonnesVariables(entetes).map(c => c.index === 2 ? { ...c, nature: 'remplacement' } : c)
  const r = analyserVariablesPaie({ entetes, lignes: [['A', 100, 1]], colonnes, employees: [emp] })
  expect(r.valide).toBe(false)
  expect(r.erreurs.join(' ')).toMatch(/lots séparés/)
})
