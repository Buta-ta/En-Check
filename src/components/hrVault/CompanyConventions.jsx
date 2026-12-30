import { useCallback, useEffect, useRef, useState } from 'react'
import { listerConventionsEntreprise, reserverConvention, reprendreConvention, definirRevueConvention } from '../../services/enterpriseConventionDocuments'
import StorageDocumentLink from '../StorageDocumentLink'

function RevueConvention({ row, canWrite, busy, save }) {
  const [date, setDate] = useState(row.review_on || '')
  const now = new Date()
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
  return <div>
    <span>Revue : {row.review_on || 'non définie'}{row.review_on && row.review_on <= today ? ' · À examiner' : ''}</span>
    {canWrite && <form onSubmit={(event) => { event.preventDefault(); save(row.id, date) }}>
      <label>Date de revue pour {row.title}<input type="date" value={date} disabled={busy} onChange={(event) => setDate(event.target.value)} /></label>
      <button type="submit" disabled={busy}>Enregistrer la revue</button>
    </form>}
  </div>
}

export default function CompanyConventions({ enterpriseId, adminId, canWrite, busy, onBusy }) {
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [file, setFile] = useState(null)
  const [type, setType] = useState('convention')
  const [title, setTitle] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const requestId = useRef(0)
  const load = useCallback(async () => {
    const id = ++requestId.current
    try {
      const data = await listerConventionsEntreprise(enterpriseId)
      if (id === requestId.current) { setRows(data); setError('') }
    } catch (err) {
      if (id === requestId.current) { setRows([]); setError(err.message) }
    }
  }, [enterpriseId])
  useEffect(() => {
    load()
    return () => { requestId.current += 1 }
  }, [load])
  const submit = async (event) => {
    event.preventDefault()
    if (busy || !canWrite) return
    onBusy(true); setError(''); setMessage('')
    try {
      const row = await reserverConvention({ file, enterpriseId, adminId, type, title, effectiveFrom: from, effectiveTo: to })
      const result = await reprendreConvention({ document: row, file, adminId })
      setMessage(result.complete ? 'Pièce déposée. Son authenticité et son applicabilité restent à vérifier.' : result.message)
      if (result.complete) { setFile(null); setTitle(''); setType('convention'); setFrom(''); setTo(''); event.target.reset() }
    } catch (err) { setError(err.message) }
    finally { await load(); onBusy(false) }
  }
  const resume = async (row, selectedFile) => {
    if (!selectedFile || busy || !canWrite) return
    onBusy(true); setError(''); setMessage('')
    try {
      const result = await reprendreConvention({ document: row, file: selectedFile, adminId })
      setMessage(result.complete ? 'Pièce déposée. Son authenticité et son applicabilité restent à vérifier.' : result.message)
    } catch (err) { setError(err.message) }
    finally { await load(); onBusy(false) }
  }
  const saveReview = async (id, date) => {
    if (busy || !canWrite) return
    onBusy(true); setError(''); setMessage('')
    try {
      await definirRevueConvention(id, date)
      setMessage('Date de revue enregistrée. Aucune suppression automatique.')
    } catch (err) { setError(err.message) }
    finally { await load(); onBusy(false) }
  }
  return <section className="hrv-card" aria-label="Pièces conventionnelles de l’entreprise">
    <h3>Pièces conventionnelles de l’entreprise</h3>
    <p>Documents privés de l’entreprise. Le dépôt ne confirme ni authenticité ni applicabilité et ne modifie pas la paie.</p>
    <p>La date de revue est choisie par l’entreprise ; elle ne déclenche aucune suppression. La suppression manuelle sécurisée n’est pas encore disponible.</p>
    {error && <p className="hrv-error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    <button type="button" onClick={load} disabled={busy}>Actualiser les pièces</button>
    {rows.length > 0 && <ul>{rows.map((row) => <li key={row.id}><strong>{row.title}</strong> · {row.document_type} · {row.file_name} · {row.completed_at ? <StorageDocumentLink reference={row.file_path} bucket="employee-hr-documents">Ouvrir</StorageDocumentLink> : <><span>En attente de dépôt{row.created_at && !Number.isNaN(Date.parse(row.created_at)) ? ` · réservée le ${new Date(row.created_at).toLocaleDateString('fr-FR')}` : ''}</span>{row.uploaded_by === adminId && canWrite && <label> Reprendre avec le fichier initial<input type="file" disabled={busy} accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" onChange={(event) => { const chosen = event.target.files?.[0]; event.target.value = ''; resume(row, chosen) }} /></label>}</>}<RevueConvention key={`${row.id}:${row.review_on || ''}`} row={row} canWrite={canWrite} busy={busy} save={saveReview} /></li>)}</ul>}
    {canWrite && <form onSubmit={submit}>
      <fieldset disabled={busy}><div className="hrv-metadata">
        <label>Type de pièce<select value={type} onChange={(event) => setType(event.target.value)}><option value="convention">Convention</option><option value="avenant">Avenant</option></select></label>
        <label>Nom du document<input required maxLength={255} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label>Date d’effet si connue<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label>Fin si connue<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        <label>Choisir un fichier<input type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>
      </div><p>Privé à l’entreprise · 10 Mo maximum</p><button type="submit" disabled={!file || !title.trim() || !adminId}>Déposer dans Documents RH</button></fieldset>
    </form>}
  </section>
}
