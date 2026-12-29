// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 12/12/2026 — DEUX CONSTATS EN PRODUCTION, ET CE QU'ILS ONT RÉVÉLÉ
//
//  ── 1 · « REMETS LE BOUTON ORGANIGRAMME À CÔTÉ DU BOUTON RATTACHEMENT ;
//           ON NE LE VOIT PAS QUAND IL S'AGIT D'UN EMPLOYÉ QUI EXISTE. »
//
//     Le bouton existait… dans le code. Mais il était enveloppé dans
//     `{onOpenOrganigramme && (…)}` : trois pages sur quatre (Pointages,
//     Pauses, fiche 360°) ne passent pas cette prop, et le bouton
//     DISPARAISSAIT de leur en-tête. Un bouton qui n'apparaît que sur une
//     page sur quatre n'est pas un bouton.
//
//  ── 2 · « LA MODIFICATION N'A PAS ÉTÉ APPLIQUÉE : VOS DROITS SUR CETTE
//           ENTREPRISE NE LE PERMETTENT PAS. »
//
//     Ce message était servi pour TOUTE erreur sans texte — réseau coupé,
//     déclencheur refusé, champ invalide. Une accusation de droits à tort
//     envoie chercher une autorisation qu'on a déjà, pendant que la vraie
//     cause reste invisible. Vérifié sur la base : l'écriture pousse très
//     bien pour l'admin d'EN-NOUS ; le refus était donc soit un autre
//     compte, soit une autre cause. On ne l'affirme plus qu'à bon escient.
// ═══════════════════════════════════════════════════════════════════════════

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const lire = (chemin) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false, theme: {} }),
  ThemeProvider: ({ children }) => children,
}))
vi.mock('react-hot-toast', () => {
  const toast = () => {}
  toast.success = () => {}
  toast.error = () => {}
  return { default: toast, Toaster: () => null }
})

const donnees = vi.hoisted(() => ({ lignes: [] }))

vi.mock('../../lib/supabase', () => {
  const query = {
    select: () => query, eq: () => query, neq: () => query, order: () => query,
    limit: () => query, in: () => query, is: () => query, or: () => query,
    lte: () => query, gte: () => query, lt: () => query, gt: () => query,
    ilike: () => query, match: () => query, update: () => query, insert: () => query,
    upsert: () => query, maybeSingle: () => query, single: () => query, delete: () => query,
    then: (suite) => Promise.resolve(suite({ data: [], error: null, count: 0 })),
  }
  return { supabase: { from: () => query, rpc: () => query }, default: { from: () => query } }
})

const { default: FicheEmployeModal } = await import('../../components/FicheEmployeModal')

const EMPLOYE = {
  id: 'junior', enterprise_id: 'ent-1', first_name: 'Junior',
  last_name: 'MANSTIAMINA', department: 'Pharmacie', is_active: true,
  manager_employee_id: null,
}

let racine = null
let hote = null

const monter = async (props = {}) => {
  hote = document.createElement('div')
  document.body.appendChild(hote)
  racine = createRoot(hote)
  await act(async () => {
    racine.render(
      <FicheEmployeModal
        employee={EMPLOYE}
        mode="edit"
        entreprises={[{ id: 'ent-1', name: 'EN-NOUS', country_code: 'BJ' }]}
        employes={[EMPLOYE]}
        canEdit
        onClose={() => {}}
        onSaved={() => {}}
        {...props}
      />,
    )
  })
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
  return hote
}

afterEach(async () => {
  if (racine) await act(async () => { racine.unmount() })
  hote?.remove()
  racine = null
  hote = null
  donnees.lignes = []
})

const boutonOrganigramme = (rendu) =>
  [...rendu.querySelectorAll('button')]
    .find((bouton) => /organigramme/i.test(bouton.getAttribute('title') || ''))

describe('1 · le bouton organigramme est là, sur TOUTES les pages', () => {
  it('apparaît MÊME quand la page ne sait pas ouvrir l’organigramme', async () => {
    //  C'est le cas de Pointages, Pauses et de la fiche 360° : aucune ne passe
    //  `onOpenOrganigramme`. Avant, le bouton disparaissait.
    const rendu = await monter()
    expect(boutonOrganigramme(rendu)).toBeTruthy()
  })

  it('apparaît quand la page sait l’ouvrir — et elle délègue alors', async () => {
    const ouvert = vi.fn()
    const rendu = await monter({ onOpenOrganigramme: ouvert })

    const bouton = boutonOrganigramme(rendu)
    expect(bouton).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(ouvert).toHaveBeenCalledTimes(1)
  })

  it('ouvre l’organigramme DANS la fiche quand la page ne le fait pas', async () => {
    const rendu = await monter()
    const bouton = boutonOrganigramme(rendu)
    await act(async () => { bouton.click() })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })

    //  La modale de l'organigramme est montée : sa vue porte `.org-`.
    expect(rendu.querySelector('[class*="org-"]')).not.toBeNull()
  })

  it('les deux boutons cohabitent toujours', async () => {
    const rendu = await monter()
    expect(rendu.querySelector('.fiche-v2-liaison-btn')).not.toBeNull()
    expect(boutonOrganigramme(rendu)).toBeTruthy()
  })

  it('aucune page n’a besoin de fournir la prop pour avoir le bouton', () => {
    //  La garantie de fond : le rendu ne dépend plus de la prop.
    const fiche = lire('src/components/FicheEmployeModal.jsx')
    expect(fiche).not.toMatch(/\{onOpenOrganigramme && \(\s*<button/)
    expect(fiche).toContain('const ouvrirOrganigramme = () => {')
  })
})

describe('2 · le message d’erreur ne ment pas sur les droits', () => {
  const panneau = lire('src/components/organigramme/RattachementPanneau.jsx')

  it('« vos droits » est réservé à un VRAI refus de sécurité', () => {
    //  Trois signaux seulement : la marque interne, la phrase PostgreSQL des
    //  règles de sécurité, le refus de permission.
    expect(panneau).toContain("message === 'refus rls'")
    expect(panneau).toMatch(/row-level security\|violates row-level\|permission denied/i)
  })

  it('le réseau n’est pas accusé d’être un refus de droits', () => {
    expect(panneau).toContain('MESSAGE_RESEAU')
    expect(panneau).toMatch(/failed to fetch\|networkerror\|network request failed\|timeout\|aborted/i)
  })

  it('un refus de déclencheur garde sa phrase, en français', () => {
    //  « appartiennent à la même entreprise », « créerait une boucle »… sont
    //  déjà rédigées pour l'utilisateur : on ne les remplace pas par une
    //  accusation de droits.
    expect(panneau).toContain('appartiennent à la même entreprise')
    expect(panneau).toContain('Rien n’a changé.')
  })

  it('une erreur vide ne devient plus « vos droits »', () => {
    //  L'ancienne version rendait MESSAGE_REFUS dès que `!message`.
    expect(panneau).not.toMatch(/if \(!message \|\| message === 'refus rls'/)
  })

  it('toute erreur dit qu’elle n’a rien changé', () => {
    //  La promesse faite à la personne : l'écran ne laisse jamais croire à
    //  une écriture qui n'a pas eu lieu.
    //  Les messages viennent de constantes distinctes : c'est le TEXTE qui
    //  compte, pas la forme du `return`. On compte les constantes + les
    //  retours en ligne.
    const enLigne = panneau.match(/return [^\n]*Rien n’a changé[^\n]*/g) || []
    const constantes = panneau.match(/const MESSAGE_[A-Z_]+ = '[^']*Rien n’a changé[^']*'/g) || []
    expect(enLigne.length + constantes.length).toBeGreaterThanOrEqual(4)
  })
})
