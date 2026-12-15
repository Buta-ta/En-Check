import { useEffect, useRef } from 'react'
import useClignotementVoyants from '../hooks/useClignotementVoyants'

export default function PreferenceVoyantsModal({ adminId, onClose }) {
  const dialogue = useRef(null)
  const { actif, modifier, erreur } = useClignotementVoyants(adminId)
  useEffect(() => {
    const element = dialogue.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  return (
    <dialog ref={dialogue} className="me-voyants-dialogue" aria-labelledby="me-voyants-titre" onClose={onClose}>
      <h2 id="me-voyants-titre">Voyants de notifications</h2>
      <p>Le clignotement peut être désactivé sans changer les couleurs des voyants.</p>
      <label className="me-voyants-choix">
        <input type="checkbox" role="switch" checked={actif} onChange={e => modifier(e.target.checked)} />
        Clignotement des voyants {actif ? 'activé' : 'désactivé'}
      </label>
      <p>Ce choix personnel est enregistré pour votre compte dans ce navigateur. La préférence système de réduction du mouvement reste prioritaire.</p>
      {erreur && <p role="alert">Enregistrement impossible dans ce navigateur. Réessayez après avoir autorisé le stockage.</p>}
      <button type="button" className="me-bouton" onClick={() => dialogue.current?.close()}>Fermer</button>
    </dialog>
  )
}
