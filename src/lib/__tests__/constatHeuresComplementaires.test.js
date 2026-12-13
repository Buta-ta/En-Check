// src/lib/__tests__/constatHeuresComplementaires.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 190 — LE CONSTAT QUE L'ÉCRAN AFFICHE, ET CE QU'IL TAIT
// ═══════════════════════════════════════════════════════════════════════════
// Ce module est la couche entre le calcul et l'écran. Les tests portent donc
// sur deux choses : les CHIFFRES qu'il rend, et les PHRASES qu'il refuse de
// rendre (aucun montant, aucun taux inventé).
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { constatHeuresComplementaires } from '../constatHeuresComplementaires'

const salarie = (id, extra = {}) => ({
  id,
  first_name: 'Ada',
  last_name: id.toUpperCase(),
  matricule: `ENN-${id}`,
  enterprise_id: 'ent-1',
  ...extra,
})

const ligne = (employee, dateStr, heures) => ({
  employee,
  dateStr,
  totalSecondes: heures * 3600,
})

const pays = new Map([['ent-1', 'BJ']])

describe('le constat nomme les heures complémentaires d’un temps partiel', () => {
  it('20 h de contrat, 30 h travaillées → 10 h complémentaires', () => {
    const c = constatHeuresComplementaires({
      lignes: [ligne(salarie('a'), '2026-03-16', 30)],
      paysParEntreprise: pays,
      heuresContractuellesParEmploye: new Map([['a', 20]]),
    })
    expect(c.parEmploye).toHaveLength(1)
    expect(c.parEmploye[0].heuresComplementaires).toBe(10)
    expect(c.parEmploye[0].tempsPartiel).toBe(true)
    expect(c.total.heuresComplementaires).toBe(10)
    expect(c.aQuelqueChose).toBe(true)
  })

  it('un temps plein ne produit rien — et ne gonfle pas le total', () => {
    const c = constatHeuresComplementaires({
      lignes: [ligne(salarie('b'), '2026-03-16', 38)],
      paysParEntreprise: pays,
      heuresContractuellesParEmploye: new Map([['b', 40]]),
    })
    expect(c.parEmploye[0].heuresComplementaires).toBe(0)
    expect(c.aQuelqueChose).toBe(false)
    expect(c.total.salariesTempsPartiel).toBe(0)
  })

  it('⚠️ une durée inconnue n’est PAS un temps plein : elle est dite', () => {
    const c = constatHeuresComplementaires({
      lignes: [ligne(salarie('c'), '2026-03-16', 30)],
      paysParEntreprise: pays,
      //  aucune entrée dans la Map
    })
    expect(c.parEmploye[0].contratConnu).toBe(false)
    expect(c.parEmploye[0].heuresComplementaires).toBe(0)
    expect(c.total.salariesADureeInconnue).toBe(1)
    expect(c.parEmploye[0].phrases[0].niveau).toBe('inconnu')
    expect(c.parEmploye[0].phrases[0].texte).toContain('durée contractuelle')
  })
})

describe('⭐ le constat ne produit AUCUN taux, AUCUN montant', () => {
  it('le taux est déclaré inconnu, à tous les niveaux', () => {
    const c = constatHeuresComplementaires({
      lignes: [ligne(salarie('d'), '2026-03-16', 30)],
      paysParEntreprise: pays,
      heuresContractuellesParEmploye: new Map([['d', 20]]),
    })
    expect(c.tauxComplementairesConnu).toBe(false)
    expect(c.parEmploye[0].tauxConnu).toBe(false)
  })

  it('aucune valeur monétaire ne sort du module', () => {
    const c = constatHeuresComplementaires({
      lignes: [ligne(salarie('e'), '2026-03-16', 30)],
      paysParEntreprise: pays,
      heuresContractuellesParEmploye: new Map([['e', 20]]),
    })
    //  Le test balaie les CLÉS et les VALEURS NUMÉRIQUES : un champ
    //  « montant » ajouté par distraction le ferait tomber.
    const cles = Object.keys(c.parEmploye[0]).join(' ').toLowerCase()
    expect(cles).not.toMatch(/montant|salaire|remuneration|majoration/)
    const json = JSON.stringify(c)
    expect(json).not.toMatch(/"montant"|"salaire"|"tauxMajoration"/)
  })

  it('la phrase des heures complémentaires dit que le taux relève de la convention', () => {
    const c = constatHeuresComplementaires({
      lignes: [ligne(salarie('f'), '2026-03-16', 25)],
      paysParEntreprise: pays,
      heuresContractuellesParEmploye: new Map([['f', 20]]),
    })
    const phrase = c.parEmploye[0].phrases.find((p) => p.niveau === 'a_calculer')
    expect(phrase).toBeTruthy()
    expect(phrase.texte).toContain('COMPLÉMENTAIRES')
    expect(phrase.texte).toContain('convention collective')
    //  ⚠️ Le mot « supplémentaire » doit apparaître en NÉGATION : c'est
    //     précisément la confusion qu'on veut empêcher.
    expect(phrase.texte).toContain('ne sont pas des heures')
  })
})

describe('les deux plafonds de l’arrêté 469 sont distingués', () => {
  it('le dixième dépassé produit sa phrase, et pas celle du mur', () => {
    const c = constatHeuresComplementaires({
      lignes: [ligne(salarie('g'), '2026-03-16', 23)],
      paysParEntreprise: pays,
      heuresContractuellesParEmploye: new Map([['g', 20]]),
    })
    const niveaux = c.parEmploye[0].phrases.map((p) => p.niveau)
    expect(niveaux).toContain('depassement')
    expect(niveaux).not.toContain('mur')
    expect(c.parEmploye[0].depassementDixieme).toBe(1)
  })

  it('atteindre la durée légale produit la phrase du mur', () => {
    const c = constatHeuresComplementaires({
      lignes: [ligne(salarie('h'), '2026-03-16', 40)],
      paysParEntreprise: pays,
      heuresContractuellesParEmploye: new Map([['h', 30]]),
    })
    expect(c.parEmploye[0].semainesAuMur).toBe(1)
    const mur = c.parEmploye[0].phrases.find((p) => p.niveau === 'mur')
    expect(mur.texte).toContain('avenant')
    //  ⚠️ Le mur n'est pas « des heures à payer » : la phrase doit renvoyer au
    //     contrat, pas à la paie.
    expect(mur.texte).toContain('réviser')
  })

  it('le mur passe avant le plafond dans le tri', () => {
    const c = constatHeuresComplementaires({
      lignes: [
        ligne(salarie('i'), '2026-03-16', 23), // dépassement simple
        ligne(salarie('j'), '2026-03-16', 40), // mur, contrat de 30 h
      ],
      paysParEntreprise: pays,
      heuresContractuellesParEmploye: new Map([['i', 20], ['j', 30]]),
    })
    expect(c.parEmploye[0].employeeId).toBe('j')
  })
})

describe('les lignes sans salarié ne cassent rien', () => {
  it('une ligne sans employee est ignorée sans lever', () => {
    const c = constatHeuresComplementaires({
      lignes: [{ dateStr: '2026-03-16', totalSecondes: 3600 }, null],
      paysParEntreprise: pays,
    })
    expect(c.parEmploye).toEqual([])
    expect(c.aQuelqueChose).toBe(false)
  })

  it('un pays inconnu ne fabrique pas de barème — le constat reste muet', () => {
    const c = constatHeuresComplementaires({
      lignes: [ligne(salarie('k'), '2026-03-16', 30)],
      paysParEntreprise: new Map(),
      heuresContractuellesParEmploye: new Map([['k', 20]]),
    })
    //  Le barème de repli existe, mais il n'est PAS présenté comme légal.
    expect(c.parEmploye[0].pays).toBeNull()
  })
})
