import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, History, RefreshCw } from 'lucide-react'
import EmployeeLayout from '../../components/EmployeeLayout'
import EmployeeAuthService from '../../services/employeeAuthService'
import { LIBELLES_CHAMPS_DOSSIER, monHistoriqueDossier } from '../../services/employeeProfileHistory'
import './EmployeeHistorique.css'

function valeurLisible(value) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function dateLisible(value) {
  if (!value) return 'Date inconnue'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date inconnue'
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'long', timeStyle: 'short',
  }).format(date)
}

function actionLisible(action) {
  if (action === 'created') return 'Création du dossier'
  if (action === 'deactivated') return 'Dossier désactivé'
  if (action === 'reactivated') return 'Dossier réactivé'
  if (action === 'deleted') return 'Dossier supprimé'
  return 'Dossier mis à jour'
}

export default function EmployeeHistorique() {
  const navigate = useNavigate()
  const [employee, setEmployee] = useState(null)
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setEvents(await monHistoriqueDossier())
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const current = EmployeeAuthService.getEmployee()
    if (!current) {
      navigate('/employee/login')
      return
    }
    setEmployee(current)
    load()
  }, [load, navigate])

  if (!employee) return null

  return (
    <EmployeeLayout tableau employeeTableau={employee}>
      <main className="ehist-page">
        <header className="ehist-header">
          <button type="button" className="ehist-back" onClick={() => navigate('/employee/dashboard')}>
            <ArrowLeft size={17} /> Tableau de bord
          </button>
          <div className="ehist-title-row">
            <div className="ehist-icon"><History size={22} /></div>
            <div>
              <h1>Historique de mon dossier</h1>
              <p>Les principales modifications enregistrées sur votre fiche employé.</p>
            </div>
            <button type="button" className="ehist-refresh" onClick={load} disabled={loading}>
              <RefreshCw size={15} /> Actualiser
            </button>
          </div>
          <p className="ehist-privacy">Les informations personnelles sensibles ne sont pas affichées ici.</p>
        </header>

        {loading && <p className="ehist-state" role="status">Chargement de l’historique…</p>}
        {!loading && error && (
          <div className="ehist-error" role="alert">
            <p>{error}</p>
            <button type="button" onClick={load}>Réessayer</button>
          </div>
        )}
        {!loading && !error && events.length === 0 && (
          <div className="ehist-empty"><History size={25} /><p>Aucun changement de dossier à afficher.</p></div>
        )}
        {!loading && !error && events.length > 0 && (
          <ol className="ehist-list">
            {events.map((event, index) => {
              const fields = Object.entries(event.changed_fields || {})
                .filter(([key]) => LIBELLES_CHAMPS_DOSSIER[key])
              return (
                <li className="ehist-event" key={`${event.occurred_at}-${index}`}>
                  <span className="ehist-dot" aria-hidden="true" />
                  <article className="ehist-card">
                    <div className="ehist-event-head">
                      <h2>{actionLisible(event.action)}</h2>
                      <time dateTime={event.occurred_at}>{dateLisible(event.occurred_at)}</time>
                    </div>
                    <p className="ehist-actor">Par {event.actor_label || 'Système'}</p>
                    {fields.length > 0 ? (
                      <ul className="ehist-fields">
                        {fields.map(([key, change]) => (
                          <li key={key}>
                            <strong>{LIBELLES_CHAMPS_DOSSIER[key]}</strong>
                            <span>{valeurLisible(change?.before)} <b aria-hidden="true">→</b> {valeurLisible(change?.after)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="ehist-no-fields">Les détails de cette modification ne sont pas affichés.</p>}
                  </article>
                </li>
              )
            })}
          </ol>
        )}
      </main>
    </EmployeeLayout>
  )
}
