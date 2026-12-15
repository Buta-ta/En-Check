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
    // Les groupes serveur mélangent potentiellement plusieurs types d'anomalies.
    // Sans typage fiable, ils empêchent de conclure à l'absence de retard.
    const groupeAmbigu = source.notifications.some(n => !n.read && n.key?.startsWith('alertes_grp_'))
    if (groupeAmbigu && nonLus === 0) disponible = false
  }
  return { etat: disponible === true ? (nonLus > 0 ? 'rouge' : 'vert') : 'neutre', clignote: actif }
}
