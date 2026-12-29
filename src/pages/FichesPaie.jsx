import { construireBulletinPaie } from '../lib/construireBulletinPaie'
import { photographierElementsPaie } from '../lib/elementsPaieHistorique'
import FicheEmployeModal from '../components/FicheEmployeModal'
import { profilAvecRemunerationFiche } from '../lib/remunerationFiche'
import { recalculerRectificationHistorique, joursOuvrablesPeriode, separerCalculsPaie } from '../services/recalculRectificationHistorique'
import { enrichirBulletinCnss } from '../lib/enrichirBulletinCnss'
import ElementsPonctuelsPeriode from '../components/paie/ElementsPonctuelsPeriode'
import PaiePayrollChart from '../components/PaiePayrollChart'
import PaieWalletLoader from '../components/PaieWalletLoader'
import { PaieSectionIntro } from '../components/PaieInteriorSections'

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import HistoriqueBulletins from '../components/paie/HistoriqueBulletins'
import ModaleHistoriquePaie from '../components/paie/ModaleHistoriquePaie'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import FeatureService, { FEATURES } from '../services/featureService'
import PayrollService from '../services/payrollService'
import { lireCorrectionsTempsCandidat } from '../services/correctionsTempsCandidat'
import {
  contexteHeuresComplementaires as contexteHC,
  optionsHeuresComplementaires as optionsHC,
} from '../services/tauxHeuresComplementairesService'
import CurrencyService from '../services/currencyService'
import { publishPayrollBatch, nouvelleCleRemise, retirerBulletinRemis, PayrollDeliveryBlocked, PayrollTaxReviewRequired } from '../services/payrollDelivery'
import PaieDeliveryControl from '../components/PaieDeliveryControl'
import { BlocFiscalBulletin } from '../components/BlocFiscalBulletin'
import PaieTaxOverrideDialog from '../components/PaieTaxOverrideDialog'
import ResumeControles from '../components/paie/ResumeControles'
import EncartTrousPaie from '../components/EncartTrousPaie'; import { reglagesPourTrous } from '../lib/listeTrousPaie'; import { fabriquerChargeurSoldes } from '../lib/soldesConges'
import ExplicationRappelPaie from '../components/paie/ExplicationRappelPaie'
import EtatClotureBulletin from '../components/paie/EtatClotureBulletin'
import DetailSemainesComplementaires from '../components/paie/DetailSemainesComplementaires'
import PanneauFiscalBulletin from '../components/paie/PanneauFiscalBulletin'
import PastilleEntreprise from '../components/paie/PastilleEntreprise'
import * as XLSX from 'xlsx'
import LeaveBalanceService from '../services/leaveBalanceService'
import {
  ArrowLeft, ArrowRight, Wallet, Settings, Users, Eye, Save,
  RefreshCw, Building2, Calendar, DollarSign, Briefcase,
  CheckCircle, AlertTriangle, Download, Trash2,
  HelpCircle, Info, Send, CheckCircle2, FileText, Shield, X,
  Plus, Edit, CreditCard, Smartphone, Landmark, Clock, TrendingUp,
  Gift, Minus, AlertCircle, ChevronDown, ChevronUp, Layers,
  PenTool, Image, RotateCcw, Search, Copy, History, Table,
  Filter, Stamp, Award, MapPin, Phone, Mail, Globe, Hash
} from 'lucide-react'
import toast from 'react-hot-toast'
import PaiePreparation from '../components/PaiePreparation'
import { useTheme } from '../contexts/ThemeContext'
import { palettePaie } from '../styles/paieTheme'
import { stylesBulletins } from '../styles/paieThemeBulletins'
import {
  AvatarSalarie, FieldHelp, FormLabel, Badge, CategoryBadge, SearchBar,
} from '../components/BulletinChamps'
import { SignaturePad, SingleSignatureManager, StampManager } from '../components/BulletinSignatures'
import { ActionPaiement, BadgePaiement } from '../components/PaiementFiche'
import { etatPaiementExport } from '../services/paiementBulletins'
import { usePaiementsFiches } from '../hooks/usePaiementsFiches'
import useProtectionsPlanningPaie from '../hooks/useProtectionsPlanningPaie'
import ActionsProtectionPlanningPaie from '../components/paie/ActionsProtectionPlanningPaie'
import ConflitPaie from '../components/paie/ConflitPaie'
import { protectionPeriodePaie } from '../services/protectionPeriodePaie'
import ApercuSignaturesPaie from '../components/paie/ApercuSignaturesPaie'

// ═══════════════════════════════════════════════════════════
// PAGE PRINCIPALE
// ═══════════════════════════════════════════════════════════

export default function FichesPaie({ integre = false, ongletExterne = null, entrepriseIdForce = null, onOngletChange = null, onBusyChange = null, zoneHaute = 0, zoneBasse = 0 } = {}) {
  const { darkMode } = useTheme()
  const S = stylesBulletins(darkMode)
  const P = palettePaie(darkMode)
  const [admin, setAdmin] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [ongletInterne, setOngletInterne] = useState('settings')
  const ongletDemande = ongletExterne || ongletInterne
  const activeTab = ['profiles', 'allowances', 'profils', 'primes', 'imports'].includes(ongletDemande) ? (integre ? 'preparation' : 'preview') : ongletDemande
  // Un clic interne (« Gérer » sur un employé, par exemple) doit aussi
  // déplacer l'onglet de la coque : sinon les deux barres se contredisent.
  const changerOnglet = (cle) => {
    setOngletInterne(cle)
    if (onOngletChange) onOngletChange(cle)
  }

  const [enterpriseId, setEnterpriseId] = useState(null)
  const [enterpriseName, setEnterpriseName] = useState('')
  const [enterpriseData, setEnterpriseData] = useState(null)
  const [enterprisesList, setEnterprisesList] = useState([])

  const [employees, setEmployees] = useState([])
  const [profiles, setProfiles] = useState([])
  const [settings, setSettings] = useState(PayrollService.getDefaultPayrollSettings())
  const [overtimeSettings, setOvertimeSettings] = useState(null)

  const [periodStart, setPeriodStart] = useState('')
  const [periodEnd, setPeriodEnd] = useState('')

  const [searchPreview, setSearchPreview] = useState('')

  const [selectedEmployeeId, setSelectedEmployeeId] = useState('')
  const [periodBonuses, setPeriodBonuses] = useState([])
  const [periodDeductions, setPeriodDeductions] = useState([])

  const [showFicheRemuneration, setShowFicheRemuneration] = useState(false)
  const [revisionElementsPeriode, setRevisionElementsPeriode] = useState(0)
  const [showGenerateConfirm, setShowGenerateConfirm] = useState(false)

  const contexteRectification = useRef(null)
  const generationRequest = useRef(0)
  const deliveryAttempts = useRef(new Map()) // Réutiliser la clé après un délai réseau ambigu.
  const calculationLock = useRef(false)
  const deliveryLock = useRef(false)
  const obtenirTentativeRemise = (request) => {
    const precedente = deliveryAttempts.current.get(request)
    if (precedente) return precedente
    const nouvelle = { requestId: nouvelleCleRemise(), sentAt: new Date().toISOString() }
    deliveryAttempts.current.clear()
    deliveryAttempts.current.set(request, nouvelle)
    return nouvelle
  }
  const [autoSendAfterCalculation, setAutoSendAfterCalculation] = useState(false)
  const [deliveryNotice, setDeliveryNotice] = useState(null)
  const [taxConfirmation, setTaxConfirmation] = useState(null)
  const [previewRows, setPreviewRows] = useState([])
  const [loadingPreview, setLoadingPreview] = useState(false)

  const [sendingSlips, setSendingSlips] = useState(false)
  // Payé n'est pas envoyé : le hook tient les deux marques.
  const { sentSlips, paidSlips, paiementConnu, recharger: loadSentSlips, marquerEnvoyees, retirerEnvoyee, setPaiement } = usePaiementsFiches()

  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [slipToDelete, setSlipToDelete] = useState(null)
  const [deletingSlip, setDeletingSlip] = useState(false)

  const [showHistoryModal, setShowHistoryModal] = useState(false)
  const [historiqueSelection, setHistoriqueSelection] = useState(null)
  const [historyPeriods, setHistoryPeriods] = useState([])
  const [loadingHistory, setLoadingHistory] = useState(false)

  // Cumuls annuels
  const [annualCumuls, setAnnualCumuls] = useState({})
  const [, setLoadingCumuls] = useState(false)

  // Solde congés
  const [leaveBalances, setLeaveBalances] = useState({})

  const navigate = useNavigate()

  // Only active employees loaded for this enterprise belong in the progress denominator.
  const activeProfiles = employees.map(employee => {
    const profile = profiles.find(item => item.employee_id === employee.id)
    return profile ? { ...profile, employees: employee } : null
  }).filter(Boolean)

  const socialOrgLabel = settings.hide_social_label
    ? ''
    : (settings.company_social_label?.trim() || 'Organisme social')

  // ═══════════════════════════════════════════════════════════
  // INITIALISATION
  // ═══════════════════════════════════════════════════════════

  useEffect(() => {
    const adminData = localStorage.getItem('admin')
    if (!adminData) { navigate('/login'); return }
    const parsedAdmin = JSON.parse(adminData)
    setAdmin(parsedAdmin)
    // En mode intégré, la coque a déjà choisi l'entreprise : on la suit.
    initPage(entrepriseIdForce
      ? { ...parsedAdmin, selectedEnterprise: { ...(parsedAdmin.selectedEnterprise || {}), id: entrepriseIdForce } }
      : parsedAdmin)
  }, [navigate, entrepriseIdForce])

  const loadEnterpriseContext = async (targetEnterpriseId, adminId, start, end) => {
    const { data: enterprise } = await supabase.from('enterprises').select('id, name, address, email, phone, logo_url, country_code, currency').eq('id', targetEnterpriseId).single()
    if (!enterprise) throw new Error('Entreprise inaccessible')
    setEnterpriseId(targetEnterpriseId)
    setEnterpriseName(enterprise?.name || 'Entreprise')
    setEnterpriseData(enterprise)
    setPreviewRows([])

    const [employeesRes, loadedSettings, loadedProfiles, loadedOvertimeSettings, loadedAllowanceTypes, loadedDeductionTypes] = await Promise.all([
      supabase.from('employees').select('id, enterprise_id, first_name, last_name, matricule, department, position, is_active, hire_date, cnps_number, professional_category, echelon, classification, contract_type, marital_status, dependents_count, photo_url, salaire_base, salary_type, hourly_rate, daily_rate').eq('enterprise_id', targetEnterpriseId).eq('is_active', true).order('last_name'),
      PayrollService.getPayrollSettings(targetEnterpriseId),
      PayrollService.getEmployeePayrollProfiles(targetEnterpriseId),
      FeatureService.getOvertimeSettings(targetEnterpriseId),
      PayrollService.getAllowanceTypes(targetEnterpriseId),
      PayrollService.getDeductionTypes(targetEnterpriseId),
    ])

    if (employeesRes.error) throw employeesRes.error
    const employeesData = employeesRes.data || []
    setEmployees(employeesData)
    setProfiles(loadedProfiles || [])

    const enrichedSettings = {
      ...loadedSettings,
      company_rccm: loadedSettings.company_rccm || '',
      company_nif: loadedSettings.company_nif || '',
      company_cnps_number: loadedSettings.company_cnps_number || '',
      company_collective_agreement: loadedSettings.company_collective_agreement || '',
      legal_mention: loadedSettings.legal_mention || 'Ce bulletin de paie doit être conservé sans limitation de durée. Il peut servir de justificatif pour faire valoir vos droits.',
      signatory1_name: loadedSettings.signatory1_name || loadedSettings.signature_name || '',
      signatory1_title: loadedSettings.signatory1_title || '',
      signatory1_signature: loadedSettings.signatory1_signature || loadedSettings.signature_image || '',
      signatory2_name: loadedSettings.signatory2_name || '',
      signatory2_title: loadedSettings.signatory2_title || '',
      signatory2_signature: loadedSettings.signatory2_signature || '',
      company_stamp: loadedSettings.company_stamp || '',
    }
    setSettings(enrichedSettings)
    setOvertimeSettings(loadedOvertimeSettings)

    await loadSentSlips(targetEnterpriseId, start, end)

    if (employeesData.length > 0) {
      setSelectedEmployeeId(employeesData[0].id)
    } else {
      setSelectedEmployeeId('')
    }

    if (loadedAllowanceTypes.length === 0 || loadedDeductionTypes.length === 0) {
      await PayrollService.initializeTypesFromTemplates(targetEnterpriseId, adminId)

    }

    await loadLeaveBalances(employeesData)
  }

  const initPage = async (adminData) => {
    setLoading(true)
    try {
      const isSuperAdmin = adminData.role === 'super_admin'
      let targetEnterpriseId = adminData.selectedEnterprise?.id || adminData.enterprise_id

      if (isSuperAdmin) {
        const { data: allEnts } = await supabase
          .from('enterprises')
          .select('id, name, code, logo_url, country_code, currency')
          .eq('is_active', true)
          .order('name')
        const list = allEnts || []
        setEnterprisesList(list)

        if (!targetEnterpriseId && list.length > 0) {
          const lastId =
            (adminData.id && localStorage.getItem(`last_enterprise_id_${adminData.id}`)) ||
            localStorage.getItem('last_enterprise_id')
          const picked = (lastId && list.find(e => e.id === lastId)) || list[0]
          targetEnterpriseId = picked.id
          const updatedAdmin = { ...adminData, entreprises: list, selectedEnterprise: picked }
          setAdmin(updatedAdmin)
          localStorage.setItem('admin', JSON.stringify(updatedAdmin))
          localStorage.setItem('last_enterprise_id', picked.id)
        }
      } else if (Array.isArray(adminData.entreprises) && adminData.entreprises.length > 1) {
        setEnterprisesList(adminData.entreprises)
      }

      if (!targetEnterpriseId) { toast.error('Aucune entreprise sélectionnée'); navigate('/dashboard'); return }

      // Dans la coque « Paie & fiscalité », c'est elle qui arbitre l'accès :
      // un client qui n'a que la fiscalité doit pouvoir y entrer.
      if (!isSuperAdmin && !integre) {
        const hasAccess = await FeatureService.hasFeature(targetEnterpriseId, FEATURES.FICHES_PAIE)
        if (!hasAccess) { toast.error('Module fiches de paie non activé'); navigate('/dashboard'); return }
      }

      const today = new Date()
      const firstDay = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
      const lastDay = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0))
      const start = firstDay.toISOString().split('T')[0]
      const end = lastDay.toISOString().split('T')[0]
      setPeriodStart(start)
      setPeriodEnd(end)

      await loadEnterpriseContext(targetEnterpriseId, adminData.id, start, end)
    } catch (err) { console.error(err); setLoadError('Chargement de la paie impossible. Réessayez avant toute opération.') }
    setLoading(false)
  }

  const handleEnterpriseSelectChange = async (newEntId) => {
    if (!newEntId || newEntId === enterpriseId) return
    setLoading(true)
    try {
      const chosen = enterprisesList.find(e => e.id === newEntId)
      if (chosen && admin) {
        const updatedAdmin = { ...admin, selectedEnterprise: chosen }
        setAdmin(updatedAdmin)
        localStorage.setItem('admin', JSON.stringify(updatedAdmin))
        localStorage.setItem('last_enterprise_id', chosen.id)
        if (admin.id) localStorage.setItem(`last_enterprise_id_${admin.id}`, chosen.id)
      }
      await loadEnterpriseContext(newEntId, admin?.id, periodStart, periodEnd)
      toast.success(`Entreprise chargée : ${chosen?.name || ''}`)
    } catch (err) {
      console.error('Erreur changement entreprise:', err)
      toast.error('Impossible de charger cette entreprise')
    }
    setLoading(false)
  }

  // ═══════════════════════════════════════════════════════════
  // CUMULS ANNUELS
  // ═══════════════════════════════════════════════════════════

  const loadAnnualCumuls = async (entId, year) => {
    setLoadingCumuls(true)
    try {
      const yearStart = `${year}-01-01`
      const yearEnd = `${year}-12-31`
      const { data, error } = await supabase.from('employee_payslips')
        .select('employee_id, gross_salary, net_salary, employee_contributions, employer_contributions, income_tax, total_earnings, total_deductions')
        .eq('enterprise_id', entId)
        .gte('period_start', yearStart).lte('period_end', yearEnd)
        .or('is_deleted.is.null,is_deleted.eq.false')

      if (error) throw error

      const cumuls = {}
        ; (data || []).forEach(slip => {
          if (!cumuls[slip.employee_id]) {
            cumuls[slip.employee_id] = { grossTotal: 0, netTotal: 0, employeeContribTotal: 0, employerContribTotal: 0, taxTotal: 0, earningsTotal: 0, deductionsTotal: 0, slipCount: 0 }
          }
          const c = cumuls[slip.employee_id]
          c.grossTotal += slip.gross_salary || 0
          c.netTotal += slip.net_salary || 0
          c.employeeContribTotal += slip.employee_contributions || 0
          c.employerContribTotal += slip.employer_contributions || 0
          c.taxTotal += slip.income_tax || 0
          c.earningsTotal += slip.total_earnings || 0
          c.deductionsTotal += slip.total_deductions || 0
          c.slipCount++
        })
      setAnnualCumuls(cumuls)
      return cumuls
    } catch (err) { console.error('Erreur cumuls:', err); return null }
    finally { setLoadingCumuls(false) }
  }

  // ═══════════════════════════════════════════════════════════
  // SOLDE CONGÉS
  // ═══════════════════════════════════════════════════════════

  //  Le calcul vit dans `lib/soldesConges` : il ne lisait rien de la page.
  const loadLeaveBalances = async (employeesList, anneeFournie) => {
    try {
      const lireSolde = (id, year) => LeaveBalanceService.getOrCalculateBalance(id, year)
      const annee = anneeFournie ?? (periodStart ? new Date(periodStart + 'T12:00:00Z').getFullYear() : new Date().getFullYear())
      setLeaveBalances(await fabriquerChargeurSoldes({ lireSolde })(employeesList, annee))
    } catch (err) {
      console.error('Erreur congés:', err)
    }
  }

  const loadPeriodBonusesAndDeductions = useCallback(async () => {
    if (!enterpriseId || !periodStart || !periodEnd) return
    const [bonuses, deductions] = await Promise.all([
      PayrollService.getPayrollBonuses(enterpriseId, periodStart, periodEnd),
      PayrollService.getPayrollDeductions(enterpriseId, periodStart, periodEnd),
    ])
    setPeriodBonuses(bonuses)
    setPeriodDeductions(deductions)
  }, [enterpriseId, periodStart, periodEnd])

  useEffect(() => {
    if (enterpriseId && periodStart && periodEnd) loadPeriodBonusesAndDeductions()
  }, [enterpriseId, periodStart, periodEnd])

  // Après les autres useEffect
  useEffect(() => {
    if (enterpriseId && employees.length > 0 && settings.leave_days_per_month) {
      const year = periodStart ? new Date(periodStart + 'T12:00:00Z').getFullYear() : new Date().getFullYear()
      loadLeaveBalances(employees, year)
    }
  }, [enterpriseId, employees, settings.leave_days_per_month, settings.annual_leave_cap, periodStart])

  // ═══════════════════════════════════════════════════════════
  // HISTORIQUE DES PÉRIODES
  // ═══════════════════════════════════════════════════════════

  const loadHistory = async () => {
    if (!enterpriseId) return
    setLoadingHistory(true)
    try {
      const { data, error } = await supabase.from('employee_payslips')
        .select('period_start, period_end, employee_id, net_salary, gross_salary, sent_at, currency')
        .eq('enterprise_id', enterpriseId).or('is_deleted.is.null,is_deleted.eq.false')
        .order('period_start', { ascending: false })
      if (error) throw error
      const periodsMap = new Map()
        ; (data || []).forEach(slip => {
          const key = `${slip.period_start}_${slip.period_end}_${slip.currency || 'unknown'}`
          if (!periodsMap.has(key)) periodsMap.set(key, { period_start: slip.period_start, period_end: slip.period_end, currency: slip.currency || null, count: 0, totalNet: 0, totalGross: 0, lastSent: slip.sent_at })
          const p = periodsMap.get(key); p.count++; p.totalNet += slip.net_salary || 0; p.totalGross += slip.gross_salary || 0
          if (slip.sent_at > p.lastSent) p.lastSent = slip.sent_at
        })
      setHistoryPeriods(Array.from(periodsMap.values()))
    } catch (err) { console.error(err); toast.error('Erreur chargement historique') }
    setLoadingHistory(false)
  }

  const handleSelectHistoryPeriod = (period) => {
    setPeriodStart(period.period_start); setPeriodEnd(period.period_end); setShowHistoryModal(false)
    loadSentSlips(enterpriseId, period.period_start, period.period_end)
    setHistoriqueSelection({ enterpriseId, debut: period.period_start, fin: period.period_end, currency: period.currency })
    changerOnglet('preview')
    toast.success(`Période ${new Date(period.period_start + 'T12:00:00Z').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })} sélectionnée`)
  }

  // ═══════════════════════════════════════════════════════════
  // PROFIL EMPLOYÉ
  // ═══════════════════════════════════════════════════════════

  const profilsPourPreparation = useMemo(() => profiles.map(p => {
    const emp = employees.find(e => e.id === p.employee_id)
    return { ...p, salary_type: emp?.salary_type, base_salary: emp?.salaire_base, hourly_rate: emp?.hourly_rate, daily_rate: emp?.daily_rate }
  }), [profiles, employees])

  // ═══════════════════════════════════════════════════════════
  // SAUVEGARDE
  // ═══════════════════════════════════════════════════════════

  // ⚠️ LA DEVISE N'A QU'UNE SEULE MAISON : L'ENTREPRISE.
  //   Elle était écrite ici dans `payroll_settings.currency`, mais
  //   `resolveCurrency` lit d'abord `enterprises.currency` : le réglage
  //   saisi sur cette page était donc ignoré en silence. On l'écrit où
  //   il est lu, et on garde la copie de `payroll_settings` alignée
  //   (elle sert de repli si l'entreprise n'en a pas).
  const changerDevise = async (valeur) => {
    const devise = String(valeur || '').toUpperCase().slice(0, 3)
    setSettings(p => ({ ...p, currency: devise }))
    if (!enterpriseId || devise.length < 3) return
    try {
      const { error } = await supabase
        .from('enterprises')
        .update({ currency: devise })
        .eq('id', enterpriseId)
      if (error) throw error
      toast.success(`Devise de l’entreprise : ${devise}`)
    } catch (err) {
      console.error(err)
      toast.error('Erreur enregistrement devise')
    }
  }

  const handleSaveSettings = async () => {
    if (!enterpriseId) return
    setSaving(true)
    try {
      // Nettoyer les anciens champs de signature unique
      const settingsToSave = { ...settings }
      delete settingsToSave.signature_name
      delete settingsToSave.signature_image

      const ok = await PayrollService.savePayrollSettings(enterpriseId, settingsToSave)
      if (!ok) throw new Error()
      toast.success('Paramètres de paie enregistrés')
    } catch { toast.error('Erreur sauvegarde paramètres') }
    setSaving(false)
  }

  // ═══════════════════════════════════════════════════════════
  // GÉNÉRATION PREVIEW
  // ═══════════════════════════════════════════════════════════
  const handleTryGenerate = () => {
    if (calculationLock.current || deliveryLock.current) return
    if (!enterpriseId || !periodStart || !periodEnd || periodStart > periodEnd) { toast.error('Choisissez une période valide'); return }
    if (preCheckResults.blockers.length > 0) setShowGenerateConfirm(true)
    else handleGeneratePreview()
  }
  const handleGeneratePreview = async () => {
    if (calculationLock.current || deliveryLock.current) return
    setShowGenerateConfirm(false)
    if (!enterpriseId || !periodStart || !periodEnd || periodStart > periodEnd) { toast.error('Choisissez une période valide'); return }
    calculationLock.current = true
    setDeliveryNotice(null)
    setLoadingPreview(true)
    const sendAutomatically = autoSendAfterCalculation
    const request = ++generationRequest.current
    // Invalider l'ancien aperçu même si la nouvelle génération échoue.
    setPreviewRows([])
    contexteRectification.current = null
    setTaxConfirmation(null)
    try {
      // Charger cumuls annuels
      const year = new Date(periodStart + 'T12:00:00Z').getFullYear()
      const calculatedCumuls = await loadAnnualCumuls(enterpriseId, year)

      // Always calculate from persisted settings, not a hidden editor's stale snapshot.
      const persistedSettings = await PayrollService.getPayrollSettings(enterpriseId)
      const sourceData = await PayrollService.loadPayrollSourceData(enterpriseId, periodStart, periodEnd)
      // Relire les profils au moment du calcul : la fiche peut les avoir
      // modifiés depuis l'ouverture de la page de paie.
      const lectureProfils = await supabase.from('employee_payroll_profiles').select('*').eq('enterprise_id', enterpriseId).eq('is_active', true)
      if (lectureProfils.error) throw new Error('Lecture des réglages de paie impossible. Relisez avant de calculer.')
      const profilsCalcul = lectureProfils.data || []
      const importedMap = persistedSettings.use_imported_variables
        ? await PayrollService.getImportedVariablesMap(enterpriseId, periodStart, periodEnd, { strict: true })
        : new Map()
      //  ⚖️ ROUNDS 192-193 — le taux et son historique, lus UNE fois pour le lot.
      const { taux: tauxHC, historique: historiqueHC } = await contexteHC({
        //  ⚠️ clé FRANÇAISE du service sur variable ANGLAISE de la page — le 192
        //  écrivait `entrepriseId` nu : variable inexistante, la paie levait.
        entrepriseId: enterpriseId, debut: periodStart, fin: periodEnd,
      })
      const contextes = new Map()
      const resultats = await Promise.allSettled(
        sourceData.employees.map(async (emp) => {
          const profilObserve = profilsCalcul.find(p => p.employee_id === emp.id)
          if (!profilObserve) throw new Error(`${emp.first_name} ${emp.last_name} : profil de paie à compléter.`)
          let profile
          try { profile = profilAvecRemunerationFiche(emp, profilObserve) }
          catch (err) { throw new Error(`${emp.first_name} ${emp.last_name} : ${err.message}`) }
          const enCheckData = PayrollService.getEmployeeEnCheckData(
            emp, sourceData.attendances, sourceData.absences, sourceData.overtimeSettings,
            sourceData.schedules, sourceData.holidaySet, sourceData.holidayMap,
            periodStart, periodEnd,
            optionsHC({
              heuresParMois: profile?.contract_hours_per_month,
              taux: tauxHC, historique: historiqueHC,
              countryCode: sourceData.countryCode, seuils: sourceData.seuilsPointage,
            }),
          )
          const lireRevisionElements = async () => {
            const { data, error } = await supabase.rpc('encheck_paie_elements_revision', { p_entreprise: enterpriseId, p_employee: emp.id })
            if (error || !Number.isSafeInteger(Number(data)) || Number(data) < 0 || data == null) throw new Error('Lecture de la révision des éléments de paie impossible.')
            return Number(data)
          }
          const revisionElements = await lireRevisionElements()
          const [recurringAllowances, recurringDeductions, pBonuses, pDeductions, correctionsParSalarie] = await Promise.all([
            PayrollService.getActiveAllowancesForPeriod(enterpriseId, emp.id, periodStart, periodEnd, { strict: true }),
            PayrollService.getActiveDeductionsForPeriod(enterpriseId, emp.id, periodStart, periodEnd, { strict: true }),
            PayrollService.getPayrollBonuses(enterpriseId, periodStart, periodEnd, emp.id, { strict: true }),
            PayrollService.getPayrollDeductions(enterpriseId, periodStart, periodEnd, emp.id, { strict: true }),
            lireCorrectionsTempsCandidat(enterpriseId, periodStart, periodEnd, [emp]),
          ])
          if (await lireRevisionElements() !== revisionElements) throw new Error('Primes ou retenues modifiées pendant le calcul : recalculez.')
          const argsCalcul = {
            employee: emp, profile, settings: persistedSettings, enCheckData,
            importedData: importedMap.get(emp.id) || {},
            periodStart, periodEnd,
            overtimeSettings: sourceData.overtimeSettings,
            recurringAllowances, periodBonuses: pBonuses,
            recurringDeductions, periodDeductions: pDeductions,
            correctionsTemps: correctionsParSalarie.get(emp.id) || [],
          }
          const slip = await PayrollService.buildPayrollSlip(argsCalcul)
          slip.elementsPaieSnapshot = photographierElementsPaie(argsCalcul)
          slip.elementsPaieRevision = revisionElements
          contextes.set(emp.id, { argsCalcul, profilObserve })
          return enrichirBulletinCnss({ slip, sourceData, profilObserve, employeeId: emp.id })
        })
      )

      if (request !== generationRequest.current) { setLoadingPreview(false); return }
      const { rows, echecs } = separerCalculsPaie(resultats, sourceData.employees)
      contexteRectification.current = { request, enterpriseId, periodStart, periodEnd, sourceData, tauxHC, historiqueHC, contextes }
      setPreviewRows(rows)
      changerOnglet('preview')
      await loadSentSlips(enterpriseId, periodStart, periodEnd)
      if (rows.length) toast.success(`${rows.length} fiche(s) générée(s)`)
      if (echecs.length) setDeliveryNotice({ error: true, text: `Aperçu incomplet : ${echecs.join(' ; ')}. Aucun envoi automatique.` })
      if (sendAutomatically && echecs.length) toast.error('Envoi automatique interrompu : certains salariés restent à vérifier.')
      else if (sendAutomatically && rows.some(row => row.amo_historique_inconnu)) {
        toast.error('Envoi automatique interrompu : historique AMO à vérifier dans les fiches calculées.')
      } else if (sendAutomatically && request === generationRequest.current) {
        await deliverRows(rows, { automatic: true, request, payrollSettings: persistedSettings, cumuls: calculatedCumuls || {}, overtime: sourceData.overtimeSettings })
      }
    } catch (err) { console.error(err); toast.error(err?.message || 'Calcul impossible. Vérifiez les données de paie et réessayez.') }
    finally { calculationLock.current = false; setLoadingPreview(false) }
  }

  const calculerRectificationHistorique = (protection, employeeId) => recalculerRectificationHistorique({
    protection, employeeId, contexte: contexteRectification.current, contexteRef: contexteRectification,
    requestRef: generationRequest, enterpriseId, periodStart, periodEnd,
  })

  const getWorkingDaysInMonth = useMemo(() => joursOuvrablesPeriode(periodStart, periodEnd), [periodStart, periodEnd])

  // ═══════════════════════════════════════════════════════════
  // EXPORT EXCEL
  // ═══════════════════════════════════════════════════════════

  const handleExportExcel = () => {
    if (previewRows.length === 0) { toast.error('Aucune fiche à exporter'); return }
    const data = previewRows.map(row => ({
      'Matricule': row.employee?.matricule || '', 'Nom': row.employee?.last_name || '', 'Prénom': row.employee?.first_name || '',
      'Département': row.employee?.department || '', 'Poste': row.employee?.position || '',
      'Classification': row.employee?.classification || '', 'Catégorie': row.employee?.professional_category || '',
      'CNPS': row.employee?.cnps_number || '',
      'Mode': row.profile?.salary_type === 'monthly' ? 'Mensuel' : row.profile?.salary_type === 'hourly' ? 'Horaire' : 'Journalier',
      'Salaire de base': row.profile?.salary_type === 'monthly' ? row.profile?.base_salary : row.profile?.salary_type === 'hourly' ? row.profile?.hourly_rate : row.profile?.daily_rate,
      'Jours travaillés': row.sources?.encheck?.workedDays || 0,
      'Heures sup (min)': row.sources?.encheck?.totalOvertimeAllMinutes || 0,
      'Absences (j)': row.sources?.encheck?.absencesDays || 0,
      'Total gains': row.totalEarnings || 0, 'Salaire brut': row.grossSalary || 0,
      'Total retenues': row.totalDeductions || 0, 'Net à payer': row.netSalary || 0,
      'Coût employeur': row.employerCost || 0,
      'Cotis. salariales': row.taxation?.contributions?.totalEmployee || 0,
      'Cotis. patronales': row.taxation?.contributions?.totalEmployer || 0,
      'Impôt (IRPP)': row.taxation?.tax?.totalTax || 0,
      'Mode paiement': row.profile?.payment_method || '',
      'Envoyée': sentSlips.has(row.employee?.id) ? 'Oui' : 'Non',
      ...etatPaiementExport(paidSlips.get(row.employee?.id)),
    }))
    data.push({
      'Matricule': '', 'Nom': 'TOTAUX', 'Prénom': '', 'Département': '', 'Poste': '', 'Classification': '', 'Catégorie': '', 'CNPS': '', 'Mode': '', 'Salaire de base': '',
      'Jours travaillés': '', 'Heures sup (min)': '', 'Absences (j)': '',
      'Total gains': previewRows.reduce((s, r) => s + (r.totalEarnings || 0), 0),
      'Salaire brut': previewRows.reduce((s, r) => s + (r.grossSalary || 0), 0),
      'Total retenues': previewRows.reduce((s, r) => s + (r.totalDeductions || 0), 0),
      'Net à payer': previewRows.reduce((s, r) => s + (r.netSalary || 0), 0),
      'Coût employeur': previewRows.reduce((s, r) => s + (r.employerCost || 0), 0),
      'Cotis. salariales': previewRows.reduce((s, r) => s + (r.taxation?.contributions?.totalEmployee || 0), 0),
      'Cotis. patronales': previewRows.reduce((s, r) => s + (r.taxation?.contributions?.totalEmployer || 0), 0),
      'Impôt (IRPP)': previewRows.reduce((s, r) => s + (r.taxation?.tax?.totalTax || 0), 0),
      'Mode paiement': '', 'Envoyée': '', 'Payé le': '', 'Moyen de paiement': '', 'Référence': '',
    })
    const ws = XLSX.utils.json_to_sheet(data); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Masse salariale')
    const periodLabel = new Date(periodStart + 'T12:00:00Z').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    XLSX.writeFile(wb, `masse_salariale_${periodLabel.replace(/\s/g, '_')}.xlsx`)
    toast.success('Export Excel téléchargé')
  }

  // ═══════════════════════════════════════════════════════════
  // ENVOI FICHES
  // ═══════════════════════════════════════════════════════════

  // ⚠️ PAS de `|| 'XAF'` ici. XOF et XAF s'écrivent tous les deux
  //   « FCFA » mais ne sont pas la même monnaie : deviner, c'est produire
  //   un bulletin faux sans qu'aucun écran ne s'en aperçoive. Si la devise
  //   n'est pas déterminable, on refuse d'enregistrer et on le dit.
  const buildPayslipData = (row, { payrollSettings = settings, cumuls = annualCumuls, overtime = overtimeSettings, sentAt } = {}) => construireBulletinPaie(row, {
    enterpriseId, periodStart, periodEnd, enterpriseData, enterpriseName, payrollSettings, cumuls, overtime, leaveBalances, getWorkingDaysInMonth, admin, sentAt,
  })

  const deliverRows = async (rows, options = {}) => {
    if (deliveryLock.current || !enterpriseId) return false
    deliveryLock.current = true
    setSendingSlips(true)
    setDeliveryNotice(null)
    const request = options.request ?? generationRequest.current
    try {
      const tentative = obtenirTentativeRemise(request)
      const ids = await publishPayrollBatch(rows, row => buildPayslipData(row, {
        ...options, sentAt: tentative.sentAt,
      }), {
        automatic: options.automatic, taxOverride: options.taxOverride,
        requestId: tentative.requestId, deliveryTimestamp: tentative.sentAt,
        isCurrent: () => request === generationRequest.current,
      })
      deliveryAttempts.current.delete(request)
      marquerEnvoyees(ids)
      const text = `${ids.length} fiche(s) ${options.automatic ? 'envoyée(s) automatiquement' : 'envoyée(s)'} dans les espaces salariés.`
      setDeliveryNotice({ error: false, text })
      toast.success(text)
      // Audit is separate from publication: an audit failure must not claim the delivery failed.
      try {
        await PayrollService.logAuditAction({ enterpriseId, action: 'payslip_sent', entityType: 'payslip',
          employeeId: rows.length === 1 ? rows[0].employee.id : undefined, periodStart, periodEnd,
          metadata: { employee_ids: ids, automatic: !!options.automatic, tax_override: !!options.taxOverride, ...(rows.length === 1 ? { net_salary: rows[0].netSalary, gross_salary: rows[0].grossSalary } : {}) }, performedBy: admin?.id })
      } catch (error) { console.error('Audit de remise indisponible:', error) }
      return true
    } catch (error) {
      const text = error instanceof PayrollDeliveryBlocked ? error.message : 'Envoi non confirmé. Vérifiez la connexion et les droits, puis consultez l’historique avant de réessayer. Les fiches calculées restent disponibles.'
      setDeliveryNotice({ error: true, text, taxReview: error instanceof PayrollTaxReviewRequired })
      if (error instanceof PayrollTaxReviewRequired && !options.automatic && !options.taxOverride) setTaxConfirmation({ rows, options: { ...options, request } })
      if (!(error instanceof PayrollTaxReviewRequired)) toast.error(text, { duration: 8000 })
      return false
    } finally { deliveryLock.current = false; setSendingSlips(false) }
  }
  const handleSendToEmployee = row => {
    if (calculationLock.current || deliveryLock.current) return
    return deliverRows([row])
  }
  const handleSendAllToEmployees = () => {
    if (calculationLock.current || deliveryLock.current) return
    return deliverRows(previewRows)
  }

  const handleDeleteSentSlip = (row) => { setSlipToDelete(row); setShowDeleteModal(true) }

  const confirmDeleteSentSlip = async () => {
    if (!enterpriseId || !slipToDelete?.employee?.id) return
    setDeletingSlip(true)
    try {
      await retirerBulletinRemis(supabase, {
        enterpriseId, employeeId: slipToDelete.employee.id, periodStart, periodEnd,
      })
      retirerEnvoyee(slipToDelete.employee.id)
      toast.success('Fiche retirée'); setShowDeleteModal(false); setSlipToDelete(null)
    } catch (error) {
      toast.error(error instanceof PayrollDeliveryBlocked ? error.message : 'Retrait non confirmé. Consultez l’historique avant de réessayer.')
    }
    setDeletingSlip(false)
  }

  const handleDownloadSlip = async (row) => {
    try {
      const empCumul = annualCumuls[row.employee?.id] || null
      const empLeave = leaveBalances[row.employee?.id] || null

      const ok = await PayrollService.generatePayrollSlipPDF(
        row,
        settings,
        enterpriseName,
        periodStart,
        periodEnd,
        enterpriseData,
        empCumul,
        empLeave
      )

      if (!ok) throw new Error()
      toast.success('Fiche téléchargée')
    } catch (err) {
      console.error(err)
      toast.error('Erreur téléchargement PDF')
    }
  }

  const filteredPreviewRows = useMemo(() => {
    if (!searchPreview.trim()) return previewRows
    const s = searchPreview.toLowerCase()
    return previewRows.filter(r => `${r.employee?.first_name} ${r.employee?.last_name} ${r.employee?.matricule} ${r.employee?.department || ''}`.toLowerCase().includes(s))
  }, [previewRows, searchPreview])

  // ═══════════════════════════════════════════════════════════
  // RÉSUMÉ
  // ═══════════════════════════════════════════════════════════

  const summary = useMemo(() => {
    const totalNet = previewRows.reduce((s, r) => s + (r.netSalary || 0), 0)
    const totalGross = previewRows.reduce((s, r) => s + (r.grossSalary || 0), 0)
    const totalCost = previewRows.reduce((s, r) => s + (r.employerCost || r.grossSalary || 0), 0)
    const totalEmployees = previewRows.length
    const alreadySent = previewRows.filter(r => sentSlips.has(r.employee?.id)).length
    const paidCount = previewRows.filter(r => paidSlips.has(r.employee?.id)).length
    return { totalNet, totalGross, totalCost, totalEmployees, alreadySent, paidCount }
  }, [previewRows, sentSlips, paidSlips])

  const employeesForProtection = useMemo(() => previewRows
    .map(({ employee }) => employee && ({ ...employee, enterprise_id: employee.enterprise_id || enterpriseId }))
    .filter(Boolean), [previewRows, enterpriseId])
  const protectionsPaie = useProtectionsPlanningPaie({
    client: supabase,
    personnes: employeesForProtection,
    debut: periodStart,
    fin: periodEnd,
    actif: Boolean(admin && enterpriseId && periodStart && periodEnd && activeTab === 'preview'),
  })

  const fmt = (amount, currency = settings.currency) => PayrollService.formatMoney(amount, currency); const payrollCurrency = CurrencyService.resolveCurrency({ enterprise: enterpriseData, settings })

  // ═══════════════════════════════════════════════════════════
  // PRÉ-VALIDATION
  // ═══════════════════════════════════════════════════════════

  const preCheckResults = useMemo(() => {
  const ready = [], warnings = [], blockers = []

  // ✅ Définir le libellé une fois
  const socialOrgLabel = settings.hide_social_label
    ? ''
    : (settings.company_social_label?.trim() || 'Organisme social')

  employees.forEach(emp => {
    const profile = profiles.find(p => p.employee_id === emp.id)
    const name = `${emp.first_name} ${emp.last_name}`

    // Vérifier si le profil existe
    if (!profile) {
      blockers.push({ employeeId: emp.id, employee: name, reason: 'Aucun profil salarial' })
      return
    }

    try { profilAvecRemunerationFiche(emp, profile) }
    catch (error) {
      blockers.push({ employeeId: emp.id, employee: name, reason: error.message })
      return
    }

    // ✅ CORRECTION : Vérifier le numéro organisme social avec libellé dynamique
    if (!emp.cnps_number) {
      warnings.push({
        employeeId: emp.id, employee: name,
        reason: socialOrgLabel
          ? `N° ${socialOrgLabel} manquant`
          : 'Numéro organisme social manquant'
      })
    }

    // Vérifier la date d'embauche
    if (!emp.hire_date) {
      warnings.push({ employeeId: emp.id, employee: name, reason: 'Date d\'embauche manquante' })
    }

    // Si toutes les vérifications passent, l'employé est prêt
    ready.push({ employeeId: emp.id, employee: name })
  })

  return { ready, warnings, blockers }
}, [employees, profiles, settings.company_social_label, settings.hide_social_label])

  useEffect(() => {
    onBusyChange?.(saving || loadingPreview || sendingSlips)
  }, [saving, loadingPreview, sendingSlips, onBusyChange])

  useEffect(() => { deliveryAttempts.current.clear(); setAutoSendAfterCalculation(false); setDeliveryNotice(null) }, [enterpriseId, periodStart, periodEnd])

  useEffect(() => { if (activeTab !== 'preview') setTaxConfirmation(null) }, [activeTab])
  // Calculs invalidés dès qu'une entrée change : jamais de graphique d'une autre période.
  useEffect(() => { generationRequest.current += 1; deliveryAttempts.current.clear(); setPreviewRows([]); setTaxConfirmation(null) }, [enterpriseId, periodStart, periodEnd, profiles, employees, settings, periodBonuses, periodDeductions])
  useEffect(() => {
    const prevent = event => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', prevent)
    return () => { generationRequest.current += 1; window.removeEventListener('beforeunload', prevent) }
  }, [])
  if (loadError) return <div role="alert" className="pw-error">{loadError}<button className="paie-btn" onClick={() => { setLoadError(''); initPage({ ...admin, selectedEnterprise: { id: entrepriseIdForce || enterpriseId } }) }}>Réessayer</button></div>

  // Vérifier si signatures/cachet configurés
  const hasSignatures = settings.signatory1_signature || settings.signatory2_signature
  const hasStamp = !!settings.company_stamp

  if (loading) {
    return <PaieWalletLoader label="Chargement des paramètres de paie…"/>
  }

  // ═══════════════════════════════════════════════════════════
  // FIN PARTIE 1 — SUITE DANS PARTIE 2
  // Le rendu JSX (return) est dans la partie 2
  // ═══════════════════════════════════════════════════════════

  // ═══════════════════════════════════════════════════════════
  // RENDU PRINCIPAL (suite de la partie 1)
  // ═══════════════════════════════════════════════════════════

  return (
    <>
      {/* ⚠️ Ces règles étaient GLOBALES : `html, body, #root` repeints en
          noir, et tous les champs du SITE forcés en sombre. Elles
          débordaient de la page et imposaient l'ancien décor partout,
          y compris sur la coque « Paie & fiscalité » qui venait d'être
          refaite. Elles sont cantonnées au volet (`.pay-volet`) et
          teintées par le thème. */}
      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes fadeInUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        .pay-card { animation: fadeInUp 0.3s ease forwards; }
        .pay-btn:hover { transform: translateY(-1px); }

        .pay-volet select, .pay-volet input, .pay-volet textarea {
          background: ${P.voile3} !important;
          color: ${P.texte} !important;
        }
        .pay-volet select option {
          background: ${P.surface2} !important;
          color: ${P.texte} !important;
        }
        .pay-volet input::placeholder, .pay-volet textarea::placeholder {
          color: ${P.texteFaint} !important;
        }
        /* le sélecteur de date est noir sur fond clair : ne l'inverser que la nuit */
        .pay-volet input[type="date"]::-webkit-calendar-picker-indicator {
          filter: ${darkMode ? 'invert(1)' : 'none'};
        }
        .pay-avatar { flex-shrink: 0; }
        .pay-volet .pay-liste-avatar { align-items: center; }
        @media (max-width: 768px) {
          .pay-grid-2 { grid-template-columns: 1fr !important; }
          .pay-form-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>

      {loadingPreview && <div className="pw-calcul-voile"><PaieWalletLoader label="Calcul des bulletins en cours…" /></div>}
      <fieldset disabled={loadingPreview || sendingSlips}
        className="pay-volet paie-page"
        data-theme={darkMode ? 'dark' : 'light'}
        style={integre ? { width: '100%' } : { minHeight: '100vh', background: P.fond, width: '100%' }}
      >
        <div
          style={
            integre
              // dans la coque : pas de hauteur d'écran ni de marge interne,
              // elle a déjà les siennes
              ? { display: 'flex', flexDirection: 'column', gap: 14, width: '100%' }
              : S.container
          }
        >

          {/* HEADER — la coque « Paie & fiscalité » a le sien */}
          {!integre && (
          <header style={S.header}>
            <div style={S.headerLeft}>
              <button onClick={() => navigate('/dashboard')} style={S.backBtn}><ArrowLeft size={18} /></button>
              <div style={S.logoBox}><Wallet size={22} color={P.ambre} /></div>
              <div>
                <h1 style={S.title}>FICHES DE PAIE</h1>
                {enterprisesList.length > 0 ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                    <span style={{ color: P.texteDoux2, fontSize: 12 }}>Entreprise :</span>
                    <select
                      value={enterpriseId || ''}
                      onChange={(e) => handleEnterpriseSelectChange(e.target.value)}
                      style={{
                        background: P.ambre4,
                        border: `1px solid ${P.ambre10}`,
                        borderRadius: 8,
                        padding: '5px 10px',
                        color: P.ambre,
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                    >
                      {enterprisesList.map((ent) => (
                        <option key={ent.id} value={ent.id}>
                          {ent.name} {ent.country_code ? `(${ent.country_code})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <p style={S.subtitle}>{enterpriseName}</p>
                )}
              </div>
            </div>
            <div style={S.headerRight}>
              {overtimeSettings && (
                <div style={S.otBadge}><Clock size={14} color={P.orange} /><span style={{ color: P.orange, fontSize: 12, fontWeight: 700 }}>H.sup: +{overtimeSettings.rate_normal}% / +{overtimeSettings.rate_major}%</span></div>
              )}
              <button onClick={() => { loadHistory(); setShowHistoryModal(true) }} style={S.historyBtn} className="pay-btn"><History size={16} /><span>Historique</span></button>
              <button onClick={handleTryGenerate} style={S.primaryBtn} className="pay-btn" disabled={loadingPreview}>
                {loadingPreview ? <RefreshCw size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> : <Eye size={16} />}
                <span>{loadingPreview ? 'Calcul...' : autoSendAfterCalculation ? 'Calculer et envoyer' : 'Générer les fiches'}</span>
              </button>
            </div>
          </header>
          )}

          <PaieSectionIntro section={activeTab}/>
          {['preparation', 'preview'].includes(activeTab) && <PaieDeliveryControl
            enabled={autoSendAfterCalculation} onChange={setAutoSendAfterCalculation}
            busy={loadingPreview || sendingSlips} notice={deliveryNotice} onOverride={activeTab === 'preview' ? handleSendAllToEmployees : undefined}/>
          }
          {activeTab === 'preview' && <p role="note" style={{ margin: '8px 0 14px', padding: '10px 12px', borderRadius: 9, border: `1px solid ${P.voile5}`, background: P.voile2, color: P.texteDoux2, fontSize: 12, lineHeight: 1.5 }}>Calculer crée un aperçu local. « Verrouiller pour paie » gèle les écritures ordinaires ; « Établir durablement » conserve un instantané immuable après confirmation explicite. L’envoi au salarié et le paiement restent des actions distinctes.</p>}
          {taxConfirmation && activeTab === 'preview' && <PaieTaxOverrideDialog rows={taxConfirmation.rows} periodStart={periodStart} periodEnd={periodEnd}
            onCancel={() => setTaxConfirmation(null)} onConfirm={() => { const pending = taxConfirmation; setTaxConfirmation(null); return deliverRows(pending.rows, { ...pending.options, taxOverride: { acknowledged: true, confirmedBy: admin?.id } }) }}/>}
          {integre && activeTab === 'preparation' && <PaiePayrollChart key={`${enterpriseId}:${payrollCurrency}`} enterpriseId={enterpriseId} currency={payrollCurrency} revision={sentSlips}/>}
          {integre && activeTab === 'preparation' && (
            <EncartTrousPaie salaries={employees} reglages={reglagesPourTrous(settings)} />
          )}
          {integre && activeTab === 'preparation' && <PaiePreparation
            employees={employees} profiles={profilsPourPreparation} previewRows={previewRows}
            currency={settings.currency} start={periodStart} end={periodEnd}
            setStart={setPeriodStart} setEnd={setPeriodEnd}
            onHistory={() => { loadHistory(); setShowHistoryModal(true) }}
            onGenerate={handleTryGenerate} generating={loadingPreview || sendingSlips} automaticDelivery={autoSendAfterCalculation}
            onNavigate={changerOnglet}
            onEmployee={id => { setSelectedEmployeeId(id); setShowFicheRemuneration(true) }}
            issues={[...preCheckResults.blockers, ...preCheckResults.warnings]}
          />}
          {activeTab === 'preview' && <ElementsPonctuelsPeriode enterpriseId={enterpriseId} debut={periodStart} fin={periodEnd} revision={revisionElementsPeriode} devise={settings.currency} onOuvrirFiche={id => { if (employees.some(e => e.id === id)) { setSelectedEmployeeId(id); setShowFicheRemuneration(true) } else toast.error('Fiche du salarié inaccessible dans cette entreprise.') }} />}
          {integre && activeTab === 'preview' && <div className="pw-toolbar">
            <button className="paie-btn" onClick={() => { loadHistory(); setShowHistoryModal(true) }}><History size={17}/>Historique</button>
            <button className="paie-btn paie-btn-principal" onClick={handleTryGenerate} disabled={loadingPreview || !employees.length}><Eye size={17}/>{loadingPreview ? 'Calcul en cours…' : autoSendAfterCalculation ? 'Calculer et envoyer les bulletins' : 'Vérifier et calculer les bulletins'}</button>
          </div>}
          {activeTab !== 'preparation' && <details className="pw-help"><summary>Comment préparer la paie ?</summary><p>Configurez les paramètres et les profils, vérifiez les primes et les variables, puis calculez et contrôlez les bulletins avant envoi.</p></details>}

          {/* PRÉ-VALIDATION — inutile sur les onglets de réglage */}
          {(!integre || activeTab === 'preview') && (preCheckResults.blockers.length > 0 || preCheckResults.warnings.length > 0) && (
            <div style={S.preCheckBar}>
              {preCheckResults.blockers.length > 0 && (
                <div style={S.preCheckSection}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}><AlertCircle size={14} color={P.rouge} /><span style={{ color: P.rouge, fontSize: 12, fontWeight: 700 }}>{preCheckResults.blockers.length} problème(s) bloquant(s)</span></div>
                  {preCheckResults.blockers.slice(0, 5).map((b, i) => <div key={i} style={S.preCheckItem}><span style={{ color: P.rougeClair, fontSize: 11 }}>⚠ {b.employee} — {b.reason}</span></div>)}
                  {preCheckResults.blockers.length > 5 && <div style={S.preCheckItem}><span style={{ color: P.rougeClair, fontSize: 11 }}>...et {preCheckResults.blockers.length - 5} autre(s)</span></div>}
                </div>
              )}
              {preCheckResults.warnings.length > 0 && (
                <div style={S.preCheckSection}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}><AlertTriangle size={14} color={P.ambre} /><span style={{ color: P.ambre, fontSize: 12, fontWeight: 700 }}>{preCheckResults.warnings.length} avertissement(s)</span></div>
                  {preCheckResults.warnings.slice(0, 3).map((w, i) => <div key={i} style={S.preCheckItem}><span style={{ color: P.ambreClair, fontSize: 11 }}>⚠ {w.employee} — {w.reason}</span></div>)}
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><CheckCircle size={14} color={P.vert} /><span style={{ color: P.vert, fontSize: 12, fontWeight: 700 }}>{preCheckResults.ready.length} employé(s) prêt(s)</span></div>
            </div>
          )}

          {/* PÉRIODE — les primes, les imports et les fiches sont rattachés à une période */}
          {(!integre || activeTab === 'preview') && activeTab !== 'amo' && activeTab !== 'amo-declaration' && (
          <div style={S.periodBar}>
            <div style={S.periodGroup}>
              <FormLabel help="Date de début" example="01/06/2025">Début période</FormLabel>
              <input type="date" value={periodStart} onChange={e => setPeriodStart(e.target.value)} style={S.input} />
            </div>
            <div style={S.periodGroup}>
              <FormLabel help="Date de fin" example="30/06/2025">Fin période</FormLabel>
              <input type="date" value={periodEnd} onChange={e => setPeriodEnd(e.target.value)} style={S.input} />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <div style={S.periodInfo}>
                <Calendar size={14} color={P.texteDoux2} />
                <span style={{ color: P.texteDoux2, fontSize: 12 }}>
                  {periodStart && periodEnd ? `${Math.ceil((new Date(periodEnd) - new Date(periodStart)) / 86400000) + 1} jours (${getWorkingDaysInMonth} ouvrables)` : '—'}
                </span>
              </div>
            </div>
          </div>

          )}

          {/* ONGLETS — la coque porte les siens */}
          {!integre && (
          <div style={S.tabs}>
            {[
              { key: 'settings', icon: Settings, label: 'Paramètres' },
              { key: 'preview', icon: Eye, label: 'Fiches générées', badge: previewRows.length || null },
            ].map(tab => (
              <button key={tab.key} onClick={() => changerOnglet(tab.key)} style={{ ...S.tabBtn, ...(activeTab === tab.key ? S.tabBtnActive : {}) }}>
                <tab.icon size={15} /><span>{tab.label}</span>
                {tab.badge && <span style={S.tabBadge}>{tab.badge}</span>}
              </button>
            ))}
          </div>

          )}

          {/* ═══ ONGLET PARAMÈTRES ═══ */}
          {activeTab === 'settings' && (
            <EncartTrousPaie salaries={employees} reglages={reglagesPourTrous(settings)} />
          )}
          {activeTab === 'settings' && (
            <div className="pay-grid-2 pw-settings-layout" style={S.grid2}>
              <div style={S.card} className="pay-card pw-settings-editor">
                <div style={S.cardHeader}>
                  <div style={S.cardHeaderLeft}>
                    <div style={S.cardIcon}><Settings size={18} color={P.ambre} /></div>
                    <div><h3 style={S.cardTitle}>Paramètres du moteur de paie</h3><p style={S.cardSub}>Choisissez les données utilisées et les règles appliquées au salaire.</p></div>
                  </div>
                </div>

                <div className="pw-settings-guide"><span className="pw-eyebrow">PAS BESOIN D’ÊTRE COMPTABLE</span><p><strong>Trois choses à distinguer :</strong> les données reçues, les sommes ajoutées ou retirées, et la présentation du bulletin.</p><p>Vos choix restent en cours de modification jusqu’à leur enregistrement. Ils ne recalculent pas les bulletins déjà enregistrés.</p></div>
                <nav className="pw-settings-nav" aria-label="Aller à un groupe de paramètres"><a href="#paie-bases">Base de calcul</a><a href="#paie-sources">Données utilisées</a><a href="#paie-regles">Ajouts & déductions</a><a href="#paie-entreprise">Entreprise</a><a href="#paie-presentation">Présentation</a><a href="#paie-signatures">Signatures</a></nav>
                <h4 className="pw-settings-heading" id="paie-bases"><span>01</span> La base du calcul</h4>
                <p className="pw-settings-help">Le pays et ses règles fiscales se règlent dans Fiscalité. Ici, définissez la devise et les valeurs servant à convertir un salaire en montant par jour ou par heure.</p>
                <div className="pay-form-grid" style={S.formGrid}>
                  <div style={S.formGroup}><FormLabel help="Devise de l’entreprise — elle est enregistrée sur l’entreprise, et sert à tous les bulletins" example="XAF, EUR" required>Devise</FormLabel><input value={settings.currency || ''} onChange={e => changerDevise(e.target.value)} style={S.input} placeholder="XAF, XOF, EUR" /></div>
                  <div style={S.formGroup}><FormLabel help="Rythme de paie enregistré pour l’entreprise. Vérifiez aussi les dates sélectionnées avant de calculer.">Rythme de paie</FormLabel>
                    <select value={settings.salary_period || 'monthly'} onChange={e => setSettings(p => ({ ...p, salary_period: e.target.value }))} style={S.select}>
                      <option value="monthly">Mensuelle</option><option value="biweekly">Bimensuelle — sens à préciser</option><option value="weekly">Hebdomadaire</option>
                    </select>
                  </div>
                  <div style={S.formGroup}><FormLabel help="Nombre de jours utilisé pour obtenir un montant journalier à partir du salaire de base" example="220 000 ÷ 22 = 10 000 par jour">Jours de référence</FormLabel><input type="number" value={settings.working_days_divisor} onChange={e => setSettings(p => ({ ...p, working_days_divisor: e.target.value }))} style={S.input} /></div>
                  <div style={S.formGroup}><FormLabel help="Nombre d’heures utilisé pour obtenir un montant horaire" example="173 330 ÷ 173,33 = 1 000 par heure">Heures de référence</FormLabel><input type="number" step="0.01" value={settings.hourly_divisor} onChange={e => setSettings(p => ({ ...p, hourly_divisor: e.target.value }))} style={S.input} /></div>
                </div>

                <div className="pw-settings-example"><strong>Un exemple simple</strong><p>Un salaire de base de 220 000 divisé par 22 donne 10 000 par jour. Avec 173 330 et 173,33 heures de référence, on obtient 1 000 par heure. Ces exemples ne sont pas des valeurs imposées.</p></div>
                {overtimeSettings && (
                  <div style={S.otInfoBox}>
                    <Clock size={16} color={P.orange} style={{ flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <p style={{ color: P.orange, fontSize: 13, fontWeight: 700, margin: '0 0 4px 0' }}>Heures supplémentaires configurées</p>
                      <p style={{ color: P.texteDoux2, fontSize: 12, margin: 0 }}>Normal: +{overtimeSettings.rate_normal}% • Majoré: +{overtimeSettings.rate_major}% • Dimanche: +{overtimeSettings.rate_sunday}% • Férié: +{overtimeSettings.rate_holiday}%</p>
                    </div>
                    <button onClick={() => navigate('/heures-supplementaires')} className="pw-settings-button"><Edit size={14} /><span>Voir les taux des heures sup</span></button>
                  </div>
                )}

                <div style={S.toggleSection}>
                  <h4 className="pw-settings-heading" id="paie-sources"><span>02</span>Quelles données utiliser ?</h4><p className="pw-settings-help">Cocher une source permet de la prendre en compte. Cela ne signifie pas forcément qu’une somme sera retirée : les déductions se choisissent juste après.</p>
                  <div style={S.toggleGrid}>
                    {[
                      ['use_attendance_data', 'Présences En-Check', 'Reprend les heures issues des pointages retenus pour la paie.'],
                      ['use_overtime_data', 'Heures supplémentaires', 'Lit les heures supplémentaires calculées. Leur paiement se choisit ci-dessous.'],
                      ['use_absence_data', 'Absences & congés', 'Lit les absences et congés, dont le traitement dépend de leur type.'],
                      ['use_late_data', 'Retards', 'Lit les retards ; leur déduction se choisit ci-dessous.'],
                      ['use_holiday_work_data', 'Jours fériés travaillés', 'Repère le travail effectué un jour férié.'],
                      ['use_imported_variables', 'Variables importées', 'Utilise les variables enregistrées après import, par exemple une prime.'],
                    ].map(([key, label, desc]) => (
                      <label key={key} className="pw-setting-choice" style={S.toggleItem}><input type="checkbox" checked={!!settings[key]} onChange={e => setSettings(p => ({ ...p, [key]: e.target.checked }))} style={S.checkbox} /><div><span style={S.toggleLabel}>{label}</span><span style={S.toggleDesc}>{desc}</span></div></label>
                    ))}
                  </div>
                </div>

                <div style={S.toggleSection}>
                  <h4 className="pw-settings-heading" id="paie-regles"><span>03</span>Que faut-il ajouter ou retirer ?</h4><p className="pw-settings-help">Ces choix ont un effet sur le montant calculé. Vérifiez les absences, congés et retards avant de calculer ; les règles applicables restent celles de votre entreprise.</p>
                  <div style={S.toggleGrid}>
                    {[
                      ['deduct_absence', 'Déduire les absences', 'Applique les déductions prévues pour les absences concernées, pas automatiquement pour tous les congés.'],
                      ['deduct_late', 'Déduire les retards', 'Déduit la durée de retard selon le montant horaire calculé.'],
                      ['include_overtime_in_payroll', 'Payer les heures sup', 'Ajoute au salaire les heures supplémentaires selon les taux configurés.'],
                    ].map(([key, label, desc]) => (
                      <label key={key} className="pw-setting-choice" style={S.toggleItem}><input type="checkbox" checked={!!settings[key]} onChange={e => setSettings(p => ({ ...p, [key]: e.target.checked }))} style={S.checkbox} /><div><span style={S.toggleLabel}>{label}</span><span style={S.toggleDesc}>{desc}</span></div></label>
                    ))}
                  </div>
                </div>

                {/* INFOS ENTREPRISE ENRICHIES */}
                <div style={S.toggleSection}>
                  <h4 className="pw-settings-heading" id="paie-entreprise"><span>04</span>Identifier votre entreprise</h4><p className="pw-settings-help">Ces informations servent à identifier l’employeur sur le bulletin. Reprenez les numéros figurant sur ses documents officiels.</p>
                  <div className="pay-form-grid" style={S.formGrid}>
                    <div style={S.formGroup}><FormLabel help="Registre de Commerce">N° RCCM</FormLabel><input value={settings.company_rccm || ''} onChange={e => setSettings(p => ({ ...p, company_rccm: e.target.value }))} style={S.input} placeholder="Ex: RC/DLA/2024/B/1234" /></div>
                    <div style={S.formGroup}><FormLabel help="Numéro Identifiant Fiscal">N° Contribuable / NIF</FormLabel><input value={settings.company_nif || ''} onChange={e => setSettings(p => ({ ...p, company_nif: e.target.value }))} style={S.input} placeholder="Ex: M012345678901A" /></div>
                    <div style={S.formGroup}>
                      <FormLabel help="Numéro d'affiliation de l'organisme social, caisse sociale ou institution équivalente">
                        {socialOrgLabel ? `N° ${socialOrgLabel} employeur` : 'Numéro organisme employeur'}
                      </FormLabel>
                      <input
                        value={settings.company_cnps_number || ''}
                        onChange={e => setSettings(p => ({ ...p, company_cnps_number: e.target.value }))}
                        style={S.input}
                        placeholder="Ex: 1234567-X"
                      />
                    </div>

                    <div style={S.formGroup}>
                      <FormLabel help="Libellé affiché dans le bulletin de paie" example="CNPS, CNSS, IPRES / CSS, INPS">
                        Libellé organisme social
                      </FormLabel>
                      <input
                        value={settings.company_social_label || ''}
                        onChange={e => setSettings(p => ({ ...p, company_social_label: e.target.value }))}
                        style={S.input}
                        placeholder="Ex: CNPS"
                      />
                    </div>

                    <label className="pw-setting-choice" style={S.toggleItem}>
                      <input
                        type="checkbox"
                        checked={!!settings.hide_social_label}
                        onChange={e => setSettings(p => ({ ...p, hide_social_label: e.target.checked }))}
                        style={S.checkbox}
                      />
                      <div>
                        <span style={S.toggleLabel}>Masquer le libellé organisme social</span>
                        <span style={S.toggleDesc}>Si activé, seul le numéro sera affiché sur le bulletin</span>
                      </div>
                    </label>
                    <div style={S.formGroup}><FormLabel help="Convention collective applicable">Convention collective</FormLabel><input value={settings.company_collective_agreement || ''} onChange={e => setSettings(p => ({ ...p, company_collective_agreement: e.target.value }))} style={S.input} placeholder="Ex: Commerce et Distribution" /></div>
                  </div>
                </div>

                {/* PERSONNALISATION BULLETIN */}
                <div style={S.toggleSection}>
                  <h4 className="pw-settings-heading" id="paie-presentation"><span>05</span>Les textes du bulletin</h4><p className="pw-settings-help">Personnalisez la présentation sans changer le calcul. Exemple : un contact RH en pied de page. Faites vérifier les mentions obligatoires selon le pays.</p>
                  <div style={S.formGroup}><FormLabel help="Texte en haut du bulletin">En-tête</FormLabel><textarea rows={3} value={settings.company_header || ''} onChange={e => setSettings(p => ({ ...p, company_header: e.target.value }))} style={S.textarea} /></div>
                  <div style={S.formGroup}><FormLabel help="Texte en bas du bulletin">Pied de page</FormLabel><textarea rows={3} value={settings.company_footer || ''} onChange={e => setSettings(p => ({ ...p, company_footer: e.target.value }))} style={S.textarea} /></div>
                  <div style={S.formGroup}><FormLabel help="Mention légale obligatoire en bas du bulletin">Mention légale</FormLabel><textarea rows={2} value={settings.legal_mention || ''} onChange={e => setSettings(p => ({ ...p, legal_mention: e.target.value }))} style={S.textarea} placeholder="Ce bulletin de paie doit être conservé sans limitation de durée..." /></div>
                </div>

                {/* ═══ SIGNATURES (2 SIGNATAIRES) ═══ */}
                <div style={S.signatureBlock} id="paie-signatures">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                    <div style={{ ...S.cardIcon, background: P.ambre4 }}><PenTool size={18} color={P.ambre} /></div>
                    <div>
                      <p style={{ color: P.texte, fontSize: 14, fontWeight: 700, margin: 0 }}>Signatures numériques</p>
                      <p style={{ color: P.texteFaint, fontSize: 11, margin: '2px 0 0 0' }}>Configurez jusqu'à 2 signataires pour vos bulletins</p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <SingleSignatureManager
                      label="✍️ Signataire 1 (principal)"
                      signature={settings.signatory1_signature || ''}
                      onSignatureChange={sig => setSettings(p => ({ ...p, signatory1_signature: sig }))}
                      sigName={settings.signatory1_name || ''}
                      onSigNameChange={name => setSettings(p => ({ ...p, signatory1_name: name }))}
                      sigTitle={settings.signatory1_title || ''}
                      onSigTitleChange={title => setSettings(p => ({ ...p, signatory1_title: title }))}
                      enterpriseId={enterpriseId}
                      color={P.ambre}
                    />

                    <SingleSignatureManager
                      label="✍️ Signataire 2 (optionnel)"
                      signature={settings.signatory2_signature || ''}
                      onSignatureChange={sig => setSettings(p => ({ ...p, signatory2_signature: sig }))}
                      sigName={settings.signatory2_name || ''}
                      onSigNameChange={name => setSettings(p => ({ ...p, signatory2_name: name }))}
                      sigTitle={settings.signatory2_title || ''}
                      onSigTitleChange={title => setSettings(p => ({ ...p, signatory2_title: title }))}
                      enterpriseId={enterpriseId}
                      color={P.indigo}
                    />
                  </div>

                  <div style={{ marginTop: 14 }}>
                    <StampManager
                      stamp={settings.company_stamp || ''}
                      onStampChange={stamp => setSettings(p => ({ ...p, company_stamp: stamp }))}
                      enterpriseId={enterpriseId}
                    />
                  </div>

                  <div style={S.signatureInfo}>
                    <Info size={13} color={P.texteFaint} style={{ flexShrink: 0 }} />
                    <span style={{ color: P.texteFaint, fontSize: 11, lineHeight: 1.5 }}>Les signatures et le cachet apparaîtront en bas de chaque bulletin PDF. Formats : PNG, JPG, WebP (max 2-3 Mo).</span>
                  </div>
                </div>

                {/* LIEN CONFIG FISCALE */}
                <button type="button" className="pw-settings-fiscal" onClick={() => navigate(integre ? '/paie?onglet=apercu' : '/paie')}>
                  <div style={S.fiscalLinkIcon}><Shield size={22} color={P.violet} /></div>
                  <div style={{ flex: 1 }}>
                    <p style={S.fiscalLinkTitle}>Ouvrir les règles fiscales</p>
                    <p style={S.fiscalLinkText}>Pays, cotisations et impôt : les règles qui complètent ce calcul</p>
                  </div>
                  <ArrowRight size={18} color={P.violet} />
                </button>

                <div className="pw-settings-save">
                  <p>Prêt ? Enregistrez vos choix avant de calculer de nouvelles fiches.</p>
                  <button onClick={handleSaveSettings} className="pw-settings-button pw-settings-button-primary" disabled={saving}>
                    {saving ? <RefreshCw size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> : <Save size={16} />}
                    <span>{saving ? 'Enregistrement…' : 'Enregistrer mes réglages'}</span>
                  </button>
                </div>
              </div>

              {/* RÉSUMÉ */}
              <div style={S.card} className="pay-card pw-settings-summary">
                <div style={S.cardHeader}>
                  <div style={S.cardHeaderLeft}>
                    {/* Logo de l'entreprise à la place de l'icône d'immeuble ; repli = rond vert + icône. */}
                    <PastilleEntreprise entreprise={enterpriseData} taille={34} icone={<Building2 size={17} color={P.vert} />} style={{ ...S.cardIcon, background: P.vert1 }} />
                    <div><h3 style={S.cardTitle}>Vos repères</h3><p style={S.cardSub}>Aperçu des valeurs actuellement saisies</p></div>
                  </div>
                </div>

                {/* Logo entreprise */}
                {enterpriseData?.logo_url && (
                  <div style={{ textAlign: 'center', marginBottom: 16, padding: 14, background: '#FFF', borderRadius: 14 }}>
                    <img src={enterpriseData.logo_url} alt="Logo" style={{ maxWidth: 150, maxHeight: 60, objectFit: 'contain' }} />
                  </div>
                )}

                <div style={S.summaryList}>
                  {[
                    { label: 'Entreprise', value: enterpriseName },
                    { label: 'Adresse', value: enterpriseData?.address || 'Non renseignée', color: enterpriseData?.address ? undefined : P.texteFaint },
                    { label: 'Devise', value: settings.currency },
                    { label: 'RCCM', value: settings.company_rccm || 'Non renseigné', color: settings.company_rccm ? undefined : P.texteFaint },
                    { label: 'NIF', value: settings.company_nif || 'Non renseigné', color: settings.company_nif ? undefined : P.texteFaint },
                    {
                      label: socialOrgLabel ? `${socialOrgLabel} employeur` : 'Numéro organisme employeur',
                      value: settings.company_cnps_number || 'Non renseigné',
                      color: settings.company_cnps_number ? undefined : P.texteFaint
                    },
                    {
                      label: 'Libellé organisme social',
                      value: settings.hide_social_label
                        ? 'Masqué'
                        : (settings.company_social_label || 'Organisme social'),
                      color: settings.hide_social_label ? P.ambre : undefined
                    },
                    { label: 'Conv. collective', value: settings.company_collective_agreement || 'Non renseignée', color: settings.company_collective_agreement ? undefined : P.texteFaint },
                    { label: 'Employés actifs', value: employees.length },
                    { label: 'Profils configurés', value: `${activeProfiles.length} / ${employees.length}` },
                    { label: 'Signataire 1', value: settings.signatory1_name ? `${settings.signatory1_name}${settings.signatory1_title ? ` (${settings.signatory1_title})` : ''}` : '✗ Non configuré', color: settings.signatory1_name ? P.vert : P.rouge },
                    { label: 'Signataire 2', value: settings.signatory2_name ? `${settings.signatory2_name}${settings.signatory2_title ? ` (${settings.signatory2_title})` : ''}` : '— Optionnel', color: settings.signatory2_name ? P.vert : P.texteFaint },
                    { label: 'Signatures', value: `${[settings.signatory1_signature, settings.signatory2_signature].filter(Boolean).length}/2 configurée(s)`, color: settings.signatory1_signature ? P.vert : P.rouge },
                    { label: 'Cachet', value: settings.company_stamp ? '✓ Configuré' : '✗ Non configuré', color: settings.company_stamp ? P.vert : P.texteFaint },
                  ].map((item, i) => (
                    <div key={i} style={S.summaryItem}>
                      <span style={S.summaryLabel}>{item.label}</span>
                      <span style={{ ...S.summaryValue, color: item.color || P.texte }}>{item.value}</span>
                    </div>
                  ))}
                </div>

                {/* Aperçu signatures + cachet */}
                {(settings.signatory1_signature || settings.signatory2_signature || settings.company_stamp) && (
                  <div style={{ marginTop: 16, padding: 16, borderRadius: 14, background: '#FFF', border: '1px solid rgba(255,255,255,0.1)' }}>
                    <p style={{ color: '#888', fontSize: 10, fontWeight: 600, margin: '0 0 12px 0', textTransform: 'uppercase', letterSpacing: 1 }}>Aperçu zone signatures</p>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
                      {settings.signatory1_signature && (
                        <div style={{ textAlign: 'center', flex: 1, minWidth: 120 }}>
                          <img src={settings.signatory1_signature} alt="Sig1" style={{ maxWidth: 120, maxHeight: 60, objectFit: 'contain' }} />
                          <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: 4, marginTop: 4 }}>
                            {settings.signatory1_name && <p style={{ color: '#374151', fontSize: 11, fontWeight: 600, margin: 0 }}>{settings.signatory1_name}</p>}
                            {settings.signatory1_title && <p style={{ color: '#6B7280', fontSize: 9, margin: '2px 0 0 0' }}>{settings.signatory1_title}</p>}
                          </div>
                        </div>
                      )}
                      {settings.company_stamp && (
                        <div style={{ textAlign: 'center', flex: '0 0 auto' }}>
                          <img src={settings.company_stamp} alt="Cachet" style={{ maxWidth: 100, maxHeight: 100, objectFit: 'contain', opacity: 0.85 }} />
                        </div>
                      )}
                      {settings.signatory2_signature && (
                        <div style={{ textAlign: 'center', flex: 1, minWidth: 120 }}>
                          <img src={settings.signatory2_signature} alt="Sig2" style={{ maxWidth: 120, maxHeight: 60, objectFit: 'contain' }} />
                          <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: 4, marginTop: 4 }}>
                            {settings.signatory2_name && <p style={{ color: '#374151', fontSize: 11, fontWeight: 600, margin: 0 }}>{settings.signatory2_name}</p>}
                            {settings.signatory2_title && <p style={{ color: '#6B7280', fontSize: 9, margin: '2px 0 0 0' }}>{settings.signatory2_title}</p>}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {preCheckResults.blockers.length > 0 && <div style={S.warningNote}><AlertTriangle size={14} color={P.rouge} /><span>{preCheckResults.blockers.length} problème(s) bloquant(s)</span></div>}
                {preCheckResults.ready.length === employees.length && employees.length > 0 && <div style={S.successNote}><CheckCircle size={14} color={P.vert} /><span>Tous les employés sont prêts ✓</span></div>}
              </div>
            </div>
          )}


          {/* ═══ ONGLET PREVIEW ═══ */}
          {activeTab === 'preview' && (
            <div className="pw-calculated-slips">
              {historiqueSelection && historiqueSelection.enterpriseId === enterpriseId && historiqueSelection.debut === periodStart && historiqueSelection.fin === periodEnd ? <HistoriqueBulletins client={supabase} selection={historiqueSelection} employees={employees} S={S} P={P} onClose={() => setHistoriqueSelection(null)} /> : <>
              <details className="pw-slip-guide"><summary>Comprendre les fiches calculées et leur envoi</summary><h3>{autoSendAfterCalculation ? 'Ce calcul déclenchera l’envoi des fiches vérifiées' : 'Calculer n’est pas encore publier'}</h3><ol><li><strong>Contrôler</strong><span>{autoSendAfterCalculation ? 'Vérifiez les profils, variables et règles avant de lancer le calcul.' : 'Relisez chaque montant et les éléments utilisés.'}</span></li><li><strong>Télécharger</strong><span>Le PDF ou Excel reste un document de contrôle.</span></li><li><strong>{autoSendAfterCalculation ? 'Envoi automatique' : 'Publier'}</strong><span>{autoSendAfterCalculation ? 'Après le calcul et les contrôles, toutes les fiches du lot deviennent consultables, sans paiement.' : 'Envoyer rend la fiche consultable par le salarié, sans transférer d’argent.'}</span></li></ol><details><summary>Brut, net et coût employeur : quelle différence ?</summary><p>Le brut est la rémunération avant les déductions salariales. Le net est le montant à verser après les retenues, cotisations salariales et impôt calculés. Le coût employeur ajoute au brut les charges patronales calculées. Les totaux ci-dessous additionnent uniquement les fiches de ce calcul, pas l’historique.</p></details></details>
              {previewRows.some(row => row.amo_historique_inconnu) && <div role="alert" className="pw-slip-guide">
                <strong>Historique AMO à vérifier avant publication</strong>
                <p>La retenue AMO n’a pas pu être déterminée pour les salariés ci-dessous ; le net calculé n’intègre pas de retenue AMO vérifiée. Corrigez la fiche AMO puis relancez le calcul.</p>
                <ul>{previewRows.filter(row => row.amo_historique_inconnu).map(row => <li key={row.employee?.id}>{row.employee?.first_name} {row.employee?.last_name} : {row.amo_raison}</li>)}</ul>
              </div>}
              <div style={S.summaryTopGrid}>
                <div style={S.summaryTopCard}><DollarSign size={18} color={P.vert} /><div><div style={S.summaryTopValue}>{previewRows.length ? fmt(summary.totalGross) : '—'}</div><div style={S.summaryTopLabel}>Total brut</div></div></div>
                <div style={S.summaryTopCard}><Wallet size={18} color={P.ambre} /><div><div style={S.summaryTopValue}>{previewRows.length ? fmt(summary.totalNet) : '—'}</div><div style={S.summaryTopLabel}>Total net</div></div></div>
                <div style={S.summaryTopCard}><TrendingUp size={18} color={P.rouge} /><div><div style={S.summaryTopValue}>{previewRows.length ? fmt(summary.totalCost) : '—'}</div><div style={S.summaryTopLabel}>Coût employeur</div></div></div>
                <div style={S.summaryTopCard}><Users size={18} color={P.indigo} /><div><div style={S.summaryTopValue}>{summary.totalEmployees}</div><div style={S.summaryTopLabel}>Fiches calculées</div></div></div>
                <div style={S.summaryTopCard}><Send size={18} color={summary.alreadySent > 0 ? P.vert : P.texteFaint} /><div><div style={S.summaryTopValue}>{summary.alreadySent} / {summary.totalEmployees}</div><div style={S.summaryTopLabel}>Envoyées</div></div></div>
                <div style={S.summaryTopCard}><Wallet size={18} color={summary.paidCount > 0 ? P.indigo : P.texteFaint} /><div><div style={S.summaryTopValue}>{paiementConnu ? `${summary.paidCount} / ${summary.totalEmployees}` : '—'}</div><div style={S.summaryTopLabel}>{paiementConnu ? 'Payées' : 'Paiement non suivi'}</div></div></div>
              </div>

              {previewRows.length > 0 && (
                <div style={S.sendAllBar}>
                  <div style={{ flex: 1 }}><p style={{ color: P.texte, fontSize: 14, fontWeight: 700, margin: '0 0 4px 0' }}>Publier les fiches</p><p style={{ color: P.texteDoux2, fontSize: 12, margin: 0 }}>Chaque employé pourra consulter sa fiche.{hasSignatures && ' Les signatures seront incluses.'}{hasStamp && ' Le cachet sera inclus.'}</p></div>
                  <button onClick={handleExportExcel} className="pw-settings-button"><Table size={16} /><span>Export Excel</span></button>
                  <button onClick={handleSendAllToEmployees} className="pw-settings-button pw-settings-button-primary" disabled={sendingSlips}>
                    {sendingSlips ? <RefreshCw size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> : <Send size={16} />}
                    <span>{sendingSlips ? 'Envoi...' : `Envoyer ${previewRows.length} fiche(s)`}</span>
                  </button>
                </div>
              )}

              <div style={S.card} className="pay-card">
                <div style={S.cardHeader}><div style={S.cardHeaderLeft}><div style={{ ...S.cardIcon, background: P.vert1 }}><FileText size={18} color={P.vert} /></div><div><h3 style={S.cardTitle}>Bulletins de paie</h3><p style={S.cardSub}>Période : {periodStart} → {periodEnd} • {getWorkingDaysInMonth} jours ouvrables</p></div></div></div>
                <SearchBar value={searchPreview} onChange={setSearchPreview} placeholder="Filtrer les fiches..." />

                {filteredPreviewRows.length === 0 ? (
                  <div style={{ ...S.emptyMini, marginTop: 12 }}><Calendar size={18} color={P.texteFaint} /><span>{previewRows.length === 0 ? 'Aucun calcul pour cette période. Utilisez « Vérifier et calculer les bulletins ».' : 'Aucun résultat'}</span></div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
                    {filteredPreviewRows.map((row, i) => {
                      const isSent = sentSlips.has(row.employee?.id)
                      const salaryTypeLabel = { monthly: 'Mensuel', hourly: 'Horaire', daily: 'Journalier' }[row.profile?.salary_type] || 'Mensuel'
                      const empCumul = annualCumuls[row.employee?.id]
                      const empLeave = leaveBalances[row.employee?.id]

                      return (
                        <div className="pw-calculated-card" key={row.employee?.id || i} style={S.previewCard}>
                          <div style={S.previewHeader}>
                            <div>
                              <div style={S.previewName}>
                                {row.employee?.first_name} {row.employee?.last_name}
                                <Badge color={row.profile?.salary_type === 'monthly' ? P.indigo : row.profile?.salary_type === 'hourly' ? P.ambre : P.vert}>{salaryTypeLabel}</Badge>
                                {row.employee?.classification && <Badge color={P.violet}>{row.employee.classification}</Badge>}
                                {isSent && <span style={S.sentBadge}><CheckCircle2 size={12} /> Envoyée</span>}
                                <BadgePaiement paiement={paidSlips.get(row.employee?.id)} S={S} P={P} />
                                {protectionPeriodePaie(protectionsPaie, row.employee?.id, periodStart, periodEnd).etat === 'historique_a_verifier' && <ConflitPaie client={supabase} employee={row.employee} enterpriseId={enterpriseId} periodStart={periodStart} periodEnd={periodEnd} row={row} previewRows={previewRows} requestId={generationRequest.current} buildPayslipData={buildPayslipData} calculerRectificationHistorique={calculerRectificationHistorique} />}
                              </div>
                              <div style={S.previewSub}>
                                {row.employee?.matricule} • {row.employee?.position || row.employee?.department || 'Employé'}
                                {row.employee?.cnps_number && ` • ${socialOrgLabel ? `${socialOrgLabel}: ${row.employee.cnps_number}` : row.employee.cnps_number}`}
                                {row.sources?.encheck?.workedDays > 0 && ` • ${row.sources.encheck.workedDays}j travaillés`}
                                {row.employee?.hire_date && ` • Emb: ${new Date(row.employee.hire_date).toLocaleDateString('fr-FR')}`}
                              </div>
                            </div>
                            <div style={S.previewActions}>
                              <div style={S.previewNet}><small className="pw-net-caption">Net à verser</small>{fmt(row.netSalary)}</div>
                              <button onClick={() => handleDownloadSlip(row)} style={S.downloadBtn}><Download size={14} /><span>PDF</span></button>
                              <ActionsProtectionPlanningPaie
                                client={supabase} employee={row.employee} enterpriseId={enterpriseId}
                                periodStart={periodStart} periodEnd={periodEnd} protectionsPaie={protectionsPaie}
                                row={row} previewRows={previewRows} requestId={generationRequest.current}
                                buildPayslipData={buildPayslipData} formatAmount={fmt} S={S} P={P}
                              />
                              <button onClick={() => handleSendToEmployee(row)} style={{ ...S.sendBtn, ...(isSent ? { opacity: 0.6 } : {}) }}><Send size={14} /><span>{isSent ? 'Renvoyer' : 'Envoyer'}</span></button>
                              {isSent && (
                                <ActionPaiement row={row} enterpriseId={enterpriseId} periodStart={periodStart} periodEnd={periodEnd} adminId={admin?.id} currency={settings.currency} isSent={isSent} paiement={paidSlips.get(row.employee?.id) || null} S={S} P={P} onPaiementChange={paiement => setPaiement(row.employee?.id, paiement)} />
                              )}
                              {isSent && <button onClick={() => handleDeleteSentSlip(row)} style={S.deleteSentBtn} title="Retirer"><Trash2 size={14} /><span>Retirer</span></button>}
                            </div>
                          </div>

                          <div style={S.previewGrid}>
                            <div style={S.previewMini}><span style={S.previewMiniLabel}>Base / Taux</span><span style={S.previewMiniValue}>{row.profile?.salary_type === 'monthly' ? fmt(row.profile?.base_salary) : row.profile?.salary_type === 'hourly' ? `${fmt(row.profile?.hourly_rate)}/h` : `${fmt(row.profile?.daily_rate)}/j`}</span></div>
                            <div style={S.previewMini}><span style={S.previewMiniLabel}>Total gains</span><span style={{ ...S.previewMiniValue, color: P.vert }}>{fmt(row.totalEarnings)}</span></div>
                            <div style={S.previewMini}><span style={S.previewMiniLabel}>Salaire brut</span><span style={S.previewMiniValue}>{fmt(row.grossSalary)}</span></div>
                            <div style={S.previewMini}><span style={S.previewMiniLabel}>Total retenues</span><span style={{ ...S.previewMiniValue, color: P.rouge }}>- {fmt(row.totalDeductions)}</span></div>
                            <div style={S.previewMini}><span style={S.previewMiniLabel}>Coût employeur</span><span style={S.previewMiniValue}>{fmt(row.employerCost)}</span></div>
                            {row.sources?.encheck?.totalOvertimeAllMinutes > 0 && <div style={S.previewMini}><span style={S.previewMiniLabel}>Heures sup</span><span style={{ ...S.previewMiniValue, color: P.orange }}>{Math.floor(row.sources.encheck.totalOvertimeAllMinutes / 60)}h{(row.sources.encheck.totalOvertimeAllMinutes % 60).toString().padStart(2, '0')}</span></div>}
                            {empLeave && <div style={S.previewMini}><span style={S.previewMiniLabel}>Congés restants</span><span style={{ ...S.previewMiniValue, color: P.indigo }}>{empLeave.remaining}j / {empLeave.acquired}j</span></div>}
                          </div>

                          {row.earnings?.length > 0 && (
                            <div style={S.earningsDetail}><p style={S.detailTitle}>Gains ({row.earnings.length})</p><div style={S.detailGrid}>{row.earnings.map((e, ei) => (<div key={ei} style={S.detailLine}><span style={{ color: P.texteDoux, fontSize: 11 }}>{e.label}</span><span style={{ color: P.vert, fontSize: 11, fontWeight: 700 }}>{fmt(e.amount)}</span></div>))}</div></div>
                          )}

                          <PanneauFiscalBulletin row={row} S={S} P={P} />

                          {/* ⚠️ 187 — provisoire ou définitif, le bulletin doit le dire. */}
                          <EtatClotureBulletin etatCloture={row.etat_cloture} />

                          {/* ⚠️ 187 — le rappel, expliqué (ne rend rien s'il n'y en a pas). */}
                          {/* ⚠️ 194 — les heures complémentaires, dépliées (ne rend rien s'il n'y en a pas). */}
                          <DetailSemainesComplementaires heuresComplementaires={row.heures_complementaires} />
                          <ExplicationRappelPaie rappel={row.rappel_periode_precedente} />

                          {/* Cumuls annuels */}
                          {empCumul && empCumul.slipCount > 0 && (
                            <div style={{ marginTop: 10, padding: 12, borderRadius: 12, background: P.ambre11, border: `1px solid ${P.ambre3}` }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}><TrendingUp size={14} color={P.ambre} /><span style={{ color: P.ambre, fontSize: 12, fontWeight: 700 }}>Cumuls annuels ({empCumul.slipCount} mois)</span></div>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
                                <div style={S.taxMini}><span style={S.taxMiniLabel}>Brut cumulé</span><span style={S.taxMiniValue}>{fmt(empCumul.grossTotal)}</span></div>
                                <div style={S.taxMini}><span style={S.taxMiniLabel}>Net cumulé</span><span style={S.taxMiniValue}>{fmt(empCumul.netTotal)}</span></div>
                                <div style={S.taxMini}><span style={S.taxMiniLabel}>Cotis. cumulées</span><span style={S.taxMiniValue}>{fmt(empCumul.employeeContribTotal)}</span></div>
                                <div style={S.taxMini}><span style={S.taxMiniLabel}>Impôt cumulé</span><span style={S.taxMiniValue}>{fmt(empCumul.taxTotal)}</span></div>
                              </div>
                            </div>
                          )}

                          <ApercuSignaturesPaie settings={settings} S={S} P={P} />
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              </>}
            </div>
          )}

          {/* ═══ MODALES ═══ */}
          {showFicheRemuneration && selectedEmployeeId && <FicheEmployeModal champInitial="remuneration" periodePaieInitiale={{ debut: periodStart, fin: periodEnd }} employee={employees.find(e => e.id === selectedEmployeeId)} entreprises={enterpriseData ? [enterpriseData] : []} onClose={() => setShowFicheRemuneration(false)} onSaved={async () => {
            generationRequest.current += 1
            setRevisionElementsPeriode(n => n + 1)
            setPreviewRows([])
            setTaxConfirmation(null)
            const [personnes, profils] = await Promise.all([
              supabase.from('employees').select('id, enterprise_id, first_name, last_name, matricule, department, position, is_active, hire_date, cnps_number, professional_category, echelon, classification, contract_type, marital_status, dependents_count, photo_url, salaire_base, salary_type, hourly_rate, daily_rate').eq('enterprise_id', enterpriseId).eq('is_active', true).order('last_name'),
              supabase.from('employee_payroll_profiles').select('*, employees (id, first_name, last_name, matricule, department, position, is_active, photo_url)').eq('enterprise_id', enterpriseId).eq('is_active', true).order('created_at', { ascending: false }),
            ])
            if (personnes.error || profils.error) { toast.error('Fiche enregistrée, mais la paie n’a pas pu être relue. Rechargez la page avant de calculer.'); setEmployees([]); setProfiles([]); return }
            setEmployees(personnes.data || [])
            setProfiles(profils.data || [])
            await loadPeriodBonusesAndDeductions()
          }} />}

          {/* Modale suppression */}
          {showDeleteModal && slipToDelete && (
            <div style={S.modalOverlay} onClick={() => { if (!deletingSlip) { setShowDeleteModal(false); setSlipToDelete(null) } }}>
              <div style={S.modalContent} onClick={e => e.stopPropagation()}>
                <div style={S.modalHeader}><div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}><div style={{ width: 42, height: 42, borderRadius: 12, background: P.rouge7, border: `1px solid ${P.rouge11}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Trash2 size={22} color={P.rouge} /></div><div><h3 style={S.modalTitle}>Retirer cette fiche ?</h3><p style={S.modalSub}>Elle ne sera plus visible par l'employé.</p></div></div><button onClick={() => { if (!deletingSlip) { setShowDeleteModal(false); setSlipToDelete(null) } }} style={S.modalCloseBtn}><X size={18} /></button></div>
                <div style={{ padding: 20 }}><div style={{ padding: '14px 16px', borderRadius: 14, background: P.voile2, border: `1px solid ${P.voile4}`, display: 'flex', flexDirection: 'column', gap: 8 }}><p style={{ margin: 0, color: P.texteDoux, fontSize: 13 }}><strong>Employé :</strong> {slipToDelete.employee?.first_name} {slipToDelete.employee?.last_name}</p><p style={{ margin: 0, color: P.texteDoux, fontSize: 13 }}><strong>Période :</strong> {periodStart} → {periodEnd}</p><p style={{ margin: 0, color: P.texteDoux, fontSize: 13 }}><strong>Net :</strong> {fmt(slipToDelete.netSalary)}</p></div></div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '16px 20px', borderTop: `1px solid ${P.voile5}` }}>
                  <button onClick={() => { if (!deletingSlip) { setShowDeleteModal(false); setSlipToDelete(null) } }} style={S.modalCancelBtn} disabled={deletingSlip}>Annuler</button>
                  <button onClick={confirmDeleteSentSlip} style={S.modalDeleteBtn} disabled={deletingSlip}>{deletingSlip ? <RefreshCw size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> : <Trash2 size={16} />}<span>{deletingSlip ? 'Suppression...' : 'Retirer'}</span></button>
                </div>
              </div>
            </div>
          )}

          {/* Modale « profils manquants » — dans son composant : la page est au plafond de 2 000 lignes. */}
          {showGenerateConfirm && (
            <ResumeControles blockers={preCheckResults.blockers} ready={preCheckResults.ready.length} zoneHaute={zoneHaute} zoneBasse={zoneBasse}
              onFermer={() => setShowGenerateConfirm(false)} onGenerer={handleGeneratePreview}
              onProfils={() => { setShowGenerateConfirm(false); const id = preCheckResults.blockers.find(b => employees.some(e => e.id === b.employeeId))?.employeeId; if (id) { setSelectedEmployeeId(id); setShowFicheRemuneration(true) } else if (integre) changerOnglet('preparation') }} />
          )}

          {showHistoryModal && <ModaleHistoriquePaie S={S} P={P} loadingHistory={loadingHistory} historyPeriods={historyPeriods} periodStart={periodStart} periodEnd={periodEnd} fmt={fmt} onClose={() => setShowHistoryModal(false)} onSelect={handleSelectHistoryPeriod} />}


        </div>
      </fieldset>
    </>
  )
}

// ═══════════════════════════════════════════════════════════
// STYLES COMPLETS
// ═══════════════════════════════════════════════════════════
