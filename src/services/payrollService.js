// src/services/payrollService.js
import { db } from '../lib/db'
import FeatureService from './featureService'
import {
  baremeHebdomadaire,
  calculerRemunerationLegale,
  controlerSemaines,
} from '../lib/decompteHebdomadaire'
import { lundiDe } from './plafondHebdomadaire'
import { reglesPays, DOMAINE_HS } from '../lib/conformiteTempsTravail'
import HolidayService from './holidayService'
import TaxationService from './taxationService'
import CurrencyService from './currencyService'
import { ecrireReglesFiscales } from './reglesFiscalesEcriture'
import { minutesDepuisMinuit } from '../utils/timezoneUtils'
import { minutesTravailleesParJour } from './minuteJournee'
import { lireSourcePaie } from './lectureSourcePaie'
import { decouperLeMois, etatDeCloture } from '../lib/rappelCloturePaie'
//  ⚖️ ROUND 192 — LE TAUX DES HEURES COMPLÉMENTAIRES ENTRE ENFIN DANS LE BULLETIN.
//  ⚠️ La valorisation vit dans un module pur : elle se prouve sans paie, sans
//     base et sans React. C'est la seule façon de vérifier qu'un taux sans
//     preuve ne produit pas un franc.
import {
  valoriserHeuresComplementaires,
  ligneBulletinHeuresComplementaires,
  valoriserSemaineParSemaine,
  lignesBulletinHeuresComplementaires,
  verifierTauxPayable,
} from '../lib/valorisationHeuresComplementaires'
import { lignesAttenteHeuresComplementaires } from '../lib/detteEnAttente'
/*  ⚖️ LE PLANCHER LÉGAL DANS LA PAIE (13/12/2026).
    ⚠️ `calculateOvertimePay` lisait `overtimeSettings?.rate_normal ?? 25` —
       c'est-à-dire le taux STOCKÉ, quel qu'il soit. Un réglage à 10 % refusé
       à la saisie continuait donc d'être payé à 10 % : c'est la moitié du
       défaut signalé (« tu l'appliques quand même »). Les taux passent
       maintenant par le même module que l'écran et le moteur d'heures sup. */
import { reglagesEffectifsPourPays } from '../lib/conformiteMajorations'
//  🚧 ROUND 185 — le plafond journalier n'est PAS recalculé ici : il vient du
//  moteur (`featureService.calculateOvertimeForEmployeeDay`), qui lit le pays.
//  Une seule règle, un seul endroit — c'est la leçon du round 184.
import jsPDF from 'jspdf'
import { texteImprimable } from '../utils/textePdf'
import 'jspdf-autotable'
import { provenanceBulletin } from '../lib/provenanceBulletin'
import { appliquerCorrectionsTemps } from '../lib/variablesPaieTemps'

class PayrollService {
  static getDefaultPayrollSettings() {
    return {
      // ⚠️ PAS de devise par défaut : elle se déduit de l'entreprise.
      // Inventer 'XAF' faisait produire des bulletins en francs CFA BEAC
      // à des entreprises de la zone XOF. Voir CurrencyService.
      currency: null,
      salary_period: 'monthly',
      working_days_divisor: 22,
      hourly_divisor: 173.33,

      use_attendance_data: true,
      use_overtime_data: true,
      use_absence_data: true,
      use_late_data: false,
      use_holiday_work_data: true,
      use_imported_variables: true,

      deduct_absence: true,
      deduct_late: false,
      include_overtime_in_payroll: true,

      absence_deduction_mode: 'daily',
      late_deduction_mode: 'none',

      company_header: '',
      company_footer: '',

      signature_name: '',
      signature_image: '',

      signatory1_name: '',
      signatory1_title: '',
      signatory1_signature: '',
      signatory2_name: '',
      signatory2_title: '',
      signatory2_signature: '',
      company_stamp: '',

      company_rccm: '',
      company_nif: '',
      company_cnps_number: '',
      company_collective_agreement: '',
      legal_mention:
        'Ce bulletin de paie doit être conservé sans limitation de durée. Il peut servir de justificatif pour faire valoir vos droits.',

      leave_days_per_month: 1.75,
      annual_leave_cap: 30,
      company_social_label: '',
      hide_social_label: false,

      custom_tax_rules: {},
    }
  }

  static async getPayrollSettings(enterpriseId) {
    try {
      const { data, error } = await db()
        .from('payroll_settings')
        .select('*')
        .eq('enterprise_id', enterpriseId)
        .maybeSingle()

      if (!data && !error) return this.getDefaultPayrollSettings()

      if (error) throw error
      return { ...this.getDefaultPayrollSettings(), ...data }
    } catch (err) {
      console.error('Erreur récupération paramètres paie:', err)
      throw err
    }
  }

  static async savePayrollSettings(enterpriseId, settings) {
    try {
      const { data: existing, error: lookupError } = await db()
        .from('payroll_settings')
        .select('id')
        .eq('enterprise_id', enterpriseId)
        .maybeSingle()

      if (lookupError) throw lookupError

      const payload = {
        enterprise_id: enterpriseId,
        currency: CurrencyService.resolveCurrency({ settings }) || null,
        salary_period: settings.salary_period || 'monthly',
        working_days_divisor: parseFloat(settings.working_days_divisor) || 22,
        hourly_divisor: parseFloat(settings.hourly_divisor) || 173.33,

        use_attendance_data: settings.use_attendance_data ?? true,
        use_overtime_data: settings.use_overtime_data ?? true,
        use_absence_data: settings.use_absence_data ?? true,
        use_late_data: settings.use_late_data ?? false,
        use_holiday_work_data: settings.use_holiday_work_data ?? true,
        use_imported_variables: settings.use_imported_variables ?? true,

        deduct_absence: settings.deduct_absence ?? true,
        deduct_late: settings.deduct_late ?? false,
        include_overtime_in_payroll: settings.include_overtime_in_payroll ?? true,

        absence_deduction_mode: settings.absence_deduction_mode || 'daily',
        late_deduction_mode: settings.late_deduction_mode || 'none',

        company_header: settings.company_header || '',
        company_footer: settings.company_footer || '',

        signature_name: settings.signature_name || settings.signatory1_name || '',
        signature_image: settings.signature_image || settings.signatory1_signature || '',

        signatory1_name: settings.signatory1_name || '',
        signatory1_title: settings.signatory1_title || '',
        signatory1_signature: settings.signatory1_signature || '',
        signatory2_name: settings.signatory2_name || '',
        signatory2_title: settings.signatory2_title || '',
        signatory2_signature: settings.signatory2_signature || '',
        company_stamp: settings.company_stamp || '',

        company_rccm: settings.company_rccm || '',
        company_nif: settings.company_nif || '',
        company_cnps_number: settings.company_cnps_number || '',
        company_collective_agreement: settings.company_collective_agreement || '',
        legal_mention:
          settings.legal_mention ||
          'Ce bulletin de paie doit être conservé sans limitation de durée.',

        leave_days_per_month: parseFloat(settings.leave_days_per_month) || 1.75,
        annual_leave_cap: parseInt(settings.annual_leave_cap) || 30,

        company_social_label: settings.company_social_label || '',
        hide_social_label: settings.hide_social_label ?? false,

        // ⚠️ PAS de `custom_tax_rules` ici — volontairement.
        //   Cette colonne appartient au module fiscalité : la page « Règles
        //   fiscales » la réécrit EN ENTIER depuis son propre état. La
        //   recopier depuis `settings` reviendrait à écraser les règles d'un
        //   pays chargées dans un autre onglet avec un état lu avant — les
        //   4 entreprises de production ont toutes des règles non vides,
        //   l'écrasement est donc une perte de données réelle.
        //   → un seul rédacteur : PayrollService.saveCustomTaxRules()
        updated_at: new Date().toISOString(),
      }

      if (existing) {
        const { error } = await db()
          .from('payroll_settings')
          .update(payload)
          .eq('enterprise_id', enterpriseId)
        if (error) throw error
      } else {
        const { error } = await db()
          .from('payroll_settings')
          .insert({ ...payload, created_at: new Date().toISOString() })
        if (error) throw error
      }

      return true
    } catch (err) {
      console.error('Erreur sauvegarde paramètres paie:', err)
      return false
    }
  }


  /**
   * Le SEUL chemin d'écriture de `payroll_settings.custom_tax_rules`.
   *
   * Avant, trois endroits écrivaient cette colonne : cette page-ci (57
   * colonnes d'un coup, depuis un état parfois périmé), la page
   * Configuration fiscale (3 colonnes) et TaxationService. Trois
   * rédacteurs sur la même colonne, c'est une perte de données qui
   * attend son tour. Il n'en reste qu'un, et il n'écrit que sa colonne.
   */
  static async saveCustomTaxRules(enterpriseId, rules, expectedRules) {
    if (!enterpriseId) return false
    try {
      return await ecrireReglesFiscales(enterpriseId, rules, expectedRules)
    } catch (err) {
      console.error('Erreur sauvegarde règles fiscales:', err)
      throw err
    }
  }

  static getSocialLabel(settings) {
  if (settings?.hide_social_label) return ''
  return settings?.company_social_label?.trim() || 'Organisme social'
}

  static async getEmployeePayrollProfiles(enterpriseId) {
    try {
      const { data, error } = await db()
        .from('employee_payroll_profiles')
        .select(`
          *,
          employees (
            id, first_name, last_name, matricule,
            department, position, is_active, photo_url
          )
        `)
        .eq('enterprise_id', enterpriseId)
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      if (error) throw error
      return data || []
    } catch (err) {
      console.error('Erreur chargement profils paie:', err)
      return []
    }
  }

  static async saveEmployeePayrollProfile(profile) {
    try {
      const payload = {
        employee_id: profile.employee_id,
        enterprise_id: profile.enterprise_id,
        salary_type: profile.salary_type || 'monthly',
        base_salary: parseFloat(profile.base_salary) || 0,
        hourly_rate: parseFloat(profile.hourly_rate) || 0,
        daily_rate: parseFloat(profile.daily_rate) || 0,
        transport_allowance: parseFloat(profile.transport_allowance) || 0,
        housing_allowance: parseFloat(profile.housing_allowance) || 0,
        fixed_bonus: parseFloat(profile.fixed_bonus) || 0,
        fixed_deduction: parseFloat(profile.fixed_deduction) || 0,
        payment_method: profile.payment_method || null,
        bank_name: profile.bank_name || null,
        bank_account: profile.bank_account || null,
        iban: profile.iban || null,
        bic_swift: profile.bic_swift || null,
        mobile_money_provider: profile.mobile_money_provider || null,
        mobile_money_number: profile.mobile_money_number || null,
        payment_frequency: profile.payment_frequency || 'monthly',
        preferred_payment_day: parseInt(profile.preferred_payment_day) || 28,
        contract_hours_per_month: profile.contract_hours_per_month
          ? parseFloat(profile.contract_hours_per_month)
          : null,
        contract_days_per_month: profile.contract_days_per_month
          ? parseFloat(profile.contract_days_per_month)
          : null,
        min_guaranteed_hours: profile.min_guaranteed_hours
          ? parseFloat(profile.min_guaranteed_hours)
          : null,
        overtime_eligible: profile.overtime_eligible ?? true,
        is_active: true,
        updated_at: new Date().toISOString(),
      }

      const { error } = await db()
        .from('employee_payroll_profiles')
        .upsert(payload, { onConflict: 'employee_id' })

      if (error) throw error
      return true
    } catch (err) {
      console.error('Erreur sauvegarde profil paie:', err)
      return false
    }
  }

  static async getEmployeeAllowances(enterpriseId, employeeId = null) {
    try {
      let query = db()
        .from('employee_allowances')
        .select(`
          *,
          allowance_types (
            id, code, name, category, calculation_type
          ),
          employees (
            id, first_name, last_name, matricule
          )
        `)
        .eq('enterprise_id', enterpriseId)
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      if (employeeId) query = query.eq('employee_id', employeeId)

      const { data, error } = await query
      if (error) throw error
      return data || []
    } catch (err) {
      console.error('Erreur chargement primes récurrentes:', err)
      return []
    }
  }

  static async getActiveAllowancesForPeriod(enterpriseId, employeeId, periodStart, periodEnd, { strict = false } = {}) {
    try {
      const { data, error } = await db()
        .from('employee_allowances')
        .select(`*, allowance_types(*)`)
        .eq('enterprise_id', enterpriseId)
        .eq('employee_id', employeeId)
        .eq('is_active', true)
        .lte('start_date', periodEnd)
        .or(`end_date.is.null,end_date.gte.${periodStart}`)

      if (error) throw error
      if ((data || []).some(ligne => ligne.encheck_arret_date && periodStart < ligne.encheck_arret_date && periodEnd >= ligne.encheck_arret_date)) {
        throw new Error('La période traverse l’arrêt d’une règle récurrente : vérifiez les dates de paie.')
      }
      return data || []
    } catch (err) {
      console.error('Erreur chargement primes période:', err)
      if (strict && err?.message?.startsWith('La période traverse')) throw err
      if (strict) throw new Error('Lecture des primes récurrentes impossible.')
      return []
    }
  }

  static async saveEmployeeAllowance(allowance) {
    try {
      const payload = {
        enterprise_id: allowance.enterprise_id,
        employee_id: allowance.employee_id,
        allowance_type_id: allowance.allowance_type_id || null,
        custom_code: allowance.custom_code || null,
        custom_name: allowance.custom_name || null,
        calculation_type: allowance.calculation_type || 'fixed',
        amount: parseFloat(allowance.amount) || 0,
        percentage: parseFloat(allowance.percentage) || 0,
        is_taxable: allowance.is_taxable ?? true,
        is_subject_to_contributions: allowance.is_subject_to_contributions ?? true,
        start_date: allowance.start_date || new Date().toISOString().split('T')[0],
        end_date: allowance.end_date || null,
        is_active: true,
        notes: allowance.notes || null,
        created_by: allowance.created_by || null,
        updated_at: new Date().toISOString(),
      }

      const qualificationDemandee = Object.hasOwn(allowance, 'cnss_rubrique')
      if (qualificationDemandee) payload.cnss_rubrique = allowance.cnss_rubrique || null

      if (allowance.id) {
        if (qualificationDemandee && (!Object.hasOwn(allowance, 'cnss_rubrique_initiale') || allowance.cnss_rubrique_initiale === undefined)) {
          throw new Error('Qualification initiale non chargée ; rouvrez la prime.')
        }
        let requete = db().from('employee_allowances').update(payload).eq('id', allowance.id)
        if (qualificationDemandee) {
          requete = requete.eq('enterprise_id', allowance.enterprise_id)
          requete = allowance.cnss_rubrique_initiale === null
            ? requete.is('cnss_rubrique', null)
            : requete.eq('cnss_rubrique', allowance.cnss_rubrique_initiale)
          const { data, error } = await requete.select('id').maybeSingle()
          if (error || !data) throw error || new Error('Prime modifiée ou inaccessible ; rouvrez-la.')
        } else {
          const { error } = await requete
          if (error) throw error
        }
      } else {
        let requete = db().from('employee_allowances').insert({ ...payload, created_at: new Date().toISOString() })
        if (qualificationDemandee) {
          const { data, error } = await requete.select('id').maybeSingle()
          if (error || !data) throw error || new Error('Prime créée non accessible.')
        } else {
          const { error } = await requete
          if (error) throw error
        }
      }

      return true
    } catch (err) {
      console.error('Erreur sauvegarde prime récurrente:', err)
      return false
    }
  }

  static async deleteEmployeeAllowance(allowanceId) {
    try {
      const { error } = await db()
        .from('employee_allowances')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('id', allowanceId)

      if (error) throw error
      return true
    } catch (err) {
      console.error('Erreur suppression prime récurrente:', err)
      return false
    }
  }

  static async getAllowanceTypes(enterpriseId) {
    try {
      const { data, error } = await db()
        .from('allowance_types')
        .select('*')
        .eq('enterprise_id', enterpriseId)
        .eq('is_active', true)
        .order('display_order', { ascending: true })

      if (error) throw error
      return data || []
    } catch (err) {
      console.error('Erreur chargement types de primes:', err)
      return []
    }
  }

  static async saveAllowanceType(type) {
    try {
      const payload = {
        enterprise_id: type.enterprise_id,
        code: type.code,
        name: type.name,
        description: type.description || null,
        category: type.category || 'bonus',
        calculation_type: type.calculation_type || 'fixed',
        default_amount: parseFloat(type.default_amount) || 0,
        default_percentage: parseFloat(type.default_percentage) || 0,
        is_taxable: type.is_taxable ?? true,
        is_subject_to_contributions: type.is_subject_to_contributions ?? true,
        is_recurring: type.is_recurring ?? true,
        requires_justification: type.requires_justification ?? false,
        display_order: parseInt(type.display_order) || 0,
        is_active: true,
        updated_at: new Date().toISOString(),
      }

      const { error } = await db()
        .from('allowance_types')
        .upsert(payload, { onConflict: 'enterprise_id,code' })

      if (error) throw error
      return true
    } catch (err) {
      console.error('Erreur sauvegarde type prime:', err)
      return false
    }
  }

  static async getPayrollBonuses(enterpriseId, periodStart, periodEnd, employeeId = null, { strict = false } = {}) {
    try {
      if (strict) {
        const lignes = await lireSourcePaie({ enterpriseId, construireRequete: () => {
          let q = db().from('payroll_bonuses').select('*, employees (id, first_name, last_name, matricule), allowance_types (id, code, name, category)', { count: 'exact' })
            .eq('enterprise_id', enterpriseId).eq('period_start', periodStart).eq('period_end', periodEnd)
          if (employeeId) q = q.eq('employee_id', employeeId)
          return q.order('id')
        } })
        if (lignes.some(l => l.period_start !== periodStart || l.period_end !== periodEnd || !l.employee_id || (employeeId && l.employee_id !== employeeId))) throw new Error('Périmètre incohérent')
        return lignes
      }
      let query = db()
        .from('payroll_bonuses')
        .select(`
          *,
          employees (id, first_name, last_name, matricule),
          allowance_types (id, code, name, category)
        `)
        .eq('enterprise_id', enterpriseId)
        .eq('period_start', periodStart)
        .eq('period_end', periodEnd)

      if (employeeId) query = query.eq('employee_id', employeeId)

      const { data, error } = await query.order('created_at', { ascending: false })
      if (error) throw error
      return data || []
    } catch (err) {
      console.error('Erreur chargement primes ponctuelles:', err)
      if (strict) throw new Error('Lecture des primes ponctuelles impossible.')
      return []
    }
  }

  static async savePayrollBonus(bonus) {
    try {
      const payload = {
        enterprise_id: bonus.enterprise_id,
        employee_id: bonus.employee_id,
        period_start: bonus.period_start,
        period_end: bonus.period_end,
        allowance_type_id: bonus.allowance_type_id || null,
        code: bonus.code,
        name: bonus.name,
        amount: parseFloat(bonus.amount) || 0,
        is_taxable: bonus.is_taxable ?? true,
        is_subject_to_contributions: bonus.is_subject_to_contributions ?? true,
        reason: bonus.reason || null,
        status: bonus.status || 'pending',
        created_by: bonus.created_by || null,
        updated_at: new Date().toISOString(),
      }

      // Qualification optionnelle : aucun classement rétroactif par défaut.
      if (Object.hasOwn(bonus, 'cnss_rubrique')) {
        payload.cnss_rubrique = bonus.cnss_rubrique || null
        payload.cnss_periodes_rappel = bonus.cnss_rubrique === 'rappel'
          ? bonus.cnss_periodes_rappel : null
      }

      if (bonus.id) {
        const { error } = await db()
          .from('payroll_bonuses')
          .update(payload)
          .eq('id', bonus.id)
        if (error) throw error
      } else {
        const { error } = await db()
          .from('payroll_bonuses')
          .insert({ ...payload, created_at: new Date().toISOString() })
        if (error) throw error
      }

      return true
    } catch (err) {
      console.error('Erreur sauvegarde prime ponctuelle:', err)
      return false
    }
  }

  static async deletePayrollBonus(bonusId) {
    try {
      const { error } = await db().from('payroll_bonuses').delete().eq('id', bonusId)
      if (error) throw error
      return true
    } catch (err) {
      console.error('Erreur suppression prime ponctuelle:', err)
      return false
    }
  }

  static async getDeductionTypes(enterpriseId) {
    try {
      const { data, error } = await db()
        .from('deduction_types')
        .select('*')
        .eq('enterprise_id', enterpriseId)
        .eq('is_active', true)
        .order('display_order', { ascending: true })

      if (error) throw error
      return data || []
    } catch (err) {
      console.error('Erreur chargement types de retenues:', err)
      return []
    }
  }

  static async saveDeductionType(type) {
    try {
      const payload = {
        enterprise_id: type.enterprise_id,
        code: type.code,
        name: type.name,
        description: type.description || null,
        category: type.category || 'other',
        calculation_type: type.calculation_type || 'fixed',
        default_amount: parseFloat(type.default_amount) || 0,
        is_recurring: type.is_recurring ?? false,
        is_priority: type.is_priority ?? false,
        max_percentage_of_net: type.max_percentage_of_net ? parseFloat(type.max_percentage_of_net) : null,
        display_order: parseInt(type.display_order) || 0,
        is_active: true,
        updated_at: new Date().toISOString(),
      }

      const { error } = await db()
        .from('deduction_types')
        .upsert(payload, { onConflict: 'enterprise_id,code' })

      if (error) throw error
      return true
    } catch (err) {
      console.error('Erreur sauvegarde type retenue:', err)
      return false
    }
  }

  static async getEmployeeDeductions(enterpriseId, employeeId = null) {
    try {
      let query = db()
        .from('employee_deductions')
        .select(`
          *,
          deduction_types (id, code, name, category),
          employees (id, first_name, last_name, matricule)
        `)
        .eq('enterprise_id', enterpriseId)
        .order('created_at', { ascending: false })

      if (employeeId) query = query.eq('employee_id', employeeId)

      const { data, error } = await query
      if (error) throw error
      return data || []
    } catch (err) {
      console.error('Erreur chargement retenues récurrentes:', err)
      return []
    }
  }

  static async getActiveDeductionsForPeriod(enterpriseId, employeeId, periodStart, periodEnd, { strict = false } = {}) {
    try {
      const { data, error } = await db()
        .from('employee_deductions')
        .select(`*, deduction_types(*)`)
        .eq('enterprise_id', enterpriseId)
        .eq('employee_id', employeeId)
        .eq('is_active', true)
        .eq('status', 'active')
        .lte('start_date', periodEnd)
        .or(`end_date.is.null,end_date.gte.${periodStart}`)

      if (error) throw error
      if ((data || []).some(ligne => ligne.encheck_arret_date && periodStart < ligne.encheck_arret_date && periodEnd >= ligne.encheck_arret_date)) {
        throw new Error('La période traverse l’arrêt d’une règle récurrente : vérifiez les dates de paie.')
      }
      return data || []
    } catch (err) {
      console.error('Erreur chargement retenues période:', err)
      if (strict && err?.message?.startsWith('La période traverse')) throw err
      if (strict) throw new Error('Lecture des retenues récurrentes impossible.')
      return []
    }
  }

  static async saveEmployeeDeduction(deduction) {
    try {
      const payload = {
        enterprise_id: deduction.enterprise_id,
        employee_id: deduction.employee_id,
        deduction_type_id: deduction.deduction_type_id || null,
        code: deduction.code,
        name: deduction.name,
        calculation_type: deduction.calculation_type || 'fixed',
        monthly_amount: parseFloat(deduction.monthly_amount) || 0,
        total_amount: deduction.total_amount ? parseFloat(deduction.total_amount) : null,
        remaining_balance: deduction.remaining_balance !== '' && deduction.remaining_balance != null
          ? parseFloat(deduction.remaining_balance)
          : deduction.total_amount !== '' && deduction.total_amount != null
            ? parseFloat(deduction.total_amount)
            : null,
        interest_rate: parseFloat(deduction.interest_rate) || 0,
        max_percentage_of_net: deduction.max_percentage_of_net ? parseFloat(deduction.max_percentage_of_net) : null,
        beneficiary_name: deduction.beneficiary_name || null,
        beneficiary_account: deduction.beneficiary_account || null,
        start_date: deduction.start_date || new Date().toISOString().split('T')[0],
        end_date: deduction.end_date || null,
        status: deduction.status || 'active',
        is_active: true,
        notes: deduction.notes || null,
        document_url: deduction.document_url || null,
        created_by: deduction.created_by || null,
        updated_at: new Date().toISOString(),
      }

      if (deduction.id) {
        // Ce formulaire ne modifie ni le capital, ni le solde d'un prêt.
        // Ne réécrire aucune de ces valeurs depuis un écran éventuellement ancien.
        if (!deduction.enterprise_id || !deduction.employee_id || !Object.hasOwn(deduction, 'updated_at')) {
          throw new Error('Retenue initiale incomplète : relisez avant de modifier.')
        }
        const champsEditables = {
          deduction_type_id: payload.deduction_type_id, code: payload.code, name: payload.name,
          monthly_amount: payload.monthly_amount, start_date: deduction.start_date || null,
          end_date: payload.end_date, updated_at: payload.updated_at,
        }
        let requete = db().from('employee_deductions').update(champsEditables)
          .eq('id', deduction.id).eq('enterprise_id', deduction.enterprise_id)
          .eq('employee_id', deduction.employee_id)
        requete = deduction.updated_at == null ? requete.is('updated_at', null) : requete.eq('updated_at', deduction.updated_at)
        const { data, error } = await requete.select('id').maybeSingle()
        if (error || !data) throw error || new Error('Retenue modifiée ou inaccessible : relisez avant de modifier.')
      } else {
        const { error } = await db()
          .from('employee_deductions')
          .insert({ ...payload, created_at: new Date().toISOString() })
        if (error) throw error
      }

      return true
    } catch (err) {
      console.error('Erreur sauvegarde retenue récurrente:', err)
      return false
    }
  }

  static async pauseResumeDeduction(deductionId, pause = true) {
    try {
      const { error } = await db()
        .from('employee_deductions')
        .update({
          status: pause ? 'paused' : 'active',
          updated_at: new Date().toISOString(),
        })
        .eq('id', deductionId)

      if (error) throw error
      return true
    } catch (err) {
      console.error('Erreur pause/reprise retenue:', err)
      return false
    }
  }

  static async cancelDeduction(deductionId) {
    try {
      const { error } = await db()
        .from('employee_deductions')
        .update({
          status: 'cancelled',
          is_active: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', deductionId)

      if (error) throw error
      return true
    } catch (err) {
      console.error('Erreur annulation retenue:', err)
      return false
    }
  }

  static async getPayrollDeductions(enterpriseId, periodStart, periodEnd, employeeId = null, { strict = false } = {}) {
    try {
      if (strict) {
        const lignes = await lireSourcePaie({ enterpriseId, construireRequete: () => {
          let q = db().from('payroll_deductions').select('*, employees (id, first_name, last_name, matricule), deduction_types (id, code, name, category)', { count: 'exact' })
            .eq('enterprise_id', enterpriseId).eq('period_start', periodStart).eq('period_end', periodEnd)
          if (employeeId) q = q.eq('employee_id', employeeId)
          return q.order('id')
        } })
        if (lignes.some(l => l.period_start !== periodStart || l.period_end !== periodEnd || !l.employee_id || (employeeId && l.employee_id !== employeeId))) throw new Error('Périmètre incohérent')
        return lignes
      }
      let query = db()
        .from('payroll_deductions')
        .select(`
          *,
          employees (id, first_name, last_name, matricule),
          deduction_types (id, code, name, category)
        `)
        .eq('enterprise_id', enterpriseId)
        .eq('period_start', periodStart)
        .eq('period_end', periodEnd)

      if (employeeId) query = query.eq('employee_id', employeeId)

      const { data, error } = await query.order('created_at', { ascending: false })
      if (error) throw error
      return data || []
    } catch (err) {
      console.error('Erreur chargement retenues ponctuelles:', err)
      if (strict) throw new Error('Lecture des retenues ponctuelles impossible.')
      return []
    }
  }

  // La même clé doit être conservée pour toute relance d'une même échéance,
  // y compris après une réponse réseau incertaine. Une autre échéance a sa clé.
  static async savePayrollDeduction(deduction) {
    try {
      const cle = deduction.employee_deduction_id ? deduction.encheck_cle_remboursement : null
      if (deduction.employee_deduction_id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cle || '')) {
        throw new Error('Clé de remboursement stable requise. Relisez avant de réessayer.')
      }
      const payload = {
        enterprise_id: deduction.enterprise_id,
        employee_id: deduction.employee_id,
        period_start: deduction.period_start,
        period_end: deduction.period_end,
        deduction_type_id: deduction.deduction_type_id || null,
        code: deduction.code,
        name: deduction.name,
        amount: parseFloat(deduction.amount) || 0,
        employee_deduction_id: deduction.employee_deduction_id || null,
        reason: deduction.reason || null,
        created_by: deduction.created_by || null,
        created_at: new Date().toISOString(),
      }

      if (cle) payload.encheck_cle_remboursement = cle
      let erreur
      try {
        const reponse = await db().from('payroll_deductions').insert(payload)
        erreur = reponse.error
      } catch (err) { erreur = err }
      if (!erreur) return true
      if (cle) {
        // Un timeout ou un conflit d'unicité peut masquer une insertion réussie.
        // Ne confirmer qu'une ligne visible strictement identique, jamais une
        // autre opération ayant utilisé la même clé.
        const { data, error } = await db().from('payroll_deductions')
          .select('enterprise_id,employee_id,period_start,period_end,deduction_type_id,code,name,amount,employee_deduction_id,reason')
          .eq('encheck_cle_remboursement', cle).maybeSingle()
        const champs = ['enterprise_id', 'employee_id', 'period_start', 'period_end', 'deduction_type_id', 'code', 'name', 'employee_deduction_id', 'reason']
        if (!error && data && champs.every(c => (data[c] ?? null) === (payload[c] ?? null)) && Number(data.amount) === payload.amount) return true
      }
      throw erreur
    } catch (err) {
      console.error('Erreur sauvegarde retenue ponctuelle:', err)
      return false
    }
  }

  static async deletePayrollDeduction(deductionId) {
    try {
      const { error } = await db().from('payroll_deductions').delete().eq('id', deductionId)
      if (error) throw error
      return true
    } catch (err) {
      console.error('Erreur suppression retenue ponctuelle:', err)
      return false
    }
  }

  static async getPayrollImportRows(enterpriseId, periodStart, periodEnd, { strict = false } = {}) {
    try {
      if (strict) {
        const lignes = await lireSourcePaie({ enterpriseId, construireRequete: () => db()
        .from('payroll_import_rows')
        .select('*, payroll_imports!inner (id, enterprise_id, period_start, period_end)', { count: 'exact' })
        .eq('enterprise_id', enterpriseId)
        .eq('is_valid', true)
        .eq('payroll_imports.period_start', periodStart)
        .eq('payroll_imports.period_end', periodEnd)
        .order('id') })
        if (lignes.some(l => typeof l.employee_id !== 'string' || !l.employee_id.trim() || l.is_valid !== true
          || !l.payroll_imports || l.payroll_imports.enterprise_id !== enterpriseId
          || l.payroll_imports.period_start !== periodStart || l.payroll_imports.period_end !== periodEnd
          || (l.data != null && (typeof l.data !== 'object' || Array.isArray(l.data))))) {
          throw new Error('Variables importées incohérentes')
        }
        return lignes
      }
      const { data, error } = await db()
        .from('payroll_import_rows')
        .select(`
          *,
          payroll_imports!inner (
            id, period_start, period_end
          )
        `)
        .eq('enterprise_id', enterpriseId)
        .eq('is_valid', true)
        .eq('payroll_imports.period_start', periodStart)
        .eq('payroll_imports.period_end', periodEnd)

      if (error) throw error
      return data || []
    } catch (err) {
      console.error('Erreur chargement lignes import paie:', err)
      if (strict) throw new Error('Lecture des variables importées impossible ou incomplète.', { cause: err })
      return []
    }
  }

  static async getImportedVariablesMap(enterpriseId, periodStart, periodEnd, { strict = false } = {}) {
    const rows = await this.getPayrollImportRows(enterpriseId, periodStart, periodEnd, { strict })
    const map = new Map()
    rows.forEach(row => {
      if (row.employee_id) {
        if (strict && map.has(row.employee_id)) throw new Error('Plusieurs imports valides pour un salarié sur cette période : vérifiez les variables importées.')
        map.set(row.employee_id, row.data || {})
      }
    })
    return map
  }

  static async loadPayrollSourceData(enterpriseId, periodStart, periodEnd) {
    try {
      const [
        employees,
        attendances,
        absences,
        overtimeSettings,
        schedules,
        holidays,
      ] = await Promise.all([
        lireSourcePaie({ enterpriseId, construireRequete: () => db()
          .from('employees')
          .select('id, enterprise_id, first_name, last_name, matricule, department, position, is_active, hire_date, cnps_number, professional_category, echelon, classification, contract_type, salaire_base, salary_type, hourly_rate, daily_rate', { count: 'exact' })
          .eq('enterprise_id', enterpriseId)
          .eq('is_active', true)
          .order('last_name').order('id') }),

        lireSourcePaie({ enterpriseId, construireRequete: () => db()
          .from('attendances')
          .select('*', { count: 'exact' })
          .eq('enterprise_id', enterpriseId)
          .gte('check_time', `${periodStart}T00:00:00`)
          .lte('check_time', `${periodEnd}T23:59:59`)
          .order('check_time', { ascending: true }).order('id') }),

        lireSourcePaie({ enterpriseId, construireRequete: () => db()
          .from('absences')
          .select('*', { count: 'exact' })
          .eq('enterprise_id', enterpriseId)
          .lte('start_date', periodEnd)
          .gte('end_date', periodStart)
          .eq('status', 'approuve').order('id') }),

        //  ⚠️ Round 168 : les réglages effectifs par entreprise, avec le
        //     plancher du pays comme défaut. `getOvertimeSettings` seul
        //     renvoyait le défaut d'usine (25/50) au lieu du taux légal.
        FeatureService.getOvertimeSettingsParEntreprise(
          [enterpriseId], { strict: true },
        ).then(m => m[enterpriseId] || null),
        FeatureService.loadSchedules(enterpriseId, { strict: true }),
        HolidayService.getHolidaysForRange(enterpriseId, periodStart, periodEnd, { strict: true }),
      ])

      //  ⚖️ ROUND 178 — LE PAYS DE L'ENTREPRISE, POUR QUE LA PAIE LE LISE.
      //  ⚠️ `country_code` est obligatoire depuis la migration
      //     `pays_obligatoire_entreprise` ; s'il manque, on rend `null` et la
      //     paie reste au jour. On ne devine pas un pays.
      const { data: ent, error: entError } = await db()
        .from('enterprises')
        .select('country_code')
        .eq('id', enterpriseId)
        .maybeSingle()
      if (entError || !ent) throw new Error('Entreprise indisponible pour la paie')

      //  ⚖️ LES SEUILS DE POINTAGE, CEUX QUE LA PAGE POINTAGE APPLIQUE DÉJÀ.
      //
      //  ⚠️ LE DÉFAUT, CONSTATÉ LE 24/10/2026 SUR LES DONNÉES RÉELLES.
      //     En-Nous avait posé en base, le 16/10, un réglage motivé noir sur
      //     blanc :
      //
      //       appariement_heures = 20
      //       « gardes réelles au-delà de 16 h (sortie après minuit).
      //         Cas déclencheur : ENN-0002 — 15/10 08:54:39 → 16/10 01:14
      //         = 16 h 19. »
      //
      //     La page Pointages lit ce réglage (`chargerSeuilsPointage`) et
      //     affichait donc 16 h 53 pour la journée du 10/12. La PAIE, elle,
      //     n'en savait rien : `calculateWorkedMinutesByDay` était appelé sans
      //     seuils, donc avec le défaut de 16 h — et cette même journée valait
      //     ZÉRO minute au bulletin.
      //
      //     Un salarié, un jour, deux vérités : l'écran disait 16 h 53, le
      //     bulletin payait 0. Le réglage existait, il n'était pas lu par la
      //     seule chose qui écrit de l'argent.
      //
      //  ⚠️ Un échec de lecture ne bloque pas la paie : on garde les seuils
      //     par défaut, et le calcul se fait comme avant. Le risque inverse —
      //     refuser d'établir un bulletin parce qu'une table de réglages est
      //     indisponible — serait pire que le défaut qu'on corrige.
      let seuilsPointage = null
      try {
        const { chargerSeuilsPointage } = await import('./seuilsPointage')
        seuilsPointage = await chargerSeuilsPointage(enterpriseId)
      } catch (errSeuils) {
        console.warn(
          'Seuils de pointage illisibles pour', enterpriseId,
          '— calcul avec les seuils par défaut.', errSeuils,
        )
      }

      return {
        employees,
        attendances,
        lecturePointagesCnss: 'reussie',
        absences,
        overtimeSettings,
        countryCode: ent?.country_code || null,
        //  Les seuils lus ci-dessus, transmis à la paie. `null` = valeurs par
        //  défaut de `calculateWorkedMinutesByDay`, jamais « pas de seuil ».
        seuilsPointage,
        schedules: schedules || [],
        holidays: holidays || [],
        holidaySet: HolidayService.buildHolidaySet(holidays || []),
        holidayMap: HolidayService.buildHolidayMap(holidays || []),
      }
    } catch (err) {
      console.error('Erreur chargement données source paie:', err)
      throw new Error('Données source de paie indisponibles. Aucun calcul ne peut être lancé.', { cause: err })
    }
  }

  //  options.seuils : seuils de pointage (`encheck_reglages_pointage`). Aucun seuil
  //  n'est plus écrit en dur ici — voir src/services/seuilsPointage.js.
  static calculateWorkedMinutesByDay(employeeId, allAttendances, options = {}) {
    //  ⚖️ ROUND 184 — CE CALCUL N'EST PLUS ÉCRIT ICI.
    //
    //  ⚠️ Il était recopié à l'identique dans `Rapports.jsx`, avec la même
    //     constante « <= 16 » en dur. Deux copies, un seul défaut à corriger —
    //     et c'est le genre d'oubli qui revient. Le calcul vit désormais dans
    //     `services/minuteJournee.js`, et les quatre endroits l'appellent.
    //
    //  ⚠️ `options.seuils` porte `appariementHeures` lu en base
    //     (`encheck_reglages_pointage`). Quand il manque, le défaut de
    //     `SEUILS_PAR_DEFAUT` s'applique — jamais « aucun seuil ».
    return minutesTravailleesParJour({
      attendances: allAttendances,
      employeeId,
      seuils: options?.seuils || null,
    })
  }

  static getEmployeeEnCheckData(
    employee,
    attendances,
    absences,
    overtimeSettings,
    schedules,
    holidaySet,
    holidayMap,
    periodStart,
    periodEnd,
    //  ⚖️ ROUND 178 — LE PAYS ENTRE DANS LE CALCUL DE LA PAIE.
    //  ⚠️ Avant : `construireSemaine` produisait un `constat_legal`, mais il
    //     partait dans l'écran de l'employé et la paie ne l'a jamais lu. Une
    //     entreprise béninoise voyait donc son constat légal à l'écran et se
    //     faisait payer au jour. Deux vérités, un seul bulletin.
    //
    //  ⚖️ LES SEUILS DE POINTAGE AUSSI (round 184).
    //  ⚠️ `seuils` vient de `encheck_reglages_pointage`, la MÊME source que la
    //     page Pointages. Sans lui, une journée à sortie après minuit valait
    //     16 h 53 à l'écran et zéro au bulletin (voir le commentaire dans
    //     `loadPayrollSourceData`). Absent, on retombe sur les défauts —
    //     jamais sur « aucun seuil ».
    {
      countryCode = null,
      seuils = null,
      //  ⚖️ ROUND 192 — LA DURÉE CONTRACTUELLE ENTRE DANS LA PAIE.
      //  ⚠️ Sans elle, la paie ne peut pas savoir qu'un salarié est à temps
      //     partiel : `tranchesContractuelles` n'est jamais appelée, et les
      //     heures complémentaires n'existent pour aucun bulletin. Le constat
      //     de l'écran les comptait ; la paie ne les voyait pas.
      heuresContractuelles = null,
      //  ⚠️ LA LIGNE DE TAUX APPLICABLE À LA PÉRIODE, ou `null`.
      //     `null` signifie « aucun taux fixé » — et dans ce cas rien n'est
      //     versé. Ce n'est pas un défaut à combler ici : le module de
      //     valorisation refuse, avec son motif.
      tauxHeuresComplementaires = null,
      /*  ⚖️ ROUND 193 — TOUTES LES VERSIONS DU TAUX, POUR DÉCOUPER LA PÉRIODE.
          ⚠️ `tauxHeuresComplementaires` seul ne suffit plus : il porte le taux
             de la FIN de la période. Une semaine de mars régie par un taux de
             janvier ne se paie pas au taux de mars — c'est la règle de date
             d'effet que la maison applique partout ailleurs.
          ⚠️ Absent (`null`), on retombe sur le seul taux connu : le
             comportement d'avant, sans découpage. On ne casse pas un appelant
             qui n'a pas encore migré. */
      historiqueTauxHeuresComplementaires = null,
    } = {}
  ) {
    const employeeId = employee.id
    const enterpriseId = employee.enterprise_id
    const workedMinutesByDay = this.calculateWorkedMinutesByDay(
      employeeId,
      attendances,
      seuils ? { seuils } : {},
    )
    const allDaysWorked = Object.entries(workedMinutesByDay)

    let totalWorkedMinutes = 0
    let totalOvertimeNormalMinutes = 0
    let totalOvertimeMajorMinutes = 0
    /*  🚧 ROUND 185 — LES JOURNÉES HORS CADRE LÉGAL.
        ⚠️ `calculateOvertimeForEmployeeDay` rend déjà `depassementPlafond`
           depuis le round 185, mais la paie ne lui transmettait pas le pays :
           le constat naissait nul. On le collecte ici pour qu'il remonte
           jusqu'au bulletin — une journée de 16 h 53 au Bénin n'est pas
           « 8 h 53 d'heures sup », c'est 4 h 53 au-delà du plafond de 12 h
           (art. 146), et un bulletin muet là-dessus laisse croire le contraire. */
    const depassementsPlafond = []
    let workedDays = 0
    let workedHolidayDays = 0
    let absencesDays = 0
    let congesDays = 0
    let maladieDays = 0
    let retardsCount = 0
    let retardsMinutes = 0
    let sundayMinutes = 0
    let holidayMinutes = 0

    const empAttendances = (attendances || []).filter(a => a.employee_id === employeeId)
    const empAbsences = (absences || []).filter(a => a.employee_id === employeeId)

    //  ⚖️ LE BARÈME LÉGAL DU PAYS, LU UNE SEULE FOIS.
    //
    //  ⚠️ `decompteHebdoLegal` ne vaut true QUE si la fiche pays déclare ses
    //     majorations ET que le pays déclare un décompte hebdomadaire. Trois
    //     cas restent donc au calcul au jour, et c'est voulu :
    //       · pays inconnu          → on ne sait pas, on ne change rien ;
    //       · fiche incomplète      → le barème de repli n'est pas la loi ;
    //       · décompte journalier   → le pays l'a écrit, on le respecte.
    const baremePays = countryCode
      ? baremeHebdomadaire(reglesPays(countryCode, DOMAINE_HS))
      : null
    const decompteHebdoLegal = Boolean(baremePays && baremePays.source === 'pays')
    //  ⚠️ Les jours du décompte, avec leur nature. Un dimanche ou un férié
    //     n'est PAS une heure supplémentaire ordinaire : il a sa majoration
    //     propre, et le compter ici le paierait deux fois.
    const joursPourLegal = []

    allDaysWorked.forEach(([dateStr, jourMinutes]) => {
      if (jourMinutes <= 0) return

      totalWorkedMinutes += jourMinutes
      workedDays++

      const isHoliday = holidaySet.has(dateStr)
      const holiday = holidayMap.get(dateStr) || null
      const isSunday = new Date(dateStr + 'T12:00:00Z').getUTCDay() === 0

      if (isHoliday && jourMinutes > 0) {
        workedHolidayDays++
        holidayMinutes += jourMinutes
      }

      if (isSunday && !isHoliday) {
        sundayMinutes += jourMinutes
      }

      const overtimeResult = FeatureService.calculateOvertimeForEmployeeDay({
        totalWorkedSeconds: jourMinutes * 60,
        employeeSchedule: null,
        enterpriseId,
        dateStr,
        allSchedules: schedules,
        overtimeSettings,
        holiday,
        //  ⚖️ ROUND 185 — le pays porte le plafond journalier (12 h au Bénin).
        countryCode,
        plafondJourEntreprise: overtimeSettings?.plafond_journalier_heures ?? null,
      })

      //  ⚠️ On garde le constat avec sa date : « dépassement » sans le jour
      //     concerné n'est pas vérifiable par un contrôleur.
      if (overtimeResult?.depassementPlafond) {
        depassementsPlafond.push({
          dateStr,
          ...overtimeResult.depassementPlafond,
        })
      }

      //  ⚖️ ROUND 178 — ON NE COMPTE PLUS AU JOUR QUAND LA LOI DÉCOMPTE À LA SEMAINE.
      //
      //  ⚠️ CE QUI SE PASSAIT AVANT. Cette boucle payait « au-delà de 8 h par
      //     jour ». Une semaine de 4 × 10 h produisait donc 8 h supplémentaires
      //     alors que la semaine ne dépasse pas 40 h : un trop-payé, silencieux,
      //     sur chaque bulletin. Une semaine de 5 × 7 h 30 n'en produisait
      //     aucune alors qu'elle dépasse de 5 h : un sous-payé.
      //
      //  ⚠️ CE QUI SE PASSE MAINTENANT. Les heures supplémentaires ne sont plus
      //     accumulées ici : elles sont calculées UNE FOIS, à la semaine, par
      //     `calculerRemunerationLegale` (plus bas), sur le volume réel de la
      //     semaine — y compris quand elle traverse la fin du mois.
      //
      //  ⚠️ LA BRANCHE « AU JOUR » RESTE, ET ELLE DOIT RESTER. Un pays sans
      //     fiche, ou une entreprise qui n'a pas de barème, garde exactement le
      //     comportement d'avant. Basculer tout le monde d'un coup changerait
      //     des bulletins de pays dont on n'a pas lu la loi — c'est interdit.
      if (!decompteHebdoLegal) {
        totalOvertimeNormalMinutes += Math.round((overtimeResult.overtimeSeconds || 0) / 60)
        totalOvertimeMajorMinutes += Math.round((overtimeResult.overtimeMajorSeconds || 0) / 60)
      }

      //  ⚖️ On garde le jour pour le décompte hebdomadaire, avec sa NATURE.
      //  ⚠️ `decompteHebdoLegal` est connu ici : le test est fait une fois.
      if (decompteHebdoLegal) {
        joursPourLegal.push({
          dateStr,
          totalSeconds: jourMinutes * 60,
          estDimanche: isSunday,
          estFerie: isHoliday,
        })
      }
    })

    empAbsences.forEach(abs => {
      const days = HolidayService.countWorkingDays(abs.start_date, abs.end_date, holidaySet, true)
      absencesDays += days
      if (abs.reason === 'conge') congesDays += days
      if (abs.reason === 'maladie') maladieDays += days
    })

    const firstInsByDay = {}
    empAttendances
      .filter(a => a.check_type === 'in')
      .forEach(a => {
        const day = a.check_time.split('T')[0]
        if (!firstInsByDay[day]) firstInsByDay[day] = a
      })

    Object.entries(firstInsByDay).forEach(([day, att]) => {
      const schedule = FeatureService.getApplicableSchedule(enterpriseId, day, schedules)
      if (!schedule?.start_time) return

      const holiday = holidayMap.get(day)
      if (holiday && !holiday.is_worked) return

      // ⭐ LIVRAISON 04 : heures locales de l'entreprise (voir hoursCalculator.js)
      const minutesPointage = minutesDepuisMinuit(att.check_time)
      const [hA, mA] = schedule.start_time.split(':').map(Number)
      const tolerance = schedule.late_tolerance_minutes || 15

      const minutesArriveeBase = hA * 60 + mA
      const minutesArriveeMax = minutesArriveeBase + tolerance
      const retardMin = minutesPointage - minutesArriveeBase

      if (minutesPointage > minutesArriveeMax && retardMin > 0) {
        retardsCount++
        retardsMinutes += retardMin
      }
    })

    /*  ⚖️ LES TAUX DU BULLETIN, BORNÉS PAR LE PAYS — une seule fois.
        ⚠️ On les calcule AVANT la boucle des journées : `calculateOvertimeForEmployeeDay`
           reçoit `overtimeSettings`, pas des taux ; c'est donc ici que le pays
           de cette entreprise entre dans l'affaire. */
    const tauxBareme = this.tauxApplicables(overtimeSettings, countryCode)

    //  ⚖️ LA RÉMUNÉRATION LÉGALE — calculée à la semaine, sur la période entière.
    //
    //  ⚠️ Le taux horaire vient du salaire de base, qui est ici le seul chiffre
    //     dont dispose cette fonction. `buildPayrollSlip` a le profil complet ;
    //     c'est lui qui valorise (voir `calculateOvertimePay`). On prépare donc
    //     les HEURES et les PALIERS, pas les francs — sauf pour l'écran, où le
    //     taux horaire est transmis par l'appelant quand il le connaît.
    //
    //  ⚠️ Quand le pays décompte à la semaine, la rémunération légale REMPLACE
    //     les minutes accumulées au jour. Les deux comptabilités ne coexistent
    //     pas : garder les deux ferait payer les mêmes heures deux fois.
    let remunerationLegale = null
    if (decompteHebdoLegal) {
      remunerationLegale = calculerRemunerationLegale({
        jours: joursPourLegal,
        bareme: baremePays,
        tauxHoraire: 1, // les francs sont calculés par `buildPayrollSlip`
      })
      //  ⚠️ `tauxHoraire: 1` rend des lignes à « heures × (1 + taux/100) »,
      //     c'est-à-dire des ÉQUIVALENTS-HEURES, pas des francs. On les
      //     reconvertit en heures pures pour que l'appelant multiplie lui-même
      //     par le vrai taux, une seule fois.
      if (remunerationLegale?.payable) {
        for (const l of remunerationLegale.lignes) {
          l.equivalentHeures = Math.round(l.heures * (1 + l.taux / 100) * 10000) / 10000
          l.montant = 0
        }
        remunerationLegale.total = 0
      }
    }

    //  ⚖️ LES SOURCES SONT EXCLUSIVES — l'une OU l'autre, jamais les deux.
    //
    //  ⚠️ UNE PREMIÈRE VERSION LES AVAIT MISES EN CONCURRENCE : un `...{...}`
    //     conditionnel suivi des propriétés historiques. Le spread était donc
    //     ÉCRASÉ par la ligne suivante, et les minutes légales valaient zéro.
    //     Le test l'a attrapé (« expected +0 to be 480 »). Les deux sources se
    //     calculent maintenant dans des variables distinctes, et une seule
    //     alimente les totaux.
    const minutesLegalesP1 = Math.round(
      (remunerationLegale?.parSemaine || []).reduce((a, s) => a + s.palier1, 0) * 60,
    )
    const minutesLegalesP2 = Math.round(
      (remunerationLegale?.parSemaine || []).reduce((a, s) => a + s.palier2, 0) * 60,
    )
    const minutesSuppP1 = decompteHebdoLegal ? minutesLegalesP1 : totalOvertimeNormalMinutes
    const minutesSuppP2 = decompteHebdoLegal ? minutesLegalesP2 : totalOvertimeMajorMinutes

    /*  ⚖️ ROUND 192 — LES HEURES COMPLÉMENTAIRES ENTRENT DANS LE BULLETIN.
        ⚠️ ELLES SE CALCULENT ICI, ET PAS DANS `buildPayrollSlip`, PARCE QUE
           C'EST ICI QUE VIT LA SEMAINE. `joursPourLegal` porte les journées
           ordinaires avec leur nature ; `tranchesContractuelles` sait déjà
           découper une semaine entre contrat, plafond du dixième et durée
           légale. Recalculer cette découpe dans la paie ferait une troisième
           copie d'une règle — exactement ce que la maison a arrêté de faire.
        ⚠️ ELLES SONT INDÉPENDANTES DES HEURES SUPPLÉMENTAIRES. Le retour
           anticipé de `calculateOvertimePay` sur la voie légale ne doit pas
           les emporter : un temps partiel qui ne dépasse jamais 40 h n'a
           AUCUNE heure supplémentaire, et pourtant ses heures complémentaires
           sont dues. Les deux mécanismes se cumulent sur un bulletin, jamais
           sur la même heure : `tranchesContractuelles` s'arrête au mur légal,
           `tranchesLegales` commence à ce mur.
        ⚠️ QUAND LE PAYS NE DÉCOMPTE PAS À LA SEMAINE, ON NE DEVINE RIEN. Un
           pays sans fiche garde son comportement d'avant : ces heures ne sont
           ni calculées ni payées, et `heuresComplementaires` porte alors la
           raison. Basculer tout le monde d'un coup changerait des bulletins
           de pays dont on n'a pas lu la loi. */
    let heuresComplementaires = null
    if (decompteHebdoLegal) {
      const contrat = controlerSemaines({
        jours: joursPourLegal,
        bareme: baremePays,
        heuresContractuelles,
      })
      const hc = contrat.total.heuresComplementaires || 0
      heuresComplementaires = {
        ...contrat.contrat,
        heures: hc,
        semaines: contrat.semaines.map((s) => ({
          lundi: s.lundi,
          heuresTravaillees: Math.round(s.heuresTravaillees * 100) / 100,
          complementaires: s.contractuel?.complementaires ?? 0,
          depassementDixieme: s.contractuel?.depassementDixieme ?? 0,
          murAtteint: s.contractuel?.murAtteint === true,
        })),
        depassementDixieme: contrat.total.depassementDixieme || 0,
        semainesHorsPlafond: contrat.total.semainesHorsPlafond || 0,
        semainesAuMur: contrat.total.semainesAuMur || 0,
        /*  ⚠️ ICI, ON JUGE LA PREUVE — PAS LE MONTANT.
               `tauxHoraire` n'est pas connu dans cette fonction : elle ne
               reçoit pas le profil de paie. Appeler la valorisation complète
               avec un taux horaire nul rendrait `payable: false` pour la
               MAUVAISE raison — « taux horaire inconnu » au lieu de « tout va
               bien, le montant se calcule ailleurs ». Deux diagnostics
               différents, et c'est le mauvais qu'un écran aurait affiché.
               On demande donc seulement la recevabilité, et le montant en
               francs se calcule dans `buildPayrollSlip`, qui a le salaire. */
        recevable: verifierTauxPayable(tauxHeuresComplementaires),
        /*  ⚖️ ROUND 193 — LE DÉTAIL PAR SEMAINE, QUAND LE MOIS CHANGE DE TAUX.
            ⚠️ Il est calculé ICI mais valorisé PLUS LOIN, dans `buildPayrollSlip`,
               parce que le taux horaire n'existe pas dans cette fonction : elle
               ne reçoit pas le profil de paie. On prépare donc les heures et
               leurs semaines ; le franc se calcule là où le salaire vit. */
        /*  ⚠️ NOM DISTINCT DE `semaines` CI-DESSUS. La première liste porte le
            CONSTAT de chaque semaine (heures, plafond, mur) ; celle-ci ne
            porte que ce qui se paie. Deux formes différentes sous le même nom
            s'écraseraient — et la seconde, plus pauvre, ferait perdre le mur
            et le plafond que l'écran affiche. */
        /*  ⚖️ ROUND 194 — CHAQUE SEMAINE PORTE SES JOURNÉES.
            ⚠️ C'est ce détail qui permet de payer les heures complémentaires au
               taux du JOUR où elles sont faites, et non au taux du lundi. Une
               semaine qui traverse un avenant se règle alors correctement.
            ⚠️ On ne transmet QUE les semaines qui ont des heures
               complémentaires, et pour celles-là les journées qui en portent.
               Les autres n'ont rien à valoriser. */
        semainesPayables: contrat.semaines
          .filter((sq) => (sq.contractuel?.complementaires ?? 0) > 0)
          .map((sq) => ({
            lundi: sq.lundi,
            complementaires: sq.contractuel.complementaires,
            heuresContractuelles: contrat.contrat.heuresContractuelles ?? null,
            dureeLegale: contrat.bareme?.seuilHebdo ?? 40,
            jours: joursPourLegal
              .filter((j) => lundiDe(j.dateStr) === sq.lundi)
              .map((j) => ({ dateStr: j.dateStr, heures: j.totalSeconds / 3600 })),
          })),
      }
    }

    return {
      workedDays,
      workedHolidayDays,
      totalWorkedMinutes,
      heuresComplementaires,
      totalOvertimeNormalMinutes: minutesSuppP1,
      totalOvertimeMajorMinutes: minutesSuppP2,
      totalOvertimeAllMinutes: minutesSuppP1 + minutesSuppP2,
      sundayMinutes,
      holidayMinutes,
      absencesDays,
      congesDays,
      maladieDays,
      retardsCount,
      retardsMinutes,
      //  ⚖️ Le détail payable, pour le bulletin ET pour la rectification.
      remunerationLegale,
      /*  🚧 ROUND 192 — LE TAUX QUI A SERVI, POUR QUE LE BULLETIN PUISSE RÉPONDRE.
          ⚠️ `null` quand aucun taux n'a été transmis : la paie ne savait pas
             qu'il en existait un. Ce n'est PAS la même chose qu'un taux refusé,
             qui sort avec sa raison. Un contrôleur doit pouvoir distinguer
             « pas de taux » de « taux non lu ». */
      tauxHeuresComplementaires: tauxHeuresComplementaires || null,
      /*  ⚖️ ROUND 193 — les versions successives, pour le découpage par semaine.
          ⚠️ `null` quand l'appelant ne les fournit pas : la paie applique alors
             le seul taux connu à toute la période, comme avant. */
      historiqueTauxHeuresComplementaires: historiqueTauxHeuresComplementaires || null,
      /*  🚧 ROUND 187 — LES JOURS DU DÉCOMPTE, POUR L'ÉTAT DE CLÔTURE.
          ⚠️ Cette liste existait déjà (`joursPourLegal`) mais ne sortait pas de
             la fonction : le calcul des semaines à cheval lisait donc une liste
             vide et déclarait tous les bulletins « complets ». Un champ qu'on
             ne transmet pas est un champ qui n'existe pas — c'est exactement le
             défaut du `countryCode` au round 185. */
      joursPourLegal,
      /*  🚧 ROUND 185 — les journées au-delà du plafond légal.
          ⚠️ Tableau VIDE quand tout est dans le cadre — pas `null` : un
             consommateur qui teste la longueur n'a pas à gérer deux absences.
          ⚠️ Ces journées RESTENT payées : le constat informe, il n'ampute
             rien. Voir le rapport 185, section 2.2. */
      depassementsPlafond,
      /*  ⚖️ LES TAUX RÉELLEMENT APPLIQUÉS PAR CE CALCUL (13/12/2026).
          ⚠️ `appliedRates` recopiait les taux STOCKÉS. Le jour où le moteur
             borne par le plancher, ce champ serait devenu un mensonge de plus :
             il annoncerait 10 % pendant que le calcul en utilise 12. Il sort
             donc des taux bornés, avec le relevé et la source. */
      appliedRates: {
        rate_normal: tauxBareme.taux.rate_normal,
        rate_major: tauxBareme.taux.rate_major,
        rate_sunday: tauxBareme.taux.rate_sunday,
        rate_holiday: tauxBareme.taux.rate_holiday,
        overtime_major_after_hours: overtimeSettings?.overtime_major_after_hours ?? 2,
      },
      plancherApplique: tauxBareme.plancher,
      tauxReleves: tauxBareme.releves,
      /*  ⚠️ Le pays voyage jusqu'à `calculateOvertimePay` par ici : le
          bulletin doit borner avec le MÊME pays que les journées. Sans cette
          ligne, la paie relirait le pays à sa façon, ou pas du tout. */
      countryCode,
    }
  }

  /**
   * D'OÙ VIENNENT LES TAUX DE CETTE PAIE.
   *
   * ⚠️ Un taux de 12 % parce que la loi le dit et un taux de 25 % parce que
   *    c'est le défaut d'usine ne s'affichent pas de la même façon. Le
   *    bulletin doit pouvoir répondre à « pourquoi 12 ? » — sinon un
   *    contrôleur ne peut pas distinguer une conformité d'une reprise.
   */
  static origineTaux(overtimeSettings) {
    const d = overtimeSettings && overtimeSettings.__defauts
    if (!d) return { origine: 'inconnue', source: null, pays: null }
    return {
      origine: d.plancher_applique ? 'plancher_pays' : 'defaut_produit',
      source: d.source || null,
      pays: d.pays || null,
    }
  }

  /**
   * Ce que la période doit au titre de l'article 147 — en francs.
   *
   * ⚠️ SÉPARÉ DE `calculateOvertimePay`, ET PAS UN DOUBLON.
   *    `calculateOvertimePay` répond à « combien ajouter au brut » pour le
   *    mode historique. Celle-ci répond à « quel est l'ÉCART entre le payé et
   *    le dû », pour le recalcul : un bulletin déjà remis a ses montants
   *    figés, et il faut pouvoir dire de combien il s'écarte.
   */
  static calculerHeuresSuppLegales(enCheckData, baseSalary, settings) {
    const legal = enCheckData?.remunerationLegale
    if (!legal || !legal.payable) return null
    const hourlyDivisor = this.safeNumber(settings?.hourly_divisor) || 173.33
    const hourlyRate = this.safeNumber(baseSalary) / hourlyDivisor
    if (!(hourlyRate > 0)) return null

    const lignes = legal.lignes.map((l) => ({
      code: l.code,
      heures: l.heures,
      taux: l.taux,
      montant: Math.round(hourlyRate * l.equivalentHeures),
      article: l.article || legal.bareme?.article || null,
    }))

    return {
      lignes,
      total: lignes.reduce((a, l) => a + l.montant, 0),
      heuresSupp: legal.heuresSupp,
      heuresDejaPayees: legal.heuresDejaPayees,
      parSemaine: legal.parSemaine,
      bareme: legal.bareme,
    }
  }

  /**
   * LES TAUX QUE LA PAIE PEUT RÉELLEMENT APPLIQUER, ET D'OÙ ILS VIENNENT.
   *
   * ⚠️ Même geste que dans `FeatureService.calculateOvertimeForEmployeeDay` :
   *    on borne par le plancher du pays AVANT de calculer. La paie et l'écran
   *    lisent donc la même loi, et un réglage illégal ne peut pas se glisser
   *    dans un bulletin par le chemin qui aurait échappé au contrôle.
   *
   * ⚠️ Un pays dont la fiche n'est pas établie (ou dont la lecture échoue)
   *    ne reçoit AUCUN plancher : les taux restent ceux de l'entreprise, et
   *    `plancher.applique` vaut `false`. On ne corrige pas au hasard.
   *
   * @returns {{ taux: object, releves: Array, plancher: object }}
   */
  static tauxApplicables(overtimeSettings, countryCode = null) {
    const taux = {
      rate_normal: overtimeSettings?.rate_normal ?? 25,
      rate_major: overtimeSettings?.rate_major ?? 50,
      rate_sunday: overtimeSettings?.rate_sunday ?? 100,
      rate_holiday: overtimeSettings?.rate_holiday ?? 100,
    }
    if (!countryCode) {
      return { taux, releves: [], plancher: { applique: false, source: null, motif: null } }
    }
    const borne = reglagesEffectifsPourPays(countryCode, taux)
    if (!borne.disponible) {
      return {
        taux,
        releves: [],
        plancher: { applique: false, source: null, motif: borne.motif },
      }
    }
    return {
      taux: borne.effectifs,
      releves: borne.releves,
      plancher: { applique: true, source: borne.source, motif: null },
    }
  }

  static calculateOvertimePay(enCheckData, baseSalary, settings, overtimeSettings, countryCode = null) {
    const { origine } = this.origineTaux(overtimeSettings)
    /*  ⚖️ LES TAUX BORNÉS PAR LA LOI, ET NON PLUS CEUX DE LA BASE.
        ⚠️ `countryCode` est facultatif pour ne pas casser les appelants qui
           n'ont pas le pays : dans ce cas, `tauxApplicables` rend les taux
           stockés et `plancher.applique: false` — aucune conformité n'est
           affirmée. Les deux appelants internes le transmettent. */
    const { taux: tauxPayes } =
      this.tauxApplicables(overtimeSettings, countryCode)
    const hourlyDivisor = this.safeNumber(settings.hourly_divisor) || 173.33
    const hourlyRate = baseSalary / hourlyDivisor

    //  ⚖️ ROUND 178 — LA VOIE LÉGALE, QUAND LE PAYS DÉCOMPTE À LA SEMAINE.
    //
    //  ⚠️ ELLE PASSE AVANT TOUT LE RESTE, ET ELLE RETOURNE.
    //     Si l'on continuait ensuite dans le calcul à deux taux fixes, on
    //     ajouterait les heures supplémentaires « au jour » aux heures légales
    //     déjà comptées — exactement le double paiement que ce round corrige.
    const legal = enCheckData?.remunerationLegale
    if (legal && legal.payable) {
      const lignes = (Array.isArray(legal.lignes) ? legal.lignes : []).map((l) => ({
        code: l.code,
        label: `${l.libelle} — ${l.heures} h × ${this.formatMoney(hourlyRate * (1 + l.taux / 100))}`,
        amount: Math.round(hourlyRate * l.equivalentHeures),
        hours: l.heures,
        rate: l.taux,
        source: 'encheck',
        source_taux: {
          origine: 'plancher_pays',
          source: legal.bareme?.source || null,
          article: l.article || legal.bareme?.article || null,
        },
      }))
      // Le calcul légal exclut déjà dimanches et fériés de ses paliers
      // ordinaires. Ils doivent donc être valorisés séparément, même si aucun
      // palier ordinaire n'est atteint. getEmployeeEnCheckData attribue un
      // dimanche férié au seul compteur férié pour éviter le double paiement.
      for (const [code, label, minutes, rate] of [
        ['overtime_sunday', 'Travail dimanche', enCheckData.sundayMinutes, tauxPayes.rate_sunday],
        ['overtime_holiday', 'Travail jour férié', enCheckData.holidayMinutes, tauxPayes.rate_holiday],
      ]) {
        const heures = Number(minutes) / 60
        if (Number.isFinite(heures) && heures > 0) {
          lignes.push({
            code,
            label: `${label} (${Math.floor(heures)}h${Math.round((heures % 1) * 60).toString().padStart(2, '0')} × +${rate}%)`,
            amount: Math.round(heures * hourlyRate * (1 + rate / 100)),
            hours: heures,
            rate,
            source: 'encheck',
            source_taux: origine,
          })
        }
      }
      // Jamais le calcul journalier en plus des paliers légaux.
      return { lines: lignes, totalPay: lignes.reduce((a, l) => a + l.amount, 0) }
    }

    const rateNormal = tauxPayes.rate_normal / 100
    const rateMajor = tauxPayes.rate_major / 100
    const rateSunday = tauxPayes.rate_sunday / 100
    const rateHoliday = tauxPayes.rate_holiday / 100

    const overtimeNormalHours = (enCheckData.totalOvertimeNormalMinutes || 0) / 60
    const overtimeMajorHours = (enCheckData.totalOvertimeMajorMinutes || 0) / 60
    const sundayHours = (enCheckData.sundayMinutes || 0) / 60
    const holidayHours = (enCheckData.holidayMinutes || 0) / 60

    const overtimeNormalPay = Math.round(overtimeNormalHours * hourlyRate * (1 + rateNormal))
    const overtimeMajorPay = Math.round(overtimeMajorHours * hourlyRate * (1 + rateMajor))
    const sundayPay = Math.round(sundayHours * hourlyRate * (1 + rateSunday))
    const holidayPay = Math.round(holidayHours * hourlyRate * (1 + rateHoliday))

    const lines = []

    if (overtimeNormalPay > 0) {
      lines.push({
        code: 'overtime_normal',
        label: `Heures sup. normales (${Math.floor(overtimeNormalHours)}h${Math.round((overtimeNormalHours % 1) * 60).toString().padStart(2, '0')} × +${tauxPayes.rate_normal}%)`,
        amount: overtimeNormalPay,
        hours: overtimeNormalHours,
        rate: tauxPayes.rate_normal,
        source: 'encheck',
        source_taux: origine,
      })
    }

    if (overtimeMajorPay > 0) {
      lines.push({
        code: 'overtime_major',
        label: `Heures sup. majorées (${Math.floor(overtimeMajorHours)}h${Math.round((overtimeMajorHours % 1) * 60).toString().padStart(2, '0')} × +${tauxPayes.rate_major}%)`,
        amount: overtimeMajorPay,
        hours: overtimeMajorHours,
        rate: tauxPayes.rate_major,
        source: 'encheck',
        source_taux: origine,
      })
    }

    if (sundayPay > 0) {
      lines.push({
        code: 'overtime_sunday',
        label: `Travail dimanche (${Math.floor(sundayHours)}h${Math.round((sundayHours % 1) * 60).toString().padStart(2, '0')} × +${tauxPayes.rate_sunday}%)`,
        amount: sundayPay,
        hours: sundayHours,
        rate: tauxPayes.rate_sunday,
        source: 'encheck',
        source_taux: origine,
      })
    }

    if (holidayPay > 0) {
      lines.push({
        code: 'overtime_holiday',
        label: `Travail jour férié (${Math.floor(holidayHours)}h${Math.round((holidayHours % 1) * 60).toString().padStart(2, '0')} × +${tauxPayes.rate_holiday}%)`,
        amount: holidayPay,
        hours: holidayHours,
        rate: tauxPayes.rate_holiday,
        source: 'encheck',
        source_taux: origine,
      })
    }

    const totalPay = overtimeNormalPay + overtimeMajorPay + sundayPay + holidayPay
    return { lines, totalPay }
  }

  static calculateHourlySalary(profile, enCheckData, overtimeSettings, countryCode = null) {
    const hourlyRate = this.safeNumber(profile.hourly_rate)
    if (hourlyRate <= 0) return { earnings: [], total: 0 }

    /*  ⚖️ MÊME BORNE QUE LE RESTE (13/12/2026) : une paie à l'heure ne peut
        pas payer 10 % quand la loi en exige 12. */
    const { taux: tauxPayes } = this.tauxApplicables(overtimeSettings, countryCode)
    const rateNormal = tauxPayes.rate_normal / 100
    const rateMajor = tauxPayes.rate_major / 100
    const rateSunday = tauxPayes.rate_sunday / 100
    const rateHoliday = tauxPayes.rate_holiday / 100

    const regularHours = Math.max(0, (enCheckData.totalWorkedMinutes - enCheckData.totalOvertimeAllMinutes) / 60)
    const overtimeNormalHours = (enCheckData.totalOvertimeNormalMinutes || 0) / 60
    const overtimeMajorHours = (enCheckData.totalOvertimeMajorMinutes || 0) / 60
    const sundayHours = (enCheckData.sundayMinutes || 0) / 60
    const holidayHours = (enCheckData.holidayMinutes || 0) / 60

    const earnings = []
    let total = 0

    const regularPay = Math.round(regularHours * hourlyRate)
    if (regularPay > 0) {
      earnings.push({
        code: 'regular_hours',
        label: `Heures normales (${Math.floor(regularHours)}h${Math.round((regularHours % 1) * 60).toString().padStart(2, '0')})`,
        amount: regularPay,
        source: 'encheck',
      })
      total += regularPay
    }

    const otNormalPay = Math.round(overtimeNormalHours * hourlyRate * (1 + rateNormal))
    if (otNormalPay > 0) {
      earnings.push({
        code: 'overtime_normal_hours',
        label: `Heures sup. (+${tauxPayes.rate_normal}%) — ${Math.floor(overtimeNormalHours)}h${Math.round((overtimeNormalHours % 1) * 60).toString().padStart(2, '0')}`,
        amount: otNormalPay,
        source: 'encheck',
      })
      total += otNormalPay
    }

    const otMajorPay = Math.round(overtimeMajorHours * hourlyRate * (1 + rateMajor))
    if (otMajorPay > 0) {
      earnings.push({
        code: 'overtime_major_hours',
        label: `Heures sup. majorées (+${tauxPayes.rate_major}%) — ${Math.floor(overtimeMajorHours)}h${Math.round((overtimeMajorHours % 1) * 60).toString().padStart(2, '0')}`,
        amount: otMajorPay,
        source: 'encheck',
      })
      total += otMajorPay
    }

    const sundayPay = Math.round(sundayHours * hourlyRate * (1 + rateSunday))
    if (sundayPay > 0) {
      earnings.push({
        code: 'sunday_hours',
        label: `Heures dimanche (+${tauxPayes.rate_sunday}%) — ${Math.floor(sundayHours)}h${Math.round((sundayHours % 1) * 60).toString().padStart(2, '0')}`,
        amount: sundayPay,
        source: 'encheck',
      })
      total += sundayPay
    }

    const holidayPay = Math.round(holidayHours * hourlyRate * (1 + rateHoliday))
    if (holidayPay > 0) {
      earnings.push({
        code: 'holiday_hours',
        label: `Heures jours fériés (+${tauxPayes.rate_holiday}%) — ${Math.floor(holidayHours)}h${Math.round((holidayHours % 1) * 60).toString().padStart(2, '0')}`,
        amount: holidayPay,
        source: 'encheck',
      })
      total += holidayPay
    }

    return { earnings, total }
  }

  static calculateDailySalary(profile, enCheckData, overtimeSettings, currency = null, countryCode = null) {
    const dailyRate = this.safeNumber(profile.daily_rate)
    if (dailyRate <= 0) return { earnings: [], total: 0 }

    /*  ⚖️ Le jour férié travaillé suit la même borne que les autres taux. */
    const { taux: tauxPayes } = this.tauxApplicables(overtimeSettings, countryCode)
    const rateHoliday = tauxPayes.rate_holiday / 100
    const workedDays = enCheckData.workedDays || 0
    const workedHolidayDays = enCheckData.workedHolidayDays || 0
    const regularDays = Math.max(0, workedDays - workedHolidayDays)

    const earnings = []
    let total = 0

    const regularPay = Math.round(regularDays * dailyRate)
    if (regularPay > 0) {
      earnings.push({
        code: 'regular_days',
        label: `Jours travaillés (${regularDays} j × ${this.formatMoney(dailyRate, currency)})`,
        amount: regularPay,
        source: 'encheck',
      })
      total += regularPay
    }

    const holidayDayPay = Math.round(workedHolidayDays * dailyRate * (1 + rateHoliday))
    if (holidayDayPay > 0) {
      earnings.push({
        code: 'holiday_days',
        label: `Jours fériés travaillés (+${tauxPayes.rate_holiday}%) — ${workedHolidayDays} j`,
        amount: holidayDayPay,
        source: 'encheck',
      })
      total += holidayDayPay
    }

    return { earnings, total }
  }

  static calculateAllowanceAmount(allowance, baseSalary) {
    const calcType = allowance.calculation_type || 'fixed'
    if (calcType === 'fixed') return this.safeNumber(allowance.amount)
    if (calcType === 'percentage') return Math.round(baseSalary * (this.safeNumber(allowance.percentage) / 100))
    if (calcType === 'per_day') return this.safeNumber(allowance.amount)
    return this.safeNumber(allowance.amount)
  }

  static safeNumber(value) {
    const n = parseFloat(value)
    return Number.isFinite(n) ? n : 0
  }

  static formatMoney(amount, currency = null, options = {}) {
    // Délègue au service devise : jamais d'unité inventée, gestion des
    // décimales (€ = 2, FCFA = 0) et affichage optionnel du code ISO.
    return CurrencyService.format(amount, currency, options)
  }

  static async buildPayrollSlip({
    employee,
    profile,
    settings,
    enCheckData,
    importedData = {},
    periodStart,
    periodEnd,
    overtimeSettings = null,
    recurringAllowances = [],
    periodBonuses = [],
    recurringDeductions = [],
    periodDeductions = [],
    correctionsTemps = [],
    /*  🚧 ROUND 187 — LE RAPPEL DE LA PÉRIODE PRÉCÉDENTE.
        ⚠️ `soldeSemainePrecedente` porte ce que le bulletin du mois dernier
           n'a pas pu trancher : les heures sup d'une semaine à cheval. Il est
           calculé par `calculerRappel` (src/lib/rappelCloturePaie.js) et
           transmis ici en HEURES SUPPLÉMENTAIRES, jamais en francs : le taux
           horaire de ce mois-ci n'est pas celui du mois dernier.
        ⚠️ Absent (`undefined`), aucun rappel n'est écrit. Ce n'est PAS un
           rappel de zéro : c'est l'absence de décision, et un bulletin ne
           doit pas afficher « 0 F de rappel » sur une entreprise dont la paie
           n'a jamais été clôturée. */
    soldeSemainePrecedente = null,
    /*  ⚠️ L'état de clôture du mois PRÉCÉDENT, tel qu'il avait été établi.
        Il sert à vérifier qu'on ne solde pas une semaine qui n'avait pas été
        marquée provisoire — une double clôture est un double paiement. */
    cloturePrecedente = null,
  }) {
    // Refus hors du catch fiscal : une correction invalide ne doit jamais
    // produire un bulletin de secours qui ignorerait silencieusement le choix.
    enCheckData = appliquerCorrectionsTemps(enCheckData, correctionsTemps, { salaryType: profile?.salary_type || 'monthly', deductAbsence: settings?.deduct_absence, includeOvertime: settings?.include_overtime_in_payroll, periodStart, periodEnd })
    // Une inéligibilité déclarée ne prouve pas que des heures réellement
    // travaillées sont gratuites. En présence d'heures supplémentaires,
    // refuser ce calcul jusqu'à vérification au lieu de les écarter.
    // Hors du catch fiscal : son bulletin de secours masquerait le conflit.
    if (profile?.overtime_eligible === false && Number(enCheckData?.totalOvertimeAllMinutes) > 0) {
      throw new Error(`${employee?.first_name || ''} ${employee?.last_name || 'Salarié'} : heures supplémentaires constatées alors que l’éligibilité est désactivée. Vérifiez le dossier avant le calcul.`.trim())
    }
    try {
      const salaryType = profile?.salary_type || 'monthly'
      const earnings = []
      const deductions = []
      let grossSalary = 0

      /*  ⚖️ ROUND 192 — LE TAUX HORAIRE POUR LES HEURES COMPLÉMENTAIRES.
          ⚠️ C'est le MÊME diviseur que celui des heures supplémentaires
             (`hourly_divisor`, 173,33 par défaut) : deux diviseurs différents
             paieraient deux fois différemment la même heure d'un même salarié.
          ⚠️ On le calcule ici, avant le `if` sur le type de salaire, parce que
             les heures complémentaires ne dépendent pas du mode de paie : un
             temps partiel au mois comme à l'heure y a droit.
          ⚠️ `null` quand le diviseur manque : le module de valorisation refuse
             alors de calculer, plutôt que de diviser par un défaut inventé. */
      const diviseurHC = this.safeNumber(settings?.hourly_divisor) || 173.33
      const baseHC = salaryType === 'monthly'
        ? this.safeNumber(profile?.base_salary)
        : this.safeNumber(profile?.hourly_rate) || null
      const hourlyRateForComplementaires = baseHC > 0 && diviseurHC > 0
        ? baseHC / diviseurHC
        : null
      /** Ce qui a été décidé pour ces heures — versé ou non, avec le motif. */
      let valorisationHeuresComplementairesResultat = null

      /*  🔴 ROUND 198 — LES HEURES DUES ET NON CHIFFRÉES.
          ⚠️ DÉCLARÉE AVANT LE BRANCHEMENT PAR TYPE DE SALAIRE.
             Deux tentatives ont échoué avant celle-ci, et les deux erreurs se
             ressemblaient :
               · déclarée APRÈS son usage  → `ReferenceError` (zone morte) ;
               · déclarée DANS la branche `monthly` → le calcul des heures
                 complémentaires la voyait, mais `etatDeCloture`, plus bas et
                 hors de la branche, ne la voyait plus.
             Elle doit donc vivre à la portée de la FONCTION : le calcul de
             paie l'écrit, la clôture la lit, et ce sont deux endroits séparés
             par le branchement par type de contrat.
          ⚠️ Et c'est la MÊME quantité pour les deux : deux variables
             finiraient par diverger, et la clôture dirait « définitif » sur
             une dette que la paie connaît. */
      let heuresComplementairesEnAttente = 0

      if (salaryType === 'monthly') {
        const baseSalary = this.safeNumber(profile?.base_salary)
        grossSalary += baseSalary

        earnings.push({
          code: 'base_salary',
          label: 'Salaire de base',
          amount: baseSalary,
          source: 'profile',
        })

        const transportAllowance = this.safeNumber(profile?.transport_allowance)
        const housingAllowance = this.safeNumber(profile?.housing_allowance)
        const fixedBonus = this.safeNumber(profile?.fixed_bonus)

        if (transportAllowance > 0) {
          earnings.push({
            code: 'transport_allowance',
            label: 'Indemnité transport',
            amount: transportAllowance,
            source: 'profile',
          })
          grossSalary += transportAllowance
        }

        if (housingAllowance > 0) {
          earnings.push({
            code: 'housing_allowance',
            label: 'Prime logement',
            amount: housingAllowance,
            source: 'profile',
          })
          grossSalary += housingAllowance
        }

        if (fixedBonus > 0) {
          earnings.push({
            code: 'fixed_bonus',
            label: 'Prime fixe',
            amount: fixedBonus,
            source: 'profile',
          })
          grossSalary += fixedBonus
        }

        const joursSpeciauxLegaux = enCheckData?.remunerationLegale?.payable &&
          (enCheckData?.sundayMinutes > 0 || enCheckData?.holidayMinutes > 0)
        if (settings.include_overtime_in_payroll && (enCheckData?.totalOvertimeAllMinutes > 0 || joursSpeciauxLegaux)) {
          /*  ⚖️ LE PAYS DE L'ENTREPRISE, POUR BORNER LES TAUX DANS LE BULLETIN. */
          const { lines, totalPay } = this.calculateOvertimePay(enCheckData, baseSalary, settings, overtimeSettings, enCheckData?.countryCode || null)
          earnings.push(...lines)
          grossSalary += totalPay
        }

        /*  ⚖️ ROUND 192 — LES HEURES COMPLÉMENTAIRES, PAYÉES QUAND ELLES SONT FONDÉES.
            ⚠️ CE BLOC EST HORS DU `if` CI-DESSUS, ET C'EST TOUT LE POINT.
               Un temps partiel qui ne dépasse jamais 40 h n'a AUCUNE heure
               supplémentaire : `totalOvertimeAllMinutes` vaut zéro, et la
               valorisation serait sautée. Ses heures complémentaires, elles,
               sont dues — c'est l'arrêté 469 (art. 5) qui les prévoit.
            ⚠️ `include_overtime_in_payroll` S'APPLIQUE AUSSI ICI. C'est le
               même interrupteur : une entreprise qui refuse de payer les
               heures au-delà du contrat ne doit pas en payer la moitié.
            ⚠️ ET QUAND RIEN N'EST VERSÉ, RIEN N'EST AJOUTÉ AU BULLETIN.
               Pas de ligne à zéro franc : le constat dit pourquoi, la paie
               ne fait pas semblant d'avoir regardé. */
        if (settings.include_overtime_in_payroll) {
          const hc = enCheckData?.heuresComplementaires
          const devise = CurrencyService.resolveCurrency({ settings })?.code || 'XOF'
          const historique = enCheckData?.historiqueTauxHeuresComplementaires

          /*  ⚖️ ROUND 193 — DEUX CHEMINS, ET LE PLUS JUSTE PASSE D'ABORD.
              ⚠️ AVEC L'HISTORIQUE : la période est découpée semaine par
                 semaine, chaque semaine au taux qui la régissait. Un taux qui
                 entre en vigueur le 20 ne paie plus les heures du 3.
              ⚠️ SANS LUI : on retombe sur le seul taux connu appliqué à toute
                 la période — le comportement du round 192, intact. Un appelant
                 qui n'a pas encore migré ne voit aucune différence. */
          const valorisation = hc && hc.heures > 0
            ? (Array.isArray(historique) && historique.length > 0
              ? valoriserSemaineParSemaine({
                semaines: hc.semainesPayables || [],
                tauxHoraire: hourlyRateForComplementaires,
                historique,
                devise,
              })
              : {
                ...valoriserHeuresComplementaires({
                  heures: hc.heures,
                  tauxHoraire: hourlyRateForComplementaires,
                  taux: enCheckData?.tauxHeuresComplementaires || null,
                  devise,
                }),
                tranches: null,
                semainesNonVersees: [],
              })
            : null

          /*  ⚠️ LES LIGNES SONT LUES DANS LA VALORISATION, PAS RECALCULÉES.
                 Les deux chemins n'ont pas la même forme (`ligne` contre
                 `lignes`) : c'est le seul endroit où l'écart est visible, et il
                 vaut mieux le traiter ici que dans deux `if` dispersés. */
          const lignes = valorisation
            ? (Array.isArray(valorisation.tranches) && valorisation.tranches.length > 0
              ? lignesBulletinHeuresComplementaires(valorisation)
              : [ligneBulletinHeuresComplementaires(valorisation)].filter(Boolean))
            : []

          if (lignes.length > 0) {
            earnings.push(...lignes)
            grossSalary += lignes.reduce((a, l) => a + l.amount, 0)
          }

          /*  🔴 ROUND 198 — CE QUI RESTE DÛ DOIT SE VOIR.
              ⚠️ AVANT CE BLOC : sans taux, `lignes` était vide, et le bulletin
                 ne portait AUCUNE trace des heures travaillées. Le salarié ne
                 pouvait pas savoir qu'on lui devait quelque chose, et le
                 document qui aurait dû le prouver disait le contraire.
              ⚠️ LA LIGNE N'AJOUTE RIEN AU BRUT (`amount: 0`) : elle atteste
                 une dette, elle ne la paie pas. L'ajouter au brut ferait payer
                 zéro franc en prétendant avoir payé.
              ⚠️ ELLE N'EST POSÉE QUE S'IL RESTE DES HEURES NON VERSÉES : une
                 ligne payée et une ligne en attente sur les mêmes heures
                 feraient croire à un double dû. */
          const attente = lignesAttenteHeuresComplementaires({
            valorisation,
            devise,
          })
          if (attente.aUneDette) {
            earnings.push(...attente.lignes)
          }
          heuresComplementairesEnAttente = attente.heuresEnAttente

          valorisationHeuresComplementairesResultat = valorisation
        }


      } else if (salaryType === 'hourly') {
        const { earnings: hourlyEarnings, total: hourlyTotal } = this.calculateHourlySalary(profile, enCheckData, overtimeSettings, enCheckData?.countryCode || null)
        earnings.push(...hourlyEarnings)
        grossSalary += hourlyTotal

        const minGuaranteed = this.safeNumber(profile?.min_guaranteed_hours) * this.safeNumber(profile?.hourly_rate)
        if (minGuaranteed > grossSalary && minGuaranteed > 0) {
          const diff = minGuaranteed - grossSalary
          earnings.push({
            code: 'guaranteed_minimum',
            label: 'Complément minimum garanti',
            amount: Math.round(diff),
            source: 'profile',
          })
          grossSalary = minGuaranteed
        }
      } else if (salaryType === 'daily') {
        const { earnings: dailyEarnings, total: dailyTotal } = this.calculateDailySalary(profile, enCheckData, overtimeSettings, CurrencyService.resolveCurrency({ settings }), enCheckData?.countryCode || null)
        earnings.push(...dailyEarnings)
        grossSalary += dailyTotal
      }

      const baseSalaryForCalculations = salaryType === 'monthly'
        ? this.safeNumber(profile?.base_salary)
        : grossSalary

      recurringAllowances.forEach(allowance => {
        const amount = this.calculateAllowanceAmount(allowance, baseSalaryForCalculations)
        if (amount > 0) {
          const name = allowance.allowance_types?.name || allowance.custom_name || 'Prime'
          earnings.push({
            code: `allowance_${allowance.id}`,
            label: name,
            amount,
            source: 'recurring_allowance',
            allowance_id: allowance.id,
            is_taxable: allowance.is_taxable,
            cnss_rubrique: allowance.cnss_rubrique || null,
          })
          grossSalary += amount
        }
      })

      periodBonuses.forEach(bonus => {
        if (bonus.amount > 0) {
          earnings.push({
            code: `bonus_${bonus.id}`,
            label: bonus.name,
            amount: this.safeNumber(bonus.amount),
            source: 'period_bonus',
            bonus_id: bonus.id,
            is_taxable: bonus.is_taxable,
            reason: bonus.reason,
            cnss_rubrique: bonus.cnss_rubrique || null,
            cnss_periodes_rappel: bonus.cnss_periodes_rappel || null,
          })
          grossSalary += this.safeNumber(bonus.amount)
        }
      })

      if (settings.use_imported_variables && importedData && Object.keys(importedData).length > 0) {
        Object.entries(importedData).forEach(([key, value]) => {
          const amount = this.safeNumber(value)
          if (amount > 0) {
            earnings.push({
              code: `imported_${key}`,
              label: key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
              amount,
              source: 'imported',
            })
            grossSalary += amount
          } else if (amount < 0) {
            deductions.push({
              code: `imported_${key}`,
              label: key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
              amount: Math.abs(amount),
              source: 'imported',
            })
          }
        })
      }

      /*  ═══════════════════════════════════════════════════════════════════
          🚧 ROUND 187 — LE RAPPEL DE LA PÉRIODE PRÉCÉDENTE

          ⚠️ POURQUOI CETTE LIGNE EXISTE.
             Une semaine qui commence le 29 juin finit le 5 juillet. Le 30 au
             soir, on ne peut pas savoir si elle dépassera 40 h — et l'article
             222 interdit d'attendre pour payer juin. Le bulletin de juin paie
             donc les jours, et celui de juillet verse la DIFFÉRENCE.

          ⚠️ CE QU'ELLE N'EST PAS.
             · Ce n'est pas un salaire : c'est une RÉGULARISATION, et l'ordre
               du bulletin doit le montrer.
             · Ce n'est pas une avance : la somme est DUE, pas prêtée.
             · Ce n'est pas un report de paiement au sens de l'article 222 :
               ce qui était exigible en juin a été payé en juin.

          ⚠️ LE CALCUL SE FAIT EN HEURES, JAMAIS EN FRANCS.
             `soldeSemainePrecedente` porte des heures supplémentaires ; la
             valorisation utilise le taux horaire de CE bulletin. Réutiliser le
             montant du mois dernier réintroduirait un taux qui n'est plus le
             bon depuis la dernière augmentation.

          ⚠️ UNE DIFFÉRENCE NÉGATIVE EST UNE RETENUE, ET ELLE EST MARQUÉE.
             Si la semaine à cheval a produit MOINS d'heures sup que le
             provisoire n'en avait payées, il faut reprendre. Ce n'est pas un
             rappel : le code de la ligne le dit (`overtime_rappel_negative`),
             pour qu'un contrôleur ne confonde pas les deux.
          ═══════════════════════════════════════════════════════════════════ */
      let rappelPeriodePrecedente = null
      /*  ⚠️ GARDE-FOU CONTRE LA DOUBLE CLÔTURE.
             Si le bulletin précédent s'était déjà déclaré `complet`, la semaine
             qu'on prétend solder aujourd'hui a déjà été soldée : verser un
             rappel la paierait deux fois. On refuse, et on le dit — c'est le
             seul cas où ce module empêche quelque chose. */
      const dejaCloturee = cloturePrecedente?.etat === 'complet'
        && soldeSemainePrecedente
        && Number(soldeSemainePrecedente.difference) !== 0
      if (dejaCloturee) {
        console.warn(
          'Rappel refusé : le bulletin précédent était déjà complet.',
          soldeSemainePrecedente,
        )
      }
      if (!dejaCloturee
        && soldeSemainePrecedente
        && Number.isFinite(Number(soldeSemainePrecedente.difference))) {
        const heuresDiff = Number(soldeSemainePrecedente.difference)
        //  ⚠️ On ne valorise QUE si un taux est disponible. Sans lui, on écrit
        //     la ligne à zéro en le DISANT, plutôt que d'inventer un montant.
        const tauxBase = salaryType === 'monthly'
          ? baseSalaryForCalculations / (this.safeNumber(settings.hourly_divisor) || 173.33)
          : 0
        const montant = Math.round(Math.abs(heuresDiff) * tauxBase)

        if (heuresDiff !== 0) {
          const positive = heuresDiff > 0
          earnings.push({
            code: positive ? 'overtime_rappel' : 'overtime_rappel_negative',
            label: positive
              ? `Rappel heures sup — semaine du ${soldeSemainePrecedente.semaineDu || '—'}`
              : `Reprise heures sup — semaine du ${soldeSemainePrecedente.semaineDu || '—'}`,
            amount: positive ? montant : -montant,
            source: 'rappel_cloture',
            details: {
              heures: Math.abs(heuresDiff),
              heuresSuppComplete: soldeSemainePrecedente.heuresSuppComplete,
              dejaPaye: soldeSemainePrecedente.dejaPaye,
              semaineDu: soldeSemainePrecedente.semaineDu || null,
              semaineAu: soldeSemainePrecedente.semaineAu || null,
              //  ⚠️ La mention est portée PAR LA LIGNE, pas seulement par le
              //     rapport du produit : un bulletin contrôlé dans deux ans
              //     doit pouvoir se défendre tout seul.
              nature: 'interpretation',
              interpretation: soldeSemainePrecedente.interpretation || null,
              valorise: tauxBase > 0,
            },
          })
        }

        rappelPeriodePrecedente = {
          ...soldeSemainePrecedente,
          montant: montant * (heuresDiff > 0 ? 1 : -1),
          valorise: tauxBase > 0,
        }
      }

      const totalEarnings = earnings.reduce((sum, e) => sum + e.amount, 0)

      // ⭐ LE MOIS DE PAIE EST TRANSMIS AU CALCUL FISCAL.
      //   Certaines retenues ne sont dues que certains mois — au Bénin, la
      //   redevance ORTB tombe sur les salaires de MARS et de JUIN. Sans
      //   cette information, le bulletin sort avec 0 F de redevance, en
      //   silence, et la déclaration à la DGI est incomplète.
      const moisDePaie = Number(String(periodStart || '').slice(5, 7)) || 0

      const taxCalculation = await TaxationService.calculateDetailedPayslip(
        employee.enterprise_id,
        employee,
        profile,
        grossSalary,
        // ⚠️ La période part AUSSI : c'est elle qui permet de ne pas retenir
        //    une couverture AMO qui prend effet plus tard (art. 10).
        { moisDePaie, periodeDebut: periodStart || null }
      )

      const fixedDeduction = salaryType === 'monthly' ? this.safeNumber(profile?.fixed_deduction) : 0

      if (fixedDeduction > 0) {
        deductions.push({
          code: 'fixed_deduction',
          label: 'Retenue fixe',
          amount: fixedDeduction,
          source: 'profile',
        })
      }

      if (taxCalculation.contributions?.employee) {
        taxCalculation.contributions.employee.forEach(contrib => {
          deductions.push({
            code: contrib.code,
            label: contrib.name,
            amount: contrib.amount,
            source: 'contribution',
            details: {
              base: contrib.base,
              rate: contrib.rate,
              is_mandatory: contrib.is_mandatory,
            },
          })
        })
      }

      if (taxCalculation.tax?.totalTax > 0) {
        deductions.push({
          code: 'income_tax',
          label: 'Impôt sur le Revenu (IRPP)',
          amount: taxCalculation.tax.totalTax,
          source: 'tax',
          details: {
            taxable_income: taxCalculation.taxableIncome,
            effective_rate: taxCalculation.tax.effectiveRate,
            brackets: taxCalculation.tax.details,
          },
        })
      }

      if (settings.deduct_absence && enCheckData?.absencesDays > 0 && salaryType === 'monthly') {
        const dailyRate = baseSalaryForCalculations / (this.safeNumber(settings.working_days_divisor) || 22)
        const absenceDeduction = Math.round(dailyRate * enCheckData.absencesDays)
        if (absenceDeduction > 0) {
          deductions.push({
            code: 'absence_deduction',
            label: `Absence (${enCheckData.absencesDays} jour${enCheckData.absencesDays > 1 ? 's' : ''})`,
            amount: absenceDeduction,
            source: 'encheck',
          })
        }
      }

      if (settings.deduct_late && enCheckData?.retardsMinutes > 0 && salaryType === 'monthly') {
        const hourlyRate = baseSalaryForCalculations / (this.safeNumber(settings.hourly_divisor) || 173.33)
        const lateDeduction = Math.round((enCheckData.retardsMinutes / 60) * hourlyRate)
        if (lateDeduction > 0) {
          deductions.push({
            code: 'late_deduction',
            label: `Retards (${enCheckData.retardsMinutes} min)`,
            amount: lateDeduction,
            source: 'encheck',
          })
        }
      }

      recurringDeductions.forEach(ded => {
        let amount = this.safeNumber(ded.monthly_amount)

        if (ded.calculation_type === 'remaining' && ded.remaining_balance !== null) {
          amount = Math.min(amount, this.safeNumber(ded.remaining_balance))
        }

        if (ded.max_percentage_of_net) {
          const maxAmount = Math.round(grossSalary * (this.safeNumber(ded.max_percentage_of_net) / 100))
          amount = Math.min(amount, maxAmount)
        }

        if (amount > 0) {
          deductions.push({
            code: `deduction_${ded.id}`,
            label: ded.name,
            amount: Math.round(amount),
            source: 'recurring_deduction',
            deduction_id: ded.id,
            category: ded.deduction_types?.category || 'other',
            details: {
              total_amount: ded.total_amount,
              remaining_balance: ded.remaining_balance,
              monthly_amount: ded.monthly_amount,
              beneficiary: ded.beneficiary_name,
            },
          })
        }
      })

      periodDeductions.forEach(ded => {
        if (ded.amount > 0) {
          deductions.push({
            code: `period_deduction_${ded.id}`,
            label: ded.name,
            amount: this.safeNumber(ded.amount),
            source: 'period_deduction',
            deduction_id: ded.id,
            reason: ded.reason,
          })
        }
      })

      const totalDeductions = deductions.reduce((sum, d) => sum + d.amount, 0)

      /*  🚧 ROUND 187 — L'ÉTAT DE CLÔTURE DU BULLETIN.
          ⚠️ Un bulletin n'est pas seulement un montant : c'est un montant
             DÉFINITIF ou PROVISOIRE. Tant qu'une semaine déborde du mois, le
             total peut encore bouger, et un bulletin muet là-dessus laisse
             croire à un solde définitif.
          ⚠️ Le découpage a besoin de la longueur des semaines : on lui donne
             les jours déjà pointés, et `calculerSemaine` reste le barème de la
             paie — ce module ne calcule aucune heure lui-même. */
      let etatCloture = null
      try {
        const decoupage = decouperLeMois({
          jours: (enCheckData?.joursPourLegal || []).map((j) => ({
            dateStr: j.dateStr,
            totalSeconds: j.totalSeconds,
          })),
          mois: String(periodStart || '').slice(0, 7),
          calculerSemaine: ({ jours: joursSemaine }) => ({
            heuresSupp: joursSemaine.reduce((a, j) => a + (j.totalSeconds || 0), 0) / 3600,
          }),
        })
        etatCloture = decoupage
          ? etatDeCloture({
            decoupage,
            /*  ⚠️ La dette est transmise en HEURES, pas en valorisation : la
                clôture n'a pas à savoir ce qu'est un taux. Elle a besoin de
                savoir s'il reste quelque chose à payer. */
            dette: heuresComplementairesEnAttente > 0
              ? { heuresEnAttente: heuresComplementairesEnAttente }
              : null,
          })
          : null
        //  ⚠️ On garde aussi les semaines elles-mêmes : c'est d'elles que le
        //     mois prochain tirera le rappel.
        if (etatCloture) {
          etatCloture = { ...etatCloture, mois: decoupage.mois, fin: decoupage.fin }
        }
      } catch (errCloture) {
        //  ⚠️ Un état de clôture illisible ne bloque pas le bulletin : il le
        //     rend NON DATE, et le dit. Refuser d'établir une paie parce qu'une
        //     borne de semaine est incalculable serait pire que le défaut.
        console.warn('État de clôture indisponible:', errCloture)
        etatCloture = {
          etat: 'inconnu',
          motif: 'L’état de clôture n’a pas pu être établi : le bulletin est émis sans cette information.',
          semainesEnAttente: [],
        }
      }
      const netSalary = Math.max(0, grossSalary - totalDeductions)
      const employerContributions = taxCalculation.contributions?.totalEmployer || 0

      return {
        employee: {
          id: employee.id,
          matricule: employee.matricule,
          first_name: employee.first_name,
          last_name: employee.last_name,
          department: employee.department,
          position: employee.position,
          enterprise_id: employee.enterprise_id,
          hire_date: employee.hire_date,
          cnps_number: employee.cnps_number,
          professional_category: employee.professional_category,
          echelon: employee.echelon,
          classification: employee.classification,
          contract_type: employee.contract_type,
        },
        profile: {
          salary_type: salaryType,
          overtime_eligible: profile?.overtime_eligible ?? null,
          base_salary: this.safeNumber(profile?.base_salary),
          hourly_rate: this.safeNumber(profile?.hourly_rate),
          daily_rate: this.safeNumber(profile?.daily_rate),
          transport_allowance: this.safeNumber(profile?.transport_allowance),
          housing_allowance: this.safeNumber(profile?.housing_allowance),
          fixed_bonus: this.safeNumber(profile?.fixed_bonus),
          fixed_deduction: fixedDeduction,
          payment_method: profile?.payment_method,
          mobile_money_provider: profile?.mobile_money_provider,
          mobile_money_number: profile?.mobile_money_number,
          bank_name: profile?.bank_name,
          bank_account: profile?.bank_account,
          iban: profile?.iban,
        },

        grossSalary: Math.round(grossSalary),
        // Le plafond de certaines retenues utilise le brut avant arrondi.
        // Conserver la valeur réellement utilisée plutôt que la reconstituer
        // à partir du montant arrondi affiché sur le bulletin.
        grossSalaryNonArrondi: grossSalary,
        netSalary: Math.round(netSalary),
        totalEarnings: Math.round(totalEarnings),
        totalDeductions: Math.round(totalDeductions),
        // ── ⭐ LE COÛT EMPLOYEUR PORTE ENFIN LES RISQUES PROFESSIONNELS ──
        //   AVANT : `grossSalary + employerContributions`. Le moteur ne
        //   connaît pas le taux de risques quand aucune cotisation « risques »
        //   n'existe en base, donc le coût était sous-estimé -- jusqu'à
        //   220 434 F/an sur EN-NOUS. Un coût trop bas fait choisir une
        //   embauche qui ne passe pas.
        //   `coutEmployeur` est calculé par TaxationService, qui sait déjà
        //   ajouter la part absente (`risquesSansCotisation`).
        employerCost: taxCalculation.coutEmployeur
          ?? Math.round(grossSalary + employerContributions),

        earnings,
        deductions,

        // ── LA VENTILATION PATRONALE, SUR LE BULLETIN REMIS ─────────────
        //   Elle vivait dans le simulateur seulement. Sans elle, le bulletin
        //   n'affiche qu'une ligne agrégée et le trou du taux de risques est
        //   invisible. `risquesNonRenseigne` est le drapeau qui le dit.
        ventilation: taxCalculation.ventilation || null,
        taux_risques_renseigne: taxCalculation.taux_risques_renseigne !== false,
        amo: taxCalculation.amo || null,
        amo_raison: taxCalculation.amo_raison || null,
        amo_historique_inconnu: taxCalculation.amo_historique_inconnu === true,
        amo_version_id: taxCalculation.amo_version_id ?? null,

        taxation: {
          contributions: taxCalculation.contributions,
          tax: taxCalculation.tax,
          taxableIncome: taxCalculation.taxableIncome,
          config: taxCalculation.config,
          // ── QUELLE VERSION DE RÈGLE A PRODUIT CES CHIFFRES ────────────────
          //   `config` ci-dessus est l'INSTANTANÉ : il prouve les montants.
          //   `config_utilisee` est la RÉFÉRENCE : elle nomme la règle.
          //   Sans elle, « voici les tranches utilisées » ne permet pas de
          //   répondre à « quelle version appliquiez-vous en avril ? ».
          //
          //   ⚠️ `connue:false` est une RÉPONSE, pas un vide : il dit qu'on ne
          //      sait pas, avec son motif. On ne le remplace jamais par la
          //      version du jour, qui pourrait être une autre.
          config_utilisee: taxCalculation.config_utilisee || null,
          //  ⚠️ LES RÈGLES SONT-ELLES DATÉES ? Un bulletin calculé faute de
          //     version connue n'est pas faux, il est NON DATÉ. Le taire
          //     reviendrait à faire passer une absence de preuve pour une
          //     preuve — le défaut qu'on a passé quatre séances à corriger.
          regles_datees: taxCalculation.regles_datees === true,
          regles_datees_motif: taxCalculation.regles_datees_motif || null,
        },

        // ═══════════════════════════════════════════════════════════════════
        // CF-2 / VD-15 — PROPAGATION DU FILET DE CONFORMITÉ FISCALE
        // ═══════════════════════════════════════════════════════════════════
        // POURQUOI : TaxationService.calculateDetailedPayslip() retourne
        // `impot_a_verifier`, `avertissement`, `fiscal_parts` et
        // `parts_non_renseignees`, et TaxationService.verifierAvantRemise(bulletin)
        // lit `bulletin.impot_a_verifier` à la racine du bulletin. Sans cette
        // propagation, un bulletin généré par PayrollService perdait son drapeau
        // « PROVISOIRE » et contournait verifierAvantRemise().
        impot_a_verifier: taxCalculation.impot_a_verifier === true,
        avertissement: taxCalculation.avertissement || null,
        fiscal_parts: taxCalculation.fiscal_parts ?? 1,
        parts_non_renseignees: taxCalculation.parts_non_renseignees === true,

        sources: {
          encheck: enCheckData || {},
          imported: importedData || {},
          overtimeSettings: enCheckData?.appliedRates || {},
        },

        periodStart,
        periodEnd,
        generatedAt: new Date().toISOString(),

        /*  🚧 ROUND 187 — CE QUE LE BULLETIN DOIT POUVOIR DIRE DE LUI-MÊME.
            ⚠️ `etat_cloture` répond à « ce bulletin est-il définitif ? ». Sans
               lui, un bulletin provisoire ne se distingue pas d'un solde.
            ⚠️ `rappel_periode_precedente` porte la régularisation ET sa
               provenance : heures, semaine, déjà payé, et la mention que
               c'est une interprétation (voir src/lib/rappelCloturePaie.js). */
        etat_cloture: etatCloture,
        rappel_periode_precedente: rappelPeriodePrecedente,
        /*  🚧 ROUND 192 — CE QUE LA PAIE A DÉCIDÉ DES HEURES COMPLÉMENTAIRES.
            ⚠️ `null` quand il n'y en a pas (temps plein, ou pays sans décompte
               hebdomadaire). Sinon : les heures, le montant s'il est versé, et
               la raison s'il ne l'est pas. Le bulletin porte donc sa propre
               justification, sans qu'il faille la reconstituer depuis l'écran. */
        heures_complementaires: valorisationHeuresComplementairesResultat
          ? {
            heures: valorisationHeuresComplementairesResultat.heures,
            /*  🔴 ROUND 198 — CE QUI RESTE DÛ APRÈS CE BULLETIN.
                ⚠️ `payable: false` ne disait pas COMBIEN d'heures n'étaient
                   pas payées quand la valorisation était partielle. Un
                   contrôleur lisait « non payable » et ne pouvait pas savoir
                   s'il s'agissait de 2 h ou de 30 h. */
            heures_en_attente: heuresComplementairesEnAttente,
            payable: valorisationHeuresComplementairesResultat.payable,
            montant: valorisationHeuresComplementairesResultat.montant,
            taux: valorisationHeuresComplementairesResultat.taux,
            raison: valorisationHeuresComplementairesResultat.raison,
            motif: valorisationHeuresComplementairesResultat.motif,
            source: valorisationHeuresComplementairesResultat.source,
            /*  ⚖️ ROUND 193 — LE DÉTAIL PAR TAUX, QUAND LE MOIS EN COMPTE DEUX.
                ⚠️ Vide sur le chemin sans historique : un bulletin ne doit pas
                   afficher « 0 tranche » là où il n'a simplement pas découpé. */
            tranches: (valorisationHeuresComplementairesResultat.tranches || []).map((t) => ({
              taux: t.taux,
              heures: t.heures,
              montant: t.montant,
              semaines: t.semaines,
              article: t.source?.article || null,
              reference: t.source?.reference || null,
              date_effet: t.source?.dateEffet || null,
            })),
            heures_non_versees: valorisationHeuresComplementairesResultat.heuresNonVersees ?? 0,
            semaines_non_versees: valorisationHeuresComplementairesResultat.semainesNonVersees || [],
            //  ⚖️ ROUND 192 (R7) — l'âge du texte qui fonde ce montant. Un
            //  bulletin doit pouvoir dire que sa majoration repose sur une
            //  convention relue il y a deux ans, ou dont on ignore la date.
            fraicheur_preuve: valorisationHeuresComplementairesResultat.fraicheurPreuve || null,
          }
          : null,
      }
    } catch (error) {
      console.error('Erreur buildPayrollSlip:', error)

      const baseSalary = this.safeNumber(profile?.base_salary)
      const fixedDeduction = this.safeNumber(profile?.fixed_deduction)

      // ⚠️ PIÈGE CORRIGÉ (CF-2 / VD-15) : en cas d'échec du calcul fiscal,
      // ce repli renvoie un bulletin sans impôt ni cotisations sociales. Il
      // DOIT obligatoirement porter `impot_a_verifier: true` et un
      // avertissement explicite pour que verifierAvantRemise() bloque toute
      // remise ou impression officielle.
      return {
        employee: {
          id: employee.id,
          matricule: employee.matricule,
          first_name: employee.first_name,
          last_name: employee.last_name,
          department: employee.department,
          position: employee.position,
          enterprise_id: employee.enterprise_id,
        },
        profile: { salary_type: profile?.salary_type || 'monthly', base_salary: baseSalary },
        grossSalary: baseSalary,
        netSalary: baseSalary - fixedDeduction,
        totalEarnings: baseSalary,
        totalDeductions: fixedDeduction,
        earnings: [{ code: 'base_salary', label: 'Salaire de base', amount: baseSalary, source: 'profile' }],
        deductions: fixedDeduction > 0
          ? [{ code: 'fixed_deduction', label: 'Retenue fixe', amount: fixedDeduction, source: 'profile' }]
          : [],
        taxation: null,
        impot_a_verifier: true,
        avertissement:
          '⚠️ Calcul fiscal incomplet (' + (error?.message || 'erreur inconnue') + '). '
          + 'Ce bulletin ne contient ni impôt ni cotisations sociales et ne doit pas être remis au salarié.',
        sources: {},
        periodStart,
        periodEnd,
        error: 'Calcul fiscal incomplet',
      }
    }
  }

  static getSocialOrganizationLabel(countryCode) {
    const map = {
      CMR: 'CNPS',
      CIV: 'CNPS',
      SEN: 'IPRES / CSS',
      MLI: 'INPS',
      BFA: 'CNSS',
      BEN: 'CNSS',
      TGO: 'CNSS',
      GAB: 'CNSS',
      COG: 'CNSS',
      COD: 'CNSS',
      FRA: 'Sécurité sociale',
    }
    return map[countryCode] || 'Organisme social'
  }

  static getImageFormatFromUrl(url) {
    if (!url) return 'PNG'
    const lower = url.toLowerCase()
    if (lower.includes('.jpg') || lower.includes('.jpeg') || lower.includes('image/jpeg')) return 'JPEG'
    if (lower.includes('.webp') || lower.includes('image/webp')) return 'WEBP'
    return 'PNG'
  }

  static async loadImageAsBase64(url) {
    return new Promise((resolve, reject) => {
      if (!url) {
        reject(new Error('URL vide'))
        return
      }

      if (url.startsWith('data:image')) {
        resolve(url)
        return
      }

      const img = new Image()
      img.crossOrigin = 'anonymous'

      img.onload = () => {
        try {
          const canvas = document.createElement('canvas')
          canvas.width = img.naturalWidth || img.width
          canvas.height = img.naturalHeight || img.height
          const ctx = canvas.getContext('2d')
          ctx.drawImage(img, 0, 0)
          resolve(canvas.toDataURL('image/png'))
        } catch (err) {
          reject(err)
        }
      }

      img.onerror = () => reject(new Error(`Impossible de charger l'image: ${url}`))
      img.src = url
    })
  }

  static async generatePayrollSlipPDF(
    slip,
    settings,
    enterpriseName,
    periodStart,
    periodEnd,
    enterpriseData = null,
    annualCumuls = null,
    leaveBalance = null
  ) {
    try {
      const doc = new jsPDF()
      const pageWidth = doc.internal.pageSize.getWidth()
      const pageHeight = doc.internal.pageSize.getHeight()
      const margin = 14
      let yPos = 12
      // Lève une erreur explicite plutôt que de produire un bulletin faux.
      const currency = CurrencyService.requireCurrency({
        enterprise: enterpriseData || slip?.details?.enterprise_data,
        settings,
      })

      const socialOrgLabel = this.getSocialLabel(settings)

      let logoLoaded = false
      const logoUrl = enterpriseData?.logo_url || slip?.details?.enterprise_data?.logo_url || ''

      if (logoUrl) {
        try {
          const logoBase64 = await this.loadImageAsBase64(logoUrl)
          const logoFormat = this.getImageFormatFromUrl(logoUrl)
          doc.addImage(logoBase64, logoFormat, margin, yPos, 28, 14, undefined, 'FAST')
          logoLoaded = true
        } catch (err) {
          console.warn('Logo non chargé:', err.message)
        }
      }

      const headerX = logoLoaded ? margin + 34 : margin

      doc.setFontSize(14)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(20, 20, 35)
      doc.text(enterpriseName || 'Entreprise', headerX, yPos + 5)

      doc.setFontSize(8)
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(100, 100, 100)

      let infoY = yPos + 10
      const address = enterpriseData?.address || slip?.details?.enterprise_data?.address
      const email = enterpriseData?.email || slip?.details?.enterprise_data?.email
      const phone = enterpriseData?.phone || slip?.details?.enterprise_data?.phone

      if (address) {
        const addrLines = doc.splitTextToSize(address, pageWidth - headerX - margin)
        doc.text(addrLines, headerX, infoY)
        infoY += addrLines.length * 4
      }

      if (email || phone) {
        const contact = [email, phone].filter(Boolean).join(' • ')
        doc.text(contact, headerX, infoY)
        infoY += 4
      }

      const infoParts = []
      if (settings.company_rccm) infoParts.push(`RCCM: ${settings.company_rccm}`)
      if (settings.company_nif) infoParts.push(`NIF: ${settings.company_nif}`)
      if (settings.company_cnps_number) {
  if (socialOrgLabel) {
    infoParts.push(`${socialOrgLabel}: ${settings.company_cnps_number}`)
  } else {
    infoParts.push(`${settings.company_cnps_number}`)
  }
}

      if (infoParts.length > 0) {
        const infoLines = doc.splitTextToSize(infoParts.join(' • '), pageWidth - headerX - margin)
        doc.text(infoLines, headerX, infoY)
        infoY += infoLines.length * 4
      }

      if (settings.company_collective_agreement) {
        const ccLines = doc.splitTextToSize(`Convention collective: ${settings.company_collective_agreement}`, pageWidth - headerX - margin)
        doc.text(ccLines, headerX, infoY)
        infoY += ccLines.length * 4
      }

      yPos = Math.max(yPos + 18, infoY + 2)

      if (settings.company_header) {
        doc.setFillColor(248, 249, 251)
        const headerLines = doc.splitTextToSize(settings.company_header, pageWidth - 2 * margin - 8)
        const blockHeight = headerLines.length * 4 + 8
        doc.roundedRect(margin, yPos, pageWidth - 2 * margin, blockHeight, 2, 2, 'F')
        doc.setFontSize(8)
        doc.setFont('helvetica', 'italic')
        doc.setTextColor(90, 90, 90)
        doc.text(headerLines, margin + 4, yPos + 5)
        yPos += blockHeight + 5
      }

      const isProvisional = Boolean(
        slip?.impot_a_verifier === true ||
        slip?.taxation?.impot_a_verifier === true ||
        slip?.details?.taxation?.impot_a_verifier === true
      )
      const provisionalWarning =
        slip?.avertissement ||
        slip?.taxation?.avertissement ||
        slip?.details?.taxation?.avertissement ||
        '⚠️ Barème fiscal à vérifier par votre comptable avant remise officielle au salarié.'

      doc.setFillColor(isProvisional ? 217 : 245, isProvisional ? 119 : 158, isProvisional ? 6 : 11)
      doc.roundedRect(margin, yPos, pageWidth - 2 * margin, 10, 2, 2, 'F')
      doc.setFontSize(12)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(255, 255, 255)
      doc.text(
        `BULLETIN DE PAIE  ·  ${currency}`,
        pageWidth / 2,
        yPos + 7,
        { align: 'center' }
      )
      yPos += 13

      if (isProvisional && !provisionalWarning.includes('Les règles d’impôt du pays')) {
        doc.setFillColor(254, 243, 199)
        doc.setDrawColor(245, 158, 11)
        //  jsPDF écrit en WinAnsi : un émoji sort en bouillie. On garde la
        //  phrase, on retire seulement ce que la police ne sait pas écrire.
        const warnLines = doc.splitTextToSize(
          texteImprimable(provisionalWarning),
          pageWidth - 2 * margin - 8
        )
        const warnHeight = warnLines.length * 3.8 + 6
        doc.roundedRect(margin, yPos, pageWidth - 2 * margin, warnHeight, 2, 2, 'FD')
        doc.setFontSize(7.5)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(146, 64, 14)
        doc.text(warnLines, margin + 4, yPos + 4.5)
        yPos += warnHeight + 4
      }

      doc.setFontSize(10)
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(60, 60, 60)
      const periodLabel = new Date(periodStart + 'T12:00:00Z').toLocaleDateString('fr-FR', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
      doc.text(`Période : ${periodLabel.charAt(0).toUpperCase() + periodLabel.slice(1)}`, pageWidth / 2, yPos, { align: 'center' })
      yPos += 8

      doc.setFillColor(245, 245, 248)
      doc.roundedRect(margin, yPos, pageWidth - 2 * margin, 34, 3, 3, 'F')

      const empColWidth = (pageWidth - 2 * margin) / 2
      doc.setFontSize(11)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(20, 20, 35)
      doc.text(`${slip.employee.first_name} ${slip.employee.last_name}`, margin + 5, yPos + 7)

      doc.setFontSize(8)
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(80, 80, 80)
      doc.text(`Matricule : ${slip.employee.matricule || '—'}`, margin + 5, yPos + 13)
      doc.text(`Poste : ${slip.employee.position || 'Employé'}`, margin + 5, yPos + 18)
      doc.text(`Département : ${slip.employee.department || '—'}`, margin + 5, yPos + 23)

      if (slip.employee.hire_date) {
        const hireDate = new Date(slip.employee.hire_date).toLocaleDateString('fr-FR')
        doc.text(`Embauche : ${hireDate}`, margin + 5, yPos + 28)
      }

      const rightColX = margin + empColWidth + 5
      const modeLabels = { monthly: 'Mensuel', hourly: 'Horaire', daily: 'Journalier' }
      const modeLabel = modeLabels[slip.profile?.salary_type] || 'Mensuel'
      doc.text(`Mode : ${modeLabel}`, rightColX, yPos + 8)

      if (slip.employee.cnps_number) {
  const employeeSocialText = socialOrgLabel
    ? `${socialOrgLabel} salarié : ${slip.employee.cnps_number}`
    : `${slip.employee.cnps_number}`

  doc.text(employeeSocialText, rightColX, yPos + 13)
}
      if (slip.employee.classification) {
        doc.text(`Classification : ${slip.employee.classification}`, rightColX, yPos + 18)
      }
      if (slip.employee.professional_category) {
        doc.text(`Catégorie : ${slip.employee.professional_category}`, rightColX, yPos + 23)
      }
      if (slip.sources?.encheck?.workedDays !== undefined) {
        doc.text(`Jours travaillés : ${slip.sources.encheck.workedDays}`, rightColX, yPos + 28)
      }

      yPos += 40

      doc.setFontSize(10)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(16, 185, 129)
      doc.text('GAINS', margin, yPos)
      yPos += 5
      doc.setDrawColor(16, 185, 129)
      doc.line(margin, yPos, pageWidth - margin, yPos)
      yPos += 5

      slip.earnings.forEach(earning => {
        if (yPos > pageHeight - 70) {
          doc.addPage()
          yPos = 20
        }
        doc.setFontSize(8)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(60, 60, 60)
        doc.text(earning.label, margin + 2, yPos)
        doc.setTextColor(16, 185, 129)
        doc.text(this.formatMoney(earning.amount, currency), pageWidth - margin - 2, yPos, { align: 'right' })
        yPos += 5
      })

      yPos += 2
      doc.setDrawColor(200, 200, 200)
      doc.line(margin, yPos, pageWidth - margin, yPos)
      yPos += 5

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9)
      doc.setTextColor(20, 20, 35)
      doc.text('Salaire brut', margin + 2, yPos)
      doc.text(this.formatMoney(slip.grossSalary, currency), pageWidth - margin - 2, yPos, { align: 'right' })
      yPos += 10

      if (yPos > pageHeight - 60) { doc.addPage(); yPos = 20 }

      doc.setFontSize(10)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(239, 68, 68)
      doc.text('RETENUES', margin, yPos)
      yPos += 5
      doc.setDrawColor(239, 68, 68)
      doc.line(margin, yPos, pageWidth - margin, yPos)
      yPos += 5

      if (slip.deductions && slip.deductions.length > 0) {
        slip.deductions.forEach(deduction => {
          if (yPos > pageHeight - 60) { doc.addPage(); yPos = 20 }

          doc.setFontSize(8)
          doc.setFont('helvetica', 'normal')
          doc.setTextColor(60, 60, 60)
          doc.text(deduction.label, margin + 2, yPos)
          doc.setTextColor(239, 68, 68)
          doc.text(`- ${this.formatMoney(deduction.amount, currency)}`, pageWidth - margin - 2, yPos, { align: 'right' })
          yPos += 5

          if (deduction.source === 'contribution' && deduction.details?.rate) {
            doc.setFontSize(7)
            doc.setTextColor(130, 130, 130)
            doc.text(`  Base : ${this.formatMoney(deduction.details.base, currency)} × ${deduction.details.rate}%`, margin + 6, yPos)
            yPos += 4
          }

          if (deduction.source === 'recurring_deduction' && deduction.details?.remaining_balance) {
            doc.setFontSize(7)
            doc.setTextColor(130, 130, 130)
            const newBalance = Math.max(0, deduction.details.remaining_balance - deduction.amount)
            doc.text(`  Solde estimé après cette retenue : ${this.formatMoney(newBalance, currency)}`, margin + 6, yPos)
            yPos += 4
          }
        })
      } else {
        doc.setFontSize(8)
        doc.setTextColor(150, 150, 150)
        doc.text('Aucune retenue', margin + 2, yPos)
        yPos += 5
      }

      yPos += 5

      if (yPos > pageHeight - 45) { doc.addPage(); yPos = 20 }
      doc.setFillColor(16, 185, 129)
      doc.roundedRect(margin, yPos, pageWidth - 2 * margin, 14, 3, 3, 'F')
      doc.setFontSize(12)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(255, 255, 255)
      doc.text('NET À PAYER', margin + 6, yPos + 9)
      doc.text(this.formatMoney(slip.netSalary, currency), pageWidth - margin - 6, yPos + 9, { align: 'right' })
      yPos += 20

      if (slip.taxation) {
        if (yPos > pageHeight - 50) { doc.addPage(); yPos = 20 }

        doc.setFontSize(9)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(139, 92, 246)
        doc.text('RÉCAPITULATIF FISCAL', margin, yPos)
        yPos += 5
        doc.setDrawColor(139, 92, 246)
        doc.line(margin, yPos, pageWidth - margin, yPos)
        yPos += 5

        doc.setFontSize(8)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(80, 80, 80)

        const fiscalItems = [
          ['Salaire brut', this.formatMoney(slip.grossSalary, currency)],
          ['Cotisations salariales', `- ${this.formatMoney(slip.taxation.contributions?.totalEmployee || 0, currency)}`],
          ['Net imposable', this.formatMoney((slip.grossSalary || 0) - (slip.taxation.contributions?.totalEmployee || 0), currency)],
          ['Impôt (IRPP)', `- ${this.formatMoney(slip.taxation.tax?.totalTax || 0, currency)}`],
          ['Taux effectif', `${slip.taxation.tax?.effectiveRate || 0}%`],
        ]

        fiscalItems.forEach(([label, value]) => {
          doc.text(label, margin + 2, yPos)
          doc.text(value, pageWidth - margin - 2, yPos, { align: 'right' })
          yPos += 5
        })

        if (slip.taxation.contributions?.totalEmployer > 0) {
          yPos += 2
          doc.setTextColor(100, 100, 100)
          doc.text('Cotisations patronales (info)', margin + 2, yPos)
          doc.text(this.formatMoney(slip.taxation.contributions.totalEmployer, currency), pageWidth - margin - 2, yPos, { align: 'right' })
          yPos += 5
        }

        yPos += 5
      }

      const cumuls = annualCumuls || slip?.details?.annual_cumuls
      if (cumuls && cumuls.slipCount > 0) {
        if (yPos > pageHeight - 40) { doc.addPage(); yPos = 20 }

        doc.setFontSize(9)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(245, 158, 11)
        doc.text(`CUMULS ANNUELS (${cumuls.slipCount} mois)`, margin, yPos)
        yPos += 5
        doc.setDrawColor(245, 158, 11)
        doc.line(margin, yPos, pageWidth - margin, yPos)
        yPos += 5

        doc.setFontSize(8)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(80, 80, 80)

        const cumulItems = [
          [`Brut cumulé`, this.formatMoney(cumuls.grossTotal, currency)],
          [`Net cumulé`, this.formatMoney(cumuls.netTotal, currency)],
          [`Cotisations cumulées`, this.formatMoney(cumuls.employeeContribTotal, currency)],
          [`Impôt cumulé`, this.formatMoney(cumuls.taxTotal, currency)],
        ]

        const colWidth = (pageWidth - 2 * margin) / 2
        cumulItems.forEach((item, index) => {
          const col = index % 2
          const row = Math.floor(index / 2)
          const x = margin + col * colWidth + 2
          const y = yPos + row * 5
          doc.text(`${item[0]} : ${item[1]}`, x, y)
        })

        yPos += Math.ceil(cumulItems.length / 2) * 5 + 5
      }

      const leave = leaveBalance || slip?.details?.leave_balance
      if (leave) {
        if (yPos > pageHeight - 25) { doc.addPage(); yPos = 20 }

        doc.setFillColor(240, 242, 255)
        doc.roundedRect(margin, yPos, pageWidth - 2 * margin, 10, 2, 2, 'F')

        doc.setFontSize(8)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(99, 102, 241)
        doc.text(`Congés : ${leave.remaining}j restants / ${leave.acquired}j acquis (${leave.taken}j pris)`, margin + 4, yPos + 6)
        yPos += 15
      }

      if (slip.profile?.payment_method || slip.profile?.mobile_money_provider || slip.profile?.bank_name) {
        if (yPos > pageHeight - 20) { doc.addPage(); yPos = 20 }

        doc.setFontSize(8)
        doc.setTextColor(100, 100, 100)
        let paymentText = 'Mode de paiement : '

        if (slip.profile.mobile_money_provider && slip.profile.mobile_money_number) {
          paymentText += `${slip.profile.mobile_money_provider} — ${slip.profile.mobile_money_number}`
        } else if (slip.profile.bank_name) {
          paymentText += `Virement bancaire — ${slip.profile.bank_name}`
          if (slip.profile.bank_account) paymentText += ` (${slip.profile.bank_account})`
        } else {
          paymentText += slip.profile.payment_method || 'Non spécifié'
        }

        doc.text(paymentText, margin, yPos)
        yPos += 8
      }

      //  ── LA PROVENANCE SUR LE BULLETIN REMIS ────────────────────────────
      //   ⚠️ Un bulletin sans provenance est un bulletin qu'on ne peut pas
      //      défendre en contrôle : « d'où viennent ces tranches ? » n'a pas
      //      de réponse imprimée. On l'écrit EN PETIT, sous les montants —
      //      c'est une référence, pas un chiffre de paie.
      //   `connue:false` est IMPRIMÉ tel quel : ne rien écrire laisserait
      //      croire que la question ne se pose pas.
      {
        const prov = provenanceBulletin(slip?.details?.taxation?.config_utilisee)
        if (yPos > pageHeight - 30) { doc.addPage(); yPos = 20 }
        doc.setFontSize(7)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(110, 110, 110)
        const lignes = doc.splitTextToSize(
          `${prov.titre} — ${prov.detail}`,
          pageWidth - 2 * margin,
        )
        doc.text(lignes, margin, yPos)
        yPos += lignes.length * 3 + 6
      }

      if (settings.company_footer) {
        if (yPos > pageHeight - 35) { doc.addPage(); yPos = 20 }

        const footerLines = doc.splitTextToSize(settings.company_footer, pageWidth - 2 * margin - 8)
        const blockHeight = footerLines.length * 4 + 8
        doc.setFillColor(248, 249, 251)
        doc.roundedRect(margin, yPos, pageWidth - 2 * margin, blockHeight, 2, 2, 'F')
        doc.setFontSize(8)
        doc.setFont('helvetica', 'italic')
        doc.setTextColor(90, 90, 90)
        doc.text(footerLines, margin + 4, yPos + 5)
        yPos += blockHeight + 6
      }

      const sig1 = settings.signatory1_signature || settings.signature_image
      const sig2 = settings.signatory2_signature
      const stamp = settings.company_stamp
      const sig1Name = settings.signatory1_name || settings.signature_name || ''
      const sig1Title = settings.signatory1_title || 'Responsable paie'
      const sig2Name = settings.signatory2_name || ''
      const sig2Title = settings.signatory2_title || ''
      const hasAnySignature = sig1 || sig2 || stamp || sig1Name || sig2Name

      if (hasAnySignature) {
        const signatureBlockHeight = 55
        if (yPos > pageHeight - signatureBlockHeight - 18) {
          doc.addPage()
          yPos = 20
        }

        const signatureDate = new Date().toLocaleDateString('fr-FR', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })

        doc.setFontSize(8)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(100, 100, 100)
        doc.text(`Fait le ${signatureDate}`, pageWidth - margin, yPos, { align: 'right' })
        yPos += 8

        const zoneWidth = (pageWidth - 2 * margin) / 3
        const sig1X = margin
        const stampX = margin + zoneWidth
        const sig2X = margin + 2 * zoneWidth

        const sigMaxWidth = zoneWidth - 10
        const sigMaxHeight = 24
        const stampMaxSize = 30

        if (sig1) {
          try {
            const sig1Base64 = await this.loadImageAsBase64(sig1)
            const sig1Format = this.getImageFormatFromUrl(sig1)
            doc.addImage(sig1Base64, sig1Format, sig1X + 5, yPos, sigMaxWidth, sigMaxHeight, undefined, 'FAST')
          } catch (err) {
            console.warn('Signature 1 non chargée:', err.message)
          }
        }

        if (stamp) {
          try {
            const stampBase64 = await this.loadImageAsBase64(stamp)
            const stampFormat = this.getImageFormatFromUrl(stamp)
            const stampCenterX = stampX + (zoneWidth - stampMaxSize) / 2
            doc.addImage(stampBase64, stampFormat, stampCenterX, yPos - 3, stampMaxSize, stampMaxSize, undefined, 'FAST')
          } catch (err) {
            console.warn('Cachet non chargé:', err.message)
          }
        }

        if (sig2) {
          try {
            const sig2Base64 = await this.loadImageAsBase64(sig2)
            const sig2Format = this.getImageFormatFromUrl(sig2)
            doc.addImage(sig2Base64, sig2Format, sig2X + 5, yPos, sigMaxWidth, sigMaxHeight, undefined, 'FAST')
          } catch (err) {
            console.warn('Signature 2 non chargée:', err.message)
          }
        }

        yPos += sigMaxHeight + 3

        doc.setDrawColor(180, 180, 180)
        doc.setLineWidth(0.3)

        if (sig1 || sig1Name) doc.line(sig1X + 5, yPos, sig1X + sigMaxWidth, yPos)
        if (sig2 || sig2Name) doc.line(sig2X + 5, yPos, sig2X + sigMaxWidth, yPos)

        yPos += 4

        doc.setFontSize(8)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(60, 60, 60)

        if (sig1Name) doc.text(sig1Name, sig1X + 5 + sigMaxWidth / 2, yPos, { align: 'center' })
        if (sig2Name) doc.text(sig2Name, sig2X + 5 + sigMaxWidth / 2, yPos, { align: 'center' })

        yPos += 4

        doc.setFontSize(7)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(120, 120, 120)

        if (sig1Title) doc.text(sig1Title, sig1X + 5 + sigMaxWidth / 2, yPos, { align: 'center' })
        if (sig2Title) doc.text(sig2Title, sig2X + 5 + sigMaxWidth / 2, yPos, { align: 'center' })
      }

      const legalMention =
        settings.legal_mention ||
        'Ce bulletin de paie doit être conservé sans limitation de durée.'

      const mentionLines = doc.splitTextToSize(legalMention, pageWidth - 2 * margin)
      doc.setFontSize(6)
      doc.setFont('helvetica', 'italic')
      doc.setTextColor(150, 150, 150)
      const mentionY = pageHeight - 8 - ((mentionLines.length - 1) * 3)
      doc.text(mentionLines, pageWidth / 2, mentionY, { align: 'center' })

      doc.setFontSize(5)
      doc.setTextColor(200, 200, 200)
      doc.text('Généré par En-Check', pageWidth / 2, pageHeight - 3, { align: 'center' })

      const fileName = `bulletin_paie_${slip.employee.matricule || slip.employee.id}_${periodStart.replace(/-/g, '')}.pdf`
      doc.save(fileName)

      return true
    } catch (error) {
      console.error('Erreur génération PDF:', error)
      return false
    }
  }

  static async logAuditAction({
    enterpriseId,
    action,
    entityType,
    entityId,
    employeeId,
    periodStart,
    periodEnd,
    oldValues,
    newValues,
    metadata,
    performedBy,
  }) {
    try {
      await db().from('payroll_audit_logs').insert({
        enterprise_id: enterpriseId,
        action,
        entity_type: entityType,
        entity_id: entityId,
        employee_id: employeeId,
        period_start: periodStart,
        period_end: periodEnd,
        old_values: oldValues || null,
        new_values: newValues || null,
        metadata: metadata || null,
        performed_by: performedBy || null,
        performed_at: new Date().toISOString(),
      })
    } catch (err) {
      console.error('Erreur audit log:', err)
    }
  }

  static formatDate(dateStr) {
    if (!dateStr) return '-'
    return new Date(dateStr + 'T12:00:00Z').toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    })
  }

  static async getTemplatesForEnterprise() {
    try {
      const [allowanceTemplates, deductionTemplates] = await Promise.all([
        db().from('allowance_type_templates').select('*').order('display_order', { ascending: true }),
        db().from('deduction_type_templates').select('*').order('display_order', { ascending: true }),
      ])

      return {
        allowanceTemplates: allowanceTemplates.data || [],
        deductionTemplates: deductionTemplates.data || [],
      }
    } catch (err) {
      console.error('Erreur chargement templates:', err)
      return { allowanceTemplates: [], deductionTemplates: [] }
    }
  }

  static async initializeTypesFromTemplates(enterpriseId) {
    try {
      const { allowanceTemplates, deductionTemplates } = await this.getTemplatesForEnterprise()

      if (allowanceTemplates.length > 0) {
        const allowancePayload = allowanceTemplates.map(t => ({
          enterprise_id: enterpriseId,
          code: t.code,
          name: t.name,
          description: t.description,
          category: t.category,
          calculation_type: t.calculation_type,
          is_taxable: t.is_taxable,
          is_subject_to_contributions: t.is_subject_to_contributions,
          is_recurring: t.is_recurring,
          display_order: t.display_order,
          is_active: true,
        }))

        await db()
          .from('allowance_types')
          .upsert(allowancePayload, { onConflict: 'enterprise_id,code' })
      }

      if (deductionTemplates.length > 0) {
        const deductionPayload = deductionTemplates.map(t => ({
          enterprise_id: enterpriseId,
          code: t.code,
          name: t.name,
          description: t.description,
          category: t.category,
          calculation_type: t.calculation_type,
          is_recurring: t.is_recurring,
          is_priority: t.is_priority,
          display_order: t.display_order,
          is_active: true,
        }))

        await db()
          .from('deduction_types')
          .upsert(deductionPayload, { onConflict: 'enterprise_id,code' })
      }

      return true
    } catch (err) {
      console.error('Erreur initialisation types:', err)
      return false
    }
  }
}

export default PayrollService