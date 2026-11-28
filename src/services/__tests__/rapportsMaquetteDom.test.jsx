// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

const donnees = vi.hoisted(() => ({
  entreprises: [
    { id: 'a', name: 'En-Nous', is_active: true, module_heures_supplementaires: true, module_conges: true, module_fiches_paie: true },
    { id: 'b', name: 'Épicerie du Port', is_active: true, module_heures_supplementaires: false, module_conges: false, module_fiches_paie: false },
  ],
  employes: [
    { id: '1', first_name: 'Emma', last_name: 'Bayle', matricule: 'ENN-0001', enterprise_id: 'a', is_active: true },
    { id: '2', first_name: 'Koné', last_name: 'Komi', matricule: 'PIC-0001', enterprise_id: 'b', is_active: true },
  ],
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from(table) {
      const filtres = []
      const query = {
        select() { return this },
        eq(cle, valeur) { filtres.push([cle, valeur]); return this },
        order() { return this },
        in() { return this },
        gte() { return this },
        lte() { return this },
        result() {
          const rows = table === 'enterprises' ? donnees.entreprises : table === 'employees' ? donnees.employes : []
          return rows.filter(row => filtres.every(([cle, valeur]) => row[cle] === valeur))
        },
        single() { return Promise.resolve({ data: this.result()[0] || null, error: null }) },
        then(resolve, reject) { return Promise.resolve({ data: this.result(), error: null }).then(resolve, reject) },
      }
      return query
    },
    rpc: async () => ({ data: [], error: null }),
  },
}))
vi.mock('../../services/paiementBulletins', () => ({
  chargerBulletinsPeriode: async () => ({ bulletins: [], paiementConnu: true }),
  resumerPaieParEmploye: () => new Map(),
  libelleMoyen: () => '',
}))

import Rapports from '../../pages/Rapports'

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('admin', JSON.stringify({ role: 'super_admin' }))
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  localStorage.clear()
})

const rendre = async () => act(async () => root.render(<MemoryRouter><Rapports /></MemoryRouter>))
const bouton = titre => [...host.querySelectorAll('button.rp-sceau')].find(b => b.querySelector('.rp-sceau-titre')?.textContent === titre)
const cliquer = async element => { expect(element).toBeTruthy(); await act(async () => element.click()) }
const choisir = async (element, valeur) => act(async () => {
  element.value = valeur
  element.dispatchEvent(new Event('change', { bubbles: true }))
})

describe('Rapports : maquette validée et fonctions conservées', () => {
  it('rend le cadre sans bandeau supérieur et place contenu puis aperçu dans la colonne droite', async () => {
    await rendre()
    expect(host.querySelector('.rp-page > .ec-cultural-top')).toBeNull()
    expect(host.querySelectorAll('.ec-cultural-band')).toHaveLength(1)
    expect(host.querySelector('.rp-pied .ec-cultural-bottom')?.dataset.culturalMotif).toBe('bogolan')
    expect(host.querySelector('.rp-entete h1')?.textContent).toBe('Rapports')
    const colonnes = host.querySelectorAll('.rp-atelier > .rp-colonne')
    expect(colonnes).toHaveLength(2)
    expect(colonnes[0].querySelector('.rp-cartouche')).not.toBeNull()
    expect([...colonnes[1].children].map(el => el.className)).toEqual(['rp-marge', 'rp-apercu'])
    expect(colonnes[1].textContent).toContain('Aucun aperçu pour l’instant.')
    expect(host.querySelectorAll('.rp-export')).toHaveLength(3)
    expect(host.querySelectorAll('.rp-export[data-ton="principal"]')).toHaveLength(1)
  })

  it('actualise la liste des contenus et les sous-options des jours fériés', async () => {
    await rendre()
    const retards = bouton('Retards')
    expect(retards.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('.rp-marge').textContent).toContain('Retards (planning requis)')
    await cliquer(retards)
    expect(retards.getAttribute('aria-pressed')).toBe('false')
    expect(host.querySelector('.rp-marge').textContent).not.toContain('Retards (planning requis)')
    expect(host.querySelector('.rp-note')).toBeNull()
    await cliquer(bouton('Jours fériés'))
    expect(bouton('Fériés travaillés').getAttribute('aria-pressed')).toBe('true')
    await cliquer(bouton('Fériés travaillés'))
    expect(bouton('Fériés travaillés').getAttribute('aria-pressed')).toBe('false')
    await cliquer(bouton('Jours fériés'))
    expect(host.querySelector('.rp-sous-sceaux')).toBeNull()
  })

  it('filtre les employés, respecte le périmètre et rend visibles les modules désactivés', async () => {
    await rendre()
    const recherche = host.querySelector('input[placeholder="Nom ou matricule"]')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(recherche, 'PIC-0001')
      recherche.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const sujet = host.querySelector('.rp-select-employe')
    expect(sujet.textContent).toContain('Komi')
    expect(sujet.textContent).not.toContain('Bayle')
    await choisir(sujet, '2')
    expect(host.querySelector('.rp-sujet-note').textContent).toContain('PIC-0001')
    expect(recherche.value).toBe('')
    await choisir(host.querySelector('[aria-label="Choisir l’entreprise du rapport"]'), 'a')
    expect(sujet.value).toBe('tous')
    expect(sujet.textContent).toContain('Bayle')
    expect(sujet.textContent).not.toContain('Komi')
    await choisir(host.querySelector('[aria-label="Choisir l’entreprise du rapport"]'), 'b')
    expect(bouton('Paie').disabled).toBe(true)
    expect(bouton('Paie').textContent).toContain('Module non activé')
    expect(bouton('Heures supplémentaires').disabled).toBe(true)
  })

  it('garde le périmètre entreprise pour un administrateur non super-admin', async () => {
    localStorage.setItem('admin', JSON.stringify({ role: 'admin', enterprise_id: 'a', selectedEnterprise: { id: 'a', name: 'En-Nous' } }))
    await rendre()
    expect(host.querySelector('[aria-label="Choisir l’entreprise du rapport"]')).toBeNull()
    expect(host.querySelector('.rp-seuil-nom').textContent).toBe('En-Nous')
    expect(host.querySelector('.rp-select-employe').textContent).toContain('Bayle')
    expect(host.querySelector('.rp-select-employe').textContent).not.toContain('Komi')
    expect(bouton('Paie').disabled).toBe(false)
  })

  it('actualise réellement l’aperçu sans inventer de données', async () => {
    await rendre()
    await cliquer(host.querySelector('.rp-actualiser'))
    expect(host.querySelector('.rp-apercu-vide')).toBeNull()
    expect(host.querySelector('.rp-mesures')).not.toBeNull()
    expect(host.querySelector('.rp-apercu').textContent).toContain('2')
    expect(host.querySelector('.rp-apercu').textContent).toContain('sans planning')
  })

  it('conserve le cadre aligné et une disposition empilée sur mobile', () => {
    const css = readFileSync('src/pages/Rapports.css', 'utf8')
    expect(css).toMatch(/\.rp-entete \{[^}]*width: min\(1432px, calc\(100% - 2 \* var\(--charte-espace-5\)\)\)/)
    expect(css).toMatch(/\.rp-atelier \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
    expect(css).toMatch(/@media \(max-width: 980px\)[\s\S]*?\.rp-atelier \{[^}]*grid-template-columns: minmax\(0, 1fr\)/)
    expect(css).toMatch(/@media \(max-width: 650px\)[\s\S]*?\.rp-page \.rp-select-employe[^}]*font-size: 16px/)
    expect(css).toMatch(/\.rp-page[\s\S]*?:focus-visible \{[^}]*outline:/)
  })
})
