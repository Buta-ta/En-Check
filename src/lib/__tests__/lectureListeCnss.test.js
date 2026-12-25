import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { ajouterLectureListeCnss } from '../lectureListeCnss'
import { afficherDureeCnss } from '../diagnosticCnssBenin'

const ligne = { numeroCnss: '00123', nom: 'TEST', prenoms: 'Awa', embauche: '2020-01-01', depart: null, quantite: 20, brut: 100, rappel: 0, retraite: 0, licenciement: 0, autres: 5 }
const photo = { numeroEmployeur: '0001', periode: { mois: 10, annee: 2026 }, groupes: { mois: [ligne], heure: [ligne] } }

describe('lecture de la liste CNSS', () => {
  it.each([['mois', true, 'Jours travaillés'], ['heure', false, 'Heures travaillées (heures décimales)']])('présente les rubriques sans modifier les données %s', (variante, partiel, quantite) => {
    const livre = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(livre, XLSX.utils.aoa_to_sheet([['0001', 10, 2026, 1, 105], [1, '00123']]), 'Feuil2')
    ajouterLectureListeCnss(livre, photo, variante, partiel)
    const relu = XLSX.read(XLSX.write(livre, { type: 'array', bookType: 'xlsx' }), { type: 'array' })
    expect(relu.SheetNames).toEqual(['Lecture', 'Feuil2'])
    expect(relu.Sheets.Lecture.A1.v).toContain(partiel ? 'BROUILLON PARTIEL' : 'LISTE NOMINATIVE')
    expect(relu.Sheets.Lecture.G7.v).toBe(quantite)
    expect(relu.Sheets.Lecture.B8.v).toBe('00123')
    expect(relu.Sheets.Lecture.E5.v).toBe(105)
    expect(relu.Sheets.Feuil2.B2.v).toBe('00123')
  })
  it('affiche des durées supérieures à 24 heures et indique les arrondis', () => {
    expect(afficherDureeCnss(4103)).toBe('68 h 23')
    expect(afficherDureeCnss(0)).toBe('00 h 00')
    expect(afficherDureeCnss(61.2)).toBe('≈ 01 h 01')
  })
})
