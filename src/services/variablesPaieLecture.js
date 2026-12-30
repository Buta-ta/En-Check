import { db } from '../lib/db'
import PayrollService from './payrollService'
import { lireSourcePaie } from './lectureSourcePaie'

/** Comparaison indicative avec les bulletins vivants lisibles, période exacte. */
export async function lireBulletinsComparaison(enterpriseId, debut, fin) {
  if (!enterpriseId || !debut || !fin || debut > fin) throw new Error('Période invalide')
  return lireSourcePaie({ enterpriseId, construireRequete: () => db().from('employee_payslips')
    .select('id, enterprise_id, employee_id, period_start, period_end, worked_days, overtime_hours, absence_days, total_earnings, gross_salary, total_deductions, net_salary, employee_contributions, employer_contributions, income_tax', { count: 'exact' })
    .eq('enterprise_id', enterpriseId).eq('period_start', debut).eq('period_end', fin)
    .eq('est_vivant', true).eq('is_deleted', false).order('id') })
}

/** Lecture de la période exacte, sans réécrire ni convertir les anciens imports. */
export async function lireVariablesPeriode(enterpriseId, debut, fin) {
  if (!enterpriseId || !debut || !fin || debut > fin) throw new Error('Période invalide')
  const ponctuels = table => lireSourcePaie({ enterpriseId, construireRequete: () => db().from(table)
    .select('id, enterprise_id, employee_id, period_start, period_end, name, amount, reason', { count: 'exact' })
    .eq('enterprise_id', enterpriseId).eq('period_start', debut).eq('period_end', fin).order('id') })
  const [primes, retenues, imports] = await Promise.all([
    ponctuels('payroll_bonuses'), ponctuels('payroll_deductions'),
    PayrollService.getPayrollImportRows(enterpriseId, debut, fin, { strict: true }),
  ])
  return {
    ponctuels: [...primes.map(v => ({ ...v, nature: 'Prime' })), ...retenues.map(v => ({ ...v, nature: 'Retenue' }))],
    imports,
  }
}
