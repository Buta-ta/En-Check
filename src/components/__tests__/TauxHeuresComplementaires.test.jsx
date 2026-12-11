// @vitest-environment jsdom
/**
 * L'ÉCRAN DU TAUX DES HEURES COMPLÉMENTAIRES
 * ═══════════════════════════════════════════════════════════════════════════
 * Le module `tauxHeuresComplementaires` est prouvé séparément. Ici on regarde
 * ce qu'un humain lit et ce qu'il peut faire.
 *
 * ⚠️ CE QU'ON GARDE, ET QUI EST LE CŒUR DU LOT
 *   1. le champ est VIDE au départ — aucun 10 %, aucun 25 % proposé ;
 *   2. l'écran DIT pourquoi il est vide (« comptées et non valorisées ») ;
 *   3. le bouton d'enregistrement est INACTIF tant que la preuve manque ;
 *   4. quand un taux existe déjà, il est montré avec sa source et son article.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import TauxHeuresComplementaires from '../TauxHeuresComplementaires'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  root.unmount()
  host.remove()
})

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => N(host.textContent || '')

async function rendre(props = {}) {
  await act(async () => {
    root.render(<TauxHeuresComplementaires {...props} />)
  })
}

/** Remplit un champ comme le ferait un humain. */
async function taper(selecteur, valeur) {
  const el = host.querySelector(selecteur)
  expect(el).toBeTruthy()
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype
        : el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype,
      'value',
    ).set
    setter.call(el, valeur)
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}

async function cliquer(texteBouton) {
  const bouton = [...host.querySelectorAll('button')]
    .find((b) => N(b.textContent).includes(texteBouton))
  expect(bouton).toBeTruthy()
  await act(async () => { bouton.click() })
  return bouton
}

describe('1. ⚠️ Aucun taux n’est proposé au départ', () => {
  it('le texte dit « comptées et non valorisées »', async () => {
    await rendre()
    expect(texte()).toContain('comptées et non valorisées')
  })

  it('il dit qu’aucun texte national ne fixe la majoration', async () => {
    await rendre()
    expect(texte()).toContain('Aucun texte national béninois')
    expect(texte()).toContain('convention collective de branche')
  })

  it('il prévient qu’un taux pré-rempli serait un chiffre inventé', async () => {
    await rendre()
    expect(texte()).toContain('chiffre inventé')
  })

  it('⚠️ aucun pourcentage n’apparaît à l’écran tant que rien n’est saisi', async () => {
    await rendre()
    expect(texte()).not.toMatch(/\d+\s*%/)
  })

  it('le champ de saisie est vide, pas pré-rempli', async () => {
    await rendre()
    await cliquer('Fixer un taux')
    const champ = host.querySelector('#ot-hc-taux')
    expect(champ.value).toBe('')
  })
})

describe('2. Le formulaire n’enregistre pas sans preuve', () => {
  it('saisir 10 % ne suffit pas : source, article et date manquent', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await cliquer('Fixer un taux')
    await taper('#ot-hc-taux', '10')
    const bouton = [...host.querySelectorAll('button')]
      .find((b) => N(b.textContent).includes('Enregistrer le taux'))
    expect(bouton.disabled).toBe(true)
    expect(texte()).toContain('Un taux sans source est une opinion')
  })

  it('tous les champs remplis → le bouton devient actif', async () => {
    const enregistrer = vi.fn().mockResolvedValue(undefined)
    await rendre({ onEnregistrer: enregistrer })
    await cliquer('Fixer un taux')
    await taper('#ot-hc-taux', '10')
    await taper('#ot-hc-source', 'Convention collective interprofessionnelle du Bénin du 17 mai 2005')
    await taper('#ot-hc-article', 'art. 66')
    await taper('#ot-hc-date', '2026-01-01')

    const bouton = [...host.querySelectorAll('button')]
      .find((b) => N(b.textContent).includes('Enregistrer le taux'))
    expect(bouton.disabled).toBe(false)
    expect(texte()).toContain('Taux de 10 %')
  })

  it('un article qui ne nomme pas d’article est refusé', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await cliquer('Fixer un taux')
    await taper('#ot-hc-taux', '10')
    await taper('#ot-hc-source', 'Une convention')
    await taper('#ot-hc-article', 'voir la convention')
    await taper('#ot-hc-date', '2026-01-01')
    expect(texte()).toContain('n’identifie aucun article')
  })

  it('une source NON_LU est refusée', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await cliquer('Fixer un taux')
    await taper('#ot-hc-taux', '10')
    await taper('#ot-hc-source', 'Une convention')
    await taper('#ot-hc-preuve', 'NON_LU')
    await taper('#ot-hc-article', 'art. 66')
    await taper('#ot-hc-date', '2026-01-01')
    expect(texte()).toContain('n’a pas été lu')
  })
})

describe('3. Une décision d’entreprise demande un motif', () => {
  it('le champ « motif » n’apparaît QUE pour une décision d’entreprise', async () => {
    await rendre()
    await cliquer('Fixer un taux')
    expect(host.querySelector('#ot-hc-motif')).toBeNull()
    await taper('#ot-hc-nature', 'entreprise')
    expect(host.querySelector('#ot-hc-motif')).toBeTruthy()
  })

  it('sans motif, l’enregistrement reste bloqué', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await cliquer('Fixer un taux')
    await taper('#ot-hc-taux', '10')
    await taper('#ot-hc-nature', 'entreprise')
    await taper('#ot-hc-source', 'Décision du 3 mars')
    await taper('#ot-hc-article', 'art. 3')
    await taper('#ot-hc-date', '2026-01-01')
    expect(texte()).toContain('faute de frappe')
  })
})

describe('4. Un taux déjà fixé est montré avec sa preuve', () => {
  beforeEach(async () => {
    await rendre({
      tauxActuel: {
        taux: 10,
        source_reference: 'Convention collective du 17 mai 2005',
        article_cite: 'art. 66',
        date_effet: '2026-01-01',
      },
    })
  })

  it('le taux, la source et l’article sont affichés', async () => {
    const t = texte()
    expect(t).toContain('10 %')
    expect(t).toContain('Convention collective du 17 mai 2005')
    expect(t).toContain('art. 66')
  })

  it('⚠️ l’écran ne dit plus « comptées et non valorisées »', async () => {
    expect(texte()).not.toContain('comptées et non valorisées')
  })

  it('le bouton propose de CHANGER le taux, pas d’en fixer un', async () => {
    expect(texte()).toContain('Changer le taux')
  })
})

describe('5. L’enregistrement remonte à l’appelant', () => {
  it('la saisie validée part avec ses quatre preuves', async () => {
    const enregistrer = vi.fn().mockResolvedValue(undefined)
    await rendre({ onEnregistrer: enregistrer })
    await cliquer('Fixer un taux')
    await taper('#ot-hc-taux', '12.5')
    await taper('#ot-hc-source', 'Convention de branche')
    await taper('#ot-hc-article', 'art. 12')
    await taper('#ot-hc-date', '2026-04-01')
    await cliquer('Enregistrer le taux')

    expect(enregistrer).toHaveBeenCalledTimes(1)
    const envoye = enregistrer.mock.calls[0][0]
    expect(envoye.taux).toBe(12.5)
    expect(envoye.article_cite).toBe('art. 12')
    expect(envoye.date_effet).toBe('2026-04-01')
    expect(envoye.source_preuve).toBe('LU')
  })

  it('un refus de la base est affiché tel quel', async () => {
    const enregistrer = vi.fn().mockRejectedValue(
      new Error('une source non lue ne peut pas fonder un taux'),
    )
    await rendre({ onEnregistrer: enregistrer })
    await cliquer('Fixer un taux')
    await taper('#ot-hc-taux', '10')
    await taper('#ot-hc-source', 'Convention')
    await taper('#ot-hc-article', 'art. 66')
    await taper('#ot-hc-date', '2026-01-01')
    await cliquer('Enregistrer le taux')
    expect(texte()).toContain('une source non lue ne peut pas fonder un taux')
  })
})
