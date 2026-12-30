import { useCallback, useEffect, useRef, useState } from 'react'
import { listerConventionsEntreprise, reserverConvention, reprendreConvention, definirRevueConvention, deciderRevueConvention } from '../../services/enterpriseConventionDocuments'
import StorageDocumentLink from '../StorageDocumentLink'
import { dateLocaleRevue, filtrerConventionsRevue, revueConventionEchue } from '../../lib/revueConventions'
import { AlertCircle, CalendarDays, FileText, FolderLock, Plus, RefreshCw, ShieldCheck, Upload } from 'lucide-react'
import './CompanyConventions.css'

const formats = '.pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx'
const formatDate = (value) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

const libellesDecision = { conserver: 'Conserver', reexaminer: 'Réexaminer plus tard', envisager_suppression: 'Envisager une suppression' }

const pointsExamenPiece = [
  'Identifier le texte, sa date, ses signataires et ses annexes éventuelles.',
  'Comparer cette copie avec une source fiable et rechercher les avenants ou versions ultérieures.',
  'Vérifier le champ professionnel, territorial et personnel ainsi que le type d’accord.',
  'Comparer la période examinée avec les dates d’effet et les éventuelles modifications.',
  'Repérer les clauses utiles, leurs conditions et leur articulation avec les autres textes.',
]

function RevueConvention({ row, canWrite, busy, save, decide }) {
  const [decision, setDecision] = useState('')
  const [revueConfirmee, setRevueConfirmee] = useState(false)
  const [date, setDate] = useState(row.review_on || '')
  const due = revueConventionEchue(row)
  return <div className="cc-review">
    <div className={`cc-review-summary${due ? ' is-due' : ''}`}><CalendarDays size={16} aria-hidden="true" /><span>{row.review_on ? `Revue le ${formatDate(row.review_on) || row.review_on}` : 'Aucune date de revue'}{due && <strong> · À examiner</strong>}</span></div>
    {canWrite && <details className="cc-review-edit"><summary>{row.review_on ? 'Modifier' : 'Planifier'}</summary>
      <form onSubmit={(event) => { event.preventDefault(); save(row.id, date) }}>
        <label>Date de revue pour {row.title}<input type="date" value={date} disabled={busy} onChange={(event) => setDate(event.target.value)} /></label>
        <button type="submit" disabled={busy}>Enregistrer la revue</button>
        <small>Effacez la date pour retirer le rappel.</small>
      </form>
    </details>}
    {row.completed_at && <details className="cc-review-edit"><summary>Préparer l’examen documentaire</summary>
      <p>Repères pour une revue humaine de cette pièce. Ils ne vérifient pas le document automatiquement et ne permettent pas de conclure à son authenticité, sa vigueur ou son applicabilité.</p>
      <ul>{pointsExamenPiece.map((point) => <li key={point}>{point}</li>)}</ul>
      <small>Vérifiez le contenu de la pièce et ses sources ; une date manquante ou une recherche sans résultat ne prouve pas qu’aucun texte ne s’applique. Aucun résultat n’est enregistré ici.</small>
    </details>}
    {row.completed_at && <div className="cc-decision">
      <p>{row.review_decision ? `Dernière décision déclarée : ${libellesDecision[row.review_decision.decision] || 'inconnue'}${row.review_decision.decided_at ? ` · ${new Date(row.review_decision.decided_at).toLocaleDateString('fr-FR')}` : ''}` : 'Aucune décision de revue enregistrée.'}</p>
      {canWrite && <details><summary>Enregistrer une décision après examen</summary><form onSubmit={(event) => { event.preventDefault(); if (decision && (decision !== 'envisager_suppression' || revueConfirmee)) { decide(row.id, decision); setRevueConfirmee(false) } }}>
        <label>Décision pour {row.title}<select required value={decision} disabled={busy} onChange={(event) => { setDecision(event.target.value); setRevueConfirmee(false) }}><option value="">Choisir une décision</option>{Object.entries(libellesDecision).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        {decision === 'envisager_suppression' && <label className="cc-review-confirm"><input type="checkbox" checked={revueConfirmee} disabled={busy} onChange={(event) => setRevueConfirmee(event.target.checked)} /> Je déclare avoir examiné cette pièce et souhaite seulement signaler qu’une suppression pourrait être envisagée.</label>}
        <button type="submit" disabled={busy || !decision || (decision === 'envisager_suppression' && !revueConfirmee)}>Enregistrer la décision</button><small>Déclaration tracée, sans suppression. « Envisager » ne déclenche ni n’autorise une suppression.</small>
      </form></details>}
    </div>}
  </div>
}

export default function CompanyConventions({ enterpriseId, adminId, canWrite, busy, onBusy }) {
  const [rows, setRows] = useState([])
  const [filtreRevue, setFiltreRevue] = useState('toutes')
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [file, setFile] = useState(null)
  const [type, setType] = useState('convention')
  const [title, setTitle] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const requestId = useRef(0)
  const load = useCallback(async (clearError = true) => {
    const id = ++requestId.current
    setLoading(true)
    try {
      const data = await listerConventionsEntreprise(enterpriseId)
      if (id === requestId.current) { setRows(data); if (clearError) setError('') }
    } catch (err) {
      if (id === requestId.current) { setRows([]); setError(err.message) }
    } finally {
      if (id === requestId.current) setLoading(false)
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
      if (result.complete) { setFile(null); setTitle(''); setType('convention'); setFrom(''); setTo(''); event.target.reset(); setAdding(false) }
    } catch (err) { setError(err.message) }
    finally { await load(false); onBusy(false) }
  }
  const resume = async (row, selectedFile) => {
    if (!selectedFile || busy || !canWrite) return
    onBusy(true); setError(''); setMessage('')
    try {
      const result = await reprendreConvention({ document: row, file: selectedFile, adminId })
      setMessage(result.complete ? 'Pièce déposée. Son authenticité et son applicabilité restent à vérifier.' : result.message)
    } catch (err) { setError(err.message) }
    finally { await load(false); onBusy(false) }
  }
  const saveReview = async (id, date) => {
    if (busy || !canWrite) return
    onBusy(true); setError(''); setMessage('')
    try {
      await definirRevueConvention(id, date)
      setMessage('Date de revue enregistrée. Aucune suppression automatique.')
    } catch (err) { setError(err.message) }
    finally { await load(false); onBusy(false) }
  }
  const saveDecision = async (id, decision) => {
    if (busy || !canWrite) return
    onBusy(true); setError(''); setMessage('')
    try {
      await deciderRevueConvention(id, decision)
      setMessage('Décision de revue enregistrée. Aucune pièce n’a été supprimée.')
    } catch (err) { setError(err.message) }
    finally { await load(false); onBusy(false) }
  }
  const aujourdHui = dateLocaleRevue()
  const nombreEchues = filtrerConventionsRevue(rows, 'echues', aujourdHui).length
  const nombreIncompletes = filtrerConventionsRevue(rows, 'incompletes', aujourdHui).length
  const piecesVisibles = filtrerConventionsRevue(rows, filtreRevue, aujourdHui)
  return <section className="cc-panel" aria-label="Pièces conventionnelles de l’entreprise">
    <div className="cc-heading">
      <div><span className="cc-eyebrow"><FolderLock size={15} aria-hidden="true" /> COFFRE DE L’ENTREPRISE</span><h3>Conventions & avenants</h3><p>Conservez les pièces propres à votre entreprise au même endroit.</p></div>
      <div className="cc-heading-actions"><button type="button" onClick={() => load()} disabled={busy}><RefreshCw size={16} aria-hidden="true" /> Actualiser</button>{canWrite && <button type="button" className="hrv-primary" onClick={() => setAdding((value) => !value)} disabled={busy} aria-expanded={adding} aria-controls="cc-add-form"><Plus size={17} aria-hidden="true" /> {adding ? 'Fermer le formulaire' : 'Ajouter une pièce'}</button>}</div>
    </div>
    <div className="cc-notice"><ShieldCheck size={19} aria-hidden="true" /><p><strong>Privé à votre entreprise.</strong> Le dépôt ne confirme ni l’authenticité ni l’applicabilité du document et ne modifie pas la paie.</p></div>
    {error && <p className="hrv-error" role="alert">{error}</p>}{message && <p className="hrv-success" role="status">{message}</p>}
    {canWrite && <form id="cc-add-form" className="cc-add" onSubmit={submit} hidden={!adding}>
      <fieldset disabled={busy}>
        <div className="cc-section-heading"><div><span className="cc-eyebrow">NOUVELLE PIÈCE</span><h4>Ajouter un document</h4><p>Une convention, un accord ou un avenant de votre entreprise.</p></div></div>
        <div className="cc-form-grid">
          <label>Type de pièce<select value={type} onChange={(event) => setType(event.target.value)}><option value="convention">Convention</option><option value="avenant">Avenant</option></select></label>
          <label>Nom du document <span aria-hidden="true">*</span><input required maxLength={255} placeholder="Ex. Convention collective de l’entreprise" value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label>Date d’effet <span>facultatif</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label>Date de fin <span>facultatif</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        </div>
        <label className="cc-upload"><Upload size={22} aria-hidden="true" /><span><strong>{file ? file.name : 'Choisir un fichier'}</strong><small>PDF, image, document ou texte · 10 Mo maximum</small></span><input type="file" required accept={formats} onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>
        <div className="cc-form-actions"><button type="button" disabled={busy} onClick={() => setAdding(false)}>Annuler</button><button type="submit" className="hrv-primary" disabled={!file || !title.trim() || !adminId}><Upload size={16} aria-hidden="true" /> Déposer la pièce</button></div>
      </fieldset>
    </form>}
    <div className="cc-list-heading"><div><h4>Vos pièces conventionnelles</h4><p>Conventions et avenants déposés pour cette entreprise.</p></div><span className="cc-count">{rows.length} pièce{rows.length > 1 ? 's' : ''}</span></div>
    {loading ? <p className="cc-empty" role="status">Chargement des pièces…</p> : !error && rows.length === 0 ? <div className="cc-empty"><FileText size={25} aria-hidden="true" /><strong>Aucune pièce pour le moment</strong><span>Ajoutez une convention ou un avenant pour le retrouver ici.</span></div> : null}
    {!loading && !error && rows.length > 0 && <div className="cc-review-filter"><label>Afficher les pièces <select value={filtreRevue} onChange={(event) => setFiltreRevue(event.target.value)}><option value="toutes">Toutes les pièces ({rows.length})</option><option value="echues">À examiner ({nombreEchues})</option><option value="incompletes">Dépôts à terminer ({nombreIncompletes})</option></select></label><p>« À examiner » indique une date de revue arrivée ou dépassée, même si une décision précédente existe. Un dépôt à terminer peut aussi être à examiner. Aucune pièce n’est supprimée.</p></div>}
    {!loading && !error && rows.length > 0 && piecesVisibles.length === 0 && <p className="cc-empty">{filtreRevue === 'incompletes' ? 'Aucun dépôt à terminer.' : 'Aucune pièce à examiner à cette date.'}</p>}
    {!loading && !error && piecesVisibles.length > 0 && <ul className="cc-list">{piecesVisibles.map((row) => <li className="cc-document" key={row.id}>
      <div className="cc-document-main"><div className="cc-file-icon"><FileText size={21} aria-hidden="true" /></div><div className="cc-document-info"><div className="cc-document-title"><strong>{row.title}</strong><span className="cc-type">{row.document_type === 'avenant' ? 'Avenant' : 'Convention'}</span>{!row.completed_at && <span className="cc-pending">Dépôt à terminer</span>}</div><span className="cc-file-name">{row.file_name}</span>{(row.effective_from || row.effective_to) && <span className="cc-period">{row.effective_from ? `À partir du ${formatDate(row.effective_from) || row.effective_from}` : 'Début non renseigné'}{row.effective_to ? ` · Jusqu’au ${formatDate(row.effective_to) || row.effective_to}` : ''}</span>}</div>
        {row.completed_at ? <StorageDocumentLink className="cc-open" reference={row.file_path} bucket="employee-hr-documents">Ouvrir <span aria-hidden="true">↗</span></StorageDocumentLink> : row.uploaded_by === adminId && canWrite ? <label className="cc-resume">Reprendre<input type="file" disabled={busy} accept={formats} onChange={(event) => { const chosen = event.target.files?.[0]; event.target.value = ''; resume(row, chosen) }} /></label> : null}
      </div>
      {!row.completed_at && <div className="cc-pending-note"><p>Réservation enregistrée, dépôt non confirmé{row.created_at && !Number.isNaN(Date.parse(row.created_at)) ? ` · réservé le ${new Date(row.created_at).toLocaleDateString('fr-FR')}` : ''}. Le fichier peut déjà avoir été envoyé : cet état ne confirme ni sa présence ni son absence.</p><p>{row.uploaded_by === adminId && canWrite ? 'Actualisez avant de reprendre avec le fichier initial. Le nom, le format et la taille doivent correspondre, mais ne prouvent pas que son contenu est identique.' : 'Seul le déposant autorisé peut reprendre ce dépôt avec le fichier initial.'} Aucune suppression automatique.</p></div>}
      <RevueConvention key={`${row.id}:${row.review_on || ''}`} row={row} canWrite={canWrite} busy={busy} save={saveReview} decide={saveDecision} />
    </li>)}</ul>}
    <p className="cc-retention"><AlertCircle size={16} aria-hidden="true" /> La date de revue ne déclenche aucune suppression. La suppression manuelle sécurisée n’est pas encore disponible.</p>
  </section>
}
