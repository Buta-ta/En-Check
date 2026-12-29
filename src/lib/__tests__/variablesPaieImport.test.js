import { describe, expect, it } from 'vitest'
import { analyserVariablesPaie, montantVariable, montantVariableValide, proposerColonnesVariables } from '../variablesPaieImport'
const employees = [{ id: '1', matricule: 'ENN-1', first_name: 'Awa' }]
const analyser = (entetes, lignes, colonnes = proposerColonnesVariables(entetes), personnes = employees) => analyserVariablesPaie({ entetes, lignes, colonnes, employees: personnes })
describe('préparation des imports de variables', () => {
  it('exclut les résultats, informations et totaux sans inventer de variable', () => {
    const entetes = ['Matricule', 'Nom', 'Salaire de base', 'Salaire brut', 'Net à payer', 'Heures sup (min)']
    const r = analyser(entetes, [['ENN-1', 'Awa', 200000, 220000, 190000, 60], ['', 'TOTAUX', '', 220000, 190000, '']])
    expect(r.ignores).toBe(1); expect(r.valide).toBe(false); expect(r.lignes[0].elements).toEqual([])
  })
  it('classe explicitement les primes et les avances, sans signe déduit', () => {
    const r = analyser(['Matricule', 'Prime rendement', 'Avance'], [['ENN-1', 5000, 1000]])
    expect(r.valide).toBe(true); expect(r.lignes[0].elements).toEqual([{ nom: 'Prime rendement', nature: 'gain', montant: 5000 }, { nom: 'Avance', nature: 'retenue', montant: 1000 }])
  })
  it('refuse les colonnes inconnues, montants négatifs et matricules répétés ou ambigus', () => {
    expect(analyser(['Matricule', 'Mystère'], [['ENN-1', 20]]).valide).toBe(false)
    expect(analyser(['Matricule', 'Prime'], [['ENN-1', -20]]).valide).toBe(false)
    expect(analyser(['Matricule', 'Prime'], [['ENN-1', 20], ['enn-1', 10]]).valide).toBe(false)
    expect(analyser(['Matricule', 'Prime'], [['ENN-1', 20]], undefined, [...employees, { id: '2', matricule: 'enn-1' }]).valide).toBe(false)
  })
  it('refuse les montants qui seraient arrondis ou dépasseraient la précision de la base', () => {
    expect(montantVariable('999999999999,9901')).toBeNaN()
    expect(montantVariable('1,2300')).toBe(1.23)
    for (const montant of [0.001, 1.005, 1000000000000]) {
      expect(montantVariableValide(montant)).toBe(false)
      expect(analyser(['Matricule', 'Prime'], [['ENN-1', montant]]).valide).toBe(false)
    }
    for (const montant of [0, 0.01, 1.01, 999999999999.99]) expect(montantVariableValide(montant)).toBe(true)
  })
  it('ne permet pas de convertir un résultat protégé en gain', () => {
    const entetes = ['Matricule', 'Salaire brut']; const colonnes = proposerColonnesVariables(entetes); colonnes[1].nature = 'gain'
    expect(analyser(entetes, [['ENN-1', 200000]], colonnes).valide).toBe(false)
  })
  it('traite les décimales simples et refuse les valeurs ambiguës', () => {
    expect(montantVariable('1 200,50')).toBe(1200.5); expect(montantVariable('1,200.50')).toBeNaN(); expect(montantVariable('')).toBeNull()
  })
})
