// @vitest-environment jsdom
/**
 * L'ÉCRAN DU CHANGEMENT DE FONDEMENT
 * ═══════════════════════════════════════════════════════════════════════════
 * `changementFondement.js` est prouvé séparément. Ici, on regarde ce qu'un
 * humain lit, et ce que l'écran lui REFUSE.
 *
 * ⚠️ CE QU'ON GARDE
 *   1. une règle conventionnelle ne propose AUCUNE promotion ;
 *   2. la date ne peut pas être passée (champ borné) ;
 *   3. l'aperçu du texte que l'entreprise lira s'affiche AVANT l'envoi ;
 *   4. la promesse « aucun bulletin passé n'est réécrit » est répétée ;
 *   5. la voie exceptionnelle demande un motif et le dit.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import ChangementFondement from '../ChangementFondement'

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => { root.unmount(); host.remove() })

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => N(host.textContent || '')

async function rendre(props = {}) {
  await act(async () => { root.render(<ChangementFondement {...props} />) })
}

async function taper(sel, valeur) {
  const el = host.querySelector(sel)
  expect(el).toBeTruthy()
  await act(async () => {
    const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype
      : el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, valeur)
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}

async function cliquer(libelle) {
  const b = [...host.querySelectorAll('button')].find((x) => N(x.textContent).includes(libelle))
  expect(b, `bouton « ${libelle} » introuvable`).toBeTruthy()
  await act(async () => { b.click() })
  return b
}

const REGLE_ENTREPRISE = {
  id: 'r1', taux: 10, nature: 'entreprise', article_cite: null,
  source_reference: 'Décision du 3 mars', date_effet: '2026-03-01',
}
const REGLE_CONVENTION = {
  id: 'r2', taux: 12, nature: 'convention', article_cite: 'art. 14',
  source_reference: 'Convention de branche', date_effet: '2026-03-01',
}

async function remplir(over = {}) {
  await cliquer('Retrouver un fondement')
  await taper('#cf-reference', over.reference ?? 'Convention collective du 12 mars 2026')
  await taper('#cf-article', over.article ?? 'art. 14')
  await taper('#cf-taux', over.taux ?? '12')
  await taper('#cf-date', over.date ?? '2099-01-01')
}

describe('1. ⚠️ On ne promeut que ce qui est une règle d’entreprise', () => {
  it('une règle conventionnelle ne propose pas de retrouver un fondement', async () => {
    await rendre({ regle: REGLE_CONVENTION })
    expect(texte()).toMatch(/déjà fondé sur une convention/i)
    const b = [...host.querySelectorAll('button')].find((x) => N(x.textContent).includes('Retrouver un fondement'))
    expect(b).toBeUndefined()
  })

  it('sans aucun taux, l’écran ne rend RIEN — il n’a rien à dire', async () => {
    //  ⚠️ Ce test disait l'inverse au départ (« rien à promouvoir »).
    //     Une section vide décalait la numérotation des sections voisines de
    //     la page, et un test de page l'a signalé. Le défaut était ici.
    await rendre({ regle: null })
    expect(host.textContent).toBe('')
  })

  it('sans taux mais avec un historique, la section reste — l’historique compte', async () => {
    await rendre({
      regle: null,
      actes: [{
        id: 'a0', etape: 'appliquee', ancien_taux: 10, nouveau_taux: 12,
        fondement_reference: 'Convention', fondement_article: 'art. 2',
        date_effet: '2026-01-01', notifiee_le: '2026-01-02',
      }],
    })
    expect(texte()).toContain('Actes de changement de fondement')
  })

  it('une règle d’entreprise propose la démarche', async () => {
    await rendre({ regle: REGLE_ENTREPRISE })
    expect(texte()).toContain('Retrouver un fondement')
  })
})

describe('2. ⚠️ La promesse sur le passé est dite, à chaque étape', () => {
  it('elle s’affiche dès qu’une promotion est possible', async () => {
    await rendre({ regle: REGLE_ENTREPRISE })
    expect(texte()).toMatch(/aucun bulletin passé/i)
    expect(texte()).toMatch(/reste enregistrée/i)
  })

  it('elle rappelle que le fondement d’origine subsiste', async () => {
    await rendre({ regle: REGLE_ENTREPRISE })
    expect(texte()).toMatch(/paies\s+déjà établies/i)
  })
})

describe('3. ⚠️ La date ne peut pas être passée', () => {
  it('le champ est borné à demain', async () => {
    await rendre({ regle: REGLE_ENTREPRISE })
    await cliquer('Retrouver un fondement')
    const champ = host.querySelector('#cf-date')
    const demain = new Date(); demain.setDate(demain.getDate() + 1)
    expect(champ.min).toBe(demain.toISOString().slice(0, 10))
    expect(champ.min >= new Date().toISOString().slice(0, 10)).toBe(true)
  })

  it('une date passée est REFUSÉE par le verdict, pas seulement par le champ', async () => {
    await rendre({ regle: REGLE_ENTREPRISE })
    await remplir({ date: '2020-01-01' })
    expect(texte()).toMatch(/ne vaut pas pour le passé/i)
  })

  it('le bouton d’envoi reste inactif sur une date passée', async () => {
    await rendre({ regle: REGLE_ENTREPRISE, onDemander: vi.fn() })
    await remplir({ date: '2020-01-01' })
    const b = [...host.querySelectorAll('button')].find((x) => N(x.textContent).includes('Demander le changement'))
    expect(b.disabled).toBe(true)
  })
})

describe('4. ⚠️ Ce que l’entreprise lira est montré AVANT l’envoi', () => {
  it('l’aperçu affiche le texte du motif de l’acte', async () => {
    await rendre({ regle: REGLE_ENTREPRISE })
    await remplir()
    expect(texte()).toMatch(/Ce que l’entreprise lira/i)
    expect(texte()).toContain('Convention collective du 12 mars 2026')
    expect(texte()).toMatch(/10 % → 12 %/)
  })

  it('l’aperçu disparaît quand la saisie est invalide', async () => {
    await rendre({ regle: REGLE_ENTREPRISE })
    await remplir({ article: 'voir la convention' })
    expect(texte()).not.toMatch(/Ce que l’entreprise lira/i)
    /*  ⚠️ LE MESSAGE RÉEL DE `verifierEnvoi` : quand l'article ne nomme aucun
        numéro, la fonction renvoie « Citez l'article… » — c'est son refus
        d'article incomplet, pas celui de `validerTauxComplementaires`, qui
        dit « n'identifie aucun article ». Le test suit la fonction, pas
        l'inverse : c'est elle qui garde la base. */
    expect(texte()).toMatch(/Citez l’article/i)
  })
})

describe('5. Le formulaire complet', () => {
  it('tous les champs remplis → le bouton devient actif', async () => {
    await rendre({ regle: REGLE_ENTREPRISE, onDemander: vi.fn().mockResolvedValue(undefined) })
    await remplir()
    const b = [...host.querySelectorAll('button')].find((x) => N(x.textContent).includes('Demander le changement'))
    expect(b.disabled).toBe(false)
  })

  it('un refus de la base remonte tel quel', async () => {
    const onDemander = vi.fn().mockRejectedValue(new Error('la date choisie est antérieure à aujourd’hui'))
    await rendre({ regle: REGLE_ENTREPRISE, onDemander })
    await remplir()
    await cliquer('Demander le changement')
    expect(texte()).toContain('la date choisie est antérieure')
  })

  it('un envoi réussi annonce que l’entreprise doit confirmer', async () => {
    await rendre({ regle: REGLE_ENTREPRISE, onDemander: vi.fn().mockResolvedValue(undefined) })
    await remplir()
    await cliquer('Demander le changement')
    expect(texte()).toMatch(/doit confirmer/i)
  })

  it('la saisie part avec l’article, la preuve et la date', async () => {
    const onDemander = vi.fn().mockResolvedValue(undefined)
    await rendre({ regle: REGLE_ENTREPRISE, onDemander })
    await remplir()
    await cliquer('Demander le changement')
    const envoye = onDemander.mock.calls[0][0]
    expect(envoye.regleId).toBe('r1')
    expect(envoye.fondementArticle).toBe('art. 14')
    expect(envoye.fondementPreuve).toBe('LU')
    expect(envoye.dateEffet).toBe('2099-01-01')
    expect(envoye.nouveauTaux).toBe(12)
  })
})

describe('6. ⚠️ L’historique montre que rien n’a été réécrit', () => {
  it('un acte appliqué affiche l’ancien et le nouveau taux', async () => {
    await rendre({
      regle: REGLE_ENTREPRISE,
      actes: [{
        id: 'a1', etape: 'appliquee', ancien_taux: 10, nouveau_taux: 12,
        fondement_reference: 'Convention de branche', fondement_article: 'art. 14',
        sans_confirmation: false, notifiee_le: '2026-12-02', date_effet: '2026-12-01',
      }],
    })
    expect(texte()).toContain('10 % → 12 %')
    expect(texte()).toMatch(/après confirmation/i)
  })

  it('⚠️ « appliqué sans accord et non notifié » est dit sans adoucir', async () => {
    await rendre({
      regle: REGLE_ENTREPRISE,
      actes: [{
        id: 'a2', etape: 'appliquee', ancien_taux: 10, nouveau_taux: 8,
        fondement_reference: 'Convention', fondement_article: 'art. 3',
        sans_confirmation: true, notifiee_le: null, date_effet: '2026-12-01',
      }],
    })
    expect(texte()).toMatch(/n’a pas encore été prévenue/i)
  })

  it('le côté entreprise peut confirmer un acte en attente', async () => {
    const onConfirmer = vi.fn().mockResolvedValue(undefined)
    await rendre({
      regle: REGLE_ENTREPRISE,
      role: 'admin',
      actes: [{
        id: 'a3', etape: 'a_confirmer', ancien_taux: 10, nouveau_taux: 12,
        fondement_reference: 'Convention', fondement_article: 'art. 14', date_effet: '2099-01-01',
      }],
      onConfirmer,
    })
    await cliquer('Confirmer')
    expect(onConfirmer).toHaveBeenCalledTimes(1)
    expect(texte()).toMatch(/Confirmé/i)
  })

  it('un refus sans motif est bloqué à l’écran', async () => {
    const onRefuser = vi.fn()
    await rendre({
      regle: REGLE_ENTREPRISE,
      role: 'admin',
      actes: [{
        id: 'a4', etape: 'a_confirmer', ancien_taux: 10, nouveau_taux: 12,
        fondement_reference: 'Convention', fondement_article: 'art. 14', date_effet: '2099-01-01',
      }],
      onRefuser,
    })
    await cliquer('Refuser')
    expect(onRefuser).not.toHaveBeenCalled()
    expect(texte()).toMatch(/dix caractères au moins/i)
  })
})
