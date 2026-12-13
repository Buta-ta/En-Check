// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 186 — LA SEMAINE D'HIPPO, À L'ÉCRAN
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUE CE TEST PROUVE, ET QUE LE TEST DU MODULE NE PEUT PAS PROUVER.
//
//    `cumulSemaineParJour.test.js` vérifie le calcul ; il ne dit rien du
//    rendu. Or le défaut corrigé est un défaut de LECTURE : l'employeur voit
//    « 8 h 53 d'heures sup » sur le 10/12 et croit devoir 8 h 53, alors que la
//    semaine entière en paie 2 h 27. C'est le composant qui doit le dire.
//
//    Ici, on monte la vraie table avec les vraies journées d'Hippo, et on
//    regarde ce qui est réellement écrit sous le 10/12.
// ═══════════════════════════════════════════════════════════════════════════

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import OvertimeDashboard from '../../components/OvertimeDashboard'

vi.mock('../../components/PageHeader', () => ({ default: () => null }))

const EMPLOYE = {
  id: 'emp-hippo',
  first_name: 'Hippo',
  last_name: 'BIYOKILA',
  matricule: 'ENN-0002',
}

/*  ⚠️ LES SECONDES RÉELLES, PAS DES MINUTES ARRONDIES.
      662 + 236 + 636 + 1013 = 2547 min = 42 h 27.
      Le 10/12 porte 1013 min à lui seul : c'est la journée de 16 h 53. */
const JOURS = [
  { dateStr: '2026-12-07', minutes: 662 },
  { dateStr: '2026-12-08', minutes: 236 },
  { dateStr: '2026-12-09', minutes: 636 },
  { dateStr: '2026-12-10', minutes: 1013 },
]

const LIGNE = (dateStr, minutes) => ({
  employee: EMPLOYE,
  dateStr,
  totalSecondes: minutes * 60,
  //  ⚠️ L'écran calcule au JOUR : c'est justement le chiffre trompeur qu'on
  //     met en regard du cumul. On le laisse tel quel, sans le corriger.
  overtime: {
    contractualSeconds: 8 * 3600,
    overtimeSeconds: Math.max(0, minutes * 60 - 8 * 3600),
    overtimeMajorSeconds: 0,
    totalOvertimeSeconds: Math.max(0, minutes * 60 - 8 * 3600),
    rateApplied: 12,
    rateMajorApplied: 35,
    hasOvertime: minutes > 480,
  },
  isHoliday: false,
})

let root, host

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

async function monter() {
  await act(async () =>
    root.render(
      <OvertimeDashboard
        rows={JOURS.map((j) => LIGNE(j.dateStr, j.minutes))}
        dates={JOURS.map((j) => j.dateStr)}
        mode="monthly"
        setMode={() => {}}
        selectedDate="2026-12-10"
        setDate={() => {}}
        loading={false}
        error={null}
        retry={() => {}}
        enterprises={[{ id: 'ent', name: 'En-Nous', country_code: 'BJ' }]}
        enterpriseId="ent"
        setEnterprise={() => {}}
        canEdit={false}
        onSettings={() => {}}
        onExport={() => {}}
        isSuperAdmin={false}
      />,
    ),
  )
}

it('le 10/12 affiche le cumul de sa semaine : 42 h 27', async () => {
  await monter()

  const cumuls = [...host.querySelectorAll('.ot-cumul-semaine')]
  expect(cumuls.length).toBeGreaterThan(0)

  /*  ⚠️ 2547 minutes = 42 h 27. C'est le total que la paie voit, et celui que
         l'employeur doit lire à côté de la journée de 16 h 53. Sans cette
         ligne, il lit « 8 h 53 d'heures sup » et croit devoir 8 h 53. */
  /*  ⚠️ `formaterDureeComplete` écrit « 42h27 » sans espace — c'est le format
         du produit, partagé avec les bulletins. On teste le CHIFFRE, pas une
         mise en forme : exiger « 42 h 27 » aurait fait échouer le test sur un
         détail de typographie, sans qu'aucun comportement ne soit en cause. */
  const textes = cumuls.map((c) => c.textContent.replace(/\s+/g, ''))
  for (const texte of textes) {
    expect(texte).toContain('42h27')
  }
})

it('les quatre jours d’Hippo portent le MÊME cumul', async () => {
  //  ⚠️ Deux journées très différentes, une seule semaine : elles se jugent
  //     ensemble. C'est exactement ce que le calcul au jour ne dit pas.
  await monter()
  const textes = [...host.querySelectorAll('.ot-cumul-semaine')].map((c) => c.textContent)
  const distincts = new Set(textes.map((t) => t.replace(/\s+/g, ' ').trim()))
  expect(distincts.size).toBe(1)
})

it('la semaine incomplète est signalée, pas passée sous silence', async () => {
  //  ⚠️ Quatre jours chargés sur sept. Un total muet sur son étendue se lit
  //     comme un total complet — et l'employeur conclut sur un chiffre tronqué.
  await monter()
  const premier = host.querySelector('.ot-cumul-semaine')
  expect(premier.textContent).toContain('semaine incomplète')
  expect(premier.textContent).toContain('4 jours chargés sur 7')
  expect(premier.querySelector('.ot-cumul-partiel')).toBeTruthy()
})

it('les bornes de la semaine sont écrites en clair', async () => {
  await monter()
  const premier = host.querySelector('.ot-cumul-semaine')
  expect(premier.textContent).toContain('07/12/2026')
  expect(premier.textContent).toContain('13/12/2026')
})

it('le détail au jour N’EST PAS effacé — on ajoute, on ne remplace pas', async () => {
  /*  ⚠️ LA TENTATION, ET POURQUOI ON Y RÉSISTE.
         Puisque la paie compte à la semaine, on pourrait n'afficher que le
         total. Ce serait rendre invisible la journée de 16 h 53 — c'est-à-dire
         l'infraction que l'article 146 demande de voir. Le détail reste, le
         cumul vient à côté. */
  await monter()
  const articles = [...host.querySelectorAll('.ot-days article')]
  expect(articles.length).toBe(4)
  //  Chaque journée garde son bloc de chiffres au jour.
  for (const article of articles) {
    expect(article.querySelector('dl')).toBeTruthy()
  }
})
