import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Archive, ArrowLeft, FileText, RefreshCw, Search, Trash2 } from 'lucide-react'
import StorageDocumentLink from '../components/StorageDocumentLink'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import { TYPES_DOCUMENTS_JURIDIQUES } from '../lib/qualificationJuridiqueDocument'
import {
  listerDocumentsRhEntreprise,
  listerDossiersRh,
  mettreAJourDocumentsRh,
  supprimerDocumentRh,
} from '../services/employeeHrDocuments'
import './EmployeeHrDocumentsHub.css'

function dateLisible(value) {
  if (!value) return 'Sans échéance'
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? 'Échéance invalide' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(date)
}

export default function EmployeeHrDocumentsHub() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { entrepriseId: activeEnterpriseId } = useEntrepriseActiveOptionnel()
  const enterpriseId = searchParams.get('entreprise') || activeEnterpriseId
  const [documents, setDocuments] = useState([])
  const [folders, setFolders] = useState([])
  const [selected, setSelected] = useState(() => new Set())
  const [search, setSearch] = useState('')
  const [expiry, setExpiry] = useState('')
  const [folderId, setFolderId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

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
    try {
      const [rows, configuredFolders] = await Promise.all([
        listerDocumentsRhEntreprise(enterpriseId),
        listerDossiersRh(enterpriseId),
      ])
      setDocuments(rows)
      setFolders(configuredFolders)
      setSelected(new Set())
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [enterpriseId])

  useEffect(() => { load() }, [load])

  const folderMap = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders])
  const activeFolders = useMemo(() => folders.filter((folder) => folder.is_active && (!folder.parent_id || folders.some((parent) => parent.id === folder.parent_id && parent.is_active))), [folders])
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
    if (!window.confirm(`Supprimer définitivement ${selectedRows.length} document(s) pour plusieurs salariés ?`)) return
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
    <main className="ehr-hub">
      <header className="ehr-hub-head">
        <button type="button" className="ehr-hub-back" onClick={() => navigate('/employes')}><ArrowLeft size={16} /> Employés</button>
        <div className="ehr-hub-title"><FileText size={22} /><div><h1>Coffre RH de l’entreprise</h1><p>Recherche et actions groupées sur les documents de plusieurs salariés.</p></div><button type="button" className="ehr-hub-refresh" onClick={load} disabled={loading || busy}><RefreshCw size={15} /> Actualiser</button></div>
      </header>

      {error && <p className="ehr-hub-error" role="alert">{error}</p>}
      {notice && <p className="ehr-hub-notice" role="status">{notice}</p>}

      <label className="ehr-hub-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un salarié, matricule ou document" /></label>

      {selected.size > 0 && <section className="ehr-hub-bulk" aria-label="Actions groupées">
        <div><strong>{selected.size} document(s) sélectionné(s)</strong><button type="button" onClick={() => setSelected(new Set())}>Effacer la sélection</button></div>
        {selected.size >= 200 && <p role="status">Limite de 200 documents par action groupée atteinte.</p>}
        <div className="ehr-hub-actions">
          <button type="button" onClick={() => apply({ employee_visible: true })} disabled={busy}>Partager</button>
          <button type="button" onClick={() => apply({ employee_visible: false })} disabled={busy}>Retirer le partage</button>
          <label><span>Échéance</span><input type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} /></label>
          <button type="button" onClick={() => apply({ expires_on: expiry || null })} disabled={busy}>Appliquer / effacer</button>
          <label><span>Déplacer vers</span><select value={folderId} onChange={(event) => setFolderId(event.target.value)}><option value="">Choisir un dossier</option>{activeFolders.map((folder) => <option value={folder.id} key={folder.id}>{folder.parent_id ? `${folderMap.get(folder.parent_id)?.name || 'Dossier'} › ` : ''}{folder.name}</option>)}</select></label>
          <button type="button" onClick={() => folderId && apply({ folder_id: folderId })} disabled={busy || !folderId}>Déplacer</button>
          <button type="button" onClick={() => apply({ is_archived: true })} disabled={busy}><Archive size={14} /> Archiver</button>
          <button type="button" onClick={() => apply({ is_archived: false })} disabled={busy}>Restaurer</button>
          <button type="button" className="ehr-hub-delete" onClick={removeSelected} disabled={busy}><Trash2 size={14} /> Supprimer</button>
        </div>
      </section>}

      {loading ? <p className="ehr-hub-state" role="status">Chargement du coffre RH…</p>
        : filtered.length === 0 ? <p className="ehr-hub-state">Aucun document ne correspond à cette recherche.</p>
          : <section className="ehr-hub-groups" aria-label="Documents RH par salarié">
            <label className="ehr-hub-select-all"><input type="checkbox" checked={filtered.length > 0 && filtered.every((doc) => selected.has(doc.id))} onChange={toggleVisible} /> Sélectionner les {filtered.length} document(s) affichés</label>
            {employeeGroups.map(([employeeId, rows]) => <section className="ehr-hub-employee" key={employeeId}>
              <header><label><input type="checkbox" checked={rows.every((doc) => selected.has(doc.id))} onChange={() => toggleEmployee(rows)} /><strong>{rows[0].employee_name || 'Salarié sans nom'}</strong></label><span>{rows[0].matricule || 'Sans matricule'} · {rows.length} document(s)</span><button type="button" onClick={() => navigate(`/employes/${employeeId}`)}>Ouvrir la fiche</button></header>
              <div className="ehr-hub-docs">{rows.map((doc) => <article className={`ehr-hub-doc${doc.is_archived ? ' is-archived' : ''}`} key={doc.id}>
                <label><input type="checkbox" checked={selected.has(doc.id)} onChange={() => toggleDoc(doc.id)} aria-label={`Sélectionner ${doc.file_name}`} /></label>
                <div><strong>{doc.file_name}</strong><small>{folderLabel(doc)} · {doc.is_archived ? 'Archivé' : doc.employee_visible ? 'Partagé au salarié' : 'Privé'} · {dateLisible(doc.expires_on)} · {doc.legal_document_type ? `Type déclaré : ${TYPES_DOCUMENTS_JURIDIQUES.find((item) => item.value === doc.legal_document_type)?.label || 'Autre'}` : 'Type juridique non qualifié'}</small></div>
                <StorageDocumentLink className="ehr-hub-open" reference={doc.file_path} bucket="employee-hr-documents">Ouvrir</StorageDocumentLink>
              </article>)}</div>
            </section>)}
          </section>}
    </main>
  )
}
