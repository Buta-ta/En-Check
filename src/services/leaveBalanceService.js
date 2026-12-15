// src/services/leaveBalanceService.js
import { db } from '../lib/db'
import HolidayService from './holidayService'
import { reglePays, DOMAINE_CONGES } from '../lib/conformiteTempsTravail'

function normalizeLeaveConfig(data) {
  return {
    leave_days_per_month: parseFloat(data?.leave_days_per_month) || 1.75,
    //  ⚖️ ROUND 176 — D'OÙ VIENT LE 1,75 PAR DÉFAUT ?
    //
    //  ⚠️ DE NULLE PART DE LÉGAL. C'est 21 jours par an : un chiffre de
    //     convention, pas le droit béninois. L'article 158 du Code du travail
    //     donne 2 jours ouvrables par mois, soit 24 jours pour 12 mois.
    //
    //     L'écart est de 3 jours par salarié et par an sur le seul taux de
    //     base — et jusqu'à 9 jours si l'entreprise croyait être à 30.
    //
    //  ⚠️ Ce module ne CHANGE pas le réglage enregistré : une entreprise qui a
    //     choisi 1,75 l'a peut-être fait exprès (convention plus favorable au
    //     repos ? non — moins favorable au salarié). Le défaut ne doit donc
    //     pas être écrasé en silence. Il est SIGNALÉ, et la fiche pays dit ce
    //     que la loi demande.
    annual_leave_cap: parseInt(data?.annual_leave_cap) || 30,
    leave_carry_over: !!data?.leave_carry_over,
    leave_reference_date: data?.leave_reference_date || 'hire_date',
  }
}

function countCalendarDays(startStr, endStr) {
  if (!startStr || !endStr) return 0
  const diff = Math.ceil((new Date(endStr) - new Date(startStr)) / (1000 * 60 * 60 * 24)) + 1
  return diff > 0 ? diff : 0
}

//  ⚖️ 16/12 — LE PLANCHER LÉGAL PILOTE LE CALCUL, PAS SEULEMENT LE COMMENTAIRE.
//  La fiche pays donne le minimum (Bénin : 2 j ouvrables/mois, art. 158). La loi
//  est un plancher : une entreprise ne peut pas accorder MOINS, donc un réglage
//  inférieur est remonté au plancher pour le calcul. Le réglage saisi reste
//  intact en base et est gardé dans `calculation_details` pour l'écran.
//  Un pays dont la fiche ne fixe pas de taux : aucun plancher, le réglage tel quel.
export function plancherLegalConges(codePays) {
  const regle = codePays ? reglePays(codePays, DOMAINE_CONGES, 'acquisition_mensuelle') : null
  const valeur = regle ? Number(regle.valeur) : NaN
  if (!Number.isFinite(valeur)) return null
  return { mensuel: valeur, article: regle.article || null }
}

// Taux affiché quand aucun réglage n'est saisi : le plancher de la fiche pays,
// et seulement à défaut de fiche le standard historique du produit (1,75).
export function tauxDefautConges(codePays) {
  return plancherLegalConges(codePays)?.mensuel ?? 1.75
}

class LeaveBalanceService {
  async getEnterpriseLeaveConfig(enterpriseId) {
    const { data, error } = await db()
      .from('payroll_settings')
      .select('leave_days_per_month, annual_leave_cap, leave_carry_over, leave_reference_date')
      .eq('enterprise_id', enterpriseId)
      .maybeSingle()

    if (error) throw error

    return normalizeLeaveConfig(data)
  }

  // Le portail ne peut ni lire toute la configuration de paie ni écrire les
  // soldes. Cette RPC ne renvoie que les paramètres de congés de sa session.
  async getEmployeeLeaveConfig(employeeId, enterpriseId) {
    const { data, error } = await db().rpc('encheck_employee_leave_config').maybeSingle()
    if (error) throw error
    if (!data || data.employee_id !== employeeId || data.enterprise_id !== enterpriseId) {
      throw new Error('Configuration de congés inaccessible pour cet employé')
    }
    return normalizeLeaveConfig(data)
  }

  async calculateBalance(employeeId, year = new Date().getFullYear(), { employeeReadOnly = false } = {}) {
    const { data: employee, error: employeeError } = await db()
      .from('employees')
      .select('id, enterprise_id, hire_date, first_name, last_name, is_active')
      .eq('id', employeeId)
      .single()

    if (employeeError || !employee) {
      throw new Error('Employé introuvable')
    }

    const config = employeeReadOnly
      ? await this.getEmployeeLeaveConfig(employeeId, employee.enterprise_id)
      : await this.getEnterpriseLeaveConfig(employee.enterprise_id)

    const yearStart = `${year}-01-01`
    const yearEnd = `${year}-12-31`

    let monthsWorked = 0

    if (config.leave_reference_date === 'hire_date' && employee.hire_date) {
      const hireDate = new Date(employee.hire_date + 'T12:00:00Z')
      const refStart = hireDate.getUTCFullYear() > year
        ? null
        : hireDate.getUTCFullYear() === year
          ? hireDate
          : new Date(`${year}-01-01T12:00:00Z`)

      if (refStart) {
        const endRef = new Date(`${year}-12-31T12:00:00Z`)
        monthsWorked =
          (endRef.getUTCFullYear() - refStart.getUTCFullYear()) * 12 +
          (endRef.getUTCMonth() - refStart.getUTCMonth()) + 1
      }
    } else {
      monthsWorked = 12
    }

    monthsWorked = Math.max(0, monthsWorked)

    const { data: entrepriseCongés } = await db()
      .from('enterprises')
      .select('country_code')
      .eq('id', employee.enterprise_id)
      .maybeSingle()
    const plancherLegal = plancherLegalConges(entrepriseCongés?.country_code)
    const tauxConfigure = Number(config.leave_days_per_month)
    const tauxRemonteAuPlancher = Boolean(plancherLegal && tauxConfigure < plancherLegal.mensuel)
    const tauxApplique = tauxRemonteAuPlancher ? plancherLegal.mensuel : tauxConfigure

    const totalAcquiredRaw = monthsWorked * tauxApplique
    const totalAcquired = Math.min(
      Math.round(totalAcquiredRaw * 100) / 100,
      config.annual_leave_cap
    )

    const holidayList = await HolidayService.getHolidaysForEnterprise(employee.enterprise_id, year, { strict: employeeReadOnly })
    const holidaySet = HolidayService.buildHolidaySet((holidayList || []).filter(h => !h.is_worked))

    // ═══════════════════════════════════════════════════════════
    // ✅ CALCUL DES JOURS PRIS (absences approuvées)
    // ═══════════════════════════════════════════════════════════
    const { data: approvedAbsences, error: approvedError } = await db()
      .from('absences')
      .select('start_date, end_date, reason, status, count_holidays_as_leave')
      .eq('employee_id', employeeId)
      .gte('start_date', yearStart)
      .lte('end_date', yearEnd)
      .in('status', ['approuve', 'approved', 'Approuvée'])
      .eq('reason', 'conge')

    if (approvedError) throw approvedError

    // ═══════════════════════════════════════════════════════════
    // ✅ CALCUL DES JOURS EN ATTENTE (leave_requests en_attente)
    // ═══════════════════════════════════════════════════════════
    const { data: pendingRequests, error: pendingError } = await db()
      .from('leave_requests')
      .select('start_date, end_date, leave_type')
      .eq('employee_id', employeeId)
      .gte('start_date', yearStart)
      .lte('end_date', yearEnd)
      .eq('status', 'en_attente')
      .eq('leave_type', 'conge_paye')

    if (pendingError) throw pendingError

    let totalTaken = 0
    let totalPendingWorkingDays = 0
    let totalPendingCalendarDays = 0

    // Calcul jours pris (absences approuvées)
    for (const absence of approvedAbsences || []) {
      const days = absence.count_holidays_as_leave
        ? countCalendarDays(absence.start_date, absence.end_date)
        : HolidayService.countWorkingDays(absence.start_date, absence.end_date, holidaySet, true)
      totalTaken += days
    }

    // ✅ CALCUL JOURS EN ATTENTE (jours ouvrés ET calendaires)
    for (const request of pendingRequests || []) {
      const workingDays = HolidayService.countWorkingDays(
        request.start_date,
        request.end_date,
        holidaySet,
        true
      )
      const calendarDays = countCalendarDays(request.start_date, request.end_date)
      
      totalPendingWorkingDays += workingDays
      totalPendingCalendarDays += calendarDays
    }

    const totalPending = totalPendingWorkingDays

    // Report de l'année précédente si activé
    let carryOverPrevious = 0
    if (config.leave_carry_over) {
      const { data: previousBalance, error: previousError } = await db()
        .from('employee_leave_balances')
        .select('balance')
        .eq('employee_id', employeeId)
        .eq('year', year - 1)
        .maybeSingle()

      if (previousError) throw previousError
      carryOverPrevious = Math.max(0, parseFloat(previousBalance?.balance) || 0)
    }

    const balance = Math.round((totalAcquired + carryOverPrevious - totalTaken - totalPending) * 100) / 100

    const payload = {
      employee_id: employeeId,
      enterprise_id: employee.enterprise_id,
      year,
      total_acquired: totalAcquired,
      total_taken: totalTaken,
      total_pending: totalPending,
      pending_calendar_days: totalPendingCalendarDays,  // ✅ NOUVEAU
      balance,
      carry_over_previous: carryOverPrevious,
      calculation_details: {
        employee_name: `${employee.first_name || ''} ${employee.last_name || ''}`.trim(),
        months_worked: monthsWorked,
        leave_days_per_month: tauxApplique,
        taux_configure: tauxConfigure,
        plancher_legal_mensuel: plancherLegal?.mensuel ?? null,
        plancher_legal_article: plancherLegal?.article ?? null,
        taux_remonte_au_plancher: tauxRemonteAuPlancher,
        annual_leave_cap: config.annual_leave_cap,
        leave_reference_date: config.leave_reference_date,
        leave_carry_over: config.leave_carry_over,
      },
      last_calculated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    if (!employeeReadOnly) {
      const { error: upsertError } = await db()
        .from('employee_leave_balances')
        .upsert(payload, { onConflict: 'employee_id,year' })
      if (upsertError) throw upsertError
    }

    return payload
  }

  async getBalance(employeeId, year = new Date().getFullYear()) {
    const { data, error } = await db()
      .from('employee_leave_balances')
      .select('*')
      .eq('employee_id', employeeId)
      .eq('year', year)
      .maybeSingle()

    if (error) {
      console.error('Erreur récupération solde congé:', error)
      throw error
    }

    return data || {
      employee_id: employeeId,
      year,
      total_acquired: 0,
      total_taken: 0,
      total_pending: 0,
      pending_calendar_days: 0,  // ✅ NOUVEAU
      balance: 0,
      carry_over_previous: 0,
      calculation_details: null,
    }
  }

  async getOrCalculateBalance(employeeId, year = new Date().getFullYear()) {
    // ✅ CHANGEMENT : Toujours recalculer pour avoir les données à jour
    return this.calculateBalance(employeeId, year)
  }

  async recalculateAllBalances(enterpriseId, year = new Date().getFullYear()) {
    const { data: employees, error } = await db()
      .from('employees')
      .select('id')
      .eq('enterprise_id', enterpriseId)
      .eq('is_active', true)

    if (error) throw error

    let success = 0
    let failed = 0

    for (const employee of employees || []) {
      try {
        await this.calculateBalance(employee.id, year)
        success++
      } catch (err) {
        console.error(`Erreur recalcul employé ${employee.id}:`, err)
        failed++
      }
    }

    return {
      total: (employees || []).length,
      success,
      failed,
    }
  }

  async recalculateForEmployee(employeeId, year = new Date().getFullYear()) {
    return this.calculateBalance(employeeId, year)
  }

  async getEnterpriseBalances(enterpriseId, year = new Date().getFullYear()) {
    const { data, error } = await db()
      .from('employee_leave_balances')
      .select(`
        *,
        employees (
          id,
          first_name,
          last_name,
          matricule,
          department,
          position,
          hire_date,
          is_active,
          photo_url
        )
      `)
      .eq('enterprise_id', enterpriseId)
      .eq('year', year)
      .order('employee_id')

    if (error) throw error
    return data || []
  }
}

export default new LeaveBalanceService()
// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ ROUND 176 — CE QUE L'ENTREPRISE RÈGLE, FACE À CE QUE LA LOI EXIGE
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CE N'EST PAS UN CONTRÔLE DE PLUS. C'est la réponse à une question que
//     personne ne posait : « 1,75 jour par mois, c'est légal au Bénin ? »
//     Non. L'article 158 donne 2 jours ouvrables, et la convention collective
//     ne peut pas descendre en dessous d'un plancher légal.
//
//  ⚠️ ET LE VERDICT N'EST PAS « CONFORME / NON CONFORME ». Trois états, comme
//     partout dans ce dépôt : au-dessus du plancher (favorable, donc légal),
//     au plancher (le minimum), en dessous (infraction).
//
//  ⚠️ AUCUN RÉGLAGE N'EST MODIFIÉ ICI. Un module de lecture qui écrirait un
//     réglage changerait des soldes de congés sans que personne ne l'ait
//     demandé — et une entreprise pourrait se retrouver avec un droit
//     augmenté qu'elle n'a pas les moyens de payer.
export function confronterCongesAuPlancher(codePays, config = {}) {
  if (!codePays) {
    return {
      connu: false,
      texte: "Le pays de l'entreprise n'est pas renseigné : aucune comparaison.",
    }
  }

  const regleMensuelle = reglePays(codePays, DOMAINE_CONGES, 'acquisition_mensuelle')
  const reglePlafond = reglePays(codePays, DOMAINE_CONGES, 'plafond_total')

  if (!regleMensuelle) {
    return {
      connu: false,
      texte: `La fiche ${codePays} ne déclare pas de taux d'acquisition : aucune comparaison.`,
    }
  }

  const plancherMensuel = Number(regleMensuelle.valeur)
  const applique = parseFloat(config.leave_days_per_month)
  const appliqueEffectif = Number.isFinite(applique) ? applique : null

  //  ⚠️ PAS DE RÉGLAGE D'ENTREPRISE ≠ RÉGLAGE À ZÉRO.
  //     Sans réglage, l'écart porte sur le DÉFAUT DU PRODUIT (1,75), et le
  //     texte doit le dire — sinon l'écran accuse une entreprise qui n'a
  //     simplement rien saisi.
  const regleAppliquee = appliqueEffectif === null ? 1.75 : appliqueEffectif
  const estLeDefautProduit = appliqueEffectif === null

  const annuelApplique = regleAppliquee * 12
  const annuelPlancher = plancherMensuel * 12
  const ecartAnnuel = annuelApplique - annuelPlancher

  const sens = ecartAnnuel < 0 ? 'INFRACTION' : ecartAnnuel > 0 ? 'FAVORABLE' : 'PLANCHER'

  const plafond = reglePlafond && Number.isFinite(Number(reglePlafond.valeur))
    ? Number(reglePlafond.valeur)
    : null

  return {
    connu: true,
    pays: codePays,
    plancherMensuel,
    plancherAnnuel: annuelPlancher,
    article: regleMensuelle.article || null,
    appliqueMensuel: regleAppliquee,
    appliqueAnnuel: annuelApplique,
    estLeDefautProduit,
    plafondLegal: plafond,
    ecartAnnuel,
    sens,
    texte: estLeDefautProduit
      ? `Aucun réglage d'entreprise : le produit applique son défaut de `
        + `${regleAppliquee} j/mois, soit ${annuelApplique} j par an. `
        + `La loi (${regleMensuelle.article || 'art. 158'}) en donne ${plancherMensuel}, `
        + `soit ${annuelPlancher} j. Écart : ${ecartAnnuel > 0 ? '+' : ''}${ecartAnnuel} j.`
      : sens === 'INFRACTION'
        ? `${regleAppliquee} j/mois (${annuelApplique} j/an) est EN DESSOUS du plancher `
          + `légal de ${plancherMensuel} j/mois (${annuelPlancher} j/an) — `
          + `${regleMensuelle.article || 'art. 158'}. Écart : ${ecartAnnuel} j par salarié et par an.`
        : sens === 'FAVORABLE'
          ? `${regleAppliquee} j/mois (${annuelApplique} j/an) est au-dessus du plancher de `
            + `${plancherMensuel} j/mois : c'est plus favorable, donc légal.`
          : `${regleAppliquee} j/mois : exactement le plancher légal.`,
  }
}
