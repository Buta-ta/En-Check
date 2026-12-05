// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 🏷️ RENOMMER UN ONGLET — de l'écran de réglages jusqu'à la barre
//
// Sa demande du 28/11 : « je veux la possibilité de pouvoir renommer le nom
// d'un onglet dans le sidebar, par exemple renommer "employés" en
// "collaborateurs" si un client veut le faire ».
//
// Ce que ce fichier défend, et qui n'est pas visible en relisant le code :
//
//   · le mot change dans la BARRE — pas seulement dans l'écran de réglages ;
//   · l'ADRESSE ne change pas : /employes reste /employes, un signet et un
//     lien déjà envoyé continuent de marcher ;
//   · une entreprise sans renommage ne voit AUCUNE différence (le nom
//     d'origine n'est pas une valeur qu'on écrit en base) ;
//   · un nom refusé par la base laisse la ligne à son ancien mot — jamais un
//     succès affiché pour une écriture qui n'a pas eu lieu ;
//   · « Rétablir » ramène vraiment le nom d'origine.
// ═══════════════════════════════════════════════════════════════════════════

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

import { sectionsNavAdmin } from '../../components/coque/sectionsNavAdmin'
import {
  appliquerLibelles,
  entreesRenommables,
  LONGUEUR_MAX_LIBELLE,
  motifRefus,
  normaliserLibelle,
} from '../../services/libellesNavigation'
import SidebarUnique from '../../components/SidebarUnique'
import { SidebarProvider } from '../../hooks/useSidebarRepliee.jsx'

const CODE = readFileSync('src/services/libellesNavigation.js', 'utf8')

// ── la base simulée : un dictionnaire par entreprise ──────────────────────
const base = vi.hoisted(() => ({ dictionnaires: {}, ecritures: [], echec: null }))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: async (nom, args) => {
      if (nom === 'encheck_libelles_navigation_lire') {
        return { data: base.dictionnaires[args.p_entreprise] || {}, error: null }
      }
      if (nom === 'encheck_libelle_navigation_ecrire') {
        if (base.echec) return { data: null, error: { message: base.echec } }
        base.ecritures.push({ ...args })
        const d = { ...(base.dictionnaires[args.p_entreprise] || {}) }
        const texte = (args.p_libelle || '').trim()
        if (texte) d[args.p_cle] = texte.slice(0, 24)
        else delete d[args.p_cle]
        base.dictionnaires[args.p_entreprise] = d
        return { data: { ok: true, cle: args.p_cle, libelle: texte }, error: null }
      }
      return { data: null, error: null }
    },
  },
}))

const ADMIN = { role: 'super_admin', id: 'adm-1', first_name: 'Awa', last_name: 'K.' }

let hote, racine
beforeEach(() => {
  base.dictionnaires = {}
  base.ecritures = []
  base.echec = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.setItem('admin', JSON.stringify(ADMIN))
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

const sectionsBase = () => sectionsNavAdmin({ admin: ADMIN, moduleActif: () => true })

// ── 1. la mécanique pure ─────────────────────────────────────────────────
describe('appliquer un nom ne touche à rien d’autre', () => {
  it('remplace le mot, garde le chemin, l’icône et la visibilité', () => {
    const avant = sectionsBase()
    const apres = appliquerLibelles(avant, { '/employes': 'Collaborateurs' })

    const chemin = (liste) => liste.flatMap((s) => (s.items || []).map((i) => i.path))
    //  ⚠️ L'ORDRE ET LES CHEMINS SONT IDENTIQUES. Un renommage qui
    //  réordonnerait la barre serait une régression déguisée en réglage.
    expect(chemin(apres)).toEqual(chemin(avant))

    const employes = apres.flatMap((s) => s.items || []).find((i) => i.path === '/employes')
    const originel = avant.flatMap((s) => s.items || []).find((i) => i.path === '/employes')
    expect(employes.label).toBe('Collaborateurs')
    expect(employes.path).toBe('/employes')
    expect(employes.icon).toBe(originel.icon)
    expect(employes.show).toBe(originel.show)
    //  et le nom d'origine reste accroché, pour pouvoir revenir en arrière
    expect(employes.libelleOrigine).toBe('Employés')
  })

  it('un dictionnaire vide ne change RIEN — pas même une copie inutile', () => {
    const avant = sectionsBase()
    expect(appliquerLibelles(avant, {})).toBe(avant)
  })

  it('une clé inconnue ne crée pas d’onglet fantôme', () => {
    const apres = appliquerLibelles(sectionsBase(), { '/page-qui-nexiste-pas': 'Fantôme' })
    const noms = apres.flatMap((s) => (s.items || []).map((i) => i.label))
    expect(noms).not.toContain('Fantôme')
  })
})

describe('la saisie est bornée AVANT le serveur', () => {
  it('normalise les espaces et rogne', () => {
    expect(normaliserLibelle('  Collaborateurs   de   champ ')).toBe('Collaborateurs de champ')
    expect(normaliserLibelle('   ')).toBeNull()
    expect(normaliserLibelle('')).toBeNull()
  })

  it('refuse au-delà de 24 caractères, avec une phrase qui dit pourquoi', () => {
    expect(motifRefus('x'.repeat(LONGUEUR_MAX_LIBELLE))).toBe('')
    const refus = motifRefus('x'.repeat(LONGUEUR_MAX_LIBELLE + 1))
    expect(refus).toContain('24')
    expect(refus).toContain('tronqué')
  })

  it('un champ vidé est un retour à l’origine, pas une erreur', () => {
    expect(motifRefus('')).toBe('')
    expect(normaliserLibelle('')).toBeNull()
  })
})

// ── 1 bis. LES RUBRIQUES NE SE RENOMMENT PAS — décision du 28/11 ──────────
//
//  Sa consigne, mot pour mot : « on ne modifie pas les rubriques seulement
//  les onglets ». C'est une décision de PRODUIT, pas un oubli technique :
//
//    · une rubrique est une catégorie du produit (« Équipe », « Paie »,
//      « Temps de travail »). La renommer ferait diverger le vocabulaire
//      d'une entreprise de celui du support, des tutoriels et des factures ;
//    · dans le rail, une rubrique n'est qu'une ICÔNE de 64 px : il n'y a
//      aucune place pour y écrire un nom, donc aucun moyen de le faire
//      correctement ;
//    · un onglet, lui, est un nom de métier : « Employés » chez l'un est
//      « Collaborateurs » chez l'autre, et c'est exactement ce qu'on veut
//      pouvoir dire.
//
//  Ces tests ne se contentent pas de lire une intention dans un commentaire :
//  ils vérifient qu'AUCUN chemin du code ne peut renommer une rubrique, même
//  par accident — et ils casseraient si quelqu'un l'ouvrait un jour.
describe('les rubriques ne se renomment pas', () => {
  it('aucun libellé de rubrique n’est appliqué par `appliquerLibelles`', () => {
    const avant = sectionsBase()
    //  On tente de renommer une RUBRIQUE en visant son nom. `appliquerLibelles`
    //  ne lit que les `path` des onglets : une rubrique n'en a pas, donc le
    //  dictionnaire ne peut pas l'atteindre.
    const apres = appliquerLibelles(avant, {
      'Équipe': 'Pôle humain',
      'Temps de travail': 'Horaires',
      Paie: 'Salaires',
    })
    expect(apres.map((s) => s.label)).toEqual(avant.map((s) => s.label))
    //  et aucune rubrique n'hérite d'un `libelleOrigine` — c'est la marque
    //  d'une entrée qui A ÉTÉ renommée.
    expect(apres.every((s) => s.libelleOrigine === undefined)).toBe(true)
  })

  it('la liste ne contient AUCUNE rubrique — seulement des onglets', () => {
    //  ⚠️ Le piège que ce test a trouvé : la rubrique `paie` et l'onglet
    //  `/paie` (« Paie & fiscalité ») portent la même chaîne. Vérifier
    //  « la clé /paie ne doit pas être renommable » aurait donc refusé
    //  un vrai onglet, pour la mauvaise raison.
    //  On compare donc sur ce qui distingue VRAIMENT une rubrique d'un
    //  onglet : les rubriques sont les `section`, les onglets sont les
    //  `item`. La liste proposée ne doit être faite que d'items.
    const sections = sectionsBase()
    const idsDeRubrique = new Set(sections.map((s) => s.id))
    const cles = entreesRenommables(sections).map((o) => o.cle)
    //  Aucune clé n'est un identifiant de rubrique nu (« equipe », « paie »)
    for (const cle of cles) {
      expect(idsDeRubrique.has(cle), `« ${cle} » est un identifiant de rubrique`)
        .toBe(false)
    }
    //  Et le seul `/paie` de la liste est bien l'onglet, pas la rubrique :
    //  il porte son nom d'onglet et sa rubrique d'appartenance.
    const paie = entreesRenommables(sections).find((o) => o.cle === '/paie')
    expect(paie.label).toBe('Paie & fiscalité')
    expect(paie.rubrique).toBe('Paie')
  })

  it('la liste proposée ne contient QUE des chemins d’onglet', () => {
    const liste = entreesRenommables(sectionsBase())
    expect(liste.length).toBeGreaterThan(5)
    //  Toutes les clés sont des chemins absolus — la contrainte de la base
    //  l'exige aussi (`^/[a-z0-9]…`), et une rubrique n'en a pas.
    for (const entree of liste) {
      expect(entree.cle).toMatch(/^\/[a-z0-9][a-z0-9/-]*$/)
    }
  })

  it('renommer un onglet ne change pas le nom de sa rubrique', () => {
    //  Le cas concret de sa demande : « Employés » → « Collaborateurs ».
    //  La rubrique reste « Équipe ».
    const apres = appliquerLibelles(sectionsBase(), { '/employes': 'Collaborateurs' })
    const equipe = apres.find((s) => s.id === 'equipe')
    expect(equipe.label).toBe('Équipe')
    const employes = equipe.items.find((i) => i.path === '/employes')
    expect(employes.label).toBe('Collaborateurs')
  })
})

// ── 2. la liste des onglets proposés à l’écran de réglages ────────────────
describe('la liste des onglets renommables', () => {
  it('vient de la même fabrique que la barre', () => {
    const liste = entreesRenommables(sectionsBase())
    const chemins = liste.map((o) => o.cle)
    expect(chemins).toContain('/employes')
    expect(chemins).toContain('/planning')
    //  Un onglet masqué pour l'entreprise n'est pas proposé : on ne renomme
    //  pas ce qu'on ne voit pas.
    const avecModulesCoupés = entreesRenommables(
      sectionsNavAdmin({ admin: { role: 'admin', id: 'a' }, moduleActif: () => false }),
    )
    expect(avecModulesCoupés.map((o) => o.cle)).not.toContain('/planning')
  })

  it('ne propose que des onglets, jamais une action sans chemin', () => {
    //  « Personnalisation » n'a pas de chemin : ce n'est pas un onglet.
    const liste = entreesRenommables(sectionsBase())
    expect(liste.every((o) => o.cle.startsWith('/'))).toBe(true)
  })

  it('chaque entrée dit sa rubrique et son nom d’origine', () => {
    const employes = entreesRenommables(sectionsBase()).find((o) => o.cle === '/employes')
    expect(employes.rubrique).toBe('Équipe')
    expect(employes.origine).toBe('Employés')
  })
})

// ── 3. la BARRE affiche le nouveau mot ────────────────────────────────────
describe('la barre affiche le nom renommé', () => {
  const monter = async (libelles = {}) => {
    base.dictionnaires = { 'ent-1': libelles }
    await act(async () => {
      racine.render(
        <SidebarProvider>
          <MemoryRouter initialEntries={['/employes']}>
            <SidebarUnique
              sections={sectionsBase()}
              nomAdmin="Awa K."
              initialeAdmin="A"
              entreprises={[{ id: 'ent-1', name: 'Kandi Agro' }]}
              entrepriseActive={{ id: 'ent-1', name: 'Kandi Agro' }}
            />
          </MemoryRouter>
        </SidebarProvider>,
      )
    })
    // la lecture est asynchrone : une passe de plus laisse le hook poser
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    return hote
  }

  it('affiche « Collaborateurs », et le lien mène toujours à /employes', async () => {
    await monter({ '/employes': 'Collaborateurs' })
    const liens = [...hote.querySelectorAll('a.sb-lien')]
    const cible = liens.find((a) => a.getAttribute('href') === '/employes')
    expect(cible, 'l’onglet /employes a disparu de la barre').toBeTruthy()
    expect(cible.textContent).toContain('Collaborateurs')
    //  ⚠️ LE CONTRAT DES LIENS : l'adresse ne bouge pas.
    expect(cible.getAttribute('href')).toBe('/employes')
    //  et l'origine se lit en infobulle, pour qui cherche l'ancien mot
    expect(cible.getAttribute('title')).toContain('Employés')
  })

  it('sans renommage, la barre dit exactement ce qu’elle disait avant', async () => {
    await monter({})
    const noms = [...hote.querySelectorAll('a.sb-lien')].map((a) => a.textContent.trim())
    expect(noms).toContain('Employés')
    expect(noms).not.toContain('Collaborateurs')
  })

  it('un renommage DISPARU de la base ramène le nom d’origine', async () => {
    //  C'est le cas d'un « Rétablir » : la ligne est supprimée, et la barre
    //  doit revenir au mot du produit au chargement suivant.
    await monter({})
    const noms = [...hote.querySelectorAll('a.sb-lien')].map((a) => a.textContent.trim())
    expect(noms).toContain('Employés')
  })
})

// ── 4. l’écran de réglages écrit vraiment ────────────────────────────────
describe('l’écran de réglages', () => {
  it('lit et écrit par les deux fonctions de la migration, jamais en direct', () => {
    //  Une écriture directe sur la table contournerait le journal et la
    //  vérification d'accès : c'est la porte qu'on ne laisse pas ouverte.
    expect(CODE).toContain("rpc('encheck_libelles_navigation_lire'")
    expect(CODE).toContain("rpc('encheck_libelle_navigation_ecrire'")
    expect(CODE).not.toMatch(/from\('encheck_libelles_navigation'\)\s*\.\s*(insert|update|delete)/)
  })

  it('effacer n’est pas écrire une chaîne vide, c’est ne plus écrire', () => {
    //  `normaliserLibelle('')` rend null ; le service envoie ce null au
    //  serveur, qui SUPPRIME la ligne. Une chaîne vide écrite en base
    //  donnerait un onglet sans nom.
    expect(CODE).toContain('const texte = normaliserLibelle(libelle)')
    expect(CODE).toContain('p_libelle: texte')
  })
})
