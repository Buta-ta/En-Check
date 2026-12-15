import useNotifications from './useNotifications'
import useClignotementVoyants from './useClignotementVoyants'

// Une seule entreprise explicite : « toutes » ne peut pas prouver un vert.
export default function useVoyantCloche(admin, entrepriseId, domaine, autorise = true) {
  const id = entrepriseId && entrepriseId !== 'all' ? entrepriseId : null
  const source = useNotifications(
    autorise && admin?.id && id ? { ...admin, enterprise_id: id, selectedEnterprise: { id } } : null,
    { voyantSeulement: true, domaineVoyant: domaine },
  )
  const { actif } = useClignotementVoyants(admin?.id)
  let disponible = domaine === 'pointages' || domaine === 'retards'
    ? source.pointagesDisponibles : source.domaineDisponible
  let nonLus = source.domaineNonLus
  if (domaine === 'pointages') {
    nonLus = source.notifications.filter(n => !n.read && (n.category === 'pointages' || n.category === 'assiduite')).length
  }
  if (domaine === 'retards') {
    // La cloche agrège par gravité, mais chaque alerte serveur a un type.
    // Une ligne contenant un retard reste la même ligne de cloche (même clé
    // de lecture) ; son type permet seulement de décider si elle est pertinente.
    const groupes = source.notifications.filter(n => !n.read && n.key?.startsWith('alertes_grp_'))
    nonLus += groupes.filter(n => n.typesAlertes?.includes('retard')).length
    const typeInconnu = groupes.some(n => !Array.isArray(n.typesAlertes) || n.typesAlertes.some(type => !type))
    if (typeInconnu && nonLus === 0) disponible = false
  }
  return { etat: disponible === true ? (nonLus > 0 ? 'rouge' : 'vert') : 'neutre', clignote: actif }
}
