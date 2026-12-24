import { useState } from 'react'
import { Moon } from 'lucide-react'
import PanneauDroit from './PanneauDroit'
import { reglePays, DOMAINE_HS } from '../lib/conformiteTempsTravail'

function heures(minutes) { return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}` }

export default function ControleTravailNuit({ employe, date, analyse, ferie = false, compact = false, className = '' }) {
  const [ouvert, setOuvert] = useState(false)
  const pays = employe?.enterprises?.country_code
  const segments = (analyse?.segments || []).filter(s => !date || s.date === date)
  if (!analyse?.disponible || !segments.length) return null
  const total = segments.reduce((s, x) => s + x.minutes, 0)
  const minutesHS = segments.reduce((s, x) => s + (x.minutesHS || 0), 0)
  const estFerie = ferie || segments.some(s => s.ferie)
  const dimanche = segments.some(s => s.dimanche)
  const tauxNuitSemaine = reglePays(pays, DOMAINE_HS, 'majoration_nuit_semaine')
  const tauxNuitFerie = reglePays(pays, DOMAINE_HS, 'majoration_nuit_dimanche_ferie')
  const categories = [dimanche ? 'dimanche' : 'jour de semaine', estFerie ? 'jour férié (calendrier reconnu)' : null].filter(Boolean).join(' · ')
  const explication = `${heures(total)} travaillées entre ${analyse.plage.debut} h et ${analyse.plage.fin} h (${categories}). Vérifiez leur qualification et leur traitement.${minutesHS > 0 ? ` Environ ${heures(minutesHS)} se situent après le seuil hebdomadaire déclaré et sont à examiner comme heures supplémentaires.` : ''} ${minutesHS > 0 || segments.some(s => s.heuresSupplementaires == null) ? `Catégories minimales de majoration nocturne à examiner : ${dimanche || estFerie ? `${tauxNuitFerie?.valeur ?? 'non déterminée'} % dimanche/jour férié` : `${tauxNuitSemaine?.valeur ?? 'non déterminée'} % en semaine`}. Le système ne cumule pas automatiquement les majorations; vérifiez l'accord collectif, le calendrier des jours fériés et la règle de décompte.` : 'La qualification d’heure supplémentaire et la majoration applicable ne sont pas déduites de la seule présence dans la plage nocturne.'}`
  return <>
    <button type="button" className={className || (compact ? 'lj-signe' : 'pointages-duration-alert is-year')} title="Travail de nuit — heures repérées, qualification à vérifier" aria-label={`Travail de nuit : ${heures(total)} repérées, qualification à vérifier`} aria-haspopup="dialog" onClick={e => { e.stopPropagation(); setOuvert(true) }}>
      <Moon size={compact ? 14 : 13} /> {!compact && `${heures(total)} de nuit · vérifier`}
    </button>
    {ouvert && <PanneauDroit titre={`Travail de nuit · ${employe?.first_name || ''} ${employe?.last_name || ''}`.trim()} pays={pays} sansSources verdict="Heures nocturnes repérées — qualification à vérifier" ton="inconnu" explication={explication} consequence={`Repérage calculé à partir des pointages appariés. Les données incomplètes (${analyse.incomplets?.length || 0} jour(s)) et les heures supplémentaires estimées peuvent modifier l’analyse. Ce n’est ni un calcul de paie ni un constat de non-conformité. Les dérogations, horaires saisonniers et conventions applicables doivent être vérifiés humainement.`} surFermer={() => setOuvert(false)} />}
  </>
}
