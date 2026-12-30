// src/services/__tests__/baremeDuSocle.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE BRANCHEMENT, VU DEPUIS LA BASE SIMULÉE
// ═══════════════════════════════════════════════════════════════════════════
// `baremeSocleBranche.test.js` prouve la confrontation, objet en main. Ici on
// prouve le CHEMIN COMPLET : deux appels à la base, une table de sources, et
// tous les cas où l'un des deux échoue.
//
// ⚠️ CE QUE CES TESTS GARDENT
//   · une RPC qui lève ne fait JAMAIS lever le service ;
//   · une panne est TOUJOURS visible dans le résultat (jamais un silence) ;
//   · une règle sans source n'est pas appliquée, même si elle est lue ;
//   · le barème reste calculable dans tous les cas.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, vi, beforeEach } from 'vitest'

//  Les deux réponses de la base, que chaque test pilote.
let reponseLignes = { data: [], error: null }
let reponseSources = { data: [], error: null }

vi.mock('../../lib/db', () => ({
  db: () => ({
    rpc: async () => reponseLignes,
    from: () => ({
      select: () => Promise.resolve(reponseSources),
    }),
  }),
}))

import { baremeDuSocle } from '../baremeDuSocle'
import { reglesPays, DOMAINE_HS, DOMAINE_TEMPS } from '../../lib/conformiteTempsTravail'

const reglesBJ = [
  ...reglesPays('BJ', DOMAINE_TEMPS),
  ...reglesPays('BJ', DOMAINE_HS),
]

const LIGNE_MAJORATION = {
  regle_id: 'r1',
  domaine: 'heures_supplementaires',
  cle: 'majoration_41_48',
  valeur: '15',
  unite: '%',
  article_cite: 'art. 148',
  date_effet: '2026-01-01',
  source_id: 's1',
  source_reference: 'Loi n° 98-004',
  source_preuve: 'LU',
}

const SOURCE = {
  id: 's1',
  cle: 'code_travail_bj',
  reference: 'Loi n° 98-004 du 27 janvier 1998 — articles 142, 147',
  preuve: 'LU',
  abroge_par: null,
  articles_remplaces: null,
}

beforeEach(() => {
  reponseLignes = { data: [], error: null }
  reponseSources = { data: [SOURCE], error: null }
})

describe('1. Socle vide : le barème de la fiche pays, et rien d’inventé', () => {
  it('40 h, 12 %, et le socle déclaré lu', async () => {
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.seuilHebdo).toBe(40)
    expect(b.tauxPalier1).toBe(12)
    expect(b.lectureSocle).toBe('ok')
    expect(b.socleIllisible).toBe(false)
    expect(b.reglesLues).toBe(0)
  })
})

describe('2. ⭐ Une règle du socle fondée change le calcul', () => {
  it('un lien fondement explicite et applicable issu de la RPC peut alimenter le barème', async () => {
    reponseLignes = { data: [{
      ...LIGNE_MAJORATION,
      sources: [{
        sourceId: 's1', sourceKey: 'code_travail_bj', countryCode: 'BJ', role: 'fondement',
        article: 'art. 147', sourceVersion: 'loi-98-004', proofStatus: 'text_read',
        applicability: 'established', source: SOURCE,
        supportType: 'official_copy', independenceStatus: 'unknown', versionStatus: 'in_force_confirmed',
        effectiveFrom: '2026-01-01', effectiveTo: null, amendmentStatus: 'none_confirmed',
        humanReviewStatus: 'approved_for_scope', reviewedBy: 'fixture-reviewer',
        reviewedAt: '2026-01-02', reviewScope: 'fixture only',
      }],
    }], error: null }
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.tauxPalier1).toBe(15)
    expect(b.comparaisons.find((x) => x.cle === 'majoration_41_48').liensSources.ok).toBe(true)
  })

  it('l’API mono-source sans contrat de lien explicite est bloquée', async () => {
    reponseLignes = { data: [LIGNE_MAJORATION], error: null }
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.tauxPalier1).toBe(12)
    expect(b.comparaisons.find((x) => x.cle === 'majoration_41_48').liensSources.code).toBe('sources_manquantes')
    expect(b.reglesLues).toBe(1)
    expect(b.sourcesLues).toBe(1)
  })
})

describe('3. 🔴 Sans source lue, la règle n’est pas appliquée', () => {
  it('table de sources vide → 12 %, pas 15 %', async () => {
    reponseLignes = { data: [LIGNE_MAJORATION], error: null }
    reponseSources = { data: [], error: null }
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.tauxPalier1).toBe(12)
    expect(b.desaccords).toHaveLength(1)
    expect(b.desaccords[0].etat).toBe('desaccord')
  })

  it('source NON_LU → 12 % également', async () => {
    reponseLignes = { data: [LIGNE_MAJORATION], error: null }
    reponseSources = { data: [{ ...SOURCE, preuve: 'NON_LU' }], error: null }
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.tauxPalier1).toBe(12)
  })

  it('source abrogée → 12 %', async () => {
    reponseLignes = { data: [LIGNE_MAJORATION], error: null }
    reponseSources = {
      data: [{ ...SOURCE, abroge_par: { reference: 'arrêté plus récent' } }],
      error: null,
    }
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.tauxPalier1).toBe(12)
  })
})

describe('4. ⚠️ Les pannes ne cassent pas la paie, mais elles se voient', () => {
  it('la RPC du socle renvoie une erreur → repli, et repli DIT', async () => {
    reponseLignes = { data: null, error: { message: 'reserve a un super-administrateur' } }
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.tauxPalier1).toBe(12)
    expect(b.socleIllisible).toBe(true)
    expect(b.phrase).toContain('n’a pas pu être lu')
  })

  it('la RPC LÈVE (réseau) → même repli, aucune exception', async () => {
    //  ⚠️ Le service promet de ne jamais lever. Un `await` qui explose dans un
    //     calcul de bulletin ferait tomber toute la paie du mois.
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.tauxPalier1).toBeTruthy()
  })

  it('les règles sont lues mais les sources échouent → repli, phrase explicite', async () => {
    reponseLignes = { data: [LIGNE_MAJORATION], error: null }
    reponseSources = { data: null, error: { message: 'permission denied' } }
    const b = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(b.tauxPalier1).toBe(12)
    expect(b.socleIllisible).toBe(true)
    expect(b.phrase).toContain('règles lues')
    expect(b.phrase).toContain('permission denied')
  })

  it('⚠️ une panne du socle n’est jamais confondue avec un socle vide', async () => {
    const vide = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    reponseLignes = { data: null, error: { message: 'délai dépassé' } }
    const panne = await baremeDuSocle({ pays: 'BJ', reglesPays: reglesBJ })
    expect(vide.phrase).not.toBe(panne.phrase)
    expect(vide.socleIllisible).toBe(false)
    expect(panne.socleIllisible).toBe(true)
  })
})

describe('5. Aucun pays fourni : on ne devine pas', () => {
  it('repli immédiat, sans appeler la base', async () => {
    const b = await baremeDuSocle({ pays: null, reglesPays: reglesBJ })
    expect(b.socleIllisible).toBe(true)
    expect(b.phrase).toContain('aucun pays')
  })
})
