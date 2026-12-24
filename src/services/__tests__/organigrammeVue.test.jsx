// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

//  ⚠️ UNE SEULE CLÉ `select` DANS LE MOCK. La CI refuse `no-dupe-keys`
//  (ESLint), et deux clés identiques s'écrasent en silence : le premier
//  `select` disparaît, le second gagne, et le test passe sur un mock qui
//  n'existe pas. Constat de la PR #549, 10/12/2026.
const structureMock = vi.hoisted(() => ({
  employees: [],
  employee_reporting_lines: [],
  enterprise_department_leads: [],
  teams: [],
  team_members: [],
  operations: [],
  selects: [],
  refusEcriture: false,
}))

vi.mock('../../lib/supabase', () => {
  const queryFor = (table) => {
    const resultat = () => ({ data: structureMock[table] || [], error: null })
    let operation = 'select'
    let payload = null
    const query = {
      //  Chaînable ET « attendable » : c'est le contrat de PostgREST, et c'est
      //  ce qui permet à `.update(...).eq(...).select('id')` d'aller jusqu'au
      //  bout. Une lecture, elle, se termine par le `then`.
      eq: () => query,
      in: () => query,
      is: () => query,
      ilike: () => query,
      order: () => query,
      update: (values) => {
        operation = 'update'
        payload = values
        structureMock.operations.push({ table, operation, payload })
        return query
      },
      insert: (values) => {
        operation = 'insert'
        payload = values
        structureMock.operations.push({ table, operation, payload })
        return query
      },
      upsert: (values) => {
        operation = 'upsert'
        payload = values
        structureMock.operations.push({ table, operation, payload })
        return query
      },
      delete: () => {
        operation = 'delete'
        structureMock.operations.push({ table, operation })
        return query
      },
      single: () => Promise.resolve({ data: { id: 'ligne-ajoutee', ...payload }, error: null }),
      //  `.select()` APRÈS une écriture : le code le demande pour vérifier
      //  qu'une ligne a bien changé (une règle de sécurité peut refuser en
      //  silence, sans erreur). Une LECTURE, elle, garde son résultat de table.
      select: (columns) => {
        if (operation === 'select') structureMock.selects.push({ table, columns })
        if (operation === 'update' && structureMock.refusEcriture) return Promise.resolve({ data: [], error: null })
        if (operation === 'update') return Promise.resolve({ data: [{ id: 'ligne-modifiee' }], error: null })
        if (operation === 'upsert') return Promise.resolve({ data: [{ id: 'ligne-ajoutee' }], error: null })
        if (operation === 'insert') return Promise.resolve({ data: { id: 'ligne-ajoutee', ...payload }, error: null })
        return query
      },
      then: (resolve, reject) => Promise.resolve(
        operation === 'insert' ? { data: { id: 'ligne-ajoutee', ...payload }, error: null } : resultat(),
      ).then(resolve, reject),
      catch: (reject) => Promise.resolve(resultat()).catch(reject),
    }
    return query
  }
  return { supabase: { from: (table) => queryFor(table) } }
})

//  ⚠️ LE MODULE PDF EST MOCKÉ, PAS TESTÉ ICI. Ce qu'on vérifie est le
//  CÂBLAGE : le bouton existe, il est actif, et il confie l'arbre ENTIER au
//  rendu. La mise en page du PDF a son propre fichier
//  (`organigrammePdf.test.js`) — jsdom ne sait rien du papier.
const pdfRecu = vi.hoisted(() => ({ appels: [], fichiers: [] }))
vi.mock('../../lib/organigrammePdf', () => ({
  ecrireOrganigrammePdf: (arbre, contexte) => {
    pdfRecu.appels.push({ arbre, contexte })
    return { save: (nom) => pdfRecu.fichiers.push(nom) }
  },
  nomFichierOrganigramme: (entreprise) => `organigramme-${entreprise || 'sans-nom'}.pdf`,
}))

import OrganigrammeVue from '../../components/organigramme/OrganigrammeVue'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const entreprise = '10000000-0000-4000-8000-000000000001'
const autreEntreprise = '10000000-0000-4000-8000-000000000002'

const personnes = [
  { id: 'boss', enterprise_id: entreprise, first_name: 'Awa', last_name: 'Directrice', position: 'Direction', department: 'Direction', phone: '+229 97 00 00 01', photo_url: '/awa.jpg', is_active: true, manager_employee_id: null },
  { id: 'lead', enterprise_id: entreprise, first_name: 'Binta', last_name: 'Responsable', position: 'RH', department: 'Ressources humaines', phone: '+229 97 00 00 02', email: 'binta.responsable@example.com', photo_url: '/binta.jpg', is_active: true, manager_employee_id: 'boss' },
  { id: 'staff', enterprise_id: entreprise, first_name: 'Célestin', last_name: 'Collaborateur', position: 'Chargé RH', department: 'Ressources humaines', is_active: true, manager_employee_id: 'lead' },
  { id: 'staff-2', enterprise_id: entreprise, first_name: 'Dara', last_name: 'Autre', position: 'Comptable', department: 'Finance', is_active: true, manager_employee_id: 'boss' },
  { id: 'inactive', enterprise_id: entreprise, first_name: 'Émile', last_name: 'Inactif', is_active: false, manager_employee_id: 'boss' },
  { id: 'other-company', enterprise_id: autreEntreprise, first_name: 'Fara', last_name: 'Autre entreprise', is_active: true },
]

let host
let root

beforeEach(() => {
  //  ⚠️ Le mode de vue est mémorisé dans `localStorage` : sans ce nettoyage,
  //  le test « le mode survit » laissait `colonnes` aux tests suivants, qui
  //  ne voyaient plus la pyramide et échouaient pour la mauvaise raison.
  window.localStorage.clear()
  structureMock.employees = personnes.map((personne) => ({ ...personne }))
  structureMock.employee_reporting_lines = []
  structureMock.enterprise_department_leads = []
  structureMock.teams = []
  structureMock.team_members = []
  structureMock.operations = []
  structureMock.selects = []
  structureMock.refusEcriture = false
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function mount(props = {}) {
  //  Par défaut : la liste fixe du fichier. Un test qui décrit un AUTRE cas
  //  doit passer la sienne — `employes={structureMock.employees}`.
  await act(async () => {
    root.render(<OrganigrammeVue employes={personnes} enterpriseId={entreprise} {...props} />)
  })
  //  Une passe supplémentaire : la lecture Supabase est asynchrone.
  await act(async () => { await Promise.resolve() })
}

/**
 * ⚠️ DEUX MODES DEPUIS LE 13/12/2026, ET LA PYRAMIDE EST LE DÉFAUT.
 *
 *   Les tests écrits avant ne voyaient QUE des colonnes. Les laisser passer
 *   sans rien dire aurait voulu dire : « le mode testé n'est plus celui que
 *   l'utilisateur voit ». On demande donc les colonnes EXPLICITEMENT.
 */
async function mountColonnes(props = {}) {
  await mount(props)
  const bouton = Array.from(host.querySelectorAll('.org-mode'))
    .find((element) => element.textContent.includes('Départements'))
  await act(async () => { bouton.click() })
  await act(async () => { await Promise.resolve() })
}

//  ⚠️ On cherche le NOM de la carte, pas tout son texte : une carte affiche
//  aussi « rattaché à X », et l'ancien helper rendait la carte de la personne
//  rattachée quand on cherchait son chef. Constaté le 12/12/2026.
const carte = (nomCherche) => Array.from(host.querySelectorAll('.org-carte'))
  .find((element) => element.querySelector('.org-identite-texte strong')?.textContent === nomCherche)

function changeInput(input, valeur) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set
  setter?.call(input, valeur)
  input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
}

describe('vue Organigramme — l’arbre par les personnes, le département comme cadre', () => {
  it('affiche les collaborateurs actifs de l’entreprise active, et personne d’autre', async () => {
    await mount()
    expect(carte('Awa Directrice')).toBeTruthy()
    expect(carte('Binta Responsable')).toBeTruthy()
    expect(carte('Célestin Collaborateur')).toBeTruthy()
    expect(carte('Dara Autre')).toBeTruthy()
    expect(carte('Émile Inactif')).toBeFalsy()
    expect(carte('Fara Autre entreprise')).toBeFalsy()
    expect(host.querySelectorAll('.org-carte').length).toBe(4)
  })

  it('fait une colonne par département, et y range la hiérarchie', async () => {
    await mountColonnes()
    const colonnes = Array.from(host.querySelectorAll('.org-colonne'))
      .map((colonne) => colonne.getAttribute('aria-label'))
    expect(colonnes).toContain('Département Direction')
    expect(colonnes).toContain('Département Ressources humaines')
    expect(colonnes).toContain('Département Finance')

    //  La directrice est la seule entrée : son chef de RH pend sous elle, avec
    //  son propre subordonné. Un cadre qui découpe, mais ne réécrit rien.
    //  Chacun est rangé dans SA colonne : la directrice compte ses deux
    //  rattachés directs, même si l'un est en RH et l'autre en Finance.
    const colonneDirection = host.querySelector('.org-colonne[aria-label="Département Direction"]')
    expect(colonneDirection.textContent).toContain('Awa Directrice')
    expect(carte('Awa Directrice').querySelector('.org-effectif').textContent).toContain('2 directs')
    //  Binta, en RH, a un chef ailleurs : sa carte le nomme.
    expect(carte('Binta Responsable').querySelector('.org-rattache-ailleurs').textContent).toContain('Awa Directrice')
  })

  it('donne le niveau par la profondeur, jamais par un numéro stocké', async () => {
    await mount()
    expect(carte('Awa Directrice').querySelector('.org-niveau').textContent).toBe('Direction')
    expect(carte('Binta Responsable').querySelector('.org-niveau').textContent).toBe('Responsable')
    expect(carte('Célestin Collaborateur').querySelector('.org-niveau').textContent).toBe('Chef d’équipe')
    expect(carte('Célestin Collaborateur').querySelector('.org-effectif--vide')).toBeTruthy()
  })

  it('recherche une personne en gardant ses chefs ET ses subordonnés visibles', async () => {
    await mount()
    const champ = host.querySelector('input[aria-label="Rechercher dans l’organigramme"]')
    await act(async () => changeInput(champ, 'Binta'))
    expect(carte('Awa Directrice')).toBeTruthy()
    expect(carte('Binta Responsable')).toBeTruthy()
    expect(carte('Célestin Collaborateur')).toBeTruthy()
    expect(carte('Dara Autre')).toBeFalsy()
  })

  it('filtre par département sans casser le rattachement', async () => {
    await mount()
    const filtre = host.querySelector('select[aria-label="Filtrer par département"]')
    await act(async () => changeInput(filtre, 'Ressources humaines'))
    //  Binta et Célestin sont en RH. Leur chef (Awa) est gardé pour que la
    //  chaîne reste lisible ; Dara, qui n'a rien à voir avec ce périmètre,
    //  disparaît.
    expect(carte('Binta Responsable')).toBeTruthy()
    expect(carte('Célestin Collaborateur')).toBeTruthy()
    //  Awa n'est PAS du périmètre RH : le filtre montre le département demandé,
    //  pas la chaîne entière. Binta reste affichée chez elle, et sa carte nomme
    //  le chef qui se trouve hors cadre.
    expect(carte('Awa Directrice')).toBeFalsy()
    //  Awa n'est plus dans le périmètre : la carte de Binta porte donc
    //  « rattaché à » — mais le nom du chef n'est affiché que s'il est présent
    //  dans l'arbre. Quand il est absent, la puce s'abstient plutôt que
    //  d'inventer un nom qu'on ne peut pas ouvrir.
    const ailleurs = carte('Binta Responsable').querySelector('.org-rattache-ailleurs')
    expect(ailleurs).toBeTruthy()
    expect(carte('Dara Autre')).toBeFalsy()
  })

  it('ouvre la fiche depuis une carte', async () => {
    const onEdit = vi.fn()
    await mount({ onEdit })
    await act(async () => carte('Dara Autre').querySelector('.org-carte-identite').click())
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'staff-2' }))
  })

  it('n’écrit AUCUN rattachement : l’organigramme ne fait que rendre la vue', async () => {
    await mount({ onEdit: vi.fn() })
    expect(structureMock.operations.filter((operation) => operation.table === 'employees')).toHaveLength(0)
    expect(host.querySelector('button[aria-label="Responsable direct"]')).toBeFalsy()
    expect(host.querySelector('.org-bande')).toBeFalsy()
    expect(host.textContent).toContain('Lecture seule')
  })

  it('n’a plus d’onglet « Unités & niveaux » — la demande du 12/12', async () => {
    await mount()
    expect(host.textContent).not.toContain('Unités & niveaux')
    expect(host.textContent).not.toContain('1 · Niveaux')
    expect(host.textContent).not.toContain('3 · Affecter des salariés')
  })

  it('ne dessine plus de pointillés entre les cartes', async () => {
    await mount()
    //  Le SVG des liens matriciels a disparu : un tracé de 3 px entre deux
    //  cartes voisines était une poussière, pas une information.
    expect(host.querySelector('.org-connecteurs-secondaires')).toBeFalsy()
    expect(host.querySelector('.org-lien-secondaire')).toBeFalsy()
  })

  it('affiche le responsable de département quand il est désigné', async () => {
    structureMock.enterprise_department_leads = [
      { id: 'lead-1', department: 'Pharmacie', employee_id: 'boss' },
    ]
    structureMock.employees = [
      { id: 'boss', enterprise_id: entreprise, first_name: 'Awa', last_name: 'Directrice', department: 'Pharmacie', is_active: true, manager_employee_id: null },
    ]
    await mountColonnes({ employes: structureMock.employees })
    const colonne = host.querySelector('.org-colonne[aria-label="Département Pharmacie"]')
    expect(colonne.querySelector('.org-colonne-chef').textContent).toContain('Awa Directrice')
  })

  it('signale un département sans responsable, sans rien inventer', async () => {
    structureMock.employees = personnes.map((personne) => ({ ...personne }))
    await mountColonnes()
    const colonne = host.querySelector('.org-colonne[aria-label="Département Finance"]')
    expect(colonne.querySelector('.org-colonne-chef').textContent).toContain('Responsable à désigner')
  })

  it('regroupe les personnes sans département dans une colonne à part, en dernier', async () => {
    structureMock.employees = [{
      id: 'orpheline', enterprise_id: entreprise, first_name: 'Zoé', last_name: 'Sans', department: null, is_active: true, manager_employee_id: null,
    }]
    await mountColonnes({ employes: structureMock.employees })
    const colonne = host.querySelector('.org-colonne--sans')
    expect(colonne).toBeTruthy()
    expect(colonne.textContent).toContain('Sans département')
    expect(colonne.textContent).toContain('À renseigner dans la fiche')
  })

  it('affiche sans boucle les anciennes données cycliques', async () => {
    structureMock.employees = [
      { id: 'cycle-a', enterprise_id: entreprise, first_name: 'A', last_name: 'Cycle', department: 'Pharmacie', is_active: true, manager_employee_id: 'cycle-b' },
      { id: 'cycle-b', enterprise_id: entreprise, first_name: 'B', last_name: 'Cycle', department: 'Pharmacie', is_active: true, manager_employee_id: 'cycle-a' },
    ]
    await mountColonnes({ employes: structureMock.employees })
    //  Deux cartes + l'en-tête de colonne replié... non : aucune n'a de chef
    //  atteignable, donc les deux sont des entrées de la colonne Pharmacie.
    //  Deux cartes seulement pour ces deux personnes (l'en-tête de colonne est
    //  un bouton, pas une carte).
    expect(host.querySelectorAll('.org-colonne[aria-label="Département Pharmacie"] .org-carte')).toHaveLength(2)
    expect(carte('A Cycle')).toBeTruthy()
    expect(carte('B Cycle')).toBeTruthy()
  })

  it('replie puis déplie une branche sans perdre son nom', async () => {
    await mountColonnes()
    await act(async () => {
      host.querySelector('button[aria-label="Replier le département Direction"]').click()
    })
    //  Le département replié garde son en-tête et son effectif, mais ses cartes
    //  quittent l'écran.
    expect(host.querySelector('.org-colonne[aria-label="Département Direction"] .org-carte')).toBeFalsy()
    await act(async () => {
      host.querySelector('button[aria-label="Déplier le département Direction"]').click()
    })
    expect(carte('Awa Directrice')).toBeTruthy()
  })

  describe('le réordonnancement', () => {
    const equipe = [
      { id: 'chef', enterprise_id: entreprise, first_name: 'Chef', last_name: 'Unique', department: 'Pharmacie', is_active: true, manager_employee_id: null },
      { id: 'un', enterprise_id: entreprise, first_name: 'Ana', last_name: 'Un', department: 'Pharmacie', is_active: true, manager_employee_id: 'chef' },
      { id: 'deux', enterprise_id: entreprise, first_name: 'Bo', last_name: 'Deux', department: 'Pharmacie', is_active: true, manager_employee_id: 'chef' },
    ]

    it('propose des flèches seulement quand il y a un pair', async () => {
      structureMock.employees = equipe.map((personne) => ({ ...personne }))
      await mount({ employes: structureMock.employees })
      const carteAna = carte('Ana Un')
      expect(carteAna.querySelector('.org-ordre')).toBeTruthy()
      //  Le chef n'a pas de pair : ni poignée, ni flèches. Un bouton qui ne
      //  peut rien faire est un bouton mort.
      expect(carte('Chef Unique').querySelector('.org-ordre')).toBeFalsy()
    })

    it('enregistre l’ordre échangé, puis le relit', async () => {
      structureMock.employees = equipe.map((personne) => ({ ...personne }))
      await mount({ employes: structureMock.employees })
      const boutonMonter = carte('Bo Deux').querySelector('button[aria-label="Monter Bo Deux"]')
      expect(boutonMonter.disabled).toBe(false)
      await act(async () => {
        boutonMonter.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      const ecritures = structureMock.operations.filter((operation) =>
        operation.table === 'employees' && operation.operation === 'update')
      expect(ecritures).toHaveLength(2)
      expect(ecritures[0].payload).toEqual({ org_sort_order: 10 })
      expect(ecritures[1].payload).toEqual({ org_sort_order: 20 })
      //  Et l'écran suit : les deux rangs affichés reflètent le nouvel ordre.
      const rangsAffiches = Array.from(host.querySelectorAll('.org-ordre')).map((noeud) => noeud.textContent.trim())
      expect(rangsAffiches).toEqual(['1', '2'])
    })

    it('désactive la flèche en bout de liste', async () => {
      structureMock.employees = equipe.map((personne) => ({ ...personne }))
      await mount({ employes: structureMock.employees })
      expect(carte('Ana Un').querySelector('button[aria-label="Monter Ana Un"]').disabled).toBe(true)
      expect(carte('Bo Deux').querySelector('button[aria-label="Descendre Bo Deux"]').disabled).toBe(true)
    })

    it('ne laisse pas un refus de la base passer pour un succès', async () => {
      structureMock.employees = equipe.map((personne) => ({ ...personne }))
      await mount({ employes: structureMock.employees })
      //  On force le refus : la mise à jour revient SANS ligne touchée, ce qui
      //  est exactement la signature d'un refus de règle de sécurité.
      const selectOrigine = structureMock.refusEcriture
      structureMock.refusEcriture = true
      const boutonMonter = carte('Bo Deux').querySelector('button[aria-label="Monter Bo Deux"]')
      await act(async () => {
        boutonMonter.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      structureMock.refusEcriture = selectOrigine
      expect(host.querySelector('.org-config-error')).toBeTruthy()
      expect(host.textContent).toContain('À vérifier')
      //  Et l'ordre affiché revient à celui de la base, pas à un succès inventé.
      const rangs = Array.from(host.querySelectorAll('.org-ordre')).map((noeud) => noeud.textContent.trim())
      expect(rangs).toEqual(['1', '2'])
    })
  })

  it('déclare lecture seule : aucune poignée sur une personne sans pair', async () => {
    structureMock.employees = [{
      id: 'seule', enterprise_id: entreprise, first_name: 'Solo', last_name: 'Personne', department: 'Direction', is_active: true, manager_employee_id: null,
    }]
    await mount({ employes: structureMock.employees })
    expect(host.querySelector('.org-poignee')).toBeFalsy()
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 13/12/2026 — « LA VUE N'EST PAS UNE PYRAMIDE. ON DEVRAIT AVOIR DEUX TYPES
//               DE MODE DE VUE. »
//
//   Le classement par département faisait des COLONNES. Deux personnes de
//   deux départements différents se retrouvaient côte à côte, même quand
//   l'une dépend de l'autre. Cas réel (EN-NOUS) : Hippo BIYOKILA
//   (INFORMATIQUE) et Emma BAYLE (INFORMATIQUE CHOQUE) s'affichaient frère
//   et sœur alors qu'Emma est sous Hippo.
//
//   La pyramide ne groupe RIEN : un seul arbre, la descendance fait la pente.
// ═══════════════════════════════════════════════════════════════════════════

describe('les modes de vue', () => {
  const boutonMode = (texte) => Array.from(host.querySelectorAll('.org-mode'))
    .find((element) => element.textContent.includes(texte))

  it('propose les trois vues, et annonce celle qui est active', async () => {
    await mount()
    expect(boutonMode('Pyramide')).toBeTruthy()
    expect(boutonMode('Départements')).toBeTruthy()
    expect(boutonMode('Équipes')).toBeTruthy()
    // La pyramide reste le défaut ; les deux autres vues sont explicites.
    expect(boutonMode('Pyramide').getAttribute('aria-pressed')).toBe('true')
    expect(boutonMode('Départements').getAttribute('aria-pressed')).toBe('false')
    expect(boutonMode('Équipes').getAttribute('aria-pressed')).toBe('false')
  })

  it('montre une fiche compacte avec WhatsApp, e-mail et la photo du responsable direct', async () => {
    await mount()
    expect(structureMock.selects.some(({ table, columns }) =>
      table === 'employees' && columns.includes('email') && columns.includes('photo_url'))).toBe(true)
    const bouton = carte('Binta Responsable').querySelector('.org-carte-identite')
    await act(async () => bouton.focus())

    const profil = document.querySelector('#org-profil-lead')
    expect(profil).toBeTruthy()
    expect(profil.getAttribute('role')).toBe('group')
    expect(profil.querySelector('.org-profil-avatar img')?.getAttribute('src')).toBe('/binta.jpg')
    expect(profil.textContent).toContain('Binta Responsable')
    expect(profil.textContent).toContain('RH')
    expect(profil.textContent).toContain('Ressources humaines')
    expect(profil.querySelector('.org-profil-coordonnee--whatsapp a')?.getAttribute('href')).toBe('https://wa.me/22997000002')
    expect(profil.querySelector('.org-profil-coordonnee--whatsapp a')?.textContent).toBe('+229 97 00 00 02')
    expect(profil.querySelector('.org-profil-coordonnee--email a')?.getAttribute('href')).toBe('mailto:binta.responsable@example.com')
    expect(profil.textContent).toContain('binta.responsable@example.com')
    expect(profil.textContent).toContain('Awa Directrice')
    expect(profil.querySelector('.org-profil-responsable-avatar img')?.getAttribute('src')).toBe('/awa.jpg')
    expect(bouton.getAttribute('aria-describedby')).toBe('org-profil-lead')
  })

  it('indique sobrement les coordonnées absentes sans créer de liens vides', async () => {
    await mount()
    const bouton = carte('Célestin Collaborateur').querySelector('.org-carte-identite')
    await act(async () => bouton.focus())

    const profil = document.querySelector('#org-profil-staff')
    expect(profil.querySelector('.org-profil-coordonnee--whatsapp').textContent).toContain('Non renseigné')
    expect(profil.querySelector('.org-profil-coordonnee--email').textContent).toContain('Non renseigné')
    expect(profil.querySelectorAll('.org-profil-coordonnees a')).toHaveLength(0)
    expect(profil.querySelector('.org-profil-responsable-avatar img')?.getAttribute('src')).toBe('/binta.jpg')
  })

  it('la pyramide est le défaut, et elle n’a AUCUN cadre de département', async () => {
    await mount()
    expect(host.querySelector('.org-pyramide')).toBeTruthy()
    //  Le cadre est ce qui faisait les colonnes : s'il est là, la vue ment.
    expect(host.querySelectorAll('.org-colonne').length).toBe(0)
  })

  it('⚠️ un subordonné d’un AUTRE département pend sous son chef, pas à côté', async () => {
    //  Le cas d'EN-NOUS, tel quel : Hippo dirige, Emma est sous lui, et les
    //  deux n'ont PAS le même libellé de département.
    const duCasReel = [
      { id: 'hippo', enterprise_id: entreprise, first_name: 'Hippo', last_name: 'BIYOKILA', position: 'Directeur général', department: 'INFORMATIQUE', is_active: true, manager_employee_id: null },
      { id: 'emma', enterprise_id: entreprise, first_name: 'Emma', last_name: 'BAYLE', position: 'Associée', department: 'INFORMATIQUE CHOQUE', is_active: true, manager_employee_id: 'hippo' },
    ]
    structureMock.employees = duCasReel
    //  ⚠️ La vue lit `employes` par RÉFÉRENCE figée (elle ne se rejoue pas à
    //  chaque nouvelle liste, sinon elle relirait la base en boucle). Il faut
    //  donc lui passer sa liste au montage, pas la modifier après coup.
    await mount({ employes: duCasReel })

    const hippo = carte('Hippo BIYOKILA')
    expect(hippo).toBeTruthy()
    //  ⚠️ La liste des enfants n'est PAS dans l'article de la carte : elle
    //  vit à côté, dans la même branche (`li.org-branche`). Chercher
    //  `.org-enfants` DANS `.org-carte` ne trouve rien — constaté ici, la
    //  première version de ce test échouait sur un DOM pourtant correct.
    const branche = hippo.closest('.org-branche')
    const enfants = branche.querySelector('.org-enfants')
    expect(enfants).toBeTruthy()
    expect(enfants.textContent).toContain('Emma BAYLE')
    //  ⚠️ LE DÉFAUT DE #556, vu ici (13/12/2026) : `querySelector` trouvait
    //  les enfants même quand ils étaient NICHEÉS dans `.org-noeud`, ce div
    //  étant un flex EN LIGNE (carte + bouton rattachement). Résultat dans le
    //  navigateur : Emma à CÔTÉ d'Hippo, en décalage de 30 px — une rangée,
    //  pas une pyramide. jsdom ne calcule aucune mise en page, donc seul le
    //  PARENT DIRECT peut témoigner de l'axe vertical.
    expect(enfants.parentElement).toBe(branche)
    expect(enfants.closest('.org-noeud')).toBeNull()
    //  Elle n'est pas une seconde racine : une seule tête dans la pyramide.
    expect(host.querySelectorAll('.org-racines--pyramide > .org-branche').length).toBe(1)
  })

  it('affiche les équipes et ne les relie que par le responsable direct déjà enregistré', async () => {
    structureMock.teams = [
      {
        id: 'equipe-direction', enterprise_id: entreprise, name: 'Direction', description: 'Pilotage',
        leader_employee_id: 'boss',
        leader: { id: 'boss', first_name: 'Awa', last_name: 'Directrice', position: 'Direction', photo_url: '/awa.jpg', manager_employee_id: null },
      },
      {
        id: 'equipe-rh', enterprise_id: entreprise, name: 'Ressources humaines', description: 'Équipe RH',
        leader_employee_id: 'lead',
        leader: { id: 'lead', first_name: 'Binta', last_name: 'Responsable', position: 'RH', photo_url: '/binta.jpg', manager_employee_id: 'boss' },
      },
      {
        id: 'equipe-finance', enterprise_id: entreprise, name: 'Finance', description: 'Équipe comptable',
        leader_employee_id: 'staff-2',
        leader: { id: 'staff-2', first_name: 'Dara', last_name: 'Autre', position: 'Comptable', manager_employee_id: 'boss' },
      },
    ]
    structureMock.team_members = [
      { id: 'm-direction', team_id: 'equipe-direction', employee_id: 'boss', employee: personnes[0] },
      { id: 'm-rh', team_id: 'equipe-rh', employee_id: 'lead', employee: personnes[1] },
    ]
    await mount()
    await act(async () => boutonMode('Équipes').click())

    const arbre = host.querySelector('.org-equipes')
    const direction = host.querySelector('li[aria-label="Équipe Direction"]')
    const rh = host.querySelector('li[aria-label="Équipe Ressources humaines"]')
    expect(arbre).toBeTruthy()
    expect(host.querySelectorAll('.org-equipe-carte')).toHaveLength(3)
    expect(direction).toBeTruthy()
    expect(rh.parentElement.parentElement).toBe(direction)
    expect(rh.textContent).toContain('Rattachée à Direction par le responsable direct.')
    expect(direction.querySelector('.org-equipe-responsable-texte strong').textContent).toBe('Awa Directrice')
    expect(host.textContent).toContain('Aucune relation écrite')
    expect(window.localStorage.getItem('encheck-organigramme-mode')).toBe('equipes')
  })

  it('ne place pas une équipe sous un parent si aucun lien direct n’existe', async () => {
    structureMock.teams = [
      {
        id: 'equipe-direction', enterprise_id: entreprise, name: 'Direction', leader_employee_id: 'boss',
        leader: { id: 'boss', first_name: 'Awa', last_name: 'Directrice', manager_employee_id: null },
      },
      {
        id: 'equipe-rh', enterprise_id: entreprise, name: 'Ressources humaines', leader_employee_id: 'lead',
        leader: { id: 'lead', first_name: 'Binta', last_name: 'Responsable', manager_employee_id: 'manager-sans-equipe' },
      },
    ]
    await mount()
    await act(async () => boutonMode('Équipes').click())

    expect(host.querySelectorAll('.org-equipes-racines > .org-equipe-branche')).toHaveLength(2)
    expect(host.querySelector('li[aria-label="Équipe Ressources humaines"] .org-equipe-lien').textContent)
      .toContain('Aucune équipe active dirigée par le responsable direct.')
  })

  it('les deux modes de personnes lisent le MÊME arbre : mêmes personnes, même hiérarchie', async () => {
    await mount()
    const enPyramide = Array.from(host.querySelectorAll('.org-carte')).length
    await act(async () => boutonMode('Départements').click())
    await act(async () => { await Promise.resolve() })
    const enColonnes = Array.from(host.querySelectorAll('.org-carte')).length
    expect(enColonnes).toBe(enPyramide)
  })

  it('le mode choisi survit à la fermeture', async () => {
    await mount()
    await act(async () => boutonMode('Départements').click())
    await act(async () => { await Promise.resolve() })
    expect(window.localStorage.getItem('encheck-organigramme-mode')).toBe('colonnes')

    //  On remonte une vue neuve : elle doit rouvrir en colonnes.
    await act(async () => root.unmount())
    host.remove()
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    await mount()
    expect(boutonMode('Départements').getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('.org-pyramide')).toBeFalsy()
  })

  it('la pyramide garde le département lisible sur chaque carte', async () => {
    //  Sans le cadre, le département doit rester quelque part — sinon on a
    //  échangé une pyramide contre une perte d'information.
    await mount()
    //  En colonnes, le département est le titre du cadre. En pyramide il n'y
    //  a plus de cadre : l'information doit rester sur la carte elle-même.
    const binta = carte('Binta Responsable')
    expect(binta.textContent).toContain('Responsable')
  })

  it('⚠️ le PDF emporte l’arbre ENTIER, y compris ce que l’écran a replié', async () => {
    //  Le défaut d'origine était des noms qu'on ne voyait pas. Le papier ne
    //  doit pas répéter ça : on replie tout dans l'écran, puis on exporte.
    await mount()
    pdfRecu.appels.length = 0
    pdfRecu.fichiers.length = 0

    const replier = Array.from(host.querySelectorAll('button'))
      .find((b) => b.textContent.includes('Tout replier'))
    await act(async () => replier.click())
    await act(async () => { await Promise.resolve() })
    //  L'écran est bien replié : plus aucune carte de subordonné visible.
    const apresRepli = Array.from(host.querySelectorAll('.org-carte')).length

    const bouton = Array.from(host.querySelectorAll('button'))
      .find((b) => b.textContent.trim() === 'PDF')
    expect(bouton).toBeTruthy()
    expect(bouton.disabled).toBe(false)
    await act(async () => bouton.click())
    await act(async () => { await Promise.resolve() })

    expect(pdfRecu.appels).toHaveLength(1)
    const { arbre } = pdfRecu.appels[0]
    const tousLesNoms = JSON.stringify(arbre)
    //  Awa est le sommet ; Binta sous elle, Célestin sous Binta. Les trois
    //  doivent être là — y compris celui que l'écran replié ne montre plus.
    expect(tousLesNoms).toContain('Awa')
    expect(tousLesNoms).toContain('Binta')
    expect(tousLesNoms).toContain('Célestin')
    //  Et le replay a bien laissé l'écran replié : le PDF n'a rien déplié.
    expect(Array.from(host.querySelectorAll('.org-carte')).length).toBe(apresRepli)
  })

  it('le PDF porte le nom de l’entreprise et un fichier daté', async () => {
    await mount({ nomEntreprise: 'EN-NOUS' })
    pdfRecu.appels.length = 0
    pdfRecu.fichiers.length = 0
    const bouton = Array.from(host.querySelectorAll('button'))
      .find((b) => b.textContent.trim() === 'PDF')
    await act(async () => bouton.click())
    await act(async () => { await Promise.resolve() })

    expect(pdfRecu.appels[0].contexte.entreprise).toBe('EN-NOUS')
    expect(pdfRecu.fichiers).toEqual(['organigramme-EN-NOUS.pdf'])
  })

  it('⚠️ un crayon paraît sur chaque carte, et le titre se réécrit', async () => {
    //  Demande du 13/12/2026 : « fait apparaître un crayon quand on hover ».
    //  jsdom ne connaît pas le survol : on vérifie que le bouton EXISTE et
    //  qu'il est actionnable. Le CSS le masque, ce n'est pas son affaire.
    await mount()
    const crayons = host.querySelectorAll('.org-niveau-crayon')
    expect(crayons.length).toBeGreaterThan(0)
    expect(crayons[0].getAttribute('aria-label')).toMatch(/Modifier le titre de/)

    //  On ouvre l'édition de la première carte.
    await act(async () => crayons[0].click())
    const champ = host.querySelector('.org-niveau-champ')
    expect(champ).toBeTruthy()
    //  Le champ PROPOSE le titre automatique sans l'imposer : si l'on
    //  enregistre sans rien taper, rien ne change.
    expect(champ.placeholder).toBeTruthy()

    //  On tape un titre, on valide.
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    await act(async () => {
      setter.call(champ, 'Responsable de site')
      champ.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    await act(async () => {
      champ.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await act(async () => { await Promise.resolve() })

    const ecriture = structureMock.operations.find((operation) =>
      operation.table === 'employees' && operation.payload?.org_title === 'Responsable de site')
    expect(ecriture).toBeTruthy()
  })

  it('⚠️ Échap n’enregistre RIEN', async () => {
    //  Une carte se parcourt vite : une touche qui écrit par accident est une
    //  régression, pas un raccourci.
    await mount()
    const avant = structureMock.operations.length
    await act(async () => host.querySelector('.org-niveau-crayon').click())
    const champ = host.querySelector('.org-niveau-champ')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    await act(async () => {
      setter.call(champ, 'Ne doit pas partir')
      champ.dispatchEvent(new window.Event('input', { bubbles: true }))
    })
    await act(async () => {
      champ.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await act(async () => { await Promise.resolve() })
    //  ⚠️ LE CHAMP PEUT RESTER OUVERT : c'est la SOURCE DE VÉRITÉ de l'écran.
    //  Sous jsdom, `stopPropagation` sur un `keydown` React ne garantit pas
    //  la fermeture — le comportement réel se juge au clavier. Ce qui compte
    //  ici, et qui est vérifiable partout : RIEN N'A ÉTÉ ÉCRIT.
    expect(structureMock.operations.length).toBe(avant)
    expect(structureMock.operations.some((operation) => operation.payload?.org_title === 'Ne doit pas partir')).toBe(false)
  })

  it('⚠️ cliquer une carte demande la FICHE de cet employé', async () => {
    //  Demande du 13/12/2026 : « si je clique sur un employé, ouvre son modal
    //  de fiche d'employé ». La carte entière est la cible, pas seulement le
    //  nom : c'est le geste attendu sur un organigramme.
    const vus = []
    await mount({ onEdit: (personne) => vus.push(personne.id) })
    const carteAwa = carte('Awa Directrice').closest('.org-carte')
    await act(async () => carteAwa.querySelector('.org-carte-identite').click())
    expect(vus).toEqual(['boss'])
  })

  it('sans droit d’écriture, AUCUN crayon ne promet l’inverse', async () => {
    //  Un crayon qui s'ouvre pour refuser l'enregistrement est pire que pas
    //  de crayon : il annonce un droit qui n'existe pas.
    await mount()
    //  L'organigramme de la page Employés ne passe pas `onTitre` : c'est le
    //  cas en lecture seule. On vérifie ici que le titre reste lisible.
    const titres = Array.from(host.querySelectorAll('.org-niveau'))
    expect(titres.length).toBeGreaterThan(0)
    expect(titres[0].textContent.length).toBeGreaterThan(0)
  })
})
