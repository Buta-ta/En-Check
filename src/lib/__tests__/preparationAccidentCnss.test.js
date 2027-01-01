import { describe, expect, it } from 'vitest'
import { preparerIdentitesAccidentCnss } from '../preparationAccidentCnss'

const contexte = {
  entrepriseId: 'e1', employeeId: 's1', lectureEntreprise: 'ok', lectureEmployee: 'ok',
  entreprise: { id: 'e1', name: 'Entreprise', cnps_employeur: '0012', cnss_employer_number: '0012', adresse_postale: 'BP 1', telephone: '0102' },
  employee: { id: 's1', enterprise_id: 'e1', first_name: 'Awa', last_name: 'Test', date_of_birth: '1990-01-01', hire_date: '2020-01-01', position: 'Inspectrice', adresse_postale: 'Cotonou' },
}

describe('Préparation locale des identités du modèle CNSS', () => {
  it('propose les valeurs connues et leur provenance, jamais comme vérifiées', () => {
    const r = preparerIdentitesAccidentCnss(contexte)
    expect(r.employeur.numeroCnss).toMatchObject({ statut: 'a_confirmer', valeur: '0012' })
    expect(r.victime.naissance).toMatchObject({ statut: 'a_confirmer', valeur: '1990-01-01' })
    expect(r.victime.profession.source).toContain('profession à confirmer')
    expect(r.victime.adressePostale.valeur).toBe('Cotonou')
  })

  it('distingue information vide et lecture indisponible', () => {
    const absent = preparerIdentitesAccidentCnss({ ...contexte, employee: { ...contexte.employee, date_of_birth: null } })
    expect(absent.victime.naissance).toMatchObject({ statut: 'non_renseigne', valeur: null })
    const echec = preparerIdentitesAccidentCnss({ ...contexte, lectureEmployee: 'erreur' })
    expect(echec.victime.naissance).toMatchObject({ statut: 'indisponible', valeur: null, source: null })
  })

  it('ne choisit pas entre des numéros CNSS contradictoires', () => {
    const r = preparerIdentitesAccidentCnss({ ...contexte, entreprise: { ...contexte.entreprise, cnss_employer_number: '0023' } })
    expect(r.employeur.numeroCnss).toMatchObject({ statut: 'conflit', valeur: null })
  })

  it('ne réutilise aucune donnée d’un autre salarié ou d’une autre entreprise', () => {
    const autre = preparerIdentitesAccidentCnss({ ...contexte, employee: { ...contexte.employee, enterprise_id: 'e2' } })
    expect(autre.victime.nom).toMatchObject({ statut: 'indisponible', valeur: null })
    const mauvaiseFiche = preparerIdentitesAccidentCnss({ ...contexte, entreprise: { ...contexte.entreprise, id: 'e2' } })
    expect(mauvaiseFiche.employeur.nom.valeur).toBeNull()
    expect(mauvaiseFiche.victime.nom.valeur).toBeNull()
    const mauvaisSalarie = preparerIdentitesAccidentCnss({ ...contexte, employeeId: 's2' })
    expect(mauvaisSalarie.victime.nom.valeur).toBeNull()
  })

  it('ne fabrique pas sexe, pays d’origine ni ancienneté professionnelle', () => {
    const r = preparerIdentitesAccidentCnss(contexte)
    expect(r.victime).not.toHaveProperty('sexe')
    expect(r.victime).not.toHaveProperty('paysOrigine')
    expect(r.victime).not.toHaveProperty('ancienneteProfession')
  })
})
