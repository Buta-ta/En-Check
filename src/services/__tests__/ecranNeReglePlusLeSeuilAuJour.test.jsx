// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 186 — CE QUE LA SAUVEGARDE ENVOIE VRAIMENT, POUR LE BÉNIN
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ POURQUOI CE TEST EXISTE, ALORS QUE `sauvegardeNeReecritPasLeSeuil.test.js`
//    COUVRE DÉJÀ LA FONCTION PURE.
//
//    La fonction pure ne voit que ce qu'on lui donne. Or `settingsForm` est
//    rempli par `getOvertimeSettingsAvecOrigine`, qui FUSIONNE les défauts du
//    pays avec la ligne en base : le formulaire porte donc `daily_threshold`
//    même quand aucun écran ne l'affiche. Masquer le champ dans le rendu ne
//    suffisait pas — il fallait le retirer du corps envoyé.
//
//    Ce test monte la vraie page, clique « Sauvegarder », et regarde l'objet
//    réellement passé au service. C'est le seul endroit où l'on peut prouver
//    que la valeur ne part pas.
// ═══════════════════════════════════════════════════════════════════════════

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import HeuresSupplementaires from '../../pages/HeuresSupplementaires'

const mocks = vi.hoisted(() => ({
  calculate: vi.fn(),
  save: vi.fn(),
  toggleTheme: vi.fn(),
  entreprise: {
    id: 'ent',
    name: 'Usine Sokale',
    code: 'SOK',
    //  ⚠️ Le pays n'est pas décoratif : c'est lui qui décide du décompte
    //     hebdomadaire, donc du retrait des champs journaliers.
    country_code: 'BJ',
    logo_url: 'https://exemple.supabase.co/x.png',
    module_heures_supplementaires: true,
  },
}))

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false, toggleTheme: mocks.toggleTheme }),
}))
vi.mock('../../components/PageHeader', () => ({ default: () => null }))
vi.mock('../holidayService', () => ({ default: { isHoliday: async () => null } }))
vi.mock('../featureService', () => ({
  FEATURES: { HEURES_SUPPLEMENTAIRES: 'overtime' },
  default: {
    hasFeature: async () => true,
    getOvertimeSettings: async () => ({ rate_normal: 25, rate_major: 50 }),
    /*  ⚠️ LE CONTRAT DU VRAI SERVICE : il rend les défauts FUSIONNÉS avec la
           ligne en base. Un mock qui omettrait `daily_threshold` rendrait ce
           test vert sans rien prouver — c'est le piège classique du faux qui
           ne ressemble pas au vrai. */
    getOvertimeSettingsAvecOrigine: async () => ({
      settings: {
        rate_normal: 25,
        rate_major: 50,
        overtime_major_after_hours: 2,
        daily_threshold: 8,
        daily_threshold_major: 10,
        weekly_threshold: 44,
      },
      provenance: { origine: 'entreprise' },
    }),
    loadSchedules: async () => [],
    calculateOvertimeForEmployeeDay: mocks.calculate,
    saveOvertimeSettings: mocks.save,
  },
}))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        in: () => q,
        gte: () => q,
        lte: () => q,
        order: () => q,
        maybeSingle: async () => ({ error: null, data: mocks.entreprise }),
        single: async () => ({ error: null, data: mocks.entreprise }),
        range: async () => ({ error: null, data: [] }),
      }
      return q
    },
  },
}))

let root, host

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mocks.calculate.mockReset().mockImplementation(() => ({
    contractualSeconds: 28800,
    totalOvertimeSeconds: 0,
    overtimeSeconds: 0,
    rateApplied: 25,
  }))
  mocks.save.mockReset().mockResolvedValue({ ok: true })
  localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'ent' }))
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  localStorage.clear()
})

const cliquer = async (texte) => {
  const bouton = [...host.querySelectorAll('button')].find((b) => b.textContent === texte)
  expect(bouton, `bouton « ${texte} » introuvable`).toBeTruthy()
  await act(async () => bouton.click())
}

it('n’envoie NI daily_threshold NI daily_threshold_major au Bénin', async () => {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <HeuresSupplementaires />
      </MemoryRouter>,
    ),
  )
  await cliquer('Règles de calcul')
  await cliquer('Sauvegarder')

  expect(mocks.save).toHaveBeenCalledTimes(1)
  const charge = mocks.save.mock.calls[0][1]

  /*  ⚠️ C'EST LA LIGNE DU ROUND 186.
         Le formulaire portait 8 et 10 (les défauts fusionnés). Ils ne partent
         plus : la sauvegarde ne peut donc plus ramener un seuil que personne
         n'a touché. */
  expect(charge).not.toHaveProperty('daily_threshold')
  expect(charge).not.toHaveProperty('daily_threshold_major')
})

it('envoie quand même le reste — on ne jette pas le formulaire avec l’eau du bain', async () => {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <HeuresSupplementaires />
      </MemoryRouter>,
    ),
  )
  await cliquer('Règles de calcul')
  await cliquer('Sauvegarder')

  const charge = mocks.save.mock.calls[0][1]
  //  ⚠️ Une correction qui viderait la sauvegarde serait pire que le défaut :
  //     l'entreprise perdrait ses taux en croyant avoir enregistré.
  expect(charge.weekly_threshold).toBe(44)
  expect(charge.rate_normal).toBe(25)
  expect(charge.rate_major).toBe(50)
  expect(charge.overtime_major_after_hours).toBe(2)
})

it('l’écran explique le décompte hebdomadaire au lieu de régler un seuil au jour', async () => {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <HeuresSupplementaires />
      </MemoryRouter>,
    ),
  )
  await cliquer('Règles de calcul')

  const tiroir = host.querySelector('dialog')
  //  ⚠️ Le champ « après combien d'heures sup » n'a plus de sens pour un pays
  //     qui décompte à la semaine : il ne déclenche rien.
  expect(tiroir.querySelector('#ot-overtime_major_after_hours')).toBeNull()
  //  ⚠️ Et l'exemple qui posait « 0h → 8h » en dur a disparu avec lui.
  expect(tiroir.textContent).not.toContain('0h → 8h')
  //  La règle du pays est dite, avec ses taux et son article.
  const sections = [...host.querySelectorAll('.ot-rules-section')]
  const declenchement = sections.find((s) => s.querySelector('h3')?.textContent === 'Déclenchement')
  expect(declenchement).toBeTruthy()
  expect(declenchement.textContent).toContain('à la semaine')
  expect(declenchement.textContent).toContain('40 h')
  expect(declenchement.textContent).toContain('12 %')
  expect(declenchement.textContent).toContain('35 %')
})

it('garde le plafond journalier accessible — il reste une règle du jour', async () => {
  //  ⚠️ On ne confond pas deux nettoyages : le SEUIL au jour disparaît, le
  //     PLAFOND au jour reste (art. 146). C'est toute la distinction du 185.
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <HeuresSupplementaires />
      </MemoryRouter>,
    ),
  )
  await cliquer('Règles de calcul')
  expect(host.querySelector('#ot-plafond_journalier_heures')).toBeTruthy()
})
