async function db() {
  const module = await import('../lib/db')
  return module.db()
}

export const CHAMPS_CORRECTION_DOSSIER = Object.freeze({
  first_name: { label: 'Prénom', type: 'text', required: true },
  last_name: { label: 'Nom', type: 'text', required: true },
  email: { label: 'Adresse e-mail', type: 'email' },
  phone: { label: 'Téléphone', type: 'tel' },
  date_of_birth: { label: 'Date de naissance', type: 'date' },
  place_of_birth: { label: 'Lieu de naissance', type: 'text' },
  nationality: { label: 'Nationalité', type: 'text' },
  gender: { label: 'Genre', type: 'select', values: { M: 'Masculin', F: 'Féminin' } },
  marital_status: {
    label: 'Situation familiale', type: 'select',
    values: { celibataire: 'Célibataire', marie: 'Marié(e)', divorce: 'Divorcé(e)', veuf: 'Veuf / Veuve' },
  },
  dependents_count: { label: 'Personnes à charge', type: 'number' },
  national_id_number: { label: 'N° de pièce d’identité', type: 'text' },
  cnps_number: { label: 'N° CNPS / sécurité sociale', type: 'text' },
  tax_id_number: { label: 'N° d’identifiant fiscal', type: 'text' },
})

function messageErreur(error, fallback) {
  const message = error?.message || ''
  if (/déjà en attente/i.test(message)) return 'Une demande est déjà en attente. Vous pourrez en envoyer une autre après son traitement.'
  if (/Aucune fiche|désactivé/i.test(message)) return 'Cette session ne peut pas envoyer de demande de correction.'
  if (/Le dossier a changé/i.test(message)) return 'La fiche a changé depuis la demande. Actualisez-la avant de réessayer.'
  if (/42501/.test(error?.code || '')) return 'Vous n’avez pas l’autorisation nécessaire pour cette action.'
  return fallback
}

export async function demanderCorrectionDossier(changes, note = '') {
  const { data, error } = await (await db()).rpc('encheck_employee_submit_profile_correction', {
    p_changes: changes,
    p_note: note,
  })
  if (error) throw new Error(messageErreur(error, 'Impossible d’envoyer la demande. Vérifiez les informations et réessayez.'))
  return data
}

export async function mesDemandesCorrectionDossier() {
  const { data, error } = await (await db()).rpc('encheck_employee_own_profile_correction_requests')
  if (error) throw new Error(messageErreur(error, 'Impossible de charger vos demandes de correction.'))
  return Array.isArray(data) ? data : []
}

export async function demandesCorrectionDossierAdmin(employeeId) {
  const { data, error } = await (await db()).rpc('encheck_admin_employee_profile_correction_requests', {
    p_employee_id: employeeId,
  })
  if (error) throw new Error(messageErreur(error, 'Impossible de charger les demandes de correction.'))
  return Array.isArray(data) ? data : []
}

export async function traiterDemandeCorrectionDossier(requestId, decision, note = '') {
  const { error } = await (await db()).rpc('encheck_admin_review_employee_profile_correction', {
    p_request_id: requestId,
    p_decision: decision,
    p_review_note: note,
  })
  if (error) throw new Error(messageErreur(error, 'Impossible de traiter cette demande.'))
}

/** Toutes les demandes accessibles dans l'entreprise, sans filtre salarié. */
export async function demandesCorrectionEntreprise(enterpriseId) {
  if (!enterpriseId) throw new Error('Choisissez une entreprise.')
  const requests = []
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await (await db()).rpc('encheck_admin_enterprise_profile_corrections', {
      p_enterprise_id: enterpriseId,
    }).range(offset, offset + 499)
    if (error) throw new Error(messageErreur(error, 'Impossible de charger les demandes de correction de l’entreprise.'))
    requests.push(...(Array.isArray(data) ? data : []))
    if (!Array.isArray(data) || data.length < 500) return requests
  }
}
