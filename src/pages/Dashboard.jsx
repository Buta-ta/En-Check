import { findMissingExitEntries } from '../services/missingExits'
// ═══════════════════════════════════════════════════════════
// 📊 PAGE DASHBOARD AFROFUTURISTE ENRICHI
// Avec conflits absence/pointage intégrés + Notifications + ANIMATIONS
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useTheme } from '../contexts/ThemeContext'
import DashboardExperience from '../components/DashboardExperience'
import EnCheckBrandMark from '../components/EnCheckBrandMark'
import { useNavigate } from 'react-router-dom'
import useNotifications from '../hooks/useNotifications'
import HolidayService from '../services/holidayService'
import FeatureService, { FEATURES } from '../services/featureService'
import useRealtimeNotifications from '../hooks/useRealtimeNotifications'
import NotificationPermissionPrompt from '../components/NotificationPermissionPrompt'

// ✅ NOUVEAUX IMPORTS POUR ANIMATIONS
import useTabAnimations from '../hooks/useTabAnimations'




import {
  Building2,
  Users,
  Clock,
  Coffee,
  LogOut,
  Plus,
  ChevronRight,
  Shield,
  FileText,
  Calendar,
  CalendarOff,
  CalendarDays,
  AlertTriangle,
  Menu,
  X,
  Zap,
  Activity,
  ArrowRight,
  UserCheck,
  UserX,
  Timer,
  Camera,
  BellRing,
  CheckCircle2,
  LogIn,
  LogOut as LogOutIcon,
  ShieldCheck,
  Ban,
  TrendingUp,
  FileSearch,
  Users2,
  MapPin,
  Settings,
  Wallet,
  ClipboardList,
  UsersRound,
  Sparkles,
  Bell,
  Volume2,
  VolumeX,
  Globe,
  Radio,
} from 'lucide-react'
import { formaterHeureLocale, jourLocal } from '../utils/timezoneUtils'
import { compterRetardsDuJour, listerRetardsDuJour } from '../services/hoursCalculator'
import { construirePauses, estPauseReelleEffectuee } from '../services/pausesService'
import { construirePresentsAujourdhui } from '../lib/etatPresence'
import { sessionsDuJour, tauxHoraireDepuisSalaire } from '../services/estimationBrut'
import CurrencyService from '../services/currencyService'

export { compterRetardsDuJour }

export default function Dashboard() {
  const [admin, setAdmin] = useState(null)
  const [entreprises, setEntreprises] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [currentTime, setCurrentTime] = useState(new Date())

  const [modulePlanning, setModulePlanning] = useState(false)
  const [moduleRetards, setModuleRetards] = useState(false)
  //  Option payante « Retards », lue ENTREPRISE PAR ENTREPRISE : un super admin
  //  qui voit toutes les entreprises ne doit pas voir les retards de celles qui
  //  n'ont pas souscrit.
  const [retardsOptionActive, setRetardsOptionActive] = useState(false)
  const [moduleConges, setModuleConges] = useState(false)
  const [moduleHeuresSup, setModuleHeuresSup] = useState(false)
  const [moduleGeofencing, setModuleGeofencing] = useState(false)
  const [moduleCarteTempsReel, setModuleCarteTempsReel] = useState(false)
  const [moduleRecoFaciale, setModuleRecoFaciale] = useState(false)
  const [moduleFichesPaie, setModuleFichesPaie] = useState(false)
  const [moduleTaches, setModuleTaches] = useState(false)
  const [modulePredictions, setModulePredictions] = useState(false)
  // 💼 Les options payantes ajoutées après les modules historiques : chacune
  //    commande un écran à elle (ou un canal d'alerte), et chacune s'allume
  //    entreprise par entreprise depuis la fiche de l'entreprise.
  const [modulePointeuses, setModulePointeuses] = useState(false)
  const [modulePostePointage, setModulePostePointage] = useState(false)
  const [moduleRemunerations, setModuleRemunerations] = useState(false)
  const [moduleCoutSalarial, setModuleCoutSalarial] = useState(false)
  const [moduleConfigFiscale, setModuleConfigFiscale] = useState(false)
  const [, setModuleAlertesTelephone] = useState(false)
  const [, setModuleAlertesCourrier] = useState(false)

  const [stats, setStats] = useState({
    entreprises: 0, employes: 0, pointages: 0, presentsToday: 0,
    absentsToday: 0, congesToday: 0, retardsToday: 0, retardsListe: [], photosToday: 0,
    oublisSortie: 0, tauxPresence: 0, conflitsPending: 0,
    presentsAujourdhui: [],
    employesPhotos: [],
    pointesDuJour: [],
    masseSalariale: null,
  })

  const [recentActivity, setRecentActivity] = useState([])
  const [, setAlerts] = useState([])
  const [topEntreprises, setTopEntreprises] = useState([])

  const [conflictsPending, setConflictsPending] = useState([])
  const [showConflictModal, setShowConflictModal] = useState(false)
  const [selectedConflict, setSelectedConflict] = useState(null)
  const [conflictNote, setConflictNote] = useState('')
  const [resolvingConflict, setResolvingConflict] = useState(false)

  const [scheduleRequestsPending, setScheduleRequestsPending] = useState([])
  const [processingScheduleRequestId, setProcessingScheduleRequestId] = useState(null)
  const [forgottenExitItems, setForgottenExitItems] = useState([])
  const [savingForgottenExitId, setSavingForgottenExitId] = useState(null)
  const [pausesToday, setPausesToday] = useState([])
  const [todayHoliday, setTodayHoliday] = useState(null)

  const navigate = useNavigate()
  const { darkMode, toggleTheme } = useTheme()
  const today = jourLocal(new Date()) || new Date().toISOString().split('T')[0]

  // ═══ NOTIFICATIONS HOOK ═══
  const {
    notifications,
    unreadCount,
    actionCount,
    hasHighPriority,
    markAsRead,
    markAllAsRead,
    refresh: refreshNotifications,
  } = useNotifications(admin)
  useRealtimeNotifications(admin)

  // ✅ Mémoriser l'objet des modules activés pour éviter que `setCurrentTime`
  //    (appelé chaque seconde) ne déclenche en boucle `useTabAnimations`.
  const enabledModulesForTabs = useMemo(() => ({
    moduleConges,
    modulePlanning,
    moduleTaches,
    moduleGeofencing,
    moduleRetards,
    moduleHeuresSup,
    moduleFichesPaie,
    modulePredictions
  }), [
    moduleConges,
    modulePlanning,
    moduleTaches,
    moduleGeofencing,
    moduleRetards,
    moduleHeuresSup,
    moduleFichesPaie,
    modulePredictions
  ])

  const {
    tabStates,
  } = useTabAnimations(
    admin,
    admin?.selectedEnterprise?.id || admin?.enterprise_id,
    enabledModulesForTabs
  )

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const adminData = localStorage.getItem('admin')
    if (!adminData) { navigate('/login'); return }
    const parsedAdmin = JSON.parse(adminData)
    setAdmin(parsedAdmin)
    loadData(parsedAdmin)
  }, [navigate])

  const loadData = async (adminData) => {
    setLoading(true)
    setLoadError(null)
    try {
      const isSuperAdmin = adminData.role === 'super_admin'
      const selectedEnterprise = adminData.selectedEnterprise
      const enterpriseId = selectedEnterprise?.id || adminData.enterprise_id

      if (isSuperAdmin) {
        const { data: entreprisesData, error: entErr } = await supabase
          .from('enterprises')
          .select('*, employees!employees_enterprise_id_fkey(count)')
          .eq('is_active', true)
          .order('name')
        if (entErr) throw entErr
        const list = entreprisesData || []
        setEntreprises(list)

        // Synchroniser la liste des entreprises dans admin + localStorage
        // pour que le sélecteur d'entreprise (EnterpriseSwitcher) et les
        // onglets (Config Fiscale, Fiches de Paie, etc.) y aient toujours accès.
        const lastId =
          (adminData.id && localStorage.getItem(`last_enterprise_id_${adminData.id}`)) ||
          localStorage.getItem('last_enterprise_id')
        const resolvedSelected =
          (selectedEnterprise?.id && list.find(e => e.id === selectedEnterprise.id)) ||
          (lastId && list.find(e => e.id === lastId)) ||
          selectedEnterprise ||
          null

        const syncedAdmin = {
          ...adminData,
          entreprises: list,
          selectedEnterprise: resolvedSelected,
          isMultiEntreprise: list.length > 1,
        }
        setAdmin(syncedAdmin)
        localStorage.setItem('admin', JSON.stringify(syncedAdmin))

        if (resolvedSelected) {
          await loadSingleEnterpriseDashboard(resolvedSelected.id, list.length, true)
        } else {
          await loadGlobalSuperAdminDashboard(list)
          setModulePlanning(true)
          setModuleRetards(true)
          setModuleConges(true)
          setModuleHeuresSup(true)
          setModuleGeofencing(true)
          setModuleCarteTempsReel(true)
          setModuleRecoFaciale(true)
          setModuleFichesPaie(true)
          setModuleTaches(true)
          setModulePredictions(true)
          setModulePointeuses(true)
          setModulePostePointage(true)
          setModuleRemunerations(true)
          setModuleCoutSalarial(true)
          setModuleConfigFiscale(true)
          setModuleAlertesTelephone(true)
          setModuleAlertesCourrier(true)
        }
      } else {
        if (enterpriseId) {
          const { data: entrepriseData, error: entErr } = await supabase
            .from('enterprises').select('*').eq('id', enterpriseId).single()
          if (entErr) throw entErr

          // Une entreprise reste affichée dans la barre pour les admins et
          // responsables rattachés à un seul établissement.
          setEntreprises(entrepriseData ? [entrepriseData] : [])
          if (entrepriseData) {
            setAdmin(prev => ({
              ...prev,
              enterprise_name: entrepriseData.name,
              selectedEnterprise: entrepriseData,
            }))
            setModulePlanning(entrepriseData.module_planning || false)
            setModuleRetards(entrepriseData.module_retards || false)
            setModuleConges(entrepriseData.module_conges || false)
            setModuleGeofencing(entrepriseData.module_geolocalisation || false)
            setModuleHeuresSup(entrepriseData.module_heures_supplementaires || false)
            setModuleCarteTempsReel(entrepriseData.module_carte_temps_reel || false)
            setModuleRecoFaciale(entrepriseData.module_reconnaissance_faciale || false)
            setModuleTaches(entrepriseData.module_taches || false)
            setModulePredictions(entrepriseData.module_predictions || false)
            setModulePointeuses(entrepriseData.module_pointeuses || false)
            setModulePostePointage(entrepriseData.module_poste_pointage || false)
            setModuleRemunerations(entrepriseData.module_remunerations || false)
            setModuleCoutSalarial(entrepriseData.module_cout_salarial || false)
            setModuleConfigFiscale(entrepriseData.module_config_fiscale || false)
            setModuleAlertesTelephone(entrepriseData.module_alertes_telephone || false)
            setModuleAlertesCourrier(entrepriseData.module_alertes_courrier || false)
            const hasFichesPaie = await FeatureService.hasFeature(enterpriseId, FEATURES.FICHES_PAIE)
            setModuleFichesPaie(hasFichesPaie)
          }
          await loadSingleEnterpriseDashboard(enterpriseId, adminData.entreprises?.length || 1, false)
        }
      }
    } catch (error) {
      console.error('Erreur chargement dashboard:', error)
      const message = error?.message || 'Impossible de charger les données du tableau de bord'
      setLoadError(message)
      // ═══════════════════════════════════════════════════════════════════
      // VD-01 — ÉTAT D'ERREUR HONNÊTE (anti-dashboard menteur)
      // ═══════════════════════════════════════════════════════════════════
      // POURQUOI : en cas d'échec réseau ou d'exception, les compteurs
      // restent à zéro. Afficher « Aucune alerte critique — La journée se
      // déroule normalement » produirait une fausse tranquillité. On
      // remplace donc explicitement la liste d'alertes par une alerte
      // d'erreur critique avec bouton « Réessayer ».
      setAlerts([
        {
          type: 'error',
          icon: AlertTriangle,
          color: '#EF4444',
          title: 'Impossible de charger les données',
          subtitle: 'Une erreur est survenue lors de la récupération de l’activité du jour.',
          action: 'Réessayer',
          actionFn: () => loadData(adminData),
        },
      ])
    }
    setLoading(false)
  }

  const loadConflicts = async (targetId) => {
    try {
      let conflictQuery = supabase
        .from('attendance_conflicts')
        .select(`*, employees (id, first_name, last_name, matricule, photo_url), absences (id, reason, start_date, end_date), attendances (id, check_time, check_type)`)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })

      if (targetId && targetId !== 'all') {
        conflictQuery = conflictQuery.eq('enterprise_id', targetId)
      }

      const { data } = await conflictQuery
      setConflictsPending(data || [])
      return data || []
    } catch (error) {
      console.error('Erreur chargement conflits:', error)
      return []
    }
  }

  const loadSingleEnterpriseDashboard = async (enterpriseId, entreprisesCount = 1) => {
    const startOfDay = new Date(`${today}T00:00:00`).toISOString()
    const endOfDay = new Date(`${today}T23:59:59`).toISOString()

    const [
      entrepriseRes, employesRes, pointagesTotalRes, attendancesTodayRes,
      absencesTodayRes, recentActivityRes, photosTodayRes, retardEmployeesRes,
      allEnterprisesRes,
      allAttendancesTodayRes,
      employeeSchedulesRes,
      defaultSchedulesRes,
    ] = await Promise.all([
      supabase.from('enterprises').select('*').eq('id', enterpriseId).single(),
      supabase.from('employees').select('id, first_name, last_name, matricule, photo_url, salaire_base').eq('enterprise_id', enterpriseId).eq('is_active', true),
      supabase.from('attendances').select('*', { count: 'exact', head: true }).eq('enterprise_id', enterpriseId),
      supabase.from('attendances').select(`id, employee_id, enterprise_id, check_time, check_type, is_auto_closed, employees (id, first_name, last_name, matricule, photo_url), pointages_photos (id, photo_url)`).eq('enterprise_id', enterpriseId).gte('check_time', startOfDay).lte('check_time', endOfDay).order('check_time', { ascending: false }),
      supabase.from('absences').select('id, employee_id, reason, status').eq('enterprise_id', enterpriseId).lte('start_date', today).gte('end_date', today),
      supabase.from('attendances').select(`id, employee_id, enterprise_id, check_time, check_type, is_auto_closed, employees (id, first_name, last_name, matricule, photo_url), pointages_photos (id, photo_url)`).eq('enterprise_id', enterpriseId).gte('check_time', startOfDay).lte('check_time', endOfDay).order('check_time', { ascending: false }).limit(16),
      supabase.from('attendances').select(`id, pointages_photos(id)`).eq('enterprise_id', enterpriseId).gte('check_time', startOfDay).lte('check_time', endOfDay),
      supabase.from('attendances').select(`id, employee_id, enterprise_id, check_time, check_type`).eq('enterprise_id', enterpriseId).eq('check_type', 'in').gte('check_time', startOfDay).lte('check_time', endOfDay).order('check_time', { ascending: true }),
      supabase.from('enterprises').select('id, name, logo_url, employees!employees_enterprise_id_fkey(count)').eq('is_active', true).order('name'),
      supabase.from('attendances').select('id, employee_id, enterprise_id').gte('check_time', startOfDay).lte('check_time', endOfDay).limit(5000),
      supabase.from('employee_schedules').select('*, work_schedules(*)').eq('is_active', true),
      supabase.from('work_schedules').select('*').eq('enterprise_id', enterpriseId).eq('is_default', true).eq('is_active', true),
    ])

    if (employesRes.error) throw employesRes.error
    if (attendancesTodayRes.error) throw attendancesTodayRes.error

    const entrepriseData = entrepriseRes.data
    const employesData = employesRes.data || []
    const attendancesToday = attendancesTodayRes.data || []
    const absencesToday = absencesTodayRes.data || []
    const recentData = recentActivityRes.data || []
    const photosData = photosTodayRes.data || []
    const retardEntries = retardEmployeesRes.data || []

    if (entrepriseData) {
      setModulePlanning(entrepriseData.module_planning || false)
      setModuleRetards(entrepriseData.module_retards || false)
      setModuleConges(entrepriseData.module_conges || false)
      setModuleGeofencing(entrepriseData.module_geolocalisation || false)
      setModuleCarteTempsReel(entrepriseData.module_carte_temps_reel || false)
      setModuleRecoFaciale(entrepriseData.module_reconnaissance_faciale || false)
      setModuleTaches(entrepriseData.module_taches || false)
      setModulePredictions(entrepriseData.module_predictions || false)
      const hasFichesPaie = await FeatureService.hasFeature(enterpriseId, FEATURES.FICHES_PAIE)
      setModuleFichesPaie(hasFichesPaie)
    }

    const allEnterprises = allEnterprisesRes.data || []
    const allAttendancesToday = allAttendancesTodayRes.data || []

    const employeeIdsWithAttendance = new Set(attendancesToday.map(a => a.employee_id))
    const employeeIdsOnLeave = new Set(absencesToday.map(a => a.employee_id))

    const presentsToday = employeeIdsWithAttendance.size
    const congesToday = absencesToday.length
    const absentsToday = employesData.filter(emp => !employeeIdsWithAttendance.has(emp.id) && !employeeIdsOnLeave.has(emp.id)).length
    const photosToday = photosData.filter(a => a.pointages_photos?.length > 0).length
    // Alerte de sortie manquante, seuil configuré commun (pas une estimation).
    const missingExitEntries = await findMissingExitEntries(attendancesToday, { enterpriseId })
    const oublisSortie = missingExitEntries.length
    setForgottenExitItems(
      missingExitEntries.map((d) => ({
        id: d.row.id,
        employee_id: d.row.employee_id,
        enterprise_id: d.row.enterprise_id || enterpriseId,
        check_time: d.row.check_time,
        employee: d.row.employees,
      }))
    )
    // Heure locale de l'entreprise + respect du planning personnalisé ou par défaut de chaque employé.
    const empSchedData = employeeSchedulesRes?.data || []
    const defSchedData = defaultSchedulesRes?.data || []
    const retardsOptionActive = Boolean(entrepriseData?.module_retards)
    setRetardsOptionActive(retardsOptionActive)
    const retardsToday = retardsOptionActive
      ? compterRetardsDuJour(retardEntries, empSchedData, defSchedData, today)
      : 0
    const retardsListe = retardsOptionActive ? listerRetardsDuJour(retardEntries, empSchedData, defSchedData, today) : []
    const tauxPresence = employesData.length > 0 ? Math.round((presentsToday / employesData.length) * 100) : 0

    const conflictsData = await loadConflicts(enterpriseId)
    const conflitsPending = conflictsData.length

    const scheduleRequests = await loadScheduleRequests(enterpriseId)
    const todayHolidayData = await loadTodayHoliday(enterpriseId)
    await loadDashboardPauses(enterpriseId, attendancesToday, empSchedData, defSchedData)

    //  Pointés aujourd'hui : même découpage entrée / sortie et même taux horaire
    //  que la page Pointages (services/estimationBrut). Les pauses ne sont pas
    //  encore déduites ici : l'estimation de l'accueil peut donc être un peu plus haute.
    let parametresPaie = null
    let parametresPaieLisibles = true
    try {
      const { data, error } = await supabase.from('payroll_settings').select('currency, hourly_divisor').eq('enterprise_id', enterpriseId).maybeSingle()
      if (error) throw error
      parametresPaie = data || null
    } catch {
      parametresPaieLisibles = false
    }
    const deviseEntreprise = CurrencyService.resolveCurrency({ enterprise: entrepriseData, settings: parametresPaie })
    const salairesParEmploye = new Map(employesData.map((e) => [e.id, e.salaire_base]))
    const pointagesParEmploye = new Map()
    for (const a of attendancesToday) {
      if (!a.employee_id) continue
      if (!pointagesParEmploye.has(a.employee_id)) pointagesParEmploye.set(a.employee_id, [])
      pointagesParEmploye.get(a.employee_id).push(a)
    }
    const pointesDuJour = [...pointagesParEmploye.entries()].map(([id, lignes]) => {
      const session = sessionsDuJour(lignes)
      const emp = lignes.find((l) => l.employees)?.employees || {}
      const photoPointage = lignes.find((l) => l.pointages_photos?.[0]?.photo_url)?.pointages_photos[0].photo_url
      const tauxHoraire = tauxHoraireDepuisSalaire({
        salaireBase: salairesParEmploye.get(id),
        hourlyDivisor: parametresPaie?.hourly_divisor,
        devise: deviseEntreprise,
        lectureOk: parametresPaieLisibles,
      })
      return {
        id,
        prenom: emp.first_name || '',
        nomComplet: [emp.first_name, emp.last_name].filter(Boolean).join(' ').trim(),
        photo: photoPointage || emp.photo_url || null,
        cumuleSecondes: session.cumuleSecondes,
        debutSessionMs: session.debutSessionMs,
        premiereEntreeMs: session.premiereEntreeMs,
        tauxHoraire,
        devise: deviseEntreprise,
      }
    }).filter((p) => p.premiereEntreeMs != null)
      .sort((a, b) => a.premiereEntreeMs - b.premiereEntreeMs)

    setStats({ entreprises: entreprisesCount, employes: employesData.length, pointesDuJour, pointages: pointagesTotalRes.count || 0, presentsToday, absentsToday, congesToday, retardsToday, retardsListe, photosToday, oublisSortie, tauxPresence, conflitsPending, presentsAujourdhui: construirePresentsAujourdhui(attendancesToday), employesPhotos: employesData.map((e) => ({ id: e.id, nom: `${e.first_name || ''} ${e.last_name || ''}`.trim(), photo: e.photo_url || null })), masseSalariale: employesData.reduce((somme, e) => somme + (Number(e.salaire_base) || 0), 0) })

    setRecentActivity(recentData.map(item => {
      const isEntry = String(item.check_type || '').toLowerCase() === 'in'
      const isLate = isEntry && retardsOptionActive && compterRetardsDuJour(
        [{ ...item, enterprise_id: item.enterprise_id || enterpriseId }],
        empSchedData,
        defSchedData,
        today
      ) > 0
      return {
        id: item.id,
        employee_id: item.employee_id,
        enterprise_id: item.enterprise_id || enterpriseId,
        type: item.check_type,
        time: item.check_time,
        employee: item.employees,
        hasPhoto: item.pointages_photos?.length > 0,
        photoUrl: item.pointages_photos?.[0]?.photo_url || null,
        isAutoClosed: Boolean(item.is_auto_closed),
        isLate,
      }
    }))

    buildAlerts(
      retardsToday,
      oublisSortie,
      absentsToday,
      congesToday,
      conflitsPending,
      scheduleRequests.length,
      todayHolidayData
    )
    const top = allEnterprises.map(ent => {
      const eeCount = ent.employees?.[0]?.count || 0
      const entAtts = allAttendancesToday.filter(a => a.enterprise_id === ent.id)
      const entPresents = new Set(entAtts.map(a => a.employee_id)).size
      const rate = eeCount > 0 ? Math.round((entPresents / eeCount) * 100) : 0
      return {
        id: ent.id,
        name: ent.name,
        logo_url: ent.logo_url,
        employeesCount: eeCount,
        presentsToday: entPresents,
        tauxPresence: rate,
      }
    }).sort((a, b) => b.tauxPresence - a.tauxPresence).slice(0, 5)

    setTopEntreprises(top)
  }

  const loadGlobalSuperAdminDashboard = async (entreprisesData) => {
    const startOfDay = new Date(`${today}T00:00:00`).toISOString()
    const endOfDay = new Date(`${today}T23:59:59`).toISOString()

    const [
      employesCountRes, pointagesTotalRes, attendancesTodayRes,
      absencesTodayRes, recentActivityRes, photosTodayRes, retardEntriesRes,
      employeeSchedulesRes, defaultSchedulesRes,
    ] = await Promise.all([
      supabase.from('employees').select('*', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('attendances').select('*', { count: 'exact', head: true }),
      supabase.from('attendances').select(`id, employee_id, enterprise_id, check_time, check_type, is_auto_closed, employees (id, first_name, last_name, matricule, photo_url), pointages_photos (id, photo_url)`).gte('check_time', startOfDay).lte('check_time', endOfDay).order('check_time', { ascending: false }),
      supabase.from('absences').select('id, employee_id, reason, status, enterprise_id').lte('start_date', today).gte('end_date', today),
      supabase.from('attendances').select(`id, employee_id, enterprise_id, check_time, check_type, is_auto_closed, employees (id, first_name, last_name, matricule, photo_url), pointages_photos (id, photo_url)`).gte('check_time', startOfDay).lte('check_time', endOfDay).order('check_time', { ascending: false }).limit(16),
      supabase.from('attendances').select(`id, pointages_photos(id)`).gte('check_time', startOfDay).lte('check_time', endOfDay),
      supabase.from('attendances').select(`id, employee_id, enterprise_id, check_time, check_type`).eq('check_type', 'in').gte('check_time', startOfDay).lte('check_time', endOfDay).order('check_time', { ascending: true }),
      supabase.from('employee_schedules').select('*, work_schedules(*)').eq('is_active', true),
      supabase.from('work_schedules').select('*').eq('is_default', true).eq('is_active', true),
    ])

    if (employesCountRes.error) throw employesCountRes.error
    if (attendancesTodayRes.error) throw attendancesTodayRes.error

    const attendancesToday = attendancesTodayRes.data || []
    const absencesToday = absencesTodayRes.data || []
    const recentData = recentActivityRes.data || []
    const photosData = photosTodayRes.data || []
    const retardEntries = retardEntriesRes.data || []

    const employeeIdsWithAttendance = new Set(attendancesToday.map(a => a.employee_id))
    const employeeIdsOnLeave = new Set(absencesToday.map(a => a.employee_id))

    const totalEmployes = employesCountRes.count || 0
    const presentsToday = employeeIdsWithAttendance.size
    const congesToday = absencesToday.length
    const absentsToday = Math.max(totalEmployes - presentsToday - employeeIdsOnLeave.size, 0)
    const photosToday = photosData.filter(a => a.pointages_photos?.length > 0).length
    // Alerte de sortie manquante, seuil configuré commun (pas une estimation).
    const missingExitEntries = await findMissingExitEntries(attendancesToday)
    const oublisSortie = missingExitEntries.length
    setForgottenExitItems(
      missingExitEntries.map((d) => ({
        id: d.row.id,
        employee_id: d.row.employee_id,
        enterprise_id: d.row.enterprise_id,
        check_time: d.row.check_time,
        employee: d.row.employees,
      }))
    )
    // Heure locale de l'entreprise + respect du planning personnalisé ou par défaut de chaque employé.
    const empSchedData = employeeSchedulesRes?.data || []
    const defSchedData = defaultSchedulesRes?.data || []
    const entreprisesAvecRetards = new Set(
      (entreprisesData || []).filter((ent) => ent.module_retards).map((ent) => ent.id),
    )
    const retardsAutorises = (entId) => entreprisesAvecRetards.has(entId)
    setRetardsOptionActive(entreprisesAvecRetards.size > 0)
    const retardsListe = listerRetardsDuJour(
      retardEntries.filter((a) => retardsAutorises(a.enterprise_id)),
      empSchedData,
      defSchedData,
      today
    )
    const retardsToday = retardsListe.length
    const tauxPresence = totalEmployes > 0 ? Math.round((presentsToday / totalEmployes) * 100) : 0

    const conflictsData = await loadConflicts(null)
    const conflitsPending = conflictsData.length
    const scheduleRequests = await loadScheduleRequests(null)
    setTodayHoliday(null)
    await loadDashboardPauses(null, attendancesToday, empSchedData, defSchedData)

    setStats({ entreprises: entreprisesData.length || 0, employes: totalEmployes, pointages: pointagesTotalRes.count || 0, presentsToday, absentsToday, congesToday, retardsToday, retardsListe, photosToday, oublisSortie, tauxPresence, conflitsPending, presentsAujourdhui: construirePresentsAujourdhui(attendancesToday), employesPhotos: [], masseSalariale: null })

    setRecentActivity(recentData.map(item => {
      const isEntry = String(item.check_type || '').toLowerCase() === 'in'
      const isLate = isEntry && retardsAutorises(item.enterprise_id) && compterRetardsDuJour(
        [item],
        empSchedData,
        defSchedData,
        today
      ) > 0
      return {
        id: item.id,
        employee_id: item.employee_id,
        enterprise_id: item.enterprise_id,
        type: item.check_type,
        time: item.check_time,
        employee: item.employees,
        hasPhoto: item.pointages_photos?.length > 0,
        photoUrl: item.pointages_photos?.[0]?.photo_url || null,
        isAutoClosed: Boolean(item.is_auto_closed),
        isLate,
      }
    }))

    buildAlerts(
      retardsToday,
      oublisSortie,
      absentsToday,
      congesToday,
      conflitsPending,
      scheduleRequests.length,
      null
    )

    const top = entreprisesData.map(ent => {
      const eeCount = ent.employees?.[0]?.count || 0
      const entAtts = attendancesToday.filter(a => a.enterprise_id === ent.id)
      const entPresents = new Set(entAtts.map(a => a.employee_id)).size
      const rate = eeCount > 0 ? Math.round((entPresents / eeCount) * 100) : 0
      return { id: ent.id, name: ent.name, logo_url: ent.logo_url, employeesCount: eeCount, presentsToday: entPresents, tauxPresence: rate }
    }).sort((a, b) => b.tauxPresence - a.tauxPresence).slice(0, 5)

    setTopEntreprises(top)
  }

  const buildAlerts = (
    retardsToday,
    oublisSortie,
    absentsToday = 0,
    congesToday = 0,
    conflitsPending = 0,
    scheduleRequestsPendingCount = 0,
    holidayData = null
  ) => {
    const generatedAlerts = []

    if (holidayData) {
      generatedAlerts.push({
        type: 'holiday',
        icon: Calendar,
        color: '#8B5CF6',
        title: `Aujourd'hui : ${holidayData.name}`,
        subtitle: 'Jour férié actif pour cette entreprise',
        action: 'Voir les jours fériés',
        actionFn: () => navigate('/jours-feries')
      })
    }

    if (scheduleRequestsPendingCount > 0) {
      generatedAlerts.push({
        type: 'schedule_request',
        icon: CalendarDays,
        color: '#6366F1',
        title: `${scheduleRequestsPendingCount} demande${scheduleRequestsPendingCount > 1 ? 's' : ''} de modification d'horaires`,
        subtitle: 'Des employés souhaitent modifier leur planning',
        action: 'Voir le planning',
        actionFn: () => navigate('/planning')
      })
    }

    if (conflitsPending > 0) {
      generatedAlerts.push({
        type: 'conflict',
        icon: ShieldCheck,
        color: '#F97316',
        title: `${conflitsPending} conflit${conflitsPending > 1 ? 's' : ''} absence/pointage`,
        subtitle: 'Des employés ont pointé pendant une absence déclarée',
        action: 'Voir les conflits',
        actionFn: () => navigate('/pointages')
      })
    }

    if (retardsToday > 0) {
      generatedAlerts.push({
        type: 'warning',
        icon: AlertTriangle,
        color: '#EF4444',
        title: `${retardsToday} retard${retardsToday > 1 ? 's' : ''} aujourd'hui`,
        subtitle: 'Des employés ont pointé après l\'heure prévue'
      })
    }

    if (oublisSortie > 0) {
      generatedAlerts.push({
        type: 'warning',
        icon: Clock,
        color: '#F59E0B',
        title: `${oublisSortie} oubli${oublisSortie > 1 ? 's de sortie' : ' de sortie'}`,
        subtitle: 'Des pointages ont été auto-fermés'
      })
    }

    if (absentsToday > 0) {
      generatedAlerts.push({
        type: 'info',
        icon: UserX,
        color: '#6B7280',
        title: `${absentsToday} absent${absentsToday > 1 ? 's' : ''} aujourd'hui`,
        subtitle: 'Employés sans pointage ni congé déclaré'
      })
    }

    if (congesToday > 0) {
      generatedAlerts.push({
        type: 'success',
        icon: CalendarOff,
        color: '#8B5CF6',
        title: `${congesToday} en congé / maladie`,
        subtitle: 'Absences planifiées ou justifiées'
      })
    }

    if (generatedAlerts.length === 0) {
      generatedAlerts.push({
        type: 'success',
        icon: CheckCircle2,
        color: '#10B981',
        title: 'Aucune alerte critique',
        subtitle: 'La journée se déroule normalement'
      })
    }

    setAlerts(generatedAlerts)
  }

  const canManageConflict = ['admin', 'manager', 'super_admin'].includes(admin?.role)

  const openConflictModal = (conflict) => {
    setSelectedConflict(conflict)
    setConflictNote('')
    setShowConflictModal(true)
  }

  const resolveConflict = async (action) => {
    if (!selectedConflict) return
    setResolvingConflict(true)
    try {
      const conflictId = selectedConflict.id
      const absenceId = selectedConflict.absence_id

      if (action === 'kept_absence') {
        const { error } = await supabase.from('attendance_conflicts').update({ status: 'resolved', resolution_action: 'kept_absence', notes: conflictNote || 'Absence maintenue malgré le pointage', resolved_by: admin.id, resolved_at: new Date().toISOString() }).eq('id', conflictId)
        if (error) throw error
      } else if (action === 'cancelled_absence') {
        const { error: delError } = await supabase.from('absences').delete().eq('id', absenceId)
        if (delError) throw delError
        const { error } = await supabase.from('attendance_conflicts').update({ status: 'resolved', resolution_action: 'cancelled_absence', notes: conflictNote || 'Absence annulée suite au pointage', resolved_by: admin.id, resolved_at: new Date().toISOString() }).eq('id', conflictId)
        if (error) throw error
      } else if (action === 'ignored_conflict') {
        const { error } = await supabase.from('attendance_conflicts').update({ status: 'ignored', resolution_action: 'ignored_conflict', notes: conflictNote || 'Conflit ignoré', resolved_by: admin.id, resolved_at: new Date().toISOString() }).eq('id', conflictId)
        if (error) throw error
      }

      setShowConflictModal(false)
      setSelectedConflict(null)
      setConflictNote('')
      loadData(admin)
      refreshNotifications()
    } catch (error) {
      console.error('Erreur résolution:', error)
    }
    setResolvingConflict(false)
  }

  const handleQuickScheduleRequest = async (request, decision) => {
    if (!request?.id || !admin || !['approved', 'rejected'].includes(decision)) return
    setProcessingScheduleRequestId(request.id)
    try {
      if (decision === 'approved') {
        const payload = {
          employee_id: request.employee_id,
          schedule_id: request.use_custom_hours ? null : request.requested_schedule_id || null,
          use_custom_hours: Boolean(request.use_custom_hours),
          custom_start_time: request.use_custom_hours ? request.requested_start_time : null,
          custom_end_time: request.use_custom_hours ? request.requested_end_time : null,
          custom_break_start: request.use_custom_hours && request.requested_has_break ? request.requested_break_start : null,
          custom_break_end: request.use_custom_hours && request.requested_has_break ? request.requested_break_end : null,
          custom_has_break: request.use_custom_hours ? Boolean(request.requested_has_break) : true,
          custom_work_days: request.use_custom_hours ? request.requested_work_days : null,
          is_active: true,
          updated_at: new Date().toISOString(),
        }
        const { error: scheduleError } = await supabase
          .from('employee_schedules')
          .upsert(payload, { onConflict: 'employee_id' })
        if (scheduleError) throw scheduleError
      }

      const { error: requestError } = await supabase
        .from('schedule_change_requests')
        .update({
          status: decision,
          admin_comment: decision === 'approved' ? 'Approuvée depuis le Dashboard' : 'Refusée depuis le Dashboard',
          reviewed_by: admin.id,
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', request.id)

      if (requestError) throw requestError
      await loadData(admin)
      refreshNotifications()
    } catch (error) {
      console.error('Erreur traitement rapide demande horaire:', error)
    } finally {
      setProcessingScheduleRequestId(null)
    }
  }

  const confirmForgottenExit = async (item, exitTimeStr = '18:00') => {
    if (!item?.employee_id || !item?.enterprise_id) return false
    setSavingForgottenExitId(item.id)
    try {
      const checkTimeIso = new Date(`${today}T${exitTimeStr || '18:00'}:00`).toISOString()
      const { error } = await supabase.from('attendances').insert({
        employee_id: item.employee_id,
        enterprise_id: item.enterprise_id,
        check_type: 'out',
        check_time: checkTimeIso,
      })
      if (error) throw error
      await loadData(admin)
      refreshNotifications()
      return true
    } catch (error) {
      console.error('Erreur régularisation sortie manquante:', error)
      return false
    } finally {
      setSavingForgottenExitId(null)
    }
  }

  const loadScheduleRequests = async (targetId) => {
    try {
      let query = supabase
        .from('schedule_change_requests')
        .select(`
        *,
        employees (id, first_name, last_name, matricule, photo_url)
      `)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })

      if (targetId && targetId !== 'all') {
        query = query.eq('enterprise_id', targetId)
      }

      const { data, error } = await query
      if (error) throw error

      setScheduleRequestsPending(data || [])
      return data || []
    } catch (error) {
      console.error('Erreur chargement demandes horaires:', error)
      setScheduleRequestsPending([])
      return []
    }
  }

  const loadTodayHoliday = async (enterpriseId) => {
    try {
      if (!enterpriseId || enterpriseId === 'all') {
        setTodayHoliday(null)
        return null
      }

      const holiday = await HolidayService.isHoliday(enterpriseId, today)
      setTodayHoliday(holiday || null)
      return holiday || null
    } catch (error) {
      console.error('Erreur chargement jour férié du jour:', error)
      setTodayHoliday(null)
      return null
    }
  }

  const loadDashboardPauses = async (enterpriseId, attendancesToday = [], empSchedData = [], defSchedData = []) => {
    try {
      const entArg = !enterpriseId || enterpriseId === 'all' ? null : enterpriseId
      let directQuery = supabase
        .from('encheck_pauses')
        .select('*, employees(id, first_name, last_name, matricule, photo_url)')
        .eq('jour', today)
      if (entArg) directQuery = directQuery.eq('enterprise_id', entArg)

      const [rpcRes, directRes] = await Promise.all([
        supabase
          .rpc('encheck_pauses_lire', { p_enterprise: entArg, p_du: today, p_au: today })
          .then((r) => r)
          .catch(() => ({ data: [] })),
        directQuery.then((r) => r).catch(() => ({ data: [] })),
      ])

      const rows = (rpcRes?.data && rpcRes.data.length > 0) ? rpcRes.data : (directRes?.data || [])
      const basePauses = construirePauses(rows).paies || []

      const empById = new Map()
      for (const a of attendancesToday || []) {
        if (!a?.employee_id) continue
        if (a.employees) empById.set(a.employee_id, a.employees)
      }
      // Les lignes du joint direct (et, si un jour l'RPC ajoute le join,
      // les lignes RPC) peuvent porter employees (photo de profil) pour
      // un employé qui n'a pas pointé aujourd'hui.
      for (const row of [...(directRes?.data || []), ...(rpcRes?.data || [])]) {
        const empId = row?.employee_id || row?.employe_id
        if (empId && row?.employees && !empById.has(empId)) {
          empById.set(empId, row.employees)
        }
      }

      const empSchedMap = new Map()
      for (const es of empSchedData || []) {
        if (es?.employee_id && !empSchedMap.has(es.employee_id)) empSchedMap.set(es.employee_id, es)
      }
      const defSchedByEnt = new Map()
      for (const ws of defSchedData || []) {
        if (ws?.enterprise_id && !defSchedByEnt.has(ws.enterprise_id)) defSchedByEnt.set(ws.enterprise_id, ws)
      }

      const hasPlannedBreakForEmp = (empId, entId) => {
        const es = empSchedMap.get(empId)
        if (es) {
          return es.use_custom_hours ? Boolean(es.custom_has_break) : Boolean(es.work_schedules?.has_break)
        }
        const def = defSchedByEnt.get(entId)
        return Boolean(def?.has_break)
      }

      // L'historique des pauses du jour ne concerne QUE les pauses réellement effectuées (non présumées).
      // Aucun intervalle entre deux pointages d'entrée/sortie (`attendances`) ni aucune pause présumée
      // de la grille horaire n'est considéré comme une pause réellement effectuée.
      const enriched = basePauses
        .filter((p) => estPauseReelleEffectuee(p))
        .map((p) => {
          const emp = empById.get(p.employe_id)
          const planned = hasPlannedBreakForEmp(p.employe_id, p.enterprise_id || entArg)
          return {
            ...p,
            employe: p.employe || `${emp?.first_name || ''} ${emp?.last_name || ''}`.trim() || 'Employé',
            matricule: p.matricule || emp?.matricule || '',
            photo: emp?.photo_url || null,
            debutHHMM: p.debutISO ? formaterHeureLocale(p.debutISO) : p.debutHHMM,
            finHHMM: p.finISO ? formaterHeureLocale(p.finISO) : p.finHHMM,
            estNonPlanifiee: !planned,
          }
        })

      // L'RPC encheck_pauses_lire retourne l'employé à plat, SANS photo :
      // on rattrape les photos de profil manquantes en une seule requête.
      const idsSansPhoto = [...new Set(
        enriched.filter((p) => !p.photo && p.employe_id).map((p) => p.employe_id)
      )]
      if (idsSansPhoto.length > 0) {
        const { data: photosEmp } = await supabase
          .from('employees')
          .select('id, photo_url')
          .in('id', idsSansPhoto)
        const photoParId = new Map((photosEmp || []).map((e) => [e.id, e.photo_url || null]))
        for (const p of enriched) {
          if (!p.photo && p.employe_id) p.photo = photoParId.get(p.employe_id) || null
        }
      }

      setPausesToday(enriched)
    } catch (err) {
      console.error('Erreur chargement pauses dashboard:', err)
      setPausesToday([])
    }
  }

  // Le chip « N ayant pointé aujourd'hui » de la bannière se met à jour
  // SANS recharger la page : à chaque pointage du jour (entrée ou sortie),
  // on relit seulement les pointages du jour — même mécanique que la
  // bannière des pauses (canal dashboard_pauses_live). Le décompte
  // d'absents suit pour rester cohérent (effectif − présents − congés).
  const refreshPresenceLive = useCallback(async (adminData) => {
    const estSuper = adminData?.role === 'super_admin'
    const entId = adminData?.selectedEnterprise?.id
      || (estSuper ? null : adminData?.enterprise_id)
      || null
    if (!estSuper && !entId) return
    try {
      const todayLocal = jourLocal(new Date()) || new Date().toISOString().split('T')[0]
      const startOfDay = new Date(`${todayLocal}T00:00:00`).toISOString()
      const endOfDay = new Date(`${todayLocal}T23:59:59`).toISOString()
      let requete = supabase
        .from('attendances')
        .select('id, employee_id, check_time, employees (id, first_name, last_name, matricule, photo_url), pointages_photos (id, photo_url)')
        .gte('check_time', startOfDay)
        .lte('check_time', endOfDay)
        .order('check_time', { ascending: false })
      if (entId) requete = requete.eq('enterprise_id', entId)
      const res = await requete
      if (res.error) throw res.error
      const presents = construirePresentsAujourdhui(res.data || [])
      const nb = presents.length
      setStats((prev) => ({
        ...prev,
        presentsToday: nb,
        presentsAujourdhui: presents,
        absentsToday: Math.max((Number(prev.employes) || 0) - nb - (Number(prev.congesToday) || 0), 0),
      }))
    } catch (err) {
      console.error('Erreur présence temps réel:', err)
    }
  }, [])

  useEffect(() => {
    if (!admin) return undefined
    const targetEnterpriseId = admin.selectedEnterprise?.id || admin.enterprise_id || null
    const channel = supabase
      .channel('dashboard_pauses_live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'encheck_pauses' },
        () => {
          loadDashboardPauses(targetEnterpriseId)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [admin])

  // Pointages en direct : canal sur `attendances`. Seuls les événements
  // touchant une ligne du jour déclenchent une relecture (debounce 1,2 s
  // pour regrouper les rafales entrée/sortie).
  useEffect(() => {
    if (!admin) return undefined
    const estSuper = admin.role === 'super_admin'
    const entId = admin.selectedEnterprise?.id || (estSuper ? null : admin.enterprise_id) || null
    if (!estSuper && !entId) return undefined
    let minute = null
    const demander = () => {
      if (minute) return
      minute = setTimeout(() => {
        minute = null
        refreshPresenceLive(admin)
      }, 1200)
    }
    const estDuJour = (enregistrement) => {
      if (!enregistrement?.check_time) return false
      return jourLocal(new Date(enregistrement.check_time)) === (jourLocal(new Date()) || new Date().toISOString().split('T')[0])
    }
    const channel = supabase
      .channel('dashboard_presence_live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attendances' },
        (evenement) => {
          if (estDuJour(evenement?.new) || estDuJour(evenement?.old)) demander()
        }
      )
      .subscribe()

    return () => {
      if (minute) clearTimeout(minute)
      supabase.removeChannel(channel)
    }
  }, [admin, refreshPresenceLive])

  const handleLogout = () => {
    localStorage.removeItem('admin')
    localStorage.removeItem('last_enterprise_id')
    navigate('/login')
  }

  const handleEnterpriseSwitch = (entreprise) => {
    if (!admin) return
    const entrepriseChoisie = entreprise || null
    const adminMisAJour = {
      ...admin,
      selectedEnterprise: entrepriseChoisie,
      enterprise_id: entrepriseChoisie?.id || null,
      isMultiEntreprise: entreprises.length > 1,
    }
    localStorage.setItem('admin', JSON.stringify(adminMisAJour))
    if (admin.id) {
      const cleEntreprise = `last_enterprise_id_${admin.id}`
      if (entrepriseChoisie?.id) {
        localStorage.setItem(cleEntreprise, entrepriseChoisie.id)
        localStorage.setItem('last_enterprise_id', entrepriseChoisie.id)
      } else {
        localStorage.removeItem(cleEntreprise)
        localStorage.removeItem('last_enterprise_id')
      }
    }
    window.location.reload()
  }

  const isSuperAdmin = admin?.role === 'super_admin'
  const isMultiEntreprise = admin?.isMultiEntreprise || (admin?.entreprises?.length > 1)

  if (loading) {
    return (
      <div className="encheck-dashboard dashboard-loading" data-theme={darkMode ? 'dark' : 'light'} role="status" aria-live="polite">
        <div className="dashboard-loading-brand">
          <EnCheckBrandMark className="dashboard-loading-mark" size={48} loading />
          <div className="dashboard-loading-copy">
            <strong>En-Check</strong>
            <span>On gère !</span>
          </div>
        </div>
        <p>Préparation de votre tableau de bord…</p>
        <span className="dashboard-loading-track"><span /></span>
      </div>
    )
  }

  return (
    <>
      <NotificationPermissionPrompt userType="admin" />
      <DashboardExperience
        admin={admin}
        entreprises={entreprises}
        isSuperAdmin={isSuperAdmin}
        isMultiEntreprise={isMultiEntreprise}
        modulePlanning={modulePlanning}
        moduleRetards={moduleRetards}
        retardsOptionActive={retardsOptionActive}
        moduleConges={moduleConges}
        moduleHeuresSup={moduleHeuresSup}
        moduleGeofencing={moduleGeofencing}
        moduleCarteTempsReel={moduleCarteTempsReel}
        moduleRecoFaciale={moduleRecoFaciale}
        moduleFichesPaie={moduleFichesPaie}
        moduleTaches={moduleTaches}
        modulePredictions={modulePredictions}
        modulePointeuses={modulePointeuses}
        modulePostePointage={modulePostePointage}
        moduleRemunerations={moduleRemunerations}
        moduleCoutSalarial={moduleCoutSalarial}
        moduleConfigFiscale={moduleConfigFiscale}
        stats={stats}
        recentActivity={recentActivity}
        topEntreprises={topEntreprises}
        kenteStats={stats}
        conflictsPending={conflictsPending}
        scheduleRequestsPending={scheduleRequestsPending}
        handleQuickScheduleRequest={handleQuickScheduleRequest}
        processingScheduleRequestId={processingScheduleRequestId}
        forgottenExitItems={forgottenExitItems}
        confirmForgottenExit={confirmForgottenExit}
        savingForgottenExitId={savingForgottenExitId}
        pausesToday={pausesToday}
        todayHoliday={todayHoliday}
        currentTime={currentTime}
        loadError={loadError}
        notifications={notifications}
        unreadCount={unreadCount}
        actionCount={actionCount}
        hasHighPriority={hasHighPriority}
        markAsRead={markAsRead}
        markAllAsRead={markAllAsRead}
        handleLogout={handleLogout}
        handleEnterpriseSwitch={handleEnterpriseSwitch}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
        tabStates={tabStates}
        canManageConflict={canManageConflict}
        openConflictModal={openConflictModal}
        showConflictModal={showConflictModal}
        setShowConflictModal={setShowConflictModal}
        selectedConflict={selectedConflict}
        conflictNote={conflictNote}
        setConflictNote={setConflictNote}
        resolvingConflict={resolvingConflict}
        resolveConflict={resolveConflict}
        retryLoad={() => admin && loadData(admin)}
        darkMode={darkMode}
        toggleTheme={toggleTheme}
      />
    </>
  )
}
