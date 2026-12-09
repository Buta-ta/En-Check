// @vitest-environment jsdom
/**
 * L'ENCART « CE QUI MANQUE POUR PAYER » — et le lien qui corrige
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Ce qui doit être vrai :
 *   - chaque trou affiché porte un chemin cliquable vers SA fiche ;
 *   - le lien du taux de risques mène au simulateur, pas à une fiche salarié ;
 *   - sans trou, l'encart n'existe pas (pas de cadre vide qui inquiète) ;
 *   - la navigation passe par le routeur, pas par un rechargement de page
 *     (un `window.location` perdrait les saisies en cours).
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import EncartTrousPaie from '../EncartTrousPaie'

//  Le volet paie lit son thème dans le contexte de l'application. Ces tests
//  portent sur les LIENS, pas sur les couleurs : on fige le thème clair.
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false }) }))

let host, root

/*  La route courante s'observe par un composant qui l'AFFICHE (pas par un
    espion qui écrirait dans une variable extérieure : un composant ne mute
    pas son environnement, et eslint le refuse à juste titre). */
function OuSommesNous() {
  const { pathname, search } = useLocation()
  return <span data-ou={`${pathname}${search}`} hidden />
}
const ou = () => host.querySelector('[data-ou]')?.getAttribute('data-ou')

const SALARIES = [
  { id: 'e1', first_name: 'Emma', last_name: 'BAYLE', matricule: 'ENN-0001', cnps_number: null, contract_type: null },
  { id: 'e2', first_name: 'Hippo', last_name: 'BIYOKILA', matricule: 'ENN-0002', cnps_number: '23536363', contract_type: 'CDI' },
]

const monter = async (props = {}) => {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/paie']}>
        <OuSommesNous />
        <EncartTrousPaie salaries={SALARIES} reglages={{ taux_risques_professionnels: null }} {...props} />
      </MemoryRouter>,
    )
  })
}

const liens = () => [...host.querySelectorAll('a')]
//  Un trou = une LIGNE. Le lien s'y trouve, mais son texte est « Compléter » :
//  chercher « numéro CNPS » dans l'ancre ne trouverait rien (leçon du 07/12 :
//  tester la chaîne réelle, pas celle qu'on imagine).
const ligneDe = (motif) => [...host.querySelectorAll('[data-encart-trous] > div')]
  .find(d => motif.test(d.textContent))
const lienDe = (motif) => ligneDe(motif)?.querySelector('a') || undefined
const boutons = () => [...host.querySelectorAll('button')]
const cliquer = async (el) => { await act(async () => { el.click() }) }

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

describe('1. L’encart liste les trous, chiffrés', () => {
  it('il annonce le nombre de salariés concernés et nomme les trois natures', async () => {
    await monter()
    const texte = host.textContent
    // 1 salarié (Emma) cumule 2 trous + le taux de l'entreprise.
    expect(texte).toMatch(/3 points? à compléter/i)
    expect(texte).toMatch(/numéro CNPS/i)
    expect(texte).toMatch(/type de contrat/i)
    expect(texte).toMatch(/taux de risques/i)
  })

  it('il nomme les personnes, pas seulement un compteur', async () => {
    await monter()
    expect(host.textContent).toMatch(/BAYLE Emma/)
  })

  it('sans aucun trou, l’encart n’existe pas', async () => {
    await monter({
      salaries: [{ id: 'z', first_name: 'A', last_name: 'B', matricule: 'M1', cnps_number: '1', contract_type: 'CDI' }],
      reglages: { taux_risques_professionnels: 2 },
    })
    expect(host.querySelector('[data-encart-trous]')).toBeNull()
    expect(host.textContent.trim()).toBe('')
  })
})

describe('2. Chaque trou mène à l’endroit où il se corrige', () => {
  it('le numéro CNPS mène à la fiche DU salarié', async () => {
    await monter()
    const lien = lienDe(/numéro CNPS/i)
    expect(lien).toBeTruthy()
    expect(lien.getAttribute('href')).toBe('/employes/e1?completer=1')
    expect(lien.textContent).toMatch(/Compléter/)
  })

  it('le type de contrat mène aussi à la fiche du salarié', async () => {
    await monter()
    const lien = lienDe(/type de contrat/i)
    expect(lien).toBeTruthy()
    expect(lien.getAttribute('href')).toBe('/employes/e1?completer=1')
  })

  it('le taux de risques mène au simulateur, PAS à une fiche salarié', async () => {
    await monter()
    const lien = lienDe(/taux de risques/i)
    expect(lien).toBeTruthy()
    expect(lien.getAttribute('href')).toBe('/paie?onglet=simulation')
    //  …et il n'ouvre la fiche d'AUCUN salarié.
    expect(lien.getAttribute('href')).not.toMatch(/^\/employes\//)
  })

  it('le chemin annoncé est celui du champ, en clair', async () => {
    await monter()
    expect(host.textContent).toMatch(/N° CNPS \/ Sécurité sociale/)
    expect(host.textContent).toMatch(/Type de contrat/)
    expect(host.textContent).toMatch(/Taux de risques professionnels/)
  })
})

describe('3. On navigue sans perdre la page en cours', () => {
  it('le clic change la route du routeur (pas un rechargement)', async () => {
    await monter()
    const lien = lienDe(/numéro CNPS/i)
    await cliquer(lien)
    expect(ou()).toBe('/employes/e1?completer=1')
  })

  it('le clic sur le taux mène à l’onglet Simulation', async () => {
    await monter()
    const lien = lienDe(/taux de risques/i)
    await cliquer(lien)
    expect(ou()).toBe('/paie?onglet=simulation')
  })
})

describe('4. Contre-épreuve — pas de fausse piste', () => {
  it('un salarié sans identifiant n’a PAS de lien (pas de /employes/undefined)', async () => {
    await monter({
      salaries: [{ first_name: 'Sans', last_name: 'Id', matricule: 'M9', cnps_number: null, contract_type: 'CDI' }],
      reglages: { taux_risques_professionnels: 2 },
    })
    const hrefs = liens().map(a => a.getAttribute('href'))
    expect(hrefs.join(' ')).not.toMatch(/undefined/)
    expect(hrefs).toEqual([])
    // Le trou reste affiché : il est réel, seule la correction est manuelle.
    expect(host.textContent).toMatch(/numéro CNPS/i)
  })

  it('un taux à 0 est traité comme manquant, jamais comme un taux valide', async () => {
    await monter({ salaries: [], reglages: { taux_risques_professionnels: 0 } })
    expect(host.textContent).toMatch(/taux de risques/i)
  })

  it('l’encart ne promet pas d’écrire à la place de l’entreprise', async () => {
    await monter()
    expect(host.textContent).not.toMatch(/enregistr(é|ons) pour vous|automatiquement rempli/i)
    // Aucun bouton d'écriture : ce composant ne fait que renvoyer.
    expect(boutons()).toHaveLength(0)
  })
})
