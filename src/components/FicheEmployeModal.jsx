import ModalePrimesRetenues from './ModalePrimesRetenues'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  Award,
  Baby,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  CheckSquare,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Clock,
  Hash,
  Heart,
  AlertTriangle,
  Layers,
  Link2,
  Mail,
  MapPin,
  Network,
  Phone,
  Plus,
  QrCode,
  Radio,
  Shield,
  Tag,
  User,
  UserPlus,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useTheme } from '../contexts/ThemeContext'
import BadgeEmploye from './BadgeEmploye'
import RattachementPanneau from './organigramme/RattachementPanneau'
import OrganigrammeModal from './organigramme/OrganigrammeModal'
import { titreFicheEmploye } from '../services/vocabulaireEmploye'
import { texteGenreObligatoire } from '../lib/eligibilitePays'
import '../pages/PointagesAfroTech.css'
/* La modale est redevinée en post-it (21/11) : elle hérite des classes
   `fiche-v2-*` de la peau partagée, puis les reprend à son compte sous
   `.fiche-v2--postit`. Les motifs culturels du bandeau et du filigrane sont
   tombés avec la refonte — la feuille de papier fait l'objet, rien derrière. */
import './FicheEmployeModal.css'
import AmoFicheSalarie from './AmoFicheSalarie'
import VerificationContrat from './VerificationContrat'
import BeninSvg from './BeninSvg'
import { DEFAUT_RH, normaliserProfilRh, profilRhDepuisFormulaire } from '../lib/ficheRhPrivee'
import { TYPES_DOCUMENTS_FICHE, calculerStatutsDocuments } from '../lib/statutsDocumentsFiche'
import { listerDocumentsPourStatut, listerDossiersRh } from '../services/employeeHrDocuments'
import EmployeeDocumentsModal from './EmployeeDocumentsModal'
import EnterpriseHrVaultModal from './EnterpriseHrVaultModal'
import { getEmployeeTeams, addTeamMembers, getTeams } from '../services/teamService'
import { enregistrerBrouillonPlanning } from './planning/choixPlanningFiche'
import { resumerHoraireHabituel } from '../lib/resumeHoraireFiche'
import ModaleGestionPlanning from './planning/ModaleGestionPlanning'
import ExceptionDateeDepuisFiche from './planning/ExceptionDateeDepuisFiche'
const RetraiteCnssSection = lazy(() => import('./RetraiteCnssSection'))
import FicheSousModale from './FicheSousModale'

const SCOPES_GESTION_PLANNING_FICHE = Object.freeze(['collaborateur', 'date'])

// Les noms de pays sont fournis par le navigateur ; les anciennes nationalités
// saisies librement restent visibles et ne sont jamais converties silencieusement.
const nomsPays = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['fr'], { type: 'region' }) : null
const PAYS_NATIONALITE = Array.from({ length: 26 * 26 }, (_, i) => String.fromCharCode(65 + Math.floor(i / 26), 65 + i % 26))
  .map(code => ({ code, nom: nomsPays?.of(code) || code }))
  .filter(p => p.nom !== p.code)
  .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))

const DEPARTEMENTS_SUGGERES = [
  'Administration', 'Commercial', 'Comptabilité', 'Direction générale', 'Finance',
  'Informatique', 'Juridique', 'Logistique', 'Marketing', 'Opérations',
  'Production', 'Qualité', 'Ressources humaines', 'Ventes',
]
const CATEGORIES_PROFESSIONNELLES_SUGGEREES = [
  'A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4',
]
const ECHELONS_SUGGERES = [
  ...Array.from({ length: 12 }, (_, index) => String(index + 1)),
  'A', 'B', 'C', 'D', 'E',
]

const SITUATIONS_PRO = [
  ['etudiant', 'Étudiant'], ['apprenti', 'Apprenti'], ['stagiaire', 'Stagiaire'],
  ['salarie', 'Salarié'], ['independant', 'Indépendant'], ['autre', 'Autre'],
]
const CONTRATS = [
  ['CDI', 'CDI'], ['CDD', 'CDD'], ['Stage', 'Convention de stage'],
  ['Interim', 'Intérim'], ['Apprentissage', 'Apprentissage'],
  ['Freelance', 'Prestation / indépendant'], ['Autre', 'Autre contrat ou convention'],
]

function ChoixContrat({ formData, setFormData, disabled, hrAccess, suffix, autoFocus = false }) {
  const historique = formData.contract_type && !CONTRATS.some(([code]) => code === formData.contract_type)
  return <>
    <div className="fiche-v2-field">
      <label htmlFor={`contrat-type-${suffix}`}><FileText size={13} /> Type de contrat ou convention *</label>
      <select id={`contrat-type-${suffix}`} autoFocus={autoFocus} disabled={disabled} value={formData.contract_type}
        onChange={e => setFormData({ ...formData, contract_type: e.target.value })}>
        <option value="">Non précisé</option>
        {historique && <option value={formData.contract_type}>{formData.contract_type}</option>}
        {CONTRATS.map(([code, label]) => <option key={code} value={code} disabled={code === 'Autre' && !hrAccess.write && formData.contract_type !== 'Autre'}>{label}</option>)}
      </select>
      <small>Choisissez le document correspondant à la situation, sans présumer de son régime juridique.</small>
    </div>
    {formData.contract_type === 'Autre' && <div className="fiche-v2-field">
      <label htmlFor={`contrat-precision-${suffix}`}>Préciser le contrat ou la convention *</label>
      <input id={`contrat-precision-${suffix}`} disabled={disabled || !hrAccess.write} maxLength={200}
        value={hrAccess.read ? formData.contrat_autre_precision : ''} placeholder="Ex. convention de mission"
        onChange={e => setFormData(prev => ({ ...prev, contrat_autre_precision: e.target.value }))} />
      <small>{hrAccess.read ? 'À vérifier selon le pays et le document signé.' : 'Cette précision n’est pas accessible avec votre compte.'}</small>
    </div>}
  </>
}

async function hasherPinEmploye(pin) {
  const sel = 'EnCheck_2024_Secure'
  const contenu = `${sel}${pin}${sel}`
  const encoder = new TextEncoder()
  const data = encoder.encode(contenu)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

export default function FicheEmployeModal({
  employee = null,
  champInitial = null,
  libelleAnnulation = null,
  mode,
  scheduleInfo = null,
  entreprises = [],
  /*  La liste des collègues, quand la page la tient déjà. Le panneau de
     rattachement s'en sert pour s'afficher TOUT DE SUITE ; il relit la base
     ensuite, car cette liste peut être filtrée par la recherche de la page. */
  employes = [],
  defaultEnterpriseId = '',
  isSuperAdmin = false,
  canEdit = true,
  // Recette interne uniquement : jamais passée par les pages de production.
  semaineVersionneeInterne = false,
  /**  🗣️ Le mot renommé par le client (« Collaborateurs »), ou `null`.
   *   Fourni par la page Employés ; absent ailleurs (Pointages, Pauses), où
   *   la fiche garde alors ses mots d'origine. */
  vocabulaire = null,
  onClose,
  onSaved,
  onOperationStart = null,
  /*  Ouverture du modal Contrat (remplace le lien vers /contrat/:id supprimé).
      Fourni par la page Contrats et par Employes. Quand absent, le lien garde
      son comportement de navigation (compatibilité avec les autres pages). */
  onViewContrat,
  onVoirAccidents,
  onOpenOrganigramme,
  /*  Ouvrir la fiche d'une AUTRE personne depuis l'organigramme. La page
      décide quoi faire du panneau de rattachement en cours : ici on ne fait
      que demander, pour ne pas refermer un travail commencé. */
  onVoirFiche,
  /*  📎 LE BOUTON LIAISON (12/12/2026) — « en plus du bouton organigramme, qui
      reste ». Il ouvre le panneau de rattachement : au-dessus (le responsable),
      à côté (les pairs et leur ordre), en dessous (les subordonnés). */
  onOpenRattachement,
  /*  La fiche peut s'ouvrir DÉJÀ sur le panneau (clic « Rattacher » d'une
     carte de l'organigramme). Le drapeau ne vaut qu'à l'ouverture. */
  ouvreLiaison = false,
}) {
  const { darkMode = true } = useTheme() || { darkMode: true }

  const titreFiche = titreFicheEmploye(vocabulaire?.mot)
  const isCreate = mode === 'create' || !employee?.id
  const effectiveCanEdit = isCreate ? true : Boolean(canEdit)

  const [activeTab, setActiveTab] = useState(champInitial === 'remuneration' ? 'paie_paiement' : champInitial === 'amo' ? 'amo' : ['hire_date', 'contract_type', 'matricule'].includes(champInitial) ? 'contrat' : champInitial === 'cnps_number' ? 'civil_cnps' : 'identite')
  const [showPin, setShowPin] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadingFullEmployee, setLoadingFullEmployee] = useState(false)
  useEffect(() => { if ((saving || loadingFullEmployee) && onOperationStart) return onOperationStart() }, [saving, loadingFullEmployee, onOperationStart])
  const [employeeReadError, setEmployeeReadError] = useState(false)
  const [employeeReadRevision, setEmployeeReadRevision] = useState(0)
  const [showBadgeModal, setShowBadgeModal] = useState(false)
  const [gestionPrimesOuverte, setGestionPrimesOuverte] = useState(false)
  const [showRattachement, setShowRattachement] = useState(Boolean(ouvreLiaison))
  const [showDocumentsModal, setShowDocumentsModal] = useState(false)
  const [vaultAdminId, setVaultAdminId] = useState(null)
  const [hrAccess, setHrAccess] = useState({ loading: true, read: false, write: false, sensitiveRead: false, sensitiveWrite: false, error: false })
  const [documentsEtat, setDocumentsEtat] = useState({ statut: 'loading', donnees: null })
  const [documentsRevision, setDocumentsRevision] = useState(0)
  const [equipesOfficielles, setEquipesOfficielles] = useState({ cle: '', statut: 'loading', noms: [] })
  const [brouillonPlanning, setBrouillonPlanning] = useState(null)
  const [equipeDraft, setEquipeDraft] = useState(null)
  const [gestionPlanningOuverte, setGestionPlanningOuverte] = useState(false)
  const [exceptionDateeFiche, setExceptionDateeFiche] = useState(null)
  const [sousModale, setSousModale] = useState(null)
  const [revisionSousModale, setRevisionSousModale] = useState(0)
  const [horaireFiche, setHoraireFiche] = useState({ cle: '', statut: 'loading', resume: '' })
  const hrHasProfile = useRef(false)
  const hrInitial = useRef(null)
  //  ⚠️ LE BOUTON ORGANIGRAMME NE DOIT JAMAIS DISPARAÎTRE.
  //  Trois pages sur quatre (Pointages, Pauses, fiche 360°) n'ouvrent pas
  //  l'organigramme : elles ne passent pas `onOpenOrganigramme`. Le bouton
  //  était alors simplement absent de l'en-tête — « on ne le voit pas quand
  //  il s'agit d'un employé qui existe », constat du 12/12/2026.
  //  La fiche sait ouvrir cette modale elle-même : elle le fait quand la page
  //  ne le fait pas, et délègue quand la page le fait.
  const [organigrammeLocal, setOrganigrammeLocal] = useState(null)
  const [enterpriseList, setEnterpriseList] = useState(entreprises)
  const [enterpriseMeta, setEnterpriseMeta] = useState(employee?.enterprises || null)
  const [departmentSuggestions, setDepartmentSuggestions] = useState([])

  // D-020 : la modale se ferme au clavier. Le badge QR a SON propre écouteur
  // d'Échap (BadgeEmploye) : quand il est ouvert, on ne fait rien, sinon une
  // seule touche fermerait les deux couches d'un coup.
  useEffect(() => {
    const surTouche = (evenement) => {
      if (evenement.key !== 'Escape' || showBadgeModal || showRattachement || gestionPlanningOuverte || exceptionDateeFiche || sousModale || gestionPrimesOuverte) return
      onClose?.()
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [onClose, showBadgeModal, showRattachement, gestionPlanningOuverte, exceptionDateeFiche, sousModale, gestionPrimesOuverte])

  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(employee?.photo_url || null)
  const fileInputRef = useRef(null)
  const dateDepartInitialeRef = useRef(undefined)
  const dateNaissanceInitialeRef = useRef(undefined)
  const dateEmbaucheInitialeRef = useRef(undefined)
  const numeroCnssInitialRef = useRef(undefined)
  const remunerationInitialeRef = useRef(null)
  const initialMachinePinRef = useRef(
    employee?.machine_pin != null ? String(employee.machine_pin) : ''
  )

  const [formData, setFormData] = useState(() => ({
    enterprise_id:
      employee?.enterprise_id ||
      defaultEnterpriseId ||
      entreprises?.[0]?.id ||
      '',
    ...DEFAUT_RH,
    matricule: employee?.matricule || '',
    first_name: employee?.first_name || '',
    last_name: employee?.last_name || '',
    pin: '',
    machine_pin: employee?.machine_pin != null ? String(employee.machine_pin) : '',
    email: employee?.email || '',
    phone: employee?.phone || '',
    department: employee?.department || '',
    position: employee?.position || '',
    photo_url: employee?.photo_url || '',
    date_of_birth: employee?.date_of_birth || '',
    place_of_birth: employee?.place_of_birth || '',
    nationality: employee?.nationality || '',
    gender: employee?.gender || '',
    marital_status: employee?.marital_status || '',
    dependents_count: employee?.dependents_count ?? 0,
    national_id_number: employee?.national_id_number || '',
    hire_date:
      employee?.hire_date ||
      (isCreate ? new Date().toISOString().split('T')[0] : ''),
    contract_type: employee?.contract_type || '',
    contract_end_date: employee?.contract_end_date || '',
    date_depart_effectif: employee?.date_depart_effectif || '',
    /* ═══ NOUVEAUX CHAMPS — Parcours salarié (pays-indépendants) ═══ */
    iban: employee?.iban || '',
    bic: employee?.bic || '',
    banque: employee?.banque || '',
    compte_bancaire: employee?.compte_bancaire || '',
    mobile_money_operator: employee?.mobile_money_operator || '',
    mobile_money_number: employee?.mobile_money_number || '',
    competences: employee?.competences || [],
    certifications: employee?.certifications || [],
    formations: employee?.formations || [],
    historique_pro: employee?.historique_pro || [],
    objectifs_annee: employee?.objectifs_annee || '',
    /* ═══ FIN NOUVEAUX CHAMPS ═══ */
    /*  ⚖️ ROUGE 4 — L'ESSAI, ENFIN SAISISSABLE.
        `controlerEssai` savait déjà confronter une durée d'essai à l'article
        21 du Code (15 jours / 1 mois / 3 mois selon la catégorie), mais la
        fiche n'enregistrait NI la durée NI le renouvellement : le contrôle
        ne pouvait donc jamais s'exécuter sur une donnée réelle. Un contrôle
        sans champ n'est pas un contrôle, c'est une fonction. */
    essai_jours: employee?.essai_jours ?? '',
    essai_renouvele: employee?.essai_renouvele === true,
    professional_category: employee?.professional_category || '',
    echelon: employee?.echelon || '',
    classification: employee?.classification || '',
    cnps_number: employee?.cnps_number || '',
    tax_id_number: employee?.tax_id_number || '',
    /* ⚖️ CHAMPS LÉGAUX BÉNIN — saisis quand l'entreprise du salarié est au
       Bénin (country_code = 'BJ'), visibles dans les deux sections
       thématiques « Légal BJ » (10 champs, 2 colonnes de 5). NULL =
       « non renseigné » : le produit n'invente ni un salaire, ni un mode
       de paiement, ni un motif de CDD. */
    lieu_travail: employee?.lieu_travail || '',
    salaire_base:
      employee?.salaire_base != null ? String(employee.salaire_base) : '',
    salary_type: employee?.salary_type || '',
    hourly_rate: employee?.hourly_rate != null ? String(employee.hourly_rate) : '',
    daily_rate: employee?.daily_rate != null ? String(employee.daily_rate) : '',
    primes_avantages: employee?.primes_avantages || '',
    mode_paiement: employee?.mode_paiement || '',
    date_paiement: employee?.date_paiement || '',
    duree_hebdomadaire:
      employee?.duree_hebdomadaire != null
        ? String(employee.duree_hebdomadaire)
        : '',
    temps_partiel: employee?.temps_partiel === true,
    delai_preavis: employee?.delai_preavis != null
      ? String(employee.delai_preavis)
      : '',
    motif_cdd: employee?.motif_cdd || '',
    renouvellement_cdd: employee?.renouvellement_cdd === true,
    convention_collective: employee?.convention_collective || '',
    date_signature: employee?.date_signature || '',
    lieu_signature: employee?.lieu_signature || '',
    statut_signature: employee?.statut_signature || '',
    /* ═══ NOUVEAUX CHAMPS — Documents & Paiement ═══ */
    contrat_signe_url: employee?.contrat_signe_url || '',
    cni_url: employee?.cni_url || '',
    diplomes_url: employee?.diplomes_url || '',
    payment_frequency: employee?.payment_frequency || 'monthly',
    preferred_payment_day: employee?.preferred_payment_day
      ? String(employee.preferred_payment_day)
      : '',
    /* ═══ FIN NOUVEAUX CHAMPS ═══ */
  }))

  //  ⚠️ LE PAYS DE L'ENTREPRISE DU SALARIÉ, pas « le Bénin ».
  //     Un pays inconnu laisse le module répondre « aucune règle » — ce qui
  //     est vrai, et vaut mieux qu'un article béninois cité hors du Bénin.
  //     ⚠️ CE CALCUL LIT `formData` : IL NE PEUT PAS VIVRE PLUS HAUT.
  //     Posé avant la déclaration, il jetait « Cannot access 'formData'
  //     before initialization » et la fiche s'ouvrait BLANCHE. Le pays se
  //     dérive donc du formulaire, après lui.
  const entreprisePourFiche = useMemo(() => {
    const sources = [
      enterpriseList.find((e) => e.id === formData.enterprise_id),
      enterpriseMeta?.id === formData.enterprise_id ? enterpriseMeta : null,
      employee?.enterprises?.id === formData.enterprise_id ? employee.enterprises : null,
    ].filter(Boolean)
    return sources.find(entreprise => entreprise.country_code) ||
      sources.find(entreprise => Object.hasOwn(entreprise, 'country_code')) ||
      sources[0] || null
  }, [enterpriseList, enterpriseMeta, formData.enterprise_id, employee?.enterprises])
  const entrepriseSalarieLue = useRef(null)
  const codePaysModal = entreprisePourFiche?.country_code || null
  const paysEntrepriseVerifie = Boolean(
    entreprisePourFiche && Object.hasOwn(entreprisePourFiche, 'country_code'),
  )

  /*  ⚖️ LES SECTIONS LÉGALES BÉNIN N'APPARAISENT QUE POUR LES ENTREPRISES
      DU BÉNIN (country_code = 'BJ'). Un autre pays n'affiche pas ces
      mentions — le code du travail béninois ne vaut pas ailleurs. */
  const isBJ = codePaysModal === 'BJ'
  // Le numéro social n'est pas dans le même onglet au Bénin et ailleurs.
  // Attendre le pays vérifié évite d'ouvrir un onglet béninois inexistant.
  const orientationCnpsFaite = useRef(false)
  useEffect(() => {
    if (champInitial !== 'cnps_number' || !paysEntrepriseVerifie || orientationCnpsFaite.current) return
    orientationCnpsFaite.current = true
    // Ouverture initiale seulement ; ne pas reprendre la main si l'utilisateur change d'onglet.
    setActiveTab(isBJ ? 'legal_paye' : 'civil_cnps')
  }, [champInitial, paysEntrepriseVerifie, isBJ])

  // Charge la liste des entreprises si nécessaire (mode création Super Admin)
  useEffect(() => {
    if (entreprises && entreprises.length > 0) {
      setEnterpriseList(entreprises)
      return
    }
    let cancelled = false
    supabase
      .from('enterprises')
      .select('id, name, code, matricule_prefix, logo_url, primary_color, country_code, timezone')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => {
        if (!cancelled && Array.isArray(data)) {
          setEnterpriseList(data)
        }
      })
      .catch(() => null)
    return () => {
      cancelled = true
    }
  }, [entreprises])

  // La fiche employé et ses métadonnées d’entreprise sont lues séparément.
  // Une relation embarquée ne doit pas conditionner la lecture des champs RH,
  // mais le pays et le fuseau restent nécessaires aux règles et au planning.
  useEffect(() => {
    const enterpriseId = formData.enterprise_id
    if (!enterpriseId) {
      setEnterpriseMeta(null)
      return undefined
    }
    const depuisLaListe = enterpriseList.find(entreprise => entreprise.id === enterpriseId)
    const depuisLaFiche = employee?.enterprises?.id === enterpriseId ? employee.enterprises : null
    const entrepriseConnue = depuisLaListe || depuisLaFiche
    setEnterpriseMeta(entrepriseConnue || null)
    if (entrepriseConnue?.country_code && entrepriseConnue?.timezone) return undefined

    let cancelled = false
    const chargerMetadonneesEntreprise = async () => {
      try {
        const lecture = await supabase
          .from('enterprises')
          .select('id, name, code, matricule_prefix, logo_url, primary_color, country_code, timezone')
          .eq('id', enterpriseId)
          .maybeSingle()
        if (lecture.error) throw lecture.error
        if (!cancelled && lecture.data?.id === enterpriseId) setEnterpriseMeta(lecture.data)
        else if (!cancelled) console.warn('[fiche] Métadonnées de l’entreprise absentes ou inattendues', { enterpriseId })
      } catch (error) {
        if (!cancelled) {
          console.error('[fiche] Lecture des métadonnées de l’entreprise impossible', {
            enterpriseId,
            code: error?.code ?? null,
            status: error?.status ?? error?.statusCode ?? null,
            message: error?.message ?? null,
            details: error?.details ?? null,
            hint: error?.hint ?? null,
          })
        }
      }
    }
    chargerMetadonneesEntreprise()
    return () => { cancelled = true }
  }, [formData.enterprise_id, enterpriseList, employee?.id, employee?.enterprises, employeeReadRevision])

  // Les services déjà utilisés dans l’entreprise deviennent des suggestions
  // déroulantes, sans empêcher la saisie d’un intitulé personnalisé.
  useEffect(() => {
    if (!formData.enterprise_id) { setDepartmentSuggestions([]); return undefined }
    let cancelled = false
    supabase.from('employees')
      .select('department')
      .eq('enterprise_id', formData.enterprise_id)
      .eq('is_active', true)
      .then(({ data, error }) => {
        if (cancelled || error || !Array.isArray(data)) return
        setDepartmentSuggestions([...new Set(data.map((row) => row.department?.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')))
      })
      .catch(() => null)
    return () => { cancelled = true }
  }, [formData.enterprise_id])

  // Charge la fiche complète depuis Supabase si l'objet passé est partiel (ex: depuis Pauses)
  useEffect(() => {
    if (isCreate || !employee?.id) return undefined
    let cancelled = false
    dateDepartInitialeRef.current = undefined
    dateNaissanceInitialeRef.current = undefined
    dateEmbaucheInitialeRef.current = undefined
    numeroCnssInitialRef.current = undefined
    remunerationInitialeRef.current = null
    entrepriseSalarieLue.current = null
    setLoadingFullEmployee(true)
    setEmployeeReadError(false)
    const chargerFicheComplete = async () => {
      try {
        const lecture = await supabase
          .from('employees')
          // Les métadonnées d’entreprise sont lues séparément : une relation
          // embarquée refusée ou absente ne doit pas masquer la fiche employé.
          .select('*')
          .eq('id', employee.id)
          .maybeSingle()
        if (lecture.error) throw lecture.error
        if (cancelled) return
        let data = lecture.data
        if (!data || data.id !== employee.id) throw new Error('La lecture Supabase n’a renvoyé aucune fiche correspondant à cet identifiant.')

        const referencesLues = ['hire_date', 'date_depart_effectif', 'cnps_number']
          .every(cle => Object.hasOwn(data, cle) && data[cle] !== undefined)
        if (isBJ && !referencesLues) {
          const verification = await supabase
            .from('employees')
            .select('id, hire_date, date_depart_effectif, cnps_number')
            .eq('id', employee.id)
            .maybeSingle()
          if (verification.error) throw verification.error
          const reference = verification.data
          if (!reference || reference.id !== employee.id ||
              !['hire_date', 'date_depart_effectif', 'cnps_number']
                .every(cle => Object.hasOwn(reference, cle) && reference[cle] !== undefined)) {
            throw new Error('La lecture des dates et du numéro CNSS est incomplète.')
          }
          data = { ...data, ...reference }
        }
        if (cancelled) return
        remunerationInitialeRef.current = ['salaire_base', 'salary_type', 'hourly_rate', 'daily_rate'].every(cle => Object.hasOwn(data, cle))
          ? Object.fromEntries(['salaire_base', 'salary_type', 'hourly_rate', 'daily_rate'].map(cle => [cle, data[cle] ?? null])) : null
        entrepriseSalarieLue.current = data.enterprise_id || null
        dateNaissanceInitialeRef.current = Object.hasOwn(data, 'date_of_birth') ? (data.date_of_birth || null) : undefined
        dateDepartInitialeRef.current = Object.hasOwn(data, 'date_depart_effectif')
          ? data.date_depart_effectif : undefined
        dateEmbaucheInitialeRef.current = Object.hasOwn(data, 'hire_date')
          ? data.hire_date : undefined
        numeroCnssInitialRef.current = Object.hasOwn(data, 'cnps_number')
          ? data.cnps_number : undefined
        initialMachinePinRef.current =
          data.machine_pin != null ? String(data.machine_pin) : ''
        if (data.photo_url) setPhotoPreview(data.photo_url)
        setFormData((prev) => ({
          ...prev,
          enterprise_id: data.enterprise_id || prev.enterprise_id,
          matricule: data.matricule || prev.matricule,
          first_name: data.first_name ?? prev.first_name,
          last_name: data.last_name ?? prev.last_name,
          machine_pin:
            data.machine_pin != null ? String(data.machine_pin) : prev.machine_pin,
          email: data.email || '',
          phone: data.phone || '',
          department: data.department || '',
          position: data.position || '',
          photo_url: data.photo_url || '',
          date_of_birth: data.date_of_birth || '',
          place_of_birth: data.place_of_birth || '',
          nationality: data.nationality || '',
          gender: data.gender || '',
          marital_status: data.marital_status || '',
          dependents_count: data.dependents_count ?? 0,
          national_id_number: data.national_id_number || '',
          hire_date: data.hire_date || '',
          contract_type: data.contract_type || '',
          contract_end_date: data.contract_end_date || '',
          date_depart_effectif: data.date_depart_effectif || '',
          essai_jours: data.essai_jours ?? '',
          essai_renouvele: data.essai_renouvele === true,
          professional_category: data.professional_category || '',
          echelon: data.echelon || '',
          classification: data.classification || '',
          cnps_number: data.cnps_number || '',
          tax_id_number: data.tax_id_number || '',
          /* ⚖️ CHAMPS LÉGAUX BÉNIN (voir définition dans l'état initial) */
          lieu_travail: data.lieu_travail || '',
          salaire_base:
            data.salaire_base != null ? String(data.salaire_base) : '',
          salary_type: data.salary_type || '',
          hourly_rate: data.hourly_rate != null ? String(data.hourly_rate) : '',
          daily_rate: data.daily_rate != null ? String(data.daily_rate) : '',
          primes_avantages: data.primes_avantages || '',
          mode_paiement: data.mode_paiement || '',
          date_paiement: data.date_paiement || '',
          duree_hebdomadaire:
            data.duree_hebdomadaire != null
              ? String(data.duree_hebdomadaire)
              : '',
          temps_partiel: data.temps_partiel === true,
          delai_preavis: data.delai_preavis != null
            ? String(data.delai_preavis)
            : '',
          motif_cdd: data.motif_cdd || '',
          renouvellement_cdd: data.renouvellement_cdd === true,
          convention_collective: data.convention_collective || '',
          date_signature: data.date_signature || '',
          lieu_signature: data.lieu_signature || '',
          statut_signature: data.statut_signature || '',
          /* ═══ NOUVEAUX CHAMPS — Documents & Paiement ═══ */
          contrat_signe_url: data.contrat_signe_url || '',
          cni_url: data.cni_url || '',
          diplomes_url: data.diplomes_url || '',
          payment_frequency: data.payment_frequency || 'monthly',
          preferred_payment_day: data.preferred_payment_day
            ? String(data.preferred_payment_day)
            : '',
          /* ═══ NOUVEAUX CHAMPS — Parcours salarié ═══ */
          iban: data.iban || '',
          bic: data.bic || '',
          banque: data.banque || '',
          compte_bancaire: data.compte_bancaire || '',
          mobile_money_operator: data.mobile_money_operator || '',
          mobile_money_number: data.mobile_money_number || '',
          ...(!hrHasProfile.current ? {
            competences: Array.isArray(data.competences) ? data.competences : [],
            certifications: Array.isArray(data.certifications) ? data.certifications : [],
            formations: Array.isArray(data.formations) ? data.formations : [],
            historique_pro: Array.isArray(data.historique_pro) ? data.historique_pro : [],
            objectifs_annee: data.objectifs_annee || '',
          } : {}),
          /* ═══ FIN NOUVEAUX CHAMPS ═══ */
        }))
      } catch (error) {
        if (!cancelled) {
          setEmployeeReadError(true)
          console.error('[fiche] Lecture complète du dossier employé impossible', {
            employeeId: employee.id,
            code: error?.code ?? null,
            status: error?.status ?? error?.statusCode ?? null,
            message: error?.message ?? null,
            details: error?.details ?? null,
            hint: error?.hint ?? null,
          })
        }
      } finally {
        if (!cancelled) setLoadingFullEmployee(false)
      }
    }
    chargerFicheComplete()
    return () => {
      cancelled = true
    }
  }, [isCreate, employee?.id, isBJ, employeeReadRevision])

  // Ces informations ne transitent jamais par SELECT * sur employees.
  useEffect(() => {
    let actif = true
    hrHasProfile.current = false
    hrInitial.current = null
    if (isCreate) setFormData(prev => ({ ...prev, ...DEFAUT_RH }))
    setHrAccess({ loading: true, read: false, write: false, error: false })
    if (!formData.enterprise_id) {
      setHrAccess({ loading: false, read: false, write: false, error: false })
      return () => { actif = false }
    }
    supabase.rpc('encheck_hr_profile_read', { p_enterprise: formData.enterprise_id, p_employee: isCreate ? null : employee?.id })
      .then(({ data, error }) => {
        if (!actif) return
        if (error || !data) { setHrAccess({ loading: false, read: false, write: false, error: true }); return }
        const profile = data.profile ? normaliserProfilRh(data.profile) : null
        hrHasProfile.current = Boolean(profile)
        if (profile) setFormData(prev => ({ ...prev, ...profile }))
        hrInitial.current = profile ? JSON.stringify(profile) : null
        setHrAccess({ loading: false, read: Boolean(data.can_read), write: Boolean(data.can_write), sensitiveRead: Boolean(data.can_read_sensitive), sensitiveWrite: Boolean(data.can_write_sensitive), error: false })
      }).catch(() => { if (actif) setHrAccess({ loading: false, read: false, write: false, error: true }) })
    return () => { actif = false }
  }, [formData.enterprise_id, isCreate, employee?.id])

  // La lecture serveur vérifie entreprise, session, MFA et droit Planning.
  // Les résultats précédents ne doivent jamais suivre un changement de fiche.
  useEffect(() => {
    let actif = true
    const cle = `${formData.enterprise_id}:${employee?.id || ''}`
    if (!employee?.id || !formData.enterprise_id || activeTab !== 'contrat') return () => { actif = false }
    setHoraireFiche({ cle, statut: 'loading', resume: '' })
    supabase.rpc('encheck_fiche_horaire_lire', { p_enterprise: formData.enterprise_id, p_employee: employee.id })
      .then(({ data, error }) => {
        if (!actif) return
        if (error || !data) { setHoraireFiche({ cle, statut: 'error', resume: '' }); return }
        setHoraireFiche({ cle, statut: 'ok', resume: resumerHoraireHabituel(data) })
      })
      .catch(() => { if (actif) setHoraireFiche({ cle, statut: 'error', resume: '' }) })
    return () => { actif = false }
  }, [employee?.id, formData.enterprise_id, activeTab, revisionSousModale])

  // Une appartenance officielle est une donnée distincte des groupes locaux
  // du planning ; aucune équipe ne crée une affectation horaire ici.
  useEffect(() => {
    let actif = true
    const cle = `${formData.enterprise_id}:${employee?.id || ''}`
    if (!employee?.id || !formData.enterprise_id) {
      setEquipesOfficielles({ cle, statut: 'nouveau', noms: [] })
      return () => { actif = false }
    }
    setEquipesOfficielles({ cle, statut: 'loading', noms: [] })
    getEmployeeTeams(employee.id, formData.enterprise_id)
      .then(({ data, error }) => {
        if (!actif) return
        if (error || !Array.isArray(data)) { setEquipesOfficielles({ cle, statut: 'error', noms: [] }); return }
        setEquipesOfficielles({ cle, statut: 'ok', noms: data.map(ligne => ligne.team.name).filter(Boolean) })
      })
      .catch(() => { if (actif) setEquipesOfficielles({ cle, statut: 'error', noms: [] }) })
    return () => { actif = false }
  }, [employee?.id, formData.enterprise_id, revisionSousModale])

  const ouvrirCoffre = async () => {
    const { data, error } = await supabase.rpc('encheck_hr_vault_actor', { p_enterprise: formData.enterprise_id })
    if (error || !data) { toast.error('Impossible d’ouvrir le coffre RH. Vérifiez vos droits et réessayez.'); return }
    setVaultAdminId(data)
    setShowDocumentsModal(true)
  }

  // État calculé depuis le coffre existant, et rechargé après sa fermeture.
  useEffect(() => {
    let actif = true
    if (activeTab !== 'documents') return () => { actif = false }
    if (!employee?.id || !formData.enterprise_id) {
      setDocumentsEtat({ statut: 'nouveau', donnees: null })
      return () => { actif = false }
    }
    setDocumentsEtat({ statut: 'loading', donnees: null })
    Promise.all([listerDocumentsPourStatut(employee.id, formData.enterprise_id), listerDossiersRh(formData.enterprise_id)])
      .then(([documents, dossiers]) => {
        if (actif) setDocumentsEtat({ statut: 'ok', donnees: calculerStatutsDocuments(documents, dossiers, employee.id, formData.enterprise_id) })
      })
      .catch(() => { if (actif) setDocumentsEtat({ statut: 'error', donnees: null }) })
    return () => { actif = false }
  }, [activeTab, employee?.id, formData.enterprise_id, documentsRevision])

  // Génère automatiquement le matricule en mode création quand l'entreprise change
  useEffect(() => {
    if (!isCreate) return undefined
    const targetEid = formData.enterprise_id || defaultEnterpriseId || enterpriseList?.[0]?.id
    if (!targetEid) return undefined
    let cancelled = false
    const ent = enterpriseList.find((e) => e.id === targetEid)
    const prefix = ent?.matricule_prefix || ent?.code || 'EMP'
    supabase
      .from('employees')
      .select('*', { count: 'exact', head: true })
      .eq('enterprise_id', targetEid)
      .then(({ count }) => {
        if (cancelled) return
        const numero = ((count || 0) + 1).toString().padStart(4, '0')
        setFormData((prev) => ({
          ...prev,
          enterprise_id: targetEid,
          matricule: `${prefix}-${numero}`,
        }))
      })
      .catch(() => null)
    return () => {
      cancelled = true
    }
  }, [isCreate, formData.enterprise_id, defaultEnterpriseId, enterpriseList])

  const handlePhotoSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Veuillez sélectionner une image valide')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("L'image est trop volumineuse (max 5 Mo)")
      return
    }
    setPhotoFile(file)
    const reader = new FileReader()
    reader.onloadend = () => setPhotoPreview(reader.result)
    reader.readAsDataURL(file)
  }

  const handleRemovePhoto = () => {
    setPhotoPreview(null)
    setPhotoFile(null)
    setFormData((prev) => ({ ...prev, photo_url: '' }))
  }

  const uploadPhotoIfNeeded = async (matricule) => {
    if (!photoFile) return formData.photo_url || null
    const extension = photoFile.name.split('.').pop() || 'jpg'
    const safeMatricule = (matricule || 'emp').replace(/[^a-zA-Z0-9_-]/g, '')
    const fileName = `${safeMatricule}-${Date.now()}.${extension}`
    const { error } = await supabase.storage
      .from('photos')
      .upload(fileName, photoFile, { cacheControl: '3600', upsert: true })
    if (error) {
      console.error('Erreur upload photo:', error)
      return formData.photo_url || null
    }
    const { data: urlData } = supabase.storage.from('photos').getPublicUrl(fileName)
    return urlData?.publicUrl || formData.photo_url || null
  }

  const fullNameDisplay =
    `${formData.first_name || ''} ${formData.last_name || ''}`.trim() ||
    (isCreate ? (vocabulaire ? 'Nouvelle personne' : 'Nouvel employé') : (vocabulaire ? 'Personne' : 'Employé'))
  const initials =
    `${formData.first_name?.[0] || ''}${formData.last_name?.[0] || ''}`.toUpperCase() ||
    'EC'

  const resolvedEnterprise =
    enterpriseList.find((e) => e.id === formData.enterprise_id) ||
    (enterpriseMeta?.id === formData.enterprise_id ? enterpriseMeta : null) ||
    (employee?.enterprises?.id === formData.enterprise_id ? employee.enterprises : null) ||
    null
  const enterpriseName = resolvedEnterprise?.name || 'Entreprise En-Check'

  /* ═══ CALCUL DE COMPLETUDE ═══
     Pourcentage de remplissage des champs clés nécessaires à la paie.
     Aucun champ n'est inventé : on vérifie ce qui est déjà saisi. ══════════ */
  const compleChamps = [
    { cle: 'first_name', label: 'Prénom', obligatoire: true },
    { cle: 'last_name', label: 'Nom', obligatoire: true },
    { cle: 'date_of_birth', label: 'Date de naissance', obligatoire: true },
    { cle: 'nationality', label: 'Nationalité', obligatoire: true },
    { cle: 'hire_date', label: 'Date d\'embauche', obligatoire: true },
    { cle: 'contract_type', label: 'Type de contrat', obligatoire: true },
    { cle: 'cnps_number', label: isBJ ? 'N° CNSS' : 'N° CNPS', obligatoire: isBJ },
    { cle: 'iban', label: 'IBAN / Compte bancaire', obligatoire: false },
    { cle: 'mobile_money_number', label: 'Numéro Mobile Money', obligatoire: false },
    { cle: formData.salary_type === 'hourly' ? 'hourly_rate' : formData.salary_type === 'daily' ? 'daily_rate' : 'salaire_base', label: 'Rémunération brute', obligatoire: isBJ },
  ]
  const remplis = compleChamps.filter((c) => {
    const v = formData[c.cle]
    if (c.cle === 'iban' || c.cle === 'mobile_money_number') {
      return Boolean(formData.iban || formData.mobile_money_number)
    }
    return Boolean(v && String(v).trim() !== '')
  }).length
  const total = compleChamps.length
  const completudePct = total > 0 ? Math.round((remplis / total) * 100) : 0

  const missingFields = compleChamps
    .filter((c) => {
      if (c.cle === 'iban' || c.cle === 'mobile_money_number') {
        return !formData.iban && !formData.mobile_money_number
      }
      return !formData[c.cle] || String(formData[c.cle]).trim() === ''
    })
    .map((c) => ({
      label: c.label,
      where: c.obligatoire ? 'Obligatoire' : 'Recommandé',
    }))

  /*  L'organigramme : la page le fait quand elle sait, la fiche s'en charge
      sinon. Un seul point d'entrée, deux implémentations — jamais zéro. */
  const ouvrirGestionPlanning = () => setGestionPlanningOuverte(true)

  const ouvrirOrganigramme = () => {
    const enterpriseId = employee?.enterprise_id || formData.enterprise_id
    if (onOpenOrganigramme) {
      onOpenOrganigramme(enterpriseId, employee?.id || '')
      return
    }
    if (!enterpriseId) return
    setOrganigrammeLocal({ enterpriseId, employeeId: employee?.id || '' })
  }

  const handleSave = async (event, options = {}) => {
    // Un ancien brouillon ne doit pas être écrit par une fiche de recette
    // versionnée, même s'il a été commencé avant le changement de contexte.
    if (brouillonPlanning && ((semaineVersionneeInterne && brouillonPlanning.type !== 'versionne') || (!semaineVersionneeInterne && brouillonPlanning.type === 'versionne'))) {
      event?.preventDefault?.()
      toast.error('Le brouillon ne correspond plus au parcours de planning ouvert. Réouvrez le planning avant d’enregistrer.')
      return
    }
    if (event) event.preventDefault()
    if (!effectiveCanEdit) return false
    if (!isCreate && (loadingFullEmployee || employeeReadError)) {
      toast.error(loadingFullEmployee
        ? 'La fiche est encore en cours de lecture. Réessayez après la fin du chargement.'
        : 'La fiche complète n’a pas pu être relue. Réessayez la lecture avant d’enregistrer.')
      return false
    }
    if (!isCreate && formData.enterprise_id && !paysEntrepriseVerifie) {
      toast.error('Le pays de l’entreprise n’a pas été confirmé par Supabase. Réessayez la lecture avant d’enregistrer.')
      return false
    }

    if (!formData.first_name.trim() || !formData.last_name.trim()) {
      toast.error('Le prénom et le nom sont obligatoires')
      setActiveTab('identite')
      return
    }
    if (isCreate && !formData.pin.trim()) {
      toast.error(vocabulaire
        ? 'Le code PIN (4 chiffres) est obligatoire pour une nouvelle fiche'
        : 'Le code PIN (4 chiffres) est obligatoire pour un nouvel employé')
      setActiveTab('identite')
      return
    }
    if (formData.pin && formData.pin.length !== 4) {
      toast.error('Le code PIN doit contenir exactement 4 chiffres')
      setActiveTab('identite')
      return
    }

    //  ⚖️ LE GENRE — UNE RÈGLE DE CONFORMITÉ, PAS UN CHAMP DÉCORATIF.
    //
    //  ⚠️ CE QUE DIT LA LOI. Le code du travail béninois interdit de prendre
    //     en compte « le sexe », SAUF pour les textes qui protègent les femmes
    //     (art. 4). Le congé de maternité (art. 170-173) est dans cette
    //     exception : sans genre, il ne s'applique à personne ; avec un genre
    //     supposé, il s'applique au hasard.
    //
    //  ⚠️ ON NE L'EXIGE QUE S'IL MANQUE. Un salarié déjà enregistré sans genre
    //     doit rester modifiable : bloquer la correction d'un numéro de
    //     téléphone parce que le genre de 2019 manque punirait l'utilisateur
    //     pour un défaut du produit.
    if (!employee?.gender && !formData.gender) {
      toast.error(
        texteGenreObligatoire(codePaysModal, 'femmes_enceintes'),
        { duration: 8000 },
      )
      setActiveTab('identite')
      return
    }

    if (isCreate && !formData.contract_type) {
      toast.error('Choisissez le type de contrat ou de convention.')
      setActiveTab('contrat')
      return false
    }
    if (formData.contract_type === 'Autre' && employee?.contract_type !== 'Autre' && !hrAccess.write) {
      toast.error('La précision du contrat nécessite l’accès aux informations RH.')
      return false
    }
    if (formData.contract_type === 'Autre' && hrAccess.write && !formData.contrat_autre_precision.trim()) {
      toast.error('Précisez le contrat ou la convention choisi.')
      setActiveTab('contrat')
      return false
    }
    if (isBJ && !isCreate && (loadingFullEmployee || dateDepartInitialeRef.current === undefined || dateEmbaucheInitialeRef.current === undefined || numeroCnssInitialRef.current === undefined)) {
      toast.error('Les dates ou le numéro CNSS n’ont pas pu être vérifiés. Rechargez la fiche avant de l’enregistrer.')
      return false
    }
    if (isBJ && formData.date_depart_effectif && formData.hire_date && formData.date_depart_effectif < formData.hire_date) {
      toast.error('La date de départ effectif ne peut pas précéder la date d’embauche.')
      setActiveTab('legal_contrat')
      return false
    }
    if (hrAccess.loading) {
      toast.error('Les informations RH ne sont pas disponibles. Fermez la fiche puis réessayez avant d’enregistrer.')
      return false
    }
    if (formData.distance_travail !== '' && (!Number.isFinite(Number(formData.distance_travail)) || Number(formData.distance_travail) < 0)) {
      toast.error('La distance domicile–travail doit être un nombre positif ou nul.')
      return false
    }

    const montantOuNull = valeur => valeur === '' || valeur == null ? null : Number(valeur)
    const remuneration = { salary_type: formData.salary_type || null, salaire_base: montantOuNull(formData.salaire_base), hourly_rate: montantOuNull(formData.hourly_rate), daily_rate: montantOuNull(formData.daily_rate) }
    if (Object.entries(remuneration).some(([cle, valeur]) => cle !== 'salary_type' && valeur !== null && (!Number.isFinite(valeur) || valeur < 0))) {
      toast.error('Les montants de rémunération doivent être positifs ou nuls.')
      return false
    }
    const initial = remunerationInitialeRef.current
    const remunerationModifiee = isCreate || (initial && Object.keys(remuneration).some(cle => {
      const avant = initial[cle] == null ? null : cle === 'salary_type' ? initial[cle] : Number(initial[cle])
      return remuneration[cle] !== avant
    }))
    if (!isCreate && !initial && (formData.salary_type || formData.hourly_rate || formData.daily_rate)) {
      toast.error('La rémunération n’a pas pu être relue. Rouvrez la fiche avant de la modifier.')
      return false
    }

    setSaving(true)
    try {
      let pinHash = null
      if (formData.pin) {
        pinHash = await hasherPinEmploye(formData.pin)
      }

      const photoUrl = await uploadPhotoIfNeeded(formData.matricule)

      /* ═══ PAYLOAD BASE — colonnes qui existent toujours en base ══════════ */
      const basePayload = {
        first_name: formData.first_name.trim(),
        last_name: formData.last_name.trim(),
        email: formData.email.trim() || null,
        phone: formData.phone.trim() || null,
        department: formData.department.trim() || null,
        position: formData.position.trim() || null,
        photo_url: photoUrl || null,
        date_of_birth: formData.date_of_birth || null,
        place_of_birth: formData.place_of_birth.trim() || null,
        nationality: formData.nationality.trim() || null,
        gender: formData.gender || null,
        marital_status: formData.marital_status || null,
        dependents_count: parseInt(formData.dependents_count, 10) || 0,
        national_id_number: formData.national_id_number.trim() || null,
        hire_date: formData.hire_date || null,
        ...(isBJ ? { date_depart_effectif: formData.date_depart_effectif || null } : {}),
        contract_type: formData.contract_type || null,
        contract_end_date: formData.contract_end_date || null,
        essai_jours: formData.essai_jours === '' || formData.essai_jours === null
          ? null
          : parseInt(formData.essai_jours, 10) || null,
        essai_renouvele: formData.essai_renouvele === true,
        professional_category: formData.professional_category.trim() || null,
        echelon: formData.echelon.trim() || null,
        classification: formData.classification || null,
        cnps_number: formData.cnps_number.trim() || null,
        tax_id_number: formData.tax_id_number.trim() || null,
        /* ═══ NOUVEAUX CHAMPS — Documents & Paiement ═══ */
        contrat_signe_url: formData.contrat_signe_url || null,
        cni_url: formData.cni_url || null,
        diplomes_url: formData.diplomes_url || null,
        payment_frequency: formData.payment_frequency || null,
        preferred_payment_day:
          formData.preferred_payment_day === '' ||
          formData.preferred_payment_day == null
            ? null
            : parseInt(formData.preferred_payment_day, 10) || null,
        ...(remunerationModifiee ? remuneration : {}),
        updated_at: new Date().toISOString(),
      }

      /* ═══ PAYLOAD BÉNIN — colonnes légales BJ (peuvent ne pas exister en base) ══════════ */
      const beninPayload = {
        lieu_travail: formData.lieu_travail.trim() || null,
        primes_avantages: formData.primes_avantages.trim() || null,
        mode_paiement: formData.mode_paiement.trim() || null,
        date_paiement: formData.date_paiement || null,
        duree_hebdomadaire:
          formData.duree_hebdomadaire === '' ||
          formData.duree_hebdomadaire == null
            ? null
            : parseInt(formData.duree_hebdomadaire, 10) || null,
        temps_partiel: formData.temps_partiel === true,
        delai_preavis:
          formData.delai_preavis === '' || formData.delai_preavis == null
            ? null
            : parseInt(formData.delai_preavis, 10) || null,
        motif_cdd: formData.motif_cdd.trim() || null,
        renouvellement_cdd: formData.renouvellement_cdd === true,
        convention_collective: formData.convention_collective.trim() || null,
        date_signature: formData.date_signature || null,
        lieu_signature: formData.lieu_signature.trim() || null,
        statut_signature: formData.statut_signature || null,
        updated_at: new Date().toISOString(),
      }

      let targetEmployeeId = employee?.id || null
      let sauvegardePartielle = false

      if (isCreate) {
        const { data: created, error: insertErr } = await supabase
          .from('employees')
          .insert({
            ...basePayload,
            ...(isBJ ? beninPayload : {}),
            enterprise_id: formData.enterprise_id,
            matricule: formData.matricule,
            pin_hash: pinHash,
            is_active: true,
          })
          .select('id')
          .single()
        if (insertErr) throw insertErr
        targetEmployeeId = created?.id || null

        /* Sauvegarde des champs légaux BJ séparément (colonne peut manquer en base) */
        let beninOk = true
        if (!isBJ && targetEmployeeId) {
          try {
            const { data, error } = await supabase.from('employees').update(beninPayload).eq('id', targetEmployeeId).select('id').maybeSingle()
            if (error || !data) throw error || new Error('Fiche non accessible après création')
          } catch (beninErr) {
            beninOk = false
            /* La fiche principale est déjà sauvée : signaler l'échec séparé. */
            console.warn('Champs légaux non persistés :', beninErr?.message)
          }
        }
        if (!beninOk) {
          sauvegardePartielle = true
          toast.error(
            'Fiche enregistrée partiellement : les informations de contrat n’ont pas pu être sauvegardées. Contactez votre administrateur.'
          )
        }
      } else {
        /* Sauvegarde des colonnes de base (toujours présentes en base) */
        const baseUpdatePayload = { ...basePayload, ...(isBJ ? beninPayload : {}) }
        if (pinHash) baseUpdatePayload.pin_hash = pinHash
        let miseAJour = supabase.from('employees').update(baseUpdatePayload).eq('id', employee.id)
        if (remunerationModifiee) {
          for (const cle of Object.keys(remuneration)) {
            miseAJour = initial[cle] === null ? miseAJour.is(cle, null) : miseAJour.eq(cle, initial[cle])
          }
        }
        if (isBJ) {
          // Comparaison atomique : ne pas écraser un départ saisi entre-temps.
          miseAJour = dateDepartInitialeRef.current === null
            ? miseAJour.is('date_depart_effectif', null)
            : miseAJour.eq('date_depart_effectif', dateDepartInitialeRef.current)
          miseAJour = dateEmbaucheInitialeRef.current === null
            ? miseAJour.is('hire_date', null)
            : miseAJour.eq('hire_date', dateEmbaucheInitialeRef.current)
          miseAJour = numeroCnssInitialRef.current === null
            ? miseAJour.is('cnps_number', null)
            : miseAJour.eq('cnps_number', numeroCnssInitialRef.current)
          const { data, error } = await miseAJour.select('id').maybeSingle()
          if (error) throw error
          if (!data) {
            toast.error('Les informations de la fiche ont changé ou ne sont plus accessibles. Rouvrez-la avant d’enregistrer.')
            return false
          }
          dateDepartInitialeRef.current = formData.date_depart_effectif || null
          dateEmbaucheInitialeRef.current = formData.hire_date || null
          numeroCnssInitialRef.current = formData.cnps_number.trim() || null
        } else if (remunerationModifiee) {
          const { data, error } = await miseAJour.select('id').maybeSingle()
          if (error) throw error
          if (!data) { toast.error('La rémunération a changé ou la fiche n’est plus accessible. Rouvrez-la avant d’enregistrer.'); return false }
        } else {
          const { error } = await miseAJour
          if (error) throw error
        }
        if (remunerationModifiee) remunerationInitialeRef.current = remuneration

        /* Sauvegarde des champs légaux BJ séparément (colonne peut manquer en base) */
        let beninOk = true
        if (!isBJ) {
          try {
            const { data, error } = await supabase.from('employees').update(beninPayload).eq('id', employee.id).select('id').maybeSingle()
            if (error || !data) throw error || new Error('Fiche légale non accessible')
          } catch (beninErr) {
            beninOk = false
            /* La fiche principale est déjà sauvée : signaler l'échec séparé. */
            console.warn('Champs légaux non persistés :', beninErr?.message)
          }
        }
        if (!beninOk) {
          sauvegardePartielle = true
          toast.error(
            'Fiche enregistrée partiellement : les informations de contrat n’ont pas pu être sauvegardées. Contactez votre administrateur.'
          )
        }
      }

      if (isCreate && targetEmployeeId) {
        const echecs = []
        if (brouillonPlanning) {
          const entrepriseBrouillon = brouillonPlanning.type === 'versionne' ? brouillonPlanning.enterpriseId : brouillonPlanning.payload?.p_enterprise
          if (entrepriseBrouillon !== formData.enterprise_id) echecs.push('horaires : l’entreprise a changé')
          else try { await enregistrerBrouillonPlanning(brouillonPlanning, entrepriseBrouillon, targetEmployeeId, semaineVersionneeInterne) } catch { echecs.push('horaires') }
        }
        if (equipeDraft?.ids.length) {
          if (equipeDraft.enterpriseId !== formData.enterprise_id) echecs.push('équipes : l’entreprise a changé')
          else {
            try {
              const { data, error } = await getTeams(formData.enterprise_id)
              if (error || !Array.isArray(data)) throw error || new Error('Équipes indisponibles')
              for (const id of equipeDraft.ids) {
                if (!data.some(e => e.id === id)) { echecs.push('une équipe indisponible'); continue }
                try { const result = await addTeamMembers(id, [targetEmployeeId]); if (result.error) throw result.error }
                catch { echecs.push('une équipe') }
              }
            } catch { echecs.push('équipes') }
          }
        }
        if (echecs.length) {
          sauvegardePartielle = true
          toast.error(`La fiche est créée, mais ${echecs.join(', ')} n’ont pas pu être enregistrés. Rouvrez la fiche pour réessayer.`, { duration: 12000 })
        }
      }

      if (targetEmployeeId && hrAccess.write) {
        const profile = profilRhDepuisFormulaire(formData)
        if (!hrAccess.sensitiveWrite) delete profile.handicap
        const initial = hrInitial.current && JSON.parse(hrInitial.current)
        if (initial && !hrAccess.sensitiveWrite) delete initial.handicap
        // Une fiche vierge ne doit pas créer une donnée de santé implicite.
        const vide = profilRhDepuisFormulaire(DEFAUT_RH)
        if (!hrAccess.sensitiveWrite) delete vide.handicap
        const changed = initial ? JSON.stringify(profile) !== JSON.stringify(initial) : JSON.stringify(profile) !== JSON.stringify(vide)
        if (changed) {
          const { error } = await supabase.rpc('encheck_hr_profile_save', {
            p_enterprise: formData.enterprise_id, p_employee: targetEmployeeId, p_profile: profile,
          })
          if (error) {
            toast.error('La fiche principale est enregistrée, mais les informations RH complémentaires ne l’ont pas été. Réessayez depuis la fiche.', { duration: 9000 })
            if (onSaved) await onSaved()
            if (isCreate) onClose()
            return false
          }
          hrInitial.current = JSON.stringify(profile)
        }
      }
      dateNaissanceInitialeRef.current = formData.date_of_birth || null
      if (!sauvegardePartielle) toast.success(isCreate ? 'Fiche enregistrée' : 'Fiche mise à jour')

      // Synchronisation du numéro sur la pointeuse via la RPC dédiée
      const numeroSaisi = formData.machine_pin.trim()
      if (
        targetEmployeeId &&
        (isCreate || numeroSaisi !== initialMachinePinRef.current)
      ) {
        const { data: resPin, error: errPin } = await supabase.rpc(
          'encheck_employe_pin_machine',
          {
            p_employee_id: targetEmployeeId,
            p_pin: numeroSaisi,
          }
        )
        if (errPin) {
          toast.error(
            "Le numéro de pointeuse n'a pas pu être enregistré. Réessayez depuis la fiche."
          )
        } else if (resPin?.ok === false && resPin.reason === 'numero_deja_pris') {
          toast.error(
            (vocabulaire ? 'Numéro de pointeuse refusé : déjà attribué à une autre personne de cette entreprise.' : 'Numéro de pointeuse refusé : déjà attribué à un autre employé de cette entreprise.'),
            { duration: 7000 }
          )
        }
      }

      if (onSaved) await onSaved()
      if (sauvegardePartielle) {
        // En création, la fiche existe déjà : refermer pour éviter une seconde
        // insertion, puis la rouvrir. En modification, conserver la saisie des
        // champs légaux afin de permettre une nouvelle tentative.
        if (isCreate) onClose()
        return false
      }
      onClose()
      options.afterSave?.(targetEmployeeId)
      return true
    } catch (err) {
      console.error('Échec de sauvegarde de la fiche', err)
      toast.error('Impossible d’enregistrer la fiche. Vérifiez les informations et vos droits, puis réessayez.')
      return false
    } finally {
      setSaving(false)
    }
  }

  const equipesAffichees = equipesOfficielles.cle === `${formData.enterprise_id}:${employee?.id || ''}`
    ? equipesOfficielles : { statut: 'loading', noms: [] }

  return (
    <>
      <div
        className="fiche-v2-overlay fiche-v2--postit"
        data-theme={darkMode ? 'dark' : 'light'}
        role="presentation"
        onClick={onClose}
      >
        <section
          className="fiche-v2-modal"
          role="dialog"
          aria-modal="true"
          aria-label={
            isCreate
              ? (vocabulaire ? 'Nouvelle personne' : 'Nouvel employé')
              : `${titreFiche} · ${fullNameDisplay}`
          }
          onClick={(event) => event.stopPropagation()}
        >
          {/* En-tête */}
          <header className="fiche-v2-header">
            <div className="fiche-v2-header-left">
              <span className="fiche-v2-header-vignette" aria-hidden="true">
                {photoPreview ? (
                  <img src={photoPreview} alt="" />
                ) : (
                  initials
                )}
              </span>
              <div className="fiche-v2-header-title">
                <h2>
                  {isCreate
                    ? (vocabulaire ? '+ Nouvelle personne' : '+ Nouvel Employé')
                    : `${titreFiche} · ${fullNameDisplay}`}
                </h2>
                <span>
                  {isCreate
                    ? 'Création de dossier collaborateur En-Check'
                    : `Dossier RH, accès pointage & sécurité sociale${loadingFullEmployee ? ' · synchronisation…' : employeeReadError ? ' · lecture à réessayer' : ''}`}
                </span>
              </div>
            </div>

            <div className="fiche-v2-header-actions">
              {!isCreate && employee?.id && completudePct !== undefined && (
                <div className="fiche-v2-completude-pill">
                  <Shield size={14} aria-hidden="true" />
                  <span>{completudePct}% complet</span>
                </div>
              )}
              {!isCreate && employee?.id && onVoirAccidents && (
                <button type="button" className="fiche-v2-org-btn" aria-label="Accidents du travail de cette personne" title="Accidents du travail" onClick={() => {
                  if (window.confirm('Quitter la fiche ? Les modifications non enregistrées seront perdues.')) onVoirAccidents(employee)
                }}><Heart size={18} aria-hidden="true" /></button>
              )}
              {/*  Deux boutons, deux métiers : la liaison RÈGLE le rattachement
                  de cette personne ; l'organigramme MONTRE l'entreprise. Le
                  second existait déjà et reste tel quel — la demande du
                  12/12 était « en plus », pas « à la place ». */}
              {!isCreate && employee?.id && (
                <button
                  type="button"
                  className="fiche-v2-org-btn fiche-v2-liaison-btn"
                  onClick={() => setShowRattachement(true)}
                  aria-label="Rattacher cette personne"
                  title="Rattachement : au-dessus, à côté, en dessous"
                >
                  <Link2 size={18} aria-hidden="true" />
                </button>
              )}
              {!isCreate && employee?.id && (
                <button
                  type="button"
                  className="fiche-v2-org-btn"
                  onClick={() => ouvrirOrganigramme()}
                  aria-label="Ouvrir l’organigramme"
                  title="Ouvrir l’organigramme"
                >
                  <Network size={18} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="fiche-v2-close-btn"
                onClick={onClose}
                aria-label={vocabulaire ? 'Fermer la fiche' : 'Fermer la fiche employé'}
              >
                <X size={18} />
              </button>
            </div>
          </header>

          {/* Corps en 2 colonnes : Carte Passeport à gauche + Onglets à droite */}
          <form onSubmit={handleSave} style={{ display: 'contents' }}>
            {employeeReadError && !isCreate && <div className="fiche-v2-read-warning" role="alert">
              <span>La lecture Supabase n’a pas confirmé les données initiales de cette fiche. Aucun changement ne sera envoyé afin d’éviter d’écraser des champs non chargés. Réessayez la lecture ; le code et les détails techniques sont consignés dans la console.</span>
              <button type="button" className="ch-btn-contour" onClick={() => setEmployeeReadRevision(revision => revision + 1)} disabled={loadingFullEmployee}>
                {loadingFullEmployee ? 'Lecture…' : 'Réessayer la lecture'}
              </button>
            </div>}
            {!isCreate && formData.enterprise_id && !paysEntrepriseVerifie && <div className="fiche-v2-read-warning" role="alert">
              <span>Le pays de l’entreprise n’a pas encore été confirmé par la réponse Supabase. Aucune règle nationale ne sera présumée et l’enregistrement reste bloqué jusqu’à cette vérification ; en cas d’échec, le code et le détail de lecture sont visibles dans la console.</span>
              <button type="button" className="ch-btn-contour" onClick={() => setEmployeeReadRevision(revision => revision + 1)} disabled={loadingFullEmployee}>
                {loadingFullEmployee ? 'Lecture…' : 'Réessayer la lecture'}
              </button>
            </div>}
            <div className="fiche-v2-layout">
              {/* COLONNE GAUCHE : CARTE PASSEPORT IDENTITÉ */}
              <aside className="fiche-v2-passport-col">
                <div className="fiche-v2-passport-card">
                  <div
                    className="fiche-v2-photo-ring"
                    onClick={() => effectiveCanEdit && fileInputRef.current?.click()}
                    title={
                      effectiveCanEdit
                        ? 'Cliquer pour ajouter ou remplacer la photo'
                        : fullNameDisplay
                    }
                  >
                    <div className="fiche-v2-photo-inner">
                      {photoPreview ? (
                        <img src={photoPreview} alt={fullNameDisplay} />
                      ) : (
                        <Camera size={28} />
                      )}
                    </div>
                    {effectiveCanEdit && (
                      <span className="fiche-v2-photo-plus" aria-hidden="true">
                        +
                      </span>
                    )}
                  </div>

                  {effectiveCanEdit && photoPreview && (
                    <button
                      type="button"
                      className="fiche-v2-remove-photo-btn"
                      onClick={handleRemovePhoto}
                    >
                      Retirer la photo
                    </button>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoSelect}
                    style={{ display: 'none' }}
                  />

                  <h3 className="fiche-v2-emp-name">{fullNameDisplay}</h3>

                  <span className="fiche-v2-pill is-matricule">
                    #{formData.matricule || 'MAT-AUTO'}
                  </span>

                  <span className="fiche-v2-pill is-enterprise">
                    <Building2 size={13} />
                    <span>{enterpriseName}</span>
                  </span>

                  <span className="fiche-v2-pill is-contract">
                    <Briefcase size={12} />
                    <span>{formData.contract_type || 'Contrat non précisé'}</span>
                  </span>

                  <span className="fiche-v2-pill is-machine">
                    <Radio size={12} />
                    <span>
                      N° Pointeuse :{' '}
                      <strong>{formData.machine_pin || 'Non attribué'}</strong>
                    </span>
                  </span>

                  {!semaineVersionneeInterne && scheduleInfo?.label && (
                    <span className="fiche-v2-pill is-machine" style={{ fontSize: '0.7rem' }}>
                      {scheduleInfo.label}
                    </span>
                  )}
                </div>

                {!isCreate && employee?.id && (
                  <button
                    type="button"
                    className="fiche-v2-qr-btn"
                    onClick={() => setShowBadgeModal(true)}
                  >
                    <QrCode size={16} />
                    <span>Badge QR</span>
                  </button>
                )}
              </aside>

              {/* COLONNE DROITE : ONGLETS HORIZONTAUX + CHAMPS */}
              <div className="fiche-v2-form-col">
                <div className="fiche-v2-tabs" role="tablist" aria-label={vocabulaire ? 'Sections de la fiche' : 'Sections de la fiche employé'}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'identite'}
                    className={`fiche-v2-tab-btn${activeTab === 'identite' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('identite')}
                  >
                    1. Identité & Accès
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'contrat'}
                    className={`fiche-v2-tab-btn${activeTab === 'contrat' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('contrat')}
                  >
                    2. Poste & Contrat
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'civil_cnps'}
                    className={`fiche-v2-tab-btn${activeTab === 'civil_cnps' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('civil_cnps')}
                  >
                    3. État civil & CNPS
                  </button>
                  {isBJ && (
                    <>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'legal_contrat'}
                        className={`fiche-v2-tab-btn${activeTab === 'legal_contrat' ? ' is-active' : ''}`}
                        onClick={() => setActiveTab('legal_contrat')}
                      >
                        <BeninSvg hauteur={14} className="fiche-v2-tab-benin" aria-hidden="true" />
                        4. Légal BJ — Emploi & Contrat
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'legal_paye'}
                        className={`fiche-v2-tab-btn${activeTab === 'legal_paye' ? ' is-active' : ''}`}
                        onClick={() => setActiveTab('legal_paye')}
                      >
                        <BeninSvg hauteur={14} className="fiche-v2-tab-benin" aria-hidden="true" />
                        5. Légal BJ — Rémunération & Signature
                      </button>
                      {!isCreate && <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'retraite_cnss'}
                        className={`fiche-v2-tab-btn${activeTab === 'retraite_cnss' ? ' is-active' : ''}`}
                        onClick={() => setActiveTab('retraite_cnss')}
                      >
                        <><BeninSvg hauteur={14} className="fiche-v2-tab-benin" /><Calendar size={14} aria-hidden="true" /> 6. Retraite & CNSS</>
                      </button>}
                    </>
                  )}
                  {isBJ && !isCreate && <button type="button" role="tab" aria-selected={activeTab === 'amo'} className={`fiche-v2-tab-btn${activeTab === 'amo' ? ' is-active' : ''}`} onClick={() => setActiveTab('amo')}><BeninSvg hauteur={14} className="fiche-v2-tab-benin" aria-hidden="true" /> AMO</button>}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'competences'}
                    className={`fiche-v2-tab-btn${activeTab === 'competences' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('competences')}
                  >
                    <Award size={14} aria-hidden="true" />
                    {isBJ ? '7. Compétences & Carrière' : '6. Compétences & Carrière'}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'documents'}
                    className={`fiche-v2-tab-btn${activeTab === 'documents' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('documents')}
                  >
                    <FileText size={14} aria-hidden="true" />
                    {isBJ ? '8. Documents' : '7. Documents'}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'paie_paiement'}
                    className={`fiche-v2-tab-btn${activeTab === 'paie_paiement' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('paie_paiement')}
                  >
                    <CreditCard size={14} aria-hidden="true" />
                    {isBJ ? '9. Paie & Paiement' : '8. Paie & Paiement'}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'completude'}
                    className={`fiche-v2-tab-btn${activeTab === 'completude' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('completude')}
                  >
                    <Shield size={14} aria-hidden="true" />
                    {isBJ ? '10. Complétude & Pré-paie' : '9. Complétude & Pré-paie'}
                  </button>
                </div>

                {isBJ && !isCreate && !loadingFullEmployee && !employeeReadError && entrepriseSalarieLue.current === formData.enterprise_id && activeTab === 'amo' && <AmoFicheSalarie key={employee.id} employeeId={employee.id} canEdit={effectiveCanEdit && paysEntrepriseVerifie} />}

                {/* ONGLET 1 : IDENTITÉ & ACCÈS */}
                {activeTab === 'identite' && (
                  <div className="fiche-v2-grid">
                    {isCreate && isSuperAdmin && enterpriseList.length > 0 && (
                      <div className="fiche-v2-field is-full">
                        <label>
                          <Building2 size={13} /> Entreprise d’affectation *
                        </label>
                        <select
                          value={formData.enterprise_id}
                          onChange={(e) =>
                            setFormData({ ...formData, enterprise_id: e.target.value })
                          }
                        >
                          {enterpriseList.map((ent) => (
                            <option key={ent.id} value={ent.id}>
                              {ent.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="fiche-v2-field">
                      <label>
                        <User size={13} /> Prénom *
                      </label>
                      <input
                        type="text"
                        disabled={!effectiveCanEdit}
                        value={formData.first_name}
                        autoFocus={champInitial === 'first_name'}
                        onChange={(e) =>
                          setFormData({ ...formData, first_name: e.target.value })
                        }
                        placeholder="Ex: Hippo"
                      />
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <User size={13} /> Nom *
                      </label>
                      <input
                        type="text"
                        disabled={!effectiveCanEdit}
                        value={formData.last_name}
                        onChange={(e) =>
                          setFormData({ ...formData, last_name: e.target.value })
                        }
                        placeholder="Ex: BIYOKILA"
                      />
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <Shield size={13} /> Code PIN (4 chiffres){isCreate ? ' *' : ''}
                      </label>
                      <div className="fiche-v2-pin-wrap">
                        <input
                          type={showPin ? 'text' : 'password'}
                          disabled={!effectiveCanEdit}
                          value={formData.pin}
                          maxLength={4}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, '').slice(0, 4)
                            setFormData({ ...formData, pin: val })
                          }}
                          placeholder={isCreate ? '••••' : '•••• (laisser vide = inchangé)'}
                        />
                        <button
                          type="button"
                          className="fiche-v2-pin-eye"
                          onClick={() => setShowPin((prev) => !prev)}
                          tabIndex={-1}
                          aria-label={showPin ? 'Masquer le PIN' : 'Afficher le PIN'}
                        >
                          {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <Radio size={13} /> Numéro sur la pointeuse
                      </label>
                      <input
                        type="text"
                        disabled={!effectiveCanEdit}
                        value={formData.machine_pin}
                        onChange={(e) =>
                          setFormData({ ...formData, machine_pin: e.target.value })
                        }
                        placeholder="Ex: 12 (Menu → Utilisateur)"
                      />
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <Mail size={13} /> Email
                      </label>
                      <input
                        type="email"
                        disabled={!effectiveCanEdit}
                        value={formData.email}
                        onChange={(e) =>
                          setFormData({ ...formData, email: e.target.value })
                        }
                        placeholder="prenom.nom@entreprise.com"
                      />
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <Phone size={13} /> Téléphone
                      </label>
                      <input
                        type="tel"
                        disabled={!effectiveCanEdit}
                        value={formData.phone}
                        onChange={(e) =>
                          setFormData({ ...formData, phone: e.target.value })
                        }
                        placeholder="+242 / +229 / +237..."
                      />
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <Briefcase size={13} /> Poste / Fonction
                      </label>
                      <input
                        type="text"
                        disabled={!effectiveCanEdit}
                        value={formData.position}
                        autoFocus={champInitial === 'position'}
                        list="fiche-v2-suggestions-poste"
                        onChange={(e) =>
                          setFormData({ ...formData, position: e.target.value })
                        }
                        placeholder="Ex: Responsable de secteur, Chef de service…"
                      />
                      <datalist id="fiche-v2-suggestions-poste">
                        <option value="Directeur général" />
                        <option value="Directeur général adjoint" />
                        <option value="Directeur des opérations" />
                        <option value="Responsable de secteur" />
                        <option value="Chef de département" />
                        <option value="Chef de service" />
                        <option value="Chef d’équipe" />
                        <option value="Responsable des ressources humaines" />
                        <option value="Responsable administratif et financier" />
                        <option value="Responsable commercial" />
                        <option value="Responsable informatique" />
                        <option value="Responsable de site" />
                      </datalist>
                      <small>Suggestions facultatives : vous pouvez saisir tout intitulé personnalisé.</small>
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <Building2 size={13} /> Département / Service
                      </label>
                      <input
                        type="text"
                        list="fiche-v2-suggestions-departement"
                        disabled={!effectiveCanEdit}
                        value={formData.department}
                        onChange={(e) =>
                          setFormData({ ...formData, department: e.target.value })
                        }
                        placeholder="Choisir ou saisir un service…"
                      />
                      <datalist id="fiche-v2-suggestions-departement">
                        {[...new Set([...departmentSuggestions, ...DEPARTEMENTS_SUGGERES])]
                          .sort((a, b) => a.localeCompare(b, 'fr'))
                          .map((department) => <option key={department} value={department} />)}
                      </datalist>
                      <small>Choisissez un service existant ou saisissez un intitulé personnalisé.</small>
                    </div>


                  </div>
                )}

                {/* ONGLET 2 : POSTE & CONTRAT */}
                {activeTab === 'contrat' && (
                  <div className="fiche-v2-grid">
                    <div className="fiche-v2-field">
                      <label>
                        <Hash size={13} /> Matricule attribué
                      </label>
                      <input type="text" value={formData.matricule} disabled />
                    </div>

                    <ChoixContrat formData={formData} setFormData={setFormData} disabled={!effectiveCanEdit} hrAccess={hrAccess} suffix="poste" autoFocus={champInitial === 'contract_type'} />

                    <div className="fiche-v2-field">
                      <label>
                        <Calendar size={13} /> Date d’embauche *
                      </label>
                      <input
                        type="date"
                        autoFocus={champInitial === 'hire_date'}
                        disabled={!effectiveCanEdit}
                        value={formData.hire_date}
                        onChange={(e) =>
                          setFormData({ ...formData, hire_date: e.target.value })
                        }
                      />
                    </div>

                    <>
                      <div className="fiche-v2-field"><label htmlFor="rh-distance">Distance domicile–lieu de travail (km)</label><input id="rh-distance" type="number" min="0" step="0.1" placeholder="Ex. 12,5" disabled={!effectiveCanEdit || !hrAccess.write} value={hrAccess.read ? formData.distance_travail : ''} onChange={e => setFormData({ ...formData, distance_travail: e.target.value })} /></div>
                      <div className="fiche-v2-field"><label htmlFor="rh-depart">Raison de départ</label><input id="rh-depart" type="text" maxLength={300} disabled={!effectiveCanEdit || !hrAccess.write} value={hrAccess.read ? formData.raison_depart : ''} onChange={e => setFormData({ ...formData, raison_depart: e.target.value })} placeholder="Ex. fin de contrat" /></div>
                    </>

                    <div className="fiche-v2-field">
                      <label>
                        <Calendar size={13} /> Fin de contrat (si CDD / Stage / Intérim)
                      </label>
                      <input
                        type="date"
                        disabled={!effectiveCanEdit}
                        value={formData.contract_end_date}
                        onChange={(e) =>
                          setFormData({ ...formData, contract_end_date: e.target.value })
                        }
                      />
                    </div>

                    {/*  ⚖️ ROUGE 4 — L'ESSAI.
                        La durée est confrontée à l'article 21 du Code et à
                        l'article 9 de la CCT dès qu'elle est saisie ; renseigner
                        le renouvellement est ce qui permet de dire si le
                        plafond est doublé ou non. */}
                    <div className="fiche-v2-field">
                      <label>
                        <Clock size={13} /> Essai (jours)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        disabled={!effectiveCanEdit}
                        value={formData.essai_jours}
                        onChange={(e) =>
                          setFormData({ ...formData, essai_jours: e.target.value })
                        }
                      />
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <Clock size={13} /> Essai renouvelé
                      </label>
                      <select
                        disabled={!effectiveCanEdit}
                        value={formData.essai_renouvele ? 'oui' : 'non'}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            essai_renouvele: e.target.value === 'oui',
                          })
                        }
                      >
                        <option value="non">Non</option>
                        <option value="oui">Oui</option>
                      </select>
                    </div>

                    {/*  ⚖️ ROUGE 3 — LA PORTE VERS LA PAGE CONTRAT.
                        Le contrôle de cet onglet porte sur ce qui est SAISI ;
                        la page Contrat réunit en plus la durée de paie (qui
                        vit dans un autre écran) et l'échéance du terme. Deux
                        vues, une seule vérité : la fiche salarié. */}
                    {employee?.id && (
                      <p className="fiche-v2-field is-full">
                        {/*  ⚠️ UN LIEN, PAS UN `navigate()`.
                            Un `useNavigate()` en haut du composant lève
                            « may be used only in the context of a <Router> »
                            dès que la fiche est montée seule — ce que font
                            deux bancs existants. Un lien ne dépend pas du
                            routeur pour se rendre, et il s'ouvre dans un
                            nouvel onglet si on le demande. */}
                        {onViewContrat ? (
                          <button
                            type="button"
                            className="fiche-v2-btn-save"
                            onClick={() => {
                              /* Fusionner les données de la fiche (formData, à jour)
                                 avec l'employé de la liste pour que le contrat
                                 affiche les dernières saisies (champs légaux BJ
                                 notamment). */
                              const emp =
                                employes.find((e) => e.id === employee.id) ||
                                employee
                              const data = emp
                                ? { ...emp, ...formData, id: employee.id }
                                : { id: employee.id }
                              onViewContrat(data)
                            }}
                          >
                            Voir le contrat complet
                          </button>
                        ) : null}
                        {/*  ⚠️ SANS `onViewContrat`, ON N'AFFICHE RIEN (13/12/2026).
                            Ce repli menait à `/contrat/:id`, supprimée en #615 :
                            la route joker renvoyait à l'accueil, sans un mot.
                            L'écran passe `onViewContrat`, mais d'autres montages
                            de cette fiche ne le font pas — ils gardaient un lien
                            mort.
                            ⚠️ On préfère l'absence au mensonge : un bouton qui
                            promet « le contrat complet » et ne mène nulle part
                            apprend à ne plus croire les boutons. */}
                      </p>
                    )}

                    {/*  ⚖️ ROUGE 4 — LA VÉRIFICATION, DANS L'ONGLET.
                        Elle est placée APRÈS les champs qu'elle confronte, et
                        elle se recalcule à chaque frappe : l'employeur voit le
                        dépassement pendant qu'il saisit, pas après avoir
                        enregistré. */}
                    <VerificationContrat
                      codePays={codePaysModal}
                      contrat={{
                        contract_type: formData.contract_type,
                        contract_end_date: formData.contract_end_date,
                        contract_hours_per_month: formData.contract_hours_per_month,
                        essai_jours: formData.essai_jours,
                        essai_renouvele: formData.essai_renouvele,
                        //  ⚠️ C'est `classification` qui porte le vocabulaire de
                        //     la CCT (cadre, agent_maitrise, employe, ouvrier).
                        //     `professional_category` porte des échelons de
                        //     convention (« A1 », « B2 ») : le donner au contrôle
                        //     d'essai le rendait aveugle pour tout le monde.
                        classification: formData.classification,
                      }}
                    />

                    <div className="fiche-v2-field">
                      <label>
                        <Layers size={13} /> Classification professionnelle
                      </label>
                      <select
                        disabled={!effectiveCanEdit}
                        value={formData.classification}
                        onChange={(e) =>
                          setFormData({ ...formData, classification: e.target.value })
                        }
                      >
                        <option value="">Non précisé</option>
                        {formData.classification && !['cadre', 'agent_maitrise', 'employe', 'ouvrier', 'stagiaire'].includes(formData.classification) && (
                          <option value={formData.classification}>{formData.classification}</option>
                        )}
                        <option value="cadre">Cadre</option>
                        <option value="agent_maitrise">Agent de maîtrise</option>
                        <option value="employe">Employé</option>
                        <option value="ouvrier">Ouvrier</option>
                        <option value="stagiaire">Stagiaire</option>
                      </select>
                      <small>Choisissez une valeur dans la liste déroulante.</small>
                    </div>

                    <fieldset className="fiche-v2-field fiche-v2-rh-fieldset fiche-v2-situations" disabled={!effectiveCanEdit || !hrAccess.write}>
                      <legend>Situation de la personne</legend>
                      <small>Facultatif : plusieurs choix possibles, indépendants de la classification et du contrat.</small>
                      <div className="fiche-v2-situations-liste">
                        {SITUATIONS_PRO.map(([code, label]) => <label key={code} className={hrAccess.read && formData.situations_professionnelles.includes(code) ? 'is-selected' : ''}>
                          <input type="checkbox" checked={hrAccess.read && formData.situations_professionnelles.includes(code)}
                            onChange={e => {
                              const checked = e.target.checked
                              setFormData(prev => ({ ...prev, situations_professionnelles: checked
                                ? [...prev.situations_professionnelles, code] : prev.situations_professionnelles.filter(situation => situation !== code) }))
                            }} />
                          <span>{label}</span>
                        </label>)}
                      </div>
                      {hrAccess.read && formData.situations_professionnelles.includes('autre') && <>
                        <label htmlFor="rh-situation-autre">Préciser la situation</label>
                        <input id="rh-situation-autre" maxLength={200} placeholder="Ex. volontaire" value={formData.situation_professionnelle_autre}
                          onChange={e => setFormData(prev => ({ ...prev, situation_professionnelle_autre: e.target.value }))} />
                      </>}
                      {!hrAccess.read && <small>Information indisponible avec ce compte.</small>}
                    </fieldset>
                    <div className="fiche-v2-field">
                      <label htmlFor="rh-modalite">Modalité de travail</label>
                      <select id="rh-modalite" disabled={!effectiveCanEdit || !hrAccess.write} value={hrAccess.read ? formData.modalite_travail : ''}
                        onChange={e => { const valeur = e.target.value; setFormData(prev => ({ ...prev, modalite_travail: valeur,
                          ...(isBJ && (valeur === 'plein' || valeur === 'partiel') ? { temps_partiel: valeur === 'partiel' } : {}) })) }}>
                        <option value="">Non renseigné</option><option value="plein">Temps plein</option><option value="partiel">Temps partiel</option><option value="autre">Autre</option>
                      </select>
                      <small>Facultatif. Ce choix ne définit pas à lui seul les horaires ni les droits.</small>
                    </div>
                    <div className="fiche-v2-field is-full fiche-v2-planning-info">
                      <strong>Horaires &amp; planning</strong>
                      {semaineVersionneeInterne ? <p>{isCreate ? (brouillonPlanning?.type === 'versionne' && brouillonPlanning.enterpriseId === formData.enterprise_id ? 'Semaine prête à être enregistrée avec la fiche.' : 'Définissez les horaires maintenant ; ils seront appliqués à l’enregistrement.') : 'Consultez le planning versionné pour voir les horaires et leur date d’effet.'}</p> : isCreate ? <p>{brouillonPlanning?.payload?.p_enterprise === formData.enterprise_id ? 'Choix d’horaires prêt à être enregistré avec la fiche.' : 'Définissez les horaires maintenant ; ils seront appliqués à l’enregistrement.'}</p> : <>
                        <p>{horaireFiche.cle !== `${formData.enterprise_id}:${employee?.id}` || horaireFiche.statut === 'loading' ? 'Lecture de l’horaire habituel…' : horaireFiche.statut === 'error' ? 'Horaire habituel indisponible avec ce compte. Réessayez plus tard.' : horaireFiche.resume}</p>
                        <small>Horaire habituel enregistré, hors absences et adaptations d’une journée.</small>
                      </>}
                      <button type="button" className="ch-btn-contour" disabled={!formData.enterprise_id || (!isCreate && formData.enterprise_id !== employee?.enterprise_id)} aria-haspopup="dialog" aria-label="Gérer le planning du collaborateur" onClick={ouvrirGestionPlanning}>Gérer le planning</button>
                      {!isCreate && formData.enterprise_id !== employee?.enterprise_id && <small>Enregistrez d’abord le changement d’entreprise.</small>}
                    </div>
                    <div className="fiche-v2-field is-full fiche-v2-planning-info">
                      <strong>Équipe officielle</strong>
                      {equipesAffichees.statut === 'loading' && <p>Lecture des équipes…</p>}
                      {equipesAffichees.statut === 'nouveau' && <p>{equipeDraft?.enterpriseId === formData.enterprise_id && equipeDraft.ids.length ? `${equipeDraft.ids.length} équipe(s) choisie(s) pour l’enregistrement.` : 'Choisissez les équipes de la personne dès maintenant.'}</p>}
                      {equipesAffichees.statut === 'error' && <p>Les équipes ne sont pas disponibles avec ce compte. Réessayez plus tard.</p>}
                      {equipesAffichees.statut === 'ok' && <p>{equipesAffichees.noms.length ? equipesAffichees.noms.join(' · ') : 'Aucune équipe visible avec ce compte.'}</p>}
                      <small>L’équipe officielle ne définit pas automatiquement les horaires et reste distincte des groupes locaux du planning.</small>
                      <button type="button" className="ch-btn-contour" disabled={!effectiveCanEdit || !hrAccess.write || !formData.enterprise_id || (!isCreate && formData.enterprise_id !== employee?.enterprise_id)} onClick={() => setSousModale('equipes')}>Gérer les équipes</button>
                    </div>
                    {hrAccess.read && formData.modalite_travail === 'autre' && <div className="fiche-v2-field">
                      <label htmlFor="rh-modalite-autre">Préciser la modalité</label>
                      <input id="rh-modalite-autre" disabled={!effectiveCanEdit || !hrAccess.write} maxLength={200} placeholder="Ex. horaires variables" value={formData.modalite_travail_autre}
                        onChange={e => setFormData(prev => ({ ...prev, modalite_travail_autre: e.target.value }))} />
                      {isBJ && <small>Vérifiez également le champ temps plein / temps partiel dans la section légale.</small>}
                    </div>}

                    <div className="fiche-v2-field">
                      <label>
                        <Award size={13} /> Catégorie professionnelle
                      </label>
                      <input
                        type="text"
                        list="fiche-v2-suggestions-categorie-pro"
                        disabled={!effectiveCanEdit}
                        value={formData.professional_category}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            professional_category: e.target.value,
                          })
                        }
                        placeholder="Choisir ou saisir une catégorie…"
                      />
                      <datalist id="fiche-v2-suggestions-categorie-pro">
                        {CATEGORIES_PROFESSIONNELLES_SUGGEREES.map((category) => <option key={category} value={category} />)}
                      </datalist>
                      <small>Suggestions indicatives : toute catégorie personnalisée reste possible.</small>
                    </div>

                    <div className="fiche-v2-field is-full">
                      <label>
                        <Award size={13} /> Échelon
                      </label>
                      <input
                        type="text"
                        list="fiche-v2-suggestions-echelon"
                        disabled={!effectiveCanEdit}
                        value={formData.echelon}
                        onChange={(e) =>
                          setFormData({ ...formData, echelon: e.target.value })
                        }
                        placeholder="Choisir ou saisir un échelon…"
                      />
                      <datalist id="fiche-v2-suggestions-echelon">
                        {ECHELONS_SUGGERES.map((echelon) => <option key={echelon} value={echelon} />)}
                      </datalist>
                      <small>Choisissez une valeur proposée ou saisissez celle de votre convention.</small>
                    </div>
                  </div>
                )}

                {/* ONGLET 3 : ÉTAT CIVIL & CNPS */}
                {activeTab === 'civil_cnps' && (
                  <div className="fiche-v2-grid">
                    <div className="fiche-v2-field">
                      <label>
                        <Calendar size={13} /> Date de naissance
                      </label>
                      <input
                        type="date"
                        disabled={!effectiveCanEdit}
                        value={formData.date_of_birth}
                        onChange={(e) =>
                          setFormData({ ...formData, date_of_birth: e.target.value })
                        }
                      />
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <MapPin size={13} /> Lieu de naissance
                      </label>
                      <input
                        type="text"
                        disabled={!effectiveCanEdit}
                        value={formData.place_of_birth}
                        onChange={(e) =>
                          setFormData({ ...formData, place_of_birth: e.target.value })
                        }
                        placeholder="Ex: Cotonou, Brazzaville, Douala..."
                      />
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <Globe size={13} /> Nationalité
                      </label>
                      <select disabled={!effectiveCanEdit} value={formData.nationality}
                        onChange={(e) => setFormData({ ...formData, nationality: e.target.value })}>
                        <option value="">Non précisé</option>
                        {formData.nationality && !PAYS_NATIONALITE.some(p => p.nom === formData.nationality) && <option value={formData.nationality}>{formData.nationality} (valeur existante)</option>}
                        {PAYS_NATIONALITE.map(p => <option key={p.code} value={p.nom}>{p.nom}</option>)}
                      </select>
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <User size={13} /> Genre
                      </label>
                      <select
                        disabled={!effectiveCanEdit}
                        value={formData.gender}
                        onChange={(e) =>
                          setFormData({ ...formData, gender: e.target.value })
                        }
                      >
                        <option value="">Non précisé</option>
                        <option value="M">Masculin</option>
                        <option value="F">Féminin</option>
                      </select>
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <Heart size={13} /> Situation familiale
                      </label>
                      <select
                        disabled={!effectiveCanEdit}
                        value={formData.marital_status}
                        onChange={(e) =>
                          setFormData({ ...formData, marital_status: e.target.value })
                        }
                      >
                        <option value="">Non précisé</option>
                        <option value="celibataire">Célibataire</option>
                        <option value="marie">Marié(e)</option>
                        <option value="divorce">Divorcé(e)</option>
                        <option value="veuf">Veuf / Veuve</option>
                      </select>
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <Baby size={13} /> Personnes à charge
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="25"
                        disabled={!effectiveCanEdit}
                        value={formData.dependents_count}
                        onChange={(e) =>
                          setFormData({ ...formData, dependents_count: e.target.value })
                        }
                      />
                    </div>

                    <div className="fiche-v2-field is-full">
                      <label>
                        <CreditCard size={13} /> N° d’identification (CNI ou autre pièce)
                      </label>
                      <input
                        type="text"
                        disabled={!effectiveCanEdit}
                        value={formData.national_id_number}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            national_id_number: e.target.value,
                          })
                        }
                        placeholder="Numéro de pièce officielle, hors passeport si saisi séparément"
                      />
                    </div>

                    <>
                      <div className="fiche-v2-field"><label htmlFor="rh-handicap">En situation de handicap ?</label>
                        <select id="rh-handicap" disabled={!effectiveCanEdit || !hrAccess.sensitiveWrite} value={hrAccess.sensitiveRead ? formData.handicap : ''} onChange={e => setFormData({ ...formData, handicap: e.target.value })}>
                          <option value="">Non renseigné</option><option value="oui">Oui</option><option value="non">Non</option><option value="non_souhaite">Ne souhaite pas répondre</option>
                        </select><small>{hrAccess.sensitiveRead ? 'Donnée sensible : accès limité aux administrateurs RH autorisés.' : 'Cette donnée sensible reste réservée aux administrateurs autorisés.'}</small>
                      </div>
                      <div className="fiche-v2-field"><label htmlFor="rh-resident">Non-résident ?</label>
                        <select id="rh-resident" disabled={!effectiveCanEdit || !hrAccess.write} value={hrAccess.read ? formData.non_resident : ''} onChange={e => setFormData({ ...formData, non_resident: e.target.value })}>
                          <option value="">Non renseigné</option><option value="oui">Oui</option><option value="non">Non</option>
                        </select><small>À renseigner explicitement ; la nationalité ne détermine pas la résidence.</small>
                      </div>
                      <div className="fiche-v2-field"><label htmlFor="rh-passeport">N° de passeport</label><input id="rh-passeport" placeholder="Ex. AB123456" type="text" maxLength={100} autoComplete="off" disabled={!effectiveCanEdit || !hrAccess.write} value={hrAccess.read ? formData.passport_number : ''} onChange={e => setFormData({ ...formData, passport_number: e.target.value })} /></div>
                      <div className="fiche-v2-field"><label htmlFor="rh-visa">N° de visa</label><input id="rh-visa" placeholder="Ex. AB123456" type="text" maxLength={100} autoComplete="off" disabled={!effectiveCanEdit || !hrAccess.write} value={hrAccess.read ? formData.visa_number : ''} onChange={e => setFormData({ ...formData, visa_number: e.target.value })} /></div>
                      <div className="fiche-v2-field"><label htmlFor="rh-permis-travail">N° de permis de travail</label><input id="rh-permis-travail" placeholder="Ex. AB123456" type="text" maxLength={100} autoComplete="off" disabled={!effectiveCanEdit || !hrAccess.write} value={hrAccess.read ? formData.work_permit_number : ''} onChange={e => setFormData({ ...formData, work_permit_number: e.target.value })} /></div>
                      <p className="fiche-v2-field is-full">Visa et permis : informations facultatives à vérifier selon la situation et le pays de l’entreprise. Les documents sont déposés dans le coffre RH.</p>
                    </>
                    {!hrAccess.read && <p className="fiche-v2-field is-full" role="status">{hrAccess.loading ? 'Chargement des informations RH confidentielles…' : hrAccess.error ? 'Les informations RH confidentielles sont momentanément indisponibles.' : 'Les informations RH confidentielles sont réservées aux administrateurs autorisés.'}</p>}

                    {!isBJ ? <>
                    <div className="fiche-v2-field">
                      <label>
                        <Shield size={13} /> N° CNPS / Sécurité sociale
                      </label>
                      <input
                        type="text"
                        autoFocus={champInitial === 'cnps_number'}
                        disabled={!effectiveCanEdit}
                        value={formData.cnps_number}
                        onChange={(e) =>
                          setFormData({ ...formData, cnps_number: e.target.value })
                        }
                        placeholder="Ex: 123-456-789"
                      />
                    </div>

                    <div className="fiche-v2-field">
                      <label>
                        <FileText size={13} /> N° Identifiant fiscal (IFU / NIU)
                      </label>
                      <input
                        type="text"
                        disabled={!effectiveCanEdit}
                        value={formData.tax_id_number}
                        onChange={(e) =>
                          setFormData({ ...formData, tax_id_number: e.target.value })
                        }
                        placeholder="Identifiant fiscal"
                      />
                    </div>
                    </> : <p className="fiche-v2-field is-full">Les numéros CNSS et fiscaux se renseignent dans la section <button type="button" className="fiche-v2-lien-section" onClick={() => setActiveTab('legal_paye')}>Légal BJ — Rémunération & Signature</button>.</p>}
                  </div>
                )}

                {isBJ && activeTab === 'retraite_cnss' && (
                  <Suspense fallback={<p role="status">Chargement de la section Retraite & CNSS…</p>}>
                  <RetraiteCnssSection
                    employee={employee}
                    enterpriseId={formData.enterprise_id}
                    countryCode={codePaysModal}
                    editable={effectiveCanEdit && hrAccess.write}
                    dateOfBirth={formData.date_of_birth}
                    persistedDateOfBirth={dateNaissanceInitialeRef.current}
                    cnssNumber={formData.cnps_number}
                    onOpenDocuments={() => setActiveTab('documents')}
                  />
                  </Suspense>
                )}

                {/* SECTIONS LÉGALES BÉNIN — 10 champs, 2 colonnes de 5,
                     pays Bénin uniquement (country_code = 'BJ') */}

                {isBJ && activeTab === 'legal_contrat' && (
                  <div className="fiche-v2-section-bj">
                    <div className="fiche-v2-section-head">
                      <BeninSvg hauteur={16} className="fiche-v2-benin-icone" />
                      <div className="fiche-v2-section-titre">
                        <span className="fiche-v2-section-icone">
                          <Briefcase size={20} strokeWidth={2} aria-hidden="true" />
                        </span>
                        <h3>Contrat & travail — Bénin</h3>
                        <p className="fiche-v2-section-sous">
                          Mentions obligatoires du contrat de travail (Code du
                          travail, loi 2017-05, CCT 2005)
                        </p>
                      </div>
                      <div className="fiche-v2-tampon-rubrique">
                        RUBRIQUE · CONTRAT ET EMPLOI
                      </div>
                    </div>
                    <div className="fiche-v2-section-grid">
                      <div className="fiche-v2-field">
                        <label>
                          <MapPin size={13} strokeWidth={2} /> Ville / Quartier
                        </label>
                        <input
                          type="text"
                          disabled={!effectiveCanEdit}
                          value={formData.lieu_travail}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              lieu_travail: e.target.value,
                            })}
                          placeholder="Ex. Cotonou, Fidjrossè"
                        />
                      </div>

                      <ChoixContrat formData={formData} setFormData={setFormData} disabled={!effectiveCanEdit} hrAccess={hrAccess} suffix="legal" />

                      <div className="fiche-v2-field">
                        <label>
                          <Calendar size={13} strokeWidth={2} /> Date
                          d'embauche *
                        </label>
                        <input
                          type="date"
                          disabled={!effectiveCanEdit}
                          value={formData.hire_date}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              hire_date: e.target.value,
                            })}
                        />
                      </div>

                      <div className="fiche-v2-field">
                        <label htmlFor="bj-date-depart-effectif">
                          <Calendar size={13} strokeWidth={2} /> Date de départ effectif
                        </label>
                        <input
                          id="bj-date-depart-effectif"
                          type="date"
                          disabled={!effectiveCanEdit || loadingFullEmployee}
                          value={formData.date_depart_effectif}
                          onChange={(e) => setFormData({ ...formData, date_depart_effectif: e.target.value })}
                        />
                        <small>À renseigner seulement après le départ réel, distinct de la fin de contrat prévue.</small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <FileText size={13} strokeWidth={2} /> Motif du CDD
                        </label>
                        <input
                          type="text"
                          disabled={!effectiveCanEdit}
                          value={formData.motif_cdd}
                          onChange={(e) =>
                            setFormData({ ...formData, motif_cdd: e.target.value })}
                          placeholder="Remplacement, surcroît d'activité, saisonnier…"
                        />
                        <small>
                          Obligatoire pour un CDD (loi 2017-05, art. 12).
                        </small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <Radio size={13} strokeWidth={2} /> Renouvellement
                          CDD
                        </label>
                        <select
                          disabled={!effectiveCanEdit}
                          value={formData.renouvellement_cdd ? 'oui' : 'non'}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              renouvellement_cdd: e.target.value === 'oui',
                            })}
                        >
                          <option value="non">Non</option>
                          <option value="oui">Oui</option>
                        </select>
                        <small>
                          Renouvellement illimité ; à partir du 4e terme, tout
                          non-renouvellement est précédé d'un préavis (art. 13).
                        </small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <Clock size={13} strokeWidth={2} /> Durée
                          hebdomadaire
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          disabled={!effectiveCanEdit}
                          value={formData.duree_hebdomadaire}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              duree_hebdomadaire: e.target.value,
                            })}
                          placeholder="40"
                        />
                        <small>
                          40 h légales (art. 142) ; 2 400 h/an en agriculture
                          (art. 143).
                        </small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <User size={13} strokeWidth={2} /> Temps plein /
                          temps partiel
                        </label>
                        <select
                          disabled={!effectiveCanEdit || !hrAccess.write}
                          value={formData.temps_partiel ? 'oui' : 'non'}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              temps_partiel: e.target.value === 'oui',
                              modalite_travail: hrAccess.write ? (e.target.value === 'oui' ? 'partiel' : 'plein') : formData.modalite_travail,
                            })}
                        >
                          <option value="non">Temps plein</option>
                          <option value="oui">Temps partiel</option>
                        </select>
                        <small>
                          Au moins 1/5 de moins que la durée légale, écrit
                          obligatoire (loi 2017-05, art. 14).
                        </small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <Clock size={13} strokeWidth={2} /> Délai de préavis
                          (jours)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={!effectiveCanEdit}
                          value={formData.delai_preavis}
                          onChange={(e) =>
                            setFormData({ ...formData, delai_preavis: e.target.value })}
                        />
                        <small>
                          15 jours / 1 mois / 3 mois selon la catégorie (code du
                          travail, art. 53).
                        </small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <Award size={13} strokeWidth={2} /> Convention
                          collective
                        </label>
                        <input
                          type="text"
                          disabled={!effectiveCanEdit}
                          value={formData.convention_collective}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              convention_collective: e.target.value,
                            })}
                          placeholder="CCT générale 2005 ou branche…"
                        />
                        <small>
                          Préciser « aucune » si la CCT ne s'applique pas à
                          l'entreprise.
                        </small>
                      </div>
                    </div>
                  </div>
                )}

                {isBJ && activeTab === 'legal_paye' && (
                  <div className="fiche-v2-section-bj">
                    <div className="fiche-v2-section-head">
                      <BeninSvg hauteur={16} className="fiche-v2-benin-icone" />
                      <div className="fiche-v2-section-titre">
                        <span className="fiche-v2-section-icone">
                          <CreditCard size={20} strokeWidth={2} aria-hidden="true" />
                        </span>
                        <h3>Rémunération & signature — Bénin</h3>
                        <p className="fiche-v2-section-sous">
                          Salaire, primes, paiement et signature du contrat
                        </p>
                      </div>
                      <div className="fiche-v2-tampon-rubrique">
                        RUBRIQUE · RÉMUNÉRATION ET SIGNATURE
                      </div>
                    </div>
                    <div className="fiche-v2-section-grid">
                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> Salaire de
                          base
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={!effectiveCanEdit || (!isCreate && !remunerationInitialeRef.current)}
                          value={formData.salaire_base}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              salaire_base: e.target.value,
                            })}
                          placeholder="En XOF"
                        />
                        <small>Salaire de base mensuel brut.</small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <Award size={13} strokeWidth={2} /> Primes et
                          avantages
                        </label>
                        <input
                          type="text"
                          disabled={!effectiveCanEdit}
                          value={formData.primes_avantages}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              primes_avantages: e.target.value,
                            })}
                          placeholder="Prime de transport, logement, panier…"
                        />
                        <small>
                          Mention « primes » et « indemnités » du bulletin
                          (arrêté n° 155, art. 3).
                        </small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> Mode de
                          paiement
                        </label>
                        <select
                          disabled={!effectiveCanEdit}
                          value={formData.mode_paiement}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              mode_paiement: e.target.value,
                            })}
                        >
                          <option value="">Non précisé</option>
                          <option value="virement">Virement bancaire</option>
                          <option value="especes">Espèces</option>
                          <option value="cheque">Chèque</option>
                          <option value="mobile_money">Monnaie mobile</option>
                        </select>
                        <small>Mode de règlement du salaire.</small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <Calendar size={13} strokeWidth={2} /> Date de
                          paiement
                        </label>
                        <input
                          type="date"
                          disabled={!effectiveCanEdit}
                          value={formData.date_paiement}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              date_paiement: e.target.value,
                            })}
                        />
                        <small>
                          Au plus tard 8 jours après la fin du mois travaillé
                          (art. 222).
                        </small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <Calendar size={13} strokeWidth={2} /> Date de
                          signature
                        </label>
                        <input
                          type="date"
                          disabled={!effectiveCanEdit}
                          value={formData.date_signature}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              date_signature: e.target.value,
                            })}
                        />
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <MapPin size={13} strokeWidth={2} /> Lieu de
                          signature
                        </label>
                        <input
                          type="text"
                          disabled={!effectiveCanEdit}
                          value={formData.lieu_signature}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              lieu_signature: e.target.value,
                            })}
                          placeholder="Ville de signature du contrat"
                        />
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <Shield size={13} strokeWidth={2} /> Statut de la
                          signature
                        </label>
                        <select
                          disabled={!effectiveCanEdit}
                          value={formData.statut_signature}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              statut_signature: e.target.value,
                            })}
                        >
                          <option value="">Non précisé</option>
                          <option value="signe">Signé</option>
                          <option value="en_attente">En attente</option>
                          <option value="non_signe">Non signé</option>
                        </select>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <Shield size={13} strokeWidth={2} /> N° CNSS
                        </label>
                        <input
                          type="text"
                          autoFocus={champInitial === 'cnps_number'}
                          disabled={!effectiveCanEdit}
                          value={formData.cnps_number}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              cnps_number: e.target.value,
                            })}
                          placeholder="Ex: 123-456-789"
                        />
                        <small>Immatriculation CNSS du salarié.</small>
                      </div>

                      <div className="fiche-v2-field">
                        <label>
                          <FileText size={13} strokeWidth={2} /> N° identifiant
                          fiscal (IFU / NIU)
                        </label>
                        <input
                          type="text"
                          disabled={!effectiveCanEdit}
                          value={formData.tax_id_number}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              tax_id_number: e.target.value,
                            })}
                          placeholder="Identifiant fiscal"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ═══ ONGLET 6 : COMPÉTENCES & CARRIÈRE ═══ */}
                {activeTab === 'competences' && (
                  <>
                  {!hrAccess.read ? <div className="fiche-v2-grid"><p className="fiche-v2-field is-full" role="status">{hrAccess.loading ? 'Chargement des informations RH…' : hrAccess.error ? 'Les informations RH sont momentanément indisponibles. Fermez la fiche puis réessayez.' : 'Ces informations ne sont pas accessibles avec votre compte.'}</p>{['Langues parlées', 'Compétences', 'Certifications', 'Formations suivies', 'Historique professionnel', 'Objectifs de l’année'].map(label => <div className="fiche-v2-field" key={label}><label>{label}</label><input disabled placeholder="Information indisponible" /></div>)}</div> :
                  <fieldset className="fiche-v2-grid fiche-v2-rh-fieldset" disabled={!effectiveCanEdit || !hrAccess.write}>
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-field-header"><Globe size={13} /><span>Langues parlées</span></div>
                      {formData.langues.map((langue, i) => <div className="fiche-v2-rh-langue" key={i}>
                        <input aria-label={`Langue ${i + 1}`} type="text" maxLength={100} placeholder="Ex. français, fon…" value={langue.nom || ''} onChange={e => setFormData({ ...formData, langues: formData.langues.map((l, j) => j === i ? { ...l, nom: e.target.value } : l) })} />
                        <select aria-label={`Niveau de la langue ${i + 1}`} value={langue.niveau || ''} onChange={e => setFormData({ ...formData, langues: formData.langues.map((l, j) => j === i ? { ...l, niveau: e.target.value } : l) })}><option value="">Niveau non précisé</option><option value="notions">Notions</option><option value="intermediaire">Intermédiaire</option><option value="avance">Avancé</option><option value="courant">Courant</option><option value="maternel">Langue maternelle</option></select>
                        <button type="button" className="fiche-v2-chip-remove" aria-label={`Retirer la langue ${i + 1}`} onClick={() => setFormData({ ...formData, langues: formData.langues.filter((_, j) => j !== i) })}>×</button>
                      </div>)}
                      <button type="button" className="fiche-v2-btn-add-historique" onClick={() => setFormData({ ...formData, langues: [...formData.langues, { nom: '', niveau: '' }] })}>+ Ajouter une langue</button>
                    </div>
                    {/* Compétences */}
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-field-header">
                        <Award size={13} />
                        <span>Compétences maîtrisées</span>
                      </div>
                      <div className="fiche-v2-chip-list">
                        {(Array.isArray(formData.competences) ? formData.competences : []).map((c, i) => (
                          <span key={i} className="fiche-v2-chip">
                            {c}
                            <button
                              type="button"
                              className="fiche-v2-chip-remove"
                              onClick={(e) => {
                                e.stopPropagation()
                                setFormData({
                                  ...formData,
                                  competences: formData.competences.filter((_, j) => j !== i),
                                })
                              }}
                              aria-label={`Retirer ${c}`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                        {effectiveCanEdit && (
                          <div className="fiche-v2-chip-add">
                            <input
                              type="text"
                              className="fiche-v2-chip-input"
                              placeholder="Ajouter une compétence…"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  const val = e.currentTarget.value.trim()
                                  if (val && !formData.competences.includes(val)) {
                                    setFormData({
                                      ...formData,
                                      competences: [...formData.competences, val],
                                    })
                                  }
                                  e.currentTarget.value = ''
                                }
                              }}
                            />
                            <div className="fiche-v2-chip-examples">
                              <span className="fiche-v2-chip-label">Exemples :</span>
                              {['Gestion de projet', 'Négociation', 'Analyse de données', 'Leadership', 'Service client', 'Informatique'].map((ex, j) => (
                                <button
                                  key={j}
                                  type="button"
                                  className="fiche-v2-chip-example"
                                  onClick={() => {
                                    if (!formData.competences.includes(ex)) {
                                      setFormData({
                                        ...formData,
                                        competences: [...formData.competences, ex],
                                      })
                                    }
                                  }}
                                >
                                  {ex}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Certifications */}
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-field-header">
                        <Award size={13} />
                        <span>Certifications</span>
                      </div>
                      <div className="fiche-v2-chip-list">
                        {(Array.isArray(formData.certifications) ? formData.certifications : []).map((c, i) => (
                          <span key={i} className="fiche-v2-chip">
                            {c}
                            <button
                              type="button"
                              className="fiche-v2-chip-remove"
                              onClick={(e) => {
                                e.stopPropagation()
                                setFormData({
                                  ...formData,
                                  certifications: formData.certifications.filter((_, j) => j !== i),
                                })
                              }}
                              aria-label={`Retirer ${c}`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                        {effectiveCanEdit && (
                          <div className="fiche-v2-chip-add">
                            <input
                              type="text"
                              className="fiche-v2-chip-input"
                              placeholder="Ajouter une certification…"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  const val = e.currentTarget.value.trim()
                                  if (val && !formData.certifications.includes(val)) {
                                    setFormData({
                                      ...formData,
                                      certifications: [...formData.certifications, val],
                                    })
                                  }
                                  e.currentTarget.value = ''
                                }
                              }}
                            />
                            <div className="fiche-v2-chip-examples">
                              <span className="fiche-v2-chip-label">Exemples :</span>
                              {['PMP', 'Scrum Master', 'Premiers secours', 'English B2', 'Microsoft Office', 'Comptabilité'].map((ex, j) => (
                                <button
                                  key={j}
                                  type="button"
                                  className="fiche-v2-chip-example"
                                  onClick={() => {
                                    if (!formData.certifications.includes(ex)) {
                                      setFormData({
                                        ...formData,
                                        certifications: [...formData.certifications, ex],
                                      })
                                    }
                                  }}
                                >
                                  {ex}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Formations */}
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-field-header">
                        <FileText size={13} />
                        <span>Formations suivies</span>
                      </div>
                      <div className="fiche-v2-chip-list">
                        {(Array.isArray(formData.formations) ? formData.formations : []).map((c, i) => (
                          <span key={i} className="fiche-v2-chip">
                            {c}
                            <button
                              type="button"
                              className="fiche-v2-chip-remove"
                              onClick={(e) => {
                                e.stopPropagation()
                                setFormData({
                                  ...formData,
                                  formations: formData.formations.filter((_, j) => j !== i),
                                })
                              }}
                              aria-label={`Retirer ${c}`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                        {effectiveCanEdit && (
                          <div className="fiche-v2-chip-add">
                            <input
                              type="text"
                              className="fiche-v2-chip-input"
                              placeholder="Ajouter une formation…"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  const val = e.currentTarget.value.trim()
                                  if (val && !formData.formations.includes(val)) {
                                    setFormData({
                                      ...formData,
                                      formations: [...formData.formations, val],
                                    })
                                  }
                                  e.currentTarget.value = ''
                                }
                              }}
                            />
                            <div className="fiche-v2-chip-examples">
                              <span className="fiche-v2-chip-label">Exemples :</span>
                              {['Excel avancé', 'Management d\'équipe', 'Sécurité au travail', 'Langues étrangères', 'Informatique bureautique'].map((ex, j) => (
                                <button
                                  key={j}
                                  type="button"
                                  className="fiche-v2-chip-example"
                                  onClick={() => {
                                    if (!formData.formations.includes(ex)) {
                                      setFormData({
                                        ...formData,
                                        formations: [...formData.formations, ex],
                                      })
                                    }
                                  }}
                                >
                                  {ex}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Historique professionnel */}
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-field-header">
                        <Briefcase size={13} />
                        <span>Historique professionnel</span>
                      </div>
                      <div className="fiche-v2-historique-list">
                        {(Array.isArray(formData.historique_pro) ? formData.historique_pro : []).map((h, i) => (
                          <div key={i} className="fiche-v2-historique-item">
                            <input
                              type="text"
                              className="fiche-v2-historique-input"
                              placeholder="Ex: Responsable de secteur"
                              value={h.poste || ''}
                              disabled={!effectiveCanEdit}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  historique_pro: formData.historique_pro.map((_, j) =>
                                    j === i ? { ...h, poste: e.target.value } : h
                                  ),
                                })
                              }
                            />
                            <input
                              type="text"
                              className="fiche-v2-historique-input"
                              placeholder="Ex: SARL Baobab · 2020-2022"
                              value={h.periode || ''}
                              disabled={!effectiveCanEdit}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  historique_pro: formData.historique_pro.map((_, j) =>
                                    j === i ? { ...h, periode: e.target.value } : h
                                  ),
                                })
                              }
                            />
                            {effectiveCanEdit && (
                              <button
                                type="button"
                                className="fiche-v2-chip-remove"
                                onClick={() => {
                                  setFormData({
                                    ...formData,
                                    historique_pro: formData.historique_pro.filter((_, j) => j !== i),
                                  })
                                }}
                                aria-label="Retirer cette expérience"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ))}
                        {effectiveCanEdit && (
                          <button
                            type="button"
                            className="fiche-v2-btn-add-historique"
                            onClick={() => {
                              setFormData({
                                ...formData,
                                historique_pro: [...formData.historique_pro, { poste: '', periode: '' }],
                              })
                            }}
                          >
                            <Plus size={14} /> Ajouter une expérience
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Objectifs de l'année */}
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-field-header">
                        <Shield size={13} />
                        <span>Objectifs de l'année</span>
                      </div>
                      <textarea
                        disabled={!effectiveCanEdit}
                        value={formData.objectifs_annee || ''}
                        onChange={(e) =>
                          setFormData({ ...formData, objectifs_annee: e.target.value })
                        }
                        rows={4}
                        className="fiche-v2-objectifs-textarea"
                        placeholder="Ex: Augmenter le CA de 15%, obtenir la certification PMP…"
                      />
                      {effectiveCanEdit && (
                        <div className="fiche-v2-objectifs-examples">
                          <span className="fiche-v2-chip-label">Exemples :</span>
                          {[
                            'Augmenter le CA de 15%',
                            'Obtenir la certification PMP',
                            'Améliorer la satisfaction client',
                            'Réduire les délais de traitement',
                            'Former l’équipe aux nouveaux outils',
                          ].map((ex, j) => (
                            <button
                              key={j}
                              type="button"
                              className="fiche-v2-chip-example"
                              onClick={() => {
                                const actuel = formData.objectifs_annee || ''
                                const valeur = actuel
                                  ? `${actuel}, ${ex}`
                                  : ex
                                setFormData({ ...formData, objectifs_annee: valeur })
                              }}
                            >
                              {ex}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </fieldset>}
                  </>
                )}

                {/* ═══ ONGLET 7 : DOCUMENTS RH ═══ */}
                {activeTab === 'documents' && (
                  <div className="fiche-v2-grid">
                    {TYPES_DOCUMENTS_FICHE.map(([type, label]) => (
                      <div className="fiche-v2-field is-full" key={type}>
                        <div className="fiche-v2-doc-section">
                          <div className="fiche-v2-doc-header"><FileText size={14} aria-hidden="true" /><span>{label}</span></div>
                          <div className="fiche-v2-doc-status"><span className="fiche-v2-doc-badge fiche-v2-doc-badge--empty" role="status">
                            {documentsEtat.statut === 'loading' ? 'Vérification du coffre…' : documentsEtat.statut === 'nouveau' ? 'Enregistrez la fiche pour vérifier' : documentsEtat.statut === 'error' ? 'Vérification indisponible' : documentsEtat.donnees?.[type] === true ? 'Document classé dans le coffre' : documentsEtat.donnees?.[type] === null ? 'Classement incomplet : à vérifier dans le coffre' : 'Aucun document classé dans cette rubrique'}
                          </span></div>
                        </div>
                      </div>
                    ))}
                    <p className="fiche-v2-doc-help fiche-v2-field is-full">La présence est vérifiée à partir du classement dans le coffre, sans vérifier le contenu ni la validité du document. Un fichier non classé reste à vérifier.</p>
                    {documentsEtat.statut === 'error' && <button type="button" className="fiche-v2-doc-btn" onClick={() => setDocumentsRevision(n => n + 1)}>Réessayer la vérification</button>}
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-doc-action">
                        <button
                          type="button"
                          className="fiche-v2-doc-btn"
                          onClick={() => ouvrirCoffre()}
                          disabled={!employee?.id}
                        >
                          <FileText size={18} />
                          <span>Ouvrir le coffre-fort Documents RH</span>
                        </button>
                        <p className="fiche-v2-doc-help">
                          Importez, exportez et envoyez tous les documents de la
                          personne depuis le coffre RH. Les fiches ci-dessus se
                          mettent à jour automatiquement.
                        </p>
                        {!employee?.id && (
                          <span className="fiche-v2-doc-help">
                            Enregistrez d'abord la fiche pour accéder aux documents.
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* ═══ ONGLET 8 : PAIE & PAIEMENT ═══ */}
                {activeTab === 'paie_paiement' && (
                  <div className="fiche-v2-grid">
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-paiement-card">
                        <div className="fiche-v2-paiement-header"><CreditCard size={18} /><span>Rémunération brute</span></div>
                        <div className="fiche-v2-paiement-grid">
                          <label className="fiche-v2-paiement-item"><span className="fiche-v2-paiement-label">Mode de rémunération</span>
                            <select className="fiche-v2-paiement-input" disabled={!effectiveCanEdit || (!isCreate && !remunerationInitialeRef.current)} value={formData.salary_type} onChange={e => setFormData({ ...formData, salary_type: e.target.value })}>
                              <option value="">À renseigner</option><option value="monthly">Mensuel</option><option value="hourly">Horaire</option><option value="daily">Journalier</option>
                            </select>
                          </label>
                          {formData.salary_type && <label className="fiche-v2-paiement-item"><span className="fiche-v2-paiement-label">{formData.salary_type === 'monthly' ? 'Salaire de base mensuel' : formData.salary_type === 'hourly' ? 'Taux horaire' : 'Taux journalier'}</span>
                            <input className="fiche-v2-paiement-input" type="number" min="0" step="any" disabled={!effectiveCanEdit || (!isCreate && !remunerationInitialeRef.current)} value={formData[formData.salary_type === 'monthly' ? 'salaire_base' : formData.salary_type === 'hourly' ? 'hourly_rate' : 'daily_rate']} onChange={e => setFormData({ ...formData, [formData.salary_type === 'monthly' ? 'salaire_base' : formData.salary_type === 'hourly' ? 'hourly_rate' : 'daily_rate']: e.target.value })} placeholder={formData.salary_type === 'monthly' ? 'Ex. 200000' : formData.salary_type === 'hourly' ? 'Ex. 1500' : 'Ex. 12000'} />
                          </label>}
                        </div>
                        <div className="fiche-v2-paiement-note">Le changement de mode ne convertit pas les montants. Les bulletins déjà enregistrés restent inchangés.</div>
                      </div>
                    </div>
                    {!isCreate && effectiveCanEdit && <div className="fiche-v2-field is-full"><button type="button" className="ch-btn-contour" disabled={loadingFullEmployee || employeeReadError || !paysEntrepriseVerifie || formData.enterprise_id !== employee?.enterprise_id} onClick={() => setGestionPrimesOuverte(true)}><Award size={16} /> Gérer les primes et retenues</button></div>}
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-paiement-card">
                        <div className="fiche-v2-paiement-header">
                          <CreditCard size={18} />
                          <span>Coordonnées de paiement</span>
                        </div>
                        <div className="fiche-v2-paiement-grid">
                          <div className="fiche-v2-paiement-item">
                            <span className="fiche-v2-paiement-label">Banque</span>
                            <input
                              type="text"
                              className="fiche-v2-paiement-input"
                              disabled
                              value={formData.banque || ''}
                              onChange={(e) =>
                                setFormData({ ...formData, banque: e.target.value })
                              }
                              placeholder="Ex: BANK OF AFRICA, Ecobank…"
                            />
                          </div>
                          <div className="fiche-v2-paiement-item">
                            <span className="fiche-v2-paiement-label">IBAN</span>
                            <input
                              type="text"
                              className="fiche-v2-paiement-input"
                              disabled
                              value={formData.iban || ''}
                              onChange={(e) => setFormData({ ...formData, iban: e.target.value })}
                              placeholder="Ex: BJ 01 0203 0405 0607 0809 1011 12Z"
                            />
                          </div>
                          <div className="fiche-v2-paiement-item">
                            <span className="fiche-v2-paiement-label">BIC / SWIFT</span>
                            <input
                              type="text"
                              className="fiche-v2-paiement-input"
                              disabled
                              value={formData.bic || ''}
                              onChange={(e) => setFormData({ ...formData, bic: e.target.value })}
                              placeholder="Ex: AFRIBJJJ"
                            />
                          </div>
                          <div className="fiche-v2-paiement-item">
                            <span className="fiche-v2-paiement-label">Compte bancaire</span>
                            <input
                              type="text"
                              className="fiche-v2-paiement-input"
                              disabled
                              value={formData.compte_bancaire || ''}
                              onChange={(e) =>
                                setFormData({ ...formData, compte_bancaire: e.target.value })
                              }
                              placeholder="N° de compte bancaire"
                            />
                          </div>
                          <div className="fiche-v2-paiement-item">
                            <span className="fiche-v2-paiement-label">Opérateur Mobile Money</span>
                            <select
                              className="fiche-v2-paiement-input"
                              disabled
                              value={formData.mobile_money_operator || ''}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  mobile_money_operator: e.target.value,
                                })
                              }
                            >
                              <option value="">Non précisé</option>
                              <option value="Orange Money">Orange Money</option>
                              <option value="MTN MoMo">MTN MoMo</option>
                              <option value="Wave">Wave</option>
                              <option value="Moov Money">Moov Money</option>
                              <option value="Free Money">Free Money</option>
                            </select>
                          </div>
                          <div className="fiche-v2-paiement-item">
                            <span className="fiche-v2-paiement-label">Numéro Mobile Money</span>
                            <input
                              type="tel"
                              className="fiche-v2-paiement-input"
                              disabled
                              value={formData.mobile_money_number || ''}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  mobile_money_number: e.target.value,
                                })
                              }
                              placeholder="+229 XX XX XX XX"
                            />
                          </div>
                        </div>
                        <div className="fiche-v2-paiement-note">
                          Attention : ces champs de coordonnées ne sont pas enregistrés par cette fiche et ne sont pas reliés au profil utilisé pour les bulletins. Renseignez-les dans Paie & Fiscalité.
                        </div>
                      </div>
                    </div>
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-paiement-card">
                        <div className="fiche-v2-paiement-header">
                          <Calendar size={18} />
                          <span>Rythme de paie</span>
                        </div>
                        <div className="fiche-v2-paiement-grid">
                          <div className="fiche-v2-paiement-item">
                            <span className="fiche-v2-paiement-label">Fréquence</span>
                            <select
                              className="fiche-v2-paiement-input"
                              disabled={!effectiveCanEdit}
                              value={formData.payment_frequency || 'monthly'}
                              onChange={(e) =>
                                setFormData({ ...formData, payment_frequency: e.target.value })
                              }
                            >
                              <option value="monthly">Mensuelle</option>
                              <option value="biweekly">Bimensuelle</option>
                              <option value="weekly">Hebdomadaire</option>
                            </select>
                          </div>
                          <div className="fiche-v2-paiement-item">
                            <span className="fiche-v2-paiement-label">Jour de paiement</span>
                            <input
                              type="number"
                              className="fiche-v2-paiement-input"
                              min="1"
                              max="31"
                              disabled={!effectiveCanEdit}
                              value={formData.preferred_payment_day || ''}
                              onChange={(e) =>
                                setFormData({ ...formData, preferred_payment_day: e.target.value })
                              }
                              placeholder="28"
                            />
                          </div>
                        </div>
                        <div className="fiche-v2-paiement-note">
                          Ces informations de la fiche peuvent différer du profil de Paie. Vérifiez les deux avant de préparer un bulletin.
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ═══ ONGLET 9 : COMPLETUDE & PRÉ-PAIE ═══ */}
                {activeTab === 'completude' && (
                  <div className="fiche-v2-grid">
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-completude-card">
                        <div className="fiche-v2-completude-header">
                          <Shield size={24} aria-hidden="true" />
                          <span>Taux de complétude du dossier</span>
                        </div>
                        <div className="fiche-v2-completude-score">
                          {completudePct}%
                        </div>
                        <div className="fiche-v2-completude-bar">
                          <div
                            className="fiche-v2-completude-fill"
                            style={{ width: `${completudePct}%` }}
                          />
                        </div>
                        <p className="fiche-v2-completude-msg">
                          {completudePct === 100
                            ? 'Dossier complet : le bulletin de paie peut être généré.'
                            : completudePct >= 75
                              ? 'Presque complet : quelques infos manquent encore.'
                              : 'Dossier incomplet : complétez les champs obligatoires avant la paie.'}
                        </p>
                      </div>
                    </div>
                    <div className="fiche-v2-field is-full">
                      <div className="fiche-v2-missing-section">
                        <div className="fiche-v2-missing-header">
                          <AlertTriangle size={13} />
                          <span>Champs à compléter</span>
                        </div>
                        <div className="fiche-v2-missing-list">
                          {missingFields.length > 0 ? (
                            missingFields.map((f, i) => (
                              <div key={i} className="fiche-v2-missing-item">
                                <span className="fiche-v2-missing-dot">{f.obligatoire ? '●' : '○'}</span>
                                <span>{f.label}</span>
                                <span className="fiche-v2-missing-where">{f.where}</span>
                              </div>
                            ))
                          ) : (
                            <div className="fiche-v2-missing-empty">
                              <span style={{ color: '#22c55e', fontSize: '0.9rem' }}>
                                ✓ Aucun champ manquant
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

              </div>
            </div>

            {/* Pied de modale */}
            <footer className="fiche-v2-footer">
              <button
                type="button"
                className="fiche-v2-btn-cancel"
                onClick={onClose}
              >
                {libelleAnnulation || 'Annuler'}
              </button>
              {effectiveCanEdit && activeTab !== 'amo' && (
                <button
                  type="submit"
                  className="fiche-v2-btn-save"
                  disabled={saving || (!isCreate && (loadingFullEmployee || employeeReadError || !paysEntrepriseVerifie))}
                >
                  {isCreate ? <UserPlus size={16} /> : <CheckSquare size={16} />}
                  <span>
                    {saving
                      ? 'Enregistrement…'
                      : isCreate
                        ? (vocabulaire ? 'Enregistrer' : 'Enregistrer l’employé')
                        : (vocabulaire ? 'Enregistrer' : 'Enregistrer l’employé')}
                  </span>
                </button>
              )}
            </footer>
          </form>
        </section>
      </div>

      {gestionPrimesOuverte && <ModalePrimesRetenues enterpriseId={employee.enterprise_id} employees={[{ id: employee.id, first_name: formData.first_name, last_name: formData.last_name, matricule: formData.matricule }]} initialEmployeeId={employee.id} onClose={() => setGestionPrimesOuverte(false)} />}

      {sousModale && formData.enterprise_id && (
        <FicheSousModale type={sousModale} enterpriseId={formData.enterprise_id} employeeId={employee?.id || null} employeeName={`${formData.first_name} ${formData.last_name}`.trim()} darkMode={darkMode} canEdit={effectiveCanEdit} semaineVersionneeInterne={semaineVersionneeInterne}
          brouillonPlanning={(brouillonPlanning?.type === 'versionne' ? brouillonPlanning.enterpriseId : brouillonPlanning?.payload?.p_enterprise) === formData.enterprise_id ? brouillonPlanning : null} onDraftPlanning={setBrouillonPlanning} equipeDraft={equipeDraft} onEquipeDraft={setEquipeDraft}
          onClose={() => { setSousModale(null); setRevisionSousModale(n => n + 1) }} />
      )}

      {gestionPlanningOuverte && formData.enterprise_id && (
        <div className="sk-plan-page--postit fiche-gestion-planning-fiche" data-theme={darkMode ? 'dark' : 'light'}>
          <ModaleGestionPlanning
            key={`fiche:${formData.enterprise_id}:${employee?.id || 'brouillon'}`}
            initialScope="collaborateur"
            scopesDisponibles={isCreate ? ['collaborateur'] : SCOPES_GESTION_PLANNING_FICHE}
            semaineVersionneeDisponible={false}
            peutGererRegles={false}
            contexte={{
              employeeId: employee?.id || null,
              employeeName: fullNameDisplay,
              enterpriseId: formData.enterprise_id,
              collaborateurEnCreation: isCreate,
            }}
            employes={employee ? [employee] : employes}
            entrepriseDisponible={Boolean(formData.enterprise_id)}
            onClose={() => setGestionPlanningOuverte(false)}
            onContinue={(scope, selection = {}) => {
              if (scope === 'collaborateur') {
                setGestionPlanningOuverte(false)
                setSousModale('planning')
                return
              }
              if (scope === 'date' && !isCreate && employee?.id &&
                  selection.employeeId === employee.id && selection.date &&
                  employee.enterprise_id === formData.enterprise_id) {
                setGestionPlanningOuverte(false)
                setExceptionDateeFiche({ date: selection.date })
              }
            }}
          />
        </div>
      )}

      {exceptionDateeFiche && employee?.id && employee.enterprise_id && (
        <div className="sk-plan-page--postit fiche-planning-exception" data-theme={darkMode ? 'dark' : 'light'}>
          <ExceptionDateeDepuisFiche
            key={`${employee.id}:${exceptionDateeFiche.date}`}
            client={supabase}
            employe={employee}
            date={exceptionDateeFiche.date}
            fuseau={enterpriseList?.find(entreprise => entreprise.id === employee.enterprise_id)?.timezone || enterpriseMeta?.timezone || employee.enterprises?.timezone || null}
            onClose={() => setExceptionDateeFiche(null)}
            onActualiser={() => setRevisionSousModale(revision => revision + 1)}
          />
        </div>
      )}

      {showBadgeModal && employee && (
        <BadgeEmploye
          employee={{ ...employee, ...formData, photo_url: photoPreview || formData.photo_url }}
          entrepriseName={enterpriseName}
          entrepriseLogo={resolvedEnterprise?.logo_url}
          primaryColor={resolvedEnterprise?.primary_color ?? '#D4AF37'}
          vocabulaire={vocabulaire}
          onClose={() => setShowBadgeModal(false)}
        />
      )}

      {organigrammeLocal && (
        <OrganigrammeModal
          enterpriseId={organigrammeLocal.enterpriseId}
          nomEntreprise={(enterpriseList.find((e) => e.id === organigrammeLocal.enterpriseId) || {}).name || ''}
          employes={employes}
          initialEmployeeId={organigrammeLocal.employeeId}
          onClose={() => setOrganigrammeLocal(null)}
          /*  ⚠️ UN CLIC SUR UNE CARTE OUVRE LA FICHE, SANS FERMER LE
              RATTACHEMENT. La première version fermait l'organigramme, puis
              ouvrait la fiche AILLEURS — et si l'on était en train de
              rattacher quelqu'un, `setShowRattachement(false)` dans
              `onOpenRattachement` refermait le panneau. On perdait donc le
              travail en cours pour un simple clic de curiosité (constat du
              13/12/2026). Ici l'organigramme se ferme, mais la fiche
              s'ouvre SUR PLACE, en gardant le panneau de rattachement. */
          onEdit={(personne) => {
            setOrganigrammeLocal(null)
            if (onVoirFiche) onVoirFiche(personne)
            else onOpenRattachement?.(personne)
          }}
          onChanged={() => onSaved?.()}
        />
      )}

      {showRattachement && employee?.id && (
        <RattachementPanneau
          employee={{ ...employee, ...formData }}
          employes={employes}
          onClose={() => setShowRattachement(false)}
          onChanged={() => { onSaved?.() }}
          onVoirOrganigramme={() => {
            setShowRattachement(false)
            ouvrirOrganigramme()
          }}
        />
      )}

      {showDocumentsModal && employee?.id && (
        <EnterpriseHrVaultModal
          enterpriseId={formData.enterprise_id}
          enterpriseName={
            enterpriseList.find((e) => e.id === formData.enterprise_id)?.name ||
            employee?.enterprises?.name ||
            ''
          }
          employees={[...employes.filter(e => e.id !== employee.id), { ...employee, enterprise_id: formData.enterprise_id }]}
          adminId={vaultAdminId}
          onClose={() => { setShowDocumentsModal(false); setDocumentsRevision(n => n + 1) }}
          canWrite={effectiveCanEdit && hrAccess.write}
          enterpriseCountryCode={codePaysModal || ''}
          initialTab="documents"
          initialEmployeeId={employee.id}
        />
      )}
    </>
  )
}
