import { useCallback, useEffect, useMemo, useState } from 'react'
import { Archive, CalendarClock, Eye, FileSearch, FileText, FolderOpen, RefreshCw, Trash2, Upload, X } from 'lucide-react'
import StorageDocumentLink from './StorageDocumentLink'
import {
  HR_DOCUMENT_CATEGORIES,
  ajouterDocumentRh,
  creerDossierRh,
  definirDossierRhActif,
  listerDocumentsRh,
  listerDossiersRh,
  mettreAJourDocumentsRh,
  qualifierDocumentJuridiqueRh,
  supprimerDocumentRh,
} from '../services/employeeHrDocuments'
import { contexteJuridiqueDocument, TYPES_DOCUMENTS_JURIDIQUES } from '../lib/qualificationJuridiqueDocument'
import EnSavoirPlus from './EnSavoirPlus'
import './EmployeeDocumentsSection.css'

function dateLisible(value) {
  if (!value) return 'Sans échéance'
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? 'Échéance invalide' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(date)
}

function cheminDossier(folder, byId) {
  if (!folder) return 'Catégorie historique'
  const parent = folder.parent_id ? byId.get(folder.parent_id) : null
  return parent ? `${parent.name} › ${folder.name}` : folder.name
}

function libelleIndisponibilite(contexte) {
  switch (contexte?.etat) {
    case 'pays_manquant': return 'Le pays de l’entreprise n’est pas renseigné.'
    case 'pays_non_couvert': return 'Cette règle n’est pas encore disponible pour ce pays.'
    case 'hors_perimetre': return 'Cette règle n’est pas encore disponible pour ce type de document.'
    case 'preuve_insuffisante': return 'La source de cette règle doit encore être vérifiée.'
    default: return 'Aucune règle ne peut être affichée pour le moment.'
  }
}

function InterrupteurRH({ label, checked, onChange, disabled = false }) {
  return (
    <div className="ehr-switch-row">
      <span>{label}</span>
      <button
        type="button"
        className="ehr-switch"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        disabled={disabled}
      >
        <span className="ehr-switch-track" aria-hidden="true"><span /></span>
        <span className="ehr-switch-state">{checked ? 'Activé' : 'Désactivé'}</span>
      </button>
    </div>
  )
}

function CarteContexteJuridique({ contexte }) {
  if (!contexte || contexte.etat === 'non_qualifie') return null
  if (contexte.etat !== 'regle_disponible') {
    return (
      <aside className="ehr-legal-note ehr-legal-note--pending" aria-label="Information sur les règles applicables">
        <div className="ehr-legal-note-head">
          <strong>Pas de règle à afficher pour ce document</strong>
          <span>{libelleIndisponibilite(contexte)}</span>
        </div>
        <EnSavoirPlus titre="En savoir plus" className="ehr-legal-more">
          <p>{contexte.message}</p>
          <p>Le type est choisi par l’administration. Le fichier et sa signature ne sont pas vérifiés.</p>
        </EnSavoirPlus>
      </aside>
    )
  }
  return (
    <aside className="ehr-legal-note" aria-label="Repère juridique contextuel">
      <div className="ehr-legal-note-head">
        <strong>À savoir · Bénin · {contexte.libelleType || 'document'}</strong>
        <span>Information générale</span>
      </div>
      <p className="ehr-legal-summary">Au Bénin, un contrat à durée déterminée doit être écrit.</p>
      <p className="ehr-legal-qualification">Cette information ne vérifie ni le contenu du document ni sa signature.</p>
      <div className="ehr-legal-source">
        <span>{contexte.statutPreuve}</span>
        <a href={contexte.source.url} target="_blank" rel="noreferrer">Consulter la loi ↗</a>
      </div>
      <EnSavoirPlus titre="Détail et précautions" className="ehr-legal-more">
        <p>{contexte.regle.texte}</p>
        <p>Référence : {contexte.regle.article}. La source a été consultée.</p>
        <p>{contexte.action}</p>
        <p>{contexte.avertissement} Le type de document a été choisi par l’administration; le fichier n’est pas vérifié.</p>
      </EnSavoirPlus>
    </aside>
  )
}

export default function EmployeeDocumentsSection({ employeeId, enterpriseId, adminId, enterpriseCountryCode, onClose, foldersOpenInitially = false }) {
  const [documents, setDocuments] = useState([])
  const [folders, setFolders] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState(null)
  const [folderId, setFolderId] = useState('')
  const [legalDocumentType, setLegalDocumentType] = useState('')
  const [qualifyingDocumentId, setQualifyingDocumentId] = useState(null)
  const [expiresOn, setExpiresOn] = useState('')
  const [employeeVisible, setEmployeeVisible] = useState(false)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [bulkExpiry, setBulkExpiry] = useState('')
  const [bulkFolder, setBulkFolder] = useState('')
  const [newFolderName, setNewFolderName] = useState('')
  const [newFolderParent, setNewFolderParent] = useState('')
  const [newFolderCategory, setNewFolderCategory] = useState('other')
  const [newFolderVisible, setNewFolderVisible] = useState(false)
  const [newFolderRequireExpiry, setNewFolderRequireExpiry] = useState(false)
  const [folderSaving, setFolderSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [items, configuredFolders] = await Promise.all([
        listerDocumentsRh(employeeId),
        listerDossiersRh(enterpriseId),
      ])
      setDocuments(items)
      setFolders(configuredFolders)
      setFolderId((current) => current || configuredFolders.find((item) => item.is_active)?.id || '')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [employeeId, enterpriseId])

  useEffect(() => { load() }, [load])

  const foldersById = useMemo(() => new Map(folders.map((item) => [item.id, item])), [folders])
  const activeFolders = useMemo(() => folders.filter((item) => item.is_active && (!item.parent_id || folders.some((parent) => parent.id === item.parent_id && parent.is_active))), [folders])
  const roots = useMemo(() => activeFolders.filter((item) => !item.parent_id), [activeFolders])
  const selectedDocuments = useMemo(() => documents.filter((item) => selectedIds.has(item.id)), [documents, selectedIds])
  const allSelected = documents.length > 0 && selectedDocuments.length === documents.length
  const selectedFolder = foldersById.get(folderId)
  const uploadLegalContext = useMemo(
    () => contexteJuridiqueDocument({ codePays: enterpriseCountryCode, typeDocument: legalDocumentType }),
    [enterpriseCountryCode, legalDocumentType],
  )

  const toggleSelected = (id) => setSelectedIds((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  const toggleAll = () => setSelectedIds(allSelected ? new Set() : new Set(documents.map((item) => item.id)))

  const upload = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    if (!file || saving) return
    if (activeFolders.length && !selectedFolder) {
      setError('Choisissez un dossier documentaire actif.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await ajouterDocumentRh({
        file,
        employeeId,
        enterpriseId,
        uploadedBy: adminId,
        folderId: selectedFolder?.id || null,
        category: selectedFolder?.legacy_category || 'other',
        legalDocumentType: legalDocumentType || null,
        expiresOn,
        employeeVisible,
      })
      setFile(null)
      setLegalDocumentType('')
      setExpiresOn('')
      setEmployeeVisible(selectedFolder?.default_employee_visible || false)
      form.reset()
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const updateLegalType = async (document, typeDocument) => {
    if (qualifyingDocumentId) return
    setQualifyingDocumentId(document.id)
    setError('')
    try {
      const saved = await qualifierDocumentJuridiqueRh(document.id, typeDocument)
      setDocuments((current) => current.map((item) => item.id === document.id
        ? { ...item, legal_document_type: saved.legal_document_type }
        : item))
    } catch (err) {
      setError(err.message)
    } finally {
      setQualifyingDocumentId(null)
    }
  }

  const remove = async (document) => {
    if (!window.confirm(`Supprimer « ${document.file_name} » du coffre RH ?`)) return
    setError('')
    try {
      await supprimerDocumentRh(document)
      setDocuments((items) => items.filter((item) => item.id !== document.id))
      setSelectedIds((current) => { const next = new Set(current); next.delete(document.id); return next })
    } catch (err) {
      setError(err.message)
    }
  }

  const bulkUpdate = async (changes) => {
    if (!selectedIds.size || bulkBusy) return
    setBulkBusy(true)
    setError('')
    try {
      await mettreAJourDocumentsRh([...selectedIds], changes)
      setSelectedIds(new Set())
      setBulkExpiry('')
      setBulkFolder('')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBulkBusy(false)
    }
  }

  const bulkDelete = async () => {
    if (!selectedDocuments.length || bulkBusy) return
    if (!window.confirm(`Supprimer définitivement ${selectedDocuments.length} document(s) sélectionné(s) ? Cette action est irréversible.`)) return
    setBulkBusy(true)
    setError('')
    let removed = 0
    const failures = []
    for (const document of selectedDocuments) {
      try {
        await supprimerDocumentRh(document)
        removed += 1
      } catch {
        failures.push(document.file_name)
      }
    }
    setSelectedIds(new Set())
    await load()
    if (failures.length) setError(`${removed} document(s) supprimé(s). Échec pour ${failures.length} document(s); actualisez et vérifiez vos droits.`)
    setBulkBusy(false)
  }

  const createFolder = async (event) => {
    event.preventDefault()
    setFolderSaving(true)
    setError('')
    try {
      const created = await creerDossierRh({
        enterpriseId,
        adminId,
        name: newFolderName,
        parentId: newFolderParent,
        legacyCategory: newFolderCategory,
        defaultEmployeeVisible: newFolderVisible,
        requireExpiry: newFolderRequireExpiry,
      })
      setNewFolderName('')
      setNewFolderParent('')
      setNewFolderCategory('other')
      setNewFolderVisible(false)
      setNewFolderRequireExpiry(false)
      setFolders((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name, 'fr')))
      setFolderId(created.id)
    } catch (err) {
      setError(err.message)
    } finally {
      setFolderSaving(false)
    }
  }

  const toggleFolderActive = async (folder) => {
    try {
      await definirDossierRhActif(folder.id, !folder.is_active)
      setFolders((current) => current.map((item) => item.id === folder.id ? { ...item, is_active: !item.is_active } : item))
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <section className="ehr-documents" aria-labelledby="ehr-documents-title">
      <header className="ehr-documents-head">
        <div className="ehr-documents-icon"><FileText size={18} /></div>
        <div><h3 id="ehr-documents-title">Documents RH</h3><p>Documents privés de la personne · dossiers configurables</p></div>
        <div className="ehr-documents-head-actions">
          <button type="button" className="ehr-refresh" onClick={load} disabled={loading || saving || bulkBusy} aria-label="Actualiser les documents RH">
            <RefreshCw size={15} />
          </button>
          {onClose && <button type="button" className="ehr-modal-fermer" onClick={onClose} aria-label="Fermer les documents RH" data-ehr-modal-close><X size={18} /></button>}
        </div>
      </header>

      {error && <p className="ehr-error" role="alert">{error}</p>}

      <form className="ehr-upload" onSubmit={upload}>
        <label className="ehr-field"><span>Fichier (PDF, image ou document, 10 Mo max.)</span><input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" onChange={(event) => setFile(event.target.files?.[0] || null)} disabled={saving} /></label>
        <div className="ehr-form-row">
          <label className="ehr-field"><span>Dossier</span><select value={folderId} onChange={(event) => {
            const chosen = foldersById.get(event.target.value)
            setFolderId(event.target.value)
            setEmployeeVisible(chosen?.default_employee_visible || false)
            setExpiresOn('')
          }} disabled={saving || !activeFolders.length} required={activeFolders.length > 0}>
            {activeFolders.length === 0 && <option value="">Aucun dossier actif</option>}
            {activeFolders.map((item) => <option value={item.id} key={item.id}>{cheminDossier(item, foldersById)}{item.require_expiry ? ' · échéance requise' : ''}</option>)}
          </select></label>
          <label className="ehr-field"><span>Échéance{selectedFolder?.require_expiry ? ' (obligatoire)' : ' (facultative)'}</span><input type="date" value={expiresOn} required={Boolean(selectedFolder?.require_expiry)} onChange={(event) => setExpiresOn(event.target.value)} disabled={saving} /></label>
        </div>
        <div className="ehr-field ehr-legal-type"><label htmlFor="ehr-legal-type">Type de document</label><select id="ehr-legal-type" value={legalDocumentType} onChange={(event) => setLegalDocumentType(event.target.value)} disabled={saving}><option value="">Choisir un type (facultatif)</option>{TYPES_DOCUMENTS_JURIDIQUES.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select><EnSavoirPlus titre="À quoi sert ce choix ?" className="ehr-field-more"><p>Ce choix affiche des informations générales sur les règles qui peuvent s’appliquer. Il est fait par l’administration et n’est pas reconnu automatiquement à partir du nom du fichier.</p></EnSavoirPlus></div>
        <CarteContexteJuridique contexte={uploadLegalContext} />
        <InterrupteurRH label="Visible par la personne dans « Mes documents »" checked={employeeVisible} onChange={setEmployeeVisible} disabled={saving} />
        <button className="ehr-submit" type="submit" disabled={!file || saving || !activeFolders.length}><Upload size={15} />{saving ? 'Dépôt privé…' : 'Ajouter au dossier'}</button>
      </form>

      <details className="ehr-folder-manager" open={foldersOpenInitially || undefined}>
        <summary><FolderOpen size={15} /> Configurer les dossiers</summary>
        <EnSavoirPlus titre="À propos de ces réglages" className="ehr-folder-help"><p>Créez des dossiers et sous-dossiers (un niveau), fixez une visibilité par défaut et, si nécessaire, imposez une échéance configurée par l’entreprise. Ces réglages ne sont pas déduits du droit du pays; une échéance n’entraîne aucune suppression automatique.</p></EnSavoirPlus>
        <form className="ehr-folder-form" onSubmit={createFolder}>
          <label className="ehr-field"><span>Nom du dossier</span><input value={newFolderName} maxLength={80} onChange={(event) => setNewFolderName(event.target.value)} placeholder="Ex. Avenants" required /></label>
          <label className="ehr-field"><span>Emplacement</span><select value={newFolderParent} onChange={(event) => setNewFolderParent(event.target.value)}><option value="">Dossier racine</option>{roots.map((item) => <option value={item.id} key={item.id}>Sous « {item.name} »</option>)}</select></label>
          <label className="ehr-field"><span>Famille documentaire</span><select value={newFolderCategory} onChange={(event) => setNewFolderCategory(event.target.value)}>{HR_DOCUMENT_CATEGORIES.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
          <InterrupteurRH label="Visibilité par défaut pour la personne" checked={newFolderVisible} onChange={setNewFolderVisible} />
          <InterrupteurRH label="Échéance obligatoire" checked={newFolderRequireExpiry} onChange={setNewFolderRequireExpiry} />
          <button className="ehr-submit" type="submit" disabled={folderSaving}>{folderSaving ? 'Création…' : 'Créer le dossier'}</button>
        </form>
        <ul className="ehr-folder-list">{folders.map((folder) => <li key={folder.id} className={!folder.is_active ? 'is-inactive' : ''}><span><strong>{cheminDossier(folder, foldersById)}</strong><small>{folder.default_employee_visible ? 'Visible par défaut' : 'Privé par défaut'}{folder.require_expiry ? ' · échéance obligatoire' : ''}{!folder.is_active ? ' · désactivé' : ''}</small></span><button type="button" onClick={() => toggleFolderActive(folder)}>{folder.is_active ? 'Désactiver' : 'Réactiver'}</button></li>)}</ul>
      </details>

      {selectedDocuments.length > 0 && <div className="ehr-bulk" aria-label="Actions groupées">
        <div className="ehr-bulk-heading"><strong>{selectedDocuments.length} document(s) sélectionné(s)</strong><button type="button" onClick={() => setSelectedIds(new Set())}>Annuler la sélection</button></div>
        <div className="ehr-bulk-actions">
          <button type="button" onClick={() => bulkUpdate({ employee_visible: true })} disabled={bulkBusy}>Partager avec la personne</button>
          <button type="button" onClick={() => bulkUpdate({ employee_visible: false })} disabled={bulkBusy}>Retirer le partage</button>
          <label className="ehr-bulk-date"><span>Nouvelle échéance</span><input type="date" value={bulkExpiry} onChange={(event) => setBulkExpiry(event.target.value)} disabled={bulkBusy} /></label>
          <button type="button" onClick={() => bulkUpdate({ expires_on: bulkExpiry || null })} disabled={bulkBusy}>Appliquer / retirer l’échéance</button>
          <label className="ehr-bulk-folder"><span>Déplacer vers</span><select value={bulkFolder} onChange={(event) => setBulkFolder(event.target.value)} disabled={bulkBusy}><option value="">Choisir un dossier</option>{activeFolders.map((item) => <option value={item.id} key={item.id}>{cheminDossier(item, foldersById)}</option>)}</select></label>
          <button type="button" onClick={() => bulkFolder && bulkUpdate({ folder_id: bulkFolder })} disabled={bulkBusy || !bulkFolder}>Déplacer</button>
          <button type="button" onClick={() => bulkUpdate({ is_archived: true })} disabled={bulkBusy}><Archive size={14} /> Archiver</button>
          <button type="button" onClick={() => bulkUpdate({ is_archived: false })} disabled={bulkBusy}>Restaurer</button>
          <button type="button" className="ehr-bulk-delete" onClick={bulkDelete} disabled={bulkBusy}><Trash2 size={14} /> Supprimer</button>
        </div>
      </div>}

      <div className="ehr-list" aria-live="polite">
        {!loading && documents.length > 0 && <label className="ehr-select-all"><input type="checkbox" checked={allSelected} onChange={toggleAll} /> Tout sélectionner ({documents.length})</label>}
        {loading ? <p className="ehr-state" role="status">Chargement des documents…</p>
          : documents.length === 0 ? <div className="ehr-state ehr-documents-empty"><FileSearch size={25} aria-hidden="true" /><strong>Aucun document RH enregistré pour le moment</strong><span>Déposez un document pour le retrouver ici et le gérer dans le coffre RH.</span></div>
            : documents.map((document) => {
              const folder = foldersById.get(document.folder_id)
              const cat = folder ? cheminDossier(folder, foldersById) : HR_DOCUMENT_CATEGORIES.find((item) => item.value === document.category)?.label || 'Autre'
              return (
                <article className={`ehr-item${document.is_archived ? ' is-archived' : ''}`} key={document.id}>
                  <label className="ehr-select"><input type="checkbox" checked={selectedIds.has(document.id)} onChange={() => toggleSelected(document.id)} aria-label={`Sélectionner ${document.file_name}`} /></label>
                  <div className="ehr-item-main"><FileText size={16} /><div><strong>{document.file_name}</strong><span>{cat} · {document.is_archived ? 'Archivé' : document.employee_visible ? 'Visible par la personne' : 'Visible par l’administration'}</span><small><CalendarClock size={13} /> {dateLisible(document.expires_on)}</small></div></div>
                  <label className="ehr-field ehr-doc-legal-type"><span>Type de document</span><select value={document.legal_document_type || ''} onChange={(event) => updateLegalType(document, event.target.value)} disabled={qualifyingDocumentId !== null}><option value="">Non précisé</option>{TYPES_DOCUMENTS_JURIDIQUES.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
                  <CarteContexteJuridique contexte={contexteJuridiqueDocument({ codePays: enterpriseCountryCode, typeDocument: document.legal_document_type })} />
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
