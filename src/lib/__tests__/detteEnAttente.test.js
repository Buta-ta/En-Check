// src/lib/__tests__/detteEnAttente.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔴 ROUND 198 — LA DETTE NE DOIT PLUS ÊTRE MUETTE
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CES TESTS PROTÈGENT UN SILENCE, PAS UN CALCUL.
//    Ils ne vérifient aucun franc : ils vérifient que ce qui n'est pas payé
//    laisse une trace. Le jour où quelqu'un « simplifiera » en rendant `null`
//    quand il n'y a pas de taux, ces tests tomberont — et c'est tout l'objet.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  CODE_LIGNE_ATTENTE,
  detteEnAttente,
  heuresEnAttente,
  motifDeLAttente,
  ligneAttenteHeuresComplementaires,
  lignesAttenteHeuresComplementaires,
} from '../detteEnAttente'
import { RAISONS_HC, valoriserHeuresComplementaires } from '../valorisationHeuresComplementaires'
import { valoriserSemaineParSemaine } from '../valorisationHeuresComplementaires'

describe('1. ⚠️ Une dette sans taux n’est plus muette', () => {
  it('la ligne existe alors que la valorisation est refusée', () => {
    //  C'est EXACTEMENT le cas qui produisait `null` avant ce round.
    const v = valoriserHeuresComplementaires({ heures: 7, tauxHoraire: 1000, taux: null })
    expect(v.payable).toBe(false)
    const ligne = ligneAttenteHeuresComplementaires({ valorisation: v })
    expect(ligne).not.toBeNull()
    expect(ligne.code).toBe(CODE_LIGNE_ATTENTE)
  })

  it('elle porte les heures, et le montant zéro', () => {
    const v = valoriserHeuresComplementaires({ heures: 7, tauxHoraire: 1000, taux: null })
    const ligne = ligneAttenteHeuresComplementaires({ valorisation: v })
    expect(ligne.hours).toBe(7)
    expect(ligne.amount).toBe(0)
  })

  it('⚠️ `amount` est 0 et JAMAIS null — un null casserait tout le total', () => {
    const v = valoriserHeuresComplementaires({ heures: 7, tauxHoraire: 1000, taux: null })
    const ligne = ligneAttenteHeuresComplementaires({ valorisation: v })
    expect(ligne.amount).not.toBeNull()
    expect(typeof ligne.amount).toBe('number')
    expect(Number.isFinite(v.montant + ligne.amount)).toBe(true)
  })

  it('le libellé dit « en attente » et « à déterminer », pas « 0 F »', () => {
    const v = valoriserHeuresComplementaires({ heures: 7, tauxHoraire: 1000, taux: null })
    const ligne = ligneAttenteHeuresComplementaires({ valorisation: v })
    expect(ligne.label).toMatch(/en attente de taux/i)
    expect(ligne.label).toMatch(/à déterminer/i)
    expect(ligne.label).not.toMatch(/—\s*0\s*F/)
  })

  it('le libellé porte le nombre d’heures', () => {
    const v = valoriserHeuresComplementaires({ heures: 7, tauxHoraire: 1000, taux: null })
    expect(ligneAttenteHeuresComplementaires({ valorisation: v }).label).toContain('7 h')
  })

  it('la ligne est marquée `pending` — c’est ce que lira la clôture', () => {
    const v = valoriserHeuresComplementaires({ heures: 7, tauxHoraire: 1000, taux: null })
    expect(ligneAttenteHeuresComplementaires({ valorisation: v }).pending).toBe(true)
  })
})

describe('2. ⚠️ Une heure payée ne produit JAMAIS de ligne en attente', () => {
  const tauxFonde = {
    taux: 10,
    nature: 'convention',
    source_reference: 'Convention collective de branche',
    source_preuve: 'LU',
    article_cite: 'art. 12',
    date_effet: '2026-01-01',
    motif: 'Taux conventionnel relu',
  }

  it('taux fondé → payable, et aucune dette', () => {
    const v = valoriserHeuresComplementaires({
      heures: 7, tauxHoraire: 1000, taux: tauxFonde, dateReference: '2026-06-01',
    })
    expect(v.payable).toBe(true)
    expect(detteEnAttente(v)).toBe(false)
    expect(ligneAttenteHeuresComplementaires({ valorisation: v })).toBeNull()
  })

  it('aucune heure → aucune ligne en attente', () => {
    const v = valoriserHeuresComplementaires({ heures: 0, tauxHoraire: 1000, taux: null })
    expect(ligneAttenteHeuresComplementaires({ valorisation: v })).toBeNull()
  })

  it('valorisation absente → aucune ligne, et surtout pas de plantage', () => {
    expect(ligneAttenteHeuresComplementaires({ valorisation: null })).toBeNull()
    expect(detteEnAttente(null)).toBe(false)
    expect(heuresEnAttente(null)).toBe(0)
  })
})

describe('3. ⚠️ Le calcul par semaine ne compte pas deux fois', () => {
  it('une période entièrement non couverte remonte ses heures non versées', () => {
    const v = valoriserSemaineParSemaine({
      semaines: [{ lundi: '2026-03-02', complementaires: 4 }, { lundi: '2026-03-09', complementaires: 3 }],
      tauxHoraire: 1000,
      historique: [],
    })
    expect(v.payable).toBe(false)
    //  ⚠️ `heures` vaut 7 ET `heuresNonVersees` vaut 7 : les additionner
    //     donnerait 14 heures de dette pour 7 heures travaillées.
    expect(heuresEnAttente(v)).toBe(7)
    expect(ligneAttenteHeuresComplementaires({ valorisation: v }).hours).toBe(7)
  })

  it('une période partiellement couverte ne remonte que le reste', () => {
    const v = valoriserSemaineParSemaine({
      semaines: [{ lundi: '2026-03-02', complementaires: 4 }, { lundi: '2026-03-09', complementaires: 3 }],
      tauxHoraire: 1000,
      historique: [{
        id: 'a', taux: 10, nature: 'convention',
        source_reference: 'Convention', source_preuve: 'LU', article_cite: 'art. 5',
        date_effet: '2026-03-05', motif: 'convention de branche relue',
      }],
    })
    //  La semaine du 2 mars n'est couverte par aucun taux (il prend effet le 5).
    expect(v.heuresNonVersees).toBe(4)
    expect(heuresEnAttente(v)).toBe(4)
  })

  it('une période entièrement couverte ne produit aucune dette', () => {
    const v = valoriserSemaineParSemaine({
      semaines: [{ lundi: '2026-03-02', complementaires: 4 }],
      tauxHoraire: 1000,
      historique: [{
        id: 'a', taux: 10, nature: 'convention',
        source_reference: 'Convention', source_preuve: 'LU', article_cite: 'art. 5',
        date_effet: '2026-01-01', motif: 'convention de branche relue',
      }],
    })
    expect(detteEnAttente(v)).toBe(false)
    expect(ligneAttenteHeuresComplementaires({ valorisation: v })).toBeNull()
  })
})

describe('4. ⚠️ Le motif dit OÙ réparer, pas seulement que ça ne marche pas', () => {
  it('aucun taux → on nomme ce que la loi renvoie', () => {
    const v = valoriserHeuresComplementaires({ heures: 7, tauxHoraire: 1000, taux: null })
    const motif = motifDeLAttente(v)
    expect(motif).toMatch(/arrêté/i)
    expect(motif).toMatch(/convention de branche/i)
    expect(motif).toMatch(/restent dues/i)
  })

  it('taux douteux → c’est le texte qu’il faut relire, pas le taux qu’il faut refaire', () => {
    const m = motifDeLAttente({ raison: RAISONS_HC.TAUX_A_VERIFIER })
    expect(m).toMatch(/relu/i)
    expect(m).toMatch(/restent dues/i)
  })

  it('taux horaire inconnu → c’est la fiche du salarié qui manque', () => {
    const m = motifDeLAttente({ raison: RAISONS_HC.TAUX_HORAIRE_INCONNU })
    expect(m).toMatch(/taux horaire/i)
    expect(m).toMatch(/restent dues/i)
  })

  it('⚠️ chaque motif affirme que les heures restent dues', () => {
    for (const raison of Object.values(RAISONS_HC)) {
      if (raison === RAISONS_HC.HEURES_AUCUNES) continue
      expect(motifDeLAttente({ raison })).toMatch(/restent dues|reste due/i)
    }
  })
})

describe('5. Le paquet pour la paie', () => {
  it('rend les lignes, le drapeau et le total d’heures', () => {
    const v = valoriserHeuresComplementaires({ heures: 7, tauxHoraire: 1000, taux: null })
    const r = lignesAttenteHeuresComplementaires({ valorisation: v })
    expect(r.lignes).toHaveLength(1)
    expect(r.aUneDette).toBe(true)
    expect(r.heuresEnAttente).toBe(7)
  })

  it('sans dette : aucun tableau rempli, aucun drapeau', () => {
    const r = lignesAttenteHeuresComplementaires({ valorisation: null })
    expect(r.lignes).toEqual([])
    expect(r.aUneDette).toBe(false)
    expect(r.heuresEnAttente).toBe(0)
  })
})
