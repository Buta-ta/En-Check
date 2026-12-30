// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 📄 LA FICHE S'OUVRE BLANCHE — « Cannot access 'J' before initialization »
//
//   Constat du 12/12/2026, en production. On cliquait sur une personne :
//   la fiche s'ouvrait sur une PAGE BLANCHE, et la console disait
//
//       Uncaught ReferenceError: Cannot access 'J' before initialization
//           at Array.find (<anonymous>)
//
//   C'est une ZONE MORTE TEMPORELLE (`const` lu avant sa déclaration). La
//   cause, dans `FicheEmployeModal.jsx` :
//
//       const codePaysModal =
//         (entreprises || []).find((e) => e.id === formData.enterprise_id)…
//         ↑ ligne 98
//       const [formData, setFormData] = useState(…)
//         ↑ ligne 135
//
//   Un `.find` lisant `formData` AVANT que `formData` existe. Ce code est
//   passé parce qu'il était AVANT dans le composant : la zone morte ne se
//   voit ni à la relecture, ni dans un test qui lit le source — il faut
//   exécuter le composant. Les tests existants lisaient le fichier.
//
//   ⚠️ CE TEST MONTRE LA FICHE POUR DE VRAI. Si un `const` est lu avant sa
//   déclaration, le composant lève et le test tombe. Une page blanche ne
//   peut plus partir en production sans qu'on le sache.
// ═══════════════════════════════════════════════════════════════════════════

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const etat = vi.hoisted(() => ({ ecritures: [] }))

//  ── Le thème : la fiche le lit sans passer par le fournisseur ──────────────
vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false, theme: {} }),
  ThemeProvider: ({ children }) => children,
}))

//  ── Le toast : rien à afficher ────────────────────────────────────────────
vi.mock('react-hot-toast', () => {
  const toast = () => {}
  toast.success = () => {}
  toast.error = () => {}
  return { default: toast, Toaster: () => null }
})

//  ── Supabase : une chaîne de requête muette ───────────────────────────────
//     Toute lecture rend zéro ligne, toute écriture rend zéro ligne. Ce test
//     ne vérifie pas la base : il vérifie que la fiche SE REND.
vi.mock('../../lib/supabase', () => {
  const query = {
    select: () => query,
    eq: () => query,
    neq: () => query,
    order: () => query,
    limit: () => query,
    in: () => query,
    is: () => query,
    or: () => query,
    lte: () => query,
    gte: () => query,
    lt: () => query,
    gt: () => query,
    ilike: () => query,
    match: () => query,
    update: () => query,
    insert: () => query,
    upsert: () => query,
    maybeSingle: () => query,
    single: () => query,
    then: (suite) => Promise.resolve(suite({ data: [], error: null, count: 0 })),
  }
  return { supabase: { from: () => query, rpc: () => query }, default: { from: () => query } }
})

const ENTREPRISE = { id: 'ent-1', name: 'Pharmacie Blanche Gomes', country_code: 'BJ' }

const EMPLOYE = {
  id: 'junior',
  enterprise_id: 'ent-1',
  first_name: 'Junior',
  last_name: 'MANSTIAMINA',
  position: "Chef d'équipe",
  department: 'Pharmacie',
  is_active: true,
  manager_employee_id: null,
}

let hote = null
let racine = null

const monter = async (props = {}) => {
  hote = document.createElement('div')
  document.body.appendChild(hote)
  racine = createRoot(hote)
  await act(async () => {
    racine.render(
      <FicheEmployeModal
        employee={EMPLOYE}
        mode="edit"
        entreprises={[ENTREPRISE]}
        employes={[EMPLOYE]}
        canEdit
        onClose={() => {}}
        onSaved={() => {}}
        {...props}
      />,
    )
  })
  await act(async () => { await new Promise((resoudre) => setTimeout(resoudre, 0)) })
  return hote
}

//  L'import vient APRÈS les `vi.mock` : sans ça, le module réel serait chargé
//  d'abord, avec son vrai client Supabase.
const { default: FicheEmployeModal } = await import('../../components/FicheEmployeModal')

afterEach(async () => {
  if (racine) await act(async () => { racine.unmount() })
  hote?.remove()
  racine = null
  hote = null
  etat.ecritures = []
})

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('la fiche employé s’ouvre sur un écran, pas sur du blanc', () => {
  it('se rend sans lever « Cannot access before initialization »', async () => {
    //  ⚠️ C'EST LE TEST. Avant la correction, `monter()` levait ici.
    const rendu = await monter()

    //  Un vrai écran : le nom de la personne est à l'écran.
    expect(rendu.textContent).toContain('Junior')
    expect(rendu.textContent).toContain('MANSTIAMINA')
    //  Et le formulaire est là — pas une coquille vide.
    expect(rendu.querySelector('form')).not.toBeNull()
  })

  it('le pays de l’entreprise est LISIBLE, pas planté', async () => {
    const rendu = await monter()
    //  `codePaysModal` lit `formData.enterprise_id` : c'est le calcul qui
    //  plantait. On ne vérifie pas sa valeur exacte — seulement que la fiche
    //  l'a traversé sans mourir.
    expect(rendu.innerHTML.length).toBeGreaterThan(1000)
  })

  it('se rend en mode création aussi', async () => {
    //  Sans employé : `employee?.enterprises` est absent, la première
    //  entreprise doit servir de repli. Même zone morte, autre chemin.
    const rendu = await monter({ employee: null, mode: 'create' })
    expect(rendu.querySelector('form')).not.toBeNull()
  })

  it('se rend quand aucune entreprise n’est fournie', async () => {
    //  Repli `null` : la fiche ne doit pas mourir sur une liste vide.
    const rendu = await monter({ entreprises: [] })
    expect(rendu.querySelector('form')).not.toBeNull()
  })

  it('ouvre le panneau de rattachement depuis le bouton liaison', async () => {
    const rendu = await monter()
    const bouton = rendu.querySelector('.fiche-v2-liaison-btn')
    expect(bouton).not.toBeNull()

    await act(async () => { bouton.click() })
    await act(async () => { await new Promise((resoudre) => setTimeout(resoudre, 0)) })

    expect(rendu.querySelector('.org-liaison')).not.toBeNull()
  })

  it('le bouton organigramme est TOUJOURS là, à côté du bouton liaison', async () => {
    //  « LE BOUTON LIAISON […] EST EN PLUS ET N'ENLÈVE PAS LE BOUTON
    //    ORGANIGRAMME QUI EXISTE DÉJÀ. »
    //  La page Employés fournit toujours `onOpenOrganigramme` ; sans lui, le
    //  bouton organigramme ne se rend pas (et c'est voulu).
    const rendu = await monter({ onOpenOrganigramme: () => {} })
    //  Les deux boutons existent EN MÊME TEMPS. Le panneau de rattachement
    //  n'a pas remplacé l'organigramme : il s'est ajouté.
    expect(rendu.querySelector('.fiche-v2-liaison-btn')).not.toBeNull()
    const titres = [...rendu.querySelectorAll('button')].map((b) => b.getAttribute('title') || '')
    expect(titres.some((t) => /organigramme/i.test(t))).toBe(true)
  })
})
