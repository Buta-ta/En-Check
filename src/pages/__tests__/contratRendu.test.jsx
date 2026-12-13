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

describe('4. 📊 LES KPI DISENT COMBIEN **ET QUI**', () => {
  it('⚠️ un anneau donne la proportion, pas quatre rectangles', async () => {
    await rendreAvecSalaries(Effectif)
    const anneau = host.querySelector('.contrat-anneau')
    expect(anneau, 'l’anneau de proportion').toBeTruthy()
    expect(anneau.getAttribute('style')).toMatch(/--part:\s*67%/)
    //  « tes kpi sont moches, tu utilises trop les formes rectangles »
    expect(host.querySelectorAll('.contrat-kpi-tuile').length, 'plus aucune tuile').toBe(0)
  })

  it('les trois comptes sont des lignes, avec leurs libellés', async () => {
    await rendreAvecSalaries(Effectif)
    const lignes = [...host.querySelectorAll('.contrat-kpi-ligne')]
    expect(lignes.length).toBe(3)
    const mots = lignes.map((l) => l.textContent).join(' ')
    expect(mots).toMatch(/type de contrat/i)
    expect(mots).toMatch(/Sans type/i)
    expect(mots).toMatch(/incomplet/i)
  })

  it('les chiffres sont ceux de l’effectif, pas des zéros', async () => {
    await rendreAvecSalaries(Effectif)
    const chiffres = [...host.querySelectorAll('.contrat-kpi-ligne-n')].map((n) => n.textContent)
    expect(chiffres).toEqual(['2', '1', '0'])
    expect(host.querySelector('.contrat-anneau-texte').textContent).toBe('2sur 3')
  })

  it('⚠️ LE CDI MONTRE LA PERSONNE : photo + nom', async () => {
    //  « pourquoi tu n'affiches pas le profil et photo de l'employé en CDI ? »
    await rendreAvecSalaries(Effectif)
    const avec = [...host.querySelectorAll('.contrat-kpi-groupe')]
      .find((g) => g.dataset.ton === 'ok')
    expect(avec, 'le groupe des contrats').toBeTruthy()
    expect(avec.textContent).toMatch(/Awa/)
    expect(avec.textContent).toMatch(/Koffi/)
    expect(avec.querySelectorAll('.contrat-kpi-visage .ec-profile-photo').length).toBe(2)
  })

  it('⚠️ ceux qui n’ont pas encore de type ont aussi un visage', async () => {
    await rendreAvecSalaries(Effectif)
    const sans = [...host.querySelectorAll('.contrat-kpi-groupe')]
      .find((g) => g.dataset.ton === 'manque')
    expect(sans, 'le groupe sans type').toBeTruthy()
    expect(sans.textContent).toMatch(/Fatou/)
  })

  it('⚠️ l’écran dit « à renseigner », jamais « non conforme »', async () => {
    await rendreAvecSalaries(Effectif)
    const bloc = host.querySelector('.contrat-kpi').textContent
    expect(bloc).toMatch(/à renseigner/)
    expect(bloc).not.toMatch(/non conforme|irrégulier/i)
  })

  it('⚠️ la portée est écrite : un contrat verbal reste valable', async () => {
    await rendreAvecSalaries(Effectif)
    expect(host.querySelector('.contrat-kpi-portee').textContent).toMatch(/verbal/)
  })

  it('⚠️ une ligne « 0 » n’est pas peinte en rouge quand il n’y a rien à signaler', async () => {
    await rendreAvecSalaries([
      { id: 'e1', first_name: 'Awa', contract_type: 'CDI', hire_date: '2024-01-01', essai_jours: 30, enterprise_id: 'x' },
    ])
    const lignes = [...host.querySelectorAll('.contrat-kpi-ligne')]
    const sansType = lignes.find((l) => /sans type/i.test(l.textContent))
    expect(sansType.dataset.ton).toBe('ok')
  })
})

describe('5. 🗓️ LE BANDEAU D’ÉCHÉANCES NE DIT PAS « RIEN » TOUT SEUL', () => {
  it('⚠️ « rien à décider » est expliqué par ce qui a été lu', async () => {
    //  La phrase refusée : « Aucune échéance à signaler sur les contrats lus ».
    await rendreAvecSalaries([
      { id: 'e1', first_name: 'Awa', contract_type: 'CDI', hire_date: '2024-01-01', essai_jours: 30, enterprise_id: 'x' },
    ])
    const bandeau = host.querySelector('.contrat-bandeau')
    expect(bandeau, 'le bandeau existe même quand il n’y a rien').toBeTruthy()
    expect(bandeau.textContent).not.toMatch(/Aucune échéance à signaler/)
    expect(bandeau.textContent).toMatch(/cent vingt prochains jours/)
  })

  it('⚠️ les salariés SANS aucun type sont nommés : ils n’ont rien à lire', async () => {
    //  Le vrai cas de la base : neuf salariés sur dix n'ont pas de type de
    //  contrat, donc aucune ligne d'échéance — et le bandeau se taisait.
    await rendreAvecSalaries([
      { id: 'e1', first_name: 'Fatou', contract_type: null, hire_date: '2024-02-01', enterprise_id: 'x' },
      { id: 'e2', first_name: 'Koffi', contract_type: null, hire_date: '2024-03-01', enterprise_id: 'x' },
    ])
    const nuance = host.querySelector('.contrat-bandeau-nuance')
    expect(nuance, 'la nuance sur les salariés sans type').toBeTruthy()
    expect(nuance.textContent).toMatch(/2 salariés n’ont aucun type/)
    expect(nuance.textContent).toMatch(/rien à lire/)
  })
})
