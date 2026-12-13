import { useState } from 'react'
import { Archive, FileText, MoreHorizontal, Plus, Settings2 } from 'lucide-react'
import StorageDocumentLink from '../StorageDocumentLink'
import { HR_DOCUMENT_CATEGORIES, creerDossierRh, definirDossierRhActif, mettreAJourDocumentsRh, qualifierDocumentJuridiqueRh, supprimerDocumentRh } from '../../services/employeeHrDocuments'
import { contexteJuridiqueDocument, TYPES_DOCUMENTS_JURIDIQUES } from '../../lib/qualificationJuridiqueDocument'
import DocumentLegalContext from './DocumentLegalContext'
import { Toggle, SearchField } from './VaultControls'
import { dateLabel, normalized, personName } from './vaultFormat'

export default function VaultBrowser({ documents, folders, people, enterpriseId, adminId, loading, error, onRefresh, onRefreshFolders, onAdd, busy, onBusy, canWrite, canDelete, onFeedback, enterpriseCountryCode, initialEmployeeId }) {
  const [search, setSearch] = useState('')
  const [employeeFilter, setEmployeeFilter] = useState(initialEmployeeId || '')
  const [folder, setFolder] = useState('all')
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState([])
  const [page, setPage] = useState(0)
  const [action, setAction] = useState('')
  const [targetFolder, setTargetFolder] = useState('')
  const [expiry, setExpiry] = useState('')
  const [actionError, setActionError] = useState('')
  const [newFolder, setNewFolder] = useState({ name: '', parentId: '', legacyCategory: 'other', defaultEmployeeVisible: false, requireExpiry: false })
  const folderLabel = (item) => {
    const current = folders.find((entry) => entry.id === item.folder_id)
    const parent = folders.find((entry) => entry.id === current?.parent_id)
    return current ? `${parent ? `${parent.name} › ` : ''}${current.name}` : item.folder_name || HR_DOCUMENT_CATEGORIES.find((entry) => entry.value === item.category)?.label || 'Sans dossier'
  }
  const employeeName = (item) => item.employee_name || (people.find((person) => person.id === item.employee_id) ? personName(people.find((person) => person.id === item.employee_id)) : 'Employé')
  const activeFolders = folders.filter((entry) => entry.is_active && (!entry.parent_id || folders.some((parent) => parent.id === entry.parent_id && parent.is_active)))
  const filtered = documents.filter((item) => {
    const due = item.expires_on ? new Date(`${item.expires_on}T23:59:59`).getTime() : Infinity
    const matchesFilter = filter === 'archived' ? item.is_archived : !item.is_archived && (filter === 'all' || filter === 'shared' && item.employee_visible || filter === 'due' && due <= Date.now() + 30 * 86400000)
    return matchesFilter && (!employeeFilter || item.employee_id === employeeFilter) && (folder === 'all' || item.folder_id === folder || folders.some((entry) => entry.id === item.folder_id && entry.parent_id === folder))
      && normalized(`${item.file_name} ${employeeName(item)} ${item.matricule || people.find((person) => person.id === item.employee_id)?.matricule || ''} ${folderLabel(item)}`).includes(normalized(search))
  })
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / 25) - 1))
  const rows = filtered.slice(currentPage * 25, currentPage * 25 + 25)
  const selectedRows = documents.filter((item) => selected.includes(item.id))
  const allSelected = rows.length > 0 && rows.every((item) => selected.includes(item.id))
  const resetPage = (setter, value) => { setter(value); setPage(0) }
  const toggleRow = (id, checked) => setSelected((current) => checked ? [...new Set([...current, id])].slice(0, 200) : current.filter((value) => value !== id))
  const run = async (work, message) => {
    if (busy || !canWrite) return
    onBusy(true)
    setActionError('')
    try { await work(); onFeedback(message); setSelected([]); setAction(''); await onRefresh() }
    catch (err) { setActionError(err.message) }
    finally { onBusy(false) }
  }
  const apply = (changes, ids = selectedRows.map((item) => item.id)) => {
    if (!ids.length) return
    return run(() => mettreAJourDocumentsRh(ids, changes), 'Documents mis à jour.')
  }
  const remove = () => {
    if (!canDelete || !selectedRows.length || !window.confirm(`Supprimer définitivement ${selectedRows.length} document(s) ?`)) return
    return run(async () => {
      // Retirer chaque réussite de la sélection : une reprise ne vise pas un
      // fichier déjà supprimé si un dépôt suivant est refusé.
      for (const item of selectedRows) {
        await supprimerDocumentRh(item)
        setSelected((current) => current.filter((id) => id !== item.id))
      }
    }, 'Documents supprimés.')
  }
  const saveFolder = (event) => {
    event.preventDefault()
    return run(async () => { await creerDossierRh({ ...newFolder, enterpriseId, adminId }); await onRefreshFolders(); setNewFolder({ name: '', parentId: '', legacyCategory: 'other', defaultEmployeeVisible: false, requireExpiry: false }) }, 'Dossier créé.')
  }

  return <>
    <div className="hrv-vault-heading"><div><h3>Tous les documents</h3><span>{documents.length} document{documents.length > 1 ? 's' : ''} · {new Set(documents.map((item) => item.employee_id)).size} personne{new Set(documents.map((item) => item.employee_id)).size > 1 ? 's' : ''}</span></div>{canWrite && <button type="button" className="hrv-primary" disabled={busy} onClick={onAdd}>Ajouter des documents</button>}</div>
    {actionError && <p role="alert" className="hrv-error">{actionError}</p>}
    <div className="hrv-vault-layout">
      <aside className="hrv-folder-nav" aria-label="Dossiers"><h4>Dossiers</h4><button type="button" aria-pressed={folder === 'all'} className={folder === 'all' ? 'is-selected' : ''} onClick={() => resetPage(setFolder, 'all')}>Tous les documents <span>{documents.length}</span></button>
        {folders.filter((entry) => entry.is_active).map((entry) => <button type="button" key={entry.id} aria-pressed={folder === entry.id} className={`${folder === entry.id ? 'is-selected' : ''}${entry.parent_id ? ' is-child' : ''}`} onClick={() => resetPage(setFolder, entry.id)}>{entry.name} <span>{documents.filter((item) => item.folder_id === entry.id).length}</span></button>)}
        <button type="button" className="hrv-manage-folders" onClick={() => setAction(action === 'folders' ? '' : 'folders')}><Settings2 size={15} aria-hidden="true" /> Gérer les dossiers</button>
      </aside>
      <section className="hrv-register" aria-label="Documents de l’entreprise">
        <div className="hrv-register-filters"><SearchField label="Rechercher dans le coffre" placeholder="Rechercher un document, un nom ou un matricule" value={search} onChange={(value) => resetPage(setSearch, value)} /><div className="hrv-filter-pills" aria-label="Filtrer les documents">{[['all', 'Tous'], ['due', 'Échéance proche'], ['shared', 'Partagés'], ['archived', 'Archivés']].map(([value, label]) => <button type="button" aria-pressed={filter === value} className={filter === value ? 'is-active' : ''} key={value} onClick={() => resetPage(setFilter, value)}>{label}</button>)}</div></div>
        <div className="hrv-bulk-toolbar"><Toggle checked={allSelected} disabled={!rows.length || busy} label="Sélectionner les documents affichés" onChange={(checked) => setSelected((current) => checked ? [...new Set([...current, ...rows.map((item) => item.id)])].slice(0, 200) : current.filter((id) => !rows.some((item) => item.id === id)))} /><strong>{selectedRows.length} document{selectedRows.length > 1 ? 's' : ''} sélectionné{selectedRows.length > 1 ? 's' : ''}</strong><div><button type="button" disabled={!canWrite || busy || !selectedRows.length} onClick={() => apply({ employee_visible: true })}>Partager</button><button type="button" disabled={!canWrite || busy || !selectedRows.length} onClick={() => setAction(action === 'move' ? '' : 'move')}>Déplacer</button><button type="button" disabled={!canWrite || busy || !selectedRows.length} onClick={() => apply({ is_archived: true })}>Archiver</button><button type="button" disabled={!selectedRows.length || busy} aria-label="Autres actions sur les documents" onClick={() => setAction(action === 'more' ? '' : 'more')}><MoreHorizontal size={20} /></button></div></div>
        {employeeFilter && <div className="hrv-person-filter"><span>Documents de {people.find((person) => person.id === employeeFilter) ? personName(people.find((person) => person.id === employeeFilter)) : 'la personne'}</span><button type="button" onClick={() => resetPage(setEmployeeFilter, '')}>Voir toutes les personnes</button></div>}
        {selectedRows.length >= 200 && <p role="status" className="hrv-muted">Limite de 200 documents par action groupée.</p>}
        {action === 'move' && <form className="hrv-inline-actions" onSubmit={(event) => { event.preventDefault(); apply({ folder_id: targetFolder, ...(expiry ? { expires_on: expiry } : {}) }) }}><label>Déplacer vers<select required value={targetFolder} onChange={(event) => setTargetFolder(event.target.value)}><option value="">Choisir un dossier</option>{activeFolders.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label><label>Échéance<input type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} required={Boolean(activeFolders.find((entry) => entry.id === targetFolder)?.require_expiry)} /></label><button type="submit" disabled={!canWrite || busy || !targetFolder}>Appliquer</button></form>}
        {action === 'more' && <div className="hrv-inline-actions"><label>Personne<select value={employeeFilter} onChange={(event) => resetPage(setEmployeeFilter, event.target.value)}><option value="">Toutes les personnes</option>{people.map((person) => <option key={person.id} value={person.id}>{personName(person)}</option>)}</select></label><button type="button" disabled={!canWrite || busy} onClick={() => apply({ employee_visible: false })}>Retirer le partage</button><button type="button" disabled={!canWrite || busy} onClick={() => apply({ is_archived: false })}>Restaurer</button><label>Échéance<input type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} /></label><button type="button" disabled={!canWrite || busy} onClick={() => apply({ expires_on: expiry || null })}>Appliquer / effacer</button>{canDelete && <button type="button" className="hrv-danger" disabled={busy} onClick={remove}>Supprimer</button>}</div>}
        {action === 'more' && selectedRows.length === 1 && <div className="hrv-document-qualification"><label>Type de document · {selectedRows[0].file_name}<select aria-label={`Type de ${selectedRows[0].file_name}`} value={selectedRows[0].legal_document_type || ''} disabled={!canWrite || busy} onChange={(event) => run(() => qualifierDocumentJuridiqueRh(selectedRows[0].id, event.target.value), 'Qualification enregistrée.')}><option value="">Non précisé</option>{TYPES_DOCUMENTS_JURIDIQUES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label><DocumentLegalContext contexte={contexteJuridiqueDocument({ codePays: enterpriseCountryCode, typeDocument: selectedRows[0].legal_document_type })} /></div>}
        {error && <p className="hrv-error" role="alert">{error} <button type="button" onClick={onRefresh}>Réessayer</button></p>}
        {loading ? <p role="status" className="hrv-empty">Chargement du coffre RH…</p> : !error && <>
          <div className="hrv-table-scroll"><table className="hrv-document-table"><thead><tr><th><span className="hrv-sr-only">Sélection</span></th><th>Document</th><th>Personne</th><th>Dossier</th><th>Visibilité</th><th>Échéance</th><th><span className="hrv-sr-only">Ouvrir</span></th></tr></thead><tbody>{rows.map((item) => <tr key={item.id} className={selected.includes(item.id) ? 'is-selected' : ''}>
            <td><Toggle label={`Sélectionner ${item.file_name}`} checked={selected.includes(item.id)} disabled={busy} onChange={(checked) => toggleRow(item.id, checked)} /></td><td><span className="hrv-file-name"><FileText size={20} aria-hidden="true" /><strong>{item.file_name}</strong></span>{item.is_archived && <small className="hrv-muted"><Archive size={12} /> Archivé</small>}</td><td>{employeeName(item)}</td><td>{folderLabel(item)}</td><td><span className="hrv-sharing-cell"><Toggle label={`Partager ${item.file_name}`} checked={item.employee_visible} disabled={!canWrite || busy} onChange={(checked) => apply({ employee_visible: checked }, [item.id])} />{item.employee_visible ? 'Partagé' : 'Privé'}</span></td><td>{dateLabel(item.expires_on)}</td><td><StorageDocumentLink reference={item.file_path} bucket="employee-hr-documents" title={`Ouvrir ${item.file_name}`}>Ouvrir</StorageDocumentLink></td>
          </tr>)}</tbody></table></div>
          {!rows.length && <div className="hrv-empty"><FileText size={28} aria-hidden="true" /><p>{documents.length ? 'Aucun document ne correspond aux filtres.' : 'Aucun document dans le coffre pour le moment.'}</p></div>}
          <nav className="hrv-pagination" aria-label="Pages des documents"><span>{filtered.length ? `${currentPage * 25 + 1}–${Math.min((currentPage + 1) * 25, filtered.length)}` : '0'} sur {filtered.length} documents</span><div><button type="button" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Précédent</button><button type="button" disabled={(currentPage + 1) * 25 >= filtered.length} onClick={() => setPage(currentPage + 1)}>Suivant</button></div></nav>
        </>}
      </section>
    </div>
    {action === 'folders' && <section className="hrv-folder-manager" aria-label="Gestion des dossiers"><h4>Gérer les dossiers</h4><div className="hrv-folder-settings">{folders.map((entry) => <div key={entry.id}><span>{entry.name}{entry.require_expiry ? ' · échéance requise' : ''}</span><Toggle label={`Activer le dossier ${entry.name}`} checked={entry.is_active} disabled={!canWrite || busy} onChange={(checked) => run(async () => { await definirDossierRhActif(entry.id, checked); await onRefreshFolders() }, 'Dossier mis à jour.')} /></div>)}</div>
      {canWrite && <form onSubmit={saveFolder}><h4><Plus size={16} aria-hidden="true" /> Nouveau dossier</h4><div className="hrv-inline-actions"><label>Nom<input required maxLength={80} value={newFolder.name} onChange={(event) => setNewFolder((current) => ({ ...current, name: event.target.value }))} /></label><label>Dossier parent<select value={newFolder.parentId} onChange={(event) => setNewFolder((current) => ({ ...current, parentId: event.target.value }))}><option value="">Aucun</option>{activeFolders.filter((entry) => !entry.parent_id).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label><label>Famille<select value={newFolder.legacyCategory} onChange={(event) => setNewFolder((current) => ({ ...current, legacyCategory: event.target.value }))}>{HR_DOCUMENT_CATEGORIES.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}</select></label></div><div className="hrv-inline-actions"><span className="hrv-toggle-label"><Toggle label="Partage par défaut du dossier" checked={newFolder.defaultEmployeeVisible} disabled={busy} onChange={(checked) => setNewFolder((current) => ({ ...current, defaultEmployeeVisible: checked }))} /> Partage par défaut</span><span className="hrv-toggle-label"><Toggle label="Échéance obligatoire du dossier" checked={newFolder.requireExpiry} disabled={busy} onChange={(checked) => setNewFolder((current) => ({ ...current, requireExpiry: checked }))} /> Échéance obligatoire</span><button type="submit" disabled={busy || !newFolder.name.trim()}>Créer le dossier</button></div></form>}
    </section>}
  </>
}
