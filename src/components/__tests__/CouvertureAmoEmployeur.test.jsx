// @vitest-environment jsdom
/**
 * Tests de l'écran de SAISIE de la couverture AMO (côté employeur).
 *
 * ⚠️ Le projet n'a PAS `@testing-library/react` : on rend avec `createRoot` et
 *    `act`, comme `SimulateurPaieComplet.test.jsx`. Ne pas ajouter une
 *    dépendance pour un test.
 *
 * CE QUE CES TESTS PROTÈGENT — dans l'ordre du danger :
 *
 *   1. UNE PRIME ABSENTE RESTE ABSENTE. L'enregistrement doit envoyer `null`,
 *      jamais 0 ni le tarif de référence. C'est la faute la plus coûteuse :
 *      elle crée une retenue que personne n'a signée.
 *   2. LES TROIS ÉTATS RESTENT DISTINCTS. « sans couverture » (obligation non
 *      honorée) ≠ « montant non renseigné » (champ vide) ≠ « couvert ».
 *   3. LE TARIF DE RÉFÉRENCE N'EST ÉCRIT QUE S'IL EST COCHÉ.
 *   4. LA DATE D'EFFET est annoncée comme NON appliquée. La stocker en
 *      laissant croire qu'elle filtre les calculs serait un mensonge.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const employes = [
  { id: 'emp-1', first_name: 'Awa', last_name: 'Diallo', matricule: 'M001', is_active: true },
  { id: 'emp-2', first_name: 'Koffi', last_name: 'Mensah', matricule: 'M002', is_active: true },
]

// Awa : aucune couverture. Koffi : couverture complète.
const lignesAmo = [
  { employee_id: 'emp-2', prime_annuelle: '16000.00', part_employeur_pct: '80.00', nb_ayants_droit: 0, organisme: 'NSIA', police_reference: 'P-1', date_effet: null },
]

const mock = vi.hoisted(() => ({
  enregistrerAmo: vi.fn(),
  lireAmo: vi.fn(),
}))

vi.mock('../../lib/supabase', () => {
  const fabriquer = (table) => {
    const reponse = {
      data: table === 'employees' ? employes : lignesAmo,
      error: null,
    }
    const chaine = {
      select: () => chaine,
      eq: () => chaine,
      order: () => Promise.resolve(reponse),
      then: (res) => Promise.resolve(reponse).then(res),
    }
    return chaine
  }
  return { supabase: { from: (t) => fabriquer(t) } }
})

vi.mock('../../services/simulateurPaieService', () => ({
  enregistrerAmo: (...a) => mock.enregistrerAmo(...a),
  lireAmo: (...a) => mock.lireAmo(...a),
}))

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false, toggleTheme: () => {} }),
}))

import CouvertureAmoEmployeur from '../CouvertureAmoEmployeur'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.enregistrerAmo.mockReset().mockResolvedValue({ employee_id: 'emp-1' })
  mock.lireAmo.mockReset().mockResolvedValue(null)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const NORMALISER = (t) => t.replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => NORMALISER(host.textContent || '')

const monter = async () => {
  await act(async () => {
    root.render(<CouvertureAmoEmployeur entrepriseId="ent-1" />)
  })
  // Laisse les deux chargements (salariés + couvertures) se résoudre.
  await act(async () => { await Promise.resolve() })
}

const champ = (id) => host.querySelector(`#${id}`)

const changer = async (id, valeur) => {
  const el = champ(id)
  if (!el) throw new Error(`Champ introuvable : ${id}`)
  await act(async () => {
    const proto = el instanceof HTMLSelectElement
      ? window.HTMLSelectElement.prototype
      : window.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(valeur))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const boutonEnregistrer = () =>
  [...host.querySelectorAll('button')].find(b => /Enregistrer la couverture/.test(b.textContent))

describe('1. L’écran s’ouvre sur ce qui reste à faire', () => {
  it('annonce les salariés sans couverture et l’exposition financière', async () => {
    await monter()
    expect(texte()).toMatch(/1 sans couverture/)
    expect(texte()).toMatch(/200.?000 F d'exposition/)
  })

  it('le sélecteur distingue « sans couverture » de « couvert »', async () => {
    await monter()
    const options = [...host.querySelectorAll('#amo-salarie option')].map(o => o.textContent)
    expect(options.some(o => /sans couverture/.test(o))).toBe(true)
    expect(options.some(o => /couvert/.test(o))).toBe(true)
  })
})

describe('2. Une prime inconnue n’est jamais inventée', () => {
  it('le champ prime est VIDE pour un salarié sans couverture', async () => {
    await monter()
    expect(champ('amo-prime').value).toBe('')
  })

  it('enregistrer à vide envoie null, pas 0 et pas 16 000', async () => {
    await monter()
    await act(async () => { boutonEnregistrer().click() })

    expect(mock.enregistrerAmo).toHaveBeenCalledTimes(1)
    const [id, envoye] = mock.enregistrerAmo.mock.calls[0]
    expect(id).toBe('emp-1')
    expect(envoye.prime_annuelle).toBeNull()
    expect(envoye.prime_annuelle).not.toBe(0)
    expect(envoye.prime_annuelle).not.toBe(16000)
  })

  it('le tarif de référence est proposé mais N’EST PAS appliqué d’office', async () => {
    await monter()
    expect(texte()).toMatch(/tarif de référence/i)
    expect(champ('amo-prime').value).toBe('')
  })

  it('le cocher remplit le champ SANS rien enregistrer', async () => {
    await monter()
    const case_ = host.querySelector('input[type="checkbox"]')
    await act(async () => { case_.click() })

    expect(champ('amo-prime').value).toBe('16000')
    expect(mock.enregistrerAmo).not.toHaveBeenCalled()
  })
})

describe('3. L’aperçu chiffre l’effet avant l’écriture', () => {
  it('16 000 F/an : 1 067 F employeur et 267 F salarié', async () => {
    await monter()
    await changer('amo-prime', '16000')

    const t = texte()
    expect(t).toMatch(/Aperçu/)
    expect(t).toMatch(/1.?067/)
    expect(t).toMatch(/267/)
  })

  it('une part sous 80 % est refusée, et le refus s’affiche', async () => {
    mock.enregistrerAmo.mockRejectedValueOnce(
      new Error('La part employeur de la prime AMO ne peut pas être inférieure à 80 %'),
    )
    await monter()
    await changer('amo-prime', '16000')
    await changer('amo-pct', '50')
    await act(async () => { boutonEnregistrer().click() })

    const alerte = host.querySelector('[role="alert"]')
    expect(alerte).toBeTruthy()
    expect(NORMALISER(alerte.textContent)).toMatch(/inférieure à 80/)
  })
})

describe('4. La date d’effet dit ce qu’elle fait VRAIMENT', () => {
  // ⚠️ CE TEST A CHANGÉ DE SENS le 24/10/2026, et c'est le signe que le
  //    produit a avancé. Il vérifiait « la date n'est pas appliquée » —
  //    c'était vrai, et c'était un défaut. Le moteur applique désormais la
  //    date ; l'écran doit donc annoncer la règle, pas l'absence de règle.
  //    Un test qui garderait l'ancien texte protégerait un mensonge.
  it('annonce la borne au MOIS, pas au jour', async () => {
    await monter()
    expect(texte()).toMatch(/à partir du mois/)
    expect(texte()).toMatch(/1er janvier 2027/)
  })

  it('dit aussi ce qui se passe si la date est laissée vide', async () => {
    await monter()
    expect(texte()).toMatch(/Laissée vide, elle s'applique immédiatement/)
  })

  it('ne prétend plus que la date est ignorée', async () => {
    await monter()
    expect(texte()).not.toMatch(/pas encore appliquée/)
  })
})
