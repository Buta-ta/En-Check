// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ LE MARQUEUR DE DROIT — un seul signe, du plus discret au plus explicatif
//
//  Le problème qu'il résout : la page des heures supplémentaires affichait
//  609 mots de droit au-dessus des chiffres. Trop pour être lu, donc rien
//  n'était lu — et le seul point qui pouvait coûter de l'argent passait
//  inaperçu.
//
//  La règle que ce composant tient :
//
//    · AU REPOS, une balance. Elle ne dit rien d'autre que « ici, il y a du
//      droit ». Elle est sur TOUTES les lignes, pas seulement sur les
//      problèmes : un signe qui n'apparaît que sur les ennuis devient une
//      alarme, et on ne peut plus l'utiliser pour expliquer une règle
//      conforme.
//    · AU SURVOL (et au focus clavier), UNE phrase. Jamais un paragraphe.
//    · AU CLIC (et à Entrée), le panneau qui explique la situation, avec les
//      textes du pays et leur niveau de preuve.
//
//  ⚠️ LE DESSIN DE LA BALANCE A ÉTÉ CHOISI À L'ŒIL, PAS AU GOÛT.
//     `docs/captures/marqueur-droit/essai-pictogramme.png` compare quatre
//     dessins à 12, 15, 18, 24 et 32 px. Les plateaux en gouttes creuses se
//     referment en étoile à 12 px ; le fléau en toit devient un parapluie.
//     Les plateaux PLEINS tiennent jusqu'à 12 px parce que c'est la masse qui
//     porte le sens — même leçon qu'au logotype (D-025).
//     Ne pas « affiner » ce tracé sans refaire l'essai aux tailles réelles.
// ═══════════════════════════════════════════════════════════════════════════

import { useId, useRef, useState } from 'react'
import './MarqueurDroit.css'

/** La balance, à plateaux pleins. `taille` s'entend en pixels. */
export function Balance({ taille = 15, epaisseur = 2 } = {}) {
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
      <path d="M12 4.6v14.6" />
      <path d="M7.4 19.4h9.2" />
      <path d="M4.4 7.2h15.2" />
      <path d="M1.9 7.2a2.6 2.6 0 0 0 5.2 0z" fill="currentColor" />
      <path d="M16.9 7.2a2.6 2.6 0 0 0 5.2 0z" fill="currentColor" />
      <circle cx="12" cy="4.6" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  )
}

/**
 * Le marqueur cliquable.
 *
 * @param {string} resume    une phrase, affichée au survol et lue par les
 *                           lecteurs d'écran. Obligatoire : un marqueur muet
 *                           est un marqueur inutile.
 * @param {string} etiquette ce sur quoi porte le marqueur, pour l'accessibilité
 *                           (« En savoir plus : décompte des heures »)
 * @param {string} variante  'pastille' (18 px, dans un tableau) | 'nu' (15 px,
 *                           dans une phrase) | 'bouton' (26 px, porte d'entrée)
 * @param {Function} surOuvrir reçoit l'élément déclencheur, pour rendre le
 *                           focus à la fermeture
 */
export default function MarqueurDroit({
  resume,
  etiquette,
  variante = 'pastille',
  ton = 'aplat',
  surOuvrir,
  children,
}) {
  const id = useId()
  const ancre = useRef(null)
  const [survol, setSurvol] = useState(false)

  const taille = variante === 'bouton' ? 13 : variante === 'nu' ? 15 : 12
  const epaisseur = variante === 'bouton' ? 2.1 : 2

  const ouvrir = () => surOuvrir?.(ancre.current)

  return (
    <span className={`md-racine md-${variante} md-ton-${ton}`}>
      <button
        type="button"
        ref={ancre}
        className="md-bouton"
        onClick={ouvrir}
        onMouseEnter={() => setSurvol(true)}
        onMouseLeave={() => setSurvol(false)}
        onFocus={() => setSurvol(true)}
        onBlur={() => setSurvol(false)}
        aria-describedby={survol ? id : undefined}
        aria-haspopup="dialog"
        aria-label={`${etiquette || 'Le droit applicable'} — en savoir plus`}
      >
        <Balance taille={taille} epaisseur={epaisseur} />
        {children && <span className="md-libelle">{children}</span>}
      </button>

      {/*  L'infobulle est rendue à côté du bouton, pas dans un portail : elle
          ne sort jamais de son conteneur, et elle n'a donc pas de position à
          recalculer au défilement. */}
      {survol && resume && (
        <span className="md-bulle" role="tooltip" id={id}>
          {resume}
        </span>
      )}
    </span>
  )
}
