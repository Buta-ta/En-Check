import { describe, expect, it } from 'vitest'
import { agregerDureeTravailPeriodes } from '../dureeTravailPeriodes'

const badge = (employee_id, check_type, check_time) => ({ employee_id, check_type, check_time })

describe('agregerDureeTravailPeriodes', () => {
  it('agrège les sessions confirmées en semaines civiles lundi-dimanche', () => {
    const pointages = [
      badge('e1', 'in', '2026-06-01T08:00:00Z'), badge('e1', 'out', '2026-06-01T16:00:00Z'),
      badge('e1', 'in', '2026-06-02T08:00:00Z'), badge('e1', 'out', '2026-06-02T16:00:00Z'),
      badge('e1', 'in', '2026-06-08T08:00:00Z'), badge('e1', 'out', '2026-06-08T16:00:00Z'),
    ]
    const [employe] = Object.values(agregerDureeTravailPeriodes({
      pointages, fuseau: 'UTC', debut: '2026-06-01', fin: '2026-06-08',
      seuilHebdomadaireHeures: 40, plafondHebdomadaireHeures: 60,
      contingentAnnuelHeures: 240, complet: true,
    }))
    expect(employe.semaines).toHaveLength(2)
    expect(employe.semaines[0]).toMatchObject({ lundi: '2026-06-01', heures: 16 })
    expect(employe.heuresAnnee).toBe(24)
    expect(employe.complet).toBe(true)
  })

  it('déduit les pauses fournies et ne compte pas les entrées sans sortie', () => {
    const pointages = [
      badge('e1', 'in', '2026-06-01T08:00:00Z'), badge('e1', 'out', '2026-06-01T17:00:00Z'),
      badge('e1', 'in', '2026-06-02T08:00:00Z'),
    ]
    const [employe] = Object.values(agregerDureeTravailPeriodes({
      pointages, pausesMinutes: { e1: { '2026-06-01': 60 } }, fuseau: 'UTC',
      debut: '2026-06-01', fin: '2026-06-02', seuilHebdomadaireHeures: 8,
      plafondHebdomadaireHeures: 60, complet: false,
    }))
    expect(employe.heuresAnnee).toBe(8)
    expect(employe.pointagesIncomplets).toBe(1)
    expect(employe.heuresSupplementairesAnneeEstimees).toBe(0)
    expect(employe.complet).toBe(false)
  })

  it('conserve un contingent inconnu comme inconnu, sans faux zéro ni dépassement', () => {
    const pointages = [
      badge('e1', 'in', '2026-06-01T07:00:00Z'), badge('e1', 'out', '2026-06-01T18:00:00Z'),
      badge('e1', 'in', '2026-06-02T07:00:00Z'), badge('e1', 'out', '2026-06-02T18:00:00Z'),
    ]
    const [employe] = Object.values(agregerDureeTravailPeriodes({
      pointages, fuseau: 'UTC', debut: '2026-06-01', fin: '2026-06-07',
      seuilHebdomadaireHeures: null, plafondHebdomadaireHeures: null,
      contingentAnnuelHeures: null, plafondJournalierHeures: null, complet: true,
    }))
    expect(employe.complet).toBe(true)
    expect(employe.heuresAnnee).toBe(22)
    expect(employe.seuilHebdomadaireHeures).toBeNull()
    expect(employe.contingentAnnuelHeures).toBeNull()
    expect(employe.heuresSupplementairesAnneeEstimees).toBeNull()
    expect(employe.depassementContingentHeures).toBeNull()
    expect(employe.approcheContingent).toBe(false)
    expect(employe.semaines[0].heuresSupplementairesEstimees).toBeNull()
  })

  it('signale un dépassement hebdomadaire confirmé et ne compte le contingent annuel que sur une semaine entière', () => {
    const pointages = []
    for (let jour = 1; jour <= 6; jour += 1) {
      const date = `2026-06-${String(jour).padStart(2, '0')}`
      pointages.push(badge('e1', 'in', `${date}T07:00:00Z`), badge('e1', 'out', `${date}T18:00:00Z`))
    }
    const [employe] = Object.values(agregerDureeTravailPeriodes({
      pointages, fuseau: 'UTC', debut: '2026-06-01', fin: '2026-06-07',
      seuilHebdomadaireHeures: 40, plafondHebdomadaireHeures: 60,
      contingentAnnuelHeures: 240, complet: true,
    }))
    expect(employe.semaines[0].heures).toBe(66)
    expect(employe.semaines[0].depassementPlafondSecondes).toBe(6 * 3600)
    expect(employe.heuresSupplementairesAnneeEstimees).toBe(26)
    expect(employe.depassementContingentHeures).toBe(0)
    expect(employe.approcheContingent).toBe(false)
  })

  it('signale l’approche du contingent à 90 %, sans la confondre avec un dépassement', () => {
    const pointages = []
    for (let semaine = 0; semaine < 9; semaine += 1) {
      for (let jour = 0; jour < 6; jour += 1) {
        const date = new Date(Date.UTC(2026, 0, 5 + semaine * 7 + jour)).toISOString().slice(0, 10)
        pointages.push(badge('e1', 'in', `${date}T07:00:00Z`), badge('e1', 'out', `${date}T18:00:00Z`))
      }
    }
    const [employe] = Object.values(agregerDureeTravailPeriodes({
      pointages, fuseau: 'UTC', debut: '2026-01-05', fin: '2026-03-08',
      seuilHebdomadaireHeures: 40, contingentAnnuelHeures: 240, complet: true,
    }))
    expect(employe.heuresSupplementairesAnneeEstimees).toBe(234)
    expect(employe.approcheContingent).toBe(true)
    expect(employe.depassementContingentHeures).toBe(0)
  })

  it('refuse d’attribuer une garde qui chevauche minuit à une seule journée', () => {
    const pointages = [
      badge('e1', 'in', '2026-06-01T22:00:00Z'), badge('e1', 'out', '2026-06-02T06:00:00Z'),
    ]
    const [employe] = Object.values(agregerDureeTravailPeriodes({
      pointages, fuseau: 'UTC', debut: '2026-06-01', fin: '2026-06-02', complet: true,
    }))
    expect(employe.heuresAnnee).toBe(0)
    expect(employe.pointagesIncomplets).toBe(1)
  })
})
