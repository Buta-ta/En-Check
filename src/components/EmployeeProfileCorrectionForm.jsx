import { useCallback, useMemo, useState } from 'react'
import { CheckCircle2, Clock3, Plus, Send } from 'lucide-react'
import './EmployeeProfileCorrectionForm.css'
import {
  CHAMPS_CORRECTION_DOSSIER,
  demanderCorrectionDossier,
  mesDemandesCorrectionDossier,
} from '../services/employeeProfileCorrections'

function dateLisible(value) {
  if (!value) return 'Date inconnue'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date inconnue' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' }).format(date)
}

function valeurActuelle(value, field) {
  if (value === null || value === undefined || value === '') return 'Non renseigné'
  return field.values?.[value] || String(value)
}

function valeurProposee(value, field) {
  if (value === null || value === undefined || value === '') return 'Effacer cette information'
  return field.values?.[value] || String(value)
}

function etatLabel(status) {
  if (status === 'approved') return 'Approuvée'
  if (status === 'rejected') return 'Refusée'
  return 'En attente'
}

export default function EmployeeProfileCorrectionForm({ profile }) {
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadingError, setLoadingError] = useState('')
  const [field, setField] = useState('')
  const [value, setValue] = useState('')
  const [proposals, setProposals] = useState({})
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [formError, setFormError] = useState('')

  const loadRequests = useCallback(async () => {
    setLoading(true)
    setLoadingError('')
    try {
      setRequests(await mesDemandesCorrectionDossier())
    } catch (error) {
      setLoadingError(error.message)
    } finally {
      setLoading(false)
    }
  }, [])


  const fieldsAvailable = useMemo(
    () => Object.keys(CHAMPS_CORRECTION_DOSSIER).filter((key) => !Object.hasOwn(proposals, key)),
    [proposals],
  )
  const pending = requests.some((request) => request.status === 'pending')

  const addProposal = () => {
    if (!field) return
    const definition = CHAMPS_CORRECTION_DOSSIER[field]
    if (definition.required && !value.trim()) {
      setFormError(`${definition.label} ne peut pas être vide.`)
      return
    }
    if (definition.type === 'number' && value !== '' && (!/^\d{1,3}$/.test(value) || Number(value) > 100)) {
      setFormError('Le nombre de personnes à charge doit être compris entre 0 et 100.')
      return
    }
    setProposals((current) => ({ ...current, [field]: value === '__clear__' || value.trim() === '' ? null : value.trim() }))
    setField('')
    setValue('')
    setFormError('')
    setFeedback('')
  }

  const send = async (event) => {
    event.preventDefault()
    setFormError('')
    setFeedback('')
    if (pending) {
      setFormError('Une demande est déjà en attente de traitement.')
      return
    }
    if (!Object.keys(proposals).length) {
      setFormError('Ajoutez au moins une information à corriger.')
      return
    }
    setSending(true)
    try {
      await demanderCorrectionDossier(proposals, note)
      setProposals({})
      setNote('')
      setFeedback('Votre demande a été transmise à l’administration. Votre dossier ne change qu’après approbation.')
      await loadRequests()
    } catch (error) {
      setFormError(error.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="ecorr">
      <details className="ecorr-details" onToggle={(event) => { if (event.currentTarget.open) loadRequests() }}>
        <summary>Demander une correction de mon dossier</summary>
        <p className="ecorr-intro">Proposez une ou plusieurs valeurs. Elles seront vérifiées par l’administration et ne modifieront pas votre dossier automatiquement.</p>

        {pending && <p className="ecorr-pending" role="status"><Clock3 size={15} /> Une demande est en cours d’examen. Vous pourrez en envoyer une autre après son traitement.</p>}
        {feedback && <p className="ecorr-success" role="status"><CheckCircle2 size={16} />{feedback}</p>}

        {!pending && <form onSubmit={send}>
          <div className="ecorr-add-row">
            <label>
              <span>Information à corriger</span>
              <select value={field} onChange={(event) => { setField(event.target.value); setValue('') }}>
                <option value="">Choisir une information</option>
                {fieldsAvailable.map((key) => <option key={key} value={key}>{CHAMPS_CORRECTION_DOSSIER[key].label}</option>)}
              </select>
            </label>
            {field && <div className="ecorr-value-field">
              <span className="ecorr-current">Actuellement : {valeurActuelle(profile[field], CHAMPS_CORRECTION_DOSSIER[field])}</span>
              <label>
                <span>Valeur souhaitée</span>
                {CHAMPS_CORRECTION_DOSSIER[field].type === 'select' ? (
                  <select value={value} onChange={(event) => setValue(event.target.value)}>
                    <option value="">Choisir…</option>
                    {Object.entries(CHAMPS_CORRECTION_DOSSIER[field].values).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    {!CHAMPS_CORRECTION_DOSSIER[field].required && <option value="__clear__">Effacer l’information</option>}
                  </select>
                ) : (
                  <input
                    type={CHAMPS_CORRECTION_DOSSIER[field].type}
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    maxLength={CHAMPS_CORRECTION_DOSSIER[field].type === 'number' ? 3 : 200}
                    min={CHAMPS_CORRECTION_DOSSIER[field].type === 'number' ? 0 : undefined}
                    max={CHAMPS_CORRECTION_DOSSIER[field].type === 'number' ? 100 : undefined}
                    placeholder={CHAMPS_CORRECTION_DOSSIER[field].required ? 'Saisir la valeur' : 'Saisir une valeur, ou laisser vide pour effacer'}
                  />
                )}
              </label>
              <button type="button" className="ecorr-add" onClick={addProposal}><Plus size={15} /> Ajouter</button>
            </div>}
          </div>

          {Object.entries(proposals).length > 0 && <ul className="ecorr-proposals" aria-label="Corrections proposées">
            {Object.entries(proposals).map(([key, proposed]) => (
              <li key={key}>
                <span><strong>{CHAMPS_CORRECTION_DOSSIER[key].label}</strong><small>{valeurActuelle(profile[key], CHAMPS_CORRECTION_DOSSIER[key])} → {valeurProposee(proposed, CHAMPS_CORRECTION_DOSSIER[key])}</small></span>
                <button type="button" onClick={() => setProposals((current) => { const next = { ...current }; delete next[key]; return next })}>Retirer</button>
              </li>
            ))}
          </ul>}

          <label className="ecorr-note">
            <span>Précision (facultatif)</span>
            <textarea value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} rows={3} placeholder="Expliquez brièvement la correction, sans ajouter d’informations inutiles." />
          </label>
          {formError && <p className="ecorr-error" role="alert">{formError}</p>}
          <button className="ecorr-submit" type="submit" disabled={sending || !Object.keys(proposals).length}>
            <Send size={15} /> {sending ? 'Envoi…' : 'Transmettre à l’administration'}
          </button>
        </form>}

        <div className="ecorr-history">
          <h3>Mes demandes précédentes</h3>
          {loading && <p role="status">Chargement des demandes…</p>}
          {!loading && loadingError && <p className="ecorr-error" role="alert">{loadingError} <button type="button" onClick={loadRequests}>Réessayer</button></p>}
          {!loading && !loadingError && requests.length === 0 && <p>Aucune demande envoyée.</p>}
          {!loading && !loadingError && requests.map((request) => (
            <article className="ecorr-request" key={request.request_id}>
              <header><strong>{etatLabel(request.status)}</strong><time>{dateLisible(request.created_at)}</time></header>
              <p>{Object.entries(request.requested_changes || {}).map(([key, next], index) => `${index ? ' · ' : ''}${CHAMPS_CORRECTION_DOSSIER[key]?.label || key}: ${valeurProposee(next, CHAMPS_CORRECTION_DOSSIER[key] || {})}`)}</p>
              {request.employee_note && <p className="ecorr-request-note">Votre précision : {request.employee_note}</p>}
              {request.review_note && <p className="ecorr-request-note">Réponse de l’administration : {request.review_note}</p>}
            </article>
          ))}
        </div>
      </details>
    </div>
  )
}
