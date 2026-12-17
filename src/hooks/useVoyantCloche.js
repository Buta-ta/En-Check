import { messageMessager, cibleMessager } from '../utils/messageMessager'
import useNotifications, { notificationPointageOuHeures, typeAlerteInconnu } from './useNotifications'
import useClignotementVoyants from './useClignotementVoyants'

// Une seule entreprise explicite : « toutes » ne peut pas prouver un vert.
export default function useVoyantCloche(admin, entrepriseId, domaine, autorise = true) {
  const id = entrepriseId && entrepriseId !== 'all' ? entrepriseId : null
  const source = useNotifications(
    autorise && admin?.id && id ? { ...admin, enterprise_id: id, selectedEnterprise: { id } } : null,
    { voyantSeulement: true, domaineVoyant: domaine },
  )
  const { actif, mode } = useClignotementVoyants(admin?.id)
  let disponible = domaine === 'pointages' ? source.pointagesDisponibles
    : domaine === 'retards' ? source.sourcesPointageDisponibles : source.domaineDisponible
  let nonLus = source.domaineNonLus
  if (domaine === 'pointages') {
    nonLus = source.notifications.filter(n => !n.read && notificationPointageOuHeures(n)).length
  }
  if (domaine === 'absences') {
    const groupes = source.notifications.filter(n => !n.read && n.key?.startsWith('alertes_grp_'))
    nonLus += groupes.filter(n => n.typesAlertes?.includes('demande_conges')).length
    // La lecture des groupes serveur est nécessaire en plus des demandes de congé.
    if (source.sourcesPointageDisponibles !== true) disponible = false
    if (groupes.some(n => !Array.isArray(n.typesAlertes) || n.typesAlertes.some(typeAlerteInconnu)) && nonLus === 0) disponible = false
  }
  if (domaine === 'retards') {
    // La cloche agrège par gravité, mais chaque alerte serveur a un type.
    // Une ligne contenant un retard reste la même ligne de cloche (même clé
    // de lecture) ; son type permet seulement de décider si elle est pertinente.
    const groupes = source.notifications.filter(n => !n.read && n.key?.startsWith('alertes_grp_'))
    nonLus += groupes.filter(n => n.typesAlertes?.includes('retard')).length
    const typeInconnu = groupes.some(n => !Array.isArray(n.typesAlertes) || n.typesAlertes.some(typeAlerteInconnu))
    if (typeInconnu && nonLus === 0) disponible = false
  }
  const clesNonLues = source.notifications.filter(n => !n.read && (
    domaine === 'pointages' ? notificationPointageOuHeures(n)
      : n.path === `/${domaine}` || (n.key?.startsWith('alertes_grp_') && n.typesAlertes?.includes(domaine === 'absences' ? 'demande_conges' : domaine === 'retards' ? 'retard' : '__aucun__'))
  )).map(n => n.key).sort()
  return {
    etat: disponible === true ? (nonLus > 0 ? 'rouge' : 'vert') : 'neutre',
    clignote: actif, mode, domaine,
    message: disponible === true ? messageMessager(source.notifications, domaine) : null,
    cible: disponible === true ? cibleMessager(source.notifications, domaine, id) : null,
    cleSignal: JSON.stringify([admin?.id, id, domaine, clesNonLues]),
  }
}
