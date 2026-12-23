// ═══════════════════════════════════════════════════════════
// LA FENÊTRE — le même cadre pour toutes les décisions de la page
//
// Un seul dessin : le voile, la planche, l'en-tête, le corps, le
// pied. Échap ferme, le premier contrôle prend le focus, la page
// derrière ne défile plus. `taille="large"` élargit la planche pour
// le composeur de courriels.
// ═══════════════════════════════════════════════════════════

import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { createPortal } from 'react-dom'
/*  ⚠️ LA FEUILLE EST IMPORTÉE ICI, PAS SUPPOSÉE CHARGÉE AILLEURS.
    Elle vivait dans `pages/MessagesSysteme.css` : le cadre s'affichait
    transparent partout où cette page n'était pas ouverte. Voir l'en-tête de
    `FenetreModale.css`. */
import './FenetreModale.css'

export default function FenetreModale({
  eyebrow,
  titre,
  labelledBy,
  surFermer,
  pied,
  taille = 'normale',
  children,
}) {
  const panneau = useRef(null)

  useEffect(() => {
    const surTouche = (evenement) => { if (evenement.key === 'Escape') surFermer() }
    window.addEventListener('keydown', surTouche)
    const ancien = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', surTouche)
      document.body.style.overflow = ancien
    }
  }, [surFermer])

  useEffect(() => {
    // Une modale prend le focus, le conserve et le rend à son déclencheur.
    const declencheur = document.activeElement
    const premier = panneau.current?.querySelector('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')
    if (premier) premier.focus({ preventScroll: true })
    return () => {
      if (declencheur?.isConnected) declencheur.focus({ preventScroll: true })
    }
  }, [])

  const retenirFocus = (e) => {
    if (e.key !== 'Tab') return
    const controles = [...panneau.current.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )].filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true'
      && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
    if (!controles.length) { e.preventDefault(); return }
    const premier = controles[0]
    const dernier = controles.at(-1)
    if (e.shiftKey && (document.activeElement === premier || !panneau.current.contains(document.activeElement))) {
      e.preventDefault()
      dernier.focus()
    } else if (!e.shiftKey && (document.activeElement === dernier || !panneau.current.contains(document.activeElement))) {
      e.preventDefault()
      premier.focus()
    }
  }

  const contenu = (
    <div
      className="fm-voile"
      onMouseDown={(evenement) => { if (evenement.target === evenement.currentTarget) surFermer() }}
    >
      <div
        className="fm-fenetre"
        data-taille={taille}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onKeyDown={retenirFocus}
        ref={panneau}
      >
        <header className="fm-tete">
          <div>
            {eyebrow && <p className="fm-eyebrow">{eyebrow}</p>}
            <h2 className="fm-titre" id={labelledBy}>{titre}</h2>
          </div>
          <button type="button" className="fm-fermer" onClick={surFermer} aria-label="Fermer">
            <X size={15} />
          </button>
        </header>
        <div className="fm-corps">{children}</div>
        {pied && <footer className="fm-pied">{pied}</footer>}
      </div>
    </div>
  )
  return typeof document === 'undefined' ? contenu : createPortal(contenu, document.body)
}
