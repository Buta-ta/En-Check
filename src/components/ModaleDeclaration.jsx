import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

// Les enfants restent montés : leur lecture et leurs confirmations ne sont pas
// perdues quand l'utilisateur ferme une fenêtre pour corriger une fiche.
export default function ModaleDeclaration({ ouverte, titre, onClose, children, inline = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialogue = ref.current
    if (!dialogue) return
    if (ouverte && !dialogue.open) {
      if (typeof dialogue.showModal === 'function') dialogue.showModal()
      else dialogue.setAttribute('open', '')
    } else if (!ouverte && dialogue.open) {
      if (typeof dialogue.close === 'function') dialogue.close()
      else dialogue.removeAttribute('open')
    }
  }, [ouverte, inline])
  if (inline) return <>{children}</>
  return <dialog ref={ref} className="decl-modale" aria-label={titre} onCancel={e => { e.preventDefault(); onClose() }}>
    <div className="decl-modale-entete"><div><span>Déclaration sociale</span><h2>{titre}</h2></div>
      <button type="button" className="decl-modale-fermer" onClick={onClose} aria-label="Fermer"><X size={20} /></button></div>
    <div className="decl-modale-contenu">{children}</div>
  </dialog>
}
