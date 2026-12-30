import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  overtimePeriod,
  overtimeEmployees,
  overtimeChart,
  csvCell,
  loadOvertimeRows,
  overtimeWorkedSeconds,
  doitSuspendreCalculSansPlanning,
} from '../../utils/overtimePresentation'
import OvertimeDashboard from '../../components/OvertimeDashboard'
import { culturalMotifForPath } from '../../components/culturalMotif'

const row = (id, dateStr, worked, overtime) => ({
  employee: { id, first_name: 'Amina', last_name: id },
  dateStr,
  totalSecondes: worked,
  overtime: {
    totalOvertimeSeconds: overtime,
    contractualSeconds: 28800,
    overtimeSeconds: overtime,
    rateApplied: 25,
  },
})
const rows = [
  row('a', '2026-10-01', 32400, 3600),
  row('a', '2026-10-08', 36000, 7200),
  row('b', '2026-10-08', 28800, 0),
]
describe('overtime periods and real-data presentation', () => {
  it('refuse de traiter une exception retirée comme un seuil contractuel zéro', () => {
    expect(doitSuspendreCalculSansPlanning({
      overtime: {
        thresholdSource: 'employee_non_work_day',
        contractualSeconds: 0,
        appliedSchedule: { custom_work_days: [], exception_date_etat: 'retire' },
      },
      employeeSchedule: { use_custom_hours: true, custom_work_days: [], exception_date_etat: 'retire' },
      employee: { enterprises: { module_planning: true } },
      exceptionJour: { etat: 'retire', statut: 'present' },
    })).toBe(true)
  })

  it('ne confond pas un repos explicitement déclaré avec un planning retiré', () => {
    expect(doitSuspendreCalculSansPlanning({
      overtime: { thresholdSource: 'employee_non_work_day', contractualSeconds: 0 },
      employeeSchedule: { use_custom_hours: true, custom_work_days: [] },
      employee: { enterprises: { module_planning: true } },
      exceptionJour: { etat: 'repos', statut: 'present' },
    })).toBe(false)
  })
  it('keeps the daily date', () =>
    expect(overtimePeriod('2026-10-23')).toEqual(['2026-10-23']))
  it('uses Monday through Sunday across years', () =>
    expect(overtimePeriod('2027-01-01', 'weekly')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]))
  it('includes leap day and every last day of month', () => {
    expect(overtimePeriod('2024-02-18', 'monthly')).toHaveLength(29)
    expect(overtimePeriod('2026-02-18', 'monthly')).toHaveLength(28)
    expect(overtimePeriod('2026-10-23', 'monthly').at(-1)).toBe('2026-10-31')
  })
  it('rejects an empty date', () => expect(overtimePeriod('')).toEqual([]))
  it('aggregates employees without duplicating headcount or losing daily rates', () => {
    const data = overtimeEmployees(rows)
    expect(data).toHaveLength(2)
    expect(data[0].worked).toBe(68400)
    expect(data[0].overtime).toBe(10800)
    expect(data[0].days).toHaveLength(2)
  })
  it('monthly chart accounts for every overtime second', () => {
    const chart = overtimeChart(
      rows,
      overtimePeriod('2026-10-23', 'monthly'),
      'monthly',
    )
    expect(chart).toHaveLength(5)
    expect(chart[0].seconds).toBe(3600)
    expect(chart[1].seconds).toBe(7200)
    expect(chart.reduce((n, r) => n + r.seconds, 0)).toBe(10800)
  })
  it('weekly chart preserves zero days', () => {
    const chart = overtimeChart(
      rows,
      overtimePeriod('2026-10-08', 'weekly'),
      'weekly',
    )
    expect(chart).toHaveLength(7)
    expect(chart.reduce((n, r) => n + r.seconds, 0)).toBe(7200)
  })
  it('daily chart excludes employees without overtime', () =>
    expect(overtimeChart(rows, [], 'daily')).toHaveLength(1))
  it('CSV escapes separators, quotes, newlines and spreadsheet formulas', () => {
    expect(csvCell('A,"B"\nC')).toBe('"A,""B""\nC"')
    expect(csvCell('=1+1')).toBe('"\'=1+1"')
  })
  it('loads all pages beyond the provider row cap', async () => {
    const query = {
      range: vi
        .fn()
        .mockResolvedValueOnce({ data: Array(500).fill({ id: 1 }) })
        .mockResolvedValueOnce({ data: [{ id: 2 }] }),
    }
    expect(await loadOvertimeRows(query)).toHaveLength(501)
    expect(query.range).toHaveBeenLastCalledWith(500, 999)
  })
  it('never presents partial results after an API error', async () => {
    const query = {
      range: vi
        .fn()
        .mockResolvedValueOnce({ data: Array(500).fill({}) })
        .mockResolvedValueOnce({ error: new Error('offline') }),
    }
    await expect(loadOvertimeRows(query)).rejects.toThrow('offline')
  })
  it('shares aso-oke with the assistant and ignores similar prefixes', () => {
    expect(culturalMotifForPath('/heures-supplementaires?date=2026')).toBe(
      'aso-oke',
    )
    expect(culturalMotifForPath('/heures-supplementaires-other')).toBe('kente')
  })
})
const props = {
  rows,
  dates: overtimePeriod('2026-10-23', 'monthly'),
  mode: 'monthly',
  selectedDate: '2026-10-23',
  enterprises: [],
  enterpriseId: 'all',
  isSuperAdmin: true,
  canEdit: true,
}
it('montre le lien vers la semaine en vue semaine/mois, mais pas en vue jour', () => {
  for (const mode of ['weekly', 'monthly']) {
    const html = renderToStaticMarkup(<OvertimeDashboard {...props} mode={mode} />)
    expect(html).toContain('Voir la semaine de cet employé')
  }
  const daily = renderToStaticMarkup(<OvertimeDashboard {...props} mode="daily" />)
  expect(daily).not.toContain('Voir la semaine de cet employé')
})
it('renders a real summary and collapsed daily detail, not demo numbers', () => {
  const html = renderToStaticMarkup(<OvertimeDashboard {...props} />)
  expect(html).toContain('Heures travaillées')
  expect(html).toContain('aria-pressed="true">Mois')
  /*  ⚠️ « Seuil applicable » est devenu « Seuil » le 13/12/2026.
   *
   *     La ligne de jour tient quatre chiffres sur une seule rangée ; le mot
   *     entier y prenait la place du chiffre. Il n'est pas perdu pour autant :
   *     la modale de l'horloge écrit « Seuil applicable » en toutes lettres,
   *     et c'est là qu'on va lire ce que le mot veut dire. */
  expect(html).toContain('>Seuil<')
  expect(html).not.toContain('1 248')
  expect(html).not.toContain(' open=')
  expect(html).toContain('Voir les taux et les jours')
})
it('hides stale metrics and details while loading or on error', () => {
  for (const state of [{ loading: true }, { error: 'Impossible de charger' }]) {
    const html = renderToStaticMarkup(
      <OvertimeDashboard {...props} {...state} />,
    )
    expect(html).not.toContain('Amina')
    expect(html).not.toContain('ot-stats')
    /*  ⚠️ L'ASSERTION `disabled=""` EST SORTIE D'ICI (13/12/2026), PAS
        SUPPRIMÉE. Elle visait le bouton « Exporter CSV », qui vivait dans ce
        composant. Le bouton est passé dans le bento d'en-tête, et c'est donc
        la tuile du bento qui porte le `disabled` — elle se vérifie dans la
        page, pas ici. Le reste de l'assertion (les chiffres périmés partent)
        est inchangé : c'est la seule partie qui appartenait vraiment à ce
        composant. */
  }
})
it('distingue un contingent connu d’un contingent inconnu et garde ses deux commandes visibles', () => {
  const employes = [
    { id: 'chacha', first_name: 'Chacha', last_name: 'Biyokila', contract_type: 'CDI', hire_date: '2026-01-01' },
    { id: 'emma', first_name: 'Emma', last_name: 'Bayle', contract_type: null, hire_date: null },
  ]
  const html = renderToStaticMarkup(<OvertimeDashboard
    {...props}
    dureesAnnuelles={{
      chacha: {
        complet: true, heuresSupplementairesAnneeEstimees: 230.75,
        contingentAnnuelHeures: 240, depassementContingentHeures: 0,
        approcheContingent: true,
      },
      emma: {
        complet: true, heuresSupplementairesAnneeEstimees: 175.3,
        contingentAnnuelHeures: null, depassementContingentHeures: null,
        approcheContingent: false,
      },
    }}
    employesAvecPeriode={employes}
  />)
  const texte = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
  expect(texte).toContain('230,75 h estimées / 240 h de contingent')
  expect(texte).toContain('Approche du seuil')
  expect(texte).toContain('175,3 h estimées / Contingent inconnu')
  expect(texte).toContain('Renseignez la date d’embauche et le type de contrat.')
  expect(texte).not.toContain('/ 0 h')
  expect(texte).not.toContain('Dépassement estimé')
  expect(html.match(/aria-label="Expliquer le calcul annuel pour/g)).toHaveLength(2)
  expect(html.match(/aria-label="Expliquer le droit au contingent annuel pour/g)).toHaveLength(2)
  const debutCarte = html.indexOf('aria-label="Contingent annuel à vérifier"')
  const finCarte = html.indexOf('</section>', debutCarte)
  const carte = html.slice(debutCarte, finCarte)
  expect(carte.match(/width="19" height="19"/g)).toHaveLength(4)
})

it('uses explicit zero-data and no-overtime messages', () => {
  const html = renderToStaticMarkup(<OvertimeDashboard {...props} rows={[]} />)
  expect(html).toContain('Aucun pointage clôturé')
  expect(html).toContain('Aucune heure supplémentaire')
})

it('ignores open and overlong shifts, handles multiple completed sessions', () => {
  const att = (type, time) => ({ check_type: type, check_time: time })
  expect(
    overtimeWorkedSeconds([att('in', '2026-10-23T08:00:00Z')], '2026-10-23'),
  ).toBe(0)
  //  ⚠️ CE NOMBRE A CHANGÉ, ET C'EST VOULU — 18 h de travail ne sont plus
  //     « une anomalie à jeter ».
  //
  //     Le test verrouillait un plafond de 16 h codé en dur. Sur les vraies
  //     données (En-Nous, 10/12/2026), Hippo BIYOKILA a pointé 16 h 53 : sa
  //     entrée de 07:51 et sa sortie de 00:44 le lendemain. Le plafond de 16 h
  //     jetait cette journée, et l'écran ne l'affichait pas du tout — ni à
  //     zéro, ni en erreur, absente.
  //
  //     La borne est passée à 18 h : assez pour une vraie journée longue,
  //     trop courte pour qu'une entrée oubliée avale la suivante. Le danger
  //     qu'on veut écarter, c'est le pointage fantôme qui court sur trois
  //     jours, pas la journée de 17 h. Le cas « 42 h plus tard » est testé
  //     dans `src/utils/__tests__/overtimeJourneeReelle.test.js`.
  expect(
    overtimeWorkedSeconds(
      [att('in', '2026-10-23T01:00:00Z'), att('out', '2026-10-23T19:00:00Z')],
      '2026-10-23',
    ),
  ).toBe(18 * 3600)
  expect(
    overtimeWorkedSeconds(
      [
        att('in', '2026-10-23T08:00:00Z'),
        att('out', '2026-10-23T12:00:00Z'),
        att('in', '2026-10-23T13:00:00Z'),
        att('out', '2026-10-23T17:00:00Z'),
      ],
      '2026-10-23',
    ),
  ).toBe(28800)
})
