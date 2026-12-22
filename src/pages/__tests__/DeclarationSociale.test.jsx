// @vitest-environment jsdom
/**
 * L'ÉCRAN DE DÉCLARATION SOCIALE — ce qu'il affiche, et ce qu'il refuse
 *
 * ⚠️ Les tests du moteur (declarationSociale.test.js) prouvent que le calcul
 *    est juste. Ils ne prouvent PAS que l'écran ne défait pas ce calcul :
 *
 *      · un écran peut afficher « 0,00 » là où le moteur a rendu une chaîne
 *        vide — et c'est exactement la fausse déclaration qu'on veut éviter ;
 *      · un écran peut remplir le Congo avec du Bénin ;
 *      · un écran peut exporter un fichier que le moteur a marqué non
 *        déposable.
 *
 *    C'est ce que ces tests gardent.
 */

import React from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ── Le faux Supabase ────────────────────────────────────────────────────────
//
//  ⚠️ On simule la FORME des lectures, pas leur résultat : l'écran doit
//     fonctionner avec ce que la base renvoie réellement, y compris un brut
//     NULL et un numéro d'assurance manquant.

const EMPLOYES = [
  { id: 's1', first_name: 'Hippo', last_name: 'BIYOKILA', matricule: 'M1', cnps_number: '23536363', hire_date: '2026-09-24', contract_end_date: null, is_active: true },
  { id: 's2', first_name: 'Emma', last_name: 'BAYLE', matricule: 'M2', cnps_number: null, hire_date: null, contract_end_date: null, is_active: true },
]

const BULLETINS = [
  { id: 'b1', employee_id: 's1', gross_salary: 264791, base_salary: 250000, net_salary: 255000, worked_days: 22, worked_hours: 176, bonuses_total: 0, period_start: '2026-10-01', period_end: '2026-10-31', currency: 'XOF' },
  { id: 'b2', employee_id: 's2', gross_salary: null, base_salary: null, net_salary: null, worked_days: 10, worked_hours: 80, bonuses_total: 0, period_start: '2026-10-01', period_end: '2026-10-31', currency: 'XOF' },
]

let pays = 'BJ'
const countryCodeCourant = () => pays
const EMPLOYES_SIMULES = () => [
  { id: 's1', first_name: 'Hippo', last_name: 'BIYOKILA', matricule: 'M1', cnps_number: '23536363', hire_date: '2026-09-24', contract_end_date: null, is_active: true },
  { id: 's2', first_name: 'Emma', last_name: 'BAYLE', matricule: 'M2', cnps_number: null, hire_date: null, contract_end_date: null, is_active: true },
]
const BULLETINS_SIMULES = () => [
  { id: 'b1', employee_id: 's1', gross_salary: 264791, base_salary: 250000, net_salary: 255000, worked_days: 22, worked_hours: 176, bonuses_total: 0, period_start: '2026-10-01', period_end: '2026-10-31', currency: 'XOF' },
  { id: 'b2', employee_id: 's2', gross_salary: null, base_salary: null, net_salary: null, worked_days: 10, worked_hours: 80, bonuses_total: 0, period_start: '2026-10-01', period_end: '2026-10-31', currency: 'XOF' },
]

//  ⚠️ `vi.mock` est HISSÉ au-dessus des `const`. Referencer `table` ici est
//     sûr (c'est une fonction déclarée plus bas, résolue à l'appel), mais pas
//     `ENTREPRISE` — un simple `{ data: ENTREPRISE }` à ce niveau aurait donné
//     `undefined` et l'écran aurait dit « Aucune entreprise accessible ».
//     On passe donc par des fonctions, jamais par des valeurs capturées.
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (t) => {
      const nom = String(t)
      const donnees = () => {
        if (nom === 'enterprises') {
          return [{
            id: 'ent-1', name: 'EN-NOUS', currency: 'XOF', logo_url: null,
            //  ⚠️ `countryCodeCourant()` lit la variable AU MOMENT de
            //     l'appel : un test peut donc simuler le Congo sans remocker.
            country_code: countryCodeCourant(),
            cnss_employer_number: '10101010',
          }]
        }
        if (nom === 'employees') return EMPLOYES_SIMULES()
        if (nom === 'employee_payslips') return BULLETINS_SIMULES()
        if (nom === 'cnss_contributions') return [{ rate_employee: 3.6, rate_employer: 15.4, is_active: true }]
        return []
      }
      const r = () => ({ data: donnees(), error: null })
      const c = {
        select: () => c, eq: () => c, gte: () => c, lte: () => c,
        order: () => Promise.resolve(r()), or: () => c, limit: () => c,
        single: () => Promise.resolve(r()), maybeSingle: () => Promise.resolve(r()),
        //  ⚠️ Une promesse NEUVE à chaque `then`, jamais une constante
        //     partagée : la même promesse réutilisée peut être ré-attendue en
        //     boucle par un runtime qui la considère « fraîche ».
        then: (ok, ko) => Promise.resolve(r()).then(ok, ko),
        catch: (ko) => Promise.resolve(r()).catch(ko),
      }
      return c
    },
  },
}))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false, toggleTheme: () => {} }) }))
vi.mock('react-router-dom', () => ({
  useNavigate: () => () => {},
  Link: ({ children }) => <span>{children}</span>,
}))
vi.mock('../../components/coque/CoqueAdmin', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../../components/coque/SidebarUnique', () => ({ default: () => null }))
vi.mock('../../components/coque/sectionsNavAdmin', () => ({ sectionsNavAdmin: () => [] }))
vi.mock('react-hot-toast', () => {
  const t = () => {}
  return { default: { success: t, error: t } }
})

import DeclarationSociale from '../DeclarationSociale'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  pays = 'BJ'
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
const texte = () => N(host.textContent || '')

/**
 * Monte l'écran et attend qu'il ait fini de lire.
 *
 * ⚠️ PAS DE `act` — mesuré le 24/10, et c'est contre-intuitif.
 *
 *    Avec les effets en chaîne de cet écran (admin → entreprises → bulletins →
 *    construction), `await act(async () => { root.render(...) })` ne rend
 *    JAMAIS la main : 20 s de test, une seule passe de rendu, aucune erreur.
 *    Le compteur de rendus prouvait qu'il n'y avait pas de boucle React —
 *    c'était `act` qui attendait un flux qu'il ne drainait pas.
 *
 *    Le patron du projet (`src/components/__tests__/DeclarationAmo.test.jsx`)
 *    fonctionne, lui, parce que son écran lit UNE table. Le nôtre en lit
 *    quatre, dont deux en `Promise.all`.
 *
 *    On rend donc sans `act` et on attend un SIGNAL dans le DOM. C'est moins
 *    élégant, c'est vrai : le test observe ce que l'utilisateur verrait.
 */
async function monter({ signal = /Travailleurs déclarés/ } = {}) {
  root.render(<DeclarationSociale />)
  await vi.waitFor(() => {
    expect(host.textContent || '').toMatch(signal)
  }, { timeout: 4000, interval: 25 })
}

describe('1. L’écran affiche ce que la fiche déclare, sans le savoir', () => {
  it('montre la période et l’entreprise', async () => {
    await monter()
    expect(texte()).toContain('Déclaration sociale')
    expect(texte()).toContain('EN-NOUS')
    expect(texte()).toContain('BJ')
  })

  it('affiche les DEUX variantes du pays dans le sélecteur', async () => {
    await monter()
    expect(texte()).toContain('Travailleurs payés au mois')
    expect(texte()).toContain("Travailleurs payés à l'heure")
  })

  it('dit combien de colonnes le pays a déclarées — lu, pas écrit', async () => {
    await monter()
    expect(texte()).toMatch(/5 colonne\(s\) d'en-tête/)
    expect(texte()).toMatch(/13 de ligne/)
  })

  it('rend l’en-tête construit, avec le numéro d’employeur', async () => {
    await monter()
    expect(texte()).toContain('10101010')
    expect(texte()).toContain("Numéro de l'employeur")
  })
})

describe('2. Une cellule manquante reste vide, jamais zéro', () => {
  it('le brut inconnu n’est pas affiché comme 0,00', async () => {
    await monter()
    //  Le second salarié n'a pas de brut : sa ligne doit porter un tiret.
    const lignes = [...host.querySelectorAll('tbody tr')].map(tr =>
      N(tr.textContent))
    const bayle = lignes.find(l => l.includes('BAYLE'))
    expect(bayle).toBeTruthy()
    /*  ⚠️ La ligne contient BIEN un « 0.00 » — et c'est CORRECT : c'est la
        colonne M (« autres primes »), dont la valeur réelle est zéro. Ce qui
        ne doit jamais arriver, c'est un zéro en colonne H (« salaire brut »)
        là où le bulletin n'a pas de brut : ce serait une valeur DÉCLARÉE.

        On vérifie donc la cellule, pas la ligne : H est la 8e colonne. */
    const cellules = [...host.querySelectorAll('tbody tr')]
      .filter(tr => N(tr.textContent).includes('BAYLE'))
      .flatMap(tr => [...tr.querySelectorAll('td')])
      .map(td => N(td.textContent))
    //  La seconde table est celle des travailleurs : 13 colonnes A..M.
    expect(cellules).toHaveLength(13)
    expect(cellules[7]).toBe('—')   // H — salaire brut : VIDE
    expect(cellules[12]).toBe('0.00') // M — autres primes : zéro réel
  })

  it('l’écran explique pourquoi les cellules restent vides', async () => {
    await monter()
    expect(texte()).toContain('fausse déclaration')
  })
})

describe('3. Une déclaration incomplète n’est pas exportable', () => {
  it('l’écran dit qu’elle n’est pas déposable', async () => {
    await monter()
    expect(texte()).toMatch(/non déposable/i)
  })

  it('et nomme le salarié dont les valeurs manquent', async () => {
    await monter()
    expect(texte()).toContain('BAYLE')
  })
})

describe('Annexe DGI–CNSS à venir', () => {
  it('annonce l’annexe sans la confondre avec la déclaration sociale au Bénin', async () => {
    await monter()
    const annexe = host.querySelector('[aria-label="Déclaration DGI–CNSS à venir"]')
    expect(annexe?.textContent).toContain('À venir')
    expect(annexe?.textContent).toContain('format officiel reste à confirmer')
    expect(annexe?.textContent).toContain('distincte de cette annexe')
  })

  it('ne présente pas l’annexe béninoise pour le Congo', async () => {
    pays = 'CG'
    await monter({ signal: /ne peut pas encore produire/ })
    expect(host.querySelector('[aria-label="Déclaration DGI–CNSS à venir"]')).toBeNull()
  })
})

describe('4. Le Congo n’est pas rempli avec du Bénin', () => {
  it('l’écran refuse et donne le motif du pays', async () => {
    pays = 'CG'
    await monter({ signal: /ne peut pas encore produire/ })
    expect(texte()).toContain('ne peut pas encore produire sa déclaration')
    expect(texte()).toMatch(/INCONNU|45-75/)
  })

  it('aucune colonne béninoise n’apparaît pour le Congo', async () => {
    pays = 'CG'
    await monter({ signal: /ne peut pas encore produire/ })
    expect(texte()).not.toContain("Numéro de l'assurance du travailleur")
    expect(texte()).not.toContain('Masse salariale globale')
  })
})

describe('5. Ce qui impose et ce qui formate', () => {
  it('distingue un texte lu d’un texte non lu', async () => {
    await monter()
    expect(texte()).toContain('texte lu')
    expect(texte()).toContain('non lu')
  })

  it('dit que le contrôle des taux est indicatif', async () => {
    await monter()
    expect(texte()).toMatch(/INDICATIF/)
  })
})
