import { useEffect, useRef } from 'react'
import { BookOpen, HeartPulse, X } from 'lucide-react'
import './ChoixRegistres.css'

export default function ChoixRegistres({ entreprise, darkMode, onClose, onPersonnel, onAccidents }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    const precedent = document.activeElement
    element?.showModal()
    return () => { if (element?.open) element.close(); if (precedent?.isConnected) precedent.focus() }
  }, [])
  return <dialog ref={dialog} className={`choix-registres${darkMode ? ' choix-registres-sombre' : ''}`} aria-labelledby="choix-registres-titre" onCancel={e => { e.preventDefault(); onClose() }}>
    <header className="choix-registres-entete">
      <div><small>EMPLOYÉS · {entreprise?.name || 'ENTREPRISE'}</small><h2 id="choix-registres-titre">Registres</h2><p>Choisissez le registre à consulter.</p></div>
      <button type="button" aria-label="Fermer" onClick={onClose}><X size={20} /></button>
    </header>
    <div className="choix-registres-options">
      <button type="button" onClick={onPersonnel}><BookOpen size={23} /><span><strong>Registre du personnel</strong><small>Consulter et télécharger la liste du personnel.</small></span><span aria-hidden="true">→</span></button>
      <button type="button" onClick={onAccidents}><HeartPulse size={23} /><span><strong>Accidents du travail</strong><small>Suivre les accidents et les démarches associées.</small></span><span aria-hidden="true">→</span></button>
    </div>
  </dialog>
}
