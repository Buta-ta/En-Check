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
    /*  ⚠️ LE 10/12 DÉPASSE LE PLAFOND — comme dans la capture du responsable :
        16 h 53 pour un plafond de 12 h (art. 146). Sans ce champ dans la
        fixture, le test de la balance ne prouverait rien : il vérifierait
        qu'un signe absent est absent. */
    depassementPlafond: minutes > 720
      ? {
          depassementHeures: Number(((minutes - 720) / 60).toFixed(4)),
          plafondHeures: 12,
          article: 'art. 146',
          gravite: 'depassement_plafond_legal',
          texte: 'texte du plafond',
        }
      : null,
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

/*  ═══════════════════════════════════════════════════════════════════════
 *  ⚠️ CE FICHIER A CHANGÉ DE FORME LE 13/12/2026, PAS DE RÈGLE.
 *
 *     La règle du round 186 tient toujours, et elle est plus importante que
 *     jamais : la paie compte à la semaine, l'écran compte au jour, et un
 *     employeur qui lit « 8 h 53 d'heures sup » sur une journée de 16 h 53
 *     croit devoir 8 h 53.
 *
 *     Ce qui a changé, c'est OÙ le cumul s'écrit. Le responsable a collé cinq
 *     journées : la phrase du cumul y était recopiée à l'identique cinq fois —
 *     27 mots × 5 — et celle du seuil d'entreprise aussi, 34 mots × 5. Deux
 *     phrases qui parlent de la SEMAINE et de l'ENTREPRISE répétées sur chaque
 *     JOUR. Elles sont donc remontées dans une bande, une seule fois, au-dessus
 *     de la liste (`.lj-bande`), et chaque ligne de jour (`.lj`) porte ses
 *     quatre chiffres et ses deux signes.
 *
 *     Le test suit le déplacement : il vérifie que le cumul est écrit UNE fois,
 *     que les bornes et l'incomplétude y sont, et que le détail au jour n'a pas
 *     été effacé. Il ne vérifie plus « chaque jour porte le même cumul » —
 *     c'était précisément la répétition qu'on a retirée.
 *  ═══════════════════════════════════════════════════════════════════════ */

it('le cumul de la semaine est écrit UNE fois, avec son total', async () => {
  await monter()
  const bandes = [...host.querySelectorAll('.lj-bande')]
  expect(bandes, 'une seule bande de semaine par employé').toHaveLength(1)
  /*  ⚠️ 2547 minutes = 42 h 27. C'est le total que la paie voit, et celui que
         l'employeur doit lire à côté de la journée de 16 h 53. */
  const texte = bandes[0].textContent.replace(/\s+/g, '')
  expect(texte).toContain('42h27')
})

it('⚠️ la semaine incomplète et ses bornes sont toujours dites', async () => {
  await monter()
  const bande = host.querySelector('.lj-bande')
  expect(bande.textContent).toContain('semaine incomplète')
  expect(bande.textContent).toContain('4 jours chargés sur 7')
  expect(bande.textContent).toContain('07/12/2026')
  expect(bande.textContent).toContain('13/12/2026')
})

it('⚠️ la phrase du cumul n’est plus recopiée sur chaque jour', async () => {
  /*  C'est la mesure du défaut : cinq journées, cinq fois la même phrase de
      27 mots. Elle ne doit plus apparaître qu'une seule fois dans tout le
      panneau du détail. */
  await monter()
  const panneau = host.querySelector('.ot-days')
  const occurrences = (panneau.textContent.match(/semaine incomplète/g) || []).length
  expect(occurrences).toBe(1)
})

it('le détail au jour N’EST PAS effacé — on ajoute, on ne remplace pas', async () => {
  /*  ⚠️ LA TENTATION, ET POURQUOI ON Y RÉSISTE.
         Puisque la paie compte à la semaine, on pourrait n'afficher que le
         total. Ce serait rendre invisible la journée de 16 h 53 — c'est-à-dire
         l'infraction que l'article 146 demande de voir. Le détail reste : une
         ligne par jour (`.lj`) avec ses quatre chiffres, et l'horloge qui
         explique. */
  await monter()
  const lignes = [...host.querySelectorAll('.ot-days .lj')]
  expect(lignes.length).toBe(4)
  for (const ligne of lignes) {
    expect(ligne.querySelector('dl')).toBeTruthy()
    expect(ligne.querySelector('.lj-signe')).toBeTruthy()
  }
})

it('⚠️ la liste écrit les dates comme la bande, pas en ISO', async () => {
  /*  Défaut vu sur la capture du 13/12 : la bande annonçait « du 07/12/2026 »
      et la ligne du dessous « 2026-12-07 ». Le champ arrive en ISO ; c'est
      l'écran qui doit le mettre à la forme d'un bulletin. */
  await monter()
  const dates = [...host.querySelectorAll('.lj-date')].map((n) => n.textContent.trim())
  expect(dates).toContain('10/12/2026')
  expect(dates).not.toContain('2026-12-10')
  expect(host.querySelector('.ot-days').textContent).not.toMatch(/20\d\d-\d\d-\d\d/)
})

it('⚖️ la balance n’apparaît QUE sur le jour hors plafond', async () => {
  /*  ⚖️ Un signe qui s'affiche sur toutes les lignes devient du bruit : on ne
      peut plus le lire comme « ici, une règle de droit est en jeu ». Sur les
      quatre jours d'Hippo, un seul dépasse le plafond de l'article 146. */
  await monter()
  const balances = host.querySelectorAll('.ot-days .lj-signe--droit')
  expect(balances).toHaveLength(1)
  expect(host.querySelector('.lj--hors-cadre')).toBeTruthy()
})

it('⏱️ et ⚖️ ouvrent DEUX panneaux différents', async () => {
  /*  ⚠️ LE DÉFAUT QUE CE TEST FERME.
         Les deux signes d'une ligne pointaient vers la même modale. Un bouton
         qui annonce « la règle de droit appliquée au 10/12 » et qui ouvre une
         explication de calcul sans un seul texte de loi promet autre chose que
         ce qu'il donne : c'est exactement le genre de bouton que le fondateur
         a signalé le 27/11.

      ⚖️ doit donc porter les textes du domaine `temps_travail` — celui qui
      porte le plafond de l'article 146 — et ⏱️ ne doit citer aucune source,
      parce que le repli sur le seuil de l'entreprise est une décision du
      produit, pas une règle de la loi. */
  await monter()
  const ligneHorsCadre = host.querySelector('.lj--hors-cadre')
  expect(ligneHorsCadre, 'le 10/12 est hors plafond').toBeTruthy()

  const [horloge, balance] = ligneHorsCadre.querySelectorAll('.lj-signe')
  await act(async () => balance.click())
  let dialogue = document.querySelector('[role="dialog"]')
  expect(dialogue, 'la balance ouvre un panneau').toBeTruthy()
  //  ⚠️ La date s'écrit comme dans la liste (« 10/12/2026 »), pas en ISO :
  //  le titre d'une fenêtre ouverte depuis une ligne doit redire cette ligne.
  expect(dialogue.textContent).toContain('La règle du 10/12/2026')
  expect(dialogue.textContent).toContain('art. 146')
  //  Le texte de loi vient de la fiche : sans lui, le panneau mentirait.
  expect(dialogue.textContent).toContain('Code du travail')
  expect(dialogue.textContent).toContain('Journée hors cadre légal')

  //  On ferme, puis on ouvre l'horloge de la MÊME ligne.
  await act(async () => dialogue.querySelector('.fm-fermer').click())
  expect(document.querySelector('[role="dialog"]')).toBeNull()

  await act(async () => horloge.click())
  dialogue = document.querySelector('[role="dialog"]')
  expect(dialogue.textContent).toContain('Le calcul du 10/12/2026')
  //  Le calcul se lit dans l'ordre où il se fait : le travaillé, puis le seuil.
  expect(dialogue.textContent).toContain('comparées au seuil de')
  //  ⏱️ ne cite pas la loi : la section des textes n'est pas rendue.
  expect(dialogue.querySelector('.pd-textes')).toBeNull()
})
