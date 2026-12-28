// @vitest-environment jsdom
// La capture associait deux salariés sous une même semaine et montrait la
// balance dans le panneau du calcul. Ces tests rendent la vraie page et cliquent.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import OvertimeDashboard from '../../components/OvertimeDashboard'
import { semainesEmploye } from '../../utils/overtimePresentation'

const jour = (id, dateStr, secondes, entreprise = 'e1') => ({
  employee: { id, first_name: id, last_name: 'Test', enterprise_id: entreprise },
  dateStr,
  totalSecondes: secondes,
  overtime: {
    contractualSeconds: 8 * 3600,
    overtimeSeconds: 2 * 3600,
    overtimeMajorSeconds: 90 * 60 + 28,
    totalOvertimeSeconds: 3 * 3600 + 30 * 60 + 28,
    rateApplied: 12,
    rateMajorApplied: 35,
    resolution: {
      seuilAppliqueHeures: 8,
      motif: 'Horaires personnalisés incomplets : renseignez le début et la fin de journée.',
      champs: ['custom_start_time', 'custom_end_time'],
    },
  },
})
const rows = [jour('Chacha', '2026-12-14', 41428), jour('Emma', '2026-12-14', 24335)]
const props = {
  rows, dates: ['2026-12-14'], mode: 'daily', selectedDate: '2026-12-14',
  setMode() {}, setDate() {}, retry() {}, setEnterprise() {}, onSettings() {},
  loading: false, error: null, enterpriseId: 'e1', isSuperAdmin: false, canEdit: true,
  enterprises: [{ id: 'e1', country_code: 'BJ' }],
}
let host, root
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
async function monter(p = props) { await act(async () => root.render(<OvertimeDashboard {...p} />)) }
async function cliquer(element) { await act(async () => element.click()) }
const texte = (node) => node.textContent.replace(/\s+/g, ' ')

it('sépare les salariés et les semaines, même quand la période et la recherche changent', async () => {
  const semaineSuivante = jour('Chacha', '2026-12-21', 7200)
  await monter({ ...props, mode: 'weekly', rows: [...rows, semaineSuivante], dates: ['2026-12-14', '2026-12-21'] })
  const cartes = [...document.querySelectorAll('.ot-employee')]
  const chacha = cartes.find((x) => texte(x).includes('Chacha'))
  const emma = cartes.find((x) => texte(x).includes('Emma'))
  const bandes = chacha.querySelectorAll('.lj-bande')
  expect(bandes).toHaveLength(2)
  expect(texte(bandes[0])).toContain('11 h 30 min 28 s')
  expect(texte(bandes[0])).not.toContain('18 h 16')
  expect(texte(bandes[1])).toContain('2 h 00')
  expect(texte(emma.querySelector('.lj-bande'))).toContain('6 h 45 min 35 s')
  await cliquer(bandes[0].querySelector('button'))
  const dialogue = document.querySelector('[role="dialog"]')
  expect(texte(dialogue)).toContain('Chacha Test')
  expect(texte(dialogue)).toContain('11 h 30 min 28 s')
  expect(texte(dialogue)).not.toContain('Emma')
  expect(texte(dialogue)).toContain('Semaine incomplète')
})

it('la période couverte est comptée indépendamment des journées pointées', () => {
  const dates = Array.from({ length: 7 }, (_, i) => `2026-12-${14 + i}`)
  const [semaine] = semainesEmploye([rows[0]], dates)
  expect(semaine.joursFournis).toBe(7)
  expect(semaine.partiel).toBe(false)
  expect(semaine.cumulSemaine).toBe(41428)
  expect(semainesEmploye([rows[0]], dates.slice(0, 1))[0].partiel).toBe(true)
})

it('horloge : deux tranches additionnées, secondes, seuil de repli et aucune balance ni champ interne', async () => {
  await monter()
  const chacha = [...document.querySelectorAll('.ot-employee')].find((x) => texte(x).includes('Chacha'))
  await cliquer(chacha.querySelector('.lj-signe:not(.lj-signe--droit)'))
  const dialogue = document.querySelector('[role="dialog"]')
  expect(texte(dialogue)).toContain('2 h 00 à 12 % plus 1 h 30 min 28 s à 35 %')
  expect(texte(dialogue)).toContain('second taux commence après 10 h 00 travaillées')
  expect(texte(dialogue)).toContain('calcul journalier')
  expect(texte(dialogue)).toContain('Horaires personnalisés incomplets')
  expect(texte(dialogue)).not.toContain('custom_start_time')
  expect(texte(dialogue)).not.toContain('custom_end_time')
  expect(texte(dialogue)).not.toContain('Ce que les textes ne disent pas')
  expect(dialogue.querySelector('.pd-verdict svg').innerHTML).toContain('M12 7.6v4.7')
  expect(dialogue.querySelector('.pd-verdict svg').innerHTML).not.toContain('M1.9 7.2')
})

it('balance sous le plafond : droit sourcé, sans prétendre que toute la loi ou la paie est respectée', async () => {
  await monter()
  const chacha = [...document.querySelectorAll('.ot-employee')].find((x) => texte(x).includes('Chacha'))
  const balance = chacha.querySelector('.lj-signe--droit')
  balance.focus()
  await cliquer(balance)
  const dialogue = document.querySelector('[role="dialog"]')
  expect(texte(dialogue)).toContain('Plafond journalier non dépassé')
  expect(texte(dialogue)).toContain('11 h 30 min 28 s')
  expect(texte(dialogue)).toContain('art. 146')
  expect(texte(dialogue)).toContain('art. 147')
  expect(texte(dialogue)).toContain('au moins 12 %')
  expect(texte(dialogue)).toContain('au moins 35 %')
  expect(texte(dialogue)).toContain('ne vérifie pas toutes les obligations')
  expect(texte(dialogue)).toContain('Code du travail')
  // Un article du Code ne doit pas être attribué à un décret du même domaine.
  expect(dialogue.querySelectorAll('.pd-carte .pd-article')).toHaveLength(0)
  await cliquer(dialogue.querySelector('.fm-fermer'))
  expect(document.activeElement).toBe(balance)
})

it('aucun pays : la balance ne fabrique ni plafond ni barème', async () => {
  await monter({ ...props, enterprises: [{ id: 'e1' }] })
  await cliquer(document.querySelector('.lj-signe--droit'))
  const dialogue = document.querySelector('[role="dialog"]')
  expect(texte(dialogue)).toContain('Contrôle du plafond indisponible')
  expect(texte(dialogue)).not.toContain('art. 146')
  expect(texte(dialogue)).not.toContain('au moins 12 %')
})

it('la règle de chaque salarié utilise le pays de sa propre entreprise en mode toutes', async () => {
  await monter({ ...props, enterpriseId: 'all', isSuperAdmin: true,
    rows: [rows[0], jour('Autre', '2026-12-14', 40000, 'e2')],
    enterprises: [{ id: 'e1', country_code: 'BJ' }, { id: 'e2', country_code: 'CG' }],
  })
  const cartes = [...document.querySelectorAll('.ot-employee')]
  const autre = cartes.find((x) => texte(x).includes('Autre'))
  await cliquer(autre.querySelector('.lj-signe--droit'))
  expect(texte(document.querySelector('[role="dialog"]'))).toContain('Contrôle du plafond indisponible')
  expect(texte(document.querySelector('[role="dialog"]'))).not.toContain('art. 146')
})

// Le titre de la bande suit bien le salarié après un changement de recherche.
it('le filtre de recherche ne modifie pas le total du salarié trouvé', async () => {
  await monter({ ...props, mode: 'weekly' })
  const recherche = document.querySelector('input[aria-label="Rechercher un employé"]')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(recherche, 'Emma')
    recherche.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const cartes = document.querySelectorAll('.ot-employee')
  expect(cartes).toHaveLength(1)
  expect(texte(cartes[0])).toContain('Emma')
  expect(texte(cartes[0].querySelector('.lj-bande'))).toContain('6 h 45 min 35 s')
})
