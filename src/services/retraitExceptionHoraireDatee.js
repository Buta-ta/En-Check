const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function dateIsoValide(date) {
  if (!ISO_DATE.test(date || '')) return false
  const valeur = new Date(`${date}T00:00:00Z`)
  return Number.isFinite(valeur.getTime()) && valeur.toISOString().slice(0, 10) === date
}

/**
 * Retire durablement une case sur une date via la RPC dédiée. L'état « retire »
 * masque le récurrent sans le modifier ni être affiché comme un jour de repos.
 * La fonction ne confirme jamais le succès sur une réponse absente ou ambiguë.
 */
export async function retirerExceptionHoraireDatee(
  client,
  { enterpriseId, employeeId, date, revisionAttendue },
) {
  if (!client || typeof client.rpc !== 'function' || !enterpriseId || !employeeId ||
      !dateIsoValide(date) || !Number.isInteger(revisionAttendue) || revisionAttendue < 0) {
    throw new Error('Cible de retrait daté invalide.')
  }

  const { data, error } = await client.rpc('encheck_planning_exception_retirer_v1', {
    p_enterprise: enterpriseId,
    p_employee: employeeId,
    p_jour: date,
    p_revision: revisionAttendue,
  })
  if (error) throw error

  const jour = Array.isArray(data?.jours) && data.jours.length === 1 ? data.jours[0] : null
  if (data?.enregistre !== true || data?.intention !== 'retrait' || data?.etat !== 'retire' ||
      jour?.date !== date || jour?.revision !== revisionAttendue + 1) {
    return { ok: false, statut: 'non_confirme' }
  }

  return { ok: true, date, revision: revisionAttendue + 1 }
}
