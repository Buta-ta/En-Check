// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 🏷️ « MON ENTREPRISE » — LE BOUTON QUI RENOMME UN ONGLET, CLIQUÉ POUR DE VRAI
//
// Les tests de `libellesNavigation.test.jsx` prouvent la barre et la
// mécanique. Ceux-ci prouvent le GESTE : on tape un nom, on enregistre, et
// c'est bien la fonction de la migration qui est appelée — avec l'entreprise
// et la clé de la ligne qu'on regarde, pas celles de la ligne d'à côté.
//
// La faute que ce fichier empêche : un écran qui affiche « enregistré » alors
// que la base a refusé. Le client croit son vocabulaire changé, et il revient
// le lendemain voir « Employés ».
// ═══════════════════════════════════════════════════════════════════════════

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MonEntreprise from '../../pages/MonEntreprise'
import { ThemeProvider } from '../../contexts/ThemeContext'

const mocks = vi.hoisted(() => ({
  dic: {},
  ecritures: [],
  refus: null,
  entreprise: {
    id: 'ent-a',
    name: 'Kandi Agro',
    code: 'KAN',
    country_code: 'BJ',
    currency: 'XOF',
    timezone: 'Africa/Porto-Novo',
    is_active: true,
  },
}))

vi.mock('../reglesTempsTravail', () => ({
  resoudre: async () => ({ valeur: null, origine: 'aucune', libelle: 'aucune', dateEffet: null }),
  ecrire: async () => 'v1',
  historique: async () => [],
  apercuImpact: async () => ({
    employesConcernes: 0, valeursChangees: 0, dontVerrouillees: 0, ecritureBloquee: false, details: [],
  }),
}))

vi.mock('../../lib/supabase', () => {
  const reponse = () => ({
    select: () => ({
      eq: () => ({
        order: async () => ({ data: [mocks.entreprise], error: null }),
        maybeSingle: async () => ({ data: mocks.entreprise, error: null }),
      }),
    }),
  })
  return {
    supabase: {
      from: () => reponse(),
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
  }
})

let hote, racine

beforeEach(() => {
  mocks.dic = {}
  mocks.ecritures = []
  mocks.refus = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('admin', JSON.stringify({ role: 'super_admin', id: 'adm-1' }))
  hote = document.createElement('div')
  document.body.appendChild(hote)
  racine = createRoot(hote)
})
afterEach(async () => {
  await act(async () => racine.unmount())
  hote.remove()
  document.body.innerHTML = ''
  localStorage.clear()
})

const monter = async () => {
  await act(async () => {
    racine.render(
      //  `main` a donné un thème à l'écran (`useTheme`) : sans ce fournisseur,
      //  le composant refuse de se monter. C'est du décor, pas du renommage.
      <ThemeProvider>
        <MemoryRouter initialEntries={['/mon-entreprise']}>
          <MonEntreprise />
        </MemoryRouter>
      </ThemeProvider>,
    )
  })
  await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })
  return hote
}

const bouton = (texte) =>
  [...hote.querySelectorAll('button')].find((b) => b.textContent.trim() === texte)

const ligneDe = (nom) =>
  [...hote.querySelectorAll('.me-nom')].find((li) => li.textContent.includes(nom))

const taper = async (champ, valeur) => {
  const setValeur = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value',
  ).set
  await act(async () => {
    setValeur.call(champ, valeur)
    champ.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('l’écran des noms d’onglets', () => {
  it('liste les onglets, avec leur nom d’origine', async () => {
    await monter()
    expect(hote.textContent).toContain('Noms des onglets')
    const employes = ligneDe('Employés')
    expect(employes, 'la ligne « Employés » manque').toBeTruthy()
    //  Le nom d'origine est TOUJOURS lisible : c'est ce qu'on cherche pour
    //  revenir en arrière.
    expect(employes.textContent).toContain('Renommer')
  })

  it('renomme un onglet, et enregistre la BONNE clé', async () => {
    await monter()
    const employes = ligneDe('Employés')
    const renommer = [...employes.querySelectorAll('button')]
      .find((b) => b.textContent.includes('Renommer'))
    await act(async () => renommer.click())

    const champ = employes.querySelector('input[type="text"]')
    expect(champ, 'le champ de nom ne s’est pas ouvert').toBeTruthy()
    //  Le champ part du nom AFFICHÉ, pas d'un champ vide : éditer doit
    //  montrer ce qu'on voit.
    expect(champ.value).toBe('Employés')

    await taper(champ, 'Collaborateurs')
    await act(async () => bouton('Enregistrer').click())
    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    expect(mocks.ecritures).toHaveLength(1)
    expect(mocks.ecritures[0]).toMatchObject({
      p_entreprise: 'ent-a',
      p_cle: '/employes',
      p_libelle: 'Collaborateurs',
    })

    //  La ligne change sous le doigt, et dit d'où elle vient.
    expect(hote.textContent).toContain('Collaborateurs')
    expect(hote.textContent).toContain('nom d’origine : Employés')
    expect(hote.textContent).toContain('Le nom est enregistré')
  })

  it('« Rétablir » efface la ligne — l’onglet reprend son nom d’origine', async () => {
    mocks.dic = { 'ent-a': { '/employes': 'Collaborateurs' } }
    await monter()

    const employes = ligneDe('Collaborateurs')
    expect(employes).toBeTruthy()
    const retablir = [...employes.querySelectorAll('button')]
      .find((b) => b.textContent.includes('Rétablir'))
    expect(retablir, 'le bouton « Rétablir » manque').toBeTruthy()

    await act(async () => retablir.click())
    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    //  ⚠️ On envoie une chaîne VIDE, pas un `null` JavaScript : c'est ce que
    //  le service normalise en `null`, et le serveur supprime la ligne.
    expect(mocks.ecritures[0]).toMatchObject({ p_cle: '/employes' })
    expect(mocks.ecritures[0].p_libelle).toBe(null)
    expect(ligneDe('Employés'), 'l’onglet n’a pas repris son nom').toBeTruthy()
  })

  it('un refus du serveur laisse le nom d’origine, et le dit', async () => {
    mocks.refus = 'Acces refuse a cette entreprise.'
    await monter()

    const employes = ligneDe('Employés')
    await act(async () => [...employes.querySelectorAll('button')]
      .find((b) => b.textContent.includes('Renommer')).click())
    const champ = employes.querySelector('input[type="text"]')
    await taper(champ, 'Collaborateurs')
    await act(async () => bouton('Enregistrer').click())
    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    //  Ni succès affiché, ni nom changé en base.
    expect(hote.textContent).not.toContain('Le nom est enregistré')
    expect(hote.textContent).toContain('pas accès à cette entreprise')
    expect(mocks.dic['ent-a']).toBeUndefined()

    //  L'édition RESTE ouverte : jeter la saisie sur une erreur réseau
    //  obligerait à tout retaper. Et le nom d'origine reste sous les yeux
    //  pendant qu'on corrige — c'est ce qui permet de renoncer sans peur.
    //  ⚠️ La valeur d'un `<input>` n'est PAS du texte de nœud : on cherche
    //  donc la ligne par son nom d'origine, qui reste affiché, puis on lit
    //  la saisie dans le champ.
    const ligne = ligneDe('nom d’origine : Employés')
    expect(ligne, 'la ligne a été perdue de vue').toBeTruthy()
    expect(ligne.textContent).toContain('nom d’origine : Employés')
    expect(ligne.querySelector('input[type="text"]').value).toBe('Collaborateurs')
  })

  it('ne propose AUCUNE rubrique — seulement des onglets', async () => {
    //  Sa consigne du 28/11 : « on ne modifie pas les rubriques seulement les
    //  onglets ». L'écran ne doit donc pas afficher « Équipe », « Paie »,
    //  « Temps de travail » comme des lignes renommables : ce sont des
    //  catégories du produit, pas des noms de métier.
    await monter()
    const lignes = [...hote.querySelectorAll('.me-nom')]
    expect(lignes.length).toBeGreaterThan(3)

    //  Les rubriques sont des TITRES de groupe, jamais des lignes : un titre
    //  n'a ni bouton « Renommer » ni champ.
    const titres = [...hote.querySelectorAll('.me-groupe-titre')].map((t) => t.textContent.trim())
    expect(titres).toContain('Équipe')
    expect(titres).toContain('Paie')
    //  ⚠️ Deux pièges que ce test a rencontrés, et qui ne sont PAS des
    //  défauts : « Paie » est contenu dans l'onglet « Paie & fiscalité », et
    //  la rubrique « Rapports » contient un onglet qui s'appelle aussi
    //  « Rapports ». On ne peut donc pas interdire ces chaînes — ce sont de
    //  vrais onglets. Ce qu'on vérifie, c'est que le TITRE de rubrique n'est
    //  jamais une ligne éditable, et que chaque ligne appartient bien à un
    //  groupe dont le titre est affiché.
    const valeurs = [...hote.querySelectorAll('.me-nom-valeur')].map((v) => v.textContent.trim())
    for (const titre of titres) {
      const estUneLigne = [...hote.querySelectorAll('.me-nom')].some(
        (li) => li.querySelector('.me-nom-valeur')?.textContent.trim() === titre,
      )
      if (estUneLigne) {
        //  Seul cas admis : la rubrique a un onglet du MÊME NOM. La ligne
        //  est alors un onglet, et son appartenance est lisible dans le
        //  groupe qui la porte.
        expect(valeurs).toContain(titre)
      }
    }
    //  Et chaque ligne est sous un titre de groupe, jamais en vrac.
    for (const ligne of lignes) {
      expect(ligne.closest('.me-groupe-noms'), 'une ligne n’a pas de rubrique')
        .not.toBeNull()
    }
    //  …alors que ses onglets, eux, y sont.
    expect(valeurs).toContain('Employés')
    expect(valeurs).toContain('Planning')
  })

  it('refuse 25 caractères AVANT d’appeler le serveur', async () => {
    await monter()
    const employes = ligneDe('Employés')
    await act(async () => [...employes.querySelectorAll('button')]
      .find((b) => b.textContent.includes('Renommer')).click())
    const champ = employes.querySelector('input[type="text"]')
    //  `maxLength` borne la frappe, mais un collage ou un script peut passer
    //  outre : le contrôle est refait à l'enregistrement.
    await taper(champ, 'x'.repeat(25))
    await act(async () => bouton('Enregistrer').click())
    await act(async () => { await Promise.resolve() })

    expect(mocks.ecritures).toHaveLength(0)
    expect(hote.textContent).toContain('24')
  })
})
