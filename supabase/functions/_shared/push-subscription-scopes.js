// Une liste fournie est toujours restrictive : ne jamais transformer une
// sélection individuelle (même vide ou invalide) en diffusion entreprise.
export function pushSubscriptionScopes(enterpriseId, userIds) {
  if (userIds !== null && userIds !== undefined) {
    const ids = Array.isArray(userIds)
      ? [...new Set(userIds.filter((id) => typeof id === 'string' && id.length > 0))]
      : []
    return ids.length ? [{ enterpriseId: null, userIds: ids, allEnterprises: true }] : []
  }
  if (enterpriseId) return [{ enterpriseId, userIds: [], allEnterprises: false }]
  return [{ enterpriseId: null, userIds: [], allEnterprises: true }]
}
