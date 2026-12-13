import { useState } from 'react'
import { Clock3, MessageSquareQuote } from 'lucide-react'
import { CHAMPS_CORRECTION_DOSSIER, traiterDemandeCorrectionDossier } from '../../services/employeeProfileCorrections'
import { Avatar, SearchField } from './VaultControls'
import { dateLabel, normalized, personName } from './vaultFormat'

const statusLabel = (status) => status === 'approved' ? 'Approuvée' : status === 'rejected' ? 'Refusée' : 'À traiter'
const valueLabel = (value, field) => value === null || value === undefined || value === '' ? 'Non renseigné' : field?.values?.[value] || String(value)
const fieldsLabel = (request) => Object.keys(request.requested_changes || {}).map((key) => CHAMPS_CORRECTION_DOSSIER[key]?.label || key).join(' et ')

export default function CorrectionInbox({ requests, people, loading, error, onRefresh, canWrite, busy, onBusy, onFeedback }) {
  const [filter, setFilter] = useState('pending')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [page, setPage] = useState(0)
  const [notes, setNotes] = useState({})
  const [decisionError, setDecisionError] = useState('')
  const pending = requests.filter((request) => request.status === 'pending')
  const list = requests.filter((request) => (filter === 'all' || request.status === filter) && normalized(`${request.employee_name} ${fieldsLabel(request)}`).includes(normalized(search)))
  const currentPage = Math.min(page, Math.max(0, Math.ceil(list.length / 25) - 1))
  const pageRows = list.slice(currentPage * 25, currentPage * 25 + 25)
  const selected = pageRows.find((request) => request.request_id === selectedId) || pageRows[0]
  const employee = people.find((person) => person.id === selected?.employee_id)

  const decide = async (decision) => {
    if (!selected || busy || !canWrite) return
    const request = selected
    onBusy(true)
    setDecisionError('')
    try {
      await traiterDemandeCorrectionDossier(request.request_id, decision, notes[request.request_id] || '')
      onFeedback(decision === 'approved' ? 'Demande approuvée : les informations ont été mises à jour.' : 'La demande a été refusée.')
      setNotes((current) => { const next = { ...current }; delete next[request.request_id]; return next })
      await onRefresh()
    } catch (err) { setDecisionError(err.message) }
    finally { onBusy(false) }
  }

  return <>
    <div className="hrv-intro"><h3>Demandes de correction</h3><p>Toutes les personnes de l’entreprise. Aucune sélection préalable.</p></div>
    <div className="hrv-filter-pills" aria-label="Statut des demandes">
      {[['pending', `À traiter ${pending.length}`], ['approved', 'Approuvées'], ['rejected', 'Refusées']].map(([value, label]) => <button type="button" disabled={busy} className={filter === value ? 'is-active' : ''} aria-pressed={filter === value} key={value} onClick={() => { setFilter(value); setSelectedId(''); setPage(0) }}>{label}</button>)}
    </div>
    {loading && !requests.length && <p role="status">Chargement des demandes…</p>}
    {error && <p className="hrv-error" role="alert">{error} <button type="button" onClick={onRefresh}>Réessayer</button></p>}
    {!error && <div className="hrv-inbox">
      <aside className="hrv-request-list" aria-label="Liste des demandes">
        <SearchField label="Rechercher une demande" value={search} onChange={(value) => { setSearch(value); setSelectedId(''); setPage(0) }} />
        <div className="hrv-request-rows">{pageRows.map((request) => <button type="button" key={request.request_id} disabled={busy} className={`hrv-request-row${selected?.request_id === request.request_id ? ' is-selected' : ''}`} aria-pressed={selected?.request_id === request.request_id} onClick={() => { setSelectedId(request.request_id); setDecisionError('') }}>
          <Avatar employee={people.find((person) => person.id === request.employee_id)} name={request.employee_name || ''} />
          <span><strong>{request.employee_name || 'Employé'}</strong><small>{fieldsLabel(request)}</small><time>{dateLabel(request.created_at, true)}</time></span>
          <span className={`hrv-status hrv-status--${request.status}`}>{statusLabel(request.status)}</span>
        </button>)}</div>
        {!loading && !list.length && <p className="hrv-empty">{search ? 'Aucune demande ne correspond à cette recherche.' : filter === 'pending' ? 'Aucune demande de correction en attente.' : 'Aucune demande dans cette rubrique.'}</p>}
        {list.length > 25 && <nav className="hrv-pagination" aria-label="Pages des demandes"><span>{currentPage * 25 + 1}–{Math.min((currentPage + 1) * 25, list.length)} sur {list.length}</span><div><button type="button" disabled={busy || !currentPage} onClick={() => { setPage(currentPage - 1); setSelectedId('') }}>Précédent</button><button type="button" disabled={busy || (currentPage + 1) * 25 >= list.length} onClick={() => { setPage(currentPage + 1); setSelectedId('') }}>Suivant</button></div></nav>}
        <button type="button" className="hrv-history-link" disabled={busy} onClick={() => { setFilter('all'); setSearch(''); setSelectedId(''); setPage(0) }}><Clock3 size={16} aria-hidden="true" /> Historique</button>
      </aside>
      {selected ? <article className="hrv-request-detail" aria-label={`Demande de ${selected.employee_name || 'cet employé'}`}>
        <header><Avatar employee={employee} name={selected.employee_name || ''} /><div><h4>{selected.employee_name || (employee ? personName(employee) : 'Employé')}</h4><p>{employee?.matricule && `${employee.matricule} · `}Demande reçue le {dateLabel(selected.created_at, true)}</p></div><span className={`hrv-status hrv-status--${selected.status}`}>{statusLabel(selected.status)}</span></header>
        <h4 className="hrv-detail-title">Informations à corriger</h4>
        <div className="hrv-comparison-wrap"><table className="hrv-comparison"><thead><tr><th scope="col"><span className="hrv-sr-only">Information</span></th><th scope="col">Actuellement</th><th scope="col">Proposition</th></tr></thead><tbody>{Object.entries(selected.requested_changes || {}).map(([key, value]) => {
          const field = CHAMPS_CORRECTION_DOSSIER[key]
          return <tr key={key}><th scope="row">{field?.label || key}</th><td>{valueLabel(selected.original_values?.[key], field)}</td><td><strong>{valueLabel(value, field)}</strong></td></tr>
        })}</tbody></table></div>
        {selected.employee_note && <div className="hrv-person-note"><MessageSquareQuote size={26} aria-hidden="true" /><div><strong>Précision de la personne</strong><p>{selected.employee_note}</p></div></div>}
        {decisionError && <p className="hrv-error" role="alert">{decisionError}</p>}
        {selected.status === 'pending' ? <>
          <label className="hrv-review-note">Réponse à communiquer <span>(facultative)</span><textarea rows={3} maxLength={1000} placeholder="Ajouter un message…" disabled={busy || !canWrite} value={notes[selected.request_id] || ''} onChange={(event) => setNotes((current) => ({ ...current, [selected.request_id]: event.target.value }))} /></label>
          <p className="hrv-review-help">Les informations seront modifiées uniquement après votre approbation.</p>
          <div className="hrv-decision-actions"><button type="button" disabled={busy || !canWrite} onClick={() => decide('rejected')}>Refuser</button><button type="button" className="hrv-primary" disabled={busy || !canWrite} onClick={() => decide('approved')}>{busy ? 'Traitement…' : 'Approuver et appliquer'}</button></div>
        </> : <div className="hrv-reviewed">{selected.review_note && <p><strong>Réponse :</strong> {selected.review_note}</p>}<p>{statusLabel(selected.status)} le {dateLabel(selected.reviewed_at, true)}</p></div>}
      </article> : <div className="hrv-request-detail hrv-empty"><MessageSquareQuote size={32} aria-hidden="true" /><p>{loading ? 'Chargement des demandes…' : 'Les informations de la demande apparaîtront ici.'}</p></div>}
    </div>}
    <p className="hrv-history-note">Toutes les demandes en attente et les 100 dernières décisions. L’historique complet reste accessible dans chaque fiche.</p>
  </>
}
