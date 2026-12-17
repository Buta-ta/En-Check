import './VoyantCloche.css'
import MessagerNotification from './MessagerNotification'

export default function VoyantCloche({ etat = 'neutre', mode = 'cadre', cleSignal, surface }) {
  const texte = etat === 'rouge' ? 'Notifications non lues' : etat === 'vert' ? 'Aucune notification à lire' : 'État des notifications indisponible'
  return <><span className="voyant-annonce" role="status">{texte}</span>{mode === 'personnage' && etat === 'rouge' && <MessagerNotification cleSignal={cleSignal} surface={surface} />}</>
}
