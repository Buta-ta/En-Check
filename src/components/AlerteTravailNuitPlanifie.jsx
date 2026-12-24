import { useState } from 'react'
import { Moon } from 'lucide-react'
import PanneauDroit from './PanneauDroit'
import { reglePays, DOMAINE_NUIT } from '../lib/conformiteTempsTravail'
import { minutesNuitHorairePlanifie } from '../services/travailNuit'

function libelleJour(iso) { return new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) }

export default function AlerteTravailNuitPlanifie({ employe, postes = [], compact = false, className = '' }) {
  const [ouvert, setOuvert] = useState(false)
  const pays = employe?.enterprises?.country_code
  const candidats = postes.map(poste => ({ ...poste, minutes: minutesNuitHorairePlanifie({
    debut: poste.shift?.start_time, fin: poste.shift?.end_time,
    pauseDebut: poste.shift?.has_break ? poste.shift?.break_start : null,
    pauseFin: poste.shift?.has_break ? poste.shift?.break_end : null,
    codePays: pays,
  }) })).filter(p => p.minutes > 0)
  if (!candidats.length) return null
  const plage = reglePays(pays, DOMAINE_NUIT, 'plage_nuit')?.valeur || 'la plage de nuit locale'
  const detail = candidats.map(p => `${libelleJour(p.date)} : ${p.shift.start_time?.slice(0, 5)}–${p.shift.end_time?.slice(0, 5)} (${Math.floor(p.minutes / 60)} h ${String(p.minutes % 60).padStart(2, '0')} dans la plage)`).join('\n')
  const boutonClass = className || (compact ? 'sk-duree-signal' : 'pointages-duration-alert is-year')
  return <>
    <button type="button" className={boutonClass} title="Poste planifié chevauchant la plage de nuit — vérification préventive" aria-label={`Poste planifié de nuit à vérifier pour ${employe?.first_name || ''} ${employe?.last_name || ''}`} aria-haspopup="dialog" onClick={e => { e.stopPropagation(); setOuvert(true) }}>
      <Moon size={compact ? 14 : 13} aria-hidden="true" />
      {!compact && `${candidats.length} poste${candidats.length > 1 ? 's' : ''} de nuit · vérifier`}
    </button>
    {ouvert && <PanneauDroit titre={`Travail de nuit planifié · ${employe?.first_name || ''} ${employe?.last_name || ''}`.trim()} pays={pays} sansSources verdict="Signal préventif — poste planifié de nuit" ton="inconnu" explication={`Le planning prévoit un chevauchement avec ${plage}. Il s’agit d’un horaire prévu, pas d’une preuve que le travail sera effectué.\n\n${detail}`} consequence="Avant le poste, vérifiez les règles locales applicables, l’âge à la date prévue, les dérogations éventuelles et l’organisation du repos. Ce signal ne conclut pas à une infraction; rapprochez-le ensuite des pointages réels et des règles de paie." surFermer={() => setOuvert(false)} />}
  </>
}
