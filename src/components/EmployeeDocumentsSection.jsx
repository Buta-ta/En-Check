import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, Eye, FileText, RefreshCw, Trash2, Upload } from 'lucide-react'
import StorageDocumentLink from './StorageDocumentLink'
import {
  HR_DOCUMENT_CATEGORIES,
  ajouterDocumentRh,
  listerDocumentsRh,
  supprimerDocumentRh,
} from '../services/employeeHrDocuments'
import './EmployeeDocumentsSection.css'

function dateLisible(value) {
  if (!value) return 'Sans échéance'
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? 'Échéance invalide' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(date)
}

export default function EmployeeDocumentsSection({ employeeId, enterpriseId, adminId }) {
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState(null)
  const [category, setCategory] = useState('other')
  const [expiresOn, setExpiresOn] = useState('')
  const [employeeVisible, setEmployeeVisible] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setDocuments(await listerDocumentsRh(employeeId))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [employeeId])

  useEffect(() => { load() }, [load])

  const upload = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    if (!file || saving) return
    setSaving(true)
    setError('')
    try {
      await ajouterDocumentRh({
        file,
        employeeId,
        enterpriseId,
        uploadedBy: adminId,
        category,
        expiresOn,
        employeeVisible,
      })
      setFile(null)
      setCategory('other')
      setExpiresOn('')
      setEmployeeVisible(false)
      form.reset()
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const remove = async (document) => {
    if (!window.confirm(`Supprimer « ${document.file_name} » du coffre RH ?`)) return
    setError('')
    try {
      await supprimerDocumentRh(document)
      setDocuments((items) => items.filter((item) => item.id !== document.id))
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <section className="ehr-documents" aria-labelledby="ehr-documents-title">
      <header className="ehr-documents-head">
        <div className="ehr-documents-icon"><FileText size={18} /></div>
        <div><h3 id="ehr-documents-title">Documents RH</h3><p>Coffre privé du dossier salarié</p></div>
        <button type="button" className="ehr-refresh" onClick={load} disabled={loading || saving} aria-label="Actualiser les documents">
          <RefreshCw size={15} />
        </button>
      </header>

      {error && <p className="ehr-error" role="alert">{error}</p>}

      <form className="ehr-upload" onSubmit={upload}>
        <label className="ehr-field"><span>Fichier (PDF, image ou document, 10 Mo max.)</span><input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" onChange={(event) => setFile(event.target.files?.[0] || null)} disabled={saving} /></label>
        <div className="ehr-form-row">
          <label className="ehr-field"><span>Catégorie</span><select value={category} onChange={(event) => setCategory(event.target.value)} disabled={saving}>{HR_DOCUMENT_CATEGORIES.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
          <label className="ehr-field"><span>Échéance (facultatif)</span><input type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} disabled={saving} /></label>
        </div>
        <label className="ehr-visible"><input type="checkbox" checked={employeeVisible} onChange={(event) => setEmployeeVisible(event.target.checked)} disabled={saving} /> Visible dans « Mes documents » côté salarié</label>
        <button className="ehr-submit" type="submit" disabled={!file || saving}><Upload size={15} />{saving ? 'Dépôt privé…' : 'Ajouter au dossier'}</button>
      </form>

      <div className="ehr-list" aria-live="polite">
        {loading ? <p className="ehr-state" role="status">Chargement des documents…</p>
          : documents.length === 0 ? <p className="ehr-state">Aucun document RH enregistré.</p>
            : documents.map((document) => {
              const cat = HR_DOCUMENT_CATEGORIES.find((item) => item.value === document.category)?.label || 'Autre'
              return (
                <article className="ehr-item" key={document.id}>
                  <div className="ehr-item-main"><FileText size={16} /><div><strong>{document.file_name}</strong><span>{cat} · {document.employee_visible ? 'Visible par le salarié' : 'Visible par l’administration'}</span><small><CalendarClock size={13} /> {dateLisible(document.expires_on)}</small></div></div>
                  <div className="ehr-actions">
                    <StorageDocumentLink className="ehr-open" reference={document.file_path} bucket="employee-hr-documents" title="Télécharger le document"><Eye size={15} /> Ouvrir</StorageDocumentLink>
                    <button type="button" className="ehr-delete" onClick={() => remove(document)} aria-label={`Supprimer ${document.file_name}`}><Trash2 size={15} /></button>
                  </div>
                </article>
              )
            })}
      </div>
    </section>
  )
}
