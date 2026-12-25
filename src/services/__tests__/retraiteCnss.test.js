import { describe, expect, it } from 'vitest'
import { dateAgeRetraite, dateAvantMois, prochainRappelRetraite } from '../retraiteCnss'

describe('préparation retraite CNSS', () => {
  it('ne calcule le repère qu’à partir d’une date civile valide', () => {
    expect(dateAgeRetraite('1968-02-29', 60)).toBe('2028-02-29')
    expect(dateAgeRetraite('1969-02-29', 60)).toBeNull()
    expect(dateAgeRetraite('', 60)).toBeNull()
  })

  it('soustrait les mois calendaires en bornant le jour au dernier jour du mois', () => {
    expect(dateAvantMois('2027-03-31', 1)).toBe('2027-02-28')
    expect(dateAvantMois('2028-03-31', 1)).toBe('2028-02-29')
  })

  it('renvoie la prochaine échéance configurée sans calculer un droit à pension', () => {
    expect(prochainRappelRetraite({
      dateNaissance: '1967-03-20', leadMonths: [12, 6, 3], aujourdHui: new Date('2026-11-08T12:00:00Z'),
    })).toEqual({ milestoneDate: '2027-03-20', reminderDate: '2026-12-20', state: 'planned' })
  })

  it('marque le rappel comme à préparer lorsqu’une étape est déjà due', () => {
    expect(prochainRappelRetraite({
      dateNaissance: '1967-03-20', leadMonths: [12, 6, 3], aujourdHui: new Date('2026-12-21T12:00:00Z'),
    })).toMatchObject({ milestoneDate: '2027-03-20', state: 'due' })
  })

  it('ne retourne pas de rappel si la date cible est passée', () => {
    expect(prochainRappelRetraite({ dateNaissance: '1960-01-01', aujourdHui: new Date('2026-11-08T12:00:00Z') })).toBeNull()
  })
})
