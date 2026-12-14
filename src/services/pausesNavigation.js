// Même entreprise pour les modules du menu et l'identité dans la sidebar.
// Une ligne fraîche prime toujours sur le cache, y compris un module à false.
export function entrepriseNavigationPauses(admin, entreprises = [], selectedEntrepriseId = 'all') {
  const id = admin?.role === 'super_admin'
    ? (selectedEntrepriseId === 'all' ? null : selectedEntrepriseId)
    : (admin?.selectedEnterprise?.id || admin?.enterprise_id)
  if (!id) return null
  return entreprises.find((e) => e.id === id)
    || (admin?.selectedEnterprise?.id === id ? admin.selectedEnterprise : null)
}
