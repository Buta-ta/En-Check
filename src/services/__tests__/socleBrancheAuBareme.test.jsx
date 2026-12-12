// src/services/__tests__/socleBrancheAuBareme.test.jsx
// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — CE QUE LE SOCLE CHANGE VRAIMENT DANS LE BARÈME
// ═══════════════════════════════════════════════════════════════════════════
//
// `baremeDuSocle` a ses propres tests, `baremeAvecSocle` aussi. Ce fichier ne
// les répète pas : il prouve le BRANCHEMENT — qu'une valeur du socle ARRIVE
// dans le barème que la paie utilise, et qu'un désaccord entre la fiche et la
// base ne se règle pas en silence.
//
// ⚠️ LA QUESTION À LAQUELLE CE FICHIER RÉPOND
//   « Le socle est branché » ne veut rien dire si le chiffre du socle est
//   ignoré. On vérifie donc un CAS CONCRET : la fiche dit 25 %, le socle dit
//   30 % et le fonde sur un article lu → le barème rend 30 % ET un désaccord.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, vi, beforeEach } from 'vitest'

const socle = vi.hoisted(() => ({ lignes: [], sources: [], echec: null }))

vi.mock('../../lib/db', () => ({
  db: () => ({
    rpc: async () => (
      socle.echec
        ? { data: null, error: { message: socle.echec } }
        : { data: socle.lignes, error: null }
    ),
    from: () => ({
      select: async () => (
        socle.echecSources
          ? { data: null, error: { message: socle.echecSources } }
          : { data: socle.sources, error: null }
      ),
    }),
  }),
}))

const { baremeDuSocle } = await import('../baremeDuSocle')
const { baremeHebdomadaire } = await import('../../lib/decompteHebdomadaire')

const FICHE = [
  { cle: 'duree_hebdomadaire', valeur: 40, unite: 'heures', article: 'art. 142' },
  { cle: 'majoration_41_48', valeur: 25, unite: 'pourcentage', article: 'art. 147', seuilPalier: 48 },
  { cle: 'majoration_au_dela_48', valeur: 50, unite: 'pourcentage', article: 'art. 147' },
]

const SOURCE = {
  id: 'src-1',
  cle: 'loi-2017-05',
  reference: 'Loi n° 2017-05 du 29 août 2017',
  preuve: 'LU',
  abroge_par: null,
  articles_remplaces: null,
  lu_le: '2026-09-01',
}

function ligne(cle, valeur, surcharge = {}) {
  return {
    //  ⚠️ `domaine` n'est pas décoratif : `normaliserLignes` écarte toute ligne
    //     qui n'en porte pas. Un fixture sans domaine ne prouve rien du tout —
    //     il prouve que le filtre marche.
    domaine: 'heures_supplementaires',
    cle,
    valeur,
    unite: 'pourcentage',
    article_cite: 'art. 147',
    source_id: 'src-1',
    nature_regle: 'legale',
    date_effet: '2020-01-01',
    ...surcharge,
  }
}

beforeEach(() => {
  socle.lignes = []
  socle.sources = [SOURCE]
  socle.echec = null
  socle.echecSources = null
})

describe('1. Le socle est VRAIMENT lu, et il arrive au barème', () => {
  it('sans socle, le barème est celui de la fiche', async () => {
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.seuilHebdo).toBe(40)
    expect(b.tauxPalier1).toBe(25)
    expect(b.origineSocle).toBe(0)
  })

  it('🔴 avec un socle qui dit 30 %, le barème rend 30 %', async () => {
    socle.lignes = [ligne('majoration_41_48', 30)]
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.tauxPalier1).toBe(30)
    expect(b.origineSocle).toBe(1)
  })

  it('⚠️ et le désaccord avec la fiche est NOMMÉ, pas absorbé', async () => {
    socle.lignes = [ligne('majoration_41_48', 30)]
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.desaccords).toHaveLength(1)
    expect(b.desaccords[0].cle).toBe('majoration_41_48')
  })

  it('un socle d’accord avec la fiche ne crée pas de désaccord', async () => {
    socle.lignes = [ligne('majoration_41_48', 25)]
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.desaccords).toHaveLength(0)
    expect(b.origineSocle).toBe(1)
  })
})

describe('2. 🔴 Une source qu’on ne peut pas fonder ne fonde rien', () => {
  it('preuve NON_LU → la valeur du socle est écartée', async () => {
    socle.sources = [{ ...SOURCE, preuve: 'NON_LU' }]
    socle.lignes = [ligne('majoration_41_48', 30)]
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.tauxPalier1).toBe(25)
    expect(b.origineSocle).toBe(0)
  })

  it('source abrogée → la valeur du socle est écartée', async () => {
    socle.sources = [{ ...SOURCE, abroge_par: 'Loi n° 2020-01' }]
    socle.lignes = [ligne('majoration_41_48', 30)]
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.tauxPalier1).toBe(25)
  })
})

describe('3. Quand le socle ne répond pas, le calcul continue ET le dit', () => {
  it('la RPC échoue → barème de la fiche, `socleIllisible` vrai', async () => {
    socle.echec = 'permission denied for function encheck_socle_lignes'
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.tauxPalier1).toBe(25)
    expect(b.socleIllisible).toBe(true)
    expect(b.lectureSocle).toBe('erreur')
  })

  it('les sources échouent → on ne suppose pas qu’elles fondent', async () => {
    socle.echecSources = 'timeout'
    socle.lignes = [ligne('majoration_41_48', 30)]
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.socleIllisible).toBe(true)
    expect(b.tauxPalier1).toBe(25)
  })

  it('⚠️ la phrase de repli dit que la base n’a pas répondu', async () => {
    socle.echec = 'timeout'
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(String(b.phrase).toLowerCase()).toMatch(/socle|base|règle/)
  })
})

describe('4. Le repli par défaut du produit n’est pas une règle lue', () => {
  it('un pays sans fiche ET sans socle ne prétend pas venir du pays', () => {
    //  `baremeHebdomadaire([])` retombe sur `BAREME_REPLI`. La page ne
    //  retire les champs du formulaire que si `source === 'pays'` : ce test
    //  fixe cette frontière, qui protège le formulaire d'un pays muet.
    const b = baremeHebdomadaire([])
    expect(b.source).not.toBe('pays')
  })
})

describe('5. ⚖️ R7 — l’âge de la preuve arrive AVEC le barème', () => {
  it('une source lue récemment rend un barème frais', async () => {
    socle.lignes = [ligne('majoration_41_48', 25)]
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.fraicheur.ton).toBe('frais')
    expect(b.fraicheurTexte).toBeNull()
  })

  it('🔴 une source lue il y a deux ans est SIGNALÉE, sans retirer la règle', async () => {
    socle.sources = [{ ...SOURCE, lu_le: '2024-01-01' }]
    socle.lignes = [ligne('majoration_41_48', 30)]
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })

    //  ⚠️ La règle s'applique TOUJOURS : le droit ne périme pas en un an.
    expect(b.tauxPalier1).toBe(30)
    //  ⚠️ Mais l'écran peut dire depuis quand personne ne l'a relue.
    expect(b.fraicheur.ton).toBe('ancien')
    expect(b.fraicheurTexte).toContain('plus d’un an')
  })

  it('⚠️ une source sans date de lecture rend la fraîcheur INCONNUE, pas fraîche', async () => {
    socle.sources = [{ ...SOURCE, lu_le: null }]
    socle.lignes = [ligne('majoration_41_48', 30)]
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.fraicheur.ton).toBe('inconnu')
    expect(b.tauxPalier1).toBe(30)
  })

  it('⚠️ un barème sans aucune règle du socle ne se prétend pas daté', async () => {
    //  `aucune` ≠ `frais`. C'est une fiche pays : elle n'a pas de date de
    //  lecture, parce que ce n'est pas une preuve lue, c'est du code.
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: FICHE })
    expect(b.fraicheur.ton).toBe('aucune')
    expect(b.fraicheurTexte).toBeNull()
  })
})
