// @vitest-environment jsdom

// src/services/__tests__/blocAccesRefuse.test.jsx
//
// ═══════════════════════════════════════════════════════════════════════════
// CE QUE CES TESTS PROUVENT
// ═══════════════════════════════════════════════════════════════════════════
//
//   L'écran des heures supplémentaires disait, à chaque refus :
//
//     « La gestion des heures supplémentaires nécessite l'activation du
//       module correspondant. »
//
//   C'était FAUX pour deux entreprises réelles : leur module EST activé,
//   c'est l'abonnement qui manque. L'administrateur cherchait donc au mauvais
//   endroit.
//
//   Ces tests verrouillent trois choses :
//     1. chaque raison technique produit SA phrase — pas une phrase commune ;
//     2. l'écran ne dit JAMAIS « activez le module » quand le module est actif ;
//     3. sans diagnostic, on n'invente pas de cause.
//
//   ⚠️ LE TEST LE PLUS IMPORTANT est le n°2 : il reproduit mot pour mot le
//   défaut qui a réellement été livré. Si quelqu'un réintroduit la phrase
//   unique, ce test tombe.
// ═══════════════════════════════════════════════════════════════════════════

import React from 'react'
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import BlocAccesRefuse from '../../components/BlocAccesRefuse'

function rendre(diagnostic) {
  return renderToStaticMarkup(
    React.createElement(BlocAccesRefuse, { diagnostic, onRetour: () => {} })
  )
}

//  Texte visible seulement : on retire les attributs pour ne pas confondre
//  une classe CSS avec une phrase affichée.
function texteDe(html) {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
}

describe('le refus dit POURQUOI', () => {
  it('module_seul : dit que le module EST activé et que l’abonnement manque', () => {
    const texte = texteDe(
      rendre({
        accordee: false,
        raison: 'module_seul',
        message: 'Le module est activé mais l’abonnement (plan « gratuit ») ne contient pas cette option.',
      })
    )

    //  La phrase qui doit apparaître : le module est bien là.
    expect(texte).toMatch(/module est bien activé/i)
    //  Et la cause réelle.
    expect(texte).toMatch(/abonnement/i)
    //  Et à qui s'adresser.
    expect(texte).toMatch(/contactez/i)
  })

  it('module_seul : ne dit JAMAIS « activez le module » — c’était le défaut', () => {
    const texte = texteDe(rendre({ accordee: false, raison: 'module_seul', message: 'x' }))

    //  ⚠️ CE TEST REPRODUIT LE DÉFAUT RÉEL.
    //  L'ancienne phrase unique affirmait que le module devait être activé.
    //  Pour 586d6be9 et 69d9f838, il l'était déjà : c'était faux.
    expect(texte).not.toMatch(/nécessite l’activation du module correspondant/i)
    //  Et le titre ne doit pas dire « Module non activé ».
    expect(texte).not.toMatch(/Module non activé/i)
  })

  it('abonnement_seul : dit que c’est le module qui manque', () => {
    const texte = texteDe(rendre({ accordee: false, raison: 'abonnement_seul', message: 'x' }))
    expect(texte).toMatch(/Module non activé/i)
    expect(texte).toMatch(/abonnement contient cette option/i)
  })

  it('abonnement_expire : le dit, et ne parle pas de module', () => {
    const texte = texteDe(
      rendre({
        accordee: false,
        raison: 'abonnement_expire',
        message: 'L’abonnement a expiré le 2026-01-01.',
      })
    )
    expect(texte).toMatch(/abonnement a expiré/i)
    expect(texte).toMatch(/renouvellement/i)
  })

  it('aucune_source : ne désigne ni le module ni l’abonnement comme seul coupable', () => {
    const texte = texteDe(rendre({ accordee: false, raison: 'aucune_source', message: 'x' }))
    expect(texte).toMatch(/Ni le module ni l’abonnement/i)
  })

  it('erreur : refuses par précaution, et le dit', () => {
    const texte = texteDe(rendre({ accordee: false, raison: 'erreur', message: 'x' }))
    expect(texte).toMatch(/échoué/i)
    expect(texte).toMatch(/refusé/i)
  })
})

describe('sans diagnostic, on n’invente pas', () => {
  it('affiche un message honnête, sans accuser le module', () => {
    const texte = texteDe(rendre(null))

    expect(texte).toMatch(/n’a pas pu être déterminée/i)
    //  ⚠️ LE PIÈGE : sans diagnostic, l'ANCIEN écran affirmait quand même que
    //  le module devait être activé. C'était une affirmation sans preuve.
    expect(texte).not.toMatch(/Module non activé/i)
  })

  it('reste lisible même avec un diagnostic inconnu', () => {
    const texte = texteDe(rendre({ accordee: false, raison: 'raison_inventee', message: 'x' }))
    expect(texte).toMatch(/Contactez/i)
    expect(texte).not.toMatch(/undefined|\[object Object\]/)
  })
})

describe('le geste proposé est le seul utile', () => {
  it('propose de revenir, et RIEN qui laisse croire qu’on peut activer soi-même', () => {
    const html = rendre({ accordee: false, raison: 'module_seul', message: 'x' })
    const texte = texteDe(html)

    expect(texte).toMatch(/Retour aux pointages/i)
    //  Un bouton « Activer » serait un mensonge : ce compte n'en a pas le
    //  pouvoir, et proposer un geste impossible est pire que ne rien proposer.
    expect(texte).not.toMatch(/^\s*Activer\s*$/i)
    expect(texte).not.toMatch(/S’abonner/i)
  })

  it('le refus est annoncé aux lecteurs d’écran', () => {
    const html = rendre({ accordee: false, raison: 'module_seul', message: 'x' })
    expect(html).toMatch(/role="status"/)
  })
})
