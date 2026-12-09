// ═══════════════════════════════════════════════════════════════════════════
// 🤝 « ON ASSUME » — l'arithmétique d'une décision
//
// ⚠️ LE DÉFAUT QUE CE FICHIER EMPÊCHE
//   Mes premières rectifications baissaient le net du salarié de 6 854 F
//   (avril) et 9 913 F (octobre). C'est une reprise sur salaire. La décision
//   dit le contraire : le salarié garde son net, l'employeur comble l'écart.
//   Un test qui ne vérifie que « le net est correct » ne verrait pas la
//   différence. Celui-ci vérifie l'ADDITION COMPLÈTE.
// ═══════════════════════════════════════════════════════════════════════════

import { it, expect } from 'vitest'
import { netAssume, verifierNetAssume } from '../priseEnCharge'

//  Les deux bulletins réels d'EN-NOUS, avant et après décision.
const AVRIL = {
  gross_salary: 264791,
  employee_contributions: 3000,
  income_tax: 26660,          // impôt DÛ (recalculé au barème béninois)
  total_deductions: 3000 + 26660 + 3000, // cotisations + impôt + retenues (1 000 fixe + 2 000 syndicale)
  net_salary: 241985,         // le net RÉELLEMENT versé en avril
  prise_en_charge_employeur: 9854,
}

const OCTOBRE = {
  gross_salary: 310433,
  employee_contributions: 12417,
  income_tax: 35400,
  total_deductions: 12417 + 35400 + 1000,
  net_salary: 272529,
  prise_en_charge_employeur: 10913,
}

it('AVRIL — le net versé est conservé, l’écart est porté par l’employeur', () => {
  const r = netAssume({ netVerse: 241985, impotDu: 26660, impotRetenu: 16806, cotisations: 3000 })
  expect(r.net).toBe(241985)
  expect(r.priseEnCharge).toBe(9854)
  expect(r.tropPercu).toBe(0)
})

it('OCTOBRE — même mécanique, écart plus grand', () => {
  const r = netAssume({ netVerse: 272529, impotDu: 35400, impotRetenu: 24487, cotisations: 12417 })
  expect(r.net).toBe(272529)
  expect(r.priseEnCharge).toBe(10913)
})

it('l’addition complète tient sur le bulletin d’avril', () => {
  const v = verifierNetAssume(AVRIL)
  expect(v.ok).toBe(true)
  expect(v.ecart).toBe(0)
  //  Contrôle à la main, pour que la formule du code ne soit pas la seule
  //  source : 264 791 − 3 000 − 3 000 − 26 660 + 9 854 = 241 985.
  expect(264791 - 3000 - 3000 - 26660 + 9854).toBe(241985)
})

it('l’addition complète tient sur le bulletin d’octobre', () => {
  const v = verifierNetAssume(OCTOBRE)
  expect(v.ok).toBe(true)
  expect(310433 - 12417 - 1000 - 35400 + 10913).toBe(272529)
})

it('SANS la prise en charge, le bulletin est FAUX — et le contrôle le dit', () => {
  //  ⚠️ C'est le test qui distingue une vraie prise en charge d'un net
  //     bricolé : si l'on retire la colonne, l'addition ne tombe plus juste.
  const v = verifierNetAssume({ ...AVRIL, prise_en_charge_employeur: 0 })
  expect(v.ok).toBe(false)
  expect(v.ecart).toBe(-9854)
  expect(v.message).toMatch(/Écart de -9854/)
})

it('un net AMOINDRI du montant de l’écart est détecté comme une reprise', () => {
  //  Mes premières rectifications : net 235 131 au lieu de 241 985.
  const v = verifierNetAssume({ ...AVRIL, net_salary: 235131 })
  expect(v.ok).toBe(false)
  expect(v.ecart).toBe(6854)
})

it('un impôt dû INFÉRIEUR au retenu est un trop-perçu, pas une prise en charge', () => {
  const r = netAssume({ netVerse: 100000, impotDu: 15000, impotRetenu: 20000 })
  expect(r.priseEnCharge).toBe(0)
  expect(r.tropPercu).toBe(5000)
})

it('des champs absents ne produisent pas NaN — ils produisent zéro', () => {
  const r = netAssume({})
  expect(r.net).toBe(0)
  expect(r.priseEnCharge).toBe(0)
  expect(Number.isNaN(r.controle)).toBe(false)
})
