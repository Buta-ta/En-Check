// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 🧭 « JE NE PEUX PAS CHOISIR LA PERSONNE QUE J'AI SÉLECTIONNÉE »
//
//   Constat du 10/12/2026, Pharmacie Blanche Gomes, fiche de Junior
//   MANSTIAMINA. Le sélecteur « Responsable direct » RETIRAIT de sa liste :
//     · la personne elle-même — normal, on ne dépend pas de soi ;
//     · son responsable ACTUEL — ce qui n'avait aucune raison d'être, et
//       faisait disparaître un nom sans un mot. C'est ce qui rendait la liste
//       incompréhensible.
//
//   Et l'enregistrement pouvait MENTIR : une modification refusée par une
//   règle de sécurité (RLS) revient sans erreur et avec zéro ligne touchée.
//   Le code croyait avoir écrit, l'écran affichait « À jour ».
// ═══════════════════════════════════════════════════════════════════════════

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const etat = vi.hoisted(() => ({ refuse: false, operations: [] }))

vi.mock('../../lib/supabase', () => {
  const queryFor = (table) => {
    let operation = 'select'
    let payload = null
    const resultat = () => ({ data: [], error: null })
    const query = {
      select: () => {
        if (operation === 'update') {
          //  RLS refuse : PostgREST ne renvoie pas d'erreur, et zéro ligne.
          return Promise.resolve(etat.refuse ? { data: [], error: null } : { data: [{ id: 'x' }], error: null })
        }
        return query
      },
      eq: () => query,
      order: () => query,
      update: (values) => { operation = 'update'; payload = values; etat.operations.push({ table, operation, payload }); return query },
      then: (resolve, reject) => Promise.resolve(resultat()).then(resolve, reject),
      catch: (reject) => Promise.resolve(resultat()).catch(reject),
    }
    return query
  }
  return { supabase: { from: (table) => queryFor(table) } }
})

import OrganigrammeVue from '../../components/organigramme/OrganigrammeVue'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const entreprise = '10000000-0000-4000-8000-000000000001'
//  Les six personnes de la Pharmacie Blanche Gomes, telles qu'en base.
const personnes = [
  { id: 'junior', enterprise_id: entreprise, first_name: 'Junior', last_name: 'MANSTIAMINA', position: "Chef d'équipe", is_active: true, manager_employee_id: null },
  { id: 'lavie', enterprise_id: entreprise, first_name: 'La vie', last_name: 'MOKONO', position: 'Caissière', is_active: true, manager_employee_id: null },
  { id: 'mercia', enterprise_id: entreprise, first_name: 'Mercia', last_name: 'MAYOUMA', position: 'Auxiliaire', is_active: true, manager_employee_id: 'junior' },
  { id: 'reine', enterprise_id: entreprise, first_name: 'Reine', last_name: 'LOCKO', position: 'Auxiliaire', is_active: true, manager_employee_id: 'junior' },
]

let host
let root

beforeEach(() => {
  etat.refuse = false
  etat.operations = []
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function monter(props = {}) {
  await act(async () => {
    root.render(<OrganigrammeVue employes={personnes} enterpriseId={entreprise} configurationInitiale="junior" {...props} />)
  })
}

const options = () => Array.from(host.querySelectorAll('select[aria-label="Responsable direct"] option'))
const optionPour = (texte) => options().find((o) => o.textContent.includes(texte))

describe('🧭 le sélecteur de responsable direct', () => {
  it('propose TOUTES les personnes de l’entreprise, sans en faire disparaître', async () => {
    await monter()
    for (const nom of ['Junior', 'La vie', 'Mercia', 'Reine']) {
      expect(optionPour(nom)).toBeTruthy()
    }
  })

  it('garde le responsable ACTUEL dans la liste, marqué comme tel', async () => {
    await monter()
    //  Junior a Mercia pour responsable : Mercia ne disparaît plus.
    const junior = personnes.map((p) => p.id === 'junior' ? { ...p, manager_employee_id: 'mercia' } : p)
    await act(async () => {
      root.render(<OrganigrammeVue employes={junior} enterpriseId={entreprise} configurationInitiale="junior" />)
    })
    const actuel = optionPour('Mercia')
    expect(actuel).toBeTruthy()
    expect(actuel.textContent).toContain('responsable actuel')
    expect(actuel.disabled).toBe(false)
  })

  it('écarte la personne elle-même, et le DIT', async () => {
    await monter()
    const soi = optionPour('Junior')
    expect(soi.disabled).toBe(true)
    expect(soi.textContent).toContain('la personne elle-même')
  })

  it('écarte un subordonné (qui créerait une boucle), et le DIT', async () => {
    await monter()
    //  Mercia dépend de Junior : la nommer responsable de Junior ferait un cercle.
    const mercia = optionPour('Mercia')
    expect(mercia.disabled).toBe(true)
    expect(mercia.textContent).toContain('boucle impossible')
  })

  it('« Aucun responsable » reste offert : on peut toujours repartir de zéro', async () => {
    await monter()
    expect(options()[0].value).toBe('')
    expect(options()[0].textContent).toContain('Aucun responsable')
  })
})

describe('💾 l’enregistrement ne ment pas', () => {
  it('une modification refusée par la base affiche une erreur, pas « À jour »', async () => {
    etat.refuse = true
    await monter()
    const select = host.querySelector('select[aria-label="Responsable direct"]')
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(select), 'value')?.set
    await act(async () => {
      setter?.call(select, 'lavie')
      select.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(etat.operations).toContainEqual({
      table: 'employees', operation: 'update', payload: { manager_employee_id: 'lavie' },
    })
    //  ⚠️ Le défaut : le statut affichait « À jour » alors que zéro ligne
    //  avait été modifiée. L'écran doit dire que rien n'a changé.
    expect(host.querySelector('.org-save-status').textContent).toContain('À vérifier')
    expect(host.querySelector('.org-config-error')).toBeTruthy()
    expect(host.querySelector('.org-config-error').textContent).toMatch(/n’a pas été appliquée/i)
  })

  it('une modification acceptée ne montre aucune erreur', async () => {
    await monter()
    const select = host.querySelector('select[aria-label="Responsable direct"]')
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(select), 'value')?.set
    await act(async () => {
      setter?.call(select, 'lavie')
      select.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(host.querySelector('.org-config-error')).toBeFalsy()
    expect(host.querySelector('.org-save-status').textContent).toContain('À jour')
  })
})
