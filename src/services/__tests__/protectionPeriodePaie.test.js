import { describe, expect, it } from 'vitest'
import { protectionPeriodePaie } from '../protectionPeriodePaie'

const employeeId = '30000000-0000-4000-8000-000000000001'
const periodStart = '2026-12-01'
const periodEnd = '2026-12-02'
const verrouExact = { du: periodStart, au: periodEnd }

function protections({ etats = ['libre', 'libre'], verrous = [] } = {}) {
  return {
    statut: 'disponible',
    parEmploye: {
      [employeeId]: {
        statut: 'disponible',
        jours: Object.fromEntries([periodStart, periodEnd].map((date, index) => [date, {
          date, etat: etats[index], verrousPeriode: verrous,
        }])),
      },
    },
  }
}

describe('protectionPeriodePaie', () => {
  it('traite une lecture absente ou incomplète comme indisponible et bloquante', () => {
    expect(protectionPeriodePaie(null, employeeId, periodStart, periodEnd)).toMatchObject({
      etat: 'indisponible', niveau: 'gris', bloque: true, verrouPeriodeExacte: false,
    })
    expect(protectionPeriodePaie({ statut: 'chargement', parEmploye: {} }, employeeId, periodStart, periodEnd).etat)
      .toBe('indisponible')
  })

  it('agrège une période libre et distingue un verrou correspondant exactement à la plage', () => {
    const libre = protectionPeriodePaie(protections(), employeeId, periodStart, periodEnd)
    expect(libre).toMatchObject({ etat: 'libre', niveau: 'bleu', bloque: false, verrouPeriodeExacte: false })

    const verrouille = protectionPeriodePaie(protections({ verrous: [verrouExact] }), employeeId, periodStart, periodEnd)
    expect(verrouille).toMatchObject({ etat: 'verrouillee', niveau: 'vert', bloque: true, verrouPeriodeExacte: true })
    expect(verrouille.verrousPeriode).toEqual([verrouExact])
  })

  it('ne rend pas déverrouillable une protection de date sans verrou exact', () => {
    const resultat = protectionPeriodePaie(protections({ etats: ['verrouillee', 'libre'] }), employeeId, periodStart, periodEnd)
    expect(resultat).toMatchObject({ etat: 'verrouillee', bloque: true, verrouPeriodeExacte: false })
  })

  it('donne priorité à une paie établie sur le verrou de période', () => {
    const resultat = protectionPeriodePaie(protections({ etats: ['etablie', 'verrouillee'], verrous: [verrouExact] }), employeeId, periodStart, periodEnd)
    expect(resultat).toMatchObject({ etat: 'etablie', niveau: 'rouge', bloque: true, verrouPeriodeExacte: true })
  })
})
