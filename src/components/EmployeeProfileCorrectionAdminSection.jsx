import { useCallback, useState } from 'react'
import { Check, RefreshCw, X } from 'lucide-react'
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
  const [loading, setLoading] = useState(false)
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

  const pendingCount = requests.filter((request) => request.status === 'pending').length

  const Wrapper = expanded ? 'div' : 'details'
  return (
    <section className="epcr" aria-label="Demandes de correction du dossier">
      <Wrapper onToggle={(event) => { if (event.currentTarget.open) load() }}>
        {!expanded && <summary>Demandes de correction {pendingCount ? `· ${pendingCount} en attente` : ''}</summary>}
        <div className="epcr-content">
          <header className="epcr-heading">
            <p>Les propositions ne modifient la fiche qu’après approbation. Les changements approuvés sont inscrits dans l’historique du dossier.</p>
            <button type="button" onClick={load} disabled={loading} aria-label="Actualiser les demandes"><RefreshCw size={15} /> Actualiser</button>
          </header>
          {loading && <p role="status">Chargement des demandes…</p>}
          {error && <p className="epcr-error" role="alert">{error}</p>}
          {feedback && <p className="epcr-feedback" role="status">{feedback}</p>}
          {!loading && !error && requests.length === 0 && <p>Aucune demande de correction reçue pour cette fiche.</p>}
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
                  return <div key={key}><dt>{field.label}</dt><dd><span>{readable(request.original_values?.[key], field)}</span><b aria-hidden="true">→</b><strong>{readable(value, field)}</strong></dd></div>
                })}
              </dl>
              {request.employee_note && <p className="epcr-note"><strong>Précision du salarié :</strong> {request.employee_note}</p>}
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
        </div>
      </Wrapper>
    </section>
  )
}
