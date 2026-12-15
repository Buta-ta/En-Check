import { describe, expect, it, vi } from 'vitest'
import { calculerAttenteCommePaie } from '../../lib/calculAlerteHeuresPaie'
import { baremeHebdomadaire } from '../../lib/decompteHebdomadaire'
import { DOMAINE_HS, reglesPays } from '../../lib/conformiteTempsTravail'

const CONFIG = { enterprise_id: 'ENT', country_code: 'BJ', currency: 'XOF', hourly_divisor: 173.33, working_days_divisor: 22 }
const requete = () => {
  const q = { select: () => q, eq: () => q, in: () => q, gte: () => q, lte: () => q, order: () => q,
    maybeSingle: async () => ({ data: CONFIG, error: null }), single: async () => ({ data: CONFIG, error: null }),
    range: async () => ({ data: [CONFIG], error: null }) }
  return q
}
vi.mock('../../lib/db', () => ({ db: () => ({ from: requete, rpc: async () => ({ data: null, error: null }) }) }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: requete, rpc: async () => ({ data: null, error: null }) } }))
const { default: PayrollService } = await import('../payrollService')

const profil = { salary_type: 'monthly', base_salary: 173330 }
const settings = { include_overtime_in_payroll: true, hourly_divisor: 173.33 }
const taux = { taux: 10, nature: 'convention', source_reference: 'Convention', source_preuve: 'LU', article_cite: 'art. 66', date_effet: '2026-01-01' }
const baremePays = baremeHebdomadaire(reglesPays('BJ', DOMAINE_HS))
const employe = { id: 'E1', enterprise_id: 'ENT' }
const points = ['02','03','04','05','06'].flatMap((j) => [
  { employee_id: 'E1', check_type: 'in', check_time: `2026-03-${j}T07:00:00Z` },
  { employee_id: 'E1', check_type: 'out', check_time: `2026-03-${j}T12:00:00Z` },
])

async function comparer({ tauxActuel, historique, pointages = points }) {
  const donnees = PayrollService.getEmployeeEnCheckData(employe, pointages, [], {}, [], new Set(), new Map(), '2026-03-01', '2026-03-31', {
    countryCode: 'BJ', heuresContractuelles: 20, tauxHeuresComplementaires: tauxActuel, historiqueTauxHeuresComplementaires: historique,
  })
  const bulletin = await PayrollService.buildPayrollSlip({ employee: employe, profile: profil, settings, enCheckData: donnees, periodStart: '2026-03-01', periodEnd: '2026-03-31' })
  const calcul = calculerAttenteCommePaie({ joursPourLegal: donnees.joursPourLegal, baremePays, heuresContractuelles: 20, profil, settings, historique, taux: tauxActuel })
  expect(calcul.ok).toBe(true)
  expect(calcul.heuresEnAttente).toBe(bulletin.heures_complementaires?.heures_en_attente ?? 0)
  return calcul
}

describe('calcul partagé — comparaison avec un bulletin réel du moteur', () => {
  it('ne signale pas les heures que le taux recevable permet de valoriser', async () => {
    expect((await comparer({ tauxActuel: taux, historique: [taux] })).heuresEnAttente).toBe(0)
  })
  it('signale les heures en attente lorsqu’aucun taux ne les couvre', async () => {
    expect((await comparer({ tauxActuel: null, historique: [] })).heuresEnAttente).toBe(5)
  })
  it('respecte une entrée en vigueur au cours de la semaine', async () => {
    const auMilieu = { ...taux, date_effet: '2026-03-06' }
    const pointages = points.map((p) => p.check_type === 'out' ? { ...p, check_time: p.check_time.replace('T12:', 'T13:') } : p)
    const calcul = await comparer({ tauxActuel: auMilieu, historique: [auMilieu], pointages })
    expect(calcul.heuresEnAttente).toBe(4)
  })
  it('ne transforme pas une source, un contrat ou un régime inconnus en zéro', () => {
    const valide = { joursPourLegal: [], baremePays, heuresContractuelles: 20, profil, settings, historique: [], taux: null }
    for (const modifications of [
      { joursPourLegal: null }, { historique: null }, { heuresContractuelles: null }, { baremePays: null },
      { profil: { salary_type: 'inconnu', hourly_rate: 1000 } }, { settings: { include_overtime_in_payroll: false } },
      { joursPourLegal: [{ dateStr: 'erreur', totalSeconds: 3600 }] },
      { joursPourLegal: [{ dateStr: '2026-02-30', totalSeconds: 3600 }] },
      { joursPourLegal: [{ dateStr: '2026-02-20', totalSeconds: null }] },
      { historique: [{ date_effet: '2026-02-30' }] },
    ]) {
      expect(calculerAttenteCommePaie({ ...valide, ...modifications })).toMatchObject({ ok: false, heuresEnAttente: null })
    }
  })
})
