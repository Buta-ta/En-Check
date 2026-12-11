// src/services/__tests__/contratTravailFicheBJ.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 188 — LE CONTRAT DE TRAVAIL ENTRE DANS LA FICHE BÉNIN
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUE CE TEST PROUVE, ET QUI N'EST PAS DANS LE TEST DU MODULE.
//
//    `contratTravail.test.js` vérifie que le calcul est juste. Il ne dit pas
//    d'où viennent les chiffres. Or c'est là que tout se joue : les durées
//    d'essai viennent de la CCT 2005, PAS de la loi 2017-05 — et un produit
//    qui écrit « la loi exige » sur un chiffre conventionnel se trompe de
//    source.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { obligationPays, FICHES } from '../../data/pays'
import { etatObligation } from '../../lib/moteurObligations'
import { sourcesDeLObligation } from '../../data/pays'
import { sourceFondeRegle } from '../../lib/socleJuridique'

describe('le domaine contrat_travail existe dans la fiche BJ', () => {
  const o = obligationPays('BJ', 'contrat_travail')

  it('l’obligation existe et vient de DEUX sources', () => {
    expect(o).toBeTruthy()
    expect(o.cle).toBe('contrat_travail_bj')
    expect(o.sources).toContain('loi_2017_05')
    expect(o.sources).toContain('cct_2005')
  })

  it('elle est PLANCHER_LEGAL : la CCT peut faire mieux, jamais moins', () => {
    expect(o.etat).toBe('PLANCHER_LEGAL')
    expect(o.forme.regles.length).toBeGreaterThanOrEqual(15)
  })
})

describe('les deux sources sont réellement lues', () => {
  it('la loi 2017-05 est LU, pas RESUME', () => {
    const s = FICHES.BJ.sources.find((x) => x.cle === 'loi_2017_05')
    expect(s.preuve).toBe('LU')
    expect(s.lu).toContain('64 articles')
  })

  it('la CCT 2005 est LU_PARTIELLEMENT — et elle le dit', () => {
    //  ⚠️ C'est la nuance qui compte : on a lu les articles 7 à 10 de la CCT,
    //     pas les 130. La fiche doit le montrer, pas l'arrondir à « LU ».
    const s = FICHES.BJ.sources.find((x) => x.cle === 'cct_2005')
    expect(s.preuve).toBe('LU_PARTIELLEMENT')
  })

  it('les deux sources fondent bien la règle', () => {
    const { resolues, introuvables } = sourcesDeLObligation('BJ', obligationPays('BJ', 'contrat_travail'))
    expect(introuvables).toEqual([])
    expect(resolues.every((s) => sourceFondeRegle(s).ok)).toBe(true)
  })
})

describe('l’obligation est opposable — le produit peut s’en servir', () => {
  it('état utilisable quand on lui passe les sources résolues', () => {
    //  ⚠️ `etatObligation` ne résout pas les clés lui-même : il reçoit les
    //     sources DÉJÀ résolues. L'appeler avec l'obligation seule renvoie
    //     « aucune source » — mon premier test le faisait, et il avait tort.
    const o = obligationPays('BJ', 'contrat_travail')
    const { resolues } = sourcesDeLObligation('BJ', o)
    expect(etatObligation(o, resolues).utilisable).toBe(true)
  })
})

describe('les chiffres de la CCT sont attribués à la CCT', () => {
  const o = obligationPays('BJ', 'contrat_travail')
  const essais = o.forme.regles.filter((r) => r.cle.startsWith('essai_'))

  it('les quatre règles d’essai citent la CCT', () => {
    expect(essais.length).toBeGreaterThanOrEqual(4)
    for (const r of essais) expect(r.article).toContain('CCT 2005')
  })

  it('AUCUNE règle d’essai ne cite la loi 2017-05 comme source de durée', () => {
    //  ⚠️ C'est le test qui empêche la confusion la plus probable : la loi
    //     (art. 9) renvoie à la convention, elle ne fixe pas 1 mois / 3 mois.
    const durees = essais.filter((r) => ['essai_execution', 'essai_maitrise_cadre',
      'essai_occasionnel_saisonnier'].includes(r.cle))
    for (const r of durees) {
      expect(r.article).not.toContain('loi 2017-05')
      expect(r.article).toContain('CCT')
    }
  })

  it('la fiche explique que la loi ne fixe pas la durée', () => {
    const r = o.forme.non_fixe_par_la_loi.find((x) => x.cle === 'duree_essai_loi')
    expect(r).toBeTruthy()
    expect(r.motif).toContain('CCT 2005')
    expect(r.motif).toContain('arrêté')
  })
})

describe('le temps partiel — la règle qui commande le seuil heures sup', () => {
  const o = obligationPays('BJ', 'contrat_travail')
  const tp = o.forme.regles.find((r) => r.cle === 'temps_partiel_seuil')

  it('le seuil est un cinquième de la durée légale, art. 14', () => {
    expect(tp.valeur).toBeCloseTo(0.2, 5)
    expect(tp.article).toContain('art. 14')
  })

  it('la conséquence sur les heures sup est écrite DANS la fiche', () => {
    //  ⚠️ Ce n'est pas au module seul de le dire : quelqu'un qui lit la fiche
    //     doit comprendre pourquoi 39 h n'est pas du temps partiel.
    expect(tp.consequence).toContain('heures COMPLÉMENTAIRES')
    expect(tp.consequence).toContain('pas des heures supplémentaires')
  })
})

describe('ce que la fiche refuse de trancher sur le contrat', () => {
  const o = obligationPays('BJ', 'contrat_travail')
  const cles = o.forme.non_fixe_par_la_loi.map((x) => x.cle)

  it('les heures complémentaires sont déclarées absentes', () => {
    expect(cles).toContain('heures_complementaires')
  })

  it('l’apprentissage et le travailleur étranger aussi', () => {
    expect(cles).toContain('contrat_apprentissage')
    expect(cles).toContain('contrat_etranger')
  })

  it('la fiche dit qu’un contrat verbal est valable', () => {
    const texte = (o.avertissements || []).join(' ')
    expect(texte).toContain('VERBAL')
    expect(texte).toContain('CDI sans écrit')
  })

  it('la fiche dit que le CDD est renouvelable sans limite', () => {
    const texte = (o.avertissements || []).join(' ')
    expect(texte).toContain('INDÉFINIMENT')
    expect(texte).toContain('ne convertit rien en CDI')
  })
})
