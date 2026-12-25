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
let numeroFiche = '10101010'
let numeroHistorique = '10101010'
let dateDepart = null
let selections = []
let appelsRpc = []
let bulletinCourant = null
let lectureDifferee = null
let requetesDifferees = {}
const countryCodeCourant = () => pays
const EMPLOYES_SIMULES = () => [
  { id: 's1', first_name: 'Hippo', last_name: 'BIYOKILA', matricule: 'M1', cnps_number: '23536363', hire_date: '2026-09-24', contract_end_date: '2027-12-31', date_depart_effectif: dateDepart, is_active: true },
  { id: 's2', first_name: 'Emma', last_name: 'BAYLE', matricule: 'M2', cnps_number: null, hire_date: null, contract_end_date: null, is_active: true },
]
const BULLETINS_SIMULES = () => [
  { id: 'b1', employee_id: 's1', gross_salary: 264791, base_salary: 250000, net_salary: 255000, worked_days: 22, worked_hours: 176, bonuses_total: 0, period_start: '2026-10-01', period_end: '2026-10-31', currency: 'XOF' },
  { id: 'b2', employee_id: 's2', gross_salary: null, base_salary: null, net_salary: null, worked_days: 10, worked_hours: 80, bonuses_total: 0, period_start: '2026-10-01', period_end: '2026-10-31', currency: 'XOF' },
  ...(bulletinCourant ? [bulletinCourant] : []),
]

//  ⚠️ `vi.mock` est HISSÉ au-dessus des `const`. Referencer `table` ici est
//     sûr (c'est une fonction déclarée plus bas, résolue à l'appel), mais pas
//     `ENTREPRISE` — un simple `{ data: ENTREPRISE }` à ce niveau aurait donné
//     `undefined` et l'écran aurait dit « Aucune entreprise accessible ».
//     On passe donc par des fonctions, jamais par des valeurs capturées.
vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom, args) => { appelsRpc.push({ nom, args }); return lectureDifferee || Promise.resolve({ data: { bulletins: BULLETINS_SIMULES(), salaries: EMPLOYES_SIMULES() }, error: null }) },
    from: (t) => {
      const nom = String(t)
      const donnees = () => {
        if (nom === 'enterprises') {
          return [{
            id: 'ent-1', name: 'EN-NOUS', currency: 'XOF', logo_url: null,
            //  ⚠️ `countryCodeCourant()` lit la variable AU MOMENT de
            //     l'appel : un test peut donc simuler le Congo sans remocker.
            country_code: countryCodeCourant(),
            cnss_employer_number: numeroHistorique, cnps_employeur: numeroFiche,
          }]
        }
        if (nom === 'employees') return EMPLOYES_SIMULES()
        if (nom === 'employee_payslips') return BULLETINS_SIMULES()
        if (nom === 'cnss_contributions') return [{ rate_employee: 3.6, rate_employer: 15.4, is_active: true }]
        return []
      }
      let apres = null
      const r = () => ({ data: apres === null ? donnees() : donnees().filter(x => x.id > apres), error: null })
      const c = {
        select: (colonnes) => { selections.push({ table: nom, colonnes }); return c }, eq: () => c, gte: () => c, lte: () => c,
        order: () => c, gt: (col, val) => { if (col === 'id') apres = val; return c }, or: () => c, limit: () => c,
        single: () => Promise.resolve(r()), maybeSingle: () => Promise.resolve(r()),
        //  ⚠️ Une promesse NEUVE à chaque `then`, jamais une constante
        //     partagée : la même promesse réutilisée peut être ré-attendue en
        //     boucle par un runtime qui la considère « fraîche ».
        then: (ok, ko) => (requetesDifferees[nom] || Promise.resolve(r())).then(ok, ko),
        catch: (ko) => Promise.resolve(r()).catch(ko),
      }
      return c
    },
  },
}))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ darkMode: false, toggleTheme: () => {} }) }))
const navigationStable = vi.hoisted(() => vi.fn())
vi.mock('react-router-dom', () => ({
  useNavigate: () => navigationStable,
  Link: ({ children }) => <span>{children}</span>,
}))
vi.mock('../../components/coque/CoqueAdmin', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../../components/coque/SidebarUnique', () => ({ default: () => null }))
vi.mock('../../components/coque/sectionsNavAdmin', () => ({ sectionsNavAdmin: () => [] }))
vi.mock('../../components/FicheEmployeModal', () => ({ default: ({ employee, champInitial, onClose, onSaved, libelleAnnulation, canEdit }) => <div role="dialog" aria-label="Fiche employé">{employee.id} : {champInitial} {canEdit ? "modifiable" : "lecture seule"}<button onClick={onClose}>{libelleAnnulation || 'Fermer fiche'}</button><button onClick={async () => { await onSaved(); onClose() }}>Enregistrer</button></div> }))
vi.mock('../../components/FicheEmployeurModal', () => ({ default: ({ champInitial }) => <div role="dialog" aria-label="Fiche employeur">{champInitial}</div> }))
vi.mock('react-hot-toast', () => {
  const t = () => {}
  return { default: { success: t, error: t } }
})

import DeclarationSociale from '../DeclarationSociale'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  pays = 'BJ'
  selections = []; appelsRpc = []; bulletinCourant = null; lectureDifferee = null; requetesDifferees = {}
  numeroFiche = '10101010'; numeroHistorique = '10101010'; dateDepart = null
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
async function monter({ signal = /Travailleurs — aperçu historique non vérifié/ } = {}) {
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

describe('cadre compact et période de déclaration', () => {
  it('regroupe le titre, le drapeau et Relire dans le cadre bogolan', async () => {
    await monter()
    const cadre = host.querySelector('[data-cultural-motif="bogolan"]')
    expect(cadre.querySelector('h1').textContent).toContain('Déclaration sociale')
    expect(cadre.textContent).toContain('EN-NOUS — BJ')
    expect(cadre.querySelector('[aria-label="Drapeau : BJ"]')).toBeTruthy()
    expect([...cadre.querySelectorAll('button')].some(b => b.textContent.includes('Relire'))).toBe(true)
    expect(cadre.querySelector('[aria-label="Période de déclaration"]')).toBeTruthy()
  })

  it('sélectionne les années futures et relit la bonne période, puis revient en arrière', async () => {
    await monter()
    const annee = host.querySelector('#decl-annee')
    const actuelle = Number(annee.value)
    host.querySelector('[aria-label="Année suivante"]').click()
    await vi.waitFor(() => expect(Number(annee.value)).toBe(actuelle + 1))
    await vi.waitFor(() => expect(appelsRpc.some(({ nom, args }) => nom === 'encheck_cnss_lire_periode' && args.p_debut.startsWith(`${actuelle + 1}-`))).toBe(true))
    host.querySelector('[aria-label="Année précédente"]').click()
    await vi.waitFor(() => expect(Number(annee.value)).toBe(actuelle))
    annee.value = String(actuelle + 5)
    annee.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() => expect(Number(annee.value)).toBe(actuelle + 5))
    expect([...annee.options].some(option => option.value === String(actuelle + 10))).toBe(true)
  })

  it('ne montre pas le drapeau du Bénin pour le Congo', async () => {
    pays = 'CG'
    await monter({ signal: /ne peut pas encore produire/ })
    expect(host.querySelector('[aria-label="Drapeau : BJ"]')).toBeNull()
  })
})

describe('annexe DGI–CNSS à venir', () => {
  it('annonce la fonctionnalité sans la confondre avec les brouillons CNSS', async () => {
    await monter()
    const section = host.querySelector('[aria-label="Déclaration DGI–CNSS à venir"]')
    expect(section).toBeTruthy()
    expect(N(section.textContent)).toContain('À venir')
    expect(N(section.textContent)).toContain('format officiel reste à confirmer')
    expect(N(section.textContent)).toContain('ne constituent pas cette annexe')
    expect(section.querySelector('a')).toBeNull()
    section.querySelector('[aria-label="Masquer l’annonce DGI–CNSS"]').click()
    await vi.waitFor(() => expect(host.querySelector('[aria-label="Déclaration DGI–CNSS à venir"]')).toBeNull())
  })
  it('ne présente pas cette fonctionnalité béninoise au Congo', async () => {
    pays = 'CG'
    await monter({ signal: /Ce pays ne peut pas encore produire sa déclaration/ })
    expect(host.querySelector('[aria-label="Déclaration DGI–CNSS à venir"]')).toBeNull()
  })
})

describe('tableau de préparation', () => {
  it('affiche les salariés visibles, leurs bulletins et un état de contrôle sans certification', async () => {
    await monter()
    const tableau = host.querySelector('#decl-salaries')
    expect(tableau).toBeTruthy()
    expect(N(tableau.textContent)).toContain('Hippo BIYOKILA')
    expect(N(tableau.textContent)).toContain('Emma BAYLE')
    expect(N(tableau.textContent)).toContain('À vérifier')
    expect(N(host.querySelector('.decl-lecture-limite').textContent)).toContain('ne garantissent pas l’exhaustivité'.replace('’', "'"))
    expect(host.querySelector('.decl-etat').textContent).toContain('Brouillon à vérifier')
  })
})

describe('raccordement des sources béninoises', () => {
  it('donne accès aux périodes historiques jusqu’en 2000', async () => {
    await monter()
    const select = [...host.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === '2000'))
    expect(select).toBeTruthy()
  })

  it('affiche un diagnostic bloquant et ne présente pas de montants ni jours non vérifiés', async () => {
    await monter()
    expect(texte()).toContain('Diagnostic des sources CNSS')
    expect(texte()).toContain('vérifier les brouillons avant toute utilisation')
    expect(texte()).toContain('aperçu historique non vérifié')
    const cells = [...host.querySelectorAll('.decl-table-historique tbody tr')].find(tr => tr.textContent.includes('BIYOKILA')).querySelectorAll('td')
    expect(N(cells[6].textContent)).toBe('—')
    expect(N(cells[7].textContent)).toBe('—')
  })

  it('utilise la lecture serveur pour les salariés béninois', async () => {
    dateDepart = '2026-11-15'
    await monter()
    expect(texte()).toContain('15/11/2026')
    expect(selections.filter(s => s.table === 'employees').map(s => s.colonnes)).toEqual(['id, photo_url'])
  })

  it('utilise la date de départ effectif plutôt que le terme prévu', async () => {
    dateDepart = '2026-11-15'
    await monter()
    const cells = [...host.querySelectorAll('.decl-table-historique tbody tr')].find(tr => tr.textContent.includes('BIYOKILA')).querySelectorAll('td')
    expect(N(cells[5].textContent)).toBe('15/11/2026')
    expect(texte()).not.toContain('31/12/2027')
  })
  it('ne reporte pas une date prévue comme départ effectif', async () => {
    await monter()
    const cells = [...host.querySelectorAll('.decl-table-historique tbody tr')].find(tr => tr.textContent.includes('BIYOKILA')).querySelectorAll('td')
    expect(N(cells[5].textContent)).toBe('—')
  })
  it('ne substitue pas silencieusement le numéro historique à une fiche vide', async () => {
    numeroFiche = ''
    await monter()
    expect(texte()).not.toContain('10101010')
    expect(texte()).toContain('La déclaration CNSS certifiée reste indisponible')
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
    // Les montants non ventilés ne sont pas présentés comme des montants déclarables.
    const cellules = [...host.querySelectorAll('.decl-table-historique tbody tr')]
      .filter(tr => N(tr.textContent).includes('BAYLE'))
      .flatMap(tr => [...tr.querySelectorAll('td')])
      .map(td => N(td.textContent))
    //  La seconde table est celle des travailleurs : 13 colonnes A..M.
    expect(cellules).toHaveLength(13)
    expect(cellules[7]).toBe('—')   // H — salaire brut : VIDE
    expect(cellules[12]).toBe('—') // M — ventilation non vérifiée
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

describe('4. Le Congo n’est pas rempli avec du Bénin', () => {
  it('l’écran refuse et donne le motif du pays', async () => {
    pays = 'CG'
    await monter({ signal: /ne peut pas encore produire/ })
    expect(texte()).toContain('ne peut pas encore produire sa déclaration')
    expect(texte()).toMatch(/INCONNU|45-75/)
  })

  it('ne dépend pas de la migration de date béninoise pour le Congo', async () => {
    pays = 'CG'
    await monter({ signal: /ne peut pas encore produire/ })
    await vi.waitFor(() => expect(selections.filter(s => s.table === 'employees').length).toBeGreaterThan(0))
    const employes = selections.filter(s => s.table === 'employees')
    expect(employes.every(s => !s.colonnes.includes('date_depart_effectif'))).toBe(true)
  })

  it('aucune colonne béninoise n’apparaît pour le Congo', async () => {
    pays = 'CG'
    await monter({ signal: /ne peut pas encore produire/ })
    expect(texte()).not.toContain("Numéro de l'assurance du travailleur")
    expect(texte()).not.toContain('Masse salariale globale')
  })
})

describe('état AMO dans Déclaration sociale', () => {
  it('propose un accès pour le Bénin', async () => {
    await monter()
    const relire = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Relire'))
    const etat = [...host.querySelectorAll('button')].find(b => b.textContent.includes('État AMO · CNSS'))
    expect(etat).toBeDefined()
    expect(etat.previousElementSibling).toBe(relire)
    expect(host.querySelector('[aria-label="État AMO Bénin"]')).toBeNull()
    await React.act(async () => etat.click())
    expect(host.textContent).toContain('État AMO — Bénin')
  })
})

describe('5. Ce qui impose et ce qui formate', () => {
  it('distingue un texte lu d’un texte non lu', async () => {
    await monter()
    expect(texte()).toContain('texte lu')
    expect(texte()).toContain('non lu')
  })

  it('garde les phrases explicatives dans un seul bloc de texte', async () => {
    await monter()
    const notes = [...host.querySelectorAll('.decl-note')]
    for (const debut of ['Un texte', 'Cet écran ne décrit pas la forme']) {
      const note = notes.find(element => element.textContent.includes(debut))
      expect(note).toBeTruthy()
      expect([...note.children].map(element => element.tagName.toLowerCase())).toEqual(['svg', 'span'])
      expect(note.querySelector('span em')).toBeTruthy()
    }
    const noteTextes = notes.find(element => element.textContent.includes('Un texte'))
    expect(N(noteTextes.textContent)).toContain('Un texte lu fonde une règle opposable. Un texte non lu')
  })

  it('ne présente pas les taux actuels comme ceux de la période', async () => {
    await monter()
    expect(texte()).not.toMatch(/INDICATIF/)
    expect(texte()).toContain('La déclaration CNSS certifiée reste indisponible')
  })
})


describe('Parcours de préparation CNSS', () => {
  it('ouvre les anomalies du salarié puis la fiche au champ concerné', async () => {
    await monter()
    const ligne = [...host.querySelectorAll('#decl-salaries tbody tr')].find(tr => tr.textContent.includes('BAYLE'))
    ligne.querySelector('.decl-statut').click()
    await vi.waitFor(() => expect(host.querySelector('dialog[aria-label="Informations à vérifier"]').open).toBe(true))
    const modale = host.querySelector('dialog[aria-label="Informations à vérifier"]')
    expect(modale.textContent).toContain('numéro CNSS manquant')
    expect(modale.textContent).toContain('date d’embauche absente')
    ;[...modale.querySelectorAll('button')].find(b => b.textContent.includes('Corriger le numéro')).click()
    await vi.waitFor(() => expect(host.querySelector('[aria-label="Fiche employé"]').textContent).toContain('s2 : cnps_number'))
    host.querySelector('[aria-label="Fiche employé"] button').click()
    await vi.waitFor(() => expect(modale.open).toBe(true))
    expect(modale.textContent).toContain('Emma BAYLE')
    expect(modale.textContent).toContain('Corriger la date d’embauche')
    ;[...modale.querySelectorAll('button')].find(b => b.textContent.includes('Vérifier les sources')).click()
    const sources = host.querySelector('dialog[aria-label="Vérifications et sources"]')
    await vi.waitFor(() => expect(sources.open).toBe(true))
    expect(sources.textContent).not.toContain('BIYOKILA')
    expect(sources.textContent).toContain('numéro CNSS manquant')
    ;[...sources.querySelectorAll('button')].find(b => b.textContent.includes('Retour aux informations à vérifier')).click()
    await vi.waitFor(() => expect(modale.open).toBe(true))
    expect(modale.textContent).toContain('Emma BAYLE')
    ;[...modale.querySelectorAll('button')].find(b => b.textContent.includes('Corriger la date')).click()
    await vi.waitFor(() => expect(host.querySelector('[aria-label="Fiche employé"]').textContent).toContain('s2 : hire_date'))
    const fiche = host.querySelector('[aria-label="Fiche employé"]')
    expect(fiche.textContent).toContain('Retour sans enregistrer')
    ;[...fiche.querySelectorAll('button')].find(b => b.textContent === 'Enregistrer').click()
    await vi.waitFor(() => expect(modale.open).toBe(true))
    expect(modale.textContent).toContain('Emma BAYLE')
  })
  it('permet à un administrateur de modifier la fiche du salarié de son entreprise', async () => {
    localStorage.setItem('admin', JSON.stringify({ id: 'a1', role: 'admin', enterprise_id: 'ent-1' }))
    await monter()
    const ligne = [...host.querySelectorAll('#decl-salaries tbody tr')].find(tr => tr.textContent.includes('BAYLE'))
    ligne.querySelector('.decl-statut').click()
    const modale = host.querySelector('dialog[aria-label="Informations à vérifier"]')
    await vi.waitFor(() => expect(modale.open).toBe(true))
    ;[...modale.querySelectorAll('button')].find(b => b.textContent.includes('Corriger le numéro')).click()
    await vi.waitFor(() => expect(host.querySelector('[aria-label="Fiche employé"]').textContent).toContain('modifiable'))
  })
  it('ouvre pour un administrateur la validation ciblée du salarié', async () => {
    localStorage.setItem('admin', JSON.stringify({ id: 'a1', role: 'admin', enterprise_id: 'ent-1' }))
    const d = new Date(), annee = d.getFullYear(), mois = d.getMonth() + 1
    const prefixe = `${annee}-${String(mois).padStart(2, '0')}`
    bulletinCourant = { id: 'courant-s2', enterprise_id: 'ent-1', employee_id: 's2', is_deleted: false,
      est_vivant: true, is_rectification: false, status: 'sent', sent_at: '2026-01-01T00:00:00Z',
      period_start: `${prefixe}-01`, period_end: `${prefixe}-${new Date(annee, mois, 0).getDate()}`,
      version: 1, gross_salary: 100000, worked_hours: 0, details: { profile: { salary_type: 'hourly' } } }
    await monter()
    const ligne = [...host.querySelectorAll('#decl-salaries tbody tr')].find(tr => tr.textContent.includes('BAYLE'))
    ligne.querySelector('.decl-statut').click()
    const fiche = host.querySelector('dialog[aria-label="Informations à vérifier"]')
    await vi.waitFor(() => expect(fiche.open).toBe(true))
    expect(fiche.textContent).toContain('type de rémunération historique non établi')
    ;[...fiche.querySelectorAll('li')].find(li => li.textContent.includes('type de rémunération historique')).querySelector('button').click()
    await vi.waitFor(() => expect(host.querySelector('dialog[aria-label="Vérification détaillée"]')?.open).toBe(true))
    const validation = host.querySelector('dialog[aria-label="Vérification détaillée"]')
    await vi.waitFor(() => expect(validation.querySelector('select').value).toBe('profil'))
    expect(validation.textContent).toContain('Emma BAYLE')
    expect(validation.textContent).not.toContain('Réservé au super-administrateur')
  })
  it('explique les limites dans la modale de génération', async () => {
    await monter()
    ;[...host.querySelectorAll('button')].find(b => b.textContent.includes('Générer la déclaration')).click()
    await vi.waitFor(() => expect(host.querySelector('dialog[aria-label="Générer la déclaration"]').open).toBe(true))
    const texteModale = host.querySelector('dialog[aria-label="Générer la déclaration"]').textContent
    expect(texteModale).toContain('lectures dépendent des droits')
    expect(texteModale).toContain('ne sont pas déposées automatiquement')
    expect(texteModale).toContain('Pour qui préparez-vous la liste nominative')
  })
})


describe('Chargement de la déclaration sociale', () => {
  it('attend les lectures concurrentes des historiques avant de disparaître', async () => {
    let finValidations, finRegroupements
    requetesDifferees.cnss_validations_tracees = new Promise(r => { finValidations = r })
    requetesDifferees.cnss_regroupements_tracees = new Promise(r => { finRegroupements = r })
    await monter()
    await vi.waitFor(() => {
      expect(selections.some(s => s.table === 'cnss_validations_tracees')).toBe(true)
      expect(selections.some(s => s.table === 'cnss_regroupements_tracees')).toBe(true)
      expect(host.querySelector('main').getAttribute('aria-busy')).toBe('true')
    })
    finValidations({ data: [], error: null })
    await vi.waitFor(() => expect(texte()).toContain('Aucune validation enregistrée'))
    expect(host.querySelector('dialog[aria-label="Chargement de la déclaration sociale"]')).not.toBeNull()
    finRegroupements({ data: [], error: null })
    await vi.waitFor(() => expect(host.querySelector('dialog[aria-label="Chargement de la déclaration sociale"]')).toBeNull(), { timeout: 2500 })
    expect(host.querySelector('main').getAttribute('aria-busy')).toBe('false')
  })
  it('reste visible pendant la lecture initiale puis disparaît', async () => {
    let terminer
    lectureDifferee = new Promise(resolve => { terminer = resolve })
    root.render(<DeclarationSociale />)
    await vi.waitFor(() => {
      expect(appelsRpc.some(a => a.nom === 'encheck_cnss_lire_periode')).toBe(true)
      expect(host.querySelector('dialog[aria-label="Chargement de la déclaration sociale"]')).not.toBeNull()
      expect(host.querySelector('main').getAttribute('aria-busy')).toBe('true')
    })
    lectureDifferee = null
    terminer({ data: { bulletins: BULLETINS_SIMULES(), salaries: EMPLOYES_SIMULES() }, error: null })
    await vi.waitFor(() => expect(host.querySelector('dialog[aria-label="Chargement de la déclaration sociale"]')).toBeNull(), { timeout: 2500 })
    expect(host.querySelector('main').getAttribute('aria-busy')).toBe('false')
  })
  it('réapparaît pendant Relire et disparaît après une erreur', async () => {
    await monter()
    await vi.waitFor(() => expect(host.querySelector('main').getAttribute('aria-busy')).toBe('false'))
    let terminer
    lectureDifferee = new Promise(resolve => { terminer = resolve })
    const appelsAvant = appelsRpc.length
    const relire = [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Relire')
    relire.click()
    await vi.waitFor(() => {
      expect(appelsRpc.length).toBeGreaterThan(appelsAvant)
      expect(host.querySelector('dialog[aria-label="Chargement de la déclaration sociale"]')).not.toBeNull()
    })
    lectureDifferee = null
    terminer({ data: null, error: { message: 'Lecture indisponible' } })
    await vi.waitFor(() => expect(host.querySelector('dialog[aria-label="Chargement de la déclaration sociale"]')).toBeNull(), { timeout: 2500 })
    expect(host.querySelector('main').getAttribute('aria-busy')).toBe('false')
    expect(texte()).toContain('Lecture indisponible')
  })
})
