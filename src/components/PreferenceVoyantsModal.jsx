import { useEffect, useRef } from 'react'
import { BellRing, X } from 'lucide-react'
import useClignotementVoyants from '../hooks/useClignotementVoyants'

export default function PreferenceVoyantsModal({ adminId, onClose }) {
  const dialogue = useRef(null)
  const { actif, modifier, erreur } = useClignotementVoyants(adminId)
  useEffect(() => {
    const element = dialogue.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  const fermer = () => dialogue.current?.close()
  return (
    <dialog ref={dialogue} className="me-voyants-dialogue" aria-labelledby="me-voyants-titre" aria-describedby="me-voyants-intro" onClose={onClose}>
      <div className="me-voyants-entete">
        <span className="me-voyants-icone" aria-hidden="true"><BellRing size={20} /></span>
        <div>
          <p className="me-voyants-surtitre">Réglage personnel</p>
          <h2 id="me-voyants-titre">Voyants de notifications</h2>
        </div>
        <button type="button" className="me-voyants-fermer" onClick={fermer} aria-label="Fermer les réglages des voyants"><X size={18} aria-hidden="true" /></button>
      </div>
      <div className="me-voyants-contenu">
        <p id="me-voyants-intro">Les cadres des pages <strong>Heures supplémentaires, Pointages, Retards, Absences et Planning</strong> indiquent l’état des notifications de la cloche.</p>
        <ul className="me-voyants-etats">
          <li><span className="me-voyants-repere me-voyants-repere--rouge" aria-hidden="true" /><span><strong>Rouge :</strong> une notification pertinente n’a pas été lue.</span></li>
          <li><span className="me-voyants-repere me-voyants-repere--vert" aria-hidden="true" /><span><strong>Vert :</strong> aucune notification pertinente à lire.</span></li>
          <li><span className="me-voyants-repere me-voyants-repere--neutre" aria-hidden="true" /><span><strong>Neutre :</strong> l’état ne peut pas être vérifié.</span></li>
        </ul>
        <div className="me-voyants-reglage">
          <div>
            <strong id="me-voyants-libelle">Clignotement des cadres</strong>
            <p id="me-voyants-aide">Désactivé, les couleurs restent visibles mais ne clignotent plus.</p>
          </div>
          <label className="me-voyants-commande">
            <input className="me-voyants-interrupteur" type="checkbox" role="switch" checked={actif} onChange={e => modifier(e.target.checked)} aria-labelledby="me-voyants-libelle" aria-describedby="me-voyants-aide" />
            <span className="me-voyants-piste" aria-hidden="true"><span /></span>
            <span className="me-voyants-statut">{actif ? 'Activé' : 'Désactivé'}</span>
          </label>
        </div>
        <p className="me-voyants-note">Ce choix personnel est enregistré pour votre compte dans ce navigateur. La réduction du mouvement de votre appareil reste prioritaire.</p>
        {erreur && <p className="me-voyants-erreur" role="alert">Enregistrement impossible dans ce navigateur. Réessayez après avoir autorisé le stockage.</p>}
      </div>
      <div className="me-voyants-pied"><button type="button" className="me-bouton" onClick={fermer}>Fermer</button></div>
    </dialog>
  )
}
