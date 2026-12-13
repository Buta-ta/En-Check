import { useCallback, useEffect, useState } from 'react'
import { Check, ClipboardList, RefreshCw, X } from 'lucide-react'
import {
  CHAMPS_CORRECTION_DOSSIER,
  demandesCorrectionDossierAdmin,
  traiterDemandeCorrectionDossier,
} from '../services/employeeProfileCorrections'
import './EmployeeProfileCorrectionAdminSection.css'

function dateHeure(value) {
  if (!value) return 'Date inconnue'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date inconnue' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function readable(value, field) {
  if (value === null || value === undefined || value === '') return 'Non renseigné'
  if (field?.values?.[value]) return field.values[value]
  return String(value)
}

export default function EmployeeProfileCorrectionAdminSection({ employeeId, requests: providedRequests, onRefresh, expanded = false, canReview = true }) {
  const [localRequests, setRequests] = useState([])
  const [loading, setLoading] = useState(providedRequests === undefined)
  const [error, setError] = useState('')
  const [notes, setNotes] = useState({})
  const [busyId, setBusyId] = useState('')
  const [feedback, setFeedback] = useState('')
  const requests = providedRequests ?? localRequests

  const load = useCallback(async () => {
    if (onRefresh) return onRefresh()
    if (!employeeId) return
    setLoading(true)
    setError('')
    try {
      setRequests(await demandesCorrectionDossierAdmin(employeeId))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [employeeId, onRefresh])

  useEffect(() => {
    if (providedRequests === undefined) void load()
  }, [load, providedRequests])

  const decide = async (request, decision) => {
    if (!canReview || busyId) return
    setBusyId(request.request_id)
    setError('')
    setFeedback('')
    try {
      await traiterDemandeCorrectionDossier(request.request_id, decision, notes[request.request_id] || '')
      setFeedback(decision === 'approved' ? 'La demande a été approuvée et les champs ont été appliqués.' : 'La demande a été refusée.')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="epcr" aria-label="Demandes de correction du dossier">
      <header className="epcr-heading">
        <div>
          <h3>Demandes de correction</h3>
          <p>Une demande ne change pas la fiche tout de suite. Après approbation, les changements sont appliqués et ajoutés à l’historique du dossier.</p>
        </div>
        <button type="button" onClick={load} disabled={loading} aria-label="Actualiser les demandes"><RefreshCw size={15} /> Actualiser</button>
      </header>
      {loading && <p role="status">Chargement des demandes…</p>}
      {error && <p className="epcr-error" role="alert">{error}</p>}
      {feedback && <p className="epcr-feedback" role="status">{feedback}</p>}
      {!loading && !error && requests.length === 0 && <div className="epcr-empty"><span><ClipboardList size={24} aria-hidden="true" /></span><strong>Aucune demande de correction pour le moment</strong><p>Les demandes de correction de la personne apparaîtront ici. Elles ne seront appliquées qu’après votre approbation.</p></div>}
      {!loading && requests.map((request) => (
        <article className="epcr-request" key={request.request_id}>
          <header className="epcr-request-head">
            <div>{expanded && <h3 className="epcr-employee">{request.employee_name || 'Employé'}</h3>}<h4>{request.status === 'pending' ? 'En attente' : request.status === 'approved' ? 'Approuvée' : 'Refusée'}</h4><time>{dateHeure(request.created_at)}</time></div>
            {request.status === 'pending' && <span className="epcr-pending">À traiter</span>}
          </header>
          <dl className="epcr-changes">
            {Object.entries(request.requested_changes || {}).map(([key, value]) => {
              const field = CHAMPS_CORRECTION_DOSSIER[key]
              if (!field) return null
              return <div key={key}><dt>{field.label}</dt><dd><span className="epcr-value"><small>Actuellement</small><span>{readable(request.original_values?.[key], field)}</span></span><b aria-hidden="true">→</b><span className="epcr-value epcr-value--proposed"><small>Proposition</small><strong>{readable(value, field)}</strong></span></dd></div>
            })}
          </dl>
          {request.employee_note && <p className="epcr-note"><strong>Précision de la personne :</strong> {request.employee_note}</p>}
          {request.status === 'pending' ? <>
            <label className="epcr-review-note"><span>Réponse à communiquer (facultatif)</span><textarea disabled={!canReview || Boolean(busyId)} rows={2} maxLength={1000} value={notes[request.request_id] || ''} onChange={(event) => setNotes((current) => ({ ...current, [request.request_id]: event.target.value }))} /></label>
            <div className="epcr-actions">
              <button type="button" className="epcr-approve" disabled={!canReview || Boolean(busyId)} onClick={() => decide(request, 'approved')}><Check size={15} /> {busyId === request.request_id ? 'Traitement…' : 'Approuver et appliquer'}</button>
              <button type="button" className="epcr-reject" disabled={!canReview || Boolean(busyId)} onClick={() => decide(request, 'rejected')}><X size={15} /> Refuser</button>
            </div>
          </> : <>
            {request.review_note && <p className="epcr-note"><strong>Réponse :</strong> {request.review_note}</p>}
            {request.reviewed_at && <p className="epcr-reviewed">Traitée le {dateHeure(request.reviewed_at)}</p>}
          </>}
        </article>
      ))}
    </section>
  )
}
