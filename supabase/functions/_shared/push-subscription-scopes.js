// Construire des périmètres explicites pour éviter qu'une campagne entreprise
// ne récupère les abonnements orphelins (enterprise_id IS NULL).
export function pushSubscriptionScopes(enterpriseId, userIds) {
  const ids = Array.isArray(userIds)
    ? [...new Set(userIds.filter((id) => typeof id === 'string' && id.length > 0))]
    : []

  if (!enterpriseId) {
    return [{ enterpriseId: null, userIds: ids, allEnterprises: true }]
  }

  const scopes = [{ enterpriseId, userIds: [], allEnterprises: false }]
  // Exception sûre : seules les personnes explicitement désignées peuvent
  // recevoir via un abonnement non rattaché (ou rattaché à une autre entreprise).
  if (ids.length > 0) {
    scopes.push({ enterpriseId: null, userIds: ids, allEnterprises: true })
  }
  return scopes
}
