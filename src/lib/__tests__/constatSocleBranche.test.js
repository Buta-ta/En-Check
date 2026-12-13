// src/lib/__tests__/constatSocleBranche.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — CE QUE LE SOCLE PEUT PORTER, ET CE QU'IL NE PEUT PAS
// ═══════════════════════════════════════════════════════════════════════════
// Ces tests ne vérifient pas un calcul : ils vérifient une HONNÊTETÉ. Le
// produit ne doit jamais dire « branché » quand il ne l'est pas, ni « aucune
// règle » quand il n'a simplement pas le droit de regarder.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { constatSocle, DOMAINES_BRANCHABLES } from '../constatSocleBranche'

describe('1. ⚠️ Sans droit de lecture, on ne conclut RIEN', () => {
  it('un compte client ne reçoit pas « aucune règle »', () => {
    const c = constatSocle({ regles: [], lectureAutorisee: false })
    expect(c.etat).toBe('illisible')
    expect(c.total).toBeNull()
    expect(c.phrase).toContain('pas la même chose que')
  })

  it('⚠️ « illisible » n’est pas « vide » : le total est null, pas 0', () => {
    const c = constatSocle({ lectureAutorisee: false })
    //  0 voudrait dire « j'ai regardé, il n'y a rien ». null dit « je n'ai pas
    //  pu regarder ». La distinction est la même que partout dans ce dépôt.
    expect(c.total).not.toBe(0)
    expect(c.total).toBeNull()
  })
})

describe('2. Le super-admin lit, et le verdict est chiffré', () => {
  const regles = [
    { domaine: 'majorations_heures_sup', cle: 'majoration_41_48' },
    { domaine: 'majorations_heures_sup', cle: 'majoration_49_plus' },
    { domaine: 'duree_hebdomadaire', cle: 'duree_hebdomadaire' },
  ]

  it('compte les règles lues', () => {
    const c = constatSocle({ regles, lectureAutorisee: true })
    expect(c.etat).toBe('lisible')
    expect(c.total).toBe(3)
  })

  it('⚠️ AUCUN domaine n’est « branché », parce qu’aucun calcul ne lit le socle', () => {
    const c = constatSocle({ regles, lectureAutorisee: true })
    expect(c.branches).toBe(0)
    expect(c.parDomaine.every((d) => d.branche === false)).toBe(true)
    expect(c.phrase).toContain('enregistré, pas branché')
  })

  it('les règles présentes sont rattachées à leur domaine', () => {
    const c = constatSocle({ regles, lectureAutorisee: true })
    const maj = c.parDomaine.find((d) => d.domaine === 'majorations_heures_sup')
    expect(maj.reglesEnBase).toBe(2)
  })
})

describe('3. Ce qui peut être branché, et ce qui ne peut pas', () => {
  it('les majorations et la durée hebdo sont branchables', () => {
    const branchables = DOMAINES_BRANCHABLES.filter((d) => d.peutBrancher).map((d) => d.domaine)
    expect(branchables).toContain('majorations_heures_sup')
    expect(branchables).toContain('duree_hebdomadaire')
    expect(branchables).toContain('plafond_journalier')
  })

  it('🔴 le taux des heures complémentaires ne l’est PAS, et le dit', () => {
    const taux = DOMAINES_BRANCHABLES.find((d) => d.domaine === 'taux_heures_complementaires')
    expect(taux.peutBrancher).toBe(false)
    expect(taux.blocage).toContain('aucun texte national')
  })

  it('🔴 une règle « entreprise » ne peut pas l’être : ni colonne, ni lecture', () => {
    const ent = DOMAINES_BRANCHABLES.find((d) => d.domaine === 'regle_entreprise_quelconque')
    expect(ent.peutBrancher).toBe(false)
    expect(ent.blocage).toContain('entreprise_id')
    expect(ent.blocage).toContain('RLS')
  })

  it('chaque domaine dit ce que le calcul lit AUJOURD’HUI', () => {
    for (const d of DOMAINES_BRANCHABLES) {
      expect(d.litAujourdhui).toBeTruthy()
      expect(d.pourquoi.length).toBeGreaterThan(40)
    }
  })
})

describe('4. Le compte rendu ne se contredit pas', () => {
  it('branchable + nonBranchable = tous les domaines', () => {
    const c = constatSocle({ regles: [], lectureAutorisee: true })
    expect(c.branchable.length + c.nonBranchable.length).toBe(c.parDomaine.length)
  })

  it('socle vide et super-admin : « 0 règle », pas « illisible »', () => {
    const c = constatSocle({ regles: [], lectureAutorisee: true })
    expect(c.etat).toBe('lisible')
    expect(c.total).toBe(0)
    expect(c.phrase).toContain('0 règle(s) lue(s)')
  })
})
