import AssistantSearchSlot from '../components/AssistantSearchSlot'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, ChevronLeft, ChevronRight, Search, Pencil, Trash2, CalendarDays, Moon, Building2, ArrowRight } from 'lucide-react'
import toast from 'react-hot-toast'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import JoursFeriesInfo from '../components/JoursFeriesInfo'
import JoursFeriesLoading from '../components/JoursFeriesLoading'
import JoursFeriesDialog from '../components/JoursFeriesDialog'
import { useTheme } from '../contexts/ThemeContext'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import { supabase } from '../lib/supabase'
import HolidayService from '../services/holidayService'
import { contextePays, lignesRegistre, chercherFeries, groupesParMois } from '../services/joursFeriesRegistre'
import { infoPays } from '../services/paysCodes'
import { feriesAAjouter } from '../services/modelesFeries'
import './JoursFeries.css'

const dateFR = (date, options = {}) => new Date(`${date}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...options })
const todayISO = () => new Date().toISOString().slice(0, 10)
function sessionAdmin() {
  try { return JSON.parse(localStorage.getItem('admin') || 'null') } catch { return null }
}

export default function JoursFeries() {
  const navigate = useNavigate()
  const [admin] = useState(sessionAdmin)
  const { entrepriseId } = useEntrepriseActiveOptionnel()
  const { darkMode, toggleTheme } = useTheme()
  const [enterprises, setEnterprises] = useState([])
  const [enterpriseError, setEnterpriseError] = useState(false)
  const [selection, setSelection] = useState(() => admin?.role === 'super_admin'
    ? (entrepriseId || localStorage.getItem('last_enterprise_id') || admin?.selectedEnterprise?.id || null)
    : (admin?.selectedEnterprise?.id || admin?.enterprise_id || null))
  const [register, setRegister] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [introDone, setIntroDone] = useState(false)
  const reload = useCallback(() => setRevision(n => n + 1), [])

  useEffect(() => {
    if (!admin) { navigate('/login'); return }
    let cancelled = false
    let query = supabase.from('enterprises').select('*').eq('is_active', true)
    if (admin.role !== 'super_admin') query = query.eq('id', admin.selectedEnterprise?.id || admin.enterprise_id)
    Promise.resolve(query.order('name')).then(({ data, error }) => {
      if (!cancelled) { setEnterprises(error ? [] : data || []); setEnterpriseError(Boolean(error)) }
    }).catch(() => { if (!cancelled) setEnterpriseError(true) })
    return () => { cancelled = true }
  }, [admin, navigate, revision])

  useEffect(() => {
    if (!admin || !selection) return
    let cancelled = false
    // The keyed workspace also prevents a pending mutation from closing a new
    // company's editor. Results from previous reads never reach the new page.
    Promise.resolve().then(() => { if (!cancelled) { setLoading(true); setError('') } })
    HolidayService.getRegisterForEnterprise(selection).then(data => {
      if (!cancelled) { setRegister(data); setLoading(false) }
    }).catch(err => {
      console.error('JoursFeries:', err)
      if (!cancelled) { setRegister(null); setError('Impossible de charger les jours fériés de cette entreprise.'); setLoading(false) }
    })
    return () => { cancelled = true }
  }, [admin, selection, revision])

  const current = register?.enterprise.id === selection ? register : null
  const active = current?.enterprise || enterprises.find(e => e.id === selection) || null
  const sections = sectionsNavAdmin({ admin, moduleActif: champ => admin?.role === 'super_admin' || Boolean(active?.[champ]) })
  const selectEnterprise = enterprise => {
    // A non-super admin never changes tenant through this page's callback.
    if (admin?.role !== 'super_admin') return
    const id = typeof enterprise === 'string' ? enterprise : enterprise?.id
    const nextId = id && id !== 'all' ? id : null
    if (nextId === selection) return
    setSelection(nextId)
    setRegister(null)
    setError('')
  }
  if (!admin) return null
  const showLoading = Boolean(selection && !error && (loading || !current || !introDone))
  return <CoqueAdmin sidebar={<SidebarUnique admin={admin} sections={sections}
    nomAdmin={`${admin.first_name || ''} ${admin.last_name || ''}`.trim() || admin.email || 'Administrateur'}
    initialeAdmin={(admin.first_name || admin.email || 'A')[0].toUpperCase()}
    darkMode={darkMode} surTheme={toggleTheme} vueConsolidee={false} entreprises={enterprises} entrepriseActive={active}
    surEntreprise={selectEnterprise} surDeconnexion={() => { localStorage.removeItem('admin'); localStorage.removeItem('last_enterprise_id'); navigate('/login') }} />}>
    {showLoading && <JoursFeriesLoading
      darkMode={darkMode} nomEntreprise={active?.name || ''}
      dataReady={Boolean(current && !loading)}
      onIntroDone={() => setIntroDone(true)} onSkip={() => setIntroDone(true)}
    />}
    {/* Garder le registre monté préserve année/filtres après une écriture.
        Le wrapper hidden retire aussi tout contenu périmé de l’arbre accessible. */}
    <div hidden={showLoading}><div className="jfr-page">
      {enterpriseError && <div className="jfr-notice" role="alert">La liste des entreprises n’a pas pu être chargée. <button onClick={reload}>Réessayer</button></div>}
      <RegistreEntreprise key={selection || 'none'} register={current} loading={loading || Boolean(selection && !current && !error)} error={error}
        selection={selection} reload={reload} isSuperAdmin={admin.role === 'super_admin'} />
    </div></div>
  </CoqueAdmin>
}

export function RegistreEntreprise({ register, loading, error, selection, reload, isSuperAdmin }) {
  const [year, setYear] = useState(new Date().getFullYear())
  const [origin, setOrigin] = useState('Tous')
  const [search, setSearch] = useState('')
  const [month, setMonth] = useState(new Date().getUTCMonth())
  const [day, setDay] = useState(null)
  const [page, setPage] = useState(1)
  const [dialog, setDialog] = useState(null)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [mutationError, setMutationError] = useState('')
  const closeDialog = useCallback(() => setDialog(null), [])
  const rows = useMemo(() => lignesRegistre(register, year), [register, year])
  const visible = chercherFeries(rows, origin, search).filter(row => !day || row.date === day)
  const pageCount = Math.max(1, Math.ceil(visible.length / 25))
  const currentPage = Math.min(page, pageCount)
  const groups = groupesParMois(visible.slice((currentPage - 1) * 25, currentPage * 25))
  const country = contextePays(register?.enterprise)
  const countryName = infoPays(country.code).nom || country.code
  // Same-day precedence matches HolidayService: company-created rows win.
  const enabled = [...new Map(rows.filter(row => row.enabled).map(row => [row.date, row])).values()]
    .sort((a, b) => a.date.localeCompare(b.date))
  const next = enabled.find(row => row.date >= todayISO())
  const canWrite = Boolean(register && selection && !loading && !error)
  const plan = country.calendrier ? feriesAAjouter(country.calendrier, year, register?.globals) : null

  const openEditor = (row = null) => {
    if (!canWrite) return
    setEditing(row)
    setForm(row ? { name: row.name, date: row.originalDate, is_recurring: row.is_recurring, is_worked: row.is_worked, overtime_rate: row.overtime_rate ?? 100 }
      : { name: '', date: `${year}-${todayISO().slice(5)}`, is_recurring: false, is_worked: false, overtime_rate: 100 })
    setMutationError('')
    setDialog('edit')
  }
  const runMutation = async action => {
    if (busy || !canWrite) return
    setBusy(true); setMutationError('')
    try {
      const result = await action()
      if (!result.success) throw new Error(result.error || 'La modification n’a pas pu être enregistrée.')
      setDialog(null)
      toast.success('Modification enregistrée')
      reload()
    } catch (err) { setMutationError(err.message || 'Enregistrement impossible. Réessayez.'); toast.error('Enregistrement impossible') }
    finally { setBusy(false) }
  }
  const save = event => {
    event.preventDefault()
    if (!form.name.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return
    runMutation(() => editing
      ? HolidayService.updateHoliday(editing.id, selection, form)
      : HolidayService.createHoliday(selection, { ...form, country_code: country.code }))
  }
  const toggle = row => runMutation(() => row.origine === 'Pays'
    ? HolidayService.toggleGlobalHoliday(selection, row.id, !row.enabled)
    : HolidayService.updateHoliday(row.id, selection, { ...row, date: row.originalDate, is_worked: !row.is_worked }))
  const changeYear = offset => { setYear(y => Math.max(1900, Math.min(2200, y + offset))); setDay(null); setPage(1) }

  const importModel = () => runMutation(async () => {
    // Only the selected country's existing fiche may seed its global catalog.
    // Dates awaiting an official announcement are deliberately not generated.
    if (!isSuperAdmin || !plan || !country.code) return { success: false }
    const fresh = await HolidayService.getRegisterForEnterprise(selection)
    if (contextePays(fresh.enterprise).code !== country.code) return { success: false, error: 'Le pays a changé. Rechargez la page.' }
    const remaining = feriesAAjouter(country.calendrier, year, fresh.globals)
    const results = await Promise.all(remaining.aCreer.map(h => HolidayService.createHoliday(null, {
      name: h.nom, date: h.date, is_recurring: h.recurrent, country_code: country.code, is_worked: false,
    })))
    if (results.some(r => !r.success)) reload()
    return results.every(r => r.success) ? { success: true } : { success: false, error: 'Import partiel : rechargez le registre avant de réessayer pour éviter les doublons.' }
  })

  return <>
    <JoursFeriesInfo enterpriseName={register?.enterprise.name} countryName={countryName} year={year} next={next}
      ready={Boolean(register && !loading && !error)} loading={loading} error={error} onCountry={() => setDialog('country')} />
    <AssistantSearchSlot />
    <div className="jfr-header jfr-commandes">
      <div className="jfr-actions"><div className="jfr-year" aria-label="Année affichée"><button type="button" onClick={() => changeYear(-1)} aria-label="Année précédente" disabled={year <= 1900}><ChevronLeft size={18} /></button><strong aria-live="polite">{year}</strong><button type="button" onClick={() => changeYear(1)} aria-label="Année suivante" disabled={year >= 2200}><ChevronRight size={18} /></button></div>
        <button type="button" className="jfr-button jfr-primary" disabled={!canWrite} onClick={() => openEditor()}><Plus size={18} /> Ajouter un jour</button></div>
    </div>
    {!selection ? <section className="jfr-state"><CalendarDays size={40} /><h2>Choisissez une entreprise</h2><p>Son pays et ses jours fériés s’afficheront ici. La sélection se trouve dans la barre latérale.</p></section>
      : error ? <section className="jfr-state" role="alert"><h2>Chargement indisponible</h2><p>{error}</p><button className="jfr-button" onClick={reload}>Réessayer</button></section>
        : loading || !register ? <section className="jfr-state" role="status"><CalendarDays size={40} /><p>Chargement du calendrier de l’entreprise…</p></section>
          : <>
            {!country.code && <p className="jfr-notice" role="status">Le pays de l’entreprise n’est pas renseigné. Seuls ses jours créés sont affichés ; aucun calendrier pays n’est appliqué par défaut.</p>}
            {mutationError && !dialog && <p className="jfr-notice" role="alert">{mutationError}</p>}
            <div className="jfr-toolbar"><div className="jfr-tabs" role="group" aria-label="Origine des jours fériés">{['Tous', 'Pays', 'Entreprise'].map(value => <button type="button" key={value} aria-pressed={origin === value} onClick={() => { setOrigin(value); setPage(1) }}>{value}</button>)}</div>
              <label className="jfr-search"><Search size={18} /><input type="search" aria-label="Rechercher un jour, un mois" placeholder="Rechercher un jour, un mois…" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} /></label></div>
            <div className="jfr-layout"><main className="jfr-register">
              <div className="jfr-register-title"><h2>Registre annuel · {visible.length} jour{visible.length > 1 ? 's' : ''} férié{visible.length > 1 ? 's' : ''}</h2>
                {day && <button type="button" onClick={() => setDay(null)}>Retirer le filtre du {dateFR(day, { day: 'numeric', month: 'long' })} ×</button>}</div>
              {groups.length === 0 && <div className="jfr-empty"><CalendarDays size={32} /><h3>Aucun jour férié à afficher</h3><p>{search || day || origin !== 'Tous' ? 'Essayez un autre filtre ou une autre recherche.' : `Aucun jour enregistré pour ${year}. Les dates manquantes ne sont pas inventées.`}</p></div>}
              {groups.map(([key, holidays]) => <section className="jfr-month" key={key}><h3>{dateFR(`${key}-01`, { month: 'long', year: 'numeric' })}</h3>
                <ul>{holidays.map(row => <li className={`jfr-row${row.id === next?.id ? ' jfr-next-row' : ''}${!row.enabled ? ' jfr-row-disabled' : ''}`} key={`${row.origine}-${row.id}`}>
                  <time dateTime={row.date}>{dateFR(row.date, { day: '2-digit' })}<small>{dateFR(row.date, { month: 'short' }).replace('.', '')}</small></time>
                  <div className="jfr-row-name"><strong>{row.name}</strong><div><span className="jfr-badge" data-origin={row.origine}>{row.origine}</span><span>{!row.enabled ? 'Désactivé' : row.is_worked ? 'Travaillé' : 'Non travaillé'}</span>{row.is_recurring && <small>Chaque année</small>}</div></div>
                  <button type="button" className="jfr-switch" role="switch" aria-checked={row.origine === 'Pays' ? row.enabled : row.is_worked} disabled={busy || loading}
                    aria-label={row.origine === 'Pays' ? `Appliquer ${row.name}` : `Jour travaillé : ${row.name}`} title={row.origine === 'Pays' ? 'Appliquer ce jour à l’entreprise' : 'Basculer travaillé / non travaillé'} onClick={() => toggle(row)}><span /></button>
                  {row.origine === 'Entreprise' && <button type="button" className="jfr-icon" disabled={busy} onClick={() => openEditor(row)} aria-label={`Modifier ${row.name}`}><Pencil size={16} /></button>}
                </li>)}</ul></section>)}
              {pageCount > 1 && <nav className="jfr-pagination" aria-label="Pages du registre"><button type="button" className="jfr-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Précédent</button><span>Page {currentPage} sur {pageCount}</span><button type="button" className="jfr-button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Suivant</button></nav>}
              <p className="jfr-caption">Interrupteurs : Pays = jour appliqué · Entreprise = jour travaillé. Les jours désactivés ne sont pas pris en compte.</p>
            </main><aside className="jfr-summary" aria-label="Aperçu et sources">
              <section className="jfr-card"><h2>Aperçu {year}</h2><div className="jfr-calendar-nav"><button className="jfr-icon" aria-label="Mois précédent" onClick={() => setMonth(m => (m + 11) % 12)}><ChevronLeft size={16} /></button><strong>{dateFR(`${year}-${String(month + 1).padStart(2, '0')}-01`, { month: 'long' })}</strong><button className="jfr-icon" aria-label="Mois suivant" onClick={() => setMonth(m => (m + 1) % 12)}><ChevronRight size={16} /></button></div>
                <CalendrierMois year={year} month={month} rows={rows} day={day} onDay={date => setDay(d => d === date ? null : date)} />
                <p className="jfr-caption">Un repère sous la date indique un jour férié. Sélectionnez-le pour le retrouver.</p></section>
              <section className="jfr-card jfr-next"><h2>Prochain jour férié</h2>{next ? <><p className="jfr-next-date">{dateFR(next.date, { day: 'numeric', month: 'long' })}</p><strong>{next.name}</strong><p>{next.is_worked ? 'Travaillé' : 'Non travaillé'} · <span className="jfr-badge" data-origin={next.origine}>{next.origine}</span></p></> : <p>Aucun autre jour férié enregistré pour {year}.</p>}</section>
              <section><h2>Synthèse {year}</h2><div className="jfr-stats"><div><CalendarDays size={20} /><small>Jours appliqués</small><strong>{new Set(enabled.map(h => h.date)).size} jours</strong></div><div><Moon size={20} /><small>Non travaillés</small><strong>{new Set(enabled.filter(h => !h.is_worked).map(h => h.date)).size}</strong></div><div><Building2 size={20} /><small>Ajouts entreprise</small><strong>{rows.filter(h => h.origine === 'Entreprise').length}</strong></div></div></section>
              <section className="jfr-card"><h2>Règles & sources</h2><p>Fêtes de {countryName || 'votre pays'} et ajouts de {register.enterprise.name}. Aucun autre calendrier pays n’est affiché.</p><button type="button" className="jfr-link" onClick={() => setDialog('country')}>Voir la fiche et les sources <ArrowRight size={14} /></button></section>
            </aside></div>
          </>}
    {dialog === 'edit' && form && <JoursFeriesDialog title={editing ? 'Modifier le jour de l’entreprise' : 'Ajouter un jour à l’entreprise'} onClose={closeDialog} busy={busy}
      footer={<><button type="button" className="jfr-button" onClick={closeDialog} disabled={busy}>Annuler</button><button type="submit" form="jfr-form" className="jfr-button jfr-primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></>}>
      <form id="jfr-form" onSubmit={save}><fieldset disabled={busy}><p className="jfr-caption">Ce jour appartient uniquement à {register.enterprise.name}.</p>
        <label>Nom du jour<input required maxLength={160} autoComplete="off" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
        <label>Date<input type="date" required value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label>
        <label className="jfr-toggle-field">Chaque année<button type="button" role="switch" className="jfr-switch" aria-label="Chaque année" aria-checked={form.is_recurring} onClick={() => setForm({ ...form, is_recurring: !form.is_recurring })}><span /></button></label>
        <label className="jfr-toggle-field">Jour travaillé<button type="button" role="switch" className="jfr-switch" aria-label="Jour travaillé" aria-checked={form.is_worked} onClick={() => setForm({ ...form, is_worked: !form.is_worked })}><span /></button></label>
        <label>Majoration personnalisée (%)<input type="number" min="0" max="300" step="1" required value={form.overtime_rate} onChange={e => setForm({ ...form, overtime_rate: e.target.value })} /></label><p className="jfr-caption">Valeur de l’entreprise, pas un taux légal issu de la fiche pays.</p>
        {editing && <button type="button" className="jfr-link jfr-danger" onClick={() => setDialog('delete')}><Trash2 size={15} /> Supprimer ce jour</button>}
        {mutationError && <p role="alert">{mutationError}</p>}</fieldset></form>
    </JoursFeriesDialog>}
    {dialog === 'delete' && <JoursFeriesDialog title="Supprimer ce jour ?" onClose={closeDialog} busy={busy} footer={<><button className="jfr-button" disabled={busy} onClick={closeDialog}>Garder</button><button className="jfr-button jfr-destructive" disabled={busy} onClick={() => runMutation(() => HolidayService.deleteHoliday(editing.id, selection))}>{busy ? 'Suppression…' : 'Supprimer'}</button></>}><p>{editing.name} sera retiré du calendrier de {register.enterprise.name}. Cette action est définitive.</p>{mutationError && <p role="alert">{mutationError}</p>}</JoursFeriesDialog>}
    {dialog === 'country' && <JoursFeriesDialog title={`Fiche pays · ${countryName || 'Pays non renseigné'}`} onClose={closeDialog} busy={busy} footer={<><button className="jfr-button" onClick={closeDialog} disabled={busy}>Fermer</button>{isSuperAdmin && plan?.aCreer.length > 0 && <button className="jfr-button" disabled={busy} onClick={importModel}>{busy ? 'Import…' : `Compléter ${year} (${plan.aCreer.length})`}</button>}</>}>
      <p>Pays lié à {register.enterprise.name} : <strong>{countryName || 'non renseigné'}</strong>. Il se modifie dans la fiche de l’entreprise, pas ici.</p>
      {!country.fiche && <p>La fiche juridique de ce pays n’est pas disponible. Les jours déjà enregistrés pour ce pays restent visibles, sans les présenter comme juridiquement vérifiés.</p>}
      {country.fiche && !country.calendrier && <p>La fiche pays existe, mais ne contient pas de calendrier de jours fériés documenté.</p>}
      {country.calendrier && <><h3>Calendrier rattaché à la fiche</h3><p>{country.calendrier.source}</p><p className="jfr-caption">Référence du modèle existant ; ce raccordement ne constitue pas une nouvelle vérification du texte juridique.</p>
        {plan?.aCreer.length > 0 && <details><summary>{plan.aCreer.length} dates du modèle non enregistrées en {year}</summary><ul>{plan.aCreer.map(h => <li key={h.date}>{dateFR(h.date, { day: 'numeric', month: 'long' })} · {h.nom}</li>)}</ul><p>Le complément ajoute ces dates au calendrier du pays, partagé par ses entreprises. Les doublons de date sont évités.</p></details>}
        {country.calendrier.lunaires.length > 0 && <><h3>Dates à confirmer chaque année</h3><p>{country.calendrier.lunaires.map(h => h.nom).join(', ')} : dates annoncées officiellement, jamais calculées ici.</p></>}
      </>}
      {country.fiche?.sources?.length > 0 && <details><summary>Sources de la fiche pays</summary><ul>{country.fiche.sources.map(source => <li key={source.cle}>{source.reference} · {source.preuve}{source.url && <> · <a href={source.url} target="_blank" rel="noreferrer">Consulter</a></>}</li>)}</ul></details>}
      {mutationError && <p role="alert">{mutationError}</p>}
    </JoursFeriesDialog>}
  </>
}

export function CalendrierMois({ year, month, rows, day, onDay }) {
  const start = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return <div className="jfr-calendar"><div className="jfr-weekdays" aria-hidden="true">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i}>{d}</span>)}</div><div className="jfr-days">
    {Array.from({ length: start }, (_, i) => <span key={`space-${i}`} />)}
    {Array.from({ length }, (_, i) => {
      const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`
      const holidays = rows.filter(row => row.date === date)
      return <button type="button" key={date} disabled={!holidays.length} data-holiday={holidays.some(h => h.enabled)} aria-pressed={date === day}
        aria-label={`${dateFR(date, { day: 'numeric', month: 'long', year: 'numeric' })}${holidays.length ? ` : ${holidays.map(h => h.name).join(', ')}` : ''}`} onClick={() => onDay(date)}>{i + 1}</button>
    })}</div></div>
}
