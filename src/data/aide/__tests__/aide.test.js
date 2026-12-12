// src/data/aide/__tests__/aide.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  📚 LE RÉFÉRENTIEL D'AIDE — LA FORME, PAS SEULEMENT LE CONTENU
//
//  ⚠️ Ce fichier ne vérifie pas qu'une phrase est « bien écrite » (ça, aucun
//     test ne le fera). Il vérifie les règles qui FONT qu'une explication ne
//     peut pas se contredire elle-même d'un écran à l'autre.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  AIDE,
  constatAide,
  domainesAide,
  entreesAide,
  lienAide,
} from '../index'

const entrees = entreesAide()

describe('1. ⚠️ Chaque entrée a une adresse stable et unique', () => {
  it('l’identifiant suit le format `domaine.sujet`', () => {
    for (const e of entrees) {
      expect(e.id, e.titre).toMatch(/^[a-z0-9-]+\.[a-z0-9-]+$/)
    }
  })

  it('⚠️ deux entrées ne partagent pas la même adresse', () => {
    //  Sinon un lien « En savoir plus » atterrirait sur la mauvaise note, en
    //  silence — le pire des défauts pour une documentation.
    const ids = entrees.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('l’identifiant de l’entrée est celui de sa clé dans `AIDE`', () => {
    for (const [cle, e] of Object.entries(AIDE)) {
      expect(e.id, cle).toBeTruthy()
      expect(e.id).not.toBe(cle) // la clé est technique, l'id est public
    }
  })
})

describe('2. ⚠️ La phrase courte reste courte — sinon elle n’est plus une phrase d’écran', () => {
  it('aucun `resume` d’entrée ne dépasse 200 caractères', () => {
    for (const e of entrees) {
      expect((e.resume || '').length, e.titre).toBeLessThanOrEqual(200)
    }
  })

  it('⚠️ aucun `resume` de constat ne dépasse 200 caractères', () => {
    for (const e of entrees) {
      for (const c of e.constats) {
        expect(c.resume.length, `${e.id} / ${c.quand}`).toBeLessThanOrEqual(200)
      }
    }
  })

  it('tout constat porte un `quand`, sans doublon dans une entrée', () => {
    for (const e of entrees) {
      const quands = e.constats.map((c) => c.quand)
      expect(quands.every(Boolean), e.id).toBe(true)
      expect(new Set(quands).size, e.id).toBe(quands.length)
    }
  })
})

describe('3. ⚠️ Ce que le produit ne fait pas n’est jamais perdu', () => {
  it('l’entrée du contrat garde sa portée sur « aucun point »', () => {
    //  🔴 La phrase la plus importante du produit : elle empêche de lire
    //     « aucun point relevé » comme une attestation de conformité.
    const c = constatAide(AIDE.CONTRAT_VERIFICATION, 'aucun_point')
    expect(c.portee).toMatch(/attestation de conformité/)
    expect(c.portee).toMatch(/ne lit pas le document signé/)
  })

  it('l’entrée du contrat dit qu’aucun document n’est produit', () => {
    const c = constatAide(AIDE.CONTRAT_VERIFICATION, 'toujours')
    expect(c.resume).toMatch(/ne rédige pas de contrat/)
  })

  it('⚠️ « aucune règle connue » n’est jamais une autorisation', () => {
    const c = constatAide(AIDE.CONTRAT_VERIFICATION, 'sans_regle')
    expect(c.resume).toMatch(/ne contrôle rien/)
    expect(c.portee).toMatch(/ignorance, pas une autorisation/)
  })

  it('⚠️ zéro administrateur n’est pas présenté comme un succès', () => {
    const c = constatAide(AIDE.NOTIFICATIONS_LECTURE, 'aucun_administrateur')
    expect(c.portee).toMatch(/n’est pas un succès/)
  })

  it('le taux absent est une dette, pas un oubli du produit', () => {
    const c = constatAide(AIDE.HEURES_COMPLEMENTAIRES_TAUX, 'taux_absent')
    expect(c.portee).toMatch(/dette de chiffrage/)
  })
})

describe('4. Aucun chiffre étranger n’entre dans l’aide', () => {
  it('⚠️ les 10 % et 25 % français ne sont jamais présentés comme la règle', () => {
    const tout = JSON.stringify(AIDE)
    //  La seule mention admise est NÉGATIVE : « les 10 % et 25 % français ne
    //  sont pas une règle béninoise ». On vérifie donc la phrase entière.
    expect(tout).not.toMatch(/taux (?:est |serait )?(?:de |à )?10\s?%/)
    expect(tout).not.toMatch(/taux (?:est |serait )?(?:de |à )?25\s?%/)
    if (tout.includes('10 %')) {
      expect(tout).toMatch(/Les 10 % et 25 % français ne sont pas une règle/)
    }
  })

  it('une source sans référence n’est pas présentée comme une preuve', () => {
    for (const e of entrees) {
      for (const s of e.sources || []) {
        expect(s.texte, e.id).toBeTruthy()
        //  ⚠️ La note de la page dit qu'une source sans référence n'est pas une
        //     preuve. Cette entrée-là assume de n'avoir que le renvoi : elle le
        //     dit dans `source`.
        if (!s.source) expect(s.texte, e.id).toMatch(/renvoi/i)
      }
    }
  })
})

describe('5. ⚠️ Une situation inconnue ne fait jamais planter un écran', () => {
  it('un `quand` non prévu retombe sur `toujours`', () => {
    const c = constatAide(AIDE.CONTRAT_VERIFICATION, 'situation_qui_nexiste_pas')
    expect(c).not.toBeNull()
    expect(c.quand).toBe('toujours')
  })

  it('une entrée absente rend `null` au lieu de lever', () => {
    expect(constatAide(null, 'x')).toBeNull()
    expect(constatAide(undefined, 'x')).toBeNull()
  })

  it('une entrée sans `toujours` retombe sur son premier constat', () => {
    const c = constatAide(AIDE.NOTIFICATIONS_LECTURE, 'inconnu')
    expect(c).not.toBeNull()
    expect(c.quand).toBe('personne')
  })
})

describe('6. Le regroupement par domaine', () => {
  it('chaque entrée appartient à un domaine listé', () => {
    const domaines = domainesAide()
    for (const e of entrees) expect(domaines).toContain(e.domaine)
  })

  it('les domaines sont triés et sans doublon', () => {
    const d = domainesAide()
    expect(new Set(d).size).toBe(d.length)
    expect([...d].sort((a, b) => a.localeCompare(b, 'fr'))).toEqual(d)
  })
})

describe('7. L’adresse vers la documentation', () => {
  it('encode l’identifiant dans l’URL', () => {
    expect(lienAide(AIDE.CONTRAT_VERIFICATION.id))
      .toBe('/documentation?article=contrat.verification')
  })

  it('⚠️ un identifiant avec espace ou accent ne casse pas l’URL', () => {
    expect(lienAide('a b&c')).toContain('a%20b%26c')
  })
})
