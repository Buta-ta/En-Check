// ═══════════════════════════════════════════════════════════════════════════
// 🔎 CONTRÔLE D'INTÉGRITÉ D'UN BULLETIN — les cas réels, pas des cas d'école
//
// Chaque test ci-dessous reproduit une ligne QUI EXISTE en base, avec ses
// valeurs exactes. Si un de ces tests passe sur des données inventées, il ne
// prouve rien — il faut donc les vrais chiffres.
//
// ⚠️ LE TEST QUI COMPTE LE PLUS est le premier : il décrit avril 2026 tel
//    qu'il est, et il exige que le diagnostic le SIGNALE. Un contrôle qui ne
//    déclenche pas sur le seul bulletin qu'on sait faux ne sert à rien.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  ALERTES, paysDuCalcul, nombreDeTranches, ditRemis, diagnostiquerBulletin, diagnostiquerLot,
} from '../integriteBulletin'

const BENIN = 'BJ'

/** Avril 2026 — BIYOKILA, tel qu'il est en base (FP-202604-0001). */
const avril = {
  status: 'sent',
  sent_at: '2026-04-15T14:55:41.373+00:00',
  impot_a_verifier: false,
  details: {
    taxation: {
      config: {
        countryCode: 'CMR',
        taxBrackets: [{ tax_rate: 50, min_amount: 200000, max_amount: 300000, bracket_order: 2 }],
      },
    },
  },
}

/** Avril 2026 — la version corrigée : les 5 tranches béninoises. */
const avrilCorrige = {
  ...avril,
  details: {
    taxation: {
      config: {
        countryCode: 'BEN',
        taxBrackets: [1, 2, 3, 4, 5].map((o) => ({ bracket_order: o })),
      },
    },
  },
}

/** Octobre 2026 — BIYOKILA, calculé au Bénin, 5 tranches. */
const octobre = {
  status: 'sent',
  sent_at: '2026-11-28T08:42:42.637+00:00',
  impot_a_verifier: false,
  details: {
    taxation: {
      config: {
        countryCode: 'BEN',
        taxBrackets: [1, 2, 3, 4, 5].map((o) => ({ bracket_order: o })),
      },
    },
  },
}

/** Mars 2026 — BAYLE : « remis », jamais daté, 0 F, unique en base. */
const marsBayle = {
  status: 'sent',
  sent_at: null,
  impot_a_verifier: false,
  details: { taxation: { config: { countryCode: 'BEN', taxBrackets: [1] } } },
}

describe('integriteBulletin — lecture du bulletin', () => {
  it('lit le pays du calcul DANS le bulletin, pas dans la fiche entreprise', () => {
    //  ⚠️ Le bulletin écrit en TROIS lettres (config pays), l'entreprise en
    //     DEUX. `paysDuCalcul` normalise : `BEN` → `BJ`, `CMR` → `CM`.
    expect(paysDuCalcul(avril)).toBe('CM')
    expect(paysDuCalcul(octobre)).toBe('BJ')
  })

  it('NE CONFOND PAS BJ ET BEN — le piège qui aurait rendu le contrôle inutile', () => {
    //  Avant normalisation, `'BEN' !== 'BJ'` sur CHAQUE bulletin béninois :
    //  le contrôle aurait crié au loup partout, et on l'aurait coupé.
    const b = { status: 'sent', sent_at: '2026-01-01', details: { taxation: { config: { countryCode: 'BEN', taxBrackets: [1] } } } }
    const d = diagnostiquerBulletin(b, { paysEntreprise: 'BJ' })
    expect(d.alertes.find((a) => a.code === ALERTES.PAYS_INCOHERENT)).toBeUndefined()
  })

  it('rend null quand le bulletin ne dit pas son pays — et ne devine pas', () => {
    expect(paysDuCalcul({})).toBeNull()
    expect(paysDuCalcul(null)).toBeNull()
    expect(paysDuCalcul({ details: { taxation: { config: { countryCode: '  ' } } } })).toBeNull()
  })

  it('compte les tranches réellement lues', () => {
    expect(nombreDeTranches(avril)).toBe(1)
    expect(nombreDeTranches(octobre)).toBe(5)
    expect(nombreDeTranches({})).toBeNull()
  })
})

describe('integriteBulletin — le pays du calcul', () => {
  it('AVRIL : signale que le barème appliqué est camerounais sur une entreprise béninoise', () => {
    const d = diagnostiquerBulletin(avril, { paysEntreprise: BENIN })
    const alerte = d.alertes.find((a) => a.code === ALERTES.PAYS_INCOHERENT)
    expect(alerte).toBeDefined()
    expect(alerte.message).toContain('CM')
    expect(alerte.message).toContain('BJ')
    expect(d.bloquant).toBe(true)
  })

  it('OCTOBRE : ne signale rien, parce qu’il n’y a rien à signaler', () => {
    const d = diagnostiquerBulletin(octobre, { paysEntreprise: BENIN })
    expect(d.alertes.find((a) => a.code === ALERTES.PAYS_INCOHERENT)).toBeUndefined()
    expect(d.bloquant).toBe(false)
  })

  it('ne dit RIEN quand le pays de l’entreprise est inconnu — se taire n’est pas absoudre', () => {
    const d = diagnostiquerBulletin(avril, {})
    expect(d.alertes.find((a) => a.code === ALERTES.PAYS_INCOHERENT)).toBeUndefined()
  })

  it('ne dit rien non plus quand le bulletin ne dit pas son pays', () => {
    const d = diagnostiquerBulletin({ status: 'sent', sent_at: '2026-01-01' }, { paysEntreprise: BENIN })
    expect(d.alertes.find((a) => a.code === ALERTES.PAYS_INCOHERENT)).toBeUndefined()
  })

  it('accepte la casse et les espaces, parce qu’un code pays n’est pas une phrase', () => {
    const b = { ...avril, details: { taxation: { config: { countryCode: ' bj ' } } } }
    const d = diagnostiquerBulletin(b, { paysEntreprise: 'bj' })
    expect(d.alertes.find((a) => a.code === ALERTES.PAYS_INCOHERENT)).toBeUndefined()
  })
})

describe('integriteBulletin — « remis » sans date', () => {
  it('MARS : signale le bulletin remis et jamais daté', () => {
    const d = diagnostiquerBulletin(marsBayle, { paysEntreprise: BENIN })
    expect(d.alertes.find((a) => a.code === ALERTES.REMIS_SANS_DATE)).toBeDefined()
  })

  it('un vrai « remis » daté ne déclenche pas', () => {
    const d = diagnostiquerBulletin(octobre, { paysEntreprise: BENIN })
    expect(d.alertes.find((a) => a.code === ALERTES.REMIS_SANS_DATE)).toBeUndefined()
  })

  it('un brouillon non remis ne déclenche pas', () => {
    const d = diagnostiquerBulletin({ status: 'draft', sent_at: null }, {})
    expect(d.alertes.find((a) => a.code === ALERTES.REMIS_SANS_DATE)).toBeUndefined()
  })

  it('ditRemis reconnaît le statut, et rien d’autre', () => {
    expect(ditRemis({ status: 'sent' })).toBe(true)
    expect(ditRemis({ status: 'draft' })).toBe(false)
    expect(ditRemis({})).toBe(false)
  })
})

describe('integriteBulletin — zéro tranche', () => {
  it('zéro tranche est INCONNU, pas nul — et bloque', () => {
    const b = { status: 'sent', sent_at: '2026-01-01', details: { taxation: { config: { countryCode: 'BEN', taxBrackets: [] } } } }
    const d = diagnostiquerBulletin(b, { paysEntreprise: BENIN })
    const alerte = d.alertes.find((a) => a.code === ALERTES.AUCUN_BAREME)
    expect(alerte).toBeDefined()
    expect(alerte.message).toContain('INCONNU')
    expect(d.bloquant).toBe(true)
  })

  it('LE TROU QUE PERSONNE NE VOYAIT : « vérifié » + zéro tranche restait remettable', () => {
    //  `impotEstAVerifier` rend false quand la config dit `impot_a_verifier:false`.
    //  Avec zéro tranche, l'impôt vaut alors 0 SANS AUCUN DOUTE SIGNALÉ.
    //  Ce test fixe la règle : le nombre de tranches compte, lui aussi.
    const b = {
      status: 'sent',
      sent_at: '2026-01-01',
      impot_a_verifier: false,
      details: { taxation: { config: { countryCode: 'BEN', taxBrackets: [] } } },
    }
    expect(diagnostiquerBulletin(b, { paysEntreprise: BENIN }).bloquant).toBe(true)
  })

  it('un bulletin sans bloc taxation ne déclenche pas sur les tranches', () => {
    const d = diagnostiquerBulletin({ status: 'draft', sent_at: null }, {})
    expect(d.alertes.find((a) => a.code === ALERTES.AUCUN_BAREME)).toBeUndefined()
  })
})

describe('integriteBulletin — lot', () => {
  it('rend les INDEX, pas seulement un résumé', () => {
    const D = diagnostiquerLot([octobre, avril, octobre], { paysEntreprise: BENIN })
    expect(D.bloquant).toBe(true)
    expect(D.bloquants).toHaveLength(1)
    expect(D.bloquants[0].index).toBe(1)
    expect(D.message).toContain('1 bulletin(s) sur 3')
  })

  it('un lot sain ne bloque pas et ne dit rien', () => {
    const D = diagnostiquerLot([octobre, octobre], { paysEntreprise: BENIN })
    expect(D.bloquant).toBe(false)
    expect(D.message).toBeNull()
  })

  it('un lot vide ne bloque pas', () => {
    expect(diagnostiquerLot([], { paysEntreprise: BENIN }).bloquant).toBe(false)
    expect(diagnostiquerLot(null, {}).bloquant).toBe(false)
  })
})
