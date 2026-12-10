// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
const structureMock = vi.hoisted(() => ({
  employee_reporting_lines: [],
  employee_org_unit_assignments: [],
  enterprise_org_units: [],
  enterprise_org_levels: [],
  operations: [],
}))
vi.mock('../../lib/supabase', () => {
  const queryFor = (table) => {
    const result = () => ({ data: structureMock[table] || [], error: null })
    let operation = 'select'
    let payload = null
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      update: (values) => { operation = 'update'; payload = values; structureMock.operations.push({ table, operation, payload }); return query },
      insert: (values) => { operation = 'insert'; payload = values; structureMock.operations.push({ table, operation, payload }); return query },
      delete: () => { operation = 'delete'; structureMock.operations.push({ table, operation }); return query },
      single: () => Promise.resolve({ data: { id: 'line-added', ...payload }, error: null }),
      //  ⚠️ `.select()` APRÈS un `update` : le code le demande pour vérifier
      //  qu'une ligne a bien été modifiée (une règle de sécurité peut refuser en
      //  silence, sans erreur). Le mock doit donc répondre comme PostgREST :
      //  une ligne modifiée pour un `update`, `data` vide pour un `delete`.
      select: () => {
        //  Un `update ... select` renvoie les lignes modifiées ; une LECTURE
        //  (`select` initial) garde son résultat de table.
        if (operation === 'update') return Promise.resolve({ data: [{ id: payload?.id || 'ligne-modifiee' }], error: null })
        if (operation === 'insert') return Promise.resolve({ data: { id: 'line-added', ...payload }, error: null })
        return query
      },
      then: (resolve, reject) => Promise.resolve(operation === 'insert' ? { data: { id: 'line-added', ...payload }, error: null } : result()).then(resolve, reject),
      catch: (reject) => Promise.resolve(result()).catch(reject),
    }
    return query
  }
  return { supabase: { from: (table) => queryFor(table) } }
})

import OrganigrammeVue from '../../components/organigramme/OrganigrammeVue'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const entreprise = '10000000-0000-4000-8000-000000000001'
const autreEntreprise = '10000000-0000-4000-8000-000000000002'
const personnes = [
  { id: 'boss', enterprise_id: entreprise, first_name: 'Awa', last_name: 'Directrice', position: 'Direction', department: 'Direction', is_active: true, manager_employee_id: null },
  { id: 'lead', enterprise_id: entreprise, first_name: 'Binta', last_name: 'Responsable', position: 'RH', department: 'Ressources humaines', is_active: true, manager_employee_id: 'boss' },
  { id: 'staff', enterprise_id: entreprise, first_name: 'Célestin', last_name: 'Collaborateur', position: 'Chargé RH', department: 'Ressources humaines', is_active: true, manager_employee_id: 'lead' },
  { id: 'staff-2', enterprise_id: entreprise, first_name: 'Dara', last_name: 'Autre', position: 'Comptable', department: 'Finance', is_active: true, manager_employee_id: 'boss' },
  { id: 'inactive', enterprise_id: entreprise, first_name: 'Émile', last_name: 'Inactif', is_active: false, manager_employee_id: 'boss' },
  { id: 'other-company', enterprise_id: autreEntreprise, first_name: 'Fara', last_name: 'Autre entreprise', is_active: true },
]

let host
let root

beforeEach(() => {
  Object.keys(structureMock).forEach((key) => { structureMock[key] = [] })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function mount(props = {}) {
  await act(async () => {
    root.render(<OrganigrammeVue employes={personnes} enterpriseId={entreprise} {...props} />)
  })
}

const carte = (name) => Array.from(host.querySelectorAll('.org-carte'))
  .find((element) => element.textContent.includes(name))

function changeInput(input, value) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
}

describe('vue Organigramme', () => {
  it('affiche l’arbre de l’entreprise active, sans employés inactifs ni autres entreprises', async () => {
    await mount()
    expect(carte('Awa Directrice')).toBeTruthy()
    expect(carte('Binta Responsable')).toBeTruthy()
    expect(carte('Célestin Collaborateur')).toBeTruthy()
    expect(carte('Dara Autre')).toBeTruthy()
    expect(carte('Émile Inactif')).toBeFalsy()
    expect(carte('Fara Autre entreprise')).toBeFalsy()
    expect(host.querySelectorAll('.org-enfants').length).toBe(2)
    //  ⚠️ Les deux compteurs d'en-tête (« 4 collaborateurs », « 3 rattachements »)
    //  ont quitté la barre avec la maquette B : ils coûtaient un rang entier pour
    //  deux chiffres, sur un écran qui en fait 900 px de haut. L'effectif se lit
    //  désormais dans l'arbre lui-même — quatre cartes, et les compteurs
    //  « N directs » de chaque responsable.
    expect(host.querySelectorAll('.org-carte').length).toBe(4)
    expect(carte('Awa Directrice').querySelector('.org-effectif').textContent).toContain('2 directs')
  })

  it('recherche un collaborateur en gardant ses responsables visibles et le nombre réel de rapports', async () => {
    await mount()
    const input = host.querySelector('input[aria-label="Rechercher dans l’organigramme"]')
    await act(async () => changeInput(input, 'Célestin'))
    expect(carte('Awa Directrice')).toBeTruthy()
    expect(carte('Binta Responsable')).toBeTruthy()
    expect(carte('Célestin Collaborateur')).toBeTruthy()
    expect(carte('Dara Autre')).toBeFalsy()
    expect(carte('Binta Responsable').querySelector('.org-effectif').textContent).toContain('1 direct')
    expect(host.querySelector('.org-action-secondaire').disabled).toBe(true)
  })

  it('bascule le même organigramme en mode organisation, avec la personne ciblée et le statut de sauvegarde', async () => {
    const onCloseConfiguration = vi.fn()
    await mount({ configurationInitiale: 'staff', onCloseConfiguration })
    expect(host.textContent).toContain('Organiser')
    expect(host.textContent).toContain('Chaque changement est enregistré immédiatement')
    expect(host.textContent).toContain('Célestin Collaborateur')
    //  Le panneau latéral de droite est devenu la BANDE D'IDENTITÉ (maquette B) :
    //  même information (la personne, son responsable direct), mais sur un rang,
    //  au-dessus de l'arbre — plus de colonne de formulaire.
    expect(host.querySelector('[aria-label="Personne à organiser"]')).toBeTruthy()
    expect(host.querySelector('[role="tablist"][aria-label="Mode de l’organigramme"] [aria-selected="true"]')?.textContent).toBe('Organiser')
    expect(host.querySelector('.org-save-status').textContent).toContain('À jour')

    await act(async () => carte('Dara Autre').querySelector('button').click())
    expect(host.querySelector('.org-bande-personne').textContent).toContain('Dara Autre')
  })

  it('enregistre un changement hiérarchique directement et met à jour l’arbre', async () => {
    await mount({ configurationInitiale: 'staff' })
    const managerSelect = host.querySelector('select[aria-label="Responsable direct"]')
    await act(async () => {
      changeInput(managerSelect, 'staff-2')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(structureMock.operations).toContainEqual({
      table: 'employees', operation: 'update', payload: { manager_employee_id: 'staff-2' },
    })
    expect(host.querySelector('.org-save-status').textContent).toContain('À jour')
    expect(carte('Célestin Collaborateur')).toBeTruthy()
    expect(carte('Dara Autre').querySelector('.org-effectif').textContent).toContain('1 direct')
  })

  it('filtre par département et ouvre la fiche depuis une carte', async () => {
    const onEdit = vi.fn()
    await mount({ onEdit })
    const select = host.querySelector('select[aria-label="Filtrer par département"]')
    await act(async () => changeInput(select, 'Finance'))
    expect(carte('Awa Directrice')).toBeTruthy()
    expect(carte('Dara Autre')).toBeTruthy()
    expect(carte('Binta Responsable')).toBeFalsy()
    await act(async () => carte('Dara Autre').querySelector('button').click())
    expect(onEdit).toHaveBeenCalledWith(personnes[3])
  })

  it('affiche sans boucle les anciennes données cycliques', async () => {
    const cycliques = [
      { id: 'cycle-a', enterprise_id: entreprise, first_name: 'A', last_name: 'Cycle', is_active: true, manager_employee_id: 'cycle-b' },
      { id: 'cycle-b', enterprise_id: entreprise, first_name: 'B', last_name: 'Cycle', is_active: true, manager_employee_id: 'cycle-a' },
    ]
    await mount({ employes: cycliques })
    expect(host.querySelectorAll('.org-carte')).toHaveLength(2)
    expect(carte('A Cycle')).toBeTruthy()
    expect(carte('B Cycle')).toBeTruthy()
  })

  it('ouvre la gestion des niveaux et unités organisationnelles', async () => {
    await mount()
    const tab = host.querySelector('button[role="tab"][aria-label="Unités & niveaux"]')
    await act(async () => tab.click())
    expect(host.textContent).toContain('1 · Niveaux')
    expect(host.textContent).toContain('2 · Unités')
    expect(host.textContent).toContain('3 · Affecter des salariés')
    expect(host.querySelector('input[aria-label="Nom du nouveau niveau"]')).toBeTruthy()
  })

  it('permet de replier puis de redéplier les subordonnés', async () => {
    await mount()
    const bouton = host.querySelector('button[aria-label="Replier les collaborateurs de Awa Directrice"]')
    await act(async () => bouton.click())
    expect(carte('Awa Directrice')).toBeTruthy()
    expect(carte('Binta Responsable')).toBeFalsy()
    const reouvrir = host.querySelector('button[aria-label="Déplier les collaborateurs de Awa Directrice"]')
    await act(async () => reouvrir.click())
    expect(carte('Binta Responsable')).toBeTruthy()
    expect(carte('Célestin Collaborateur')).toBeTruthy()
  })

  it('trace le lien matriciel entre les cartes du manager fonctionnel et du salarié', async () => {
    structureMock.employee_reporting_lines = [{
      id: 'line-project', enterprise_id: entreprise, employee_id: 'staff', manager_employee_id: 'boss',
      relationship_type: 'project', label: 'Sponsor produit',
    }]
    await mount()
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
    expect(host.querySelector('.org-lien-secondaire--project[data-org-link-id="line-project"]')).toBeTruthy()
    expect(carte('Célestin Collaborateur').textContent).toContain('Sponsor produit')
  })

  it('recherche les intitulés libres et filtre par unité ou type de responsabilité', async () => {
    structureMock.employee_reporting_lines = [{
      id: 'line-project', enterprise_id: entreprise, employee_id: 'staff', manager_employee_id: 'boss',
      relationship_type: 'project', label: 'Sponsor produit',
    }]
    structureMock.enterprise_org_levels = [{ id: 'level-service', enterprise_id: entreprise, name: 'Service', sort_order: 1 }]
    structureMock.enterprise_org_units = [{ id: 'unit-rh', enterprise_id: entreprise, name: 'Ressources humaines', level_id: 'level-service' }]
    structureMock.employee_org_unit_assignments = [{ employee_id: 'staff', unit_id: 'unit-rh', assignment_role: 'member', is_primary: true }]
    await mount()
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })

    const searchInput = host.querySelector('input[aria-label="Rechercher dans l’organigramme"]')
    await act(async () => changeInput(searchInput, 'Sponsor produit'))
    expect(carte('Célestin Collaborateur')).toBeTruthy()
    expect(carte('Dara Autre')).toBeFalsy()

    await act(async () => changeInput(searchInput, ''))
    const unitFilter = host.querySelector('select[aria-label="Filtrer par unité"]')
    await act(async () => changeInput(unitFilter, 'unit-rh'))
    expect(carte('Célestin Collaborateur')).toBeTruthy()
    expect(carte('Dara Autre')).toBeFalsy()

    await act(async () => changeInput(unitFilter, 'all'))
    const typeFilter = host.querySelector('select[aria-label="Filtrer par type de responsabilité"]')
    await act(async () => changeInput(typeFilter, 'project'))
    expect(carte('Célestin Collaborateur')).toBeTruthy()
    // Le manager hiérarchique reste visible comme contexte du collaborateur filtré.
    expect(carte('Binta Responsable')).toBeTruthy()
    expect(carte('Dara Autre')).toBeFalsy()
  })

  it('dessine la hiérarchie propre des unités parentes et de leurs enfants', async () => {
    structureMock.enterprise_org_levels = [
      { id: 'level-sector', enterprise_id: entreprise, name: 'Secteur', sort_order: 0 },
      { id: 'level-service', enterprise_id: entreprise, name: 'Service', sort_order: 1 },
    ]
    structureMock.enterprise_org_units = [
      { id: 'unit-sector', enterprise_id: entreprise, name: 'Opérations', level_id: 'level-sector', parent_unit_id: null },
      { id: 'unit-service', enterprise_id: entreprise, name: 'Ressources humaines', level_id: 'level-service', parent_unit_id: 'unit-sector' },
    ]
    structureMock.employee_org_unit_assignments = [
      { id: 'assignment', enterprise_id: entreprise, employee_id: 'staff', unit_id: 'unit-service', assignment_role: 'lead', is_primary: true },
    ]
    await mount()
    await act(async () => host.querySelector('button[aria-label="Unités & niveaux"]').click())
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
    const cards = host.querySelectorAll('.org-unite-arbre-carte')
    expect(cards).toHaveLength(2)
    expect(cards[0].textContent).toContain('Opérations')
    expect(cards[1].textContent).toContain('Ressources humaines')
    expect(cards[1].textContent).toContain('Célestin Collaborateur')
  })
})
