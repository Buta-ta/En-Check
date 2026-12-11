// src/lib/__tests__/guideSaisieTaux.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧭 ROUND 197 — LE GUIDE POSE LES MARCHES AVANT DE DEMANDER LE CHIFFRE
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUE CES TESTS PROTÈGENT, ET POURQUOI ILS SONT ÉCRITS AINSI.
//
//   Un test qui se contenterait de vérifier que les trois branches existent ne
//   protégerait rien : le jour où quelqu'un ajoutera `AUCUN: '10'` dans un
//   dictionnaire de défauts, tous les tests passeraient encore.
//
//   Ces tests vérifient donc trois choses inconfortables :
//     ① l'ORDRE — la convention est demandée AVANT le taux ;
//     ② le REFUS — aucun parcours ne propose de valeur par défaut ;
//     ③ la FORMULATION — on n'écrit pas « la loi ne dit rien ».
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  REPONSE_CONVENTION,
  PREMIERE_QUESTION,
  CE_QUE_DIT_LA_LOI,
  parcoursDeSaisie,
  PAS_DE_VALEUR_PAR_DEFAUT,
} from '../guideSaisieTaux'
import { MARCHE } from '../echelleDesSources'

describe('guide de saisie — la première question est la convention, jamais le taux', () => {
  it('la question porte sur la convention collective', () => {
    expect(PREMIERE_QUESTION.cle).toBe('convention')
    expect(PREMIERE_QUESTION.intitule).toMatch(/convention collective/i)
  })

  it('⚠️ le mot « taux » n’apparaît pas dans la question elle-même', () => {
    // Le piège d'origine : « Taux de majoration : [____] % » reçoit toujours
    // un chiffre. La question ne doit pas en contenir l'invitation.
    expect(PREMIERE_QUESTION.intitule.toLowerCase()).not.toContain('taux')
  })

  it('propose exactement les trois réponses, et « oui » en premier', () => {
    const codes = PREMIERE_QUESTION.reponses.map(r => r.code)
    expect(codes).toEqual([
      REPONSE_CONVENTION.OUI,
      REPONSE_CONVENTION.NON,
      REPONSE_CONVENTION.JE_NE_SAIS_PAS,
    ])
  })

  it('chaque réponse annonce ce que le produit fera ensuite', () => {
    for (const reponse of PREMIERE_QUESTION.reponses) {
      expect(reponse.suite.length).toBeGreaterThan(40)
    }
  })
})

describe('guide de saisie — le parcours selon la réponse', () => {
  it('« oui » → marche convention, taux saisissable', () => {
    const p = parcoursDeSaisie({ reponseConvention: REPONSE_CONVENTION.OUI, conventionConnue: true })
    expect(p.marche).toBe(MARCHE.CONVENTION)
    expect(p.natureDonnee).toBe('convention')
    expect(p.peutSaisirUnTaux).toBe(true)
    expect(p.avertissement).toBeNull()
  })

  it('« oui mais je ne la retrouve pas » → ⚠️ le champ reste FERMÉ', () => {
    // Le piège le plus courant : « je sais qu'il y a une convention, je mets
    // 10 % en attendant ». Ce 10 % resterait en base comme conventionnel, avec
    // un article inventé — et serait ensuite cité comme la preuve que la
    // convention dit 10 %. Dire « ne saisissez pas » en laissant le champ
    // ouvert serait une contradiction : l'écran gagne toujours.
    const p = parcoursDeSaisie({ reponseConvention: REPONSE_CONVENTION.OUI, conventionConnue: false })
    expect(p.peutSaisirUnTaux).toBe(false)
    expect(p.avertissement).not.toBeNull()
    expect(p.avertissement).toMatch(/fermé/i)
    expect(p.avertissement).toMatch(/article/i)
  })

  it('« oui » avec la convention sous les yeux → le champ s’ouvre', () => {
    const p = parcoursDeSaisie({ reponseConvention: REPONSE_CONVENTION.OUI, conventionConnue: true })
    expect(p.peutSaisirUnTaux).toBe(true)
  })

  it('« non » → marche entreprise, taux saisissable, étiqueté', () => {
    const p = parcoursDeSaisie({ reponseConvention: REPONSE_CONVENTION.NON })
    expect(p.marche).toBe(MARCHE.ENTREPRISE)
    expect(p.natureDonnee).toBe('entreprise')
    expect(p.peutSaisirUnTaux).toBe(true)
    expect(p.etapes.map(e => e.cle)).toEqual(['motiver', 'dater', 'qualifier'])
  })

  it('« non » → la motivation est obligatoire, et l’étape le dit', () => {
    const p = parcoursDeSaisie({ reponseConvention: REPONSE_CONVENTION.NON })
    const motiver = p.etapes.find(e => e.cle === 'motiver')
    expect(motiver.libelle).toMatch(/10 caractères/i)
  })

  it('« non » → l’étape de qualification dit que ce n’est pas du droit', () => {
    const p = parcoursDeSaisie({ reponseConvention: REPONSE_CONVENTION.NON })
    const qualifier = p.etapes.find(e => e.cle === 'qualifier')
    expect(qualifier.libelle).toMatch(/décision d’entreprise/i)
    expect(qualifier.libelle).toMatch(/opposable/i)
  })

  it('« je ne sais pas » → aucune saisie, et les heures restent comptées', () => {
    const p = parcoursDeSaisie({ reponseConvention: REPONSE_CONVENTION.JE_NE_SAIS_PAS })
    expect(p.peutSaisirUnTaux).toBe(false)
    expect(p.natureDonnee).toBeNull()
    expect(p.avertissement).toMatch(/COMPTÉES/i)
    expect(p.avertissement).toMatch(/NON VALORISÉES/i)
  })

  it('⚠️ une absence de taux ne fait jamais disparaître des heures', () => {
    const p = parcoursDeSaisie({ reponseConvention: REPONSE_CONVENTION.JE_NE_SAIS_PAS })
    expect(p.avertissement).toMatch(/dues/i)
  })

  it('« je ne sais pas » signifie encore chercher', () => {
    const p = parcoursDeSaisie({ reponseConvention: REPONSE_CONVENTION.JE_NE_SAIS_PAS })
    expect(p.marche).toBe(MARCHE.MARCHE)
    expect(p.etapes.map(e => e.cle)).toContain('chercher')
  })

  it('une réponse absente ne plante pas — elle retombe sur « je ne sais pas »', () => {
    const p = parcoursDeSaisie({})
    expect(p.peutSaisirUnTaux).toBe(false)
    expect(p.avertissement).toMatch(/COMPTÉES/i)
  })

  it('aucun parcours ne renvoie de valeur numérique de taux', () => {
    // La garde la plus importante de ce fichier : si quelqu'un ajoute un jour
    // `tauxParDefaut: 10`, ce test le refuse, quel que soit son nom.
    const reponses = Object.values(REPONSE_CONVENTION)
    for (const reponseConvention of reponses) {
      const p = parcoursDeSaisie({ reponseConvention })
      const champsNumeriques = Object.entries(p).filter(([, v]) => typeof v === 'number')
      expect(champsNumeriques).toEqual([])
    }
  })
})

describe('guide de saisie — la formulation de ce que dit la loi', () => {
  it('⚠️ l’énoncé ne contient PAS « la loi ne dit rien »', () => {
    // ⚠️ On ne teste QUE `taux` — le champ `ce_qu_on_ne_dit_pas` a précisément
    // pour rôle de citer la phrase pour la réfuter. Confondre les deux ferait
    // échouer le test sur la réfutation elle-même, ce qui pousserait à
    // supprimer la réfutation plutôt qu'à corriger l'énoncé. (C'est arrivé.)
    expect(CE_QUE_DIT_LA_LOI.taux).not.toMatch(/la loi ne dit rien/i)
  })

  it('la réfutation nomme la phrase interdite pour la refuser explicitement', () => {
    expect(CE_QUE_DIT_LA_LOI.ce_qu_on_ne_dit_pas).toMatch(/la loi ne dit rien/i)
    expect(CE_QUE_DIT_LA_LOI.ce_qu_on_ne_dit_pas).toMatch(/faux/i)
  })

  it('on écrit que la loi RENVOIE à un arrêté', () => {
    expect(CE_QUE_DIT_LA_LOI.taux).toMatch(/renvoie/i)
    expect(CE_QUE_DIT_LA_LOI.taux).toMatch(/arrêté/i)
  })

  it('on dit ce que la loi fixe vraiment : le plafond du dixième', () => {
    expect(CE_QUE_DIT_LA_LOI.plafond).toMatch(/dixième/i)
    expect(CE_QUE_DIT_LA_LOI.plafond).toMatch(/469\/2004/)
  })

  it('on dit le mur des 40 h, et ce qui se passe au-delà', () => {
    expect(CE_QUE_DIT_LA_LOI.mur).toMatch(/40/)
    expect(CE_QUE_DIT_LA_LOI.mur).toMatch(/supplémentaires/i)
  })

  it('⚠️ aucun taux chiffré n’est présenté comme applicable', () => {
    const tout = [CE_QUE_DIT_LA_LOI.plafond, CE_QUE_DIT_LA_LOI.mur, CE_QUE_DIT_LA_LOI.taux].join(' ')
    expect(tout).not.toMatch(/\b(10|12|15|25|35)\s*(%|pour cent)/)
  })
})

describe('guide de saisie — le refus de la valeur par défaut est écrit', () => {
  it('le refus est explicite', () => {
    expect(PAS_DE_VALEUR_PAR_DEFAUT.refus).toBe(true)
  })

  it('il donne au moins trois raisons, dont l’argument du plafond', () => {
    expect(PAS_DE_VALEUR_PAR_DEFAUT.pourquoi.length).toBeGreaterThanOrEqual(3)
    const raisons = PAS_DE_VALEUR_PAR_DEFAUT.pourquoi.join(' ')
    expect(raisons).toMatch(/plafond/i)
    expect(raisons).toMatch(/tiers/i)
    expect(raisons).toMatch(/dixième/i)
  })

  it('il nomme les quatre voisins étudiés, pour que l’argument ait une origine', () => {
    const raisons = PAS_DE_VALEUR_PAR_DEFAUT.pourquoi.join(' ')
    for (const pays of ['Côte d’Ivoire', 'Togo', 'Sénégal', 'Cameroun']) {
      expect(raisons).toContain(pays)
    }
  })

  it('il dit ce qu’on fait à la place : compter, ne pas verser, demander', () => {
    expect(PAS_DE_VALEUR_PAR_DEFAUT.ce_qu_on_fait).toMatch(/compte/i)
    expect(PAS_DE_VALEUR_PAR_DEFAUT.ce_qu_on_fait).toMatch(/verse/i)
    expect(PAS_DE_VALEUR_PAR_DEFAUT.ce_qu_on_fait).toMatch(/demande/i)
  })
})
