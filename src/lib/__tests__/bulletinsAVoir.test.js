// ═══════════════════════════════════════════════════════════════════════════
// 👁️ UNE PÉRIODE = UN BULLETIN À L'ÉCRAN
//
// Défaut mesuré le 10/12/2026 : la fiche de BIYOKILA affichait DEUX bulletins
// d'avril (241 985 F sans prise en charge, et 241 985 F avec 9 854 F).
// Deux nets identiques, deux histoires : le salarié croit à un doublon.
// ═══════════════════════════════════════════════════════════════════════════

import { it, expect } from 'vitest'
import { bulletinRectificatifNonRemis, bulletinsAVoir, originalDe } from '../bulletinsAVoir'

const AVRIL = { period_start: '2026-04-01', period_end: '2026-04-30' }
const OCT = { period_start: '2026-10-01', period_end: '2026-10-31' }

const ORIGINAL = { ...AVRIL, id: 'o1', is_rectification: false, income_tax: 16806, created_at: '2026-04-15T14:55:41Z' }
const RECTIF = { ...AVRIL, id: 'r1', is_rectification: true, original_payslip_id: 'o1', income_tax: 26660, created_at: '2026-12-09T13:53:11Z' }

it('l’original et sa rectification ne font qu’UNE ligne : la rectification', () => {
  const vus = bulletinsAVoir([ORIGINAL, RECTIF])
  expect(vus).toHaveLength(1)
  expect(vus[0].id).toBe('r1')
  expect(vus[0].income_tax).toBe(26660)
})

it('l’ordre d’arrivée ne décide pas : la rectification gagne même en second', () => {
  //  ⚠️ La base trie par période : l'original peut arriver après. Un
  //     « premier arrivé, premier gardé » afficherait le mauvais bulletin
  //     une fois sur deux.
  expect(bulletinsAVoir([RECTIF, ORIGINAL])[0].id).toBe('r1')
  expect(bulletinsAVoir([ORIGINAL, RECTIF])[0].id).toBe('r1')
})

it('des périodes différentes ne se remplacent pas', () => {
  const vus = bulletinsAVoir([ORIGINAL, { ...OCT, id: 'o2', is_rectification: false }])
  expect(vus).toHaveLength(2)
  //  Du plus récent au plus ancien.
  expect(vus.map(v => v.period_start)).toEqual(['2026-10-01', '2026-04-01'])
})

it('sans rectification, l’original reste affiché', () => {
  const vus = bulletinsAVoir([ORIGINAL])
  expect(vus).toHaveLength(1)
  expect(vus[0].id).toBe('o1')
})

it('deux rectifications : la plus récente gagne', () => {
  const recente = { ...RECTIF, id: 'r2', created_at: '2026-12-10T08:00:00Z' }
  expect(bulletinsAVoir([RECTIF, recente])[0].id).toBe('r2')
  expect(bulletinsAVoir([recente, RECTIF])[0].id).toBe('r2')
})

it('une entrée vide ou nulle ne casse pas la liste', () => {
  expect(bulletinsAVoir([])).toEqual([])
  expect(bulletinsAVoir(null)).toEqual([])
  expect(bulletinsAVoir([null, ORIGINAL])).toHaveLength(1)
})

it('originalDe retrouve l’original, ou ne rend rien', () => {
  expect(originalDe(RECTIF, [ORIGINAL, RECTIF]).id).toBe('o1')
  expect(originalDe(RECTIF, [RECTIF])).toBeNull()
  expect(originalDe(ORIGINAL, [ORIGINAL])).toBeNull()
  expect(originalDe(null, [ORIGINAL])).toBeNull()
})

 it('une rectification établie non remise ne remplace pas l’original et ne doit pas être notifiée', () => {
  const nonRemise = { ...RECTIF, status: 'established' }
  expect(bulletinRectificatifNonRemis(nonRemise)).toBe(true)
  expect(bulletinsAVoir([ORIGINAL, nonRemise])).toEqual([ORIGINAL])
  expect(bulletinsAVoir([nonRemise, ORIGINAL])).toEqual([ORIGINAL])
  expect(bulletinRectificatifNonRemis({ ...RECTIF, status: 'sent' })).toBe(false)
  expect(bulletinRectificatifNonRemis(null)).toBe(false)
})
