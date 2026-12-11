// src/services/__tests__/plafondJournalierPays.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 185 — LE PLAFOND DE 12 H VIENT DU PAYS, PAS DU PRODUIT
// ═══════════════════════════════════════════════════════════════════════════
//
// Le défaut corrigé, en une phrase : le produit appliquait un seuil de 8 h
// qu'AUCUN texte béninois ne prévoit, et il facturait en « heures
// supplémentaires » une journée qui dépassait en réalité le plafond légal.
//
// Ces tests figent les trois règles :
//   1. le plafond se LIT dans la fiche pays (Bénin : 12 h, art. 146) ;
//   2. l'entreprise peut le BAISSER, jamais le relever ;
//   3. un dépassement est un CONSTAT, pas une majoration inventée.

import { describe, it, expect } from 'vitest'
import {
  plafondJournalierPays,
  resoudrePlafondJournalier,
  controlerPlafondJournee,
  expliquerPlafondJournalier,
} from '../plafondJournalierPays'

describe('plafondJournalierPays — la source est la fiche pays', () => {
  it('lit les 12 h du Bénin, avec son article', () => {
    const p = plafondJournalierPays('BJ')
    expect(p).not.toBeNull()
    expect(p.valeur).toBe(12)
    expect(p.article).toBe('art. 146')
  })

  it('sait que ce plafond inclut les heures supplémentaires', () => {
    //  ⚠️ Ce n'est PAS une durée normale de 12 h. La confondre paierait
    //     douze heures au tarif normal, alors que la loi dit « durée
    //     EFFECTIVE, heures supplémentaires comprises ».
    expect(plafondJournalierPays('BJ').nature).toBe('plafond_heures_sup_comprises')
  })

  it('rend null pour un pays qui ne déclare rien — jamais un 8 de repli', () => {
    //  ⚠️ Un plafond inventé fabrique une infraction imaginaire chez une
    //     entreprise qui n'a rien fait de mal.
    expect(plafondJournalierPays('CM')).toBeNull()
    expect(plafondJournalierPays('ZZ')).toBeNull()
    expect(plafondJournalierPays(null)).toBeNull()
    expect(plafondJournalierPays('')).toBeNull()
  })
})

describe('resoudrePlafondJournalier — l\'entreprise peut baisser, jamais relever', () => {
  it('applique le plafond du pays quand l\'entreprise n\'a rien saisi', () => {
    const r = resoudrePlafondJournalier('BJ', null)
    expect(r.valeur).toBe(12)
    expect(r.source).toBe('pays')
    expect(r.refus).toBeUndefined()
  })

  it('accepte une valeur PLUS BASSE : c\'est une protection supplémentaire', () => {
    //  Baisser le plafond est un choix légitime de l'employeur. Rien ne
    //  l'interdit, et le produit ne doit pas le traiter comme une erreur.
    const r = resoudrePlafondJournalier('BJ', 10)
    expect(r.valeur).toBe(10)
    expect(r.source).toBe('entreprise')
    expect(r.refus).toBeUndefined()
  })

  it('REFUSE de relever le plafond et conserve celui du pays', () => {
    //  ⚠️ Le cas qui compte. Accepter 14 h reviendrait à autoriser une
    //     infraction par un champ de formulaire.
    const r = resoudrePlafondJournalier('BJ', 14)
    expect(r.valeur).toBe(12)
    expect(r.source).toBe('pays')
    expect(r.refus).toBeDefined()
    expect(r.refus.valeurDemandee).toBe(14)
    expect(r.refus.motif).toContain('12 h')
    expect(r.refus.motif).toContain('art. 146')
  })

  it('ne refuse pas 12 h pile : c\'est le plafond, pas un dépassement', () => {
    const r = resoudrePlafondJournalier('BJ', 12)
    expect(r.valeur).toBe(12)
    expect(r.refus).toBeUndefined()
  })

  it('ignore une saisie absurde au lieu de la traduire en zéro', () => {
    //  ⚠️ `Number(null) === 0` et `Number('') === 0` : le piège classique.
    //     Un plafond à zéro signalerait toutes les journées comme illégales.
    for (const saisie of [null, undefined, '', 0, -5, 'beaucoup', NaN]) {
      const r = resoudrePlafondJournalier('BJ', saisie)
      expect(r.valeur).toBe(12)
      expect(r.source).toBe('pays')
    }
  })

  it('laisse un pays muet sans plafond, et applique celui de l\'entreprise s\'il existe', () => {
    expect(resoudrePlafondJournalier('CM', null)).toEqual({
      valeur: null, source: 'pays_muet', article: null,
    })
    const avecEntreprise = resoudrePlafondJournalier('CM', 10)
    expect(avecEntreprise.valeur).toBe(10)
    expect(avecEntreprise.source).toBe('entreprise')
    //  Pas d'article : ce plafond n'est pas légal, il est maison.
    expect(avecEntreprise.article).toBeNull()
  })
})

describe('controlerPlafondJournee — la journée du 10/12 d\'Hippo', () => {
  const SEIZE_H_52 = 16 * 3600 + 52 * 60 + 46 // 16 h 52 min 46 s
  const plafondBJ = resoudrePlafondJournalier('BJ', null)

  it('signale un dépassement de 4 h 53 sur la journée réelle', () => {
    const c = controlerPlafondJournee(SEIZE_H_52, plafondBJ)
    expect(c).not.toBeNull()
    expect(c.plafondHeures).toBe(12)
    expect(c.article).toBe('art. 146')
    //  16,8794 h − 12 h = 4,8794 h ≈ 4 h 53
    expect(c.depassementHeures).toBeCloseTo(4.88, 1)
    //  16 h 52 min 46 s − 12 h = 4 h 52 min 46 s → arrondi à la minute = 4 h 53
    expect(c.texte).toContain('4 h 53')
    expect(c.texte).toContain('art. 146')
  })

  it('ne signale rien pour une journée sous le plafond', () => {
    expect(controlerPlafondJournee(8 * 3600, plafondBJ)).toBeNull()
    expect(controlerPlafondJournee(10 * 3600, plafondBJ)).toBeNull()
  })

  it('ne signale pas 12 h pile', () => {
    //  ⚠️ Le plafond est atteint, pas dépassé. Un signe près, on créerait
    //     une fausse infraction sur chaque journée de 12 h.
    expect(controlerPlafondJournee(12 * 3600, plafondBJ)).toBeNull()
  })

  it('ne signale rien quand le pays ne déclare aucun plafond', () => {
    //  Une ignorance n'est pas une conformité — mais elle n'est pas non plus
    //  une infraction. On ne signale pas ce qu'on ne sait pas mesurer.
    expect(controlerPlafondJournee(SEIZE_H_52, resoudrePlafondJournalier('CM', null)))
      .toBeNull()
    expect(controlerPlafondJournee(SEIZE_H_52, null)).toBeNull()
  })

  it('parle d\'un dépassement, jamais d\'une heure supplémentaire', () => {
    //  ⚠️ C'est le cœur de la correction : la même journée ne doit plus être
    //     présentée comme « 8 h 52 d'heures sup à 35 % ».
    const c = controlerPlafondJournee(SEIZE_H_52, plafondBJ)
    expect(c.texte).toContain('hors cadre légal')
    //  La phrase dit « ce n'est PAS une majoration à payer » — la négation
    //  est le message. Ce qu'on interdit, c'est de la PRÉSENTER comme telle.
    expect(c.texte).toContain("n'est pas une majoration à payer")
    expect(c.gravite).toBe('depassement_plafond_legal')
  })
})

describe('expliquerPlafondJournalier — ce qu\'un écran de réglages peut dire', () => {
  it('explique le plafond béninois sans le confondre avec un seuil', () => {
    const e = expliquerPlafondJournalier('BJ')
    expect(e.connu).toBe(true)
    expect(e.valeur).toBe(12)
    expect(e.texte).toContain('12 h')
    expect(e.texte).toContain('art. 146')
    expect(e.texte).toContain('baisser')
    expect(e.texte).toContain('jamais le relever')
    //  Le mot qui a coûté cher : 12 h n'est PAS le seuil de déclenchement.
    expect(e.texte).toContain('se décomptent à la semaine')
  })

  it('dit clairement qu\'un pays muet n\'est pas un pays conforme', () => {
    const e = expliquerPlafondJournalier('CM')
    expect(e.connu).toBe(false)
    expect(e.texte).toContain('invente pas')
    expect(e.texte).toContain('ignorance')
  })
})
