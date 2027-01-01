// Le planning réel d'un employé sur la semaine en cours, dans la barre intelligente.
// Il se relit tout seul : horaires et absences arrivent en temps réel (canal) ; les
// exceptions datées et jours fériés, non publiés en temps réel, sont relus toutes
// les 20 secondes tant que la carte est affichée.
import { useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { chargerPlanningEmployeSemaine } from '../../../services/planningEmployeSemaine'
import './PlanningSemaineCard.css'

const INTERVALLE_RELECTURE_MS = 20000

function libelleCase(shift) {
  if (!shift) return { titre: 'Repos', detail: '' }
  if (shift.isAbsence) return { titre: shift.name || 'Absence', detail: shift.end_time || '' }
  if (shift.isRest) return { titre: 'Repos', detail: shift.subtitle || '' }
  if (shift.isTransitionIndisponible || shift.isScheduleUnavailable) return { titre: 'Planning à vérifier', detail: 'Lecture incomplète' }
  if (shift.isScheduleUndefined) return { titre: 'Horaire non défini', detail: '' }
  const pause = shift.has_break && shift.break_start && shift.break_end
    ? ` · pause ${shift.break_start}–${shift.break_end}`
    : ''
  return { titre: `${shift.start_time} – ${shift.end_time}`, detail: `${shift.name || ''}${pause}` }
}

export default function PlanningSemaineCard({ result, isSelected, onClick }) {
  const [etat, setEtat] = useState({ chargement: true, data: null, erreur: null })
  const [relecture, setRelecture] = useState(0)
  const employeId = result.employeeId
  const entrepriseId = result.enterpriseId

  useEffect(() => {
    let vivant = true
    chargerPlanningEmployeSemaine(employeId)
      .then((data) => { if (vivant) setEtat({ chargement: false, data, erreur: null }) })
      .catch((erreur) => {
        console.error('[recherche] planning de la semaine indisponible', erreur)
        if (vivant) setEtat((prev) => ({ chargement: false, data: prev.data, erreur: 'Planning momentanément indisponible.' }))
      })
    return () => { vivant = false }
  }, [employeId, relecture])

  // Changement d'horaire : relecture immédiate.
  useEffect(() => {
    const relancer = () => setRelecture((v) => v + 1)
    let canal = supabase
      .channel(`planning-semaine-${employeId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'employee_schedules', filter: `employee_id=eq.${employeId}` }, relancer)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'absences', filter: `employee_id=eq.${employeId}` }, relancer)
    if (entrepriseId) {
      canal = canal.on('postgres_changes', { event: '*', schema: 'public', table: 'work_schedules', filter: `enterprise_id=eq.${entrepriseId}` }, relancer)
    }
    canal = canal.subscribe()
    return () => { supabase.removeChannel(canal) }
  }, [employeId, entrepriseId])

  // Absences, exceptions datées et fériés : relecture périodique (non publiés en temps réel).
  useEffect(() => {
    const minuteur = setInterval(() => setRelecture((v) => v + 1), INTERVALLE_RELECTURE_MS)
    return () => clearInterval(minuteur)
  }, [])

  const { data, erreur, chargement } = etat
  const nom = result.employeeName

  return (
    <div
      className={`result-card-modern planning-semaine-carte${isSelected ? ' selected' : ''}`}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onClick?.() }}
    >
      <div className="planning-semaine-tete">
        <strong>Planning de {nom}</strong>
        <span>{data ? `${data.debut} → ${data.fin}` : 'Cette semaine'}</span>
      </div>
      {chargement && !data && <p className="planning-semaine-etat">Chargement…</p>}
      {erreur && <p className="planning-semaine-etat is-erreur" role="alert">{erreur}</p>}
      {data && (
        <ol className="planning-semaine-jours">
          {data.jours.map((jour) => {
            const { titre, detail } = libelleCase(jour.shift)
            return (
              <li key={jour.date} className={jour.ferie ? 'is-ferie' : ''}>
                <span className="planning-semaine-jour">{jour.libelle}</span>
                <span className="planning-semaine-date">{jour.date.slice(8)}</span>
                <span className="planning-semaine-case">
                  <strong>{titre}</strong>
                  {detail && <small>{detail}</small>}
                </span>
                {jour.ferie && <em className="planning-semaine-ferie">{jour.ferie}</em>}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
