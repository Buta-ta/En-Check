// ═══════════════════════════════════════════════════════════
// ⏱️ TEMPS DE TRAVAIL — fenêtre ouverte depuis « Mon entreprise »
// Même modèle que la fenêtre des voyants : un <dialog> ouvert par showModal().
// ═══════════════════════════════════════════════════════════

import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import TempsDeTravailPanneau from './TempsDeTravailPanneau'
import './TempsDeTravailModale.css'

export default function TempsDeTravailModale({ entrepriseId, onClose }) {
  const dialogue = useRef(null)

  useEffect(() => {
    const element = dialogue.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])

  const fermer = () => dialogue.current?.close()

  return (
    <dialog
      ref={dialogue}
      className="tdt-dialogue"
      aria-labelledby="tdt-modale-titre"
      aria-describedby="tdt-modale-intro"
      onClose={onClose}
    >
      <div className="tdt-entete">
        <h2 id="tdt-modale-titre">Temps de travail</h2>
        <button type="button" className="tdt-fermer" onClick={fermer} aria-label="Fermer">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <p id="tdt-modale-intro" className="tdt-intro">
        Deux réglages pour repérer les pauses qui sortent de l’ordinaire.
      </p>
      <TempsDeTravailPanneau entrepriseId={entrepriseId} onAnnuler={fermer} />
    </dialog>
  )
}
