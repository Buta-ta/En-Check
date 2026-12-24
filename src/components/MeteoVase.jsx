import { useEffect, useState } from 'react'

// Météo de Cotonou (Bénin) : Open-Meteo, API gratuite sans clé pour un usage
// non commercial. Données sous licence CC BY 4.0 (mention « Open-Meteo »).
const LATITUDE = 6.3703
const LONGITUDE = 2.3912
const URL_METEO = `https://api.open-meteo.com/v1/forecast?latitude=${LATITUDE}&longitude=${LONGITUDE}&current=temperature_2m,weather_code,is_day&timezone=Africa%2FPorto-Novo`
const RAFRAICHISSEMENT_MS = 30 * 60 * 1000

// Codes WMO renvoyés par Open-Meteo, ramenés à quelques états visibles.
export function etatMeteo(code) {
  if (code === 0 || code === 1) return 'degage'
  if (code === 2 || code === 3) return 'nuageux'
  if (code === 45 || code === 48) return 'brouillard'
  if (code >= 51 && code <= 67) return 'pluie'
  if (code >= 80 && code <= 82) return 'averses'
  if (code >= 95) return 'orage'
  return 'nuageux'
}

const LIBELLES = {
  degage: 'Dégagé',
  nuageux: 'Nuageux',
  brouillard: 'Brouillard',
  pluie: 'Pluie',
  averses: 'Averses',
  orage: 'Orage',
}

function MeteoIcone({ etat, jour }) {
  const nuage = etat !== 'degage' || !jour
  return (
    <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
      {etat === 'degage' && jour && (
        <g>
          <g className="meteo-rayons" stroke="#F6B73C" strokeWidth="2.2" strokeLinecap="round">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <line key={a} x1="20" y1="3" x2="20" y2="8" transform={`rotate(${a} 20 20)`} />
            ))}
          </g>
          <circle cx="20" cy="20" r="9" fill="url(#meteo-soleil)" />
        </g>
      )}
      {etat === 'degage' && !jour && (
        <g className="meteo-lune">
          <mask id="meteo-lune-masque">
            <rect width="40" height="40" fill="#fff" />
            <circle cx="27" cy="15" r="9" fill="#000" />
          </mask>
          <circle cx="19" cy="20" r="11" fill="#E6DDBF" mask="url(#meteo-lune-masque)" />
        </g>
      )}
      {nuage && (
        <g className={etat === 'orage' ? 'meteo-nuage meteo-nuage-sombre' : 'meteo-nuage'}>
          <g fill={etat === 'pluie' || etat === 'averses' || etat === 'orage' ? '#6B7785' : '#AEB9C4'}>
            <circle cx="14" cy="22" r="6" />
            <circle cx="21" cy="18" r="8" />
            <circle cx="28" cy="22" r="6" />
            <rect x="14" y="22" width="20" height="6" rx="3" />
          </g>
        </g>
      )}
      {(etat === 'pluie' || etat === 'averses') && (
        <g className="meteo-gouttes" stroke="#6FB8E8" strokeWidth="2" strokeLinecap="round">
          <line x1="15" y1="31" x2="13" y2="36" />
          <line x1="21" y1="31" x2="19" y2="36" />
          <line x1="27" y1="31" x2="25" y2="36" />
        </g>
      )}
      {etat === 'orage' && (
        <polygon className="meteo-eclair" points="22,28 17,34 21,34 18,39 26,31 22,31" fill="#F6C23E" />
      )}
      <defs>
        <radialGradient id="meteo-soleil" cx="40%" cy="38%" r="65%">
          <stop offset="0%" stopColor="#FFE58A" />
          <stop offset="100%" stopColor="#F29A1F" />
        </radialGradient>
      </defs>
    </svg>
  )
}

export default function MeteoVase() {
  const [meteo, setMeteo] = useState(null)

  useEffect(() => {
    let annule = false
    const charger = async () => {
      try {
        const res = await fetch(URL_METEO, { signal: AbortSignal.timeout(6000) })
        if (!res.ok) return
        const json = await res.json()
        const c = json?.current
        if (!annule && c && typeof c.temperature_2m === 'number') {
          setMeteo({ temperature: c.temperature_2m, code: c.weather_code, jour: c.is_day === 1 })
        }
      } catch {
        // Pas de météo : le widget reste absent, sans bloquer la barre.
      }
    }
    charger()
    const id = setInterval(charger, RAFRAICHISSEMENT_MS)
    return () => { annule = true; clearInterval(id) }
  }, [])

  if (!meteo) return null
  const etat = etatMeteo(meteo.code)
  return (
    <div className="meteo-vase" title="Météo de Cotonou · données Open-Meteo">
      <MeteoIcone etat={etat} jour={meteo.jour} />
      <span className="meteo-vase-temp">{Math.round(meteo.temperature)}°</span>
      <span className="meteo-vase-lieu">
        Cotonou · {LIBELLES[etat]}
        <span className="meteo-vase-source">Open-Meteo</span>
      </span>
    </div>
  )
}
