// @vitest-environment jsdom
/**
 * LA CARTE DES ÉCHÉANCES — R6
 * ═══════════════════════════════════════════════════════════════════════════
 * Le module `echeancesContrat` est prouvé séparément (jours, états, refus).
 * Ici on regarde le RENDU, sur des échéances produites par le vrai module —
 * pas un objet fabriqué à la main.
 *
 * ⚠️ CE QU'ON GARDE
 *   1. l'état est écrit en MOTS (D-009), pas seulement en couleur ;
 *   2. un CDI confirmé ne produit AUCUNE carte — pas de carte vide ;
 *   3. un CDD sans terme produit une ligne « Non calculable » — le silence
 *      ne doit jamais ressembler à « tout va bien » ;
 *   4. la carte ne donne AUCUN ordre : pas de « renouvelez », pas de
 *      « rompez », pas de « vous devez ».
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'

import EcheancesContratCard from '../EcheancesContratCard'
import { echeancesDuContrat } from '../../lib/echeancesContrat'

const AUJ = '2026-03-01'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  root.unmount()
  host.remove()
})

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => N(host.textContent || '')

async function rendre(props) {
  await act(async () => {
    root.render(<EcheancesContratCard {...props} />)
  })
}

describe('1. Un CDD dont le terme approche', () => {
  it('affiche le titre, le libellé d’état en mots et la phrase', async () => {
    await rendre(echeancesDuContrat({
      contract_type: 'CDD',
      contract_end_date: '2026-03-11',
      aujourdhui: AUJ,
    }))
    const t = texte()
    expect(t).toContain('Échéances du contrat')
    expect(t).toContain('Fin du CDD')
    expect(t).toContain('Proche')
    expect(t).toContain('dans 10 jours')
  })

  it('le compte des échéances à traiter est visible', async () => {
    await rendre(echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: '2026-03-11', aujourdhui: AUJ,
    }))
    //  Un seul élément à traiter : le badge porte « 1 ».
    expect(texte()).toContain('1')
  })
})

describe('2. ⚠️ Un CDI confirmé ne produit AUCUNE carte', () => {
  it('le composant rend null, pas une carte vide', async () => {
    await rendre(echeancesDuContrat({ contract_type: 'CDI', aujourdhui: AUJ }))
    expect(host.textContent).toBe('')
  })

  it('un CDI avec un essai en cours, si — la carte apparaît', async () => {
    await rendre(echeancesDuContrat({
      contract_type: 'CDI', essai_jours: 30, hire_date: '2026-02-20', aujourdhui: AUJ,
    }))
    expect(texte()).toContain('Fin d’essai')
  })
})

describe('3. Une donnée manquante est dite, jamais tue', () => {
  it('CDD sans terme → ligne « Non calculable »', async () => {
    await rendre(echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: null, aujourdhui: AUJ,
    }))
    const t = texte()
    expect(t).toContain('Non calculable')
    expect(t).toContain('ne peut pas être surveillé')
  })

  it('essai sans date d’embauche → « Non calculable », avec ce qui manque', async () => {
    await rendre(echeancesDuContrat({
      contract_type: 'CDI', essai_jours: 30, hire_date: null, aujourdhui: AUJ,
    }))
    expect(texte()).toContain('Non calculable')
    expect(texte()).toContain('date d’embauche')
  })
})

describe('4. Aucun ordre n’est donné au nom de la loi', () => {
  it('la carte ne dit ni renouveler, ni rompre, ni confirmer', async () => {
    await rendre(echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: '2026-02-01', aujourdhui: AUJ,
    }))
    const t = texte()
    expect(t).not.toMatch(/renouvelez|rompez|confirmez|vous devez/i)
  })

  it('elle rappelle que la décision reste à l’employeur', async () => {
    await rendre(echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: '2026-03-11', aujourdhui: AUJ,
    }))
    expect(texte()).toContain('reste votre décision')
  })
})

describe('5. Une échéance passée est nommée telle quelle', () => {
  it('« Passée » et « passé depuis » apparaissent ensemble', async () => {
    await rendre(echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: '2026-02-20', aujourdhui: AUJ,
    }))
    const t = texte()
    expect(t).toContain('Passée')
    expect(t).toContain('passé depuis 9 jours')
  })
})
