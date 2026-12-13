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
import { MemoryRouter, Routes, Route } from 'react-router-dom'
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
          {/*  ⚠️ `useParams` NE LIT RIEN HORS D'UNE ROUTE.
              Le premier montage rendait la page sans `:id`, donc la vue
              d'ensemble : la fiche n'apparaissait jamais, et le test croyait
              que la page avait perdu son panneau. C'est le harnais qui était
              faux, pas la page. */}
          <Routes>
            <Route path="/contrat/:id" element={<Contrat />} />
            <Route path="/contrats" element={<Contrat />} />
          </Routes>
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

/* ═══════════════════════════════════════════════════════════════════════════
   🖼️ LE CADRE BOGOLAN, LES KPI — et pas deux fois le même motif.
   ═══════════════════════════════════════════════════════════════════════════ */

async function rendreAvecSalaries(salaries) {
  mock.from.mockImplementation((table) => {
    if (table === 'employees') return chaineTable(salaries)
    return chaine(null)
  })
  await rendre('/contrats')
}

/*  La frise s'ouvre sur un axe de 120 jours. Il faut donc que le montage
    laisse le calcul se faire : l'effet des salariés et celui des pièces
    tournent après le premier rendu. */

/*  Une table qui rend un TABLEAU : c'est ce que lit l'effet des échéances. */
function chaineTable(lignes) {
  const p = Promise.resolve({ data: lignes, error: null })
  const api = {
    select: () => api,
    eq: () => api,
    order: () => api,
    maybeSingle: () => Promise.resolve({ data: lignes?.[0] ?? null, error: null }),
    single: () => Promise.resolve({ data: lignes?.[0] ?? null, error: null }),
    then: (ok, ko) => p.then(ok, ko),
  }
  return api
}

const Effectif = [
  { id: 'e1', first_name: 'Awa', last_name: 'Diallo', contract_type: 'CDI', hire_date: '2024-01-01', essai_jours: 30, enterprise_id: 'x' },
  { id: 'e2', first_name: 'Koffi', last_name: 'Mensah', contract_type: 'CDD', hire_date: '2024-01-01', contract_end_date: '2024-12-31', essai_jours: 0, enterprise_id: 'x' },
  { id: 'e3', first_name: 'Fatou', last_name: 'Bio', contract_type: null, hire_date: null, enterprise_id: 'x' },
]

describe('3. 🖼️ LE MOTIF ENTOURE LA SECTION, IL NE LA SURMONTE PLUS', () => {
  it('le cadre est posé autour du contenu', async () => {
    await rendre('/contrats')
    const cadre = host.querySelector('.contrat-cadre')
    expect(cadre, 'le cadre').toBeTruthy()
    //  ⚠️ La plaque est DEDANS : c'est ce qui fait qu'elle est entourée.
    expect(cadre.querySelector('.contrat-plaque'), 'la plaque dans le cadre').toBeTruthy()
  })

  it('⚠️ LE CADRE N’ENTOURE QUE LE BLOC D’EN HAUT, PAS LA PAGE', async () => {
    //  « je ne t'ai pas demandé de couvrir toute la page du bandeau actuel,
    //  j'ai dit d'entourer le bloc d'en haut ». Le cadre ne doit contenir NI
    //  les KPI, NI la liste des salariés.
    await rendre('/contrats')
    const cadre = host.querySelector('.contrat-cadre')
    expect(cadre.querySelector('.contrat-plaque'), 'la plaque dedans').toBeTruthy()
    expect(cadre.querySelector('.contrat-kpi'), 'les KPI dehors').toBeNull()
    expect(cadre.querySelector('.contrat-fiche'), 'la fiche dehors').toBeNull()
    expect(cadre.querySelectorAll('.contrat-silhouette, .contrat-ligne').length, 'la liste dehors').toBe(0)
  })

  it('⚠️ le motif est en placement `cadre`, pas `top`', async () => {
    await rendre('/contrats')
    const toile = host.querySelector('.contrat-cadre .ec-cultural-cadre')
    expect(toile, 'la toile du motif dans le cadre').toBeTruthy()
    expect(toile.className).toMatch(/ec-cultural-cadre/)
  })

  it('⚠️ il n’y a PAS deux fois le même motif sur la page (D-003)', async () => {
    await rendre('/contrats')
    expect(host.querySelectorAll('.ec-cultural-band').length, 'une seule bande').toBe(1)
  })

  it('la toile ne prend ni clic ni clavier', async () => {
    await rendre('/contrats')
    const toile = host.querySelector('.ec-cultural-cadre')
    expect(toile.getAttribute('aria-hidden')).toBe('true')
  })
})

describe('4. 🖼️ LA GRILLE DE LA MAQUETTE : PORTEFEUILLE · FRISE · FICHE', () => {
  it('⚠️ les trois colonnes de la maquette sont là', async () => {
    await rendreAvecSalaries(Effectif)
    expect(host.querySelector('.contrat-grille'), 'la grille').toBeTruthy()
    expect(host.querySelector('.contrat-portefeuille'), 'le portefeuille').toBeTruthy()
    expect(host.querySelector('.contrat-frise'), 'la frise').toBeTruthy()
    expect(host.querySelector('.contrat-cote'), 'la fiche').toBeTruthy()
  })

  it('⚠️ la sidebar + le rail ne sont PAS touchés par la refonte', async () => {
    //  « ne touche pas à la sidebar + rail d'En check »
    await rendreAvecSalaries(Effectif)
    expect(host.querySelector('.sb'), 'la barre existe toujours').toBeTruthy()
    expect(host.querySelectorAll('.sb-rail-item').length, 'les rubriques').toBeGreaterThan(0)
    //  La grille est DANS la coque, à côté de la barre — pas à sa place.
    expect(host.querySelector('.sb .contrat-grille'), 'la grille n’est pas dans la barre').toBeNull()
  })

  it('le portefeuille compte l’effectif, pas des zéros', async () => {
    await rendreAvecSalaries(Effectif)
    const bloc = host.querySelector('.contrat-portefeuille')
    expect(bloc.textContent).toMatch(/3/)
    expect(bloc.textContent).toMatch(/salariés actifs/)
  })

  it('⚠️ « 3 sans type » est écrit dans la plaque, comme la maquette', async () => {
    await rendreAvecSalaries([
      { id: 'e1', first_name: 'Awa', contract_type: 'CDI', hire_date: '2024-01-01', enterprise_id: 'x' },
      { id: 'e2', first_name: 'Koffi', contract_type: null, enterprise_id: 'x' },
    ])
    expect(host.querySelector('.contrat-plaque-compte').textContent).toBe('1 sans type')
  })

  it('⚠️ l’axe de la frise porte SES dates, pas des traits décoratifs', async () => {
    await rendreAvecSalaries(Effectif)
    const grads = [...host.querySelectorAll('.contrat-axe-grad-mot')]
    expect(grads.length, 'cinq bornes').toBe(5)
    //  Une date réelle au format jj/mm — pas « • » ni « | ».
    expect(grads[0].textContent).toMatch(/^\d{2}\/\d{2}$/)
  })

  it('⚠️ UNE FRISE VIDE NE DOIT PAS ÊTRE MUETTE : elle nomme les sans-date', async () => {
    //  Mesuré en prod : DATEES=0 INCONNUES=0 MUETS=10/10. C'est ce cas-là
    //  qu'il faut couvrir — c'est le cas réel.
    await rendreAvecSalaries([
      { id: 'e1', first_name: 'Emma', last_name: 'BAYLE', contract_type: null, enterprise_id: 'x' },
      { id: 'e2', first_name: 'Koné', last_name: 'KOMI', contract_type: null, enterprise_id: 'x' },
    ])
    const piste = host.querySelector('.contrat-piste[data-ton="manque"]')
    expect(piste, 'la piste sans date').toBeTruthy()
    expect(piste.textContent).toMatch(/Sans date à calculer/)
    expect(piste.textContent).toMatch(/Emma/)
    expect(piste.textContent).toMatch(/Koné/)
    //  Et pas une barre posée au hasard sur l'axe.
    expect(host.querySelectorAll('.contrat-barre').length, 'aucune fausse barre').toBe(0)
  })

  it('⚠️ LE CDI MONTRE LA PERSONNE : photo + nom dans le panneau', async () => {
    //  « pourquoi tu n'affiches pas le profil et photo de l'employé en CDI ? »
    mock.from.mockImplementation((table) => {
      if (table === 'employees') return chaineTable(Effectif)
      return chaine(null)
    })
    await rendre('/contrat/e1')
    const personne = host.querySelector('.contrat-cote-personne')
    expect(personne, 'le bloc personne').toBeTruthy()
    expect(personne.textContent).toMatch(/Awa Diallo/)
    expect(personne.querySelector('.ec-profile-photo'), 'la photo').toBeTruthy()
  })

  it('⚠️ l’écran dit « à renseigner », jamais « non conforme »', async () => {
    await rendreAvecSalaries(Effectif)
    expect(host.textContent).toMatch(/sans type|à renseigner|non renseigné/i)
    expect(host.textContent).not.toMatch(/non conforme|irrégulier/i)
  })

  it('⚠️ la portée est écrite : un contrat verbal reste valable', async () => {
    await rendreAvecSalaries(Effectif)
    expect(host.querySelector('.contrat-panneau-portee').textContent).toMatch(/verbal/)
  })
})

describe('5. 🗓️ LE JOURNAL ET LES PIÈCES DISENT LEUR ÉTAT, PAS UN MENSONGE', () => {
  it('⚠️ le journal est vide, et il le DIT', async () => {
    //  La maquette montrait quatre noms : c'étaient ceux du modèle d'image.
    await rendreAvecSalaries(Effectif)
    const journal = host.querySelector('.contrat-journal')
    expect(journal, 'le panneau journal').toBeTruthy()
    expect(journal.textContent).toMatch(/Aucune décision de contrat enregistrée/)
    expect(journal.textContent).toMatch(/vide/)
    //  Aucun faux nom d'auteur dans le journal.
    expect(journal.querySelectorAll('li, tbody tr').length, 'aucune ligne inventée').toBe(0)
  })

  it('⚠️ les pièces affichent « — » quand elles ne sont pas lues, jamais « 0 »', async () => {
    await rendreAvecSalaries(Effectif)
    const comptes = host.querySelector('.contrat-cote-comptes')
    expect(comptes.textContent).toMatch(/Pièces du dossier/)
    expect(comptes.textContent).toMatch(/—/)
  })
})
