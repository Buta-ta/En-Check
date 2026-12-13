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


/**
 * 🧭 ROUND 197 — OUVRIR LE FORMULAIRE, C'EST D'ABORD RÉPONDRE À LA MARCHE ①.
 * ⚠️ Il n'y a plus de champ « Majoration (%) » tant que la question de la
 *    convention n'est pas tranchée. Les tests antérieurs cliquaient « Fixer un
 *    taux » puis tapaient directement dans `#ot-hc-taux` — ce chemin n'existe
 *    plus, et c'est précisément ce que le round a fermé.
 */
async function ouvrirFormulaire({ reponse = 'oui', conventionConnue = true } = {}) {
  await cliquer('Fixer un taux')
  const radio = host.querySelector(`input[name="ot-hc-convention"][value="${reponse}"]`)
  expect(radio).toBeTruthy()
  await act(async () => { radio.click() })
  /*  ⚠️ DEPUIS LE ROUND 197, « OUI » NE SUFFIT PLUS : il faut avoir la
      convention sous les yeux. Sans cette case, le champ reste fermé — et
      c'est voulu. Les tests antérieurs qui veulent saisir un taux doivent
      donc passer par ici. */
  if (reponse === 'oui' && conventionConnue) {
    const case_ = host.querySelector('#ot-hc-convention-connue')
    expect(case_).toBeTruthy()
    await act(async () => { case_.click() })
  }
}

describe('1. ⚠️ Aucun taux n’est proposé au départ', () => {
  it('le texte dit « comptées et non valorisées »', async () => {
    await rendre()
    expect(texte()).toContain('comptées et non valorisées')
  })

  it('🧭 ROUND 197 — il dit que la loi RENVOIE à un arrêté, pas qu’elle ne dit rien', async () => {
    await rendre()
    const t = texte()
    /*  ⚠️ L'ANCIEN TEXTE DISAIT « Aucun texte national béninois ne fixe leur
        majoration ». La recherche comparative du 24/10/2026 a montré que
        c'était trop dire : la loi renvoie à un arrêté (art. 5), et le même
        renvoi existe en Côte d'Ivoire et au Togo. On dit donc ce qu'on a lu. */
    expect(t).toContain('renvoie')
    expect(t).toContain('arrêté')
    expect(t).not.toContain('la loi ne dit rien')
  })

  it('il dit que le taux relève de la convention ou, à défaut, de l’employeur', async () => {
    await rendre()
    const t = texte()
    expect(t).toContain('convention de branche')
    expect(t).toContain('employeur')
  })

  it('il conserve la phrase qui empêche de croire à un oubli', async () => {
    await rendre()
    expect(texte()).toContain('comptées et non valorisées')
  })

  it('⚠️ aucun pourcentage n’apparaît à l’écran tant que rien n’est saisi', async () => {
    await rendre()
    expect(texte()).not.toMatch(/\d+\s*%/)
  })

  it('le champ de saisie est vide, pas pré-rempli', async () => {
    await rendre()
    await ouvrirFormulaire()
    const champ = host.querySelector('#ot-hc-taux')
    expect(champ.value).toBe('')
  })
})

describe('2. Le formulaire n’enregistre pas sans preuve', () => {
  it('saisir 10 % ne suffit pas : source, article et date manquent', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire()
    await taper('#ot-hc-taux', '10')
    const bouton = [...host.querySelectorAll('button')]
      .find((b) => N(b.textContent).includes('Enregistrer le taux'))
    expect(bouton.disabled).toBe(true)
    expect(texte()).toContain('Un taux sans source est une opinion')
  })

  it('tous les champs remplis → le bouton devient actif', async () => {
    const enregistrer = vi.fn().mockResolvedValue(undefined)
    await rendre({ onEnregistrer: enregistrer })
    await ouvrirFormulaire()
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
    await ouvrirFormulaire()
    await taper('#ot-hc-taux', '10')
    await taper('#ot-hc-source', 'Une convention')
    await taper('#ot-hc-article', 'voir la convention')
    await taper('#ot-hc-date', '2026-01-01')
    expect(texte()).toContain('n’identifie aucun article')
  })

  it('une source NON_LU est refusée', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire()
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
    await ouvrirFormulaire({ reponse: 'oui' })
    expect(host.querySelector('#ot-hc-motif')).toBeNull()
    await taper('#ot-hc-nature', 'entreprise')
    expect(host.querySelector('#ot-hc-motif')).toBeTruthy()
  })

  it('sans motif, l’enregistrement reste bloqué', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire()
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
    await ouvrirFormulaire()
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
    await ouvrirFormulaire()
    await taper('#ot-hc-taux', '10')
    await taper('#ot-hc-source', 'Convention')
    await taper('#ot-hc-article', 'art. 66')
    await taper('#ot-hc-date', '2026-01-01')
    await cliquer('Enregistrer le taux')
    expect(texte()).toContain('une source non lue ne peut pas fonder un taux')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 🧭 ROUND 197 — LA MARCHE AVANT LE CHIFFRE
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ Ces tests ne vérifient pas une ergonomie : ils vérifient qu'un chiffre ne
//    peut PLUS entrer sans qu'on sache d'où il vient. C'est la seule raison
//    d'être du guide.
describe('6. 🧭 La question de la convention précède le champ du taux', () => {
  it('⚠️ ouvrir le formulaire ne montre AUCUN champ de taux', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await cliquer('Fixer un taux')
    expect(host.querySelector('#ot-hc-taux')).toBeNull()
  })

  it('il montre la question de la convention, avec ses trois réponses', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await cliquer('Fixer un taux')
    const radios = [...host.querySelectorAll('input[name="ot-hc-convention"]')]
    expect(radios.map((r) => r.value)).toEqual(['oui', 'non', 'je_ne_sais_pas'])
  })

  it('la question posée ne contient pas le mot « taux »', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await cliquer('Fixer un taux')
    const legend = host.querySelector('legend')
    expect(N(legend.textContent).toLowerCase()).not.toContain('taux')
  })

  it('répondre « oui » ouvre le champ du taux', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire({ reponse: 'oui' })
    expect(host.querySelector('#ot-hc-taux')).toBeTruthy()
  })

  it('répondre « non » ouvre le champ, et le motif apparaît', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire({ reponse: 'non' })
    expect(host.querySelector('#ot-hc-taux')).toBeTruthy()
    expect(host.querySelector('#ot-hc-motif')).toBeTruthy()
  })

  it('⚠️ répondre « je ne sais pas » LAISSE LE CHAMP FERMÉ', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire({ reponse: 'je_ne_sais_pas' })
    expect(host.querySelector('#ot-hc-taux')).toBeNull()
    // et le bouton d'enregistrement n'existe même pas
    const bouton = [...host.querySelectorAll('button')]
      .find((b) => N(b.textContent).includes('Enregistrer le taux'))
    expect(bouton).toBeUndefined()
  })

  it('« je ne sais pas » dit que les heures restent comptées et dues', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire({ reponse: 'je_ne_sais_pas' })
    const t = texte()
    expect(t).toContain('comptées')
    expect(t).toContain('dues')
  })

  it('⚠️ « oui » sans la convention sous la main : le champ reste fermé', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire({ reponse: 'oui', conventionConnue: false })
    expect(host.querySelector('#ot-hc-taux')).toBeNull()
    // Par défaut, la case « j'ai la convention » n'est pas cochée
    const t = texte()
    expect(t).toContain('reste donc fermé')
    expect(t).toContain('article')
  })

  it('cocher « j’ai la convention » fait disparaître l’avertissement', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire({ reponse: 'oui', conventionConnue: false })
    const t0 = texte()
    expect(t0).toContain('reste donc fermé')
    const case_ = host.querySelector('#ot-hc-convention-connue')
    await act(async () => { case_.click() })
    expect(texte()).not.toContain('reste donc fermé')
    expect(host.querySelector('#ot-hc-taux')).toBeTruthy()
  })

  it('le choix « non » présélectionne la nature « décision d’entreprise »', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire({ reponse: 'non' })
    expect(host.querySelector('#ot-hc-nature').value).toBe('entreprise')
  })

  it('le choix « oui » présélectionne la nature « convention »', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire({ reponse: 'oui' })
    expect(host.querySelector('#ot-hc-nature').value).toBe('convention')
  })

  it('annuler remet la question à zéro : on ne réutilise pas une réponse', async () => {
    await rendre({ onEnregistrer: vi.fn() })
    await ouvrirFormulaire({ reponse: 'non' })
    await cliquer('Annuler')
    await cliquer('Fixer un taux')
    expect(host.querySelector('#ot-hc-taux')).toBeNull()
    expect(host.querySelector('input[name="ot-hc-convention"]:checked')).toBeNull()
  })
})
