import { describe, expect, it } from 'vitest'
import { moisEntreCnss, preparerMoisCnss } from '../preparationMultiMoisCnss'

const salarie = { id: 's', first_name: 'Awa', last_name: 'Test', hire_date: '2020-01-01', cnps_number: '1' }
const autre = { ...salarie, id: 's2', first_name: 'Ama', cnps_number: '2' }
const periode = moisEntreCnss('2024-02', '2024-02')[0]
const base = { entrepriseId: 'e', periode, employeur: { cnss_employer_number: 'E1' }, donnees: { salaries: [salarie, autre], bulletins: [] }, validations: [], regroupements: [], selectionIds: ['s'] }

describe('préparation CNSS multi-mois', () => {
  it('construit des mois distincts, y compris décembre et février bissextile', () => {
    const mois = moisEntreCnss('2023-12', '2024-03')
    expect(mois).toHaveLength(4)
    expect(mois.map(m => m.fin)).toEqual(['2023-12-31', '2024-01-31', '2024-02-29', '2024-03-31'])
    expect(() => moisEntreCnss('2024-03', '2024-02')).toThrow()
    expect(() => moisEntreCnss('2024-13', '2024-13')).toThrow()
  })
  it('conserve la sélection, signale les autres fiches et ne fabrique aucune quantité', () => {
    const r = preparerMoisCnss(base)
    expect(r.salaries).toEqual([salarie])
    expect(r.exclus).toEqual([autre])
    expect(r.partiel).toBe(true)
    expect(r.controle.groupes.mois).toEqual([])
  })
  it('refuse une fiche sélectionnée inaccessible ou des validations non lues', () => {
    expect(() => preparerMoisCnss({ ...base, selectionIds: ['absente'] })).toThrow(/inaccessible/)
    expect(() => preparerMoisCnss({ ...base, validations: null })).toThrow(/indisponible/)
  })
  it('ne marque pas partiel un seul salarié lorsque aucune autre fiche visible ne concerne la période', () => {
    const r = preparerMoisCnss({ ...base, donnees: { salaries: [salarie], bulletins: [] } })
    expect(r.partiel).toBe(false)
  })
})
