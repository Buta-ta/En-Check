import './VoyantCloche.css'
import MessagerNotification from './MessagerNotification'

export default function VoyantCloche({ etat = 'neutre', mode = 'cadre', cleSignal, surface, message, domaine, onConsulter, cible, texteAnnonce }) {
  const texte = texteAnnonce || (etat === 'rouge' ? 'Notifications non lues' : etat === 'vert' ? 'Aucune notification à lire' : 'État des notifications indisponible')
  return <><span className="voyant-annonce" role="status">{texte}</span>{mode === 'personnage' && etat === 'rouge' && <MessagerNotification key={cleSignal} cleSignal={cleSignal} surface={surface} message={message} domaine={domaine} onConsulter={onConsulter} cible={cible} />}</>
}
