import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, FileText, Inbox, RefreshCw, Upload, X } from 'lucide-react'
import { ajouterDocumentRh, listerDocumentsEntreprise, listerDossiersRh, validerFichierRh } from '../services/employeeHrDocuments'
import { demandesCorrectionEntreprise } from '../services/employeeProfileCorrections'
import CorrectionInbox from './hrVault/CorrectionInbox'
import CompanyConventions from './hrVault/CompanyConventions'
import VaultBrowser from './hrVault/VaultBrowser'
import { Toggle, Avatar, SearchField } from './hrVault/VaultControls'
import DocumentLegalContext from './hrVault/DocumentLegalContext'
import { contexteJuridiqueDocument, TYPES_DOCUMENTS_JURIDIQUES } from '../lib/qualificationJuridiqueDocument'
import './EnterpriseHrVaultModal.css'

const fullName = (employee) => `${employee.first_name || ''} ${employee.last_name || ''}`.trim() || employee.matricule || 'Employé'
const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const sizeLabel = (size) => size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.ceil(size / 1024))} Ko`

/** Enterprise-scoped instance, mounted with key={enterpriseId} by the directory. */
export default function EnterpriseHrVaultModal({ enterpriseId, enterpriseName = '', employees = [], adminId, onClose, canWrite = true, canDelete = false, enterpriseCountryCode = null, initialTab = 'vault', initialEmployeeId = '', contextLoading = false, contextError = '', onRetryContext }) {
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
  const [tab, setTab] = useState(initialTab === 'company' ? 'vault' : initialTab)
  const [documents, setDocuments] = useState([])
  const [requests, setRequests] = useState([])
  const [documentsLoading, setDocumentsLoading] = useState(Boolean(enterpriseId))
  const [correctionsLoading, setCorrectionsLoading] = useState(Boolean(enterpriseId))
  const [documentsError, setDocumentsError] = useState('')
  const [correctionsError, setCorrectionsError] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [files, setFiles] = useState([])
  const [selected, setSelected] = useState(initialEmployeeId ? [initialEmployeeId] : [])
  const [personSearch, setPersonSearch] = useState('')
  const [configuredFolders, setConfiguredFolders] = useState([])
  const [folderId, setFolderId] = useState('')
  const [legalType, setLegalType] = useState('')
  const [expiresOn, setExpiresOn] = useState('')
  // Privé par défaut : le partage reste une décision explicite du responsable.
  const [visible, setVisible] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState('')
  const people = employees.filter((employee) => employee.enterprise_id === enterpriseId)
  const pending = requests.filter((request) => request.status === 'pending')
  const matchingPeople = people.filter((employee) => employee.is_active !== false && normalize(`${fullName(employee)} ${employee.matricule || ''}`).includes(normalize(personSearch)))
  const selectedPeople = people.filter((employee) => employee.is_active !== false && selected.includes(employee.id))
  const selectedIds = selectedPeople.map((employee) => employee.id)
  const allMatchingSelected = matchingPeople.length > 0 && matchingPeople.every((employee) => selectedIds.includes(employee.id))
  const folders = configuredFolders.filter((folder) => folder.is_active && (!folder.parent_id || configuredFolders.some((parent) => parent.id === folder.parent_id && parent.is_active)))
  const uploadFolder = folders.find((folder) => folder.id === folderId)
  const setBusy = (value) => { busyRef.current = value; setSaving(value) }
  const loadFolders = async () => { const rows = await listerDossiersRh(enterpriseId); if (mounted.current) setConfiguredFolders(rows) }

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
      const [data, folderRows] = await Promise.all([listerDocumentsEntreprise(enterpriseId), listerDossiersRh(enterpriseId)])
      if (mounted.current && version === documentVersion.current) {
        setDocuments(data)
        setConfiguredFolders(folderRows)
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
    const revalidate = () => { if (document.visibilityState !== 'hidden' && !busyRef.current) loadCorrections() }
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
        .filter((element) => !element.hidden && !element.matches(':disabled') && !element.closest('[hidden]'))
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
    if (busyRef.current || !canWrite || contextLoading || contextError || !adminId || !files.length || !selectedPeople.length) return
    if (uploadFolder?.require_expiry && !expiresOn) { setError('Le dossier choisi exige une date d’échéance.'); return }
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
          await ajouterDocumentRh({ file: item.file, employeeId: employee.id, enterpriseId, uploadedBy: adminId, category: uploadFolder?.legacy_category || 'other', folderId: uploadFolder?.id || '', legalDocumentType: legalType, expiresOn, employeeVisible: visible })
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

  const shownNames = [...new Set(pending.map((request) => request.employee_name).filter(Boolean))]
  const tabNames = [['vault', 'Coffre de l’entreprise'], ['documents', 'Documents RH'], ['corrections', 'Demandes de correction']]
  // Activation seulement après migration, tests Storage et revue de sécurité.
  if (import.meta.env.VITE_CONVENTIONS_DOCUMENTS === 'true') tabNames.push(['conventions', 'Conventions'])

  return createPortal(
    <div className="hrv-layer" ref={layer} onClick={(event) => { if (event.target === event.currentTarget) close() }}>
      <section className={`hrv-modal hrv-modal--${tab}`} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-help`} tabIndex={-1} ref={panel}>
        <header className="hrv-header">
          <div><h2 id={`${id}-title`}>Documents RH</h2><p id={`${id}-help`}>Le coffre et les demandes de votre entreprise.{enterpriseName && <span className="hrv-enterprise"> {enterpriseName}</span>}</p></div>
          <div className="hrv-header-actions"><button type="button" onClick={() => { loadDocuments(); loadCorrections() }} disabled={saving || documentsLoading || correctionsLoading}><RefreshCw size={15} aria-hidden="true" /> Actualiser</button><button type="button" className="hrv-icon-button" onClick={close} disabled={saving} aria-label="Fermer le coffre RH"><X size={19} aria-hidden="true" /></button></div>
        </header>
        <div className="hrv-tabs" role="tablist" aria-label="Rubriques du coffre RH">
          {tabNames.map(([value, label], index) => <button type="button" role="tab" id={`${id}-${value}-tab`} aria-controls={`${id}-${value}-panel`} aria-selected={tab === value} tabIndex={tab === value ? 0 : -1} disabled={saving} key={value} onClick={() => setTab(value)} onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
            event.preventDefault()
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabNames.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : tabNames.length - 1)) % tabNames.length
            setTab(tabNames[next][0])
            event.currentTarget.parentElement.children[next].focus()
          }}>{label}{value === 'corrections' && pending.length > 0 && <span className="hrv-badge">{pending.length} à traiter</span>}</button>)}
        </div>
        <div className="hrv-scroll">
          {contextError && <p className="hrv-error" role="alert">{contextError} {onRetryContext && <button type="button" onClick={onRetryContext}>Réessayer</button>}</p>}
          {tab !== 'corrections' && (correctionsError ? <div className="hrv-error" role="alert">{correctionsError} <button type="button" onClick={loadCorrections}>Réessayer</button></div>
            : correctionsLoading && requests.length === 0 ? <p role="status">Recherche des demandes de correction…</p> : null)}
          {pending.length > 0 && tab !== 'corrections' && <aside className="hrv-notification" aria-label="Demandes de tous les employés" aria-live="polite">
            <Inbox size={24} aria-hidden="true" /><div><strong>{pending.length} demande{pending.length > 1 ? 's' : ''} de correction à traiter</strong><p>{shownNames.slice(0, 3).join(', ')}{shownNames.length > 3 ? ` et ${shownNames.length - 3} autre(s)` : ''} — en attente de votre réponse.</p></div>
            <button type="button" disabled={saving} onClick={() => { setTab('corrections') }}>Voir les demandes <ArrowRight size={17} aria-hidden="true" /></button><small>Tous les employés</small>
          </aside>}
          {error && <p className="hrv-error" role="alert">{error}</p>}
          {feedback && <p className="hrv-success" role="status">{feedback}</p>}

          <div role="tabpanel" id={`${id}-documents-panel`} aria-labelledby={`${id}-documents-tab`} hidden={tab !== 'documents'}>
            <div className="hrv-intro"><h3>Envoyer des documents</h3><p>Ajoutez vos fichiers, puis choisissez leurs destinataires.</p></div>
            {!canWrite && <p role="status">Votre rôle permet de consulter le coffre, mais pas d’ajouter des documents.</p>}
            <form id={`${id}-send`} onSubmit={send}>
              <fieldset disabled={saving || !canWrite || contextLoading || Boolean(contextError)} className="hrv-form-fields">
                <div className="hrv-columns">
                  <section className="hrv-card" aria-labelledby={`${id}-files`}><h4 id={`${id}-files`}><span className="hrv-step">1</span> Documents à envoyer</h4>
                    <div className={`hrv-dropzone${dragging ? ' is-dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); if (!saving && canWrite) setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files) }}>
                      <Upload size={25} aria-hidden="true" /><strong>Déposez vos fichiers ici</strong><span>ou <button type="button" className="hrv-text-button" onClick={() => fileInput.current.click()}>Parcourir les fichiers</button></span><small>PDF, images, documents · 10 Mo max. par fichier</small>
                      <input ref={fileInput} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" aria-label="Fichiers à envoyer" onChange={(event) => addFiles(event.target.files)} hidden />
                    </div>
                    {files.length > 0 && <ul className="hrv-files">{files.map((item) => <li key={item.id}><FileText size={18} aria-hidden="true" /><span title={item.file.name}>{item.file.name}</span><small>{sizeLabel(item.file.size)}</small><button type="button" className="hrv-icon-button" aria-label={`Retirer ${item.file.name}`} onClick={() => setFiles((current) => current.filter((file) => file.id !== item.id))}><X size={15} aria-hidden="true" /></button></li>)}</ul>}
                    <div className="hrv-metadata">
                      <label>Dossier<select value={folderId} onChange={(event) => {
                        const chosen = folders.find((folder) => folder.id === event.target.value)
                        setFolderId(event.target.value); setVisible(Boolean(chosen?.default_employee_visible)); setExpiresOn('')
                      }}><option value="">Aucun dossier</option>{folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.parent_id ? `${folders.find((parent) => parent.id === folder.parent_id)?.name || 'Dossier'} › ` : ''}{folder.name}</option>)}</select></label>
                      <label>Type de document<select value={legalType} onChange={(event) => setLegalType(event.target.value)}><option value="">Non précisé</option>{TYPES_DOCUMENTS_JURIDIQUES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                      <label>Échéance <span className="hrv-sr-only">{uploadFolder?.require_expiry ? 'obligatoire' : 'facultative'}</span><input type="date" required={Boolean(uploadFolder?.require_expiry)} value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} /></label>

                    </div>
                    <DocumentLegalContext contexte={contexteJuridiqueDocument({ codePays: enterpriseCountryCode, typeDocument: legalType })} />
                  </section>
                  <section className="hrv-card" aria-labelledby={`${id}-people`}><h4 id={`${id}-people`}><span className="hrv-step">2</span> Destinataires <span className="hrv-selection-count">{selectedPeople.length} sélectionné{selectedPeople.length > 1 ? 's' : ''}</span></h4>
                    <SearchField label="Rechercher un destinataire" placeholder="Rechercher un nom ou un matricule" value={personSearch} onChange={setPersonSearch} />
                    <div className="hrv-select-all"><span>Tout sélectionner</span><Toggle label="Tout sélectionner les destinataires affichés" checked={allMatchingSelected} disabled={!matchingPeople.length || saving || !canWrite} onChange={toggleAll} /></div>
                    <div className="hrv-people">{contextLoading ? <p role="status">Chargement des destinataires…</p> : matchingPeople.length === 0 ? <p>Aucun destinataire trouvé.</p> : matchingPeople.map((employee) => <div className={`hrv-person${selectedIds.includes(employee.id) ? ' is-selected' : ''}`} key={employee.id}>
                      <Toggle checked={selectedIds.includes(employee.id)} label={`Sélectionner ${fullName(employee)}`} disabled={saving || !canWrite} onChange={(checked) => setSelected((current) => checked ? [...new Set([...current, employee.id])] : current.filter((value) => value !== employee.id))} />
                      <Avatar employee={employee} /><span><strong>{fullName(employee)}</strong><small>{employee.matricule || 'Sans matricule'}</small></span>
                    </div>)}</div>

                  </section>
                </div>
                <div className="hrv-sharing"><Toggle label="Rendre les documents visibles aux destinataires" checked={visible} disabled={saving || !canWrite} onChange={setVisible} /><span><strong>Rendre les documents visibles aux destinataires</strong><small>Ils pourront les consulter dans leur espace personnel.</small></span></div>
              </fieldset>
            </form>
          </div>

          <div role="tabpanel" id={`${id}-vault-panel`} aria-labelledby={`${id}-vault-tab`} hidden={tab !== 'vault'}>
            <VaultBrowser enterpriseCountryCode={enterpriseCountryCode} initialEmployeeId={initialEmployeeId} documents={documents} folders={configuredFolders} people={people} enterpriseId={enterpriseId} adminId={adminId} loading={documentsLoading} error={documentsError} onRefresh={loadDocuments} onRefreshFolders={loadFolders} onAdd={() => setTab('documents')} busy={saving} onBusy={setBusy} canWrite={canWrite} canDelete={canDelete} onFeedback={setFeedback} />
          </div>
          {tab === 'conventions' && <div role="tabpanel" id={`${id}-conventions-panel`} aria-labelledby={`${id}-conventions-tab`}><CompanyConventions key={`${enterpriseId}:${adminId}`} enterpriseId={enterpriseId} adminId={adminId} canWrite={canWrite && !contextLoading && !contextError} busy={saving} onBusy={setBusy} /></div>}
          <div role="tabpanel" id={`${id}-corrections-panel`} aria-labelledby={`${id}-corrections-tab`} hidden={tab !== 'corrections'}>
            <CorrectionInbox requests={requests} people={people} loading={correctionsLoading} error={correctionsError} onRefresh={loadCorrections} canWrite={canWrite} busy={saving} onBusy={setBusy} onFeedback={setFeedback} />
          </div>

        </div>
        <footer className="hrv-footer">
          <p aria-live="polite">{saving ? progress || 'Traitement…' : tab === 'documents' ? `${files.length} document${files.length > 1 ? 's' : ''} · ${selectedPeople.length} destinataire${selectedPeople.length > 1 ? 's' : ''}` : tab === 'vault' ? 'Coffre privé de l’entreprise' : tab === 'conventions' ? 'Pièces privées de l’entreprise · aucune modification de la paie' : `${pending.length} demande${pending.length > 1 ? 's' : ''} en attente · Tous les employés`}</p>
          <button type="button" onClick={close} disabled={saving}>{tab === 'documents' ? 'Annuler' : 'Fermer'}</button>
          {tab === 'documents' && <button type="submit" form={`${id}-send`} className="hrv-primary" disabled={saving || !canWrite || !adminId || contextLoading || Boolean(contextError) || !files.length || !selectedPeople.length}><Upload size={16} aria-hidden="true" />{saving ? 'Envoi en cours…' : `Envoyer à ${selectedPeople.length} personne${selectedPeople.length > 1 ? 's' : ''}`}</button>}
        </footer>
      </section>
    </div>, document.body,
  )
}
