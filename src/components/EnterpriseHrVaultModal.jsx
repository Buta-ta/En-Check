import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, FileText, Inbox, RefreshCw, Search, Upload, X } from 'lucide-react'
import { HR_DOCUMENT_CATEGORIES, ajouterDocumentRh, listerDocumentsEntreprise, supprimerDocumentRh, validerFichierRh } from '../services/employeeHrDocuments'
import { demandesCorrectionEntreprise } from '../services/employeeProfileCorrections'
import EmployeeProfileCorrectionAdminSection from './EmployeeProfileCorrectionAdminSection'
import StorageDocumentLink from './StorageDocumentLink'
import './EnterpriseHrVaultModal.css'

const fullName = (employee) => `${employee.first_name || ''} ${employee.last_name || ''}`.trim() || employee.matricule || 'Employé'
const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const sizeLabel = (size) => size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.ceil(size / 1024))} Ko`
const categoryLabel = (value) => HR_DOCUMENT_CATEGORIES.find((item) => item.value === value)?.label || 'Autre'

/** Enterprise-scoped instance, mounted with key={enterpriseId} by the directory. */
export default function EnterpriseHrVaultModal({ enterpriseId, enterpriseName = '', employees = [], adminId, onClose, canWrite = true, canDelete = false }) {
  const id = useId()
  const panel = useRef(null)
  const layer = useRef(null)
  const fileInput = useRef(null)
  const mounted = useRef(false)
  const correctionVersion = useRef(0)
  const documentVersion = useRef(0)
  const closeRef = useRef(null)
  const busyRef = useRef(false)
  const completed = useRef(new Set())
  const [tab, setTab] = useState('documents')
  const [documents, setDocuments] = useState([])
  const [requests, setRequests] = useState([])
  const [documentsLoading, setDocumentsLoading] = useState(true)
  const [correctionsLoading, setCorrectionsLoading] = useState(true)
  const [documentsError, setDocumentsError] = useState('')
  const [correctionsError, setCorrectionsError] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [files, setFiles] = useState([])
  const [selected, setSelected] = useState([])
  const [personSearch, setPersonSearch] = useState('')
  const [vaultSearch, setVaultSearch] = useState('')
  const [folderName, setFolderName] = useState('')
  const [category, setCategory] = useState('other')
  const [expiresOn, setExpiresOn] = useState('')
  // Privé par défaut : le partage reste une décision explicite du responsable.
  const [visible, setVisible] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState('')
  const [vaultPage, setVaultPage] = useState(0)
  const [requestFilter, setRequestFilter] = useState('pending')
  const [requestPage, setRequestPage] = useState(0)
  const people = employees.filter((employee) => employee.enterprise_id === enterpriseId)
  const pending = requests.filter((request) => request.status === 'pending')
  const matchingPeople = people.filter((employee) => normalize(`${fullName(employee)} ${employee.matricule || ''}`).includes(normalize(personSearch)))
  const selectedPeople = people.filter((employee) => selected.includes(employee.id))
  const selectedIds = selectedPeople.map((employee) => employee.id)
  const allMatchingSelected = matchingPeople.length > 0 && matchingPeople.every((employee) => selectedIds.includes(employee.id))
  const folders = [...new Set(documents.map((document) => document.folder_name).filter(Boolean))]

  const loadCorrections = useCallback(async () => {
    const version = ++correctionVersion.current
    if (!enterpriseId) return
    setCorrectionsLoading(true)
    try {
      const data = await demandesCorrectionEntreprise(enterpriseId)
      if (mounted.current && version === correctionVersion.current) {
        setRequests(data)
        setCorrectionsError('')
      }
    } catch (err) {
      if (mounted.current && version === correctionVersion.current) setCorrectionsError(err.message)
    } finally {
      if (mounted.current && version === correctionVersion.current) setCorrectionsLoading(false)
    }
  }, [enterpriseId])

  const loadDocuments = useCallback(async () => {
    const version = ++documentVersion.current
    if (!enterpriseId) return
    setDocumentsLoading(true)
    try {
      const data = await listerDocumentsEntreprise(enterpriseId)
      if (mounted.current && version === documentVersion.current) {
        setDocuments(data)
        setDocumentsError('')
      }
    } catch (err) {
      if (mounted.current && version === documentVersion.current) setDocumentsError(err.message)
    } finally {
      if (mounted.current && version === documentVersion.current) setDocumentsLoading(false)
    }
  }, [enterpriseId])

  useEffect(() => {
    mounted.current = true
    loadCorrections()
    loadDocuments()
    // Revalidation au retour dans l'onglet et toutes les minutes : pas de
    // dépendance au destinataire, ni de requêtes individuelles par employé.
    const revalidate = () => { if (document.visibilityState !== 'hidden') loadCorrections() }
    const timer = window.setInterval(revalidate, 60000)
    window.addEventListener('focus', revalidate)
    document.addEventListener('visibilitychange', revalidate)
    return () => {
      mounted.current = false
      window.clearInterval(timer)
      window.removeEventListener('focus', revalidate)
      document.removeEventListener('visibilitychange', revalidate)
    }
  }, [loadCorrections, loadDocuments])

  const close = () => {
    if (busyRef.current) return
    if (files.length && !window.confirm('Fermer le coffre et abandonner les fichiers non envoyés ?')) return
    onClose()
  }
  closeRef.current = close
  busyRef.current = saving

  useEffect(() => {
    const previous = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const siblings = [...document.body.children].filter((element) => element !== layer.current && !element.contains(layer.current))
    const previousInert = siblings.map((element) => [element, element.inert])
    siblings.forEach((element) => { element.inert = true })
    panel.current?.focus()
    const keydown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeRef.current()
      }
      if (event.key !== 'Tab') return
      const items = [...panel.current.querySelectorAll('button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')]
        .filter((element) => !element.hidden && !element.closest('[hidden]'))
      const first = items[0], last = items.at(-1)
      if (!first) { event.preventDefault(); panel.current.focus(); return }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', keydown, true)
    return () => {
      document.removeEventListener('keydown', keydown, true)
      document.body.style.overflow = overflow
      previousInert.forEach(([element, inert]) => { element.inert = inert })
      if (previous?.isConnected) previous.focus()
    }
  }, [])

  const addFiles = (incoming) => {
    if (saving || !canWrite) return
    setError('')
    setFeedback('')
    const valid = [], errors = []
    for (const file of Array.from(incoming || [])) {
      try { validerFichierRh(file); valid.push({ file, id: crypto.randomUUID() }) }
      catch (err) { errors.push(`${file.name} : ${err.message}`) }
    }
    setFiles((current) => [...current, ...valid.filter(({ file }) => !current.some((item) => item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified))])
    if (errors.length) setError(errors.join(' '))
    if (fileInput.current) fileInput.current.value = ''
  }

  const toggleAll = () => setSelected((current) => allMatchingSelected
    ? current.filter((value) => !matchingPeople.some((employee) => employee.id === value))
    : [...new Set([...current, ...matchingPeople.map((employee) => employee.id)])])

  const send = async (event) => {
    event.preventDefault()
    if (busyRef.current || !canWrite || !files.length || !selectedPeople.length) return
    busyRef.current = true
    setSaving(true)
    setError('')
    setFeedback('')
    let sent = 0, failed = 0
    const errors = []
    // Mémoriser les paires réussies : réessayer un lot partiellement envoyé ne
    // duplique pas les documents déjà déposés pendant cette ouverture.
    for (const employee of selectedPeople) {
      for (const item of files) {
        const key = `${item.id}:${employee.id}`
        if (completed.current.has(key)) continue
        setProgress(`Envoi de ${item.file.name} à ${fullName(employee)}…`)
        try {
          await ajouterDocumentRh({ file: item.file, employeeId: employee.id, enterpriseId, uploadedBy: adminId, category, expiresOn, employeeVisible: visible, folderName })
          completed.current.add(key)
          sent++
        } catch (err) {
          failed++
          errors.push(`${item.file.name} → ${fullName(employee)} : ${err.message}`)
        }
      }
    }
    if (mounted.current) {
      if (failed) {
        setError(`${sent} dépôt(s) réussi(s), ${failed} échec(s). Réessayez : les dépôts réussis ne seront pas doublés. ${errors.slice(0, 3).join(' ')}`)
      } else {
        setFeedback(`Documents envoyés à ${selectedPeople.length} personne${selectedPeople.length > 1 ? 's' : ''}.`)
        setFiles([])
        completed.current.clear()
        setTab('vault')
      }
      setProgress('')
      setSaving(false)
      busyRef.current = false
      await loadDocuments()
    }
  }

  const removeDocument = async (item) => {
    if (busyRef.current || !canDelete || !window.confirm(`Supprimer « ${item.file_name} » du coffre RH ?`)) return
    busyRef.current = true
    setSaving(true)
    setError('')
    try {
      await supprimerDocumentRh(item)
      if (mounted.current) { setFeedback('Document supprimé.'); await loadDocuments() }
    } catch (err) { if (mounted.current) setError(err.message) }
    finally { if (mounted.current) setSaving(false); busyRef.current = false }
  }

  const matchingDocuments = documents.filter((item) => {
    const employee = people.find((person) => person.id === item.employee_id)
    return normalize(`${item.file_name} ${item.folder_name || ''} ${categoryLabel(item.category)} ${employee ? fullName(employee) : ''} ${employee?.matricule || ''}`).includes(normalize(vaultSearch))
  })
  const matchingRequests = requests.filter((request) => requestFilter === 'all' || request.status === requestFilter)
  const documentPage = Math.min(vaultPage, Math.max(0, Math.ceil(matchingDocuments.length / 25) - 1))
  const correctionPage = Math.min(requestPage, Math.max(0, Math.ceil(matchingRequests.length / 25) - 1))
  const shownNames = [...new Set(pending.map((request) => request.employee_name).filter(Boolean))]
  const tabNames = [['vault', 'Coffre de l’entreprise'], ['documents', 'Documents RH'], ['corrections', 'Demandes de correction']]

  return createPortal(
    <div className="hrv-layer" ref={layer} onClick={(event) => { if (event.target === event.currentTarget) close() }}>
      <section className="hrv-modal" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-help`} tabIndex={-1} ref={panel}>
        <header className="hrv-header">
          <div><h2 id={`${id}-title`}>Coffre RH de l’entreprise</h2><p id={`${id}-help`}>Centralisez les documents et suivez les corrections.{enterpriseName && <span className="hrv-enterprise"> {enterpriseName}</span>}</p></div>
          <div className="hrv-header-actions"><button type="button" onClick={() => { loadDocuments(); loadCorrections() }} disabled={saving || documentsLoading || correctionsLoading}><RefreshCw size={15} aria-hidden="true" /> Actualiser</button><button type="button" className="hrv-icon-button" onClick={close} disabled={saving} aria-label="Fermer le coffre RH"><X size={19} aria-hidden="true" /></button></div>
        </header>
        <div className="hrv-tabs" role="tablist" aria-label="Rubriques du coffre RH">
          {tabNames.map(([value, label], index) => <button type="button" role="tab" id={`${id}-${value}-tab`} aria-controls={`${id}-${value}-panel`} aria-selected={tab === value} tabIndex={tab === value ? 0 : -1} disabled={saving} key={value} onClick={() => setTab(value)} onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
            event.preventDefault()
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (index + (event.key === 'ArrowRight' ? 1 : 2)) % 3
            setTab(tabNames[next][0])
            event.currentTarget.parentElement.children[next].focus()
          }}>{label}{value === 'corrections' && pending.length > 0 && <span className="hrv-badge">{pending.length} à traiter</span>}</button>)}
        </div>
        <div className="hrv-scroll">
          {correctionsError ? <div className="hrv-error" role="alert">{correctionsError} <button type="button" onClick={loadCorrections}>Réessayer</button></div>
            : correctionsLoading && requests.length === 0 ? <p role="status">Recherche des demandes de correction…</p> : null}
          {pending.length > 0 && <aside className="hrv-notification" aria-label="Demandes de tous les employés" aria-live="polite">
            <Inbox size={24} aria-hidden="true" /><div><strong>{pending.length} demande{pending.length > 1 ? 's' : ''} de correction à traiter</strong><p>{shownNames.slice(0, 3).join(', ')}{shownNames.length > 3 ? ` et ${shownNames.length - 3} autre(s)` : ''} — en attente de votre réponse.</p></div>
            <button type="button" disabled={saving} onClick={() => { setTab('corrections'); setRequestFilter('pending'); setRequestPage(0) }}>Voir les demandes <ArrowRight size={17} aria-hidden="true" /></button><small>Tous les employés</small>
          </aside>}
          {error && <p className="hrv-error" role="alert">{error}</p>}
          {feedback && <p className="hrv-success" role="status">{feedback}</p>}

          <div role="tabpanel" id={`${id}-documents-panel`} aria-labelledby={`${id}-documents-tab`} hidden={tab !== 'documents'}>
            <div className="hrv-intro"><h3>Envoyer des documents</h3><p>Ajoutez vos fichiers, puis choisissez leurs destinataires.</p></div>
            {!canWrite && <p role="status">Votre rôle permet de consulter le coffre, mais pas d’ajouter des documents.</p>}
            <form id={`${id}-send`} onSubmit={send}>
              <fieldset disabled={saving || !canWrite} className="hrv-form-fields">
                <div className="hrv-columns">
                  <section className="hrv-card" aria-labelledby={`${id}-files`}><h4 id={`${id}-files`}><span className="hrv-step">1</span> Documents à envoyer</h4>
                    <div className={`hrv-dropzone${dragging ? ' is-dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); if (!saving && canWrite) setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files) }}>
                      <Upload size={25} aria-hidden="true" /><strong>Déposez vos fichiers ici</strong><span>ou <button type="button" className="hrv-text-button" onClick={() => fileInput.current.click()}>Parcourir les fichiers</button></span><small>PDF, images, documents · 10 Mo max. par fichier</small>
                      <input ref={fileInput} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" aria-label="Fichiers à envoyer" onChange={(event) => addFiles(event.target.files)} hidden />
                    </div>
                    {files.length > 0 && <ul className="hrv-files">{files.map((item) => <li key={item.id}><FileText size={18} aria-hidden="true" /><span title={item.file.name}>{item.file.name}</span><small>{sizeLabel(item.file.size)}</small><button type="button" className="hrv-icon-button" aria-label={`Retirer ${item.file.name}`} onClick={() => setFiles((current) => current.filter((file) => file.id !== item.id))}><X size={15} aria-hidden="true" /></button></li>)}</ul>}
                    <div className="hrv-metadata">
                      <label>Dossier<input value={folderName} list={`${id}-folders`} maxLength={80} placeholder="Aucun dossier" onChange={(event) => setFolderName(event.target.value)} /><datalist id={`${id}-folders`}>{folders.map((folder) => <option key={folder} value={folder} />)}</datalist></label>
                      <label>Type de document<select value={category} onChange={(event) => setCategory(event.target.value)}>{HR_DOCUMENT_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                      <label>Échéance <span className="hrv-sr-only">facultative</span><input type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} /></label>
                    </div>
                  </section>
                  <section className="hrv-card" aria-labelledby={`${id}-people`}><h4 id={`${id}-people`}><span className="hrv-step">2</span> Destinataires <span className="hrv-selection-count">{selectedPeople.length} sélectionné{selectedPeople.length > 1 ? 's' : ''}</span></h4>
                    <label className="hrv-search"><Search size={17} aria-hidden="true" /><input aria-label="Rechercher un destinataire" placeholder="Rechercher un nom ou un matricule" value={personSearch} onChange={(event) => setPersonSearch(event.target.value)} /></label>
                    <div className="hrv-select-all"><button type="button" className="hrv-text-button" disabled={!matchingPeople.length} onClick={toggleAll}>{allMatchingSelected ? 'Tout désélectionner' : 'Tout sélectionner'}{personSearch ? ' (résultats)' : ''}</button></div>
                    <div className="hrv-people">{matchingPeople.length === 0 ? <p>Aucun destinataire trouvé.</p> : matchingPeople.map((employee) => <label className={`hrv-person${selectedIds.includes(employee.id) ? ' is-selected' : ''}`} key={employee.id}>
                      <input type="checkbox" checked={selectedIds.includes(employee.id)} onChange={() => setSelected((current) => current.includes(employee.id) ? current.filter((value) => value !== employee.id) : [...current, employee.id])} />
                      <span className="hrv-avatar" aria-hidden="true">{employee.photo_url ? <img src={employee.photo_url} alt="" /> : `${employee.first_name?.[0] || ''}${employee.last_name?.[0] || ''}` || '?'}</span>
                      <span><strong>{fullName(employee)}</strong><small>{employee.matricule || 'Sans matricule'}</small></span>
                    </label>)}</div>
                  </section>
                </div>
                <label className="hrv-sharing"><input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} /><span><strong>Rendre les documents visibles aux destinataires</strong><small>Ils pourront les consulter dans leur espace personnel.</small></span></label>
              </fieldset>
            </form>
          </div>

          <div role="tabpanel" id={`${id}-vault-panel`} aria-labelledby={`${id}-vault-tab`} hidden={tab !== 'vault'}>
            <div className="hrv-intro"><h3>Documents de l’entreprise</h3><p>Recherchez un document, un dossier ou une personne.</p></div>
            <label className="hrv-search"><Search size={17} aria-hidden="true" /><input aria-label="Rechercher dans le coffre" placeholder="Nom du fichier, dossier, nom ou matricule…" value={vaultSearch} onChange={(event) => { setVaultSearch(event.target.value); setVaultPage(0) }} /></label>
            {documentsError && <p className="hrv-error" role="alert">{documentsError} <button type="button" onClick={loadDocuments}>Réessayer</button></p>}
            {documentsLoading ? <p role="status">Chargement des documents…</p> : !documentsError && <>
              {!matchingDocuments.length && <div className="hrv-empty"><FileText size={28} aria-hidden="true" /><p>{vaultSearch ? 'Aucun document ne correspond à la recherche.' : 'Aucun document dans le coffre.'}</p>{canWrite && <button type="button" onClick={() => setTab('documents')}>Ajouter des documents</button>}</div>}
              <ul className="hrv-document-list">{matchingDocuments.slice(documentPage * 25, (documentPage + 1) * 25).map((item) => {
                const employee = people.find((person) => person.id === item.employee_id)
                return <li key={item.id}><FileText size={21} aria-hidden="true" /><div><strong>{item.file_name}</strong><small>{employee ? fullName(employee) : 'Employé'} · {item.folder_name || 'Sans dossier'} · {categoryLabel(item.category)}</small><small>{item.employee_visible ? 'Partagé avec le destinataire' : 'Administration uniquement'}{item.expires_on ? ` · Échéance : ${item.expires_on.split('-').reverse().join('/')}` : ''}</small></div><StorageDocumentLink reference={item.file_path} bucket="employee-hr-documents" title={`Ouvrir ${item.file_name}`}>Ouvrir</StorageDocumentLink>{canDelete && <button type="button" disabled={saving} className="hrv-icon-button" aria-label={`Supprimer ${item.file_name}`} onClick={() => removeDocument(item)}><X size={16} aria-hidden="true" /></button>}</li>
              })}</ul>
              {matchingDocuments.length > 25 && <nav className="hrv-pagination" aria-label="Pages des documents"><button type="button" disabled={documentPage === 0} onClick={() => setVaultPage(documentPage - 1)}>Précédent</button><span>{documentPage * 25 + 1}–{Math.min((documentPage + 1) * 25, matchingDocuments.length)} sur {matchingDocuments.length}</span><button type="button" disabled={(documentPage + 1) * 25 >= matchingDocuments.length} onClick={() => setVaultPage(documentPage + 1)}>Suivant</button></nav>}
            </>}
          </div>

          <div role="tabpanel" id={`${id}-corrections-panel`} aria-labelledby={`${id}-corrections-tab`} hidden={tab !== 'corrections'}>
            <div className="hrv-intro"><h3>Demandes de correction</h3><p>Tous les employés de l’entreprise, sans sélection préalable.</p></div>
            <label className="hrv-request-filter">Afficher<select value={requestFilter} onChange={(event) => { setRequestFilter(event.target.value); setRequestPage(0) }}><option value="pending">À traiter ({pending.length})</option><option value="all">Toutes les demandes</option><option value="approved">Approuvées</option><option value="rejected">Refusées</option></select></label>
            {!correctionsLoading && !correctionsError && !matchingRequests.length && <p className="hrv-empty">Aucune demande de correction{requestFilter === 'pending' ? ' en attente' : ''}.</p>}
            {!correctionsError && matchingRequests.length > 0 && <EmployeeProfileCorrectionAdminSection expanded canReview={canWrite} requests={matchingRequests.slice(correctionPage * 25, (correctionPage + 1) * 25)} onRefresh={loadCorrections} />}
            {matchingRequests.length > 25 && <nav className="hrv-pagination" aria-label="Pages des corrections"><button type="button" disabled={correctionPage === 0} onClick={() => setRequestPage(correctionPage - 1)}>Précédent</button><span>{correctionPage * 25 + 1}–{Math.min((correctionPage + 1) * 25, matchingRequests.length)} sur {matchingRequests.length}</span><button type="button" disabled={(correctionPage + 1) * 25 >= matchingRequests.length} onClick={() => setRequestPage(correctionPage + 1)}>Suivant</button></nav>}
            <p className="hrv-history-note">Toutes les demandes en attente et les 100 dernières décisions. L’historique complet reste dans chaque fiche.</p>
          </div>
        </div>
        <footer className="hrv-footer">
          <p aria-live="polite">{saving ? progress || 'Traitement…' : tab === 'documents' ? `${files.length} document${files.length > 1 ? 's' : ''} · ${selectedPeople.length} destinataire${selectedPeople.length > 1 ? 's' : ''}` : tab === 'vault' ? `${matchingDocuments.length} document${matchingDocuments.length > 1 ? 's' : ''}` : `${pending.length} demande${pending.length > 1 ? 's' : ''} à traiter`}</p>
          <button type="button" onClick={close} disabled={saving}>{tab === 'documents' ? 'Annuler' : 'Fermer'}</button>
          {tab === 'documents' && <button type="submit" form={`${id}-send`} className="hrv-primary" disabled={saving || !canWrite || !files.length || !selectedPeople.length}><Upload size={16} aria-hidden="true" />{saving ? 'Envoi en cours…' : `Envoyer à ${selectedPeople.length} personne${selectedPeople.length > 1 ? 's' : ''}`}</button>}
        </footer>
      </section>
    </div>, document.body,
  )
}
