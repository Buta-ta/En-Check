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
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import Documentation from '../Documentation'
import { AIDE } from '../../data/aide'

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => { root.unmount(); host.remove() })

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => N(host.textContent || '')

async function rendre(chemin = '/documentation') {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[chemin]}>
        <Documentation />
      </MemoryRouter>,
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
    const ouverts = [...host.querySelectorAll('[aria-expanded="true"]')]
    expect(ouverts).toHaveLength(1)
    expect(N(ouverts[0].textContent)).toContain('Vérification du contrat')
  })

  it('la note dépliée porte son détail et ses sources', async () => {
    await rendre(`/documentation?article=${AIDE.CONTRAT_VERIFICATION.id}`)
    expect(texte()).toMatch(/Pourquoi, et jusqu’où/i)
    expect(texte()).toMatch(/Sur quel texte/i)
  })

  it('⚠️ sans paramètre, aucune note n’est dépliée — le sommaire reste lisible', async () => {
    await rendre()
    expect(host.querySelectorAll('[aria-expanded="true"]')).toHaveLength(0)
  })

  it('un identifiant inconnu n’empêche pas la page de s’afficher', async () => {
    await rendre('/documentation?article=nexiste.pas')
    expect(texte()).toContain('Documentation')
    expect(host.querySelectorAll('[aria-expanded="true"]')).toHaveLength(0)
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
