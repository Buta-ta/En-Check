import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

// Météo de la VILLE de l'entreprise active. La ville vient de la fiche
// entreprise (enterprises.ville, pays country_code), géocodée avec Open-Meteo,
// puis la prévision est lue sur l'API Open-Meteo.
// Open-Meteo : API gratuite sans clé pour un usage non commercial, données
// sous licence CC BY 4.0 (mention « Open-Meteo » affichée).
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

function MeteoIcone({ etat, jour, taille = 34 }) {
  const nuage = etat !== 'degage' || !jour
  return (
    <svg viewBox="0 0 40 40" width={taille} height={taille} aria-hidden="true" focusable="false" className="meteo-icone">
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

// Chargement : deux nuages qui se croisent en sens inverse.
function MeteoChargement() {
  return (
    <span className="meteo-chargement" role="status" aria-label="Chargement de la météo">
      <svg viewBox="0 0 60 30" width="50" height="26" aria-hidden="true" focusable="false">
        <g className="meteo-chargement-nuage meteo-chargement-nuage--a" fill="#F3ECE2">
          <circle cx="16" cy="18" r="6" />
          <circle cx="23" cy="14" r="8" />
          <circle cx="30" cy="18" r="6" />
          <rect x="16" y="18" width="20" height="6" rx="3" />
        </g>
        <g className="meteo-chargement-nuage meteo-chargement-nuage--b" fill="#D9CDBE">
          <circle cx="36" cy="16" r="5" />
          <circle cx="42" cy="12" r="7" />
          <circle cx="48" cy="16" r="5" />
          <rect x="36" y="16" width="17" height="5" rx="2.5" />
        </g>
      </svg>
    </span>
  )
}

async function lireVilleEntreprise(entrepriseId) {
  const { data, error } = await supabase
    .from('enterprises')
    .select('ville, country_code')
    .eq('id', entrepriseId)
    .maybeSingle()
  if (error || !data?.ville) return null
  return { ville: data.ville.trim(), pays: data.country_code || '' }
}

async function geocoder(ville, pays) {
  const params = new URLSearchParams({ name: ville, count: '1', language: 'fr', format: 'json' })
  if (pays) params.set('countryCode', pays)
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`, { signal: AbortSignal.timeout(6000) })
  if (!res.ok) return null
  const json = await res.json()
  const lieu = json?.results?.[0]
  if (!lieu) return null
  return { latitude: lieu.latitude, longitude: lieu.longitude, nom: lieu.name }
}

function jourCourt(iso) {
  // Dates Open-Meteo au format AAAA-MM-JJ, lues sans décalage de fuseau.
  const [a, m, j] = iso.split('-').map(Number)
  return new Date(a, m - 1, j).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')
}

export default function MeteoVase({ entrepriseId }) {
  const [etat, setEtat] = useState({ statut: 'inactif' })

  useEffect(() => {
    if (!entrepriseId) { setEtat({ statut: 'inactif' }); return undefined }
    let annule = false
    let lieu = null
    setEtat({ statut: 'chargement' })
    const charger = async () => {
      try {
        if (!lieu) {
          const fiche = await lireVilleEntreprise(entrepriseId)
          if (!fiche) { if (!annule) setEtat({ statut: 'inactif' }); return }
          const trouve = await geocoder(fiche.ville, fiche.pays)
          if (!trouve) { if (!annule) setEtat({ statut: 'inactif' }); return }
          lieu = trouve
        }
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lieu.latitude}&longitude=${lieu.longitude}&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=5&timezone=auto`
        const res = await fetch(url, { signal: AbortSignal.timeout(6000) })
        if (!res.ok) return
        const json = await res.json()
        const c = json?.current
        if (annule || !c || typeof c.temperature_2m !== 'number') return
        const d = json.daily || {}
        const jours = (d.time || []).slice(1, 5).map((iso, i) => ({
          libelle: jourCourt(iso),
          code: d.weather_code?.[i + 1],
          max: d.temperature_2m_max?.[i + 1],
          min: d.temperature_2m_min?.[i + 1],
        }))
        setEtat({
          statut: 'ok',
          nom: lieu.nom,
          temperature: c.temperature_2m,
          code: c.weather_code,
          jour: c.is_day === 1,
          jours,
        })
      } catch {
        if (!annule) setEtat({ statut: 'inactif' })
      }
    }
    charger()
    const id = setInterval(charger, RAFRAICHISSEMENT_MS)
    return () => { annule = true; clearInterval(id) }
  }, [entrepriseId])

  if (etat.statut === 'inactif') return null
  if (etat.statut === 'chargement') {
    return (
      <div className="meteo-vase meteo-vase--chargement">
        <MeteoChargement />
      </div>
    )
  }
  const actuel = etatMeteo(etat.code)
  return (
    <div className="meteo-vase" title={`Météo de ${etat.nom} · données Open-Meteo`}>
      <div className="meteo-vase-actuel">
        <MeteoIcone etat={actuel} jour={etat.jour} />
        <span className="meteo-vase-temp">{Math.round(etat.temperature)}°</span>
        <span className="meteo-vase-lieu">
          {etat.nom} · {LIBELLES[actuel]}
          <span className="meteo-vase-source">Open-Meteo</span>
        </span>
      </div>
      {etat.jours?.length > 0 && (
        <ul className="meteo-vase-jours" aria-label="Prévisions des prochains jours">
          {etat.jours.map((j) => (
            <li key={j.libelle + j.max} className="meteo-vase-jour">
              <span className="meteo-vase-jour-nom">{j.libelle}</span>
              <MeteoIcone etat={etatMeteo(j.code)} jour taille={22} />
              <span className="meteo-vase-jour-temp">{Math.round(j.max)}° <em>{Math.round(j.min)}°</em></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
