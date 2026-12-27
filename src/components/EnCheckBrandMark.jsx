import { useId } from 'react'
import './EnCheckBrandMark.css'

/*  ═══ LA MARQUE EN-CHECK — le carré validé ═══

    Un carré d'argile au contour d'encre, avec une ombre décalée (le double
    feutre des cartes), et une coche crème qui le traverse : « validé ».

    Les couleurs viennent des jetons, jamais en dur (contrôle C1) :
      · le carré      → `--charte-aplat` (l'argile remplie)
      · le contour    → `--charte-encre` (s'inverse en sable en thème sombre)
      · la coche      → `--charte-blanc` (crème sur argile, dans les deux thèmes)
      · le liseré de la coche → `--charte-encre`

    Pas de dégradé, pas de flou (D-016). Le paramètre `plaque` est gardé pour
    les appelants existants ; le carré est plein, il n'a plus besoin de plaque. */

// Géométrie, viewBox 0 0 100 100 — à garder identique dans scripts/generer-icones-marque.mjs.
const CONTOUR = { x: 14, y: 14, w: 74, h: 74, r: 16 }
const CARRE = { x: 19, y: 19, w: 60, h: 60, r: 11 }
const COCHE = 'M 31 53 L 42 64 L 66 36'

export default function EnCheckBrandMark({
  size = 42,
  className = '',
  loading = false,
  plaque = false,
}) {
  const id = useId()
  const classes = ['ec-marque', loading ? 'is-loading' : '', className]
    .filter(Boolean)
    .join(' ')
  return (
    <svg
      className={classes}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      data-marque={id}
      role="img"
      aria-label="En-Check"
    >
      {/* le contour et l'ombre décalée d'encre */}
      <rect className="ec-marque-boite" x={CONTOUR.x} y={CONTOUR.y} width={CONTOUR.w} height={CONTOUR.h} rx={CONTOUR.r} />
      {/* le carré d'argile */}
      <rect className="ec-marque-carre" x={CARRE.x} y={CARRE.y} width={CARRE.w} height={CARRE.h} rx={CARRE.r} />
      {/* la coche : un liseré d'encre, puis le trait crème */}
      <path
        className="ec-marque-coche-contour"
        d={COCHE}
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className="ec-marque-coche"
        d={COCHE}
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
