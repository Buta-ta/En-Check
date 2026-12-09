// ═══════════════════════════════════════════════════════════════════════════
// 📎 LA PROVENANCE D'UN BULLETIN — trois états, jamais confondus
//
//   'connue'   → on nomme la version, sa date d'effet et sa source ;
//   'inconnue' → une référence a été demandée, mais la base ne sait pas ;
//   'absente'  → le bulletin est ANTÉRIEUR à la trace (avant le 10/12/2026).
//
// ⚠️ Ces trois-là ne fusionnent pas. « Absente » n'est pas « inconnue » :
//    l'une est un défaut de conception corrigé depuis, l'autre un trou de
//    données. Les afficher pareil ferait porter à un vieux bulletin une
//    accusation qu'il ne mérite pas — et, pire, ferait passer une panne
//    actuelle pour un simple héritage.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { provenanceBulletin } from '../provenanceBulletin'

const NORMALISER = (t) => t.replace(/[\u00a0\u202f\u2009]/g, ' ')

describe('provenanceBulletin', () => {
  it('une version connue nomme version, date d’effet et source', () => {
    const p = provenanceBulletin({
      connue: true,
      pays: 'BJ',
      version: '1.0',
      date_effet: '2026-01-01',
      regle_id: '94967d89-b8de-4e8a-9bcf-f82db1065d91',
      source: 'decret',
    })
    expect(p.etat).toBe('connue')
    expect(p.titre).toBe('Règle BJ')
    const d = NORMALISER(p.detail)
    expect(d).toContain('Version 1.0')
    expect(d).toContain('1 janvier 2026')
    expect(d).toContain('source : decret')
    //  Référence courte : 8 caractères suffisent à retrouver la ligne.
    expect(d).toContain('réf. 94967d89')
  })

  it('une date d’effet sentinelle reste affichée, jamais masquée', () => {
    //  ⚠️ 1970-01-01 est la date posée par la reprise des 22 versions. La
    //     cacher ferait croire que la version est bien datée ; l'afficher dit
    //     la vérité : elle est antérieure à tout ce qu'on sait.
    const p = provenanceBulletin({ connue: true, pays: 'CM', version: '1.0', date_effet: '1970-01-01' })
    expect(NORMALISER(p.detail)).toContain('1 janvier 1970')
  })

  it('une version inconnue dit son motif, sans inventer de numéro', () => {
    const p = provenanceBulletin({
      connue: false,
      pays: 'SN',
      motif: 'Aucune version de configuration connue pour ce pays à cette date.',
    })
    expect(p.etat).toBe('inconnue')
    expect(p.titre).toBe('Provenance non établie')
    expect(p.detail).toContain('Aucune version de configuration')
    expect(p.detail).not.toMatch(/Version/)
  })

  it('une référence absente est un héritage, pas une panne', () => {
    const p = provenanceBulletin(null)
    expect(p.etat).toBe('absente')
    expect(p.titre).toBe('Provenance non enregistrée')
    expect(p.detail).toMatch(/antérieur au 10\/12\/2026/)
    //  ⚠️ Et elle dédouane les montants : un vieux bulletin n'est pas faux
    //     pour autant, il a été calculé et remis.
    expect(p.detail).toMatch(/ne sont pas en cause/)
  })

  it('une référence `connue:true` sans version n’est pas traitée comme connue', () => {
    //  Ce cas ne devrait pas arriver, mais s'il arrive, l'écran ne doit pas
    //  afficher « Version undefined ».
    const p = provenanceBulletin({ connue: true, pays: 'BJ' })
    expect(p.detail).not.toContain('Version undefined')
  })

  it('un objet vide n’est pas « absent » : il est inconnu', () => {
    const p = provenanceBulletin({})
    expect(p.etat).toBe('inconnue')
  })
})
