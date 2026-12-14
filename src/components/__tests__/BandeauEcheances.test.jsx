// @vitest-environment jsdom
/**
 * LE BANDEAU DES ÉCHÉANCES — R6, la vue d'ensemble
 * ═══════════════════════════════════════════════════════════════════════════
 * Un employeur qui gère vingt CDD ne va pas ouvrir vingt fiches. Ce bandeau
 * répond à « qui arrive au terme ? » en une lecture.
 *
 * ⚠️ CE QU'ON GARDE : les TROIS silences, qui ne veulent pas dire la même
 *    chose. `null` = pas encore calculé → rien à l'écran. `[]` = calculé,
 *    vraiment rien → une phrase le dit. Des lignes → on les montre, la plus
 *    urgente d'abord.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('react-router-dom', () => ({
  Link: ({ children, to, ...rest }) => <a href={to} {...rest}>{children}</a>,
}))

import BandeauEcheances from '../BandeauEcheances'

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
    root.render(<BandeauEcheances {...props} />)
  })
}

const LIGNE_PROCHE = {
  employeeId: 'e1', nom: 'Dossou AGOSSOU', genre: 'terme', libelle: 'Fin du CDD',
  etat: 'proche', joursRestants: 12, texte: 'Le terme tombe dans 12 jours.',
}
const LIGNE_PASSEE = {
  employeeId: 'e2', nom: 'Ada HOUNKPE', genre: 'terme', libelle: 'Fin du CDD',
  etat: 'passee', joursRestants: -3, texte: 'Le terme du 2026-02-26 est passé depuis 3 jours.',
}

describe('1. Pas encore calculé → rien du tout', () => {
  it('null ne rend rien, et ne dit surtout pas « aucune échéance »', async () => {
    await rendre({ lignes: null })
    expect(host.textContent).toBe('')
  })

  it('undefined non plus', async () => {
    await rendre({})
    expect(host.textContent).toBe('')
  })
})

describe('2. Calculé, et vraiment rien → une phrase, pas une carte vide', () => {
  /*  ⚠️ LA PHRASE A CHANGÉ, ET LE TEST DOIT CHANGER AVEC ELLE.
      La version précédente verrouillait « Aucune échéance à signaler » —
      exactement ce que le fondateur a refusé. Un test qui protège une phrase
      refusée empêche la correction : il ne garde pas le comportement, il
      garde un défaut.

      Ce qu'on garde : un tableau vide s'affiche quand même (le silence ne
      doit pas ressembler à « le parent n'a pas calculé »), et ne prétend
      jamais que tout va bien. */
  it('un tableau vide s’affiche, sans prétendre que tout va bien', async () => {
    await rendre({ lignes: [] })
    expect(texte()).toContain('Rien à décider')
    expect(texte()).not.toContain('Aucune échéance à signaler')
  })

  it('⚠️ un salarié sans type de contrat est nommé, pas fondu dans le silence', async () => {
    await rendre({ lignes: [], resume: { avecTerme: 0, sansType: 3, total: 3 } })
    expect(texte()).toContain('3 salariés n’ont aucun type de contrat')
    expect(texte()).toContain('rien à lire')
  })

  it('la phrase nomme la fenêtre regardée', async () => {
    await rendre({ lignes: [] })
    expect(texte()).toContain('cent vingt prochains jours')
  })
})

describe('3. Des lignes → nom, libellé, état en MOTS', () => {
  beforeEach(async () => {
    await rendre({ lignes: [LIGNE_PROCHE, LIGNE_PASSEE] })
  })

  it('le titre et le compte des urgentes', async () => {
    await rendre({ lignes: [LIGNE_PROCHE, LIGNE_PASSEE] })
    expect(texte()).toContain('Échéances proches')
    expect(texte()).toContain('2')
  })

  it('chaque salarié est nommé avec sa date', async () => {
    await rendre({ lignes: [LIGNE_PROCHE, LIGNE_PASSEE] })
    const t = texte()
    expect(t).toContain('Dossou AGOSSOU')
    expect(t).toContain('Ada HOUNKPE')
    expect(t).toContain('passé depuis 3 jours')
    expect(t).toContain('dans 12 jours')
  })

  it('⚠️ l’état est écrit, pas seulement coloré (D-009)', async () => {
    await rendre({ lignes: [LIGNE_PROCHE, LIGNE_PASSEE] })
    const t = texte()
    expect(t).toContain('proche')
    expect(t).toContain('passée')
  })

  /*  ⚠️ CE TEST GARDAIT UN LIEN VERS UNE PAGE SUPPRIMÉE (13/12/2026).
      `/contrat/:id` a été retirée de `App.jsx` ; le lien survivait et la route
      joker le renvoyait à l'accueil. Le test, lui, comparait des chaînes : il
      ne pouvait pas s'en apercevoir, parce qu'il ne demandait jamais si la
      destination existait.
      ⚠️ On vérifie donc deux choses : que le lien mène au salarié, et que la
      route qu'il vise est déclarée dans `App.jsx`. Une adresse morte ne passe
      plus. */
  it('chaque ligne mène au contrat du salarié, sur une route qui existe', async () => {
    await rendre({ lignes: [LIGNE_PROCHE, LIGNE_PASSEE] })
    const liens = [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'))
    expect(liens).toContain('/contrats?salarie=e1')
    expect(liens).toContain('/contrats?salarie=e2')

    /*  ⚠️ `import.meta.url` vaut « http: » sous jsdom — cette suite monte des
        composants. On lit donc par le disque, comme le font les autres bancs. */
    const appjsx = readFileSync(path.resolve(__dirname, '../../App.jsx'), 'utf8')
    for (const lien of liens) {
      const chemin = lien.split('?')[0]
      expect(appjsx, `${lien} ne mène nulle part`).toContain(`path=\"${chemin}\"`)
    }
  })
})

describe('4. Le bandeau ne donne aucun ordre', () => {
  it('aucun « renouvelez », « rompez », « confirmez »', async () => {
    await rendre({ lignes: [LIGNE_PROCHE, LIGNE_PASSEE] })
    expect(texte()).not.toMatch(/renouvelez|rompez|confirmez|vous devez/i)
  })
})

describe('5. Le filtre « urgentes » retire les échéances lointaines', () => {
  const LOINTAINE = {
    employeeId: 'e3', nom: 'Koffi ADJOVI', genre: 'terme', libelle: 'Fin du CDD',
    etat: 'a_venir', joursRestants: 100, texte: 'Le terme est fixé au 2026-06-09 — 100 jours.',
  }

  it('sans filtre, tout est là', async () => {
    await rendre({ lignes: [LIGNE_PROCHE, LOINTAINE] })
    expect(texte()).toContain('Koffi ADJOVI')
  })

  it('avec filtre, la lointaine disparaît mais la proche reste', async () => {
    await rendre({ lignes: [LIGNE_PROCHE, LOINTAINE], portee: 'urgentes' })
    const t = texte()
    expect(t).not.toContain('Koffi ADJOVI')
    expect(t).toContain('Dossou AGOSSOU')
  })

  it('⚠️ une échéance NON CALCULABLE reste urgente : elle demande une saisie', async () => {
    await rendre({
      lignes: [{
        employeeId: 'e4', nom: 'Ines DOSSOU', genre: 'terme', libelle: 'Fin du CDD',
        etat: 'inconnue', joursRestants: null,
        texte: 'Ce CDD n’a pas de date de fin enregistrée.',
      }, LOINTAINE],
      portee: 'urgentes',
    })
    const t = texte()
    expect(t).toContain('Ines DOSSOU')
    expect(t).toContain('non calculable')
    expect(t).not.toContain('Koffi ADJOVI')
  })
})
