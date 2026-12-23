// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 193 — LA LIGNE ARRIVE-T-ELLE JUSQU'AU PAPIER ?
// ═══════════════════════════════════════════════════════════════════════════
//  Le round 192 a écrit la ligne dans `earnings` et l'a ajoutée au brut. Trois
//  chemins la lisent ensuite : l'aperçu de l'écran, l'export, et le PDF.
//
//  ⚠️ POURQUOI CE FICHIER EXISTE ALORS QUE LE PRÉCÉDENT SUFFISAIT PRESQUE.
//     Un test qui s'arrête à `earnings` prouve le calcul, pas l'AFFICHAGE. Un
//     filtre sur les codes connus, ajouté dans six mois, laisserait passer
//     tous les tests et ferait disparaître la ligne du bulletin remis au
//     salarié. On va donc jusqu'au document.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it, vi } from 'vitest'

const ecrits = []
vi.mock('jspdf', () => ({
  default: class {
    constructor() {
      this.internal = { pageSize: { getWidth: () => 210, getHeight: () => 297 } }
    }
    setFontSize() {} setFont() {} setTextColor() {} setDrawColor() {}
    setFillColor() {} setLineWidth() {} setLineDash() {}
    rect() {} line() {} roundedRect() {} splitTextToSize(t) { return [String(t)] }
    addPage() {} addImage() {} save() {} output() { return 'pdf' }
    getNumberOfPages() { return 1 }
    setPage() {}
    text(t) { ecrits.push(String(t)) }
  },
}))

vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }) }))
vi.mock('../../lib/supabase', () => ({ supabase: {} }))

const { default: PayrollService } = await import('../payrollService')

const BULLETIN = {
  employee: { first_name: 'Awa', last_name: 'D.', matricule: 'EN-1', enterprise_id: 'ENT' },
  profile: { salary_type: 'monthly' },
  periodStart: '2026-03-01',
  periodEnd: '2026-03-31',
  grossSalary: 268245,
  netSalary: 250000,
  totalDeductions: 0,
  earnings: [
    { code: 'base_salary', label: 'Salaire de base', amount: 259995, source: 'profile' },
    {
      code: 'heures_complementaires',
      label: 'Heures complémentaires — 5 h × 1500 XOF (× +10 %)',
      amount: 8250,
      hours: 5,
      rate: 10,
      source: 'encheck',
    },
  ],
  deductions: [],
  details: { enterprise_data: { country_code: 'BJ', currency: 'XOF' } },
}

const REGLAGES = { currency: 'XOF', hourly_divisor: 173.33 }

describe('1. 🔴 La ligne des heures complémentaires est IMPRIMÉE', () => {
  it('son libellé figure dans le document', async () => {
    ecrits.length = 0
    await PayrollService.generatePayrollSlipPDF(
      BULLETIN, REGLAGES, 'Usine Sokale', '2026-03-01', '2026-03-31',
      { country_code: 'BJ', currency: 'XOF' },
    )
    const tout = ecrits.join(' | ')
    expect(tout).toContain('Heures complémentaires')
  })

  it('⚠️ son montant aussi — une ligne sans montant ne sert à rien', async () => {
    ecrits.length = 0
    await PayrollService.generatePayrollSlipPDF(
      BULLETIN, REGLAGES, 'Usine Sokale', '2026-03-01', '2026-03-31',
      { country_code: 'BJ', currency: 'XOF' },
    )
    const tout = ecrits.join(' | ')
    //  `formatMoney` rend « 8 250 FCFA » ; on cherche le nombre, pas le format.
    expect(tout).toMatch(/8\s?250/)
  })

  it('la ligne de base est toujours là : on n’a rien écrasé', async () => {
    ecrits.length = 0
    await PayrollService.generatePayrollSlipPDF(
      BULLETIN, REGLAGES, 'Usine Sokale', '2026-03-01', '2026-03-31',
      { country_code: 'BJ', currency: 'XOF' },
    )
    expect(ecrits.join(' | ')).toContain('Salaire de base')
  })
})

describe('2. Un bulletin SANS heures complémentaires n’en imprime pas', () => {
  it('aucune mention parasite', async () => {
    ecrits.length = 0
    await PayrollService.generatePayrollSlipPDF(
      { ...BULLETIN, earnings: [BULLETIN.earnings[0]] },
      REGLAGES, 'Usine Sokale', '2026-03-01', '2026-03-31',
      { country_code: 'BJ', currency: 'XOF' },
    )
    expect(ecrits.join(' | ')).not.toContain('Heures complémentaires')
  })
})

describe('Message fiscal sur le document', () => {
  it('retire la formulation générique et le titre provisoire du PDF', async () => {
    ecrits.length = 0
    await PayrollService.generatePayrollSlipPDF(
      { ...BULLETIN, impot_a_verifier: true, avertissement: '⚠️ Les règles d’impôt du pays « Bénin » n’ont pas été vérifiées avec un bulletin réel.' },
      REGLAGES, 'Usine Sokale', '2026-03-01', '2026-03-31', { country_code: 'BJ', currency: 'XOF' },
    )
    expect(ecrits.join(' | ')).toContain('BULLETIN DE PAIE')
    expect(ecrits.join(' | ')).not.toContain('BULLETIN PROVISOIRE')
    expect(ecrits.join(' | ')).not.toContain('bulletin réel')
  })
  it('conserve les autres avertissements spécifiques', async () => {
    ecrits.length = 0
    await PayrollService.generatePayrollSlipPDF(
      { ...BULLETIN, impot_a_verifier: true, avertissement: 'Calcul fiscal incomplet : profil à vérifier.' },
      REGLAGES, 'Usine Sokale', '2026-03-01', '2026-03-31', { country_code: 'BJ', currency: 'XOF' },
    )
    expect(ecrits.join(' | ')).toContain('Calcul fiscal incomplet')
  })
})
