// @vitest-environment jsdom
/**
 * L'ÉCRAN DES ACCIDENTS DU TRAVAIL — ce qu'il affiche, et ce qu'il refuse
 *
 * ⚠️ Les tests du module (registreAccidents.test.js) prouvent que le délai est
 *    juste. Ils ne prouvent PAS que l'écran le rend tel quel :
 *
 *      · l'écran pourrait calculer « à l'heure » un accident sans date
 *        d'information — c'est le pire des deux, parce que ça rassure ;
 *      · l'écran pourrait afficher un seul destinataire là où la loi en nomme
 *        deux ;
 *      · l'écran pourrait présenter le registre congolais comme jugé.
 *
 *    ⚠️ Et pas de `act` : mesuré le 24/10 sur cet écran comme sur la
 *    déclaration, `act` ne rend pas la main avec des effets en chaîne.
 *    `vi.waitFor` sonde le DOM, ce que l'utilisateur verrait.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const navigation = vi.hoisted(() => vi.fn())
let erreurAccidents = false
let registreVide = false
let pays = 'BJ'
const countryCodeCourant = () => pays

const EMPLOYES = () => [
  { id: 's1', first_name: 'Hippo', last_name: 'BIYOKILA', matricule: 'M1', is_active: true },
  { id: 's2', first_name: 'Emma', last_name: 'BAYLE', matricule: 'M2', is_active: true },
  { id: 's3', first_name: 'Ancien', last_name: 'INACTIF', is_active: false },
]

/** Un accident déclaré à la CNSS seulement, 2 h après l'échéance. */
function accidentsCourants() {
  const base = new Date()
  const informe = new Date(base.getTime() - 50 * 3600 * 1000)
  const survenu = new Date(informe.getTime() - 3600 * 1000)
  return [
    {
      id: 'a1',
      employee_id: 's1',
      survenu_le: survenu.toISOString(),
      informe_le: informe.toISOString(),
      nature: 'chute',
      circonstances: null,
      gravite: 'avec_arret',
      arret_jours: 5,
      temoins: null,
      declaration_inspection_le: null,
      declaration_cnss_le: new Date(informe.getTime() + 51 * 3600 * 1000).toISOString(),
      statut: 'ouvert',
    },
    {
      id: 'a2',
      employee_id: 's2',
      survenu_le: survenu.toISOString(),
      informe_le: null,
      nature: 'coupure',
      circonstances: null,
      gravite: 'sans_arret',
      arret_jours: null,
      temoins: null,
      declaration_inspection_le: null,
      declaration_cnss_le: null,
      statut: 'ouvert',
    },
  ]
}

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: () => Promise.resolve({ data: { can_read: true }, error: null }),
    from: (t) => {
      const nom = String(t)
      const donnees = () => {
        if (nom === 'enterprises') {
          return [{
            id: 'ent-1', name: 'EN-NOUS', currency: 'XOF', logo_url: null,
            country_code: countryCodeCourant(),
          }]
        }
        if (nom === 'employees') return EMPLOYES()
        if (nom === 'work_accidents') return registreVide ? [] : accidentsCourants()
        return []
      }
      const r = () => ({ data: erreurAccidents && nom === 'work_accidents' ? null : donnees(), error: erreurAccidents && nom === 'work_accidents' ? { message: 'lecture refusée' } : null })
      let idChoisi
      const c = {
        select: () => c, eq: (cle, valeur) => { if (cle === 'id') idChoisi = valeur; return c }, gte: () => c, lte: () => c,
        order: () => Promise.resolve(r()), or: () => c, limit: () => c,
        single: () => Promise.resolve(r()), maybeSingle: () => {
          const resultat = r()
          const ligne = resultat.data?.find(item => item.id === idChoisi) || null
          return Promise.resolve({ ...resultat, data: ligne && nom === 'employees' ? { ...ligne, enterprise_id: 'ent-1' } : ligne })
        },
        insert: () => Promise.resolve(r()), update: () => c,
        then: (ok, ko) => Promise.resolve(r()).then(ok, ko),
        catch: (ko) => Promise.resolve(r()).catch(ko),
      }
      return c
    },
  },
}))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false, toggleTheme: () => {} }) }))
vi.mock('react-router-dom', () => ({
  useNavigate: () => navigation,
  Link: ({ children }) => <span>{children}</span>,
}))
vi.mock('../../components/coque/CoqueAdmin', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../../components/coque/SidebarUnique', () => ({ default: () => null }))
vi.mock('../../components/coque/sectionsNavAdmin', () => ({ sectionsNavAdmin: () => [] }))
vi.mock('react-hot-toast', () => ({ default: { success: () => {}, error: () => {} } }))

import AccidentsTravail from '../AccidentsTravail'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  pays = 'BJ'
  erreurAccidents = false
  registreVide = false
  navigation.mockClear()
  localStorage.setItem('admin', JSON.stringify({ id: 'a1', role: 'super_admin', enterprise_id: 'ent-1' }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  root.unmount()
  host.remove()
  localStorage.clear()
})

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => N(document.body.textContent || '')

async function monter({ signal = /BIYOKILA/ } = {}) {
  root.render(<AccidentsTravail />)
  await vi.waitFor(() => {
    expect(document.body.textContent || '').toMatch(signal)
  }, { timeout: 4000, interval: 25 })
}

describe('1. Le délai vient du pays, et il est affiché', () => {
  it('annonce 48 h pour le Bénin', async () => {
    await monter()
    expect(texte()).toMatch(/délai de\s*48 h/)
  })

  it('nomme les DEUX destinataires, et dit qu’ils sont simultanés', async () => {
    await monter()
    //  ⚠️ Les libellés sont ceux de la FICHE, pas ceux que j'attendais :
    //     « Inspecteur du travail du ressort » et « Caisse nationale de
    //     sécurité sociale ». Si l'écran les avait réécrits, ce test le
    //     verrait — et c'est exactement ce qu'on veut garder.
    expect(texte()).toContain('Inspecteur du travail du ressort')
    expect(texte()).toContain('Caisse nationale de sécurité sociale')
    expect(texte()).toMatch(/simultané/i)
  })
})

describe('2. Un retard est nommé, jamais arrondi', () => {
  it('dit « hors délai » pour la déclaration à 51 h', async () => {
    await monter()
    expect(texte()).toMatch(/hors délai/i)
  })

  it('dit que le retard est acquis et se documente', async () => {
    await monter()
    expect(texte()).toMatch(/retard est acquis/i)
    expect(texte()).toMatch(/il se documente/i)
  })
})

describe('3. Sans date d’information, on ne rassure pas', () => {
  it('le second accident est « délai inconnu », pas « à l’heure »', async () => {
    await monter()
    expect(texte()).toMatch(/délai inconnu/i)
  })

  it('le motif est affiché : le déclencheur manque', async () => {
    await monter()
    expect(texte()).toMatch(/n'est pas renseigné/)
  })
})

describe('4. Le Congo tient son registre, mais ne juge rien', () => {
  it('le dit explicitement', async () => {
    pays = 'CG'
    await monter()
    expect(texte()).toMatch(/aucun jugement de délai/i)
  })

  it('n’affiche pas de délai chiffré', async () => {
    pays = 'CG'
    await monter()
    expect(texte()).not.toMatch(/délai de\s*48 h/)
  })
})

describe('5. Une information simple avec une source vérifiable', () => {
  it('indique les limites du registre et relie la source béninoise', async () => {
    await monter()
    expect(texte()).toContain('ne remplace pas le formulaire officiel')
    expect(texte()).toContain('n’envoie aucune déclaration')
    expect(texte()).not.toMatch(/NON_LU|fiche du pays/)
    const source = [...document.body.querySelectorAll('a')].find(a => a.textContent.includes('Code de sécurité sociale du Bénin'))
    expect(source?.href).toBe('https://cnss.bj/wp-content/uploads/2019/11/Benin-Code-securite-sociale-2003-MAJ-2007.pdf')
  })

  it('ne présente pas la source béninoise pour le Congo', async () => {
    pays = 'CG'
    await monter()
    expect(document.body.querySelector('a[href*="Benin-Code-securite"]')).toBeNull()
  })
})

describe('Parcours de liaison', () => {
  it('exclut les salariés inactifs du choix sans effacer le registre', async () => {
    await monter()
    const bouton = [...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer un accident'))
    await act(async () => bouton.click())
    const dialogue = document.querySelector('[aria-labelledby="acc-nouveau-titre"]')
    expect(dialogue.textContent).toContain('BIYOKILA')
    expect(dialogue.textContent).not.toContain('INACTIF')
  })

  it('confirme le retrait en précisant que les arrêts restent conservés', async () => {
    await monter()
    const bouton = [...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Supprimer'))
    await act(async () => bouton.click())
    const dialogue = document.querySelector('[aria-labelledby="acc-retrait-titre"]')
    expect(dialogue.textContent).toContain('Les arrêts liés restent dans Absences')
    expect(dialogue.querySelector('textarea').required).toBe(true)
  })

  it('saisit les dates de l’arrêt sans quitter le registre', async () => {
    await monter()
    await vi.waitFor(() => expect(texte()).toContain('Enregistrer un arrêt'))
    const bouton = [...document.body.querySelectorAll('button')].find(b => b.textContent.trim() === 'Enregistrer un arrêt')
    await act(async () => bouton.click())
    expect(document.querySelector('[aria-labelledby="acc-arret-titre"]')).toBeTruthy()
    expect(navigation).not.toHaveBeenCalledWith('/absences', expect.anything())
    expect(document.querySelectorAll('[aria-labelledby="acc-arret-titre"] input[type=date]')).toHaveLength(2)
  })

  it('demande la date réelle avant de marquer une démarche', async () => {
    await monter()
    const bouton = [...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Renseigner la démarche'))
    expect(bouton).toBeTruthy()
    await act(async () => bouton.click())
    const modale = document.body.querySelector('[aria-labelledby="demarche-titre"]')
    expect(modale).toBeTruthy()
    expect(modale.textContent).toContain('En-Check ne transmet aucune déclaration')
    expect(modale.querySelector('input[type="datetime-local"][required]')).toBeTruthy()
  })
})


it('affiche le registre dans une modale avec une scène pour son état vide', async () => {
  registreVide = true
  await monter({ signal: /Votre registre est prêt/ })
  const registre = document.body.querySelector('[aria-labelledby="acc-registre-titre"]')
  expect(registre?.getAttribute('aria-modal')).toBe('true')
  expect(registre.querySelector('.acc-scene')).toBeTruthy()
  expect(registre.textContent).toContain('Aucun accident enregistré pour le moment')
  const fermer = registre.querySelector('button[aria-label="Fermer"]')
  await act(async () => fermer.click())
  expect(navigation).toHaveBeenCalledWith('/employes')
})

it('ouvre directement la saisie préremplie depuis la fiche salarié', async () => {
  await act(async () => root.render(<AccidentsTravail enModale entrepriseInitiale="ent-1" salarieInitial="s1" ouvrirFormulaire onClose={() => {}} />))
  await vi.waitFor(() => expect(document.body.querySelector('[aria-labelledby="acc-nouveau-titre"]')).toBeTruthy())
  const saisie = document.body.querySelector('[aria-labelledby="acc-nouveau-titre"]')
  expect(saisie.querySelector('.acc-salarie select').value).toBe('s1')
  expect(saisie.textContent).toContain('ne transmet aucune déclaration')
  const reperes = saisie.querySelector('[aria-labelledby="acc-cnss-reperes-titre"]')
  expect(reperes.textContent).toContain('EN-NOUS')
  expect(reperes.textContent).toContain('BIYOKILA Hippo')
  expect(reperes.textContent).toContain('La date et les faits ci-dessous seront conservés')
  expect(reperes.querySelector('a').getAttribute('href')).toContain('documents-cnss/declaration-accident-travail-bj.pdf')
  const select = saisie.querySelector('.acc-salarie select')
  await act(async () => {
    select.value = 's2'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(reperes.textContent).toContain('BAYLE Emma')
  expect(reperes.textContent).not.toContain('BIYOKILA Hippo')
})

it('ne propose pas le modèle CNSS béninois pour une autre fiche pays', async () => {
  pays = 'CG'
  await act(async () => root.render(<AccidentsTravail enModale entrepriseInitiale="ent-1" salarieInitial="s1" ouvrirFormulaire onClose={() => {}} />))
  await vi.waitFor(() => expect(document.body.querySelector('[aria-labelledby="acc-nouveau-titre"]')).toBeTruthy())
  expect(document.body.querySelector('[aria-labelledby="acc-cnss-reperes-titre"]')).toBeNull()
})

it('ouvre un vrai dialogue centré pour saisir un accident sans inventer de date', async () => {
  await monter()
  const bouton = [...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer un accident'))
  await act(async () => bouton.click())
  const dialogue = document.body.querySelector('[aria-labelledby="acc-nouveau-titre"]')
  expect(dialogue).toBeTruthy()
  expect(dialogue.getAttribute('aria-modal')).toBe('true')
  expect(dialogue.textContent).toContain('Enregistrer un accident du travail')
  expect(dialogue.querySelector('input[type="datetime-local"][required]').value).toBe('')
  expect(document.activeElement).toBe(dialogue)
  await act(async () => dialogue.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(document.body.querySelector('[aria-labelledby="acc-nouveau-titre"]')).toBeNull()
  expect(document.body.querySelector('[aria-labelledby="acc-registre-titre"]')).toBeTruthy()
})

it('ne présente pas une erreur de lecture comme un registre vide', async () => {
  erreurAccidents = true
  root.render(<AccidentsTravail />)
  await vi.waitFor(() => expect(texte()).toContain('Lecture du registre impossible'))
  expect(texte()).not.toContain('Aucun accident enregistré')
  const bouton = [...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Enregistrer un accident'))
  expect(bouton.disabled).toBe(true)
})

it('refuse une entreprise initiale inaccessible au lieu d’en choisir une autre', async () => {
  await act(async () => root.render(<AccidentsTravail enModale entrepriseInitiale="inconnue" salarieInitial="s1" ouvrirFormulaire onClose={() => {}} />))
  await vi.waitFor(() => expect(document.body.textContent).toContain('Cette entreprise n’est pas accessible'))
  expect(document.body.querySelector('[aria-labelledby="acc-nouveau-titre"]')).toBeNull()
})

it('permet de préparer le PDF depuis un accident déjà enregistré au Bénin', async () => {
  await monter()
  const boutons = [...document.querySelectorAll('button')].filter(b => b.textContent.includes('Préparer le PDF CNSS'))
  expect(boutons).toHaveLength(2)
  await act(async () => boutons[0].click())
  const dialogue = document.querySelector('#acc-pdf-cnss-titre').closest('[role="dialog"]')
  expect(dialogue.textContent).toContain('Préparer le PDF CNSS')
  expect(dialogue.textContent).toContain('pas le registre')
})

it('ne propose pas le PDF béninois pour un autre pays', async () => {
  pays = 'CG'
  await monter()
  expect([...document.querySelectorAll('button')].some(b => b.textContent.includes('Préparer le PDF CNSS'))).toBe(false)
})

it('relie les faits communs du registre et de la déclaration pendant la création', async () => {
  await act(async () => root.render(<AccidentsTravail enModale entrepriseInitiale="ent-1" salarieInitial="s1" ouvrirFormulaire onClose={() => {}} />))
  await vi.waitFor(() => expect(document.querySelector('.acc-cnss-brouillon')).toBeTruthy())
  const formulaire = document.querySelector('.acc-modal-form')
  const cnss = document.querySelector('.acc-cnss-brouillon')
  const registre = formulaire.querySelector('.acc-circonstances textarea')
  const declaration = [...cnss.querySelectorAll('label')].find(l => l.textContent.startsWith('Circonstances')).querySelector('textarea')
  async function modifier(element, valeur) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(element, valeur)
      element.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  await modifier(registre, 'Glissade au sol')
  expect(declaration.value).toBe('Glissade au sol')
  await modifier(declaration, 'Chute au sol')
  expect(registre.value).toBe('Chute au sol')
  await modifier(registre, 'Chute en atelier')
  expect(declaration.value).toBe('Chute en atelier')
})
