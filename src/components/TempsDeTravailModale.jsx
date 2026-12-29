// ═══════════════════════════════════════════════════════════
// ⏱️ TEMPS DE TRAVAIL — fenêtre ouverte depuis « Mon entreprise »
// Même modèle que la fenêtre des voyants : un <dialog> ouvert par showModal().
// Le contenu est TempsDeTravailPanneau, qui lit et écrit les seuils.
// ═══════════════════════════════════════════════════════════

import { useEffect, useRef } from 'react'
import { Gauge, X } from 'lucide-react'
import TempsDeTravailPanneau from './TempsDeTravailPanneau'
import './TempsDeTravailModale.css'

export default function TempsDeTravailModale({ entrepriseId, nomEntreprise = '', onClose }) {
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
        <span className="tdt-icone" aria-hidden="true"><Gauge size={20} /></span>
        <div>
          <p className="tdt-surtitre">Mon entreprise</p>
          <h2 id="tdt-modale-titre">Temps de travail</h2>
        </div>
        <button type="button" className="tdt-fermer" onClick={fermer} aria-label="Fermer la fenêtre Temps de travail">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <p id="tdt-modale-intro" className="tdt-intro">
        Deux réglages pour repérer les pauses qui sortent de l’ordinaire.
      </p>
      <div className="tdt-contenu">
        <TempsDeTravailPanneau entrepriseId={entrepriseId} nomAffiche={nomEntreprise} />
      </div>
    </dialog>
  )
}
