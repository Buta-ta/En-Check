// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
//  📚 LA PAGE DE DOCUMENTATION
//
//  ⚠️ Ce qui est vérifié ici n'est pas la mise en page : c'est qu'un lecteur
//     qui arrive par un lien direct trouve SA réponse, et qu'un lecteur qui ne
//     trouve rien sache pourquoi.
// ═══════════════════════════════════════════════════════════════════════════

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import Documentation from '../Documentation'
import { AIDE } from '../../data/aide'
import { ThemeProvider } from '../../contexts/ThemeContext'

// JSDOM ne fournit pas scrollIntoView. Le lien direct programme son appel après
// le rendu : sans cette simulation, l'erreur dépend du moment où le minuteur
// s'exécute et peut faire échouer une suite entière après des tests réussis.
const scrollOrigine = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
const defilement = vi.fn()
beforeAll(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value: defilement })
})
afterAll(() => {
  if (scrollOrigine) Object.defineProperty(Element.prototype, 'scrollIntoView', scrollOrigine)
  else delete Element.prototype.scrollIntoView
})

let host, root
beforeEach(() => {
  defilement.mockClear()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')

/*  ⚠️ ON COMPTE LES ARTICLES, PAS TOUS LES BOUTONS DE LA PAGE.
    Depuis que la page porte la coque, la barre latérale apporte SES boutons —
    dont plusieurs `aria-expanded` (rubriques, sélecteur d'entreprise). Un
    `document.querySelectorAll('[aria-expanded]')` global compte donc la
    navigation avec le contenu : le test dit « huit notes sont ouvertes »
    alors qu'une seule l'est. Le défaut est dans la mesure, pas dans la page. */
const ARTICLE = (hote) => hote.querySelector('.doc-liste') || hote
const texte = () => N(host.textContent || '')

async function rendre(chemin = '/documentation') {
  /*  ⚠️ LA PAGE SE REND MAINTENANT SOUS `ThemeProvider`, ET C'EST NORMAL.
      Elle porte la coque (`CoqueAdmin` + `SidebarUnique`), comme les pages
      voisines : dans l'application, `ThemeProvider` l'enveloppe toujours
      (`App.jsx`). Un test qui la rendait nue testait une page que personne
      n'ouvre — et il a cassé dès qu'elle a demandé son thème, ce qui est
      exactement le service qu'on attend d'un test. */
  await act(async () => {
    root.render(
      <ThemeProvider>
        <MemoryRouter initialEntries={[chemin]}>
          <Documentation />
        </MemoryRouter>
      </ThemeProvider>,
    )
  })
}
async function cliquer(libelle) {
  const b = [...host.querySelectorAll('button')]
    .find((x) => N(x.textContent).includes(libelle))
  expect(b, `bouton « ${libelle} »`).toBeTruthy()
  await act(async () => { b.click() })
  return b
}

describe('1. La page dit ce qu’elle est, et ce qu’elle n’est pas', () => {
  it('le titre et l’introduction sont là', async () => {
    await rendre()
    expect(texte()).toContain('Documentation')
    expect(texte()).toMatch(/ce que le produit vérifie/i)
  })

  it('⚠️ elle annonce d’emblée qu’une règle non lue y est dite « non lue »', async () => {
    await rendre()
    expect(texte()).toMatch(/n’a pas lue/i)
    expect(texte()).toMatch(/non lue/i)
  })

  it('⚠️ elle ne se présente pas comme un avis juridique', async () => {
    await rendre()
    expect(texte()).toMatch(/ne remplace ni un texte de loi/i)
  })
})

describe('2. ⚠️ Un lien direct ouvre la bonne note', () => {
  it('`?article=contrat.verification` déplie cette entrée, et elle seule', async () => {
    await rendre(`/documentation?article=${AIDE.CONTRAT_VERIFICATION.id}`)
    const ouverts = [...ARTICLE(host).querySelectorAll('[aria-expanded="true"]')]
    expect(ouverts).toHaveLength(1)
    expect(N(ouverts[0].textContent)).toContain('Vérification du contrat')
  })

  it('fait défiler vers la note du lien direct', async () => {
    await rendre(`/documentation?article=${AIDE.CONTRAT_VERIFICATION.id}`)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
    expect(defilement).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' })
    expect(defilement.mock.instances[0]).toBe(document.getElementById(`aide-${AIDE.CONTRAT_VERIFICATION.id}`))
  })

  it('la note dépliée porte son détail et ses sources', async () => {
    await rendre(`/documentation?article=${AIDE.CONTRAT_VERIFICATION.id}`)
    expect(texte()).toMatch(/Pourquoi, et jusqu’où/i)
    expect(texte()).toMatch(/Sur quel texte/i)
  })

  it('⚠️ sans paramètre, aucune note n’est dépliée — le sommaire reste lisible', async () => {
    await rendre()
    expect(ARTICLE(host).querySelectorAll('[aria-expanded="true"]')).toHaveLength(0)
  })

  it('un identifiant inconnu n’empêche pas la page de s’afficher', async () => {
    await rendre('/documentation?article=nexiste.pas')
    expect(texte()).toContain('Documentation')
    expect(ARTICLE(host).querySelectorAll('[aria-expanded="true"]')).toHaveLength(0)
  })
})

describe('3. ⚠️ Le résumé reste visible même replié', () => {
  it('les constats sont lisibles sans cliquer', async () => {
    await rendre()
    //  Le cas le plus important du produit : « ce n'est pas une attestation ».
    expect(texte()).toMatch(/attestation de conformité/i)
    expect(texte()).toMatch(/Aucun point relevé/i)
  })

  it('chaque entrée affiche son résumé sans ouverture', async () => {
    await rendre()
    for (const e of Object.values(AIDE)) {
      expect(texte(), e.id).toContain(N(e.resume).slice(0, 40))
    }
  })
})

describe('4. Le filtre', () => {
  it('cherche dans le titre', async () => {
    await rendre()
    const champ = host.querySelector('#doc-recherche')
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      set.call(champ, 'heures complémentaires')
      champ.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(texte()).toContain('Le taux des heures complémentaires')
    expect(texte()).not.toContain('Déposée n’est pas reçue')
  })

  it('⚠️ une recherche sans résultat le dit, et propose de revenir', async () => {
    await rendre()
    const champ = host.querySelector('#doc-recherche')
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      set.call(champ, 'zzzz-rien')
      champ.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(texte()).toMatch(/Aucun sujet ne correspond/i)
    await cliquer('Tout afficher')
    expect(texte()).toContain('Déposée n’est pas reçue')
  })
})

describe('5. 🗺️ À quoi sert chaque écran — et ce qu’il ne fait pas', () => {
  it('la section est visible sans cliquer ni chercher', async () => {
    await rendre()
    expect(texte()).toContain('À quoi sert chaque écran')
    expect(texte()).toMatch(/ne fait pas/i)
  })

  it('⚠️ chaque écran affiche AU MOINS une limite', async () => {
    //  C'est la partie utile : ce qu'un écran laisse aux autres. Un partage
    //  qui ne nommerait que ce que chacun fait ne prévient aucun doublon.
    await rendre()
    const limitees = host.querySelectorAll('.doc-ecran-laisse')
    expect(limitees.length).toBeGreaterThan(5)
    for (const u of limitees) expect(N(u.textContent).trim().length).toBeGreaterThan(10)
  })

  it('⚠️ la page de documentation est elle-même décrite, et dit sa limite', async () => {
    await rendre()
    const t = texte()
    expect(t).toContain('Documentation')
    expect(t).toMatch(/ne remplace ni un texte de loi/i)
  })

  it('la section disparaît quand on filtre — elle n’encombre pas une recherche', async () => {
    await rendre()
    const champ = host.querySelector('#doc-recherche')
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      set.call(champ, 'contrat')
      champ.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(texte()).not.toContain('À quoi sert chaque écran')
  })
})

describe('5. ⚠️ Aucune affirmation sans source affichée comme une preuve', () => {
  it('la note du contrat cite son texte de référence', async () => {
    await rendre(`/documentation?article=${AIDE.CONTRAT_VERIFICATION.id}`)
    expect(texte()).toMatch(/Code du travail béninois/i)
  })

  it('⚠️ la page rappelle qu’une source sans référence n’est pas une preuve', async () => {
    await rendre(`/documentation?article=${AIDE.CONTRAT_VERIFICATION.id}`)
    expect(texte()).toMatch(/n’est pas une preuve/i)
  })

  it('l’entrée des heures complémentaires nomme les deux renvois voisins', async () => {
    await rendre(`/documentation?article=${AIDE.HEURES_COMPLEMENTAIRES_TAUX.id}`)
    expect(texte()).toMatch(/21\.2/)
    expect(texte()).toMatch(/art\. 58/)
  })
})

/* ═══════════════════════════════════════════════════════════════════════════
   🧭 LA PAGE PORTE LA BARRE — le défaut que le fondateur a vu avant les tests.

   « tu n'as pas codé la sidebar + rail ». Il avait raison : les pages de ce
   dépôt se rendent ELLES-MÊMES sous `<CoqueAdmin>`, et celle-ci ne le faisait
   pas. Elle s'affichait pleine largeur, sans rail, sans sélecteur
   d'entreprise, sans bouton de thème : une page orpheline.

   ⚠️ CE QUI EST VÉRIFIÉ N'EST PAS « il y a un div ». C'est que :
     1. la coque est là et que la barre est DEDANS (la géométrie de
        `CoqueAdmin.css` repose sur `.coque-admin > .sb`) ;
     2. la barre est la MÊME que les autres pages — `sb-rail`, pas une
        imitation ;
     3. la page elle-même est dans la colonne de droite, pas dans la barre.
   ═══════════════════════════════════════════════════════════════════════════ */

describe('5. 🧭 La page porte la barre latérale, comme ses voisines', () => {
  beforeEach(async () => { await rendre('/documentation') })

  it('la coque est là, et elle enveloppe la page', () => {
    const coque = host.querySelector('.coque-admin')
    expect(coque, 'la coque admin').toBeTruthy()
    expect(coque.querySelector('.doc-page'), 'la page est dans la coque').toBeTruthy()
  })

  it('⚠️ la barre est un ENFANT DIRECT de la coque — la géométrie en dépend', () => {
    const coque = host.querySelector('.coque-admin')
    const barre = [...coque.children].find((n) => n.classList.contains('sb'))
    expect(barre, 'la barre, enfant direct de .coque-admin').toBeTruthy()
  })

  it('c’est la VRAIE barre du produit, pas une copie', () => {
    //  Les classes que `SidebarUnique.css` pilote. Une barre réécrite à la
    //  main n'aurait ni le rail, ni le repli, ni le sélecteur.
    expect(host.querySelector('.sb-rail'), 'le rail').toBeTruthy()
    expect(host.querySelector('.sb-rail-item'), 'les rubriques du rail').toBeTruthy()
  })

  it('⚠️ la rubrique Aide est atteignable depuis le rail', () => {
    const aide = [...host.querySelectorAll('.sb-rail-item')]
      .some((b) => N(b.getAttribute('aria-label')).toLowerCase().includes('aide'))
    expect(aide, 'une rubrique Aide dans le rail').toBe(true)
  })
})
