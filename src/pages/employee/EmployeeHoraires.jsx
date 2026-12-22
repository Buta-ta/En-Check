// src/pages/employee/EmployeeHoraires.jsx
// ═══════════════════════════════════════════════════════════
// 📅 MES HORAIRES - ESPACE EMPLOYÉ
// Avec demande de modification d'horaires / planning
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Calendar,
  Clock,
  Coffee,
  Sun,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Shield,
  AlertCircle,
  CalendarDays,
  Briefcase,
  Timer,
  Plus,
  X,
  Send,
  RefreshCw,
  MessageSquare
} from 'lucide-react'
import { db } from '../../lib/db'
import EmployeeAuthService from '../../services/employeeAuthService'
import HolidayService from '../../services/holidayService'
import { chargerPlanningPublieEmploye } from '../../services/planningPublicationSemaine'
import EmployeeLayout from '../../components/EmployeeLayout'
import toast from 'react-hot-toast'
import './EmployeeHoraires.css'

function getDaysInMonth(year, month) {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
}

function formatDateLongUTC(dateStr) {
  return new Date(dateStr + 'T12:00:00Z').toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function formatDateShortUTC(dateStr) {
  return new Date(dateStr + 'T12:00:00Z').toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
}

function datePourCalendrier(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

const joursSemaine = [
  { id: 1, nom: 'Lundi', court: 'Lun' },
  { id: 2, nom: 'Mardi', court: 'Mar' },
  { id: 3, nom: 'Mercredi', court: 'Mer' },
  { id: 4, nom: 'Jeudi', court: 'Jeu' },
  { id: 5, nom: 'Vendredi', court: 'Ven' },
  { id: 6, nom: 'Samedi', court: 'Sam' },
  { id: 7, nom: 'Dimanche', court: 'Dim' },
]

function planJourneeAffichee({ date, planningDay, publication, schedule, workSchedule, holiday }) {
  const joursHabituels = !schedule ? [] : schedule.use_custom_hours
    ? (schedule.custom_work_days || [])
    : (workSchedule?.work_days || [])
  const travailleHabituellement = joursHabituels.includes(planningDay)
  const horaireHabituel = schedule?.use_custom_hours
    ? {
        debut: schedule.custom_start_time?.slice(0, 5) || null,
        fin: schedule.custom_end_time?.slice(0, 5) || null,
        pause: schedule.custom_has_break === true,
        pause_debut: schedule.custom_break_start?.slice(0, 5) || null,
        pause_fin: schedule.custom_break_end?.slice(0, 5) || null,
      }
    : {
        debut: workSchedule?.start_time?.slice(0, 5) || null,
        fin: workSchedule?.end_time?.slice(0, 5) || null,
        pause: workSchedule?.has_break === true,
        pause_debut: workSchedule?.break_start?.slice(0, 5) || null,
        pause_fin: workSchedule?.break_end?.slice(0, 5) || null,
      }

  if (!publication) {
    return {
      date, planningDay, etat: travailleHabituellement ? 'travail' : 'repos',
      isWorkDay: travailleHabituellement, published: false,
      ...horaireHabituel, holiday,
      isHoliday: Boolean(holiday),
      titre: travailleHabituellement ? (workSchedule?.name || 'Horaire') : 'Repos',
    }
  }

  const holidayName = publication.ferie || holiday?.name || null
  const titre = publication.titre || ({
    travail: 'Horaire', repos: 'Repos', absence: 'Absence', conge: 'Congé',
    ferie: holidayName || 'Jour férié', pause: 'Pause', sans_horaire: 'Aucun horaire publié',
  })[publication.etat]
  return {
    ...publication,
    date,
    planningDay,
    published: true,
    isWorkDay: publication.etat === 'travail',
    isHoliday: publication.etat === 'ferie' || Boolean(holidayName),
    holiday: holiday || (holidayName ? { name: holidayName } : null),
    titre,
  }
}

export default function EmployeeHoraires() {
  const [employee, setEmployee] = useState(null)
  const [schedule, setSchedule] = useState(null)
  const [workSchedule, setWorkSchedule] = useState(null)
  const [availableSchedules, setAvailableSchedules] = useState([])
  const [loading, setLoading] = useState(true)
  const [publishedDays, setPublishedDays] = useState({})
  const [publishedStatus, setPublishedStatus] = useState('chargement')
  const publicationReadSequence = useRef(0)

  const [calendarDate, setCalendarDate] = useState(new Date())
  const [viewMode, setViewMode] = useState('calendar')
  const [selectedCalendarDay, setSelectedCalendarDay] = useState(null)

  const [companyHolidays, setCompanyHolidays] = useState([])
  const [holidaySet, setHolidaySet] = useState(new Set())
  const [holidayMap, setHolidayMap] = useState(new Map())

  const [changeRequests, setChangeRequests] = useState([])
  const [showRequestModal, setShowRequestModal] = useState(false)
  const requestModalRef = useRef(null)
  const [submittingRequest, setSubmittingRequest] = useState(false)

  const [requestForm, setRequestForm] = useState({
    requested_schedule_id: '',
    use_custom_hours: false,
    requested_start_time: '08:00',
    requested_end_time: '17:00',
    requested_break_start: '12:00',
    requested_break_end: '13:00',
    requested_has_break: true,
    requested_work_days: [1, 2, 3, 4, 5],
    reason: '',
  })

  const navigate = useNavigate()

  useEffect(() => {
    const emp = EmployeeAuthService.getEmployee()
    if (!emp) { navigate('/employee/login'); return }
    if (!emp.features?.planning) { navigate('/employee/dashboard'); return }
    setEmployee(emp)
    loadInitialData(emp)
  }, [navigate])

  useEffect(() => {
    if (!showRequestModal) return undefined
    const previousFocus = document.activeElement
    requestModalRef.current?.querySelector('button')?.focus()
    return () => previousFocus?.focus?.()
  }, [showRequestModal])

  const handleModalKeyDown = (event) => {
    if (event.key === 'Escape' && !submittingRequest) {
      event.preventDefault()
      setShowRequestModal(false)
      return
    }
    if (event.key !== 'Tab') return
    const controls = [...(requestModalRef.current?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])') || [])]
    if (!controls.length) return
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  const loadInitialData = async (emp) => {
    setLoading(true)
    try {
      await Promise.all([
        loadSchedule(emp),
        loadAvailableSchedules(emp),
        loadChangeRequests(emp),
      ])
    } catch (err) {
      console.error(err)
      toast.error('Erreur de chargement')
    }
    setLoading(false)
  }

  const loadSchedule = async (emp) => {
    try {
      const { data: empSchedule } = await db()
        .from('employee_schedules')
        .select('*, work_schedules(*)')
        .eq('employee_id', emp.id)
        .maybeSingle()

      setSchedule(empSchedule)

      if (empSchedule?.schedule_id && !empSchedule.use_custom_hours) {
        setWorkSchedule(empSchedule.work_schedules)
      } else {
        setWorkSchedule(null)
      }
    } catch (err) {
      console.error('Erreur chargement horaires:', err)
      throw err
    }
  }

  const loadAvailableSchedules = async (emp) => {
    const { data, error } = await db()
      .from('work_schedules')
      .select('id, name, start_time, end_time, break_start, break_end, has_break, work_days, late_tolerance_minutes, is_default')
      .eq('enterprise_id', emp.enterprise_id)
      .eq('is_active', true)
      .order('is_default', { ascending: false })

    if (error) throw error
    setAvailableSchedules(data || [])
  }

  const loadChangeRequests = async (emp) => {
    const { data, error } = await db()
      .from('schedule_change_requests')
      .select('*')
      .eq('employee_id', emp.id)
      .order('created_at', { ascending: false })

    if (error) throw error
    setChangeRequests(data || [])
  }

  const loadHolidays = useCallback(async (emp) => {
    try {
      const year = calendarDate.getFullYear()
      const holidays = await HolidayService.getHolidaysForEnterprise(emp.enterprise_id, year)
      const activeHolidays = holidays.filter(h => !h.is_worked)
      setCompanyHolidays(activeHolidays)
      setHolidaySet(HolidayService.buildHolidaySet(activeHolidays))
      setHolidayMap(HolidayService.buildHolidayMap(activeHolidays))
    } catch (err) {
      console.error('Erreur chargement jours fériés:', err)
    }
  }, [calendarDate])

  const loadPublishedSchedule = useCallback(async () => {
    const sequence = ++publicationReadSequence.current
    if (employee?.method !== 'supabase') {
      setPublishedDays({})
      setPublishedStatus('session_requise')
      return
    }
    const year = calendarDate.getFullYear()
    const month = calendarDate.getMonth()
    const first = new Date(Date.UTC(year, month, 1))
    const last = new Date(Date.UTC(year, month + 1, 0))
    first.setUTCDate(first.getUTCDate() - 6)
    last.setUTCDate(last.getUTCDate() + 6)
    const debut = datePourCalendrier(first)
    const fin = datePourCalendrier(last)
    setPublishedStatus('chargement')
    try {
      const result = await chargerPlanningPublieEmploye(db(), debut, fin)
      if (sequence !== publicationReadSequence.current) return
      setPublishedDays(result)
      setPublishedStatus('disponible')
    } catch (err) {
      if (sequence !== publicationReadSequence.current) return
      console.error('Erreur chargement du planning publié:', err)
      setPublishedDays({})
      setPublishedStatus('indisponible')
    }
  }, [calendarDate, employee])

  useEffect(() => {
    if (!employee) return undefined
    loadHolidays(employee)
    loadPublishedSchedule()
    const actualiserPublication = () => {
      if (document.visibilityState !== 'hidden') loadPublishedSchedule()
    }
    window.addEventListener('focus', actualiserPublication)
    window.addEventListener('encheck:planning-publication-change', actualiserPublication)
    const timer = window.setInterval(actualiserPublication, 60000)
    return () => {
      window.removeEventListener('focus', actualiserPublication)
      window.removeEventListener('encheck:planning-publication-change', actualiserPublication)
      window.clearInterval(timer)
    }
  }, [employee, loadHolidays, loadPublishedSchedule])

  const getWorkDays = () => {
    if (!schedule) return []
    if (schedule.use_custom_hours) return schedule.custom_work_days || []
    if (workSchedule?.work_days) return workSchedule.work_days
    return []
  }

  const getStartTime = () => {
    if (!schedule) return '--:--'
    if (schedule.use_custom_hours) return schedule.custom_start_time?.slice(0, 5) || '--:--'
    return workSchedule?.start_time?.slice(0, 5) || '--:--'
  }

  const getEndTime = () => {
    if (!schedule) return '--:--'
    if (schedule.use_custom_hours) return schedule.custom_end_time?.slice(0, 5) || '--:--'
    return workSchedule?.end_time?.slice(0, 5) || '--:--'
  }

  const hasBreak = () => {
    if (!schedule) return false
    if (schedule.use_custom_hours) return schedule.custom_has_break
    return workSchedule?.has_break
  }

  const getBreakStart = () => {
    if (!schedule) return '--:--'
    if (schedule.use_custom_hours) return schedule.custom_break_start?.slice(0, 5) || '--:--'
    return workSchedule?.break_start?.slice(0, 5) || '--:--'
  }

  const getBreakEnd = () => {
    if (!schedule) return '--:--'
    if (schedule.use_custom_hours) return schedule.custom_break_end?.slice(0, 5) || '--:--'
    return workSchedule?.break_end?.slice(0, 5) || '--:--'
  }

  const getLateTolerance = () => {
    if (!schedule) return 0
    if (schedule.use_custom_hours) return schedule.custom_late_tolerance_minutes || 15
    return workSchedule?.late_tolerance_minutes || 15
  }

  const getScheduleTypeLabel = () => {
    if (!schedule) return 'Aucun planning'
    return schedule.use_custom_hours ? 'Horaires personnalisés' : (workSchedule?.name || 'Planning standard')
  }

  const getScheduleTypeSubtitle = () => {
    if (!schedule) return 'Non défini'
    return schedule.use_custom_hours ? 'Planning spécifique à votre profil' : 'Planning général de l’entreprise'
  }

  const todayStr = new Date().toISOString().split('T')[0]

  const upcomingHolidays = companyHolidays
    .filter(h => h.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6)

  const hasPublishedSchedules = Object.keys(publishedDays).length > 0

  const monthlyCalendar = useMemo(() => {
    const year = calendarDate.getFullYear()
    const month = calendarDate.getMonth()
    const daysInMonth = getDaysInMonth(year, month)
    const firstDayUTC = new Date(Date.UTC(year, month, 1)).getUTCDay()
    const offset = firstDayUTC === 0 ? 6 : firstDayUTC - 1
    const cells = []

    for (let i = 0; i < offset; i++) cells.push({ empty: true, key: `empty-${i}` })

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const jsDay = new Date(dateStr + 'T12:00:00Z').getUTCDay()
      const planningDay = jsDay === 0 ? 7 : jsDay
      const holiday = holidayMap.get(dateStr) || null
      const plan = planJourneeAffichee({
        date: dateStr, planningDay, publication: publishedDays[dateStr], schedule, workSchedule, holiday,
      })
      cells.push({
        ...plan,
        empty: false,
        key: dateStr,
        day: d,
        isToday: dateStr === todayStr,
        isHoliday: plan.isHoliday || holidaySet.has(dateStr),
      })
    }

    return cells
  }, [calendarDate, schedule, workSchedule, holidaySet, holidayMap, publishedDays, todayStr])

  const weeklyCalendar = useMemo(() => {
    const monday = new Date(Date.UTC(calendarDate.getFullYear(), calendarDate.getMonth(), calendarDate.getDate()))
    const offset = (monday.getUTCDay() + 6) % 7
    monday.setUTCDate(monday.getUTCDate() - offset)
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday)
      date.setUTCDate(monday.getUTCDate() + index)
      const dateStr = datePourCalendrier(date)
      const jsDay = date.getUTCDay()
      const planningDay = jsDay === 0 ? 7 : jsDay
      const holiday = holidayMap.get(dateStr) || null
      const plan = planJourneeAffichee({
        date: dateStr, planningDay, publication: publishedDays[dateStr], schedule, workSchedule, holiday,
      })
      return {
        ...plan,
        day: date.getUTCDate(),
        dayName: joursSemaine[planningDay - 1].nom,
        isToday: dateStr === todayStr,
        isHoliday: plan.isHoliday || holidaySet.has(dateStr),
      }
    })
  }, [calendarDate, schedule, workSchedule, holidaySet, holidayMap, publishedDays, todayStr])

  const naviguerSemaine = (decalage) => {
    setCalendarDate(prev => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + decalage * 7))
    setSelectedCalendarDay(null)
  }

  const previousMonth = () => {
    setCalendarDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
    setSelectedCalendarDay(null)
  }

  const nextMonth = () => {
    setCalendarDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
    setSelectedCalendarDay(null)
  }

  const toggleRequestDay = (dayId) => {
    if (requestForm.requested_work_days.includes(dayId)) {
      setRequestForm({
        ...requestForm,
        requested_work_days: requestForm.requested_work_days.filter(d => d !== dayId),
      })
    } else {
      setRequestForm({
        ...requestForm,
        requested_work_days: [...requestForm.requested_work_days, dayId].sort(),
      })
    }
  }

  const handleOpenRequestModal = () => {
    setRequestForm({
      requested_schedule_id: availableSchedules[0]?.id || '',
      use_custom_hours: false,
      requested_start_time: getStartTime() !== '--:--' ? getStartTime() : '08:00',
      requested_end_time: getEndTime() !== '--:--' ? getEndTime() : '17:00',
      requested_break_start: getBreakStart() !== '--:--' ? getBreakStart() : '12:00',
      requested_break_end: getBreakEnd() !== '--:--' ? getBreakEnd() : '13:00',
      requested_has_break: hasBreak(),
      requested_work_days: getWorkDays().length > 0 ? getWorkDays() : [1, 2, 3, 4, 5],
      reason: '',
    })
    setShowRequestModal(true)
  }

  const handleSubmitRequest = async () => {
    if (!employee) return

    if (!requestForm.reason.trim()) {
      toast.error('Veuillez expliquer votre demande')
      return
    }

    if (!requestForm.use_custom_hours && !requestForm.requested_schedule_id) {
      toast.error('Sélectionnez un planning demandé')
      return
    }

    if (requestForm.use_custom_hours && requestForm.requested_work_days.length === 0) {
      toast.error('Sélectionnez au moins un jour de travail')
      return
    }

    setSubmittingRequest(true)
    try {
      const payload = {
        employee_id: employee.id,
        enterprise_id: employee.enterprise_id,
        current_schedule_id: schedule?.schedule_id || null,
        requested_schedule_id: requestForm.use_custom_hours ? null : requestForm.requested_schedule_id || null,
        use_custom_hours: requestForm.use_custom_hours,
        requested_start_time: requestForm.use_custom_hours ? requestForm.requested_start_time + ':00' : null,
        requested_end_time: requestForm.use_custom_hours ? requestForm.requested_end_time + ':00' : null,
        requested_break_start: requestForm.use_custom_hours && requestForm.requested_has_break ? requestForm.requested_break_start + ':00' : null,
        requested_break_end: requestForm.use_custom_hours && requestForm.requested_has_break ? requestForm.requested_break_end + ':00' : null,
        requested_has_break: requestForm.use_custom_hours ? requestForm.requested_has_break : true,
        requested_work_days: requestForm.use_custom_hours ? requestForm.requested_work_days : null,
        reason: requestForm.reason.trim(),
        status: 'pending',
        updated_at: new Date().toISOString(),
      }

      const { error } = await db()
        .from('schedule_change_requests')
        .insert(payload)

      if (error) throw error

      toast.success('Demande envoyée à l’administrateur')
      setShowRequestModal(false)
      await loadChangeRequests(employee)
    } catch (err) {
      console.error('Erreur demande changement planning:', err)
      toast.error('Erreur lors de l’envoi')
    }
    setSubmittingRequest(false)
  }

  const latestPendingRequest = changeRequests.find(r => r.status === 'pending')

  if (!employee) return null

  return (
    <EmployeeLayout tableau employeeTableau={employee}>

      <div className="hor-container">
        <div className="hor-header-frame"><div className="hor-header employee-planning-header">
          <div>
            <h1 className="hor-title">Mes horaires</h1>
            <p className="hor-subtitle">Votre planning de travail en temps réel</p>
          </div>

          <div className="hor-headerActions employee-planning-toolbar">
            <div className="hor-viewSwitch">
              <button
                className={`hor-viewBtn ${viewMode === 'calendar' ? 'is-active' : ''}`}
                aria-pressed={viewMode === 'calendar'}
                onClick={() => setViewMode('calendar')}
              >
                <CalendarDays size={15} />
                <span>Calendrier</span>
              </button>
              <button
                className={`hor-viewBtn ${viewMode === 'weekly' ? 'is-active' : ''}`}
                aria-pressed={viewMode === 'weekly'}
                onClick={() => setViewMode('weekly')}
              >
                <Clock size={15} />
                <span>Semaine</span>
              </button>
            </div>

            <button onClick={handleOpenRequestModal} className="hor-requestBtn">
              <Plus size={16} />
              <span>Demander une modification</span>
            </button>
          </div>
        </div>

        </div>

        {loading || (!schedule && publishedStatus === 'chargement') ? (
          <div className="hor-loading" role="status" aria-label="Chargement des horaires">
            <div className="hor-spinner"></div>
          </div>
        ) : !schedule && !hasPublishedSchedules ? (
          <div className="hor-empty">
            <Calendar size={48} />
            <h3 className="hor-emptyTitle">Aucun horaire défini</h3>
            <p className="hor-emptyText">
              {publishedStatus === 'session_requise'
                ? 'Le planning publié n’est pas accessible avec cette méthode de connexion. Demandez à votre administrateur d’activer votre compte employé sécurisé.'
                : publishedStatus === 'indisponible'
                  ? 'Le planning publié n’a pas pu être vérifié. Réessayez de charger la page ou contactez votre administrateur.'
                  : 'Votre administrateur n’a pas encore défini vos horaires de travail.'}
            </p>
          </div>
        ) : (
          <>
            {latestPendingRequest && (
              <div className="hor-pendingBanner">
                <div className="hor-pendingBannerIcon">
                  <RefreshCw size={18} />
                </div>
                <div>
                  <div className="hor-pendingBannerTitle">Demande de modification en attente</div>
                  <div className="hor-pendingBannerText">
                    Votre demande du {new Date(latestPendingRequest.created_at).toLocaleDateString('fr-FR')} est en cours d’examen.
                  </div>
                </div>
              </div>
            )}

            {schedule && <>
            <div className="hor-summaryGrid employee-planning-summary">
              <div className="hor-summaryCard">
                <div className="hor-summaryIcon">
                  <Clock size={20} />
                </div>
                <div>
                  <span className="hor-summaryValue">{getStartTime()} - {getEndTime()}</span>
                  <span className="hor-summaryLabel">Horaire habituel</span>
                </div>
              </div>

              <div className="hor-summaryCard">
                <div className="hor-summaryIcon">
                  <Coffee size={20} />
                </div>
                <div>
                  <span className="hor-summaryValue">{hasBreak() ? `${getBreakStart()} - ${getBreakEnd()}` : 'Aucune'}</span>
                  <span className="hor-summaryLabel">Pause habituelle</span>
                </div>
              </div>

              <div className="hor-summaryCard">
                <div className="hor-summaryIcon">
                  <AlertCircle size={20} />
                </div>
                <div>
                  <span className="hor-summaryValue">{getLateTolerance()} min</span>
                  <span className="hor-summaryLabel">Tolérance retard</span>
                </div>
              </div>

              <div className="hor-summaryCard">
                <div className="hor-summaryIcon">
                  {schedule.use_custom_hours ? <Shield size={20} /> : <Briefcase size={20} />}
                </div>
                <div>
                  <span className="hor-summaryValue">{schedule.use_custom_hours ? 'Personnalisé' : 'Entreprise'}</span>
                  <span className="hor-summaryLabel">Type de planning</span>
                </div>
              </div>
            </div>
            </>}

            {schedule ? (
              <div className="hor-infoBanner">
                <div className="hor-infoBannerIcon"><Sparkles size={18} /></div>
                <div>
                  <div className="hor-infoTitle">{getScheduleTypeLabel()}</div>
                  <div className="hor-infoText">{getScheduleTypeSubtitle()}</div>
                </div>
              </div>
            ) : hasPublishedSchedules && (
              <div className="hor-infoBanner">
                <div className="hor-infoBannerIcon"><CalendarDays size={18} /></div>
                <div>
                  <div className="hor-infoTitle">Planning publié</div>
                  <div className="hor-infoText">Les horaires de la semaine sont affichés par date dans votre calendrier.</div>
                </div>
              </div>
            )}
            {publishedStatus === 'session_requise' && <p className="hor-pendingBannerText" role="alert">
              Le planning publié n’est pas accessible avec cette méthode de connexion. Demandez à votre administrateur d’activer votre compte employé sécurisé.
            </p>}
            {publishedStatus === 'indisponible' && <p className="hor-pendingBannerText" role="alert">
              Le planning publié n’a pas pu être vérifié. Les horaires récurrents affichés peuvent ne pas refléter la dernière publication.
            </p>}
            {publishedStatus === 'chargement' && schedule && <p className="hor-pendingBannerText" role="status">Vérification du planning publié…</p>}
            {hasPublishedSchedules && <p className="hor-pendingBannerText" role="status">
              Les horaires affichés comme « Publié » correspondent à la semaine envoyée par votre administrateur.
            </p>}

            <div className="hor-mainGrid employee-planning-grid">
              <div className="hor-mainCol">
                {viewMode === 'weekly' && (
                  <div className="hor-card">
                    <div className="hor-calendarHeader">
                      <button type="button" aria-label="Semaine précédente" onClick={() => naviguerSemaine(-1)} className="hor-calendarNavBtn">
                        <ChevronLeft size={18} />
                      </button>
                      <div className="hor-centered">
                        <h3 className="hor-cardTitle">Vue hebdomadaire</h3>
                        <p className="hor-cardSub">
                          {weeklyCalendar[0] && weeklyCalendar[6]
                            ? `${formatDateShortUTC(weeklyCalendar[0].date)} – ${formatDateLongUTC(weeklyCalendar[6].date)}`
                            : 'Horaires publiés par date'}
                        </p>
                      </div>
                      <button type="button" aria-label="Semaine suivante" onClick={() => naviguerSemaine(1)} className="hor-calendarNavBtn">
                        <ChevronRight size={18} />
                      </button>
                    </div>

                    <div className="hor-weekList">
                      {weeklyCalendar.map((jour) => {
                        const statutJour = jour.etat === 'repos' ? 'Jour de repos'
                          : jour.etat === 'absence' ? `Absence${jour.titre ? ` : ${jour.titre}` : ''}`
                            : jour.etat === 'conge' ? `Congé${jour.titre ? ` : ${jour.titre}` : ''}`
                              : jour.etat === 'ferie' ? `Jour férié${jour.titre ? ` : ${jour.titre}` : ''}`
                                : jour.etat === 'pause' ? `Pause ${jour.debut} – ${jour.fin}`
                                  : jour.etat === 'sans_horaire' ? jour.titre || 'Aucun horaire publié'
                                    : 'Aucun horaire prévu'
                        return (
                          <div
                            key={jour.date}
                            className={`hor-weekCard ${jour.isWorkDay ? 'is-work' : ''} ${jour.isToday ? 'is-today' : ''}`}
                          >
                            <div className="hor-weekCardHeader">
                              <div>
                                <span className="hor-weekDayName">{jour.dayName} {jour.day}</span>
                                {jour.isToday && <span className="hor-todayBadge">Aujourd'hui</span>}
                                {jour.published && <span className="hor-todayBadge">Publié</span>}
                              </div>
                            </div>
                            {jour.isHoliday && jour.etat !== 'ferie' && (
                              <div className="hor-calendarHolidayName">Férié : {jour.holiday?.name || jour.ferie}</div>
                            )}

                            {jour.isWorkDay ? (
                              <div className="hor-weekInfo">
                                <div className="hor-weekInfoRow">
                                  <Sun size={15} />
                                  <span className="hor-weekInfoText">{jour.debut || '--:--'} → {jour.fin || '--:--'}</span>
                                </div>
                                {jour.pause && (
                                  <div className="hor-weekInfoRow">
                                    <Coffee size={15} />
                                    <span className="hor-weekInfoText">Pause {jour.pause_debut} - {jour.pause_fin}</span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="hor-weekOff">{statutJour}</div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {viewMode === 'calendar' && (
                  <div className="hor-card">
                    <div className="hor-calendarHeader">
                      <button type="button" aria-label="Mois précédent" onClick={previousMonth} className="hor-calendarNavBtn">
                        <ChevronLeft size={18} />
                      </button>
                      <div className="hor-centered">
                        <h3 className="hor-cardTitle">
                          {calendarDate.toLocaleDateString('fr-FR', {
                            month: 'long',
                            year: 'numeric',
                          })}
                        </h3>
                        <p className="hor-cardSub">Calendrier de vos horaires</p>
                      </div>
                      <button type="button" aria-label="Mois suivant" onClick={nextMonth} className="hor-calendarNavBtn">
                        <ChevronRight size={18} />
                      </button>
                    </div>

                    <div className="hor-calendarScroll" role="region" aria-label="Calendrier des horaires" tabIndex="0"><div className="hor-calendarGrid">
                      {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
                        <div key={i} className="hor-calendarDayHeader">{d}</div>
                      ))}

                      {monthlyCalendar.map((cell, idx) => {
                        if (cell.empty) {
                          return <div key={cell.key || `empty-${idx}`} className="hor-calendarEmpty"></div>
                        }

                        const isSelected = selectedCalendarDay?.date === cell.date
                        const libelleJour = cell.isWorkDay
                          ? `travail de ${cell.debut || '--:--'} à ${cell.fin || '--:--'}`
                          : cell.etat === 'absence' ? `absence ${cell.titre || ''}`
                            : cell.etat === 'conge' ? `congé ${cell.titre || ''}`
                              : cell.etat === 'ferie' ? `jour férié ${cell.titre || ''}`
                                : cell.etat === 'pause' ? `pause ${cell.debut} à ${cell.fin}`
                                  : cell.etat === 'sans_horaire' ? 'aucun horaire publié' : 'repos'

                        return (
                          <button
                            key={cell.key}
                            className={`hor-calendarCell ${cell.isWorkDay ? 'is-work' : ''} ${cell.isToday ? 'is-today' : ''} ${cell.isHoliday ? 'is-holiday' : ''} ${isSelected ? 'is-selected' : ''}`}
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={`${formatDateLongUTC(cell.date)}${cell.isToday ? ', aujourd’hui' : ''}${cell.isHoliday ? `, jour férié ${cell.holiday?.name || ''}` : ''}, ${libelleJour}${cell.published ? ', planning publié' : ''}`}
                            onClick={() => setSelectedCalendarDay(isSelected ? null : cell)}
                          >
                            <div className="hor-calendarCellTop">
                              <span className="hor-calendarCellDay">{cell.day}{cell.isToday && <span className="hor-calendarToday"> · Aujourd’hui</span>}</span>
                              {cell.isHoliday && <CalendarDays size={14} aria-hidden="true" />}
                              {cell.published && <span className="hor-todayBadge">Publié</span>}
                            </div>

                            {cell.isHoliday && (
                              <div className="hor-calendarHolidayName">
                                Férié : {cell.holiday?.name || cell.ferie || cell.titre}
                              </div>
                            )}

                            {cell.isWorkDay ? (
                              <div className="hor-calendarShiftChip">
                                {cell.debut || '--:--'} – {cell.fin || '--:--'}
                              </div>
                            ) : (
                              <div className="hor-calendarRestChip">{cell.titre || libelleJour}</div>
                            )}
                          </button>
                        )
                      })}
                    </div>

                    </div>
                    <div className="hor-calendarLegend">
                      <div className="hor-legendItem">
                        <div className="hor-legendDot" aria-hidden="true"></div>
                        <span className="hor-legendText">Jour travaillé</span>
                      </div>
                      <div className="hor-legendItem">
                        <div className="hor-legendDot" aria-hidden="true"></div>
                        <span className="hor-legendText">Jour férié</span>
                      </div>
                      <div className="hor-legendItem">
                        <div className="hor-legendDot" aria-hidden="true"></div>
                        <span className="hor-legendText">Aujourd’hui</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="hor-sideCol">
                <div className="hor-card">
                  <div className="hor-cardHeader">
                    <div className="hor-cardHeaderLeft">
                      <div className="hor-cardHeaderIcon">
                        <CalendarDays size={18} />
                      </div>
                      <div>
                        <h3 className="hor-cardTitle">Jours fériés entreprise</h3>
                        <p className="hor-cardSub">Visibles en temps réel</p>
                      </div>
                    </div>
                  </div>

                  <div className="hor-sideList">
                    {upcomingHolidays.length === 0 ? (
                      <div className="hor-emptyMini">Aucun jour férié à venir</div>
                    ) : (
                      upcomingHolidays.map(h => (
                        <div key={h.id} className="hor-sideItem">
                          <div>
                            <div className="hor-sideItemTitle">{h.name}</div>
                            <div className="hor-sideItemSub">{formatDateShortUTC(h.date)}</div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {selectedCalendarDay && !selectedCalendarDay.empty && (
                  <div className="hor-card">
                    <div className="hor-cardHeader">
                      <div className="hor-cardHeaderLeft">
                        <div className="hor-cardHeaderIcon">
                          <Calendar size={18} />
                        </div>
                        <div>
                          <h3 className="hor-cardTitle">Détail du jour</h3>
                          <p className="hor-cardSub">{formatDateLongUTC(selectedCalendarDay.date)}</p>
                        </div>
                      </div>
                    </div>

                    <div className="hor-dayDetailBox">
                      {selectedCalendarDay.isHoliday && (
                        <div className="hor-dayHighlightHoliday">
                          <CalendarDays size={18} aria-hidden="true" />
                          <div>
                            <div className="hor-dayHighlightTitle">{selectedCalendarDay.holiday?.name || selectedCalendarDay.ferie || selectedCalendarDay.titre}</div>
                            <div className="hor-dayHighlightSub">Jour férié entreprise</div>
                          </div>
                        </div>
                      )}

                      {selectedCalendarDay.isWorkDay ? (
                        <div className="hor-dayHighlightWork">
                          <CheckCircle size={18} />
                          <div>
                            <div className="hor-dayHighlightTitle">{selectedCalendarDay.titre || 'Jour travaillé'}</div>
                            <div className="hor-dayHighlightSub">
                              {selectedCalendarDay.debut || '--:--'} → {selectedCalendarDay.fin || '--:--'}
                              {selectedCalendarDay.pause && ` • Pause ${selectedCalendarDay.pause_debut} - ${selectedCalendarDay.pause_fin}`}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="hor-dayHighlightRest">
                          <Calendar size={18} />
                          <div>
                            <div className="hor-dayHighlightTitle">{selectedCalendarDay.etat === 'absence' ? 'Absence'
                              : selectedCalendarDay.etat === 'conge' ? 'Congé'
                                : selectedCalendarDay.etat === 'ferie' ? 'Jour férié'
                                  : selectedCalendarDay.etat === 'pause' ? 'Pause planifiée'
                                    : selectedCalendarDay.etat === 'sans_horaire' ? 'Aucun horaire publié' : 'Jour de repos'}</div>
                            <div className="hor-dayHighlightSub">
                              {selectedCalendarDay.etat === 'pause'
                                ? `${selectedCalendarDay.debut} → ${selectedCalendarDay.fin}`
                                : selectedCalendarDay.titre || 'Aucun horaire prévu'}
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="hor-dayMiniGrid">
                        <div className="hor-dayMiniCard">
                          <span className="hor-dayMiniLabel">Type</span>
                          <span className="hor-dayMiniValue">{selectedCalendarDay.published ? 'Planning publié' : schedule?.use_custom_hours ? 'Personnalisé' : 'Entreprise'}</span>
                        </div>
                        {schedule && <div className="hor-dayMiniCard">
                          <span className="hor-dayMiniLabel">Tolérance</span>
                          <span className="hor-dayMiniValue">{getLateTolerance()} min</span>
                        </div>}
                      </div>
                    </div>
                  </div>
                )}

                <div className="hor-card">
                  <div className="hor-cardHeader">
                    <div className="hor-cardHeaderLeft">
                      <div className="hor-cardHeaderIcon">
                        <MessageSquare size={18} />
                      </div>
                      <div>
                        <h3 className="hor-cardTitle">Mes demandes</h3>
                        <p className="hor-cardSub">Historique des demandes de changement</p>
                      </div>
                    </div>
                  </div>

                  <div className="hor-sideList">
                    {changeRequests.length === 0 ? (
                      <div className="hor-emptyMini">Aucune demande envoyée</div>
                    ) : (
                      changeRequests.slice(0, 6).map(req => (
                        <div key={req.id} className="hor-sideItem">
                          <div>
                            <div className="hor-sideItemTitle">
                              {req.use_custom_hours ? 'Horaires personnalisés' : 'Changement de planning'}
                            </div>
                            <div className="hor-sideItemSub">
                              {new Date(req.created_at).toLocaleDateString('fr-FR')}
                            </div>
                          </div>
                          <div className="hor-requestStatusBadge">
                            {req.status === 'pending' ? 'En attente' : req.status === 'approved' ? 'Approuvée' : 'Refusée'}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {/* MODAL DEMANDE */}
        {showRequestModal && (
          <div className="hor-modalOverlay" onClick={() => !submittingRequest && setShowRequestModal(false)}>
            <div className="hor-modal" ref={requestModalRef} role="dialog" aria-modal="true" aria-labelledby="hor-modal-title" onKeyDown={handleModalKeyDown} onClick={e => e.stopPropagation()}>
              <div className="hor-modalHeader">
                <div className="hor-modalHeaderLeft">
                  <div className="hor-modalIcon">
                    <MessageSquare size={20} />
                  </div>
                  <div>
                    <h3 id="hor-modal-title" className="hor-modalTitle">Demander une modification</h3>
                    <p className="hor-modalSubtitle">Votre demande sera envoyée à l’administrateur</p>
                  </div>
                </div>
                <button type="button" aria-label="Fermer" onClick={() => setShowRequestModal(false)} className="hor-closeBtn" disabled={submittingRequest}>
                  <X size={18} />
                </button>
              </div>

              <div className="hor-modalBody">
                <div className="hor-formGroup">
                  <label className="hor-formLabel">Type de demande</label>
                  <div className="hor-choiceRow">
                    <button
                      type="button"
                      onClick={() => setRequestForm({ ...requestForm, use_custom_hours: false })}
                      className={`hor-choiceBtn ${!requestForm.use_custom_hours ? 'is-active' : ''}`} aria-pressed={!requestForm.use_custom_hours}
                    >
                      <Briefcase size={15} />
                      <span>Planning existant</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRequestForm({ ...requestForm, use_custom_hours: true })}
                      className={`hor-choiceBtn ${requestForm.use_custom_hours ? 'is-active' : ''}`} aria-pressed={requestForm.use_custom_hours}
                    >
                      <Shield size={15} />
                      <span>Horaire personnalisé</span>
                    </button>
                  </div>
                </div>

                {!requestForm.use_custom_hours ? (
                  <div className="hor-formGroup">
                    <label className="hor-formLabel" htmlFor="hor-request-schedule">Planning demandé</label>
                    <select id="hor-request-schedule"
                      value={requestForm.requested_schedule_id}
                      onChange={e => setRequestForm({ ...requestForm, requested_schedule_id: e.target.value })}
                      className="hor-select"
                    >
                      <option value="">-- Sélectionner un planning --</option>
                      {availableSchedules.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name} • {s.start_time?.slice(0, 5)} - {s.end_time?.slice(0, 5)}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div className="employee-planning-form-row hor-formRow">
                      <div className="hor-formGroup">
                        <label className="hor-formLabel" htmlFor="hor-request-start">Heure d’arrivée</label>
                        <input id="hor-request-start"
                          type="time"
                          value={requestForm.requested_start_time}
                          onChange={e => setRequestForm({ ...requestForm, requested_start_time: e.target.value })}
                          className="hor-input"
                        />
                      </div>
                      <div className="hor-formGroup">
                        <label className="hor-formLabel" htmlFor="hor-request-end">Heure de départ</label>
                        <input id="hor-request-end"
                          type="time"
                          value={requestForm.requested_end_time}
                          onChange={e => setRequestForm({ ...requestForm, requested_end_time: e.target.value })}
                          className="hor-input"
                        />
                      </div>
                    </div>

                    <div className="hor-formGroup">
                      <label className="hor-checkboxRow">
                        <input
                          type="checkbox"
                          checked={requestForm.requested_has_break}
                          onChange={e => setRequestForm({ ...requestForm, requested_has_break: e.target.checked })}
                        />
                        <span>Inclure une pause</span>
                      </label>
                    </div>

                    {requestForm.requested_has_break && (
                      <div className="employee-planning-form-row hor-formRow">
                        <div className="hor-formGroup">
                          <label className="hor-formLabel" htmlFor="hor-request-break-start">Début pause</label>
                          <input id="hor-request-break-start"
                            type="time"
                            value={requestForm.requested_break_start}
                            onChange={e => setRequestForm({ ...requestForm, requested_break_start: e.target.value })}
                            className="hor-input"
                          />
                        </div>
                        <div className="hor-formGroup">
                          <label className="hor-formLabel" htmlFor="hor-request-break-end">Fin pause</label>
                          <input id="hor-request-break-end"
                            type="time"
                            value={requestForm.requested_break_end}
                            onChange={e => setRequestForm({ ...requestForm, requested_break_end: e.target.value })}
                            className="hor-input"
                          />
                        </div>
                      </div>
                    )}

                    <div className="hor-formGroup">
                      <label className="hor-formLabel">Jours demandés</label>
                      <div className="hor-daysGrid">
                        {joursSemaine.map(jour => (
                          <button
                            key={jour.id}
                            type="button"
                            onClick={() => toggleRequestDay(jour.id)}
                            className={`hor-dayBtn ${requestForm.requested_work_days.includes(jour.id) ? 'is-active' : ''}`} aria-pressed={requestForm.requested_work_days.includes(jour.id)}
                          >
                            {jour.court}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <div className="hor-formGroup">
                  <label className="hor-formLabel" htmlFor="hor-request-reason">Motif de la demande *</label>
                  <textarea id="hor-request-reason"
                    value={requestForm.reason}
                    onChange={e => setRequestForm({ ...requestForm, reason: e.target.value })}
                    placeholder="Expliquez pourquoi vous souhaitez modifier vos horaires..."
                    className="hor-textarea"
                    rows={4}
                  />
                </div>
              </div>

              <div className="hor-modalFooter">
                <button onClick={() => setShowRequestModal(false)} className="hor-cancelBtn" disabled={submittingRequest}>
                  Annuler
                </button>
                <button onClick={handleSubmitRequest} className="hor-submitBtn" disabled={submittingRequest}>
                  {submittingRequest ? (
                    <>
                      <RefreshCw size={15}  />
                      <span>Envoi...</span>
                    </>
                  ) : (
                    <>
                      <Send size={15} />
                      <span>Envoyer</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </EmployeeLayout>
  )
}
