import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Archive, FileSearch, FileText, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react'
import StorageDocumentLink from '../components/StorageDocumentLink'
import EmployeeDocumentsSection from '../components/EmployeeDocumentsSection'
import EmployeeProfileCorrectionAdminSection from '../components/EmployeeProfileCorrectionAdminSection'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import { TYPES_DOCUMENTS_JURIDIQUES } from '../lib/qualificationJuridiqueDocument'
import {
  listerDocumentsRhEntreprise,
  listerEmployesEtPaysRh,
  listerDossiersRh,
  ajouterDocumentRh,
  mettreAJourDocumentsRh,
  supprimerDocumentRh,
} from '../services/employeeHrDocuments'
import '../components/EmployeeDocumentsModal.css'
import './EmployeeHrDocumentsHub.css'

function dateLisible(value) {
  if (!value) return 'Sans échéance'
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? 'Échéance invalide' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(date)
}

export default function EmployeeHrDocumentsHub({
  enterpriseId: enterpriseIdProp = null,
  initialEmployeeId = '',
  initialTab = null,
  adminId: adminIdProp = null,
  enterpriseCountryCode: countryCodeProp = null,
  onClose: onCloseProp = null,
} = {}) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { entrepriseId: activeEnterpriseId } = useEntrepriseActiveOptionnel()
  const enterpriseId = enterpriseIdProp || searchParams.get('entreprise') || activeEnterpriseId
  const selectedEmployeeInitial = initialEmployeeId || searchParams.get('employee') || ''
  const tabInitial = initialTab || searchParams.get('onglet') || 'company'
  const [activeTab, setActiveTab] = useState(tabInitial)
  const [employees, setEmployees] = useState([])
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(selectedEmployeeInitial)
  const [enterpriseCountryCode, setEnterpriseCountryCode] = useState(countryCodeProp)
  const [documents, setDocuments] = useState([])
  const [folders, setFolders] = useState([])
  const [selected, setSelected] = useState(() => new Set())
  const [recipientIds, setRecipientIds] = useState(() => new Set())
  const [recipientSearch, setRecipientSearch] = useState('')
  const [uploadFiles, setUploadFiles] = useState([])
  const [uploadFolderId, setUploadFolderId] = useState('')
  const [uploadExpiry, setUploadExpiry] = useState('')
  const [uploadLegalType, setUploadLegalType] = useState('')
  const [uploadVisible, setUploadVisible] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [search, setSearch] = useState('')
  const [expiry, setExpiry] = useState('')
  const [folderId, setFolderId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [employeeLoadError, setEmployeeLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)
  const uploadFileInputRef = useRef(null)
  const adminId = adminIdProp || (() => {
    if (typeof window === 'undefined') return null
    try { return JSON.parse(window.localStorage.getItem('admin') || '{}')?.id || null } catch { return null }
  })()
  const close = useCallback(() => {
    if (onCloseProp) onCloseProp()
    else navigate('/employes', { replace: true })
  }, [navigate, onCloseProp])
  const naviguerOngletAuClavier = (event) => {
    const ordre = ['company', 'documents', 'corrections']
    const current = ordre.indexOf(event.currentTarget.id.replace('ehr-tab-', ''))
    let next = current
    if (event.key === 'ArrowRight') next = (current + 1) % ordre.length
    else if (event.key === 'ArrowLeft') next = (current - 1 + ordre.length) % ordre.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = ordre.length - 1
    else return
    event.preventDefault()
    setActiveTab(ordre[next])
    dialogRef.current?.querySelector(`#ehr-tab-${ordre[next]}`)?.focus()
  }

  useEffect(() => {
    const focusPrecedent = document.activeElement
    const overflowPrecedent = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    const gererTouche = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
        return
      }
      if (event.key !== 'Tab') return
      const elements = [...(dialogRef.current?.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])') || [])]
        .filter((element) => !element.closest('[hidden]'))
      if (!elements.length) {
        event.preventDefault()
        dialogRef.current?.focus()
        return
      }
      const first = elements[0]
      const last = elements[elements.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', gererTouche)
    return () => {
      document.removeEventListener('keydown', gererTouche)
      document.body.style.overflow = overflowPrecedent
      if (focusPrecedent && typeof focusPrecedent.focus === 'function') focusPrecedent.focus()
    }
  }, [close])

  const load = useCallback(async () => {
    if (!enterpriseId) {
      setDocuments([])
      setFolders([])
      setError('Choisissez une entreprise dans la navigation avant d’ouvrir le coffre RH.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    setEmployeeLoadError('')
    try {
      const [rows, configuredFolders] = await Promise.all([
        listerDocumentsRhEntreprise(enterpriseId),
        listerDossiersRh(enterpriseId),
      ])
      setDocuments(rows)
      setFolders(configuredFolders)
      setSelected(new Set())
      try {
        const employeeContext = await listerEmployesEtPaysRh(enterpriseId)
        setEmployees(employeeContext.employees)
        setEnterpriseCountryCode(countryCodeProp || employeeContext.countryCode)
        if (selectedEmployeeInitial && employeeContext.employees.some((employee) => employee.id === selectedEmployeeInitial)) {
          setSelectedEmployeeId(selectedEmployeeInitial)
        }
      } catch (employeeError) {
        setEmployees([])
        setEnterpriseCountryCode(countryCodeProp || null)
        setEmployeeLoadError(employeeError.message)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [countryCodeProp, enterpriseId, selectedEmployeeInitial])

  useEffect(() => { load() }, [load])

  const folderMap = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders])
  const activeFolders = useMemo(() => folders.filter((folder) => folder.is_active && (!folder.parent_id || folders.some((parent) => parent.id === folder.parent_id && parent.is_active))), [folders])
  const uploadFolder = activeFolders.find((folder) => folder.id === uploadFolderId) || null
  const filteredRecipients = useMemo(() => {
    const query = recipientSearch.trim().toLocaleLowerCase('fr')
    if (!query) return employees
    return employees.filter((person) => [person.first_name, person.last_name, person.matricule]
      .some((value) => String(value || '').toLocaleLowerCase('fr').includes(query)))
  }, [employees, recipientSearch])
  const allFilteredRecipientsSelected = filteredRecipients.length > 0 && filteredRecipients.every((person) => recipientIds.has(person.id))
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('fr')
    if (!query) return documents
    return documents.filter((doc) => [doc.file_name, doc.employee_name, doc.matricule, folderMap.get(doc.folder_id)?.name]
      .some((value) => String(value || '').toLocaleLowerCase('fr').includes(query)))
  }, [documents, folderMap, search])
  const selectedRows = useMemo(() => documents.filter((doc) => selected.has(doc.id)), [documents, selected])
  const employeeGroups = useMemo(() => {
    const groups = new Map()
    for (const doc of filtered) {
      if (!groups.has(doc.employee_id)) groups.set(doc.employee_id, [])
      groups.get(doc.employee_id).push(doc)
    }
    return [...groups.entries()].map(([id, rows]) => [id, rows])
  }, [filtered])
  const selectedEmployee = employees.find((employee) => employee.id === selectedEmployeeId) || null

  const folderLabel = (doc) => {
    const folder = folderMap.get(doc.folder_id)
    if (!folder) return 'Catégorie historique'
    const parent = folder.parent_id ? folderMap.get(folder.parent_id) : null
    return parent ? `${parent.name} › ${folder.name}` : folder.name
  }

  const ajouterSelection = (current, rows, all) => {
    const next = new Set(current)
    const targets = rows.map((doc) => doc.id)
    const shouldRemove = all ?? targets.every((id) => next.has(id))
    if (shouldRemove) targets.forEach((id) => next.delete(id))
    else {
      for (const id of targets) {
        if (next.has(id)) continue
        if (next.size >= 200) break
        next.add(id)
      }
    }
    return next
  }

  const toggleDoc = (id) => setSelected((current) => {
    if (current.has(id)) {
      const next = new Set(current)
      next.delete(id)
      return next
    }
    if (current.size >= 200) return current
    const next = new Set(current)
    next.add(id)
    return next
  })

  const toggleEmployee = (rows) => setSelected((current) => ajouterSelection(current, rows))

  const toggleVisible = () => setSelected((current) => ajouterSelection(current, filtered))

  const toggleRecipient = (id) => setRecipientIds((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  const toggleFilteredRecipients = () => setRecipientIds((current) => {
    const next = new Set(current)
    if (allFilteredRecipientsSelected) filteredRecipients.forEach((person) => next.delete(person.id))
    else filteredRecipients.forEach((person) => next.add(person.id))
    return next
  })

  const envoyerDocumentsAuxPersonnes = async (event) => {
    event.preventDefault()
    if (uploading) return
    if (!recipientIds.size) {
      setError('Sélectionnez au moins une personne.')
      return
    }
    if (!uploadFiles.length) {
      setError('Choisissez au moins un document à envoyer.')
      return
    }
    if (!adminId) {
      setError('Impossible d’identifier votre compte. Actualisez la page et réessayez.')
      return
    }
    if (uploadFolder?.require_expiry && !uploadExpiry) {
      setError('Choisissez une date d’échéance pour ce dossier.')
      return
    }

    setUploading(true)
    setError('')
    setNotice('')
    const recipients = employees.filter((person) => recipientIds.has(person.id))
    const total = recipients.length * uploadFiles.length
    let completed = 0
    let succeeded = 0
    const failures = []
    try {
      for (const person of recipients) {
        for (const file of uploadFiles) {
          setUploadProgress(`${completed + 1} / ${total} document(s)`)
          try {
            await ajouterDocumentRh({
              file,
              enterpriseId,
              employeeId: person.id,
              uploadedBy: adminId,
              category: uploadFolder?.legacy_category || 'other',
              folderId: uploadFolder?.id || null,
              legalDocumentType: uploadLegalType || null,
              expiresOn: uploadExpiry || null,
              employeeVisible: uploadVisible,
            })
            succeeded += 1
          } catch {
            failures.push(`${person.first_name || person.last_name || 'Personne'} · ${file.name}`)
          }
          completed += 1
        }
      }
      setRecipientIds(new Set())
      setRecipientSearch('')
      setUploadFiles([])
      if (uploadFileInputRef.current) uploadFileInputRef.current.value = ''
      setUploadExpiry('')
      setUploadLegalType('')
      await load()
      if (succeeded) setNotice(`${succeeded} document(s) envoyé(s) à ${recipients.length} personne(s).`)
      if (failures.length) setError(`${failures.length} dépôt(s) ont échoué : ${failures.slice(0, 3).join(' ; ')}${failures.length > 3 ? '…' : ''}`)
    } finally {
      setUploading(false)
      setUploadProgress('')
    }
  }

  const apply = async (changes) => {
    if (!selected.size || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await mettreAJourDocumentsRh([...selected], changes)
      setNotice(`Action appliquée à ${selected.size} document(s).`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const removeSelected = async () => {
    if (!selectedRows.length || busy) return
    if (!window.confirm(`Supprimer définitivement ${selectedRows.length} document(s) pour plusieurs personnes ?`)) return
    setBusy(true)
    setError('')
    const failures = []
    let removed = 0
    for (const doc of selectedRows) {
      try { await supprimerDocumentRh(doc); removed += 1 } catch { failures.push(doc.file_name) }
    }
    await load()
    setNotice(removed ? `${removed} document(s) supprimé(s).` : '')
    if (failures.length) setError(`Échec de suppression pour ${failures.length} document(s). Vérifiez vos droits et actualisez.`)
    setBusy(false)
  }

  return (
    <div
      className="ehr-hub-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <section
        ref={dialogRef}
        className="ehr-hub-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ehr-hub-title"
        tabIndex={-1}
      >
        <header className="ehr-hub-header">
          <div className="ehr-hub-heading">
            <span className="ehr-hub-title-icon"><FileText size={19} aria-hidden="true" /></span>
            <div>
              <h1 id="ehr-hub-title">Coffre RH de l’entreprise</h1>
              <p>Recherche et actions groupées sur les documents de plusieurs personnes.</p>
            </div>
          </div>
          <div className="ehr-hub-header-actions">
            <button type="button" className="ehr-hub-refresh" onClick={load} disabled={loading || busy}>
              <RefreshCw size={15} aria-hidden="true" /> Actualiser
            </button>
            <button ref={closeButtonRef} type="button" className="ehr-hub-close" onClick={close} aria-label="Fermer le coffre RH">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="ehr-hub-tabs" role="tablist" aria-label="Espace du coffre RH">
          <button id="ehr-tab-company" type="button" role="tab" aria-controls="ehr-panel-company" aria-selected={activeTab === 'company'} onClick={() => setActiveTab('company')} onKeyDown={naviguerOngletAuClavier}>Coffre de l’entreprise</button>
          <button id="ehr-tab-documents" type="button" role="tab" aria-controls="ehr-panel-documents" aria-selected={activeTab === 'documents'} onClick={() => setActiveTab('documents')} onKeyDown={naviguerOngletAuClavier}>Documents RH</button>
          <button id="ehr-tab-corrections" type="button" role="tab" aria-controls="ehr-panel-corrections" aria-selected={activeTab === 'corrections'} onClick={() => setActiveTab('corrections')} onKeyDown={naviguerOngletAuClavier}>Demandes de correction</button>
        </div>

        <div className="ehr-hub-content">
          {error && <p className="ehr-hub-error" role="alert">{error}</p>}
          {notice && <p className="ehr-hub-notice" role="status">{notice}</p>}
          {employeeLoadError && activeTab !== 'company' && <p className="ehr-hub-error" role="alert">{employeeLoadError}</p>}

          {activeTab !== 'company' && <div className="ehr-hub-employee-picker">
            <label htmlFor="ehr-hub-employee">Personne</label>
            <select id="ehr-hub-employee" value={selectedEmployeeId} onChange={(event) => setSelectedEmployeeId(event.target.value)} disabled={loading}>
              <option value="">Choisir une personne…</option>
              {employees.map((employee) => <option value={employee.id} key={employee.id}>
                {[employee.first_name, employee.last_name].filter(Boolean).join(' ') || 'Personne sans nom'}{employee.matricule ? ` · ${employee.matricule}` : ''}
              </option>)}
            </select>
          </div>}

          {activeTab === 'company' && <section id="ehr-panel-company" role="tabpanel" aria-labelledby="ehr-tab-company" tabIndex={0}>
          <section className="ehr-hub-upload" aria-labelledby="ehr-hub-upload-title">
            <div className="ehr-hub-upload-heading">
              <div>
                <h2 id="ehr-hub-upload-title">Envoyer des documents</h2>
                <p>Choisissez une ou plusieurs personnes et un ou plusieurs fichiers. Chaque fichier sera ajouté au dossier de chaque personne choisie.</p>
              </div>
            </div>
            <form onSubmit={envoyerDocumentsAuxPersonnes}>
              <fieldset className="ehr-hub-recipient-fieldset" disabled={loading || uploading || employees.length === 0}>
                <legend>Personnes destinataires ({recipientIds.size} sélectionnée{recipientIds.size === 1 ? '' : 's'})</legend>
                <div className="ehr-hub-recipient-controls">
                  <label className="ehr-hub-recipient-search"><Search size={15} aria-hidden="true" /><input value={recipientSearch} onChange={(event) => setRecipientSearch(event.target.value)} placeholder="Rechercher une personne" aria-label="Rechercher une personne destinataire" /></label>
                  <button type="button" onClick={toggleFilteredRecipients} disabled={!filteredRecipients.length}>{allFilteredRecipientsSelected ? 'Tout désélectionner' : 'Tout sélectionner'}</button>
                </div>
                <div className="ehr-hub-recipient-list" role="group" aria-label="Choisir les personnes destinataires">
                  {employees.length === 0 ? <p>{loading ? 'Chargement des personnes…' : 'Aucune personne disponible dans cette entreprise.'}</p>
                    : filteredRecipients.length === 0 ? <p>Aucune personne ne correspond à cette recherche.</p>
                      : filteredRecipients.map((person) => <label key={person.id}><input type="checkbox" checked={recipientIds.has(person.id)} onChange={() => toggleRecipient(person.id)} /><span>{[person.first_name, person.last_name].filter(Boolean).join(' ') || 'Personne sans nom'}{person.matricule ? <small> · {person.matricule}</small> : null}</span></label>)}
                </div>
              </fieldset>

              <label className="ehr-hub-upload-file"><span>Fichiers (PDF, image ou document, 10 Mo maximum par fichier)</span><input ref={uploadFileInputRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" onChange={(event) => setUploadFiles(Array.from(event.target.files || []))} disabled={uploading} /></label>
              {uploadFiles.length > 0 && <ul className="ehr-hub-upload-files" aria-label="Fichiers à envoyer">{uploadFiles.map((file, index) => <li key={`${file.name}-${index}`}>{file.name} <small>({(file.size / (1024 * 1024)).toFixed(2)} Mo)</small></li>)}</ul>}

              <div className="ehr-hub-upload-options">
                <label><span>Dossier (facultatif)</span><select value={uploadFolderId} onChange={(event) => {
                  const chosen = activeFolders.find((folder) => folder.id === event.target.value)
                  setUploadFolderId(event.target.value)
                  setUploadVisible(Boolean(chosen?.default_employee_visible))
                  setUploadExpiry('')
                }} disabled={uploading}>
                  <option value="">Aucun dossier</option>
                  {activeFolders.map((folder) => <option value={folder.id} key={folder.id}>{folder.parent_id ? `${folderMap.get(folder.parent_id)?.name || 'Dossier'} › ` : ''}{folder.name}{folder.require_expiry ? ' · échéance requise' : ''}</option>)}
                </select></label>
                <label><span>Échéance{uploadFolder?.require_expiry ? ' (obligatoire)' : ' (facultative)'}</span><input type="date" value={uploadExpiry} required={Boolean(uploadFolder?.require_expiry)} onChange={(event) => setUploadExpiry(event.target.value)} disabled={uploading} /></label>
                <label><span>Type de document (facultatif)</span><select value={uploadLegalType} onChange={(event) => setUploadLegalType(event.target.value)} disabled={uploading}>
                  <option value="">Non précisé</option>
                  {TYPES_DOCUMENTS_JURIDIQUES.map((type) => <option value={type.value} key={type.value}>{type.label}</option>)}
                </select></label>
              </div>
              <label className="ehr-hub-upload-visible"><input type="checkbox" checked={uploadVisible} onChange={(event) => setUploadVisible(event.target.checked)} disabled={uploading} /> Partager les documents avec les personnes sélectionnées</label>
              <div className="ehr-hub-upload-footer">
                {uploadProgress && <p role="status">Envoi en cours : {uploadProgress}</p>}
                <button type="submit" disabled={uploading || loading || !recipientIds.size || !uploadFiles.length || !adminId}>
                  <Upload size={15} aria-hidden="true" /> {uploading ? 'Envoi en cours…' : uploadFiles.length && recipientIds.size ? `Envoyer ${uploadFiles.length} document${uploadFiles.length > 1 ? 's' : ''} à ${recipientIds.size} personne${recipientIds.size > 1 ? 's' : ''}` : 'Envoyer des documents'}
                </button>
              </div>
            </form>
          </section>
          <label className="ehr-hub-search">
            <Search size={17} aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher un document, une personne ou un dossier…"
              aria-label="Rechercher un document, une personne ou un dossier"
            />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Effacer la recherche"><X size={15} /></button>}
          </label>

          {selected.size > 0 && <section className="ehr-hub-bulk" aria-label="Actions groupées">
            <div className="ehr-hub-bulk-heading">
              <strong>{selected.size} document(s) sélectionné(s)</strong>
              <button type="button" onClick={() => setSelected(new Set())}>Effacer la sélection</button>
            </div>
            {selected.size >= 200 && <p role="status">Limite de 200 documents par action groupée atteinte.</p>}
            <div className="ehr-hub-actions">
              <button type="button" onClick={() => apply({ employee_visible: true })} disabled={busy}>Partager</button>
              <button type="button" onClick={() => apply({ employee_visible: false })} disabled={busy}>Retirer le partage</button>
              <label><span>Échéance</span><input type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} /></label>
              <button type="button" onClick={() => apply({ expires_on: expiry || null })} disabled={busy}>Appliquer / effacer</button>
              <label><span>Déplacer vers</span><select value={folderId} onChange={(event) => setFolderId(event.target.value)}><option value="">Choisir un dossier</option>{activeFolders.map((folder) => <option value={folder.id} key={folder.id}>{folder.parent_id ? `${folderMap.get(folder.parent_id)?.name || 'Dossier'} › ` : ''}{folder.name}</option>)}</select></label>
              <button type="button" onClick={() => folderId && apply({ folder_id: folderId })} disabled={busy || !folderId}>Déplacer</button>
              <button type="button" onClick={() => apply({ is_archived: true })} disabled={busy}><Archive size={14} aria-hidden="true" /> Archiver</button>
              <button type="button" onClick={() => apply({ is_archived: false })} disabled={busy}>Restaurer</button>
              <button type="button" className="ehr-hub-delete" onClick={removeSelected} disabled={busy}><Trash2 size={14} aria-hidden="true" /> Supprimer</button>
            </div>
          </section>}

          {loading ? <p className="ehr-hub-state" role="status">Chargement du coffre RH…</p>
            : filtered.length === 0 ? <div className="ehr-hub-empty">
              <span><FileSearch size={26} aria-hidden="true" /></span>
              <p>{search ? 'Aucun document ne correspond à cette recherche.' : 'Aucun document dans le coffre RH pour le moment.'}</p>
              <small>{search ? 'Essayez un autre nom de document, de personne ou de dossier.' : 'Les documents déposés pour les personnes apparaîtront ici.'}</small>
              {search && <button type="button" onClick={() => setSearch('')}>Effacer la recherche</button>}
            </div>
              : <section className="ehr-hub-groups" aria-label="Documents RH par personne">
                <label className="ehr-hub-select-all"><input type="checkbox" checked={filtered.length > 0 && filtered.every((doc) => selected.has(doc.id))} onChange={toggleVisible} /> Sélectionner les {filtered.length} document(s) affichés</label>
                {employeeGroups.map(([employeeId, rows]) => <section className="ehr-hub-employee" key={employeeId}>
                  <header><label><input type="checkbox" checked={rows.every((doc) => selected.has(doc.id))} onChange={() => toggleEmployee(rows)} /><strong>{rows[0].employee_name || 'Personne sans nom'}</strong></label><span>{rows[0].matricule || 'Sans matricule'} · {rows.length} document(s)</span><button type="button" onClick={() => { setSelectedEmployeeId(employeeId); setActiveTab('documents') }}>Gérer les documents</button></header>
                  <div className="ehr-hub-docs">{rows.map((doc) => <article className={`ehr-hub-doc${doc.is_archived ? ' is-archived' : ''}`} key={doc.id}>
                    <label><input type="checkbox" checked={selected.has(doc.id)} onChange={() => toggleDoc(doc.id)} aria-label={`Sélectionner ${doc.file_name}`} /></label>
                    <div><strong>{doc.file_name}</strong><small>{folderLabel(doc)} · {doc.is_archived ? 'Archivé' : doc.employee_visible ? 'Partagé avec la personne' : 'Privé'} · {dateLisible(doc.expires_on)} · {doc.legal_document_type ? `Type : ${TYPES_DOCUMENTS_JURIDIQUES.find((item) => item.value === doc.legal_document_type)?.label || 'Autre'}` : 'Type non précisé'}</small></div>
                    <StorageDocumentLink className="ehr-hub-open" reference={doc.file_path} bucket="employee-hr-documents">Ouvrir</StorageDocumentLink>
                  </article>)}</div>
                </section>)}
              </section>}
          </section>}

          {activeTab === 'documents' && <section id="ehr-panel-documents" role="tabpanel" aria-labelledby="ehr-tab-documents" tabIndex={0}>
            {selectedEmployee ? (
              <EmployeeDocumentsSection
                key={selectedEmployee.id}
                employeeId={selectedEmployee.id}
                enterpriseId={selectedEmployee.enterprise_id || enterpriseId}
                adminId={adminId}
                enterpriseCountryCode={enterpriseCountryCode}
              />
            ) : <div className="ehr-hub-empty">
              <span><FileText size={26} aria-hidden="true" /></span>
              <p>{loading ? 'Chargement des personnes…' : 'Sélectionnez une personne pour gérer ses documents RH.'}</p>
            </div>}
          </section>}

          {activeTab === 'corrections' && <section id="ehr-panel-corrections" role="tabpanel" aria-labelledby="ehr-tab-corrections" tabIndex={0}>
            {selectedEmployee ? (
              <EmployeeProfileCorrectionAdminSection employeeId={selectedEmployee.id} />
            ) : <div className="ehr-hub-empty">
              <span><FileText size={26} aria-hidden="true" /></span>
              <p>Sélectionnez une personne pour consulter ses demandes de correction.</p>
            </div>}
          </section>}
        </div>
      </section>
    </div>
  )}
