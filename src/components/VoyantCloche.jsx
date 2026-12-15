import './VoyantCloche.css'

export default function VoyantCloche({ etat = 'neutre' }) {
  const texte = etat === 'rouge' ? 'Notifications non lues' : etat === 'vert' ? 'Aucune notification à lire' : 'État des notifications indisponible'
  return <span className="voyant-annonce" role="status">{texte}</span>
}
