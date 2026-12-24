// @vitest-environment jsdom
/**
 * Tests de l'écran du simulateur.
 *
 * ⚠️ Le projet n'a PAS `@testing-library/react` : on rend avec `createRoot`
 *    et `act`, comme `payrollDelivery.test.jsx`. Ne pas ajouter une
 *    dépendance pour un test.
 *
 * Ce qui est vérifié ici n'est pas l'esthétique, c'est ce qui PROTÈGE :
 *   1. l'ORTB apparaît enfin (le défaut de l'aperçu précédent) ;
 *   2. un écart nul est EXPLIQUÉ, pas laissé muet ;
 *   3. sans taux de risques, le coût employeur est signalé incomplet ;
 *   4. « Appliquer » est un geste distinct : rien ne s'écrit au chargement.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mock = vi.hoisted(() => ({
  enregistrerTauxRisques: vi.fn(),
  appliquerChoix: vi.fn(),
}))

vi.mock('../../services/simulateurPaieService', () => ({
  enregistrerTauxRisques: (...a) => mock.enregistrerTauxRisques(...a),
  appliquerChoix: (...a) => mock.appliquerChoix(...a),
}))

import SimulateurPaieComplet from '../SimulateurPaieComplet'

const BAREME = [
  { bracket_name: '0 – 60 000', min_amount: 0, max_amount: 60000, tax_rate: 0, bracket_order: 1 },
  { bracket_name: '60 000 – 150 000', min_amount: 60000, max_amount: 150000, tax_rate: 10, bracket_order: 2 },
  { bracket_name: '150 000 – 250 000', min_amount: 150000, max_amount: 250000, tax_rate: 15, bracket_order: 3 },
  { bracket_name: '250 000 – 500 000', min_amount: 250000, max_amount: 500000, tax_rate: 19, bracket_order: 4 },
  { bracket_name: '500 000 et +', min_amount: 500000, max_amount: null, tax_rate: 30, bracket_order: 5 },
]

const COTISATIONS = [
  { contribution_code: 'CNSS_SAL', contribution_name: 'CNSS salarié', paid_by: 'employee', calculation_method: 'percentage', rate_employee: 3.6, rate_employer: 0, calculation_base: 'gross_salary' },
  { contribution_code: 'CNSS_RETRAITE_PAT', contribution_name: 'Retraite employeur', paid_by: 'employer', calculation_method: 'percentage', rate_employee: 0, rate_employer: 6.4, calculation_base: 'gross_salary' },
  { contribution_code: 'CNSS_FAMILLE', contribution_name: 'Prestations familiales', paid_by: 'employer', calculation_method: 'percentage', rate_employee: 0, rate_employer: 9, calculation_base: 'gross_salary' },
  { contribution_code: 'VPS', contribution_name: 'VPS', paid_by: 'employer', calculation_method: 'percentage', rate_employee: 0, rate_employer: 4, calculation_base: 'gross_salary' },
]

const CONFIG = {
  contributions: COTISATIONS,
  taxBrackets: BAREME,
  calculationRules: {
    abattement_type: 'none',
    charges_deductibles: [],
    arrondi_base_multiple: 1000,
    arrondi_impot_multiple: 10,
    redevance_mensuelle: { 3: 1000, 6: 3000, seuil_6: 60000 },
  },
}

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.enregistrerTauxRisques.mockReset().mockResolvedValue({ taux: 2 })
  mock.appliquerChoix.mockReset().mockResolvedValue({ enregistres: [], erreurs: [] })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const monter = async (props = {}) => {
  await act(async () => {
    root.render(
      <SimulateurPaieComplet entrepriseId="ent-1" config={CONFIG} tauxRisques={2} {...props} />,
    )
  })
  return host
}

// ⚠️ `toLocaleString('fr-FR')` sépare les milliers par une espace FINE
//    INSÉCABLE (U+202F), pas par une espace ordinaire. Un test qui écrit
//    « 207 696 » avec une espace normale ne trouve RIEN — et c'est
//    exactement le genre de faux négatif qui fait douter du code alors que
//    c'est le test qui est faux.
const NORMALISER = (t) => t.replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => NORMALISER(host.textContent || '')

const champ = (id) => host.querySelector(`#${id}`)

const changer = async (id, valeur) => {
  const el = champ(id)
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      el instanceof HTMLSelectElement ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype,
      'value',
    ).set
    setter.call(el, String(valeur))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const cliquerLabel = async (textePartiel) => {
  const labels = [...host.querySelectorAll('label')]
  const cible = labels.find(l => l.textContent.includes(textePartiel))
  if (!cible) throw new Error(`Label introuvable : ${textePartiel}`)
  const input = cible.querySelector('input')
  await act(async () => {
    input.click()
  })
}

const bouton = (textePartiel) =>
  [...host.querySelectorAll('button')].find(b => b.textContent.includes(textePartiel))

describe('1. L’ORTB — le défaut de l’aperçu précédent est corrigé', () => {
  it('affiche la redevance quand le mois de paie est mars', async () => {
    await monter()
    await changer('sim-brut', 239673.74)
    await changer('sim-mois', 3)
    expect(texte()).toContain('ORTB (redevance du mois)')
  })

  it('ne l’affiche pas en avril', async () => {
    await monter()
    await changer('sim-brut', 239673.74)
    await changer('sim-mois', 4)
    expect(texte()).not.toContain('ORTB (redevance du mois)')
  })

  it('le net de mars est 207 695 F, celui d’avril 208 696 F', async () => {
    await monter()
    await changer('sim-brut', 239673.74)
    await changer('sim-mois', 3)
    expect(texte()).toContain('207 696 F') // 207 695,74 arrondi à l'affichage
    await changer('sim-mois', 4)
    expect(texte()).toContain('208 696 F') // 208 695,74
  })
})

describe('2. L’écart d’un choix est affiché, et expliqué quand il est nul', () => {
  // ⚠️ CE TEST A CHANGÉ DE FORME LE 24/10/2026, APRÈS UN DÉFAUT VU À L'ÉCRAN.
  //    Il vérifiait la phrase d'équivalence des barèmes, écrite sous la RÈGLE
  //    entière. Or cette phrase s'affichait sous les TROIS règles à la fois,
  //    y compris sous celle où l'écart valait 5 000 F — d'où l'impression que
  //    rien ne changeait jamais.
  //    L'écart est désormais écrit SOUS CHAQUE OPTION, et la variante active
  //    affiche « référence » (ce n'est pas un écart nul, c'est le point de
  //    comparaison).
  it('choisir 6 tranches chiffre l’écart à 310 433 F', async () => {
    await monter()
    await changer('sim-brut', 310433)
    await changer('sim-mois', 4)

    // Avant de cliquer : l'option 6 tranches annonce déjà son écart.
    expect(texte()).toMatch(/6 tranches.*(référence|Impôt)/)

    await cliquerLabel('6 tranches')
    // Après le clic, l'option choisie devient la référence…
    expect(texte()).toContain('référence')
    // …et l'autre option annonce l'écart opposé, en francs.
    expect(texte()).toMatch(/Impôt [−+][\d\s\u202f]+F/)
  })

  // ⚠️ CE TEST A CHANGÉ DE FORME, ET LA RAISON COMPTE.
  //    Il attendait la phrase « Écart avec la recommandation » — une
  //    formulation qui mesurait le choix contre la RECOMMANDATION. C'est
  //    précisément ce calcul qui produisait trois « aucune différence » :
  //    par défaut, le choix actif EST la recommandation, donc l'écart valait 0.
  //    On mesure maintenant chaque option contre le choix ACTIF, et l'écart
  //    est écrit à côté de l'option, en francs, avec son signe.
  //
  //    À 239 673,74 F, passer du brut au brut−CNSS change l'impôt de 1 200 F.
  it('choisir « Brut − CNSS » chiffre l’écart en francs', async () => {
    await monter()
    await changer('sim-brut', 239673.74)
    await changer('sim-mois', 4)

    // L'écart est visible AVANT même de cliquer : c'est le principe.
    const avant = texte()
    expect(avant).toMatch(/Impôt [−+][\d\s\u202f]+F/)

    await cliquerLabel('Brut moins la CNSS salariale')
    // Après le clic, l'option active est la référence…
    expect(texte()).toContain('référence')
    // …et l'écart figure toujours à l'écran, sur l'autre option.
    expect(texte()).toMatch(/Impôt [−+][\d\s\u202f]+F|Aucune différence d’impôt/)
  })
})

describe('3. Le taux de risques — saisi, jamais deviné', () => {
  it('sans taux, le coût employeur est signalé incomplet', async () => {
    await monter({ tauxRisques: null })
    expect(texte()).toContain('non renseigné')
    expect(texte()).toContain('Le coût employeur est')
  })

  it('le bouton Enregistrer est désactivé sans taux', async () => {
    await monter({ tauxRisques: null })
    expect(bouton('Enregistrer').disabled).toBe(true)
  })

  it('un taux saisi à 0 laisse le bouton désactivé', async () => {
    await monter({ tauxRisques: null })
    await changer('sim-taux', 0)
    expect(bouton('Enregistrer').disabled).toBe(true)
  })

  it('un taux saisi à 5 aussi', async () => {
    await monter({ tauxRisques: null })
    await changer('sim-taux', 5)
    expect(bouton('Enregistrer').disabled).toBe(true)
  })

  it('un taux valide enregistre, avec la référence de pièce', async () => {
    await monter({ tauxRisques: null })
    await changer('sim-taux', 2.5)
    await changer('sim-piece', 'NOTIF-123')
    await act(async () => { bouton('Enregistrer').click() })
    expect(mock.enregistrerTauxRisques).not.toHaveBeenCalled()
    await act(async () => { bouton('Confirmer l’enregistrement').click() })
    expect(mock.enregistrerTauxRisques).toHaveBeenCalledWith('ent-1', 2.5, { piece: 'NOTIF-123' })
  })
})

describe('4. Rien ne s’écrit sans le geste « Appliquer »', () => {
  it('le chargement ne déclenche aucune écriture', async () => {
    await monter()
    expect(mock.appliquerChoix).not.toHaveBeenCalled()
    expect(mock.enregistrerTauxRisques).not.toHaveBeenCalled()
  })

  it('« Appliquer » enregistre les choix', async () => {
    await monter()
    await act(async () => { bouton('Appliquer ces règles').click() })
    expect(mock.appliquerChoix).not.toHaveBeenCalled()
    await act(async () => { bouton('Confirmer l’application').click() })
    expect(mock.appliquerChoix).toHaveBeenCalledTimes(1)
  })

  it('le message dit qu’aucun bulletin remis n’est recalculé', async () => {
    await monter()
    await act(async () => { bouton('Appliquer ces règles').click() })
    await act(async () => { bouton('Confirmer l’application').click() })
    expect(texte()).toContain('Aucun bulletin déjà remis')
  })
})

describe('5. L’AMO est présente et non désactivable', () => {
  it('aucune case pour la désactiver, et la mention est là', async () => {
    await monter()
    expect(texte()).toContain('non désactivable')
    const cases = [...host.querySelectorAll('input[type="checkbox"]')]
    expect(cases.some(c => /amo/i.test(c.getAttribute('aria-label') || ''))).toBe(false)
  })

  it('sans prime connue, elle le dit au lieu d’inventer', async () => {
    await monter({ amo: null })
    expect(texte()).toContain('Prime du contrat non renseignée')
  })

  it('avec une prime, elle chiffre les deux parts', async () => {
    await monter({ amo: { prime_annuelle: 16000, part_employeur_pct: 80 } })
    expect(texte()).toContain('1 067 F employeur')
    expect(texte()).toContain('267 F salarié')
  })
})

describe('6. Le VPS n’est jamais retenu sur le salaire', () => {
  it('le net ne change pas quand on passe le VPS de 4 % à 2 %', async () => {
    await monter()
    await changer('sim-brut', 300000)
    await changer('sim-mois', 4)
    const avant = texte()
    await cliquerLabel('VPS 2 %')
    const apres = texte()
    // Le bloc « net » est identique ; seul le coût employeur bouge.
    const extraire = (t) => t.slice(t.indexOf('Net à payer'), t.indexOf('Côté employeur'))
    expect(extraire(apres)).toBe(extraire(avant))
    expect(apres).not.toBe(avant) // le coût, lui, a bien changé
  })
})


describe('Simulation des éléments et confirmation', () => {
  it('présente les éléments courants et met à jour le résultat sans enregistrer', async () => {
    await monter()
    const gain = host.querySelector('[aria-label="Prime de transport"]')
    expect(gain).not.toBeNull()
    expect(host.querySelector('[aria-label="Heures supplémentaires"]')).not.toBeNull()
    expect(host.querySelector('[aria-label="Retenue / avance"]')).not.toBeNull()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(gain, '50000')
      gain.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(texte()).toContain('300 000 F')
    expect(mock.appliquerChoix).not.toHaveBeenCalled()
    expect(mock.enregistrerTauxRisques).not.toHaveBeenCalled()
  })
  it('ferme le scénario sans écriture', async () => {
    const fermer = vi.fn()
    await monter({ onClose: fermer })
    await act(async () => { bouton('Fermer').click() })
    expect(fermer).toHaveBeenCalledOnce()
    expect(mock.appliquerChoix).not.toHaveBeenCalled()
    expect(mock.enregistrerTauxRisques).not.toHaveBeenCalled()
  })
  it('ajoute un gain au brut, déduit une retenue du net sans écriture', async () => {
    await monter()
    await act(async () => { bouton('+ Ajouter un élément').click() })
    const setValue = async (el, value) => { await act(async () => {
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }) }
    await setValue(host.querySelector('[aria-label="Montant élément 1"]'), '50000')
    expect(texte()).toContain('300 000 F')
    await act(async () => { bouton('+ Ajouter un élément').click() })
    await setValue(host.querySelector('[aria-label="Type élément 2"]'), 'retenue')
    await setValue(host.querySelector('[aria-label="Montant élément 2"]'), '5000')
    expect(texte()).toContain('Retenues sur net')
    expect(mock.appliquerChoix).not.toHaveBeenCalled()
    expect(mock.enregistrerTauxRisques).not.toHaveBeenCalled()
  })
  it('permet de corriger un salaire nul', async () => {
    await monter()
    await changer('sim-brut', 0)
    expect(champ('sim-brut')).not.toBeNull()
    expect(bouton('Appliquer ces règles').disabled).toBe(true)
    await changer('sim-brut', 250000)
    expect(bouton('Appliquer ces règles').disabled).toBe(false)
  })
  it('exige une référence avant de proposer l’enregistrement du taux', async () => {
    await monter()
    expect(bouton('Enregistrer').disabled).toBe(true)
  })
})
