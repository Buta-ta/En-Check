import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, CalendarClock, FileText, RefreshCw } from 'lucide-react'
import EmployeeLayout from '../../components/EmployeeLayout'
import EmployeeAuthService from '../../services/employeeAuthService'
import StorageDocumentLink from '../../components/StorageDocumentLink'
import { HR_DOCUMENT_CATEGORIES, listerDocumentsRh } from '../../services/employeeHrDocuments'
import './EmployeeDocuments.css'

function dateLisible(value) {
  if (!value) return 'Aucune échéance'
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? 'Échéance non disponible' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(date)
}

export default function EmployeeDocuments() {
  const navigate = useNavigate()
  const [employee, setEmployee] = useState(null)
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async (current = EmployeeAuthService.getEmployee()) => {
    setLoading(true)
    setError('')
    if (current?.method === 'legacy') {
      setDocuments([])
      setError('Pour consulter les documents privés, votre compte doit être activé avec une connexion sécurisée. Contactez votre administration.')
      setLoading(false)
      return
    }
    try {
      setDocuments(await listerDocumentsRh(current?.id))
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
    load(current)
  }, [load, navigate])

  if (!employee) return null
  return (
    <EmployeeLayout tableau employeeTableau={employee}>
      <main className="edoc-page">
        <header className="edoc-header">
          <button type="button" className="edoc-back" onClick={() => navigate('/employee/dashboard')}><ArrowLeft size={16} /> Tableau de bord</button>
          <div className="edoc-title-row"><div className="edoc-icon"><FileText size={22} /></div><div><h1>Mes documents</h1><p>Les documents que votre administration a autorisés à partager avec vous.</p></div><button type="button" className="edoc-refresh" onClick={() => load(employee)} disabled={loading}><RefreshCw size={15} /> Actualiser</button></div>
        </header>
        {loading && <p className="edoc-state" role="status">Chargement de vos documents…</p>}
        {!loading && error && <p className="edoc-error" role="alert">{error}</p>}
        {!loading && !error && documents.length === 0 && <div className="edoc-state"><FileText size={25} /><p>Aucun document partagé pour le moment.</p></div>}
        {!loading && !error && documents.length > 0 && <section className="edoc-list" aria-label="Documents partagés">
          {documents.map((document) => {
            const category = HR_DOCUMENT_CATEGORIES.find((item) => item.value === document.category)?.label || 'Autre'
            return <article className="edoc-card" key={document.id}><div className="edoc-card-main"><FileText size={18} /><div><h2>{document.file_name}</h2><p>{category}</p><small><CalendarClock size={13} /> Échéance : {dateLisible(document.expires_on)}</small></div></div><StorageDocumentLink className="edoc-open" reference={document.file_path} bucket="employee-hr-documents">Télécharger</StorageDocumentLink></article>
          })}
        </section>}
      </main>
    </EmployeeLayout>
  )
}
