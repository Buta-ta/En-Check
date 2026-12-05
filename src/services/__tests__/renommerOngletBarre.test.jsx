// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// ✏️ LE CRAYON DE LA BARRE — cliqué pour de vrai
//
// Sa demande du 5/12 : « enlève son réglage dans la page "mon entreprise".
// L'idée est juste que si on hover sur un onglet, tu fais apparaître un
// crayon pour modifier. »
//
// Les tests de `libellesNavigation.test.jsx` prouvent la mécanique et
// l'affichage ; ceux-ci prouvent le GESTE, dans la barre : on survole, le
// crayon est là, on clique, on tape, Entrée enregistre — avec le CHEMIN de
// l'onglet qu'on regarde, pas celui d'à côté.
//
// La faute que ce fichier empêche : un onglet qui se renomme par erreur (le
// clic sur le crayon déclenche la navigation du lien), ou un crayon proposé à
// quelqu'un qui n'a pas le droit d'écrire.
// ═══════════════════════════════════════════════════════════════════════════

import { readFileSync } from 'node:fs'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SidebarUnique from '../../components/SidebarUnique'
import { sectionsNavAdmin } from '../../components/coque/sectionsNavAdmin'

const mocks = vi.hoisted(() => ({
  dic: {},
  ecritures: [],
  refus: null,
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: async (nom, args) => {
      if (nom === 'encheck_libelles_navigation_lire') {
        return { data: mocks.dic[args.p_entreprise] || {}, error: null }
      }
      if (nom === 'encheck_libelle_navigation_ecrire') {
        if (mocks.refus) return { data: null, error: { message: mocks.refus } }
        mocks.ecritures.push({ ...args })
        const d = { ...(mocks.dic[args.p_entreprise] || {}) }
        const texte = (args.p_libelle || '').trim()
        if (texte) d[args.p_cle] = texte
        else delete d[args.p_cle]
        mocks.dic[args.p_entreprise] = d
        return { data: { ok: true, cle: args.p_cle, libelle: texte }, error: null }
      }
      return { data: null, error: null }
    },
  },
}))

const ENTREPRISE = { id: 'ent-a', name: 'Kandi Agro', is_active: true, module_employes: true }
const ADMIN = { role: 'admin', id: 'adm-1', first_name: 'Awa' }
const SECTIONS = sectionsNavAdmin({ admin: ADMIN, moduleActif: () => true })

let hote, racine

beforeEach(() => {
  mocks.dic = {}
  mocks.ecritures = []
  mocks.refus = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  hote = document.createElement('div')
  document.body.appendChild(hote)
  racine = createRoot(hote)
})

afterEach(async () => {
  await act(async () => racine.unmount())
  hote.remove()
  document.body.innerHTML = ''
})

const monter = async (props = {}) => {
  await act(async () => {
    racine.render(
      <MemoryRouter initialEntries={['/employes']}>
        <SidebarUnique
          sections={SECTIONS}
          nomAdmin="Awa K."
          initialeAdmin="A"
          admin={ADMIN}
          entreprises={[ENTREPRISE]}
          entrepriseActive={ENTREPRISE}
          {...props}
        />
      </MemoryRouter>,
    )
  })
  //  La lecture des libellés est asynchrone : une passe de plus la laisse poser.
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
  return hote
}

const onglet = (nom) =>
  [...hote.querySelectorAll('.sb-onglet')].find((li) => li.textContent.includes(nom))

const crayon = (nom) => onglet(nom)?.querySelector('.sb-crayon')

const taper = async (champ, valeur) => {
  const setValeur = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value',
  ).set
  await act(async () => {
    setValeur.call(champ, valeur)
    champ.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const touche = async (champ, key) => {
  await act(async () => {
    champ.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

describe('le crayon de renommage, dans la barre', () => {
  it('n’apparaît QUE sur les onglets, pas sur les rubriques', async () => {
    await monter()
    //  Il y a bien un crayon par onglet…
    expect(hote.querySelectorAll('.sb-crayon').length).toBeGreaterThan(5)
    //  …et AUCUN sur un titre de rubrique (« Équipe », « Paie »…).
    //  Sa consigne du 28/11 : « on ne modifie pas les rubriques seulement
    //  les onglets ». Le crayon ne doit jamais se poser sur un groupe.
    for (const titre of hote.querySelectorAll('.sb-feuillet-titre')) {
      expect(titre.querySelector('.sb-crayon'), `la rubrique « ${titre.textContent} » porte un crayon`)
        .toBeNull()
    }
  })

  it('renomme l’onglet SURVOLÉ, avec son chemin — pas celui d’à côté', async () => {
    await monter()
    await act(async () => crayon('Employés').click())

    const champ = onglet('Employés').querySelector('.sb-renommage-champ')
    expect(champ, 'le champ ne s’est pas ouvert').toBeTruthy()
    //  Le champ part du mot AFFICHÉ : éditer montre ce qu'on voit.
    expect(champ.value).toBe('Employés')

    await taper(champ, 'Collaborateurs')
    await touche(champ, 'Enter')
    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    expect(mocks.ecritures).toHaveLength(1)
    expect(mocks.ecritures[0]).toMatchObject({
      p_entreprise: 'ent-a',
      p_cle: '/employes',
      p_libelle: 'Collaborateurs',
    })
    //  La barre change sous le doigt, sans recharger la page.
    expect(onglet('Collaborateurs')).toBeTruthy()
  })

  it('le clic sur le crayon ne change PAS de page', async () => {
    //  L'onglet est un lien : si le crayon était dedans (ou s'il ne bloquait
    //  pas l'événement), cliquer dessus naviguerait vers /employes au lieu
    //  d'ouvrir le champ — et le renommage serait impossible sur l'onglet
    //  de la page où l'on est déjà.
    await monter()
    const lien = onglet('Employés').querySelector('a.sb-lien')
    let navigue = false
    lien.addEventListener('click', () => { navigue = true })
    await act(async () => crayon('Employés').click())
    expect(navigue).toBe(false)
    expect(onglet('Employés').querySelector('.sb-renommage-champ')).toBeTruthy()
  })

  it('Échap referme sans rien écrire', async () => {
    await monter()
    await act(async () => crayon('Employés').click())
    const champ = onglet('Employés').querySelector('.sb-renommage-champ')
    await taper(champ, 'Collaborateurs')
    await touche(champ, 'Escape')
    expect(mocks.ecritures).toHaveLength(0)
    expect(onglet('Employés').querySelector('.sb-renommage-champ')).toBeNull()
    //  Et le mot d'origine est resté.
    expect(onglet('Employés')).toBeTruthy()
  })

  it('un refus du serveur GARDE le champ ouvert, et le dit', async () => {
    mocks.refus = 'Acces refuse a cette entreprise.'
    await monter()
    await act(async () => crayon('Employés').click())
    const champ = onglet('Employés').querySelector('.sb-renommage-champ')
    await taper(champ, 'Collaborateurs')
    await touche(champ, 'Enter')
    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    //  Ni succès, ni nom changé : la barre dit toujours « Employés ».
    expect(mocks.ecritures).toHaveLength(0)
    expect(onglet('Employés')).toBeTruthy()
    //  ⚠️ L'édition RESTE ouverte : refermer sur un échec laisserait croire
    //  que c'est enregistré, et ferait retaper la saisie.
    const encore = onglet('Employés').querySelector('.sb-renommage-champ')
    expect(encore, 'le champ s’est refermé sur un échec').toBeTruthy()
    expect(encore.value).toBe('Collaborateurs')
    expect(hote.textContent).toContain('pas accès à cette entreprise')
  })

  it('« Rétablir » dit le nom d’origine, et l’efface', async () => {
    mocks.dic = { 'ent-a': { '/employes': 'Collaborateurs' } }
    await monter()

    await act(async () => crayon('Collaborateurs').click())
    const retablir = onglet('Collaborateurs').querySelector('.sb-renommage-retablir')
    expect(retablir, 'le bouton « Rétablir » manque sur un onglet renommé').toBeTruthy()
    //  Le nom d'origine est dit : c'est ce vers quoi on revient.
    expect(retablir.getAttribute('aria-label')).toContain('Employés')

    await act(async () => retablir.click())
    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    //  ⚠️ On envoie une chaîne VIDE, que le service normalise en `null` :
    //  c'est la suppression de ligne côté serveur qui rétablit le nom.
    expect(mocks.ecritures[0]).toMatchObject({ p_cle: '/employes' })
    expect(mocks.ecritures[0].p_libelle).toBe(null)
    expect(onglet('Employés'), 'l’onglet n’a pas repris son nom').toBeTruthy()
  })

  it('pas de crayon pour un employé — et pas de champ non plus', async () => {
    //  Le vocabulaire est celui de TOUTE l'entreprise : c'est un geste de
    //  responsable. La RPC refuserait de toute façon ; montrer le crayon
    //  serait une fausse promesse.
    await monter({ admin: { role: 'employe', id: 'emp-1' } })
    expect(hote.querySelectorAll('.sb-crayon')).toHaveLength(0)
  })

  it('pas de crayon sans entreprise ouverte (accueil super-admin)', async () => {
    await monter({
      admin: { role: 'super_admin', id: 'adm-0' },
      entrepriseActive: null,
      entreprises: [],
    })
    expect(hote.querySelectorAll('.sb-crayon')).toHaveLength(0)
  })

  it('vider le champ rétablit le nom d’origine (le clic marche aussi)', async () => {
    //  Les deux chemins doivent dire la même chose : Entrée sur un champ
    //  vide ET le bouton de validation effacent la ligne. Un bouton grisé
    //  pour un champ vide rendrait le geste impossible au clic seul.
    mocks.dic = { 'ent-a': { '/employes': 'Collaborateurs' } }
    await monter()

    await act(async () => crayon('Collaborateurs').click())
    const champ = onglet('Collaborateurs').querySelector('.sb-renommage-champ')
    await taper(champ, '')
    const valider = onglet('Collaborateurs').querySelector('.sb-renommage-valider')
    expect(valider.disabled, 'le bouton est grisé pour un champ vide').toBe(false)
    await act(async () => valider.click())
    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    expect(mocks.ecritures[0]).toMatchObject({ p_cle: '/employes' })
    expect(mocks.ecritures[0].p_libelle).toBe(null)
    expect(onglet('Employés')).toBeTruthy()
  })

  it('refuse 25 caractères AVANT d’appeler le serveur', async () => {
    await monter()
    await act(async () => crayon('Employés').click())
    const champ = onglet('Employés').querySelector('.sb-renommage-champ')
    //  `maxLength` borne la frappe, mais un collage ou un script peut passer
    //  outre : le contrôle est refait à l'enregistrement.
    await taper(champ, 'x'.repeat(25))
    await touche(champ, 'Enter')
    await act(async () => { await Promise.resolve() })

    expect(mocks.ecritures).toHaveLength(0)
    expect(hote.textContent).toContain('24 caractères')
  })
})

// ── 2. la règle CSS : caché au repos, visible au survol ───────────────────
//  ⚠️ jsdom ne calcule PAS les styles : un test qui lirait `getComputedStyle`
//  ici passerait sans rien prouver. On lit donc la feuille comme un texte,
//  ce que ce dépôt fait déjà pour `SidebarUnique.css` (sélecteur d'entreprise,
//  rechargement d'entreprise). Ce n'est pas un test de rendu : c'est la
//  vérification que la règle EXISTE, dans le bon sens.
describe('la règle du crayon, dans la feuille de la barre', () => {
  const CSS = readFileSync('src/components/SidebarUnique.css', 'utf8')

  it('cache le crayon au repos, mais le garde atteignable au clavier', () => {
    const bloc = CSS.slice(CSS.indexOf('.sb-crayon {'), CSS.indexOf('.sb-crayon:hover'))
    //  ⚠️ `opacity: 0` et NON `display: none` : un bouton retiré du flux ne
    //  peut recevoir ni le survol ni le focus — le renommage deviendrait
    //  impossible au clavier.
    expect(bloc).toMatch(/opacity:\s*0/)
    expect(bloc).not.toMatch(/display:\s*none/)
  })

  it('le montre au survol de l’onglet ET au focus', () => {
    expect(CSS).toMatch(/\.sb-onglet:hover \.sb-crayon/)
    expect(CSS).toMatch(/\.sb-onglet:focus-within \.sb-crayon/)
    const regle = CSS.slice(CSS.indexOf('.sb-onglet:hover .sb-crayon'), CSS.indexOf('.sb-crayon:hover'))
    expect(regle).toMatch(/opacity:\s*1/)
  })

  it('le montre toujours sur un écran tactile, qui ne survole pas', () => {
    //  Sans ça, le renommage serait introuvable au doigt : il n'y a pas de
    //  survol sur un téléphone.
    const i = CSS.indexOf('@media (hover: none)')
    expect(i, 'la règle tactile manque').toBeGreaterThan(-1)
    expect(CSS.slice(i, i + 200)).toMatch(/\.sb-crayon\s*\{[^}]*opacity:\s*1/)
  })
})
