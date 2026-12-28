import { createElement, useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, Plus, Clock, CheckCircle, X, Send, Trash2, AlertTriangle, Upload, Paperclip, File, Eye, ExternalLink, Download, ZoomIn, ZoomOut } from 'lucide-react'
import { db } from '../../lib/db'
import EmployeeAuthService from '../../services/employeeAuthService'
import HolidayService from '../../services/holidayService'
import EmployeeLayout from '../../components/EmployeeLayout'
import { signedPrivateDocumentUrl, supprimerDocumentPrive } from '../../services/privateDocumentStorage'
import LeaveBalanceService from '../../services/leaveBalanceService'
import toast from 'react-hot-toast'
import './EmployeeConges.css'

const MAX_FILE_SIZE = 5 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}
function getFileType(url) {
  if (!url) return null
  const ext = url.split('.').pop().toLowerCase().split('?')[0]
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'image'
  if (ext === 'pdf') return 'pdf'
  return 'other'
}
function getFileName(url) {
  const name = url.split('/').pop().split('?')[0]
  return name.match(/^\d+_(.+)$/)?.[1] || name
}
function formatDateShortUTC(dateStr) {
  return new Date(dateStr + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}
function countCalendarDays(startStr, endStr) {
  if (!startStr || !endStr) return 0
  const diff = Math.ceil((new Date(endStr) - new Date(startStr)) / (1000 * 60 * 60 * 24)) + 1
  return diff > 0 ? diff : 0
}

function Dialog({ title, onClose, busy = false, large = false, children }) {
  const dialogRef = useRef(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose }, [onClose])
  useEffect(() => {
    const before = document.activeElement
    dialogRef.current?.querySelector('button, input, select, textarea')?.focus()
    return () => { if (before && typeof before.focus === 'function') before.focus() }
  }, [])
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'Escape' && !busy) closeRef.current()
      if (event.key !== 'Tab') return
      const elements = [...dialogRef.current.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled)')].filter(el => !el.hidden && el.offsetParent !== null)
      if (!elements.length) return
      if (event.shiftKey && document.activeElement === elements[0]) { event.preventDefault(); elements[elements.length - 1].focus() }
      if (!event.shiftKey && document.activeElement === elements[elements.length - 1]) { event.preventDefault(); elements[0].focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy])
  return <div className="ec-voile" onClick={() => { if (!busy) onClose() }}><section ref={dialogRef} className={`ec-dialogue${large ? ' ec-dialogue--large' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={event => event.stopPropagation()}><header className="ec-dialogue-entete"><h2>{title}</h2><button type="button" className="ec-fermer" onClick={onClose} disabled={busy} aria-label="Fermer"><X size={19} /></button></header>{children}</section></div>
}

function UploadZone({ file, onFileSelect, onRemove, uploading }) {
  const inputRef = useRef(null)
  const [dragActive, setDragActive] = useState(false)
  const validate = f => {
    if (!ALLOWED_TYPES.includes(f.type)) { toast.error('Format non supporté. JPG, PNG, WebP ou PDF uniquement.'); return }
    if (f.size > MAX_FILE_SIZE) { toast.error('Fichier trop volumineux (max 5 Mo)'); return }
    onFileSelect(f)
  }
  const drop = event => { event.preventDefault(); setDragActive(false); if (!uploading && event.dataTransfer.files?.[0]) validate(event.dataTransfer.files[0]) }
  return <div className="ec-champ"><span>Justificatif (optionnel)</span>{file ? <div className="ec-fichier"><File size={18} /><span>{file.name}<small>{formatFileSize(file.size)}</small></span><button type="button" className="ec-fermer" aria-label="Retirer le justificatif" disabled={uploading} onClick={() => { onRemove(); if (inputRef.current) inputRef.current.value = '' }}><Trash2 size={16} /></button></div> : <div className={`ec-depot${dragActive ? ' ec-depot--actif' : ''}`} onDragOver={event => { event.preventDefault(); setDragActive(true) }} onDragLeave={() => setDragActive(false)} onDrop={drop}><Upload size={21} /><button type="button" className="ec-bouton" onClick={() => inputRef.current?.click()} disabled={uploading}>Choisir un fichier</button><span>Ou glissez un fichier · PDF, JPG, PNG, WebP · Max 5 Mo</span></div>}<input ref={inputRef} type="file" aria-label="Choisir un justificatif" accept=".jpg,.jpeg,.png,.webp,.pdf" hidden onChange={event => { if (event.target.files?.[0]) validate(event.target.files[0]); event.target.value = '' }} /></div>
}

function DocumentViewer({ url, onClose }) {
  const [zoom, setZoom] = useState(1)
  const [loadingDoc, setLoadingDoc] = useState(true)
  const [failed, setFailed] = useState(false)
  const fileType = getFileType(url)
  return <Dialog title="Justificatif" onClose={onClose} large><div className="ec-doc-outils">{fileType === 'image' && <><button type="button" className="ec-bouton" aria-label="Réduire le zoom" onClick={() => setZoom(z => Math.max(z - .25, .5))}><ZoomOut size={16} /></button><span>{Math.round(zoom * 100)} %</span><button type="button" className="ec-bouton" aria-label="Augmenter le zoom" onClick={() => setZoom(z => Math.min(z + .25, 3))}><ZoomIn size={16} /></button></>}<a className="ec-bouton" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Ouvrir</a><a className="ec-bouton" href={url} download><Download size={15} /> Télécharger</a></div><div className="ec-doc-apercu">{loadingDoc && fileType !== 'other' && !failed && <p role="status">Chargement…</p>}{failed && <p role="alert">Aperçu indisponible. Utilisez « Ouvrir » ou « Télécharger ».</p>}{fileType === 'image' && <img src={url} alt="Justificatif" style={{ transform: `scale(${zoom})`, display: loadingDoc || failed ? 'none' : 'block' }} onLoad={() => setLoadingDoc(false)} onError={() => { setFailed(true); setLoadingDoc(false) }} />}{fileType === 'pdf' && <iframe src={url} title="Justificatif PDF" onLoad={() => setLoadingDoc(false)} />}{fileType === 'other' && <p>Aperçu non disponible.</p>}</div><p className="ec-doc-nom">{getFileName(url)}</p></Dialog>
}

export default function EmployeeConges() {
  const [employee, setEmployee] = useState(null)
  const [leaveRequests, setLeaveRequests] = useState([])
  const [absences, setAbsences] = useState(null)
  const [absencesError, setAbsencesError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [requestsError, setRequestsError] = useState(false)
  const [balanceError, setBalanceError] = useState(false)
  const [holidaysError, setHolidaysError] = useState(false)
  const [holidaysLoading, setHolidaysLoading] = useState(true)
  const [rangeError, setRangeError] = useState(false)
  const [rangeLoading, setRangeLoading] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [filter, setFilter] = useState('all')

  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [requestToDelete, setRequestToDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const [viewingDocument, setViewingDocument] = useState(null)

  const [holidaysInRange, setHolidaysInRange] = useState([])
  const [companyHolidays, setCompanyHolidays] = useState([])
  const [showHolidaysPanel, setShowHolidaysPanel] = useState(false)
  const [leaveBalance, setLeaveBalance] = useState(null)
  const [loadingLeaveBalance, setLoadingLeaveBalance] = useState(false)

  const [formData, setFormData] = useState({
    leave_type: 'conge_paye',
    start_date: '',
    end_date: '',
    reason: '',
    document_file: null,
  })

  const navigate = useNavigate()

  const leaveTypes = [
    { value: 'conge_paye', label: 'Congé payé', emoji: '🏖️' },
    { value: 'conge_maladie', label: 'Congé maladie', emoji: '🏥' },
    { value: 'conge_familial', label: 'Congé familial', emoji: '👨‍👩‍👧' },
    { value: 'conge_sans_solde', label: 'Congé sans solde', emoji: '📋' },
    { value: 'permission', label: 'Permission', emoji: '🎫' },
    { value: 'autre', label: 'Autre', emoji: '📝' },
  ]

  const statusConfig = { en_attente: 'En attente', approuve: 'Approuvée', refuse: 'Refusée' }

  useEffect(() => {
    const emp = EmployeeAuthService.getEmployee()
    if (!emp) { navigate('/employee/login'); return }
    if (!emp.features?.conges) { navigate('/employee/dashboard'); return }
    setEmployee(emp)
    loadLeaveRequests(emp)
    loadMesAbsences()
    loadLeaveBalance(emp)
  }, [navigate])

  useEffect(() => {
    if (!employee) return undefined
    let active = true
    const loadHolidays = async () => {
      try {
        const holidays = await HolidayService.getHolidaysForEnterprise(employee.enterprise_id, new Date().getFullYear(), { strict: true })
        if (active) { setCompanyHolidays(holidays.filter(h => !h.is_worked)); setHolidaysError(false) }
      } catch (err) {
        console.error('Erreur jours fériés:', err)
        if (active) setHolidaysError(true)
      } finally {
        if (active) setHolidaysLoading(false)
      }
    }
    loadHolidays()
    return () => { active = false }
  }, [employee])

  useEffect(() => {
    if (!formData.start_date || !formData.end_date || !employee) {
      setHolidaysInRange([]); setRangeError(false); setRangeLoading(false)
      return undefined
    }
    let active = true
    setRangeLoading(true); setRangeError(false)
    const loadRangeHolidays = async () => {
      try {
        const holidays = await HolidayService.getHolidaysForRange(employee.enterprise_id, formData.start_date, formData.end_date, { strict: true })
        if (active) setHolidaysInRange(holidays.filter(h => !h.is_worked))
      } catch (err) {
        console.error('Erreur jours fériés de la période:', err)
        if (active) { setHolidaysInRange([]); setRangeError(true) }
      } finally {
        if (active) setRangeLoading(false)
      }
    }
    loadRangeHolidays()
    return () => { active = false }
  }, [formData.start_date, formData.end_date, employee])

  const loadLeaveBalance = async (emp) => {
    if (!emp?.id) return
    try {
      setLoadingLeaveBalance(true)
      setBalanceError(false)
      const year = new Date().getFullYear()

      // ✅ CHANGEMENT : Toujours recalculer pour avoir les données à jour
      const balance = await LeaveBalanceService.calculateBalance(emp.id, year, { employeeReadOnly: true })

      setLeaveBalance(balance)
    } catch (err) {
      setBalanceError(true)
      setLeaveBalance(null)
      console.error('Erreur chargement solde congés:', err)
      toast.error('Impossible de charger votre solde de congés')
    }
    setLoadingLeaveBalance(false)
  }

  const loadMesAbsences = async () => {
    setAbsences(null)
    setAbsencesError(false)
    try {
      const { data, error } = await db().rpc('encheck_mes_absences')
      if (error) throw error
      setAbsences(data || [])
    } catch {
      setAbsencesError(true)
    }
  }

  const loadLeaveRequests = async (emp) => {
    setLoading(true)
    setRequestsError(false)
    try {
      const { data, error } = await db()
        .from('leave_requests')
        .select('*')
        .eq('employee_id', emp.id)
        .order('created_at', { ascending: false })

      if (error) throw error
      setLeaveRequests(data || [])
    } catch (err) {
      setRequestsError(true)
      console.error('Erreur chargement congés:', err)
      toast.error('Erreur de chargement')
    }
    setLoading(false)
  }

  const uploadDocument = async (file) => {
    const { data: sessionData } = await db().auth.getSession()
    if (!sessionData?.session) {
      throw new Error('Pour envoyer un justificatif privé, votre compte employé doit être activé avec une connexion sécurisée. Contactez votre administration.')
    }
    const ext = file.name.split('.').pop().toLowerCase()
    const fileName = `leave_requests/${employee.id}/${crypto.randomUUID()}.${ext}`
    const { error } = await db().storage
      .from('documents')
      .upload(fileName, file, { contentType: file.type })
    if (error) throw error
    return fileName
  }

  const deleteDocument = async (reference) => {
    if (!reference) return
    await supprimerDocumentPrive(reference, 'documents')
  }

 const handleSubmit = async () => {
  if (!formData.start_date || !formData.end_date) {
    toast.error('Veuillez sélectionner les dates')
    return
  }
  if (new Date(formData.end_date) < new Date(formData.start_date)) {
    toast.error('La date de fin doit être après la date de début')
    return
  }

  setSubmitting(true)
  setUploading(!!formData.document_file)

  try {
    let documentUrl = null

    if (formData.document_file) {
      try {
        documentUrl = await uploadDocument(formData.document_file)
      } catch (uploadErr) {
        console.error('Erreur upload:', uploadErr)
        toast.error(uploadErr.message || 'Erreur lors de l\'upload du justificatif')
        setSubmitting(false)
        setUploading(false)
        return
      }
    }

    // ✅ ÉTAPE 1 : Insérer la demande de congé
    const { data: leaveRequest, error: leaveError } = await db()
      .from('leave_requests')
      .insert({
        employee_id: employee.id,
        enterprise_id: employee.enterprise_id,
        leave_type: formData.leave_type,
        start_date: formData.start_date,
        end_date: formData.end_date,
        reason: formData.reason || null,
        document_url: documentUrl,
        status: 'en_attente',
      })
      .select()
      .single()

    if (leaveError) {
      if (documentUrl) await deleteDocument(documentUrl)
      throw leaveError
    }

    // ✅ ÉTAPE 2 : Créer la notification pour les admins
    try {
      const leaveTypeLabel = leaveTypes.find(t => t.value === formData.leave_type)?.label || 'Congé'
      const days = countCalendarDays(formData.start_date, formData.end_date)
      
      await db()
        .from('notifications')
        .insert({
          enterprise_id: employee.enterprise_id,
          user_type: 'admin',
          type: 'leave_request',
          title: 'Nouvelle demande de congé',
          message: `${employee.first_name} ${employee.last_name} a demandé un ${leaveTypeLabel} de ${days} jour${days > 1 ? 's' : ''}`,
          priority: 'medium',
          related_id: leaveRequest.id,
          related_type: 'leave_request',
          data: {
            employee_id: employee.id,
            employee_name: `${employee.first_name} ${employee.last_name}`,
            leave_type: formData.leave_type,
            start_date: formData.start_date,
            end_date: formData.end_date,
            days: days,
            has_document: !!documentUrl
          }
        })
    } catch (notifError) {
      console.error('Erreur création notification:', notifError)
      // ⚠️ On ne bloque pas la demande si la notification échoue
    }

    toast.success('Demande de congé envoyée !')
    setShowModal(false)
    setFormData({
      leave_type: 'conge_paye',
      start_date: '',
      end_date: '',
      reason: '',
      document_file: null,
    })
    setHolidaysInRange([])

    await loadLeaveRequests(employee)
    await loadLeaveBalance(employee)

  } catch (err) {
    console.error('Erreur soumission:', err)
    toast.error('Erreur lors de l\'envoi')
  }

  setSubmitting(false)
  setUploading(false)
}

  const voirJustificatif = async (reference) => {
    try {
      setViewingDocument(await signedPrivateDocumentUrl(reference))
    } catch (error) {
      toast.error(error.message)
    }
  }

  const confirmDelete = (request) => {
    setRequestToDelete(request)
    setShowDeleteModal(true)
  }

  const handleDelete = async () => {
    if (!requestToDelete) return
    setDeleting(true)

    try {
      if (requestToDelete.document_url) {
        await deleteDocument(requestToDelete.document_url)
      }

      const { error } = await db()
        .from('leave_requests')
        .delete()
        .eq('id', requestToDelete.id)
        .eq('employee_id', employee.id)

      if (error) throw error

      toast.success('Demande annulée')
      setShowDeleteModal(false)
      setRequestToDelete(null)

      // ✅ NOUVEAU : Recalculer automatiquement après suppression
      await loadLeaveRequests(employee)
      await loadLeaveBalance(employee)

    } catch (err) {
      console.error('Erreur suppression:', err)
      toast.error('Erreur lors de l\'annulation')
    }
    setDeleting(false)
  }

  const calculateWorkingDays = () => {
    if (!formData.start_date || !formData.end_date) return 0
    const holidaySet = HolidayService.buildHolidaySet(holidaysInRange)
    return HolidayService.countWorkingDays(
      formData.start_date,
      formData.end_date,
      holidaySet,
      true
    )
  }

  const calculateCalendarDuration = () => {
    return countCalendarDays(formData.start_date, formData.end_date)
  }

  const upcomingCompanyHolidays = companyHolidays
    .filter(h => h.date >= new Date().toISOString().split('T')[0])
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 8)

  const filteredRequests = leaveRequests.filter(req => {
    if (filter === 'all') return true
    return req.status === filter
  })

  const countByStatus = {
    all: leaveRequests.length,
    en_attente: leaveRequests.filter(r => r.status === 'en_attente').length,
    approuve: leaveRequests.filter(r => r.status === 'approuve').length,
    refuse: leaveRequests.filter(r => r.status === 'refuse').length,
  }

  if (!employee) return null

  const balances = [
    { key: 'total_acquired', label: 'Jours acquis', Icon: CalendarDays },
    { key: 'total_taken', label: 'Jours pris', Icon: CheckCircle },
    { key: 'total_pending', label: 'En attente', Icon: Clock },
    { key: 'balance', label: 'Solde restant', Icon: CalendarDays },
  ]
  const valueBalance = key => loadingLeaveBalance ? 'Chargement…' : balanceError || leaveBalance?.[key] == null ? 'Indisponible' : `${leaveBalance[key]} j`

  return <EmployeeLayout tableau employeeTableau={employee}>
    <div className="ec-page">
      <header className="ec-entete"><div className="ec-entete-papier"><div><p className="ec-surtitre">Espace employé</p><h1>Mes congés</h1><p>Gérez vos demandes de congés</p></div><div className="ec-entete-actions"><button type="button" className="ec-bouton" onClick={() => setShowHolidaysPanel(s => !s)} aria-expanded={showHolidaysPanel} aria-controls="ec-feries"><CalendarDays size={16} /> Jours fériés {companyHolidays.length > 0 && <span>({companyHolidays.length})</span>}</button><button type="button" className="ec-bouton ec-bouton--principal" onClick={() => setShowModal(true)}><Plus size={16} /> Nouvelle demande</button></div></div></header>
      <section className="ec-soldes" aria-label="Solde des congés">{balances.map(({ key, label, Icon }) => <div key={key} className="ec-solde">{createElement(Icon, { size: 20, 'aria-hidden': true })}<div><h2>{label}</h2><strong>{valueBalance(key)}</strong>{key === 'total_pending' && leaveBalance?.pending_calendar_days > 0 && leaveBalance.pending_calendar_days !== leaveBalance.total_pending && <small>{leaveBalance.pending_calendar_days} j calendaires</small>}</div></div>)}</section>
      {balanceError ? <p className="ec-erreur" role="alert">Impossible de charger votre solde de congés.</p> : leaveBalance && <p className="ec-information">Vos droits sont calculés automatiquement à partir de la configuration de votre entreprise{leaveBalance.calculation_details?.leave_days_per_month ? ` (${leaveBalance.calculation_details.leave_days_per_month} jour(s) acquis par mois)` : ''}.</p>}
      {showHolidaysPanel && <section id="ec-feries" className="ec-panneau"><h2>Jours fériés de votre entreprise</h2><p>Les jours fériés non travaillés sont exclus du décompte de vos congés.</p>{holidaysLoading ? <p role="status">Chargement des jours fériés…</p> : holidaysError ? <p role="alert">Impossible de charger les jours fériés.</p> : upcomingCompanyHolidays.length === 0 ? <p>Aucun jour férié à venir enregistré</p> : <ul className="ec-feries">{upcomingCompanyHolidays.map(holiday => <li key={holiday.id}><CalendarDays size={17} /><span><strong>{holiday.name}</strong><small>{formatDateShortUTC(holiday.date)}</small></span><span>Férié</span></li>)}</ul>}</section>}
      <section className="ec-demandes" aria-labelledby="ec-absences-titre">
        <h2 id="ec-absences-titre">Mes absences</h2>
        {absencesError ? <div className="ec-etat" role="alert">Impossible de charger vos absences. <button type="button" className="ec-bouton" onClick={loadMesAbsences}>Réessayer les absences</button></div> : absences === null ? <p role="status">Chargement des absences…</p> : absences.length === 0 ? <p>Aucune absence enregistrée.</p> : <div className="ec-liste">{absences.map(a => <article className="ec-carte" key={a.id}><div className="ec-corps"><h3>{({ maladie: 'Maladie ou arrêt de travail', conge: 'Congé', maternite: 'Maternité / paternité', formation: 'Formation', autre: 'Autre absence' })[a.reason] || a.reason}</h3><p>Du {formatDateShortUTC(a.start_date)} au {formatDateShortUTC(a.end_date)}</p><span className={`ec-statut ec-statut--${a.status}`}>{statusConfig[a.status] || a.status}</span></div></article>)}</div>}
      </section>
      <section className="ec-demandes" aria-labelledby="ec-demandes-titre"><h2 id="ec-demandes-titre">Mes demandes</h2><div className="ec-filtres" role="group" aria-label="Filtrer par statut">{[{key:'all',label:'Toutes'},{key:'en_attente',label:'En attente'},{key:'approuve',label:'Approuvées'},{key:'refuse',label:'Refusées'}].map(f => <button type="button" key={f.key} className={`ec-filtre${filter === f.key ? ' ec-filtre--actif' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}{!loading && !requestsError && countByStatus[f.key] > 0 && <span> {countByStatus[f.key]}</span>}</button>)}</div>
      {loading ? <div className="ec-etat" role="status">Chargement des demandes…</div> : requestsError ? <div className="ec-etat" role="alert"><p>Impossible de charger vos demandes de congé.</p><button type="button" className="ec-bouton" onClick={() => loadLeaveRequests(employee)}>Réessayer</button></div> : filteredRequests.length === 0 ? <div className="ec-etat"><CalendarDays size={30} aria-hidden="true" /><h3>Aucune demande</h3><p>{filter !== 'all' ? 'Aucune demande avec ce statut' : 'Vous n’avez pas encore soumis de demande de congé'}</p>{filter === 'all' && <button type="button" className="ec-bouton" onClick={() => setShowModal(true)}><Plus size={16} /> Faire une demande</button>}</div> : <div className="ec-liste">{filteredRequests.map(request => {
        const isPending = request.status === 'en_attente'
        const type = leaveTypes.find(t => t.value === request.leave_type)
        const days = countCalendarDays(request.start_date, request.end_date)
        return <article key={request.id} className="ec-carte"><div className="ec-meta"><span className={`ec-statut ec-statut--${request.status}`}>{statusConfig[request.status] || request.status}</span><p><CalendarDays size={15} /> Type : <strong>{type?.label || request.leave_type}</strong></p><p><CalendarDays size={15} /> Du : {formatDateShortUTC(request.start_date)} au {formatDateShortUTC(request.end_date)}</p><p><Clock size={15} /> Durée : {days} jour{days > 1 ? 's' : ''} calendaire{days > 1 ? 's' : ''}</p></div><div className="ec-corps"><h3>{type?.label || request.leave_type}</h3>{request.reason && <p><strong>Motif : </strong>{request.reason}</p>}{request.review_comment && !isPending && <div className="ec-reponse"><strong>Réponse de l’administrateur :</strong><p>{request.review_comment}</p></div>}{isPending && <p className="ec-attente"><Clock size={14} /> En attente de validation par votre administrateur</p>}<small>Soumise le {new Date(request.created_at).toLocaleDateString('fr-FR', { day:'numeric', month:'long', year:'numeric' })}</small></div>{(request.document_url || isPending) && <div className="ec-actions">{request.document_url && <button type="button" className="ec-bouton" onClick={() => voirJustificatif(request.document_url)}><Eye size={15} /> Voir le justificatif</button>}{isPending && <button type="button" className="ec-bouton" onClick={() => confirmDelete(request)}><Trash2 size={15} /> Annuler la demande</button>}</div>}</article>
      })}</div>}</section>
    </div>
    {showModal && <Dialog title="Nouvelle demande" onClose={() => setShowModal(false)} busy={submitting}><form className="ec-formulaire" onSubmit={event => { event.preventDefault(); handleSubmit() }}>
      <label className="ec-champ"><span>Type de congé</span><select value={formData.leave_type} onChange={e => setFormData({ ...formData, leave_type: e.target.value })} disabled={submitting}>{leaveTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
      <div className="ec-dates"><label className="ec-champ"><span>Date de début</span><input type="date" value={formData.start_date} onChange={e => setFormData({ ...formData, start_date: e.target.value })} min={new Date().toISOString().split('T')[0]} disabled={submitting} required /></label><label className="ec-champ"><span>Date de fin</span><input type="date" value={formData.end_date} onChange={e => setFormData({ ...formData, end_date: e.target.value })} min={formData.start_date || new Date().toISOString().split('T')[0]} disabled={submitting} required /></label></div>
      {calculateCalendarDuration() > 0 && <div className="ec-apercu"><p>Durée calendaire : <strong>{calculateCalendarDuration()} jour{calculateCalendarDuration() > 1 ? 's' : ''}</strong></p>{rangeLoading ? <p role="status">Chargement des jours fériés…</p> : rangeError ? <p role="alert">Décompte des jours ouvrés indisponible : jours fériés non chargés.</p> : <>{calculateWorkingDays() !== calculateCalendarDuration() && <p>{calculateWorkingDays()} jours ouvrés décomptés (week-ends et fériés exclus)</p>}{holidaysInRange.length > 0 && <div><p>Jours fériés de votre entreprise dans cette période :</p><ul>{holidaysInRange.map(h => <li key={h.id}>{h.name} ({formatDateShortUTC(h.date)})</li>)}</ul></div>}</>}</div>}
      <label className="ec-champ"><span>Motif (optionnel)</span><textarea value={formData.reason} onChange={e => setFormData({ ...formData, reason: e.target.value })} placeholder="Décrivez la raison de votre demande…" rows={3} disabled={submitting} /></label>
      <UploadZone file={formData.document_file} onFileSelect={f => setFormData({ ...formData, document_file: f })} onRemove={() => setFormData({ ...formData, document_file: null })} uploading={submitting} />
      {uploading && <p role="status">Envoi du justificatif en cours…</p>}
      <div className="ec-dialogue-actions"><button type="button" className="ec-bouton" onClick={() => setShowModal(false)} disabled={submitting}>Annuler</button><button type="submit" className="ec-bouton ec-bouton--principal" disabled={submitting || !formData.start_date || !formData.end_date}><Send size={16} /> {submitting ? 'Envoi…' : 'Envoyer la demande'}</button></div>
    </form></Dialog>}
    {showDeleteModal && requestToDelete && <Dialog title="Annuler cette demande ?" onClose={() => { setShowDeleteModal(false); setRequestToDelete(null) }} busy={deleting}><div className="ec-formulaire"><div className="ec-apercu"><strong>{leaveTypes.find(t => t.value === requestToDelete.leave_type)?.label || requestToDelete.leave_type}</strong><p>{formatDateShortUTC(requestToDelete.start_date)} → {formatDateShortUTC(requestToDelete.end_date)}</p>{requestToDelete.document_url && <p><Paperclip size={14} /> Le justificatif joint sera aussi supprimé</p>}</div><p><AlertTriangle size={16} /> Votre demande sera définitivement supprimée. Cette action est irréversible.</p><div className="ec-dialogue-actions"><button type="button" className="ec-bouton" onClick={() => { setShowDeleteModal(false); setRequestToDelete(null) }} disabled={deleting}>Garder</button><button type="button" className="ec-bouton ec-bouton--danger" onClick={handleDelete} disabled={deleting}><Trash2 size={15} /> {deleting ? 'Annulation…' : 'Annuler la demande'}</button></div></div></Dialog>}
    {viewingDocument && <DocumentViewer url={viewingDocument} onClose={() => setViewingDocument(null)} />}
  </EmployeeLayout>
}
