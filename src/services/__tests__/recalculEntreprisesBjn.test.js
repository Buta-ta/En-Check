import { describe, expect, it, vi } from 'vitest'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 179 — LE RECALCUL DES ENTREPRISES BÉNINOISES, TOUTES PÉRIODES
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CE QUI EST TESTÉ ICI N'EST PAS LE CALCUL DE LA PAIE (déjà couvert) :
//     c'est le PÉRIMÈTRE et la FIDÉLITÉ de la rectification.

const etat = { entreprises: [], bulletins: [], erreurPeriodes: null }

vi.mock('../../lib/db', () => ({ db: () => {
  const api = {
    from: (table) => {
      const filtre = { table, ids: [], periodes: null }
      const chaine = {
        select: () => chaine,
        in: (col, ids) => { filtre.ids = ids; return chaine },
        eq: (col, val) => { (filtre.eq = filtre.eq || []).push([col, val]); return chaine },
        or: () => chaine,
        gte: () => chaine,
        lte: () => chaine,
        order: () => chaine,
        maybeSingle: async () => ({ data: null }),
        then: (resolve) => {
          if (table === 'enterprises') return resolve({ data: etat.entreprises, error: null })
          if (etat.erreurPeriodes) return resolve({ data: null, error: { message: etat.erreurPeriodes } })
          const periode = (filtre.eq || []).find(([c]) => c === 'period_start')?.[1]
          const fin = (filtre.eq || []).find(([c]) => c === 'period_end')?.[1]
          let rows = etat.bulletins
          if (filtre.ids.length) rows = rows.filter((r) => filtre.ids.includes(r.enterprise_id))
          if (periode) rows = rows.filter((r) => r.period_start === periode)
          if (fin) rows = rows.filter((r) => r.period_end === fin)
          return resolve({ data: rows, error: null })
        },
      }
      return chaine
    },
  }
  return api
} }))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../payrollService', () => ({ default: {} }))
vi.mock('../rectificationBulletins', () => ({ rectifierBulletin: vi.fn() }))

const { lirePeriodesRemises, construireChampsRectification, appliquerRecalculEntreprises } =
  await import('../recalculEntreprisesBjn')

describe('les périodes : ce qui a RÉELLEMENT été remis', () => {
  it('dédoublonne : 40 salariés sur un mois = UNE période, pas 40', async () => {
    //  ⚠️ Sans dédoublonnage, la même période serait recalculée 40 fois — et
    //     le premier passage créerait déjà les rectifications du second.
    etat.bulletins = Array.from({ length: 40 }, (_, i) => ({
      enterprise_id: 'e1', employee_id: `emp${i}`,
      period_start: '2026-01-01', period_end: '2026-01-31',
      est_vivant: true, gross_salary: 100000, net_salary: 90000,
    }))
    etat.erreurPeriodes = null
    const m = await lirePeriodesRemises(['e1'])
    expect(m.get('e1')).toHaveLength(1)
    expect(m.get('e1')[0]).toEqual({ debut: '2026-01-01', fin: '2026-01-31' })
  })

  it('garde plusieurs périodes et les trie chronologiquement', async () => {
    etat.bulletins = [
      { enterprise_id: 'e1', period_start: '2026-03-01', period_end: '2026-03-31', est_vivant: true },
      { enterprise_id: 'e1', period_start: '2026-01-01', period_end: '2026-01-31', est_vivant: true },
      { enterprise_id: 'e1', period_start: '2026-02-01', period_end: '2026-02-28', est_vivant: true },
    ]
    etat.erreurPeriodes = null
    const m = await lirePeriodesRemises(['e1'])
    expect(m.get('e1').map((p) => p.debut)).toEqual(['2026-01-01', '2026-02-01', '2026-03-01'])
  })

  it('⚠️ une lecture en échec LÈVE, elle ne rend pas une liste vide', async () => {
    //  Une liste vide dirait « aucune période à recalculer », ce qui est faux
    //  et rassurant. C'est le pire des deux mensonges.
    etat.erreurPeriodes = 'permission denied'
    await expect(lirePeriodesRemises(['e1'])).rejects.toThrow(/Périodes illisibles/)
    etat.erreurPeriodes = null
  })

  it('sans entreprise, aucune requête', async () => {
    expect((await lirePeriodesRemises([])).size).toBe(0)
  })
})

describe('⚠️ une rectification ne doit RIEN perdre', () => {
  const ligne = {
    slipRecalcule: {
      grossSalary: 104000, netSalary: 93800, totalEarnings: 104000, totalDeductions: 10200,
      employerCost: 120000,
      earnings: [
        { code: 'base_salary', amount: 100000, source: 'profile' },
        { code: 'overtime_legal_palier1', amount: 4000, source: 'encheck' },
      ],
      deductions: [{ code: 'cnps', amount: 10200 }],
      taxation: { taxableIncome: 104000, tax: { totalTax: 0 }, contributions: { totalEmployee: 10200, totalEmployer: 16000 } },
      profile: { salary_type: 'monthly', base_salary: 100000 },
      sources: {
        encheck: {
          workedDays: 22, totalWorkedMinutes: 12000, totalOvertimeAllMinutes: 300, absencesDays: 0,
          remunerationLegale: {
            bareme: { seuilHebdo: 40, tauxPalier1: 12, tauxPalier2: 35, source: 'pays', article: 'art. 147' },
            heuresSupp: 5, heuresDejaPayees: 0, parSemaine: [{ lundi: '2026-03-02', heuresSupp: 5 }],
          },
        },
      },
    },
    avant: { brut: 100000, net: 90000 }, apres: { brut: 104000, net: 93800 },
  }

  const original = {
    currency: 'XOF',
    details: {
      settings_snapshot: { company_header: 'ACME', legal_mention: 'Mention légale' },
      enterprise_name: 'ACME SARL',
      enterprise_data: { name: 'ACME SARL', country_code: 'BJ' },
      employee_extra: { cnps_number: '123' },
    },
  }

  const champs = construireChampsRectification(ligne, { original, enterprise: { name: 'ACME SARL' } })

  it('⚠️ les métadonnées de l’original sont reprises, pas perdues', () => {
    //  Un bulletin rectificatif sans en-tête ni mention légale n'est pas
    //  « moins détaillé » : c'est un document faux.
    expect(champs.details.settings_snapshot.company_header).toBe('ACME')
    expect(champs.details.legal_mention ?? champs.details.settings_snapshot.legal_mention).toBe('Mention légale')
    expect(champs.details.enterprise_name).toBe('ACME SARL')
    expect(champs.details.employee_extra.cnps_number).toBe('123')
    expect(champs.currency).toBe('XOF')
  })

  it('les montants recalculés sont bien ceux écrits', () => {
    expect(champs.gross_salary).toBe(104000)
    expect(champs.net_salary).toBe(93800)
    expect(champs.overtime_amount).toBe(4000)
  })

  it('⚠️ la rectification n’est PAS marquée envoyée', () => {
    //  Elle n'a pas été remise. La dater de l'envoi de l'original ferait croire
    //  que le salarié l'a reçue le même jour.
    expect(champs.status).toBe('draft')
    expect(champs.sent_at).toBeNull()
    expect(champs.sent_by).toBeNull()
  })

  it('⚠️ elle ne recopie ni le numéro ni la date de l’original', () => {
    expect(champs.slip_number).toBeUndefined()
    expect(champs.id).toBeUndefined()
    expect(champs.created_at).toBeUndefined()
  })

  it('la trace du recalcul est écrite dans le document', () => {
    expect(champs.details.recalcul.bareme.tauxPalier1).toBe(12)
    expect(champs.details.recalcul.article).toContain('147')
    expect(champs.details.recalcul.heuresSupp).toBe(5)
  })
})

describe('⚠️ appliquerRefuse sans confirmation explicite', () => {
  it('sans `confirmer`, rien n’est écrit — pas même les hausses', async () => {
    await expect(appliquerRecalculEntreprises({ lignes: [], confirmer: false }))
      .rejects.toThrow(/confirmation explicite/)
  })
})

describe('⚠️ la rectification part de l’ORIGINAL COMPLET, pas d’un vide', () => {
  it('la requête lit currency et details', async () => {
    const src = (await import('node:fs')).readFileSync(
      new URL('../recalculEntreprisesBjn.js', import.meta.url), 'utf8',
    )
    //  ⚠️ Sans `details`, l'en-tête et les signatures seraient perdus. Le
    //     document serait faux, pas seulement incomplet.
    expect(src).toMatch(/\.select\([^)]*currency[^)]*details/)
  })

  it('chaque ligne transporte l’original entier', async () => {
    const src = (await import('node:fs')).readFileSync(
      new URL('../recalculEntreprisesBjn.js', import.meta.url), 'utf8',
    )
    expect(src).toContain('originalComplet: original')
  })
})
