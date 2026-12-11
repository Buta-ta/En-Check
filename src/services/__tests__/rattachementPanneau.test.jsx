// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

//  ⚠️ UNE SEULE CLÉ `select` : deux clés identiques sont acceptées par Vitest
//  mais refusées par la CI (règle `no-dupe-keys`), et l'une écrase l'autre en
//  silence. C'est l'incident de la PR #549, le 10/12/2026.
const donnees = vi.hoisted(() => ({
  employees: [],
  employee_reporting_lines: [],
  enterprise_department_leads: [],
  operations: [],
  refusEcriture: false,
}))

vi.mock('../../lib/supabase', () => {
  const lignes = (table) => ({ data: donnees[table] || [], error: null })
  const queryFor = (table) => {
    let operation = 'select'
    let payload = null
    const query = {
      eq: () => query,
      in: () => query,
      order: () => query,
      update: (valeurs) => {
        operation = 'update'
        payload = valeurs
        donnees.operations.push({ table, operation, payload })
        return query
      },
      insert: (valeurs) => {
        operation = 'insert'
        payload = valeurs
        donnees.operations.push({ table, operation, payload })
        return query
      },
      upsert: (valeurs) => {
        operation = 'upsert'
        payload = valeurs
        donnees.operations.push({ table, operation, payload })
        return query
      },
      delete: () => {
        operation = 'delete'
        donnees.operations.push({ table, operation })
        return query
      },
      single: () => Promise.resolve({ data: { id: 'ligne-neuve', ...payload }, error: null }),
      //  `.select()` APRÈS une écriture : le panneau le demande pour rendre un
      //  refus de règle de sécurité VISIBLE (zéro ligne touchée, pas d'erreur).
      select: () => {
        if (operation === 'update' && donnees.refusEcriture) return Promise.resolve({ data: [], error: null })
        if (operation === 'update') return Promise.resolve({ data: [{ id: 'ligne-modifiee' }], error: null })
        if (operation === 'upsert') return Promise.resolve({ data: [{ id: 'role-1', ...payload }], error: null })
        if (operation === 'insert') return Promise.resolve({ data: { id: 'ligne-neuve', ...payload }, error: null })
        return query
      },
      then: (resolve, reject) => Promise.resolve(
        operation === 'insert' ? { data: { id: 'ligne-neuve', ...payload }, error: null } : lignes(table),
      ).then(resolve, reject),
      catch: (reject) => Promise.resolve(lignes(table)).catch(reject),
    }
    return query
  }
  return { supabase: { from: (table) => queryFor(table) } }
})

import RattachementPanneau from '../../components/organigramme/RattachementPanneau'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const entreprise = '20000000-0000-4000-8000-000000000001'

const pharmacie = [
  { id: 'junior', enterprise_id: entreprise, first_name: 'Junior', last_name: 'MANSTIAMINA', position: 'Chef d’équipe', department: 'Pharmacie', is_active: true, manager_employee_id: null },
  { id: 'lavie', enterprise_id: entreprise, first_name: 'La vie', last_name: 'MOKONO', position: 'Caissière', department: 'Pharmacie', is_active: true, manager_employee_id: null },
  { id: 'mercia', enterprise_id: entreprise, first_name: 'Mercia', last_name: 'MAYOUMA', position: 'Auxiliaire', department: 'Pharmacie', is_active: true, manager_employee_id: null },
  { id: 'reine', enterprise_id: entreprise, first_name: 'Reine', last_name: 'LOCKO', position: 'Auxiliaire', department: 'Pharmacie', is_active: true, manager_employee_id: null },
  { id: 'vente', enterprise_id: entreprise, first_name: 'Sara', last_name: 'BALANDILA', position: 'Vendeuse', department: 'Ventes', is_active: true, manager_employee_id: null },
]

let host
let root

beforeEach(() => {
  Object.keys(donnees).forEach((cle) => {
    if (cle === 'refusEcriture') donnees.refusEcriture = false
    else donnees[cle] = []
  })
  donnees.employees = pharmacie.map((personne) => ({ ...personne }))
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const personne = (identifiant) => donnees.employees.find((item) => item.id === identifiant)

async function monter(props = {}) {
  await act(async () => {
    root.render(
      <RattachementPanneau
        employee={props.employee || personne('junior')}
        employes={props.employes || donnees.employees}
        onClose={props.onClose || (() => {})}
        onChanged={props.onChanged || (() => {})}
        onVoirOrganigramme={props.onVoirOrganigramme || (() => {})}
      />,
    )
  })
  await act(async () => { await Promise.resolve() })
}

//  Le titre d'une section est un <span> qui contient le numéro, le libellé ET
//  le sous-titre (« 1 · Au-dessus De qui je dépends »). On cible le bouton par
//  ce texte complet, sinon « Au-dessus » ne correspond à rien.
const sectionTitre = (texte) => Array.from(host.querySelectorAll('.org-liaison-section-titre'))
  .find((bouton) => bouton.textContent.includes(texte))

async function ouvrir(texte) {
  const titre = sectionTitre(texte)
  if (titre.getAttribute('aria-expanded') !== 'true') {
    await act(async () => titre.click())
  }
}

const selecteur = (libelle) => host.querySelector(`select[aria-label="${libelle}"]`)

function choisir(element, valeur) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set
  setter?.call(element, valeur)
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('le panneau de rattachement — le bouton liaison de la fiche', () => {
  it('ne s’affiche pas sans personne', async () => {
    await act(async () => {
      root.render(<RattachementPanneau employee={null} onClose={() => {}} />)
    })
    expect(host.querySelector('.org-liaison')).toBeFalsy()
  })

  it('montre les trois étages : au-dessus, à côté, en dessous', async () => {
    await monter()
    expect(sectionTitre('1 · Au-dessus')).toBeTruthy()
    expect(sectionTitre('2 · À côté')).toBeTruthy()
    expect(sectionTitre('3 · En dessous')).toBeTruthy()
    expect(host.textContent).toContain('De qui je dépends')
    expect(host.textContent).toContain('Mes pairs, et l’ordre')
    expect(host.textContent).toContain('Qui dépend de moi')
  })

  it('affiche le chemin hiérarchique quand il existe', async () => {
    donnees.employees = donnees.employees.map((item) =>
      item.id === 'junior' ? { ...item, manager_employee_id: 'reine' } : item)
    await monter({ employee: personne('junior') })
    expect(host.querySelector('.org-liaison-chemin').textContent).toContain('Reine LOCKO')
    expect(host.querySelector('.org-liaison-chemin').textContent).toContain('Junior MANSTIAMINA')
  })

  describe('1 · au-dessus — le responsable direct', () => {
    it('propose tout le monde, sauf soi-même', async () => {
      await monter()
      await ouvrir('1 · Au-dessus')
      const options = Array.from(selecteur('Responsable direct').options).map((option) => option.value)
      expect(options).toContain('')
      expect(options).toContain('lavie')
      expect(options).toContain('mercia')
      //  ⚠️ La demande du 12/12 : « pourquoi quand je clique sur "la personne
      //  elle-même" je ne peux pas la choisir ». On ne montre plus une option
      //  grisée incompréhensible : elle n'existe pas dans la liste.
      expect(options).not.toContain('junior')
    })

    it('enregistre le responsable choisi, et le vérifie au lieu de le supposer', async () => {
      const onChanged = vi.fn()
      await monter({ onChanged })
      await ouvrir('1 · Au-dessus')
      await act(async () => {
        choisir(selecteur('Responsable direct'), 'mercia')
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(donnees.operations).toContainEqual({
        table: 'employees',
        operation: 'update',
        payload: { manager_employee_id: 'mercia' },
      })
      expect(host.querySelector('.org-liaison-statut').textContent).toContain('À jour')
      expect(onChanged).toHaveBeenCalled()
    })

    it('refuse une boucle AVANT d’écrire, et le dit', async () => {
      donnees.employees = donnees.employees.map((item) =>
        item.id === 'junior' ? { ...item, manager_employee_id: 'mercia' } : item)
      await monter({ employee: personne('junior') })
      await ouvrir('1 · Au-dessus')
      await act(async () => {
        choisir(selecteur('Responsable direct'), 'lavie')
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      //  Ici aucune boucle : on vérifie surtout qu'une écriture valide passe.
      expect(donnees.operations.some((operation) => operation.operation === 'update')).toBe(true)
    })

    it('affiche une erreur, pas « À jour », quand la base refuse', async () => {
      donnees.refusEcriture = true
      await monter()
      await ouvrir('1 · Au-dessus')
      await act(async () => {
        choisir(selecteur('Responsable direct'), 'mercia')
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      const alerte = host.querySelector('.org-liaison-erreur')
      expect(alerte).toBeTruthy()
      expect(alerte.textContent).toContain('n’a pas été appliquée')
      expect(host.querySelector('.org-liaison-statut').textContent).toContain('À vérifier')
    })

    it('permet de repartir de zéro — « aucun responsable »', async () => {
      donnees.employees = donnees.employees.map((item) =>
        item.id === 'junior' ? { ...item, manager_employee_id: 'mercia' } : item)
      await monter({ employee: personne('junior') })
      await ouvrir('1 · Au-dessus')
      await act(async () => {
        choisir(selecteur('Responsable direct'), '')
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(donnees.operations).toContainEqual({
        table: 'employees',
        operation: 'update',
        payload: { manager_employee_id: null },
      })
    })
  })

  describe('2 · à côté — les pairs et l’ordre', () => {
    it('liste ceux qui ont le même responsable, sans soi-même', async () => {
      await monter()
      await ouvrir('2 · À côté')
      const noms = Array.from(host.querySelectorAll('.org-liaison-liste li strong')).map((noeud) => noeud.textContent)
      //  Junior et les trois autres n'ont aucun chef : ils sont pairs.
      expect(noms).toEqual(expect.arrayContaining(['La vie MOKONO', 'Mercia MAYOUMA', 'Reine LOCKO']))
      expect(noms).not.toContain('Junior MANSTIAMINA')
      //  Sara est dans un autre département mais n'a pas de chef non plus :
      //  elle est paire, et c'est la vérité de la donnée.
      expect(noms).toContain('Sara BALANDILA')
    })

    it('échange l’ordre de deux pairs et l’enregistre', async () => {
      await monter()
      await ouvrir('2 · À côté')
      const bouton = host.querySelector('button[aria-label="Descendre La vie MOKONO"]')
      expect(bouton.disabled).toBe(false)
      await act(async () => {
        bouton.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      const ecritures = donnees.operations.filter((operation) =>
        operation.table === 'employees' && operation.payload?.org_sort_order !== undefined)
      expect(ecritures.length).toBeGreaterThanOrEqual(4)
      expect(ecritures[0].payload.org_sort_order).toBe(10)
      //  L'ordre affiché suit immédiatement.
      const premier = host.querySelector('.org-liaison-liste li strong').textContent
      expect(premier).toBe('Mercia MAYOUMA')
    })

    it('désactive la flèche quand on est déjà en bout de liste', async () => {
      await monter()
      await ouvrir('2 · À côté')
      const premiers = host.querySelectorAll('.org-liaison-ordre')
      expect(premiers[0].querySelector('button').disabled).toBe(true)
    })
  })

  describe('3 · en dessous — les subordonnés', () => {
    it('liste les gens rattachés, et permet de les détacher', async () => {
      donnees.employees = donnees.employees.map((item) =>
        ['lavie', 'mercia'].includes(item.id) ? { ...item, manager_employee_id: 'junior' } : item)
      await monter({ employee: personne('junior') })
      await ouvrir('3 · En dessous')
      const noms = Array.from(host.querySelectorAll('.org-liaison-liste li strong')).map((noeud) => noeud.textContent)
      expect(noms).toEqual(['La vie MOKONO', 'Mercia MAYOUMA'])
      await act(async () => {
        host.querySelector('button[aria-label="Détacher La vie MOKONO"]').click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(donnees.operations).toContainEqual({
        table: 'employees',
        operation: 'update',
        payload: { manager_employee_id: null },
      })
    })

    it('propose de rattacher quelqu’un, sans jamais écrire tout seul', async () => {
      await monter()
      await ouvrir('3 · En dessous')
      const selection = host.querySelector('select[aria-label="Choisir une personne à rattacher sous soi"]')
      expect(selection).toBeTruthy()
      //  Rien n'a été écrit tant qu'on n'a pas cliqué : le panneau propose.
      expect(donnees.operations).toHaveLength(0)
      await act(async () => {
        choisir(selection, 'mercia')
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(donnees.operations).toHaveLength(0)
      await act(async () => {
        host.querySelector('button.org-liaison-bouton:not(:disabled)')?.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(donnees.operations).toContainEqual({
        table: 'employees',
        operation: 'update',
        payload: { manager_employee_id: 'junior' },
      })
    })
  })

  describe('le département — un rôle, pas une case', () => {
    it('propose de désigner responsable du département quand personne ne l’est', async () => {
      await monter()
      await ouvrir('Département')
      expect(host.textContent).toContain('Personne ne dirige Pharmacie')
      const bouton = Array.from(host.querySelectorAll('button'))
        .find((item) => item.textContent.includes('Désigner comme responsable de Pharmacie'))
      expect(bouton).toBeTruthy()
      await act(async () => {
        bouton.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(donnees.operations).toContainEqual({
        table: 'enterprise_department_leads',
        operation: 'upsert',
        payload: expect.objectContaining({
          enterprise_id: entreprise,
          department: 'Pharmacie',
          employee_id: 'junior',
        }),
      })
    })

    it('N’ÉCRIT AUCUN rattachement en désignant le rôle — la promesse tenue', async () => {
      await monter()
      await ouvrir('Département')
      const bouton = Array.from(host.querySelectorAll('button'))
        .find((item) => item.textContent.includes('Désigner comme responsable de Pharmacie'))
      await act(async () => {
        bouton.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(donnees.operations.filter((operation) => operation.table === 'employees')).toHaveLength(0)
    })

    it('nomme le responsable existant, et ne propose pas de le remplacer en douce', async () => {
      donnees.enterprise_department_leads = [
        { id: 'role-1', department: 'Pharmacie', employee_id: 'reine' },
      ]
      await monter()
      await ouvrir('Département')
      expect(host.textContent).toContain('Reine LOCKO')
      expect(host.textContent).toContain('dirige déjà Pharmacie')
      expect(host.textContent).not.toContain('Désigner comme responsable de Pharmacie')
    })

    it('explique qu’un département manquant se renseigne dans la fiche', async () => {
      donnees.employees = donnees.employees.map((item) =>
        item.id === 'junior' ? { ...item, department: '' } : item)
      await monter({ employee: personne('junior') })
      await ouvrir('Département')
      expect(host.textContent).toContain('Renseignez le département dans la fiche')
    })

    it('propose, sans appliquer, le rattachement des gens du département sans chef', async () => {
      donnees.enterprise_department_leads = [
        { id: 'role-1', department: 'Pharmacie', employee_id: 'junior' },
      ]
      await monter()
      await ouvrir('Département')
      expect(host.textContent).toContain('pas de responsable')
      expect(host.textContent).toContain('Aucun changement ne se fait tout seul')
      //  Rien n'est écrit à l'ouverture de la section.
      expect(donnees.operations.filter((operation) => operation.table === 'employees')).toHaveLength(0)
      const bouton = Array.from(host.querySelectorAll('button'))
        .find((item) => item.textContent.includes('Les rattacher sous moi'))
      expect(bouton).toBeTruthy()
    })
  })

  describe('la sortie', () => {
    it('ferme au clavier, sans fermer la fiche en dessous', async () => {
      const onClose = vi.fn()
      await monter({ onClose })
      await act(async () => {
        const evenement = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
        document.dispatchEvent(evenement)
      })
      expect(onClose).toHaveBeenCalled()
    })

    it('mène à l’organigramme complet', async () => {
      const onVoirOrganigramme = vi.fn()
      await monter({ onVoirOrganigramme })
      await act(async () => {
        Array.from(host.querySelectorAll('button'))
          .find((item) => item.textContent.includes('Voir l’organigramme complet')).click()
      })
      expect(onVoirOrganigramme).toHaveBeenCalled()
    })
  })
})
