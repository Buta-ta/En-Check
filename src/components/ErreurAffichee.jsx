import { useCallback } from 'react'
import { AlertCircle, RefreshCw, X } from 'lucide-react'
import './ErreurAffichee.css'

/* ═══════════════════════════════════════════════════════════════════════════
   ERREUR AFFICHÉE — carte d'erreur bloquante, style brut adouci.
   Objet Message, forme « Carte » (kit v1.3 / planche 24).
   • Contour 2 px encre (charte) — jamais de couleur seule pour le statut.
   • Ombre dure décalée 3 px, sans flou (D-016, C9).
   • Rayon 8 (carte) — dans la liste autorisée (C10).
   • Uniquement des jetons de la charte (C1).
   • Le statut est écrit en mots : « Erreur », jamais une couleur seule (C7).
   ═══════════════════════════════════════════════════════════════════════════ */

export default function ErreurAffichee({
  titre = 'Erreur',
  message,
  cause,
  surReessayer,
  surFermer,
  rechargement = false,
}) {
  const gererReessayer = useCallback(() => {
    if (surReessayer) surReessayer()
    else window.location.reload()
  }, [surReessayer])

  const gererFermer = useCallback(() => {
    if (surFermer) surFermer()
  }, [surFermer])

  return (
    <article
      className="erreur-affichee"
      role="alert"
      aria-labelledby="erreur-titre"
      aria-describedby="erreur-message"
    >
      <div className="erreur-trait" aria-hidden="true" />
      <div className="erreur-icone" aria-hidden="true">
        <AlertCircle size={22} strokeWidth={2} />
      </div>
      <div className="erreur-corps">
        <div className="erreur-tete">
          <h3 id="erreur-titre" className="erreur-titre">
            Erreur
          </h3>
          {surFermer && (
            <button
              type="button"
              className="erreur-fermer"
              onClick={gererFermer}
              aria-label="Fermer ce message d'erreur"
              title="Fermer"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        {titre && titre !== 'Erreur' && (
          <p className="erreur-sous-titre">{titre}</p>
        )}
        <p id="erreur-message" className="erreur-message">
          {message}
        </p>
        {cause && (
          <p className="erreur-cause">{cause}</p>
        )}
        <div className="erreur-actions">
          {surReessayer && (
            <button
              type="button"
              className="erreur-bouton erreur-bouton--principal"
              onClick={gererReessayer}
            >
              <RefreshCw size={15} aria-hidden="true" />
              {' '}
              Réessayer
            </button>
          )}
          {rechargement && (
            <button
              type="button"
              className="erreur-bouton erreur-bouton--principal"
              onClick={() => window.location.reload()}
            >
              <RefreshCw size={15} aria-hidden="true" />
              {' '}
              Recharger la page
            </button>
          )}
          {(!surReessayer && !rechargement) && (
            <button
              type="button"
              className="erreur-bouton erreur-bouton--secondaire"
              onClick={gererReessayer}
            >
              Recharger
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
