import { useId } from 'react'
import './EnCheckBrandMark.css'

/*  ═══ LA MARQUE EN-CHECK — LA TABLETTE DE POINTAGE (08/12) ═══

    Maquette retenue par le fondateur : « je préfère le logo choix 2 tablette -
    support », `docs/captures/logo/choix-2-tablette-support.png`. Le dessin est
    repris fidèlement : tablette à l'horizontale sur sa béquille en A, empreinte
    d'argile au centre, coche d'encre qui la traverse, trois barres de relevé en
    haut, curseur sur le bord droit, ligne de sol sous les pieds.

    QUATRE RÈGLES ONT CONDUIT LE TRACÉ. Elles expliquent chaque écart avec la
    maquette — écarts déclarés en DÉR-08 et DÉR-09, jamais silencieux :

    ①  AUCUNE COULEUR EN DUR (D-001, contrôle C1). Les deux encres viennent des
        jetons : `--charte-encre` et `--charte-aplat`. C'est aussi ce qui fait
        survivre la marque au thème sombre — l'encre s'y inverse en sable.
    ②  DES TRAITS D'ÉPAISSEUR CONSTANTE, PAS DE PLAQUE NOIRE. Une empreinte
        pleine ou une spirale pleine se referme en pâté dans l'écran ; trois
        arcs d'argile de 2,4 unités laissent respirer le blanc entre eux et se
        lisent encore à 24 px (vérifié au rendu, planche `essai-g-3vs2.png`).
    ③  L'ÉCRAN EST UN TROU, PAS UN APLAT. Sa couleur est celle du fond où la
        marque se pose : `--charte-sable` sur la page, `--charte-surface` sur un
        fond espresso. Une seule règle, aucun troisième aplat à maintenir.
    ④  LA COCHE EST EN ENCRE, PAS EN ARGILE. L'argile sur sable ne tient que
        3,64:1 ; une coche se lit ou ne se lit pas. La maquette la dessinait en
        encre, et c'est la seule des deux qu'on puisse garder.

    Géométrie, viewBox 0 0 100 100 :
      boîtier    x 17…83, y 22…76, rayon 7        (66 × 54)
      écran      x 22…78, y 27…71, rayon 4
      barres     y 29…31,8 · x 28…36 · 38…46 · 48…56
      curseur    x 79,2…81,6, y 62…69
      empreinte  centre (47, 51) · trois arcs ouverts vers le bas (120° → 60°)
                 rx 5,9 / 11,6 / 17,3 · ry 6,6 / 12,8 / 19 · trait 2,4
      coche      (56 54) → (63 62) → (74 45), trait 7,4, bouts ronds
      pieds      (33,76)–(38,76)–(28,84)–(23,84) et le miroir
      sol        y 84…86, x 17…83, rayon 1
      plaque     cercle de rayon 61,5 — le plus grand qui tienne sous l'icône
                 sans que la marque touche le bord */

const BOITIER = { x: 17, y: 22, w: 66, h: 54, r: 7 }
const ECRAN = { x: 22, y: 27, w: 56, h: 44, r: 4 }
const BARRES = [28, 38, 48]
const CENTRE = { x: 47, y: 51 }
const ARCS = [
  [5.9, 6.6],
  [11.6, 12.8],
  [17.3, 19.0],
]

/*  L'EMPREINTE, EN TROIS ARCS OUVERTS EN BAS. Ouvrir le bas n'est pas un choix
    décoratif : c'est là que la coche entre, et c'est ce qui empêche l'empreinte
    de redevenir un escargot (le premier jet, à spirale pleine, en était un). */
function anneau(rx, ry) {
  const point = (degre) => {
    const a = (degre * Math.PI) / 180
    return [
      (CENTRE.x + Math.cos(a) * rx).toFixed(2),
      (CENTRE.y + Math.sin(a) * ry).toFixed(2),
    ]
  }
  const [x0, y0] = point(120)
  const [x1, y1] = point(60)
  //  grand-arc = 1 (on passe par le haut), sens horaire = 1
  return `M ${x0} ${y0} A ${rx} ${ry} 0 1 1 ${x1} ${y1}`
}

export default function EnCheckBrandMark({
  size = 42,
  className = '',
  loading = false,
  plaque = false,
}) {
  const id = useId()
  const classes = ['ec-marque', plaque ? 'ec-marque-plaque' : '', loading ? 'is-loading' : '', className]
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
      {/*  LA PLAQUE DE CONTRÔLE — un disque de surface, dessiné dans le SVG :
          ni `box-shadow` (le flou est interdit, C9), ni fond de boîte (il
          serait carré et couvrirait l'air autour de la marque). Elle n'existe
          que sur les quatre fonds espresso de l'application (DÉR-08) ; partout
          ailleurs, la marque se pose à même la page. */}
      {plaque && <circle className="ec-marque-plaque-fond" cx="50" cy="50" r="61.5" />}

      {/* ── la béquille et le sol, derrière la tablette ── */}
      <g className="ec-marque-socle">
        <polygon points="33,76 38,76 28,84 23,84" />
        <polygon points="67,76 62,76 72,84 77,84" />
        <rect x="17" y="84" width="66" height="2" rx="1" />
      </g>

      {/* ── la tablette, et l'écran qui laisse voir le fond ── */}
      <rect
        className="ec-marque-boite"
        x={BOITIER.x}
        y={BOITIER.y}
        width={BOITIER.w}
        height={BOITIER.h}
        rx={BOITIER.r}
      />
      <rect
        className="ec-marque-ecran"
        x={ECRAN.x}
        y={ECRAN.y}
        width={ECRAN.w}
        height={ECRAN.h}
        rx={ECRAN.r}
      />
      <rect className="ec-marque-curseur" x="79.2" y="62" width="2.4" height="7" rx="1.2" />

      {/* ── ce que montre l'écran : les barres, l'empreinte, la coche ── */}
      <g className="ec-marque-barres">
        {BARRES.map((x) => (
          <rect key={x} x={x} y="29" width="8" height="2.8" rx="1.4" />
        ))}
      </g>
      <g className="ec-marque-empreinte" strokeWidth="2.4" strokeLinecap="round">
        {ARCS.map(([rx, ry]) => (
          <path key={rx} d={anneau(rx, ry)} />
        ))}
      </g>
      <path
        className="ec-marque-coche"
        d="M 56 54 L 63 62 L 74 45"
        strokeWidth="7.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
