import { memo, useId } from 'react'
import carte from './carteMonde.json'
import { PAYS_COUVERTS_CHARGEMENT } from '../../data/couvertureChargement'
import './CarteCouvertureChargement.css'

const noms = Object.fromEntries(PAYS_COUVERTS_CHARGEMENT.map(({ code, nom }) => [code, nom]))
const reperesLegendes = new Set(['FR', 'BJ', 'CG', 'SN'])

// Décor purement géographique : ni clients localisés, ni statut juridique.
// Aucune étape, minuterie ou requête : tous les pays respirent ensemble,
// indépendamment des mises à jour de progression du chargement.
export default memo(function CarteCouvertureChargement() {
  const id = useId().replace(/:/g, '')
  const points = `emp-monde-points-${id}`
  const cuivre = `emp-monde-cuivre-${id}`
  return (
    <div className="emp-loading-map" aria-hidden="true" data-testid="loading-coverage-map">
      <svg className="emp-loading-map-world" viewBox={carte.viewBox} preserveAspectRatio="xMidYMid slice" focusable="false">
        <defs>
          <pattern id={points} width="5" height="5" patternUnits="userSpaceOnUse">
            <circle className="emp-loading-map-dot" cx="2.5" cy="2.5" r="0.85" />
          </pattern>
          <pattern id={cuivre} width="5" height="5" patternUnits="userSpaceOnUse">
            <circle className="emp-loading-map-dot--covered" cx="2.5" cy="2.5" r="1.15" />
          </pattern>
        </defs>
        <path className="emp-loading-map-land" d={carte.terres} fill={`url(#${points})`} />
        <g className="emp-loading-map-countries">
          {carte.pays.map(({ code, x, y, territoire }) => (
            <g key={code} data-country={code}>
              {territoire && <path d={territoire} fill={`url(#${cuivre})`} />}
              <circle className="emp-loading-map-pin" cx={x} cy={y} r="2.7" />
              {reperesLegendes.has(code) && (
                <>
                  <circle className="emp-loading-map-ring" cx={x} cy={y} r="10" />
                  <circle className="emp-loading-map-ring emp-loading-map-ring--outer" cx={x} cy={y} r="17" />
                  <text x={code === 'CG' ? x - 12 : x + 12} y={y - 13} textAnchor={code === 'CG' ? 'end' : 'start'}>{noms[code]}</text>
                </>
              )}
            </g>
          ))}
        </g>
      </svg>
      {/* Le panneau peut masquer des repères sur une carte centrée : garder
          les quatre noms lisibles, sans déplacer ni dupliquer les pays. */}
      <div className="emp-loading-map-caption">
        {PAYS_COUVERTS_CHARGEMENT.map(({ code, nom }) => (
          <span key={code}>{nom}</span>
        ))}
      </div>
    </div>
  )
})
