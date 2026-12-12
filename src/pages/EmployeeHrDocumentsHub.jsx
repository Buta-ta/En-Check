import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Archive, FileSearch, FileText, RefreshCw, Search, Trash2, X } from 'lucide-react'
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
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)
  const close = useCallback(() => navigate('/employes', { replace: true }), [navigate])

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
              <p>Recherche et actions groupées sur les documents de plusieurs salariés.</p>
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

        <div className="ehr-hub-content">
          {error && <p className="ehr-hub-error" role="alert">{error}</p>}
          {notice && <p className="ehr-hub-notice" role="status">{notice}</p>}

          <label className="ehr-hub-search">
            <Search size={17} aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher un document, un salarié ou un dossier…"
              aria-label="Rechercher un document, un salarié ou un dossier"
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
              <p>Aucun document ne correspond à cette recherche.</p>
              {search && <button type="button" onClick={() => setSearch('')}>Effacer la recherche</button>}
            </div>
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
        </div>
      </section>
    </div>
  )}
