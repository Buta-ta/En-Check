import { causeRejetBase } from './ecritureHorairesEmploye'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function modifierVerrouCasePlanning(client, {
  enterpriseId, employeeId, date, verrouille, instantane = null, motif = null,
}) {
  if (!client?.rpc || !UUID.test(enterpriseId || '') || !UUID.test(employeeId || '') ||
      !DATE.test(date || '') || typeof verrouille !== 'boolean' ||
      (motif !== null && (typeof motif !== 'string' || motif.length > 1000)) ||
      (verrouille && (!instantane || typeof instantane !== 'object'))) {
    return { ok: false, message: 'Périmètre ou action de verrouillage invalide.' }
  }
  try {
    const { data, error } = await client.rpc('encheck_planning_verrou_case_ecrire', {
      p_enterprise: enterpriseId, p_employee: employeeId, p_jour: date,
      p_verrouille: verrouille, p_instantane: instantane, p_motif: motif,
    })
    if (error) throw error
    if (!data || data.enregistre !== true || data.date !== date ||
        data.etat !== (verrouille ? 'verrouillee' : 'libre')) {
      return { ok: false, message: 'La réponse de verrouillage n’a pas été confirmée.' }
    }
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: causeRejetBase(error) }
  }
}

export async function confirmerPlanningEmploye(client, {
  enterpriseId, employeeId, debut, fin,
}) {
  if (!client?.rpc || !UUID.test(enterpriseId || '') || !UUID.test(employeeId || '') ||
      !DATE.test(debut || '') || !DATE.test(fin || '') || debut > fin) {
    return { ok: false, message: 'Périmètre de confirmation Planning invalide.' }
  }
  try {
    const { data, error } = await client.rpc('encheck_planning_confirmer_v1', {
      p_enterprise: enterpriseId, p_employee: employeeId, p_du: debut, p_au: fin,
    })
    if (error) throw error
    if (!data || data.enregistre !== true || data.complet !== true ||
        data.entreprise_id !== enterpriseId || data.employee_id !== employeeId ||
        data.du !== debut || data.au !== fin || typeof data.confirmation_id !== 'string') {
      return { ok: false, message: 'La confirmation du planning n’a pas été vérifiée.' }
    }
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: causeRejetBase(error) }
  }
}

export async function verrouillerPeriodePaieEmploye(client, {
  enterpriseId, employeeId, debut, fin, motif, verrouiller = true,
}) {
  if (!client?.rpc || !UUID.test(enterpriseId || '') || !UUID.test(employeeId || '') ||
      !DATE.test(debut || '') || !DATE.test(fin || '') || debut > fin ||
      typeof verrouiller !== 'boolean' || typeof motif !== 'string' || !motif.trim() || motif.length > 1000) {
    return { ok: false, message: 'Un motif et une période valides sont requis.' }
  }
  try {
    const { data, error } = await client.rpc('encheck_planning_paie_verrouiller_v1', {
      p_enterprise: enterpriseId, p_employee: employeeId, p_du: debut, p_au: fin,
      p_verrouiller: verrouiller, p_motif: motif.trim(),
    })
    if (error) throw error
    const etatAttendu = verrouiller ? 'verrouillee' : 'libre'
    if (!data || data.enregistre !== true || data.complet !== true ||
        data.entreprise_id !== enterpriseId || data.employee_id !== employeeId ||
        data.du !== debut || data.au !== fin || data.etat !== etatAttendu) {
      return { ok: false, message: verrouiller
        ? 'Le verrouillage de la période n’a pas été confirmé.'
        : 'Le déverrouillage de la période n’a pas été confirmé.' }
    }
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: causeRejetBase(error) }
  }
}

export async function etablirBulletinPaie(client, photographie, confirmationExplicite = false) {
  const enterpriseId = photographie?.enterprise_id
  const employeeId = photographie?.employee_id
  const debut = photographie?.period_start
  const fin = photographie?.period_end
  if (confirmationExplicite !== true) {
    return { ok: false, message: 'La confirmation explicite de l’aperçu est obligatoire avant l’établissement.' }
  }
  if (!client?.rpc || !UUID.test(enterpriseId || '') || !UUID.test(employeeId || '') ||
      !DATE.test(debut || '') || !DATE.test(fin || '') || debut > fin ||
      !photographie || typeof photographie !== 'object' || Array.isArray(photographie) ||
      !photographie.details || typeof photographie.details !== 'object' || Array.isArray(photographie.details)) {
    return { ok: false, message: 'Photographie de bulletin ou période invalide.' }
  }
  try {
    const { data, error } = await client.rpc('encheck_paie_bulletin_etablir_v2', {
      p_enterprise: enterpriseId, p_employee: employeeId, p_debut: debut, p_fin: fin,
      p_photographie: photographie, p_confirmation_explicit: confirmationExplicite,
    })
    if (error) throw error
    if (!data || data.etabli !== true || data.employee_id !== employeeId ||
        data.period_start !== debut || data.period_end !== fin || !UUID.test(data.id || '')) {
      return { ok: false, message: 'La photographie durable du bulletin n’a pas été confirmée.' }
    }
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: causeRejetBase(error) }
  }
}
