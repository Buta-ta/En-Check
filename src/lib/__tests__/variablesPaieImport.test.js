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
  it('protège les quantités de temps au singulier et au pluriel même si elles sont requalifiées', () => {
    for (const libelle of ['Absence (j)', 'Absences (j)', 'Heure sup (min)', 'Heures sup (min)', 'Jour travaillé', 'Jours travaillés']) {
      const entetes = ['Matricule', libelle, 'Prime']
      const colonnes = proposerColonnesVariables(entetes)
      expect(colonnes[1]).toMatchObject({ nature: ['Absences (j)', 'Heures sup (min)', 'Jours travaillés'].includes(libelle) ? 'comparer' : 'ignorer', protegee: true })
      const r = analyser(entetes, [['ENN-1', 1, 5000]], colonnes)
      expect(r.lignes[0].elements).toEqual([{ nom: 'Prime', nature: 'gain', montant: 5000 }])
      for (const nature of ['gain', 'retenue']) {
        const forcees = colonnes.map(c => c.index === 1 ? { ...c, nature } : c)
        expect(analyser(entetes, [['ENN-1', 1, 5000]], forcees).valide).toBe(false)
      }
    }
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
  it('compare les informations accessibles sans modifier la fiche ni identifier par le nom', () => {
    const personne = { id: '1', matricule: 'ENN-1', first_name: 'Émma', last_name: 'BAYLE', position: null, salaire_base: 200000, salary_type: 'monthly' }
    const entetes = ['Matricule', 'Nom', 'Prénom', 'Poste', 'CNPS', 'Salaire de base', 'Prime', 'Mode']
    const r = analyser(entetes, [['enn-1', 'AUTRE', 'Emma', 'Comptable', '123', '200000,00', 10, 'Mensuel']], undefined, [personne])
    expect(r.valide).toBe(true)
    expect(r.lignes[0].comparaisons).toEqual([
      { entete: 'Nom', statut: 'different', fichier: 'AUTRE', actuel: 'BAYLE' },
      { entete: 'Prénom', statut: 'identique', fichier: 'Emma', actuel: 'Émma' },
      { entete: 'Poste', statut: 'absent', fichier: 'Comptable' },
      { entete: 'CNPS', statut: 'indisponible' },
      { entete: 'Salaire de base', statut: 'identique', fichier: '200000,00', actuel: '200000' },
    ])
    expect(personne.last_name).toBe('BAYLE')
    expect(analyser(entetes, [['inconnu', 'BAYLE', 'Emma', '', '', '', 10]], undefined, [personne]).lignes[0].comparaisons).toEqual([])
  })
  it('compare les totaux au bulletin fourni sans interpréter les quantités comme des francs', () => {
    const entetes = ['Matricule', 'Absences (j)', 'Heures sup (min)', 'Salaire brut', 'Prime']
    const lignes = [['ENN-1', 1, 90, 210000, 500]]
    const colonnes = proposerColonnesVariables(entetes)
    const bulletin = { employee_id: '1', absence_days: 1, overtime_hours: 1.5, gross_salary: 200000 }
    const r = analyserVariablesPaie({ entetes, lignes, colonnes, employees, bulletins: [bulletin] })
    expect(r.lignes[0].comparaisons).toEqual([
      { entete: 'Absences (j)', statut: 'identique', fichier: '1', actuel: '1', source: 'bulletin' },
      { entete: 'Heures sup (min)', statut: 'identique', fichier: '90', actuel: '90', source: 'bulletin' },
      { entete: 'Salaire brut', statut: 'different', fichier: '210000', actuel: '200000', source: 'bulletin' },
    ])
    expect(r.lignes[0].elements).toEqual([{ nom: 'Prime', nature: 'gain', montant: 500 }])
    const ambigu = analyserVariablesPaie({ entetes, lignes, colonnes, employees, bulletins: [bulletin, bulletin] })
    expect(ambigu.lignes[0].comparaisons.every(c => c.statut === 'indisponible')).toBe(true)
    expect(analyserVariablesPaie({ entetes, lignes, colonnes, employees, bulletins: [] }).lignes[0].comparaisons.every(c => c.statut === 'indisponible')).toBe(true)
  })
  it('ne considère pas des noms non latins différents comme identiques', () => {
    const r = analyser(['Matricule', 'Nom', 'Prime'], [['ENN-1', '山田', 10]], undefined, [{ ...employees[0], last_name: '佐藤' }])
    expect(r.lignes[0].comparaisons[0].statut).toBe('different')
  })
  it('accepte une association manuelle accessible, refuse un salarié inconnu ou associé deux fois', () => {
    const entetes = ['Matricule', 'Prime']; const colonnes = proposerColonnesVariables(entetes)
    const args = { entetes, lignes: [['ABSENT', 10]], colonnes, employees }
    expect(analyserVariablesPaie({ ...args, correspondancesManuelles: { 2: '1' } }).lignes[0]).toMatchObject({ employee: employees[0], associationManuelle: true, problemes: [] })
    expect(analyserVariablesPaie({ ...args, correspondancesManuelles: { 2: 'inconnu' } }).valide).toBe(false)
    expect(analyserVariablesPaie({ ...args, lignes: [['ABSENT', 10], ['ENN-1', 20]], correspondancesManuelles: { 2: '1' } }).lignes[1].problemes).toContain('Salarié déjà associé à une autre ligne')
  })
  it('ne compare pas les colonnes ignorées ni des salaires de modes inconnus ou différents', () => {
    const entetes = ['Matricule', 'Nom', 'Salaire de base', 'Mode', 'Prime']
    const colonnes = proposerColonnesVariables(entetes); colonnes[1].nature = 'ignorer'
    const r = analyser(entetes, [['ENN-1', 'Awa', 100, 'Horaire', 1]], colonnes, [{ ...employees[0], last_name: 'Awa', salaire_base: 100, salary_type: 'monthly' }])
    expect(r.lignes[0].comparaisons).toEqual([{ entete: 'Salaire de base', statut: 'indisponible' }])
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
