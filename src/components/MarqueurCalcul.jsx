// ═══════════════════════════════════════════════════════════════════════════
//  ⏱️ L'ICÔNE HORLOGE — « comment ça marche », en un clic
//
//  ⚠️ POURQUOI DEUX ICÔNES, ET PAS UNE.
//
//     La balance dit LE DROIT : ce que le pays impose, l'article, la preuve.
//     L'horloge dit LE CALCUL : d'où vient le chiffre, comment il est obtenu,
//     ce qu'il ne compte pas.
//
//     Les confondre dans une seule icône obligerait à un panneau fourre-tout —
//     exactement le mémoire de 609 mots qu'on vient de démonter. Deux
//     questions différentes, deux signes différents.
//
//  ⚠️ LES DEUX NE SONT PAS TOUJOURS LÀ, ET C'EST VOULU.
//     La balance n'apparaît que s'il y a une référence juridique à montrer.
//     L'horloge n'apparaît que s'il y a un calcul à expliquer. Un signe qui
//     s'affiche sans contenu est un signe qui ment.
// ═══════════════════════════════════════════════════════════════════════════

import { useId, useState } from 'react'
import './MarqueurDroit.css'

/** L'horloge, dessinée sur la même grille que la balance. */
export function Horloge({ taille = 15, epaisseur = 2 } = {}) {
  return (
    <svg
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={epaisseur}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.6v4.7l3.1 1.9" />
    </svg>
  )
}

/**
 * Le bouton horloge. Même anatomie que `MarqueurDroit` : une phrase au survol,
 * le panneau au clic.
 *
 * @param {string} resume   une phrase. Obligatoire : un signe muet est inutile.
 * @param {string} etiquette ce sur quoi porte le signe
 * @param {Function} surOuvrir reçoit l'élément déclencheur
 */
export default function MarqueurCalcul({
  resume,
  etiquette,
  variante = 'pastille',
  surOuvrir,
  children,
}) {
  const id = useId()
  const [survol, setSurvol] = useState(false)
  const taille = variante === 'bouton' ? 13 : variante === 'nu' ? 15 : 12

  return (
    <span className={`md-racine md-${variante} md-ton-texte md-marqueur-calcul`}>
      <button
        type="button"
        className="md-bouton"
        onClick={() => surOuvrir?.()}
        onMouseEnter={() => setSurvol(true)}
        onMouseLeave={() => setSurvol(false)}
        onFocus={() => setSurvol(true)}
        onBlur={() => setSurvol(false)}
        aria-describedby={survol ? id : undefined}
        aria-haspopup="dialog"
        aria-label={`${etiquette || 'Le calcul'} — comment c’est calculé`}
      >
        <Horloge taille={taille} epaisseur={2} />
        {children && <span className="md-libelle">{children}</span>}
      </button>
      {survol && resume && (
        <span className="md-bulle" role="tooltip" id={id}>{resume}</span>
      )}
    </span>
  )
}
