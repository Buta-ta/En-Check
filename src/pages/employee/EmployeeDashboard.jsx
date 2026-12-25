import { bulletinRectificatifNonRemis } from '../../lib/bulletinsAVoir'
// src/pages/employee/EmployeeDashboard.jsx
// ═══════════════════════════════════════════════════════════
// 🏠 DASHBOARD EMPLOYÉ
// Avec planning du jour, fiches de paie, congés
// ═══════════════════════════════════════════════════════════

import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Calendar, CalendarClock, CalendarDays, CheckCircle, Clock, ClipboardList, Coffee, FileText, Wallet } from 'lucide-react'
import { db } from '../../lib/db'
import EmployeeAuthService from '../../services/employeeAuthService'
import EmployeeLayout from '../../components/EmployeeLayout'
import toast from 'react-hot-toast'
import { formaterHeureLocaleShort, heureLocaleVersUTC, isValidTimezone, jourLocal } from '../../utils/timezoneUtils'
import './EmployeeDashboard.css'

export default function EmployeeDashboard() {
  const [employee, setEmployee] = useState(null)
  const [stats, setStats] = useState({
    todayStatus: null,
    todayCheckIn: null,
    todayCheckOut: null,
    weeklyHours: 0,
    monthlyHours: 0,
    pendingLeaves: 0,
    approvedLeaves: 0,
    overtimeThisMonth: 0,
    availablePayslips: 0,
    lastPayslipPeriod: null,
    pendingTasks: 0,
  })
  const [loading, setLoading] = useState(true)
  const [erreur, setErreur] = useState(false)
  const [chargementPointages, setChargementPointages] = useState(true)
  const [erreurPointages, setErreurPointages] = useState(false)
  const [rappelRetraite, setRappelRetraite] = useState(null)

  // ═══════════════════════════════════════════════════════════
  // 📅 STATE PLANNING
  // ═══════════════════════════════════════════════════════════
  const [planningData, setPlanningData] = useState({
    loaded: false,
    hasSchedule: false,
    isWorkDay: false,
    startTime: '--:--',
    endTime: '--:--',
    hasBreak: false,
    breakStart: '--:--',
    breakEnd: '--:--',
    scheduleName: '',
    isCustom: false,
    workDaysCount: 0,
    todayLabel: '',
    nextWorkDay: null,
    lateTolerance: 0,
  })

  const navigate = useNavigate()

  useEffect(() => {
    const emp = EmployeeAuthService.getEmployee()
    if (!emp) {
      navigate('/employee/login')
      return
    }
    setEmployee(emp)
    initDashboard(emp)
  }, [navigate])

  const initDashboard = async (emp) => {
    const refreshedEmp = await EmployeeAuthService.refreshFeatures()
    if (refreshedEmp) {
      setEmployee(refreshedEmp)
      emp = refreshedEmp
    }

    await Promise.all([
      loadDashboardData(emp),
      emp.features?.planning ? loadPlanningData(emp) : Promise.resolve(),
      loadRappelRetraite(),
    ])
  }

  const loadRappelRetraite = async () => {
    try {
      const { data, error } = await db().rpc('encheck_employee_retirement_reminder')
      if (error) throw error
      setRappelRetraite(Array.isArray(data) ? data[0] || null : data || null)
    } catch {
      // Cette carte facultative ne doit ni bloquer le tableau de bord ni
      // transformer une indisponibilité en absence de droits.
      setRappelRetraite(null)
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 📊 CHARGEMENT DONNÉES DASHBOARD (existant)
  // ═══════════════════════════════════════════════════════════
  const loadDashboardData = async (emp) => {
    let jourCharge = false
    try {
      const today = new Date()
      const timezone = fuseauEntreprise(emp)
      const todayStr = jourLocal(today, timezone)
      const jourCivil = new Date(`${todayStr}T00:00:00.000Z`)
      const debutJour = heureLocaleVersUTC(todayStr, 0, 0, 0, timezone)
      const demain = new Date(jourCivil)
      demain.setUTCDate(demain.getUTCDate() + 1)
      const finJour = heureLocaleVersUTC(demain.toISOString().slice(0, 10), 0, 0, 0, timezone)
      const lundi = new Date(jourCivil)
      lundi.setUTCDate(lundi.getUTCDate() - ((lundi.getUTCDay() + 6) % 7))
      const debutSemaine = heureLocaleVersUTC(lundi.toISOString().slice(0, 10), 0, 0, 0, timezone)
      const debutMois = heureLocaleVersUTC(`${todayStr.slice(0, 7)}-01`, 0, 0, 0, timezone)

      // 1. Pointages du jour
      const { data: todayAttendances, error: erreurJour } = await db()
        .from('attendances')
        .select('check_time, check_type')
        .eq('employee_id', emp.id)
        .gte('check_time', debutJour)
        .lt('check_time', finJour)
        .order('check_time', { ascending: true })

      if (erreurJour) throw erreurJour

      let todayStatus = null
      let todayCheckIn = null
      let todayCheckOut = null

      if (todayAttendances && todayAttendances.length > 0) {
        const firstIn = todayAttendances.find(a => a.check_type === 'in')
        const lastOut = [...(todayAttendances || [])].reverse().find(a => a.check_type === 'out')

        todayCheckIn = firstIn ? formaterHeureLocaleShort(firstIn.check_time, timezone) : null
        todayCheckOut = lastOut ? formaterHeureLocaleShort(lastOut.check_time, timezone) : null
        todayStatus = todayCheckIn ? 'present' : null
      }

      // Les pointages du jour ne dépendent pas des congés, tâches ou paies.
      setStats(prev => ({ ...prev, todayStatus, todayCheckIn, todayCheckOut }))
      jourCharge = true
      setChargementPointages(false)

      // 2. Heures de la semaine
      const { data: weekAttendances, error: erreurSemaine } = await db()
        .from('attendances')
        .select('check_time, check_type')
        .eq('employee_id', emp.id)
        .gte('check_time', debutSemaine)
        .order('check_time', { ascending: true })

      if (erreurSemaine) throw erreurSemaine
      const weeklySeconds = calculateWorkedSeconds(weekAttendances || [])

      // 3. Heures du mois
      const { data: monthAttendances, error: erreurMois } = await db()
        .from('attendances')
        .select('check_time, check_type')
        .eq('employee_id', emp.id)
        .gte('check_time', debutMois)
        .order('check_time', { ascending: true })

      if (erreurMois) throw erreurMois
      const monthlySeconds = calculateWorkedSeconds(monthAttendances || [])

      // 4. Congés
      let pendingLeaves = 0
      let approvedLeaves = 0

      if (emp.features?.conges) {
        const { count: pending, error: erreurDemandes } = await db()
          .from('leave_requests')
          .select('*', { count: 'exact', head: true })
          .eq('employee_id', emp.id)
          .eq('status', 'en_attente')

        const { count: approved, error: erreurConges } = await db()
          .from('leave_requests')
          .select('*', { count: 'exact', head: true })
          .eq('employee_id', emp.id)
          .eq('status', 'approuve')
          .gte('end_date', todayStr)

        if (erreurDemandes || erreurConges) throw erreurDemandes || erreurConges
        pendingLeaves = pending || 0
        approvedLeaves = approved || 0
      }

      // 5. Fiches de paie disponibles
      let availablePayslips = 0
      let lastPayslipPeriod = null

      if (emp.features?.fiches_paie) {
        const { data: payslips, error: erreurPaie } = await db()
          .from('employee_payslips')
          .select('id, period_start, period_end, created_at, status, is_rectification')
          .eq('employee_id', emp.id)
          .or('is_deleted.is.null,is_deleted.eq.false')
          .order('period_start', { ascending: false })

        if (erreurPaie) throw erreurPaie
        const visibles = (payslips || []).filter(p => !bulletinRectificatifNonRemis(p))
        availablePayslips = visibles.length
        lastPayslipPeriod = visibles[0] || null
      }


            // 6. Tâches en attente / en cours
      let pendingTasks = 0

      if (emp.features?.gestion_taches) {
        const { data: employeeTaskRows, error: erreurTaches } = await db()
          .from('tasks')
          .select('id, status, assigned_employee_id, team_id')
          .eq('enterprise_id', emp.enterprise_id)
          .is('deleted_at', null)

        if (erreurTaches) throw erreurTaches
        if (employeeTaskRows?.length) {
          // Récupérer les équipes de l'employé
          const { data: memberships, error: erreurEquipes } = await db()
            .from('team_members')
            .select('team_id')
            .eq('employee_id', emp.id)
            .eq('is_active', true)
            .is('removed_at', null)

          if (erreurEquipes) throw erreurEquipes
          const teamIds = memberships?.map(m => m.team_id) || []

          pendingTasks = employeeTaskRows.filter(task => {
            const forEmployee = task.assigned_employee_id === emp.id
            const forTeam = task.team_id && teamIds.includes(task.team_id)

            const visible = forEmployee || forTeam
            const activeStatus = ['assigned', 'seen', 'in_progress', 'paused', 'rejected'].includes(task.status)

            return visible && activeStatus
          }).length
        }
      }
      setStats(prev => ({
        ...prev,
        todayStatus,
        todayCheckIn,
        todayCheckOut,
        weeklyHours: Math.round((weeklySeconds / 3600) * 10) / 10,
        monthlyHours: Math.round((monthlySeconds / 3600) * 10) / 10,
        pendingLeaves,
        approvedLeaves,
        overtimeThisMonth: 0,
        availablePayslips,
        lastPayslipPeriod,
        pendingTasks,

      }))
    } catch (err) {
      console.error('Erreur chargement dashboard:', err)
      if (!jourCharge) {
        setErreurPointages(true)
        setChargementPointages(false)
      }
      setErreur(true)
      toast.error('Erreur lors du chargement')
    }

    setLoading(false)
  }

  // ═══════════════════════════════════════════════════════════
  // 📅 CHARGEMENT PLANNING (inspiré de EmployeeHoraires.jsx)
  // ═══════════════════════════════════════════════════════════
  const loadPlanningData = async (emp) => {
    try {
      // Récupérer le planning de l'employé
      const { data: empSchedule, error: erreurPlanning } = await db()
        .from('employee_schedules')
        .select('*, work_schedules(*)')
        .eq('employee_id', emp.id)
        .maybeSingle()

      if (erreurPlanning) throw erreurPlanning
      if (!empSchedule) {
        setPlanningData(prev => ({ ...prev, loaded: true, hasSchedule: false }))
        return
      }

      const isCustom = empSchedule.use_custom_hours
      const ws = empSchedule.work_schedules

      // Extraire les données selon le type (custom ou planning entreprise)
      const startTime = isCustom
        ? empSchedule.custom_start_time?.slice(0, 5) || '--:--'
        : ws?.start_time?.slice(0, 5) || '--:--'

      const endTime = isCustom
        ? empSchedule.custom_end_time?.slice(0, 5) || '--:--'
        : ws?.end_time?.slice(0, 5) || '--:--'

      const hasBreak = isCustom
        ? empSchedule.custom_has_break
        : ws?.has_break

      const breakStart = isCustom
        ? empSchedule.custom_break_start?.slice(0, 5) || '--:--'
        : ws?.break_start?.slice(0, 5) || '--:--'

      const breakEnd = isCustom
        ? empSchedule.custom_break_end?.slice(0, 5) || '--:--'
        : ws?.break_end?.slice(0, 5) || '--:--'

      const workDays = isCustom
        ? empSchedule.custom_work_days || []
        : ws?.work_days || []

      const lateTolerance = isCustom
        ? empSchedule.custom_late_tolerance_minutes || 15
        : ws?.late_tolerance_minutes || 15

      const scheduleName = isCustom
        ? 'Horaires personnalisés'
        : ws?.name || 'Planning standard'

      // Déterminer si aujourd'hui est un jour de travail
      const today = new Date()
      const jsDay = new Date(`${jourLocal(today, fuseauEntreprise(emp))}T00:00:00.000Z`).getUTCDay()
      const planningDay = jsDay === 0 ? 7 : jsDay // Lundi=1 ... Dimanche=7
      const isWorkDay = workDays.includes(planningDay)

      // Nom du jour
      const joursSemaine = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
      const todayLabel = joursSemaine[jsDay]

      // Trouver le prochain jour de travail si aujourd'hui est un repos
      let nextWorkDay = null
      if (!isWorkDay && workDays.length > 0) {
        const joursNoms = {
          1: 'Lundi', 2: 'Mardi', 3: 'Mercredi', 4: 'Jeudi',
          5: 'Vendredi', 6: 'Samedi', 7: 'Dimanche'
        }
        for (let offset = 1; offset <= 7; offset++) {
          const checkDay = ((planningDay - 1 + offset) % 7) + 1
          if (workDays.includes(checkDay)) {
            nextWorkDay = joursNoms[checkDay]
            break
          }
        }
      }

      // Calculer les heures de travail quotidiennes
      const calculateDailyHours = () => {
        if (startTime === '--:--' || endTime === '--:--') return null

        const [sh, sm] = startTime.split(':').map(Number)
        const [eh, em] = endTime.split(':').map(Number)
        let totalMinutes = (eh * 60 + em) - (sh * 60 + sm)

        if (hasBreak && breakStart !== '--:--' && breakEnd !== '--:--') {
          const [bsh, bsm] = breakStart.split(':').map(Number)
          const [beh, bem] = breakEnd.split(':').map(Number)
          totalMinutes -= (beh * 60 + bem) - (bsh * 60 + bsm)
        }

        const hours = Math.floor(totalMinutes / 60)
        const minutes = totalMinutes % 60
        return `${hours}h${minutes > 0 ? minutes.toString().padStart(2, '0') : ''}`
      }

      setPlanningData({
        loaded: true,
        hasSchedule: true,
        isWorkDay,
        startTime,
        endTime,
        hasBreak: !!hasBreak,
        breakStart,
        breakEnd,
        scheduleName,
        isCustom,
        workDaysCount: workDays.length,
        todayLabel,
        nextWorkDay,
        lateTolerance,
        dailyHours: calculateDailyHours(),
        workDays,
      })
    } catch (err) {
      console.error('Erreur chargement planning dashboard:', err)
      setPlanningData(prev => ({ ...prev, loaded: true, hasSchedule: false, erreur: true }))
    }
  }

  const calculateWorkedSeconds = (attendances) => {
    let totalSeconds = 0
    let lastIn = null

    attendances.forEach(pt => {
      if (pt.check_type === 'in') {
        lastIn = new Date(pt.check_time)
      } else if (pt.check_type === 'out' && lastIn) {
        totalSeconds += (new Date(pt.check_time) - lastIn) / 1000
        lastIn = null
      }
    })

    return totalSeconds
  }

  const formatHours = (hours) => {
    const h = Math.floor(hours)
    const m = Math.round((hours - h) * 60)
    return `${h}h${m.toString().padStart(2, '0')}`
  }

  if (!employee) return null

  const nom = `${employee.first_name || ''} ${employee.last_name || ''}`.trim() || 'Employé'
  const statut = chargementPointages ? 'Chargement…' : erreurPointages ? 'Pointages indisponibles' : stats.todayCheckOut
    ? 'Départ enregistré' : stats.todayStatus === 'present' ? 'Présent aujourd’hui' : 'Pas encore pointé'
  const actions = [
    employee.features?.conges && { label: 'Demander un congé', path: '/employee/conges', icon: CalendarDays },
    employee.features?.gestion_taches && { label: 'Mes tâches', path: '/employee/taches', icon: ClipboardList },
    employee.features?.heures_supplementaires && { label: 'Heures supplémentaires', path: '/employee/heures', icon: Clock },
    employee.features?.planning && { label: 'Mes horaires', path: '/employee/horaires', icon: Calendar },
    employee.features?.fiches_paie && { label: 'Mes fiches de paie', path: '/employee/fiches-paie', icon: Wallet },
  ].filter(Boolean)

  return (
    <EmployeeLayout tableau employeeTableau={employee}>
      <div className="edb-page">
        <header className="edb-entete">
          <div className="edb-entete-papier">
            <div>
              <p className="edb-surtitre">Espace employé · Tableau de bord</p>
              <h1>{getGreeting()}, {employee.first_name || 'bienvenue'}</h1>
              <p className="edb-date">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: fuseauEntreprise(employee) })}</p>
            </div>
            <div className="edb-identite"><strong>{nom}</strong><span>{employee.position || employee.matricule || 'Employé'}</span><span>{employee.enterprise?.name || 'Mon espace'}</span></div>
          </div>
        </header>

        {erreur && <p className="edb-erreur" role="alert">Certaines données du tableau de bord n’ont pas pu être chargées. Réessayez plus tard.</p>}
        {rappelRetraite?.milestone_date && rappelRetraite?.next_reminder_date && <section className="edb-carte edb-retraite" role="status"><CalendarClock size={21} aria-hidden="true" /><div><h2>Échéance de retraite à préparer</h2><p>Repère de préparation : {new Date(`${rappelRetraite.milestone_date}T12:00:00Z`).toLocaleDateString('fr-FR', { dateStyle: 'long', timeZone: 'UTC' })}. Vérifiez le relevé de carrière et les mois d’assurance auprès de la CNSS.</p><small>Ce rappel ne confirme pas l’ouverture d’un droit à pension.</small></div></section>}
        <section className="edb-carte edb-jour" aria-labelledby="edb-jour-titre">
          <div className="edb-titre-ligne"><div><p className="edb-surtitre">Aujourd’hui</p><h2 id="edb-jour-titre">Ma journée</h2></div><span className="edb-statut">{!chargementPointages && !erreurPointages && stats.todayStatus === 'present' ? <CheckCircle size={16} aria-hidden="true" /> : <Clock size={16} aria-hidden="true" />} {statut}</span></div>
          <div className="edb-pointages">
            <div><span>Première arrivée</span><strong>{chargementPointages ? 'Chargement…' : erreurPointages ? 'Indisponible' : stats.todayCheckIn || 'Non enregistrée'}</strong></div>
            <div><span>Dernier départ</span><strong>{chargementPointages ? 'Chargement…' : erreurPointages ? 'Indisponible' : stats.todayCheckOut || 'Non enregistré'}</strong></div>
          </div>
          {employee.features?.planning && (
            <div className="edb-planning">
              <div><h3>Planning du jour</h3>
                {!planningData.loaded ? <p>Chargement du planning…</p> : planningData.erreur ? <p>Planning indisponible.</p> : !planningData.hasSchedule ? <p>Aucun planning défini.</p> : planningData.isWorkDay ? <>
                  <p><strong>{planningData.startTime} – {planningData.endTime}</strong> · {planningData.scheduleName}{planningData.isCustom ? ' · Personnalisé' : ''}</p>
                  {planningData.hasBreak && <p><Coffee size={15} aria-hidden="true" /> Pause prévue : {planningData.breakStart} – {planningData.breakEnd}</p>}
                  <p>Durée prévue : {planningData.dailyHours || 'indisponible'} · Tolérance : {planningData.lateTolerance} min</p>
                </> : <p>Jour de repos{planningData.nextWorkDay ? ` · Prochain jour travaillé : ${planningData.nextWorkDay}` : ''}</p>}
              </div>
              <button type="button" className="edb-lien" onClick={() => navigate('/employee/horaires')}>Voir mes horaires <ArrowRight size={15} aria-hidden="true" /></button>
            </div>
          )}
        </section>

        <section aria-labelledby="edb-synthese"><div className="edb-section-titre"><div><p className="edb-surtitre">Vos repères</p><h2 id="edb-synthese">En un coup d’œil</h2></div></div>
          <div className="edb-grille">
            <article className="edb-carte edb-chiffre"><Clock size={19} aria-hidden="true" /><span>Cette semaine</span><strong>{loading ? '…' : erreur ? 'Indisponible' : formatHours(stats.weeklyHours)}</strong><small>Heures enregistrées</small></article>
            <article className="edb-carte edb-chiffre"><Calendar size={19} aria-hidden="true" /><span>Ce mois</span><strong>{loading ? '…' : erreur ? 'Indisponible' : formatHours(stats.monthlyHours)}</strong><small>Heures enregistrées</small></article>
            {employee.features?.conges && <article className="edb-carte edb-chiffre"><CalendarDays size={19} aria-hidden="true" /><span>Congés en attente</span><strong>{loading ? '…' : erreur ? 'Indisponible' : stats.pendingLeaves}</strong><small>Demandes en attente</small></article>}
            {employee.features?.gestion_taches && <article className="edb-carte edb-chiffre"><ClipboardList size={19} aria-hidden="true" /><span>Mes tâches</span><strong>{loading ? '…' : erreur ? 'Indisponible' : stats.pendingTasks}</strong><small>Tâches actives</small></article>}
          </div>
        </section>
        {employee.features?.fiches_paie && <section className="edb-carte edb-paie"><FileText size={22} aria-hidden="true" /><div><h2>Fiches de paie</h2><p>{loading ? 'Chargement…' : erreur ? 'Informations indisponibles' : `${stats.availablePayslips} bulletin(s) disponible(s)`}{!loading && !erreur && stats.lastPayslipPeriod ? ` · Dernière période : ${formatPayslipPeriod(stats.lastPayslipPeriod.period_start, stats.lastPayslipPeriod.period_end)}` : ''}</p></div><button type="button" className="edb-lien" onClick={() => navigate('/employee/fiches-paie')}>Consulter <ArrowRight size={15} aria-hidden="true" /></button></section>}
        {actions.length > 0 && <section className="edb-carte edb-raccourcis"><h2>Accès rapides</h2><div>{actions.map(({ label, path, icon: Icone }) => <button key={path} type="button" onClick={() => navigate(path)}><Icone size={16} aria-hidden="true" />{label}<ArrowRight size={15} aria-hidden="true" /></button>)}</div></section>}
      </div>
    </EmployeeLayout>
  )
}

function fuseauEntreprise(employee) {
  const fuseau = employee?.enterprise_timezone || employee?.enterprise?.timezone
  return isValidTimezone(fuseau) ? fuseau : 'UTC'
}

function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Bonjour'
  if (hour < 18) return 'Bon après-midi'
  return 'Bonsoir'
}

function formatPayslipPeriod(start, end) {
  if (!start || !end) return '—'
  const s = new Date(start)
  const e = new Date(end)
  if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()) {
    return s.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
  }
  return `${s.toLocaleDateString('fr-FR')} → ${e.toLocaleDateString('fr-FR')}`
}
