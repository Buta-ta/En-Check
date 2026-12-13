// @vitest-environment jsdom
// src/pages/__tests__/contratRendu.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚨 LA PAGE CONTRAT ÉTAIT BLANCHE, ET C'ÉTAIT UNE SEULE LIGNE.
// ═══════════════════════════════════════════════════════════════════════════
//
// `Contrat.jsx` passait `sections={sectionsNavAdmin}` — la FONCTION, pas son
// résultat. `SidebarUnique` appelle `sections.filter(...)`. Sur une fonction,
// `.filter` n'existe pas : TypeError levée pendant le rendu, React démonte
// l'arbre, et l'utilisateur voit une page blanche.
//
// ⚠️ AUCUN TEST NE REGARDAIT CETTE PAGE. Les tests de `contratTravail` et de
// `echeancesContrat` vérifient les RÈGLES, pas le RENDU : une page qui ne
// s'affiche pas les laissait tous verts.
//
// ⚠️ ET LE DÉFAUT N'ÉTAIT PAS DANS `App.jsx`. La leçon du round précédent
// était « une route peut être écrite et ne pas exister ». Elle a marché :
// la route est ici parfaitement formée. C'est le composant qui mourait au
// rendu. Deux pannes différentes, même symptôme pour l'utilisateur.
// ═══════════════════════════════════════════════════════════════════════════

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const mock = vi.hoisted(() => ({ from: vi.fn() }))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table) => mock.from(table),
    auth: { getSession: async () => ({ data: { session: null }, error: null }) },
  },
}))

/*  Une chaîne de requête factice : chaque méthode renvoie la même chose, et
    l'attente finale rend une seule ligne. C'est la forme minimale que lit
    `Contrat.jsx` — on ne simule pas Supabase, on répond à ses questions. */
function chaine(ligne) {
  const p = Promise.resolve({ data: ligne, error: null })
  const api = {
    select: () => api,
    eq: () => api,
    order: () => api,
    maybeSingle: () => p,
    single: () => p,
    then: (ok, ko) => p.then(ok, ko),
  }
  return api
}

import Contrat from '../Contrat'
import { ThemeProvider } from '../../contexts/ThemeContext'

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  localStorage.setItem('admin', JSON.stringify({ id: 'a-1', role: 'admin', first_name: 'Awa' }))
  mock.from.mockImplementation(() => chaine(null))
})
afterEach(() => {
  root.unmount()
  host.remove()
  localStorage.clear()
})

async function rendre(chemin) {
  await act(async () => {
    root.render(
      <ThemeProvider>
        <MemoryRouter initialEntries={[chemin]}>
          <Contrat />
        </MemoryRouter>
      </ThemeProvider>,
    )
  })
}

describe('1. 🚨 LA PAGE SE REND — elle ne démonte plus l’arbre', () => {
  it('la page de la liste (/contrats) affiche son titre', async () => {
    await rendre('/contrats')
    expect(host.textContent).toMatch(/Contrat/)
  })

  it('⚠️ la barre latérale est montée, avec ses rubriques', async () => {
    await rendre('/contrats')
    //  C'est `.filter` sur une FONCTION qui tuait la page : si les rubriques
    //  sont là, la liste a bien été construite.
    expect(host.querySelector('.sb'), 'la barre').toBeTruthy()
    expect(host.querySelectorAll('.sb-rail-item').length, 'les rubriques').toBeGreaterThan(0)
  })

  it('aucune erreur de rendu ne remonte pendant le montage', async () => {
    const bavard = vi.spyOn(console, 'error').mockImplementation(() => {})
    await rendre('/contrats')
    const erreurs = bavard.mock.calls.map((c) => String(c[0])).join(' ')
    bavard.mockRestore()
    expect(erreurs).not.toMatch(/is not a function|Cannot read/)
  })
})

describe('2. ⚠️ LE PROFIL N’EST PLUS RELU À CHAQUE RENDU', () => {
  it('un `admin` illisible ne casse pas la page', async () => {
    localStorage.setItem('admin', '{ceci n’est pas du JSON')
    await rendre('/contrats')
    expect(host.textContent).toMatch(/Contrat/)
  })
})
