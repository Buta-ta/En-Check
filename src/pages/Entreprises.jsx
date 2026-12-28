// ═══════════════════════════════════════════════════════════
// 🎨 ENTREPRISES — la toile peinte de Korhogo
//
// Le registre des entreprises tient dans un seul écran : la
// liste des entreprises (une carte = un cadre peint), un panneau de
// chiffres à droite, et le formulaire dans un carton de toile.
//
// ⚠️ Aucune donnée, aucune règle métier n'a bougé : mêmes
//    requêtes, mêmes champs, même chargement fiscal du pays à
//    la création, même suppression douce. Seul l'habillage est
//    neuf — et les boîtes de dialogue du navigateur ont laissé la place
//    à des avis intégrés à la page.
// ═══════════════════════════════════════════════════════════

import { Fragment, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  CalendarOff,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Edit,
  FileText,
  Globe,
  Hash,
  Mail,
  MapPin,
  Monitor,
  Palette,
  PenTool,
  Phone,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Save,
  Search,
  Shield,
  Smartphone,
  Timer,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Wallet,
  X,
  XCircle,
  Zap,
} from 'lucide-react'

import { supabase } from '../lib/supabase'
import TaxationService from '../services/taxationService'
import { coutureModele, remplacerParModelePays } from '../services/fiscalTransactions'
import { useTheme } from '../contexts/ThemeContext'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { KorhogoBlasonSvg } from '../components/KorhogoSvg'
import ChargementEntreprises from '../components/ChargementEntreprises'
import Abonnements from './Abonnements'
import './Entreprises.css'

// ── Les modules qu'une entreprise peut allumer ──────────────
// Les clés sont celles de la base : elles ne changent pas. Seuls
// les libellés ont été remis en français courant.
const MODULES = [
  // Le pointage
  { key: 'module_qr_scanner', icon: QrCode, name: 'Scanner QR', desc: 'Pointage par scan de badge', groupe: 'Le pointage' },
  { key: 'module_photo_pointage', icon: Camera, name: 'Photo au pointage', desc: 'Capture photo anti-fraude', groupe: 'Le pointage' },
  { key: 'module_modification_pointages', icon: PenTool, name: 'Correction des pointages', desc: 'Modifier, avec traçabilité', groupe: 'Le pointage' },
  { key: 'module_pointeuses', icon: Radio, name: 'Pointeuses du réseau', desc: 'Machines à badge reliées', groupe: 'Le pointage' },
  { key: 'module_poste_pointage', icon: Monitor, name: 'Poste de pointage', desc: 'Tablette laissée à l’entrée', groupe: 'Le pointage' },

  // La sécurité
  { key: 'module_geolocalisation', icon: MapPin, name: 'Zones autorisées', desc: 'Périmètre GPS du site', groupe: 'La sécurité' },
  { key: 'module_carte_temps_reel', icon: Activity, name: 'Carte en temps réel', desc: 'Position des équipes, en direct', groupe: 'La sécurité' },
  { key: 'module_reconnaissance_faciale', icon: Users, name: 'Reconnaissance faciale', desc: 'Pointage par le visage', groupe: 'La sécurité' },

  // L'organisation
  { key: 'module_planning', icon: Calendar, name: 'Planning', desc: 'Horaires de travail', groupe: 'L’organisation' },
  { key: 'module_retards', icon: AlertTriangle, name: 'Retards', desc: 'Statistiques et alertes', groupe: 'L’organisation' },
  { key: 'module_heures_supplementaires', icon: Clock, name: 'Heures supplémentaires', desc: 'Calcul auto et majorations', groupe: 'L’organisation' },
  { key: 'module_conges', icon: CalendarOff, name: 'Congés et absences', desc: 'Demandes et soldes', groupe: 'L’organisation' },
  { key: 'module_taches', icon: FileText, name: 'Équipes et tâches', desc: 'Organisation, suivi et preuves', groupe: 'L’organisation' },
  { key: 'module_predictions', icon: TrendingUp, name: 'Prévisions', desc: 'Anticipation de la charge', groupe: 'L’organisation' },
  { key: 'module_espace_employe', icon: Users, name: 'Espace employé', desc: 'Portail en libre-service', groupe: 'L’organisation' },

  // La paie
  { key: 'module_fiches_paie', icon: CreditCard, name: 'Fiches de paie', desc: 'Bulletins et variables', groupe: 'La paie' },
  { key: 'module_remunerations', icon: Wallet, name: 'Rémunérations', desc: 'Base salariale, taux et indemnités', groupe: 'La paie' },
  { key: 'module_cout_salarial', icon: TrendingUp, name: 'Coût salarial', desc: 'Coût de l’heure et du mois, dans Rémunérations', groupe: 'La paie' },
  { key: 'module_config_fiscale', icon: Shield, name: 'Configuration fiscale', desc: 'Cotisations et barème du pays', groupe: 'La paie' },

  // Les alertes
  { key: 'module_alertes_telephone', icon: Smartphone, name: 'Alertes sur téléphone', desc: 'Sans ouvrir l’application', groupe: 'Les alertes' },
  { key: 'module_alertes_courrier', icon: Mail, name: 'Alertes par courrier', desc: 'Aux responsables', groupe: 'Les alertes' },

  // Les rapports
  { key: 'module_rapports_avances', icon: FileText, name: 'Rapports avancés', desc: 'PDF et Excel détaillés', groupe: 'Les rapports' },
]

const GROUPES = [...new Set(MODULES.map((m) => m.groupe))]

const LICENCES = {
  basic: { label: 'Basic', detail: 'Gratuit' },
  premium: { label: 'Premium', detail: 'Abonnement' },
  enterprise: { label: 'Enterprise', detail: 'Sur mesure' },
}

const VIDE = {
  name: '',
  code: '',
  email: '',
  phone: '',
  address: '',
  sector: '',
  country_code: '',
  matricule_prefix: '',
  primary_color: '#D4AF37',
  logo_url: '',
  license_type: 'basic',

  // la fermeture automatique des pointages
  auto_close_enabled: false,
  auto_close_time: '23:59',
  auto_close_grace_minutes: 0,

  ...Object.fromEntries(MODULES.map((m) => [m.key, false])),
}

// ── Le formulaire d'une entreprise, pré-rempli ou vierge ────
function depuisEntreprise(entreprise) {
  if (!entreprise) return { ...VIDE }
  return {
    name: entreprise.name || '',
    code: entreprise.code || '',
    email: entreprise.email || '',
    phone: entreprise.phone || '',
    address: entreprise.address || '',
    sector: entreprise.sector || '',
    country_code: entreprise.country_code || '',
    matricule_prefix: entreprise.matricule_prefix || '',
    primary_color: entreprise.primary_color || '#D4AF37',
    logo_url: entreprise.logo_url || '',
    license_type: entreprise.license_type || 'basic',
    auto_close_enabled: Boolean(entreprise.auto_close_enabled),
    auto_close_time: entreprise.auto_close_time || '23:59',
    auto_close_grace_minutes: entreprise.auto_close_grace_minutes ?? 0,
    ...Object.fromEntries(MODULES.map((m) => [m.key, Boolean(entreprise[m.key])])),
  }
}

const modulesActifs = (ent) => MODULES.filter((m) => ent[m.key]).length

// `null` signifie que PostgREST n'a pas pu compter la relation. Ne jamais
// transformer une erreur de comptage en zéro, surtout avant de retirer une
// entreprise du registre.
const compteurRelation = (entreprise, relation) => {
  const valeur = entreprise?.[relation]?.[0]?.count
  if (valeur === null || valeur === undefined || valeur === '') return null
  const nombre = Number(valeur)
  return Number.isFinite(nombre) ? nombre : null
}

const resultatCompteurDirect = (resultat) => {
  if (resultat?.error || resultat?.count === null || resultat?.count === undefined) return null
  const nombre = Number(resultat.count)
  return Number.isFinite(nombre) && nombre >= 0 ? [{ count: nombre }] : null
}

const lireCompteurDirect = async (table, enterpriseId) => {
  try {
    return await supabase
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq('enterprise_id', enterpriseId)
  } catch (error) {
    return { count: null, error }
  }
}

// Repli sans relation PostgREST : chaque table est interrogée directement par
// enterprise_id, sans dépendre du cache des relations imbriquées.
const chargerCompteursDirects = async (liste) => {
  try {
    const { data, error } = await supabase.auth.getUser()
    if (error || !data?.user) {
      return {
        entreprises: liste.map((entreprise) => ({ ...entreprise, employees: null, attendances: null })),
        sessionIndisponible: true,
      }
    }
  } catch {
    return {
      entreprises: liste.map((entreprise) => ({ ...entreprise, employees: null, attendances: null })),
      sessionIndisponible: true,
    }
  }

  const entreprises = []
  // Limite le nombre de requêtes concurrentes si le registre contient beaucoup
  // d’entreprises (deux requêtes de comptage par entreprise).
  for (let debut = 0; debut < liste.length; debut += 4) {
    const lot = await Promise.all(liste.slice(debut, debut + 4).map(async (entreprise) => {
      const [employes, pointages] = await Promise.all([
        lireCompteurDirect('employees', entreprise.id),
        lireCompteurDirect('attendances', entreprise.id),
      ])
      if (employes.error) console.error('Erreur comptage direct des employés:', employes.error)
      if (pointages.error) console.error('Erreur comptage direct des pointages:', pointages.error)
      return {
        ...entreprise,
        employees: resultatCompteurDirect(employes),
        attendances: resultatCompteurDirect(pointages),
      }
    }))
    entreprises.push(...lot)
  }

  return { entreprises, sessionIndisponible: false }
}

const messageCompteursInconnus = (liste, sessionIndisponible) => {
  if (sessionIndisponible) {
    return 'La session administrateur n’a pas pu être vérifiée. Reconnectez-vous pour charger les compteurs ; le retrait reste désactivé tant que les employés ne sont pas vérifiés.'
  }
  const employesInconnus = liste.some((entreprise) => compteurRelation(entreprise, 'employees') === null)
  const pointagesInconnus = liste.some((entreprise) => compteurRelation(entreprise, 'attendances') === null)
  if (employesInconnus && pointagesInconnus) {
    return 'Les entreprises sont chargées, mais les compteurs d’employés et de pointages ne répondent pas. Le retrait d’une entreprise reste désactivé tant que les employés n’ont pas pu être vérifiés.'
  }
  if (employesInconnus) {
    return 'Les entreprises sont chargées, mais le compteur d’employés ne répond pas. Le retrait reste désactivé tant que les employés n’ont pas pu être vérifiés.'
  }
  return 'Les entreprises sont chargées, mais le compteur de pointages ne répond pas.'
}

const tolerance = (minutes) => {
  const valeur = Number(minutes || 0)
  if (valeur <= 0) return 'Aucune tolérance'
  return `${valeur} min de tolérance`
}

export default function Entreprises() {
  const [admin, setAdmin] = useState(null)
  const [entreprises, setEntreprises] = useState([])
  const [loading, setLoading] = useState(true)
  const [erreurChargement, setErreurChargement] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingEntreprise, setEditingEntreprise] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [expandedCard, setExpandedCard] = useState(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null)
  const [avis, setAvis] = useState(null)
  const [abonnementEnCours, setAbonnementEnCours] = useState(false)
  const [paysDisponibles, setPaysDisponibles] = useState([])
  //  ⚖️ LE MODÈLE DU PAYS A CHANGÉ — on ne décide pas à la place de l'admin.
  //  `couture` décrit ce que l'entreprise a aujourd'hui. Tant que l'admin n'a
  //  pas répondu, `choixModele` vaut null et l'enregistrement est bloqué.
  //  Décision du fondateur du 24/10/2026 : option B.
  const [couture, setCouture] = useState(null)
  const [choixModele, setChoixModele] = useState(null)
  const [formData, setFormData] = useState({ ...VIDE })
  const [logoPreview, setLogoPreview] = useState(null)
  const [logoFile, setLogoFile] = useState(null)

  const navigate = useNavigate()
  const [parametres, setParametres] = useSearchParams()
  const vueAbonnements = parametres.get('vue') === 'abonnements'
  const ouvrirAbonnements = (entrepriseId = '') => {
    const params = new URLSearchParams({ vue: 'abonnements' })
    if (entrepriseId) params.set('entreprise', entrepriseId)
    setParametres(params)
  }
  const fileInputRef = useRef(null)
  const { darkMode, toggleTheme } = useTheme()

  // Échap referme le carton ouvert — comme une fenêtre de dialogue.
  useEffect(() => {
    if (!showModal && !showDeleteConfirm) return undefined
    const auClavier = (e) => {
      if (e.key !== 'Escape') return
      if (showDeleteConfirm) setShowDeleteConfirm(null)
      else setShowModal(false)
    }
    window.addEventListener('keydown', auClavier)
    return () => window.removeEventListener('keydown', auClavier)
  }, [showModal, showDeleteConfirm])

  useEffect(() => {
    const adminData = localStorage.getItem('admin')
    if (!adminData) {
      navigate('/login')
      return
    }
    const parsedAdmin = JSON.parse(adminData)
    if (parsedAdmin.role !== 'super_admin') {
      navigate('/dashboard')
      return
    }
    setAdmin(parsedAdmin)
    loadData({ dureeMin: 650 })
    loadPays()
  }, [navigate])

  // ⭐ Les pays connus du référentiel fiscal. On en a besoin dès la création :
  //    choisir un pays doit charger son barème, et prévenir s'il n'en a pas.
  const loadPays = async () => {
    try {
      const { data } = await supabase
        .from('countries_payroll_config')
        .select('country_code, country_name, currency, default_tax_brackets')
        .eq('is_active', true)
        .order('country_name')
      setPaysDisponibles(data || [])
    } catch (error) {
      console.error('Erreur chargement des pays:', error)
    }
  }

  // ⚠️ `dureeMin` : la scène de chargement se joue en deux temps.
  //    Si les données arrivent plus vite que le premier temps, on
  //    verrait une image clignoter — on tient donc l'écran le temps
  //    qu'une personne puisse lire la scène.
  //    `silencieux` : après un enregistrement, on recharge en
  //    arrière-plan sans renvoyer la page entière au chargement.
  const loadData = async ({ silencieux = false, dureeMin = 0 } = {}) => {
    const debut = Date.now()
    if (!silencieux) setLoading(true)
    try {
      const reponse = await supabase
        .from('enterprises')
        .select('*, employees!employees_enterprise_id_fkey(count), attendances!attendances_enterprise_id_fkey(count)')
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      let liste = Array.isArray(reponse.data) ? reponse.data : []
      const compteursIncomplets = liste.some((entreprise) =>
        compteurRelation(entreprise, 'employees') === null
          || compteurRelation(entreprise, 'attendances') === null,
      )
      if (reponse.error || liste.length === 0 || compteursIncomplets) {
        // Les relations imbriquées dépendent du cache PostgREST. En cas de
        // panne ou de compteur absent, garder le registre et compter chaque
        // table directement par enterprise_id.
        if (reponse.error) console.error('Erreur chargement des compteurs du registre:', reponse.error)
        let listeSecours = liste
        if (reponse.error || liste.length === 0) {
          const secours = await supabase
            .from('enterprises')
            .select('*')
            .eq('is_active', true)
            .order('created_at', { ascending: false })
          if (secours.error) throw secours.error
          listeSecours = secours.data || []
        }

        if (reponse.error && listeSecours.length === 0) {
          throw reponse.error
        }
        if (listeSecours.length > 0) {
          const resultatCompteurs = await chargerCompteursDirects(listeSecours)
          liste = resultatCompteurs.entreprises
          const compteurEmployesInconnu = liste.some((entreprise) =>
            compteurRelation(entreprise, 'employees') === null,
          )
          const compteurPointagesInconnu = liste.some((entreprise) =>
            compteurRelation(entreprise, 'attendances') === null,
          )
          if (compteurEmployesInconnu || compteurPointagesInconnu) {
            setErreurChargement({
              type: 'compteurs',
              sessionIndisponible: resultatCompteurs.sessionIndisponible,
              message: messageCompteursInconnus(liste, resultatCompteurs.sessionIndisponible),
            })
          } else {
            setErreurChargement(null)
          }
        } else {
          liste = []
          setErreurChargement(null)
        }
      } else {
        setErreurChargement(null)
      }

      setEntreprises(liste)
    } catch (error) {
      console.error('Erreur chargement du registre des entreprises:', error)
      // Une ancienne ligne peut rester affichée après un rechargement raté,
      // mais ses compteurs ne sont plus assez récents pour autoriser un retrait.
      setEntreprises((actuelles) => actuelles.map((entreprise) => ({
        ...entreprise,
        employees: null,
        attendances: null,
      })))
      setErreurChargement({
        type: 'liste',
        message: 'Le registre des entreprises n’a pas pu être chargé. Vérifiez la connexion puis réessayez.',
      })
    } finally {
      if (!silencieux) {
        const reste = dureeMin - (Date.now() - debut)
        if (reste > 0) await new Promise((r) => setTimeout(r, reste))
        setLoading(false)
      }
    }
  }

  const genererCode = (name) => {
    const base = name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)
    const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0')
    return `${base}${random}`
  }

  const handleLogoSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setAvis({ ton: 'erreur', texte: 'Choisissez une image : JPG, PNG ou WebP.' })
      e.target.value = ''
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvis({ ton: 'erreur', texte: 'Cette image dépasse 5 Mo. Allégez-la avant de la déposer.' })
      e.target.value = ''
      return
    }

    setLogoFile(file)
    const reader = new FileReader()
    reader.onloadend = () => setLogoPreview(reader.result)
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const uploadLogo = async (code) => {
    if (!logoFile) return null
    setUploading(true)

    try {
      const extension = logoFile.name.split('.').pop()
      const fileName = `enterprise-${code}-${Date.now()}.${extension}`

      const { error } = await supabase.storage
        .from('photos')
        .upload(fileName, logoFile, { cacheControl: '3600', upsert: true })

      if (error) {
        console.error('Erreur upload:', error)
        return null
      }

      const { data: urlData } = supabase.storage.from('photos').getPublicUrl(fileName)
      return urlData.publicUrl
    } catch (error) {
      console.error('Erreur upload:', error)
      return null
    } finally {
      setUploading(false)
    }
  }

  const handleAdd = () => {
    setFormData({ ...VIDE })
    setEditingEntreprise(null)
    setCouture(null)
    setChoixModele(null)
    setLogoPreview(null)
    setLogoFile(null)
    setAvis(null)
    setShowModal(true)
  }

  const handleEdit = (entreprise) => {
    setFormData(depuisEntreprise(entreprise))
    setEditingEntreprise(entreprise)
    setLogoPreview(entreprise.logo_url || null)
    setLogoFile(null)
    setAvis(null)
    setChoixModele(null)
    setCouture(null)
    setShowModal(true)

    //  On lit l'état du modèle en tâche de fond. Un échec ici ne doit PAS
    //  empêcher d'ouvrir la fiche : on l'ignore, et l'écran ne proposera
    //  simplement aucun choix.
    coutureModele(entreprise.id)
      .then(setCouture)
      .catch(() => setCouture(null))
  }

  const handleSave = async () => {
    try {
      //  🔀 OPTION B (fondateur 24/10/2026) — LE CHANGEMENT DE PAYS SE DEMANDE.
      //  Si le pays change ET que l'entreprise a déjà un modèle, on refuse
      //  d'enregistrer tant que l'admin n'a pas dit quoi faire. Sans ce verrou,
      //  la base aurait laissé l'ancien modèle en place : une entreprise
      //  camerounaise devenue sénégalaise gardait la CRTV et le FNE.
      const paysChangeIci =
        editingEntreprise &&
        formData.country_code &&
        formData.country_code !== (editingEntreprise.country_code || '')

      if (paysChangeIci && couture?.aConfiguration && !choixModele) {
        setAvis({
          ton: 'alerte',
          texte:
            'Ce pays change, et l’entreprise a déjà un modèle fiscal. '
            + 'Choisissez ci-dessous : appliquer le modèle du nouveau pays, '
            + 'ou conserver celui d’aujourd’hui. Rien n’a été enregistré.',
        })
        return
      }

      if (!formData.name) {
        setAvis({ ton: 'erreur', texte: 'Le nom de l’entreprise est obligatoire.' })
        return
      }

      //  🌍 LE PAYS EST OBLIGATOIRE (décision du fondateur, round 148).
      //  « C'est de là que va découler toutes les règles légales de
      //  fonctionnement. » Une entreprise sans pays n'a ni barème, ni devise,
      //  ni majorations, ni plafonds : la base refuse désormais `NULL`. On
      //  refuse AVANT l'insertion pour afficher un message utile, plutôt que
      //  de laisser remonter une violation de contrainte en anglais.
      if (!formData.country_code) {
        setAvis({
          ton: 'erreur',
          texte:
            'Le pays est obligatoire : de lui découlent le barème fiscal, la '
            + 'devise, les majorations d’heures supplémentaires et les jours '
            + 'fériés. Choisissez-en un avant d’enregistrer.',
        })
        return
      }

      let code = formData.code
      let matricule_prefix = formData.matricule_prefix

      if (!editingEntreprise) {
        if (!code) code = genererCode(formData.name)
        if (!matricule_prefix) {
          matricule_prefix = formData.name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3)
        }
      }

      let logoUrl = formData.logo_url
      if (logoFile) {
        const uploadedUrl = await uploadLogo(code || formData.code)
        if (uploadedUrl) logoUrl = uploadedUrl
      }

      const saveData = {
        name: formData.name,
        email: formData.email || null,
        phone: formData.phone || null,
        address: formData.address || null,
        sector: formData.sector || null,
        country_code: formData.country_code || null,
        currency:
          paysDisponibles.find((x) => x.country_code === formData.country_code)?.currency || null,
        matricule_prefix: formData.matricule_prefix || matricule_prefix,
        primary_color: formData.primary_color || '#D4AF37',
        logo_url: logoUrl || null,
        license_type: formData.license_type,

        auto_close_enabled: formData.auto_close_enabled,
        auto_close_time: formData.auto_close_time || '23:59',
        auto_close_grace_minutes: Number(formData.auto_close_grace_minutes || 0),

        ...Object.fromEntries(MODULES.map((m) => [m.key, Boolean(formData[m.key])])),
      }

      let idEntreprise = editingEntreprise ? editingEntreprise.id : null

      if (editingEntreprise) {
        await supabase
          .from('enterprises')
          .update({ ...saveData, updated_at: new Date().toISOString() })
          .eq('id', editingEntreprise.id)
      } else {
        const { data: creee, error: errInsert } = await supabase
          .from('enterprises')
          .insert({ ...saveData, code, is_active: true })
          .select('id')
          .single()
        if (errInsert) throw errInsert
        idEntreprise = creee?.id || null
      }

      // ⭐ LE PAYS CHARGE SA CONFIGURATION FISCALE.
      //    ⚠️ Sans ça, une entreprise créée avec un pays n'a pourtant ni barème
      //       ni cotisations : son impôt sort à zéro, et rien ne le dit. C'est
      //       arrivé à « Pharmacie Blanche Gomes » et à « EN-NOUS ».
      //
      //    ⚠️⚠️ DEPUIS LE 24/10/2026, CE N'EST PLUS LE SEUL GARANT.
      //       La base pose elle-même le modèle (trigger `trg_modele_pays`).
      //       Prouvé par témoin : une entreprise créée par SQL pur reçoit ses
      //       4 cotisations et 4 barèmes. Cet appel reste pour l'écran — il
      //       donne un message d'erreur utile — mais il n'est plus la seule
      //       sécurité.
      //
      //    🔀 ET QUAND L'ENTREPRISE DEMENAGE (option B, fondateur 24/10/2026)
      //       On ne recharge plus en silence : la base ne remplace RIEN tant
      //       que l'admin n'a pas choisi. L'écran affiche les deux modèles, et
      //       l'appel ci-dessous ne s'exécute que si `choixModele === 'nouveau'`.
      const paysAvant = editingEntreprise?.country_code || null
      const paysChange = Boolean(formData.country_code && formData.country_code !== paysAvant)

      if (idEntreprise && paysChange && choixModele === 'nouveau') {
        //  Choix explicite : on remplace le modèle hérité du pays, la base
        //  conserve les lignes que l'entreprise a personnalisées.
        const texte = await remplacerParModelePays(idEntreprise, formData.country_code)
        setAvis({ ton: 'succes', texte: `Nouveau pays appliqué — ${texte}.` })
      } else if (idEntreprise && paysChange && choixModele === 'garder') {
        //  Choix explicite inverse : on ne touche à RIEN, et on le dit.
        setAvis({
          ton: 'alerte',
          texte:
            'Le modèle fiscal précédent a été conservé. Vérifiez qu’il correspond '
            + 'bien à la fiscalité du nouveau pays : des cotisations étrangères '
            + 'peuvent subsister.',
        })
      }

      //  Création : le trigger de la base pose le modèle, mais on garde
      //  l'appel pour obtenir un message clair si le pays est incomplet.
      const doitCharger = !editingEntreprise && formData.country_code

      if (idEntreprise && doitCharger) {
        const res = await TaxationService.initializeEnterpriseFromCountry(
          idEntreprise,
          formData.country_code,
        )
        if (!res.success) {
          setAvis({
            ton: 'erreur',
            texte:
              'Entreprise enregistrée, mais la configuration fiscale du pays n’a pas pu être '
              + 'chargée : ' + res.error,
          })
        }
      }

      setShowModal(false)
      setLogoFile(null)
      setLogoPreview(null)
      loadData({ silencieux: true })
    } catch (error) {
      console.error('Erreur sauvegarde:', error)
      setAvis({ ton: 'erreur', texte: 'L’enregistrement a échoué. Réessayez.' })
    }
  }

  const handleDelete = async (entreprise) => {
    const employeesCount = compteurRelation(entreprise, 'employees')
    if (employeesCount === null) {
      setAvis({
        ton: 'erreur',
        texte: 'Le nombre d’employés de cette entreprise n’a pas pu être vérifié. Actualisez le registre avant de la retirer.',
      })
      setShowDeleteConfirm(null)
      return
    }
    if (employeesCount > 0) {
      setAvis({
        ton: 'erreur',
        texte: `Suppression impossible : ${employeesCount} employé${employeesCount > 1 ? 's' : ''} `
          + `travaille${employeesCount > 1 ? 'nt' : ''} encore dans ${entreprise.name}.`,
      })
      setShowDeleteConfirm(null)
      return
    }

    try {
      const { error } = await supabase.from('enterprises').update({ is_active: false }).eq('id', entreprise.id)
      if (error) throw error
      setShowDeleteConfirm(null)
      setAvis({ ton: 'succes', texte: `${entreprise.name} a été retirée du registre.` })
      loadData({ silencieux: true })
    } catch (error) {
      console.error('Erreur suppression:', error)
      setAvis({ ton: 'erreur', texte: 'La suppression a échoué. Réessayez.' })
    }
  }

  const handleRemoveLogo = () => {
    setLogoFile(null)
    setLogoPreview(null)
    setFormData({ ...formData, logo_url: '' })
  }

  const entreprisesFiltrees = entreprises.filter((ent) => {
    const search = searchTerm.toLowerCase()
    return (
      ent.name?.toLowerCase().includes(search) ||
      ent.code?.toLowerCase().includes(search) ||
      ent.email?.toLowerCase().includes(search) ||
      ent.sector?.toLowerCase().includes(search)
    )
  })

  const handleNameChange = (name) => {
    const prefix = name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3)
    setFormData({
      ...formData,
      name,
      matricule_prefix: editingEntreprise ? formData.matricule_prefix : prefix,
    })
  }

  const paysChoisi = paysDisponibles.find((x) => x.country_code === formData.country_code)
  //  Le pays a-t-il changé par rapport à ce qui est enregistré en base ?
  const changementPays = Boolean(
    editingEntreprise &&
    formData.country_code &&
    formData.country_code !== (editingEntreprise.country_code || ''),
  )
  const sansBareme =
    paysChoisi && (!paysChoisi.default_tax_brackets || paysChoisi.default_tax_brackets.length === 0)

  const erreurListeSansDonnees = erreurChargement?.type === 'liste' && entreprises.length === 0
  const totalEmployes = entreprises.every((e) => compteurRelation(e, 'employees') !== null)
    ? entreprises.reduce((s, e) => s + compteurRelation(e, 'employees'), 0)
    : null
  const totalPointages = entreprises.every((e) => compteurRelation(e, 'attendances') !== null)
    ? entreprises.reduce((s, e) => s + compteurRelation(e, 'attendances'), 0)
    : null
  const employesEntrepriseASupprimer = compteurRelation(showDeleteConfirm, 'employees')
  const totalModules = entreprises.reduce((s, e) => s + modulesActifs(e), 0)

  const entrepriseActive = entreprises.find((e) => e.id === admin?.selectedEnterprise?.id) || null
  const sectionsNav = sectionsNavAdmin({ admin, moduleActif: () => admin?.role === 'super_admin' })
  const nomAdmin = `${admin?.first_name || ''} ${admin?.last_name || ''}`.trim() || admin?.name || admin?.email || 'Administrateur'
  const choisirEntreprise = (choix) => {
    const entreprise = typeof choix === 'string' ? entreprises.find((e) => e.id === choix) : choix
    const misAJour = { ...admin, selectedEnterprise: entreprise || null }
    setAdmin(misAJour)
    try {
      localStorage.setItem('admin', JSON.stringify(misAJour))
      if (entreprise?.id) localStorage.setItem(`last_enterprise_id_${admin.id}`, entreprise.id)
      else {
        localStorage.removeItem(`last_enterprise_id_${admin.id}`)
        localStorage.removeItem('last_enterprise_id')
      }
    } catch { /* La navigation reste utilisable sans stockage local. */ }
  }
  const rail = admin ? <SidebarUnique
    admin={admin} sections={sectionsNav} nomAdmin={nomAdmin}
    initialeAdmin={nomAdmin.charAt(0).toUpperCase()} darkMode={darkMode} surTheme={toggleTheme}
    entreprises={entreprises} entrepriseActive={entrepriseActive} surEntreprise={choisirEntreprise}
    surDeconnexion={() => { localStorage.removeItem('admin'); localStorage.removeItem('last_enterprise_id'); navigate('/login') }}
  /> : null

  if (loading) {
    return (
      <CoqueAdmin sidebar={rail}>
      <div className={`en-page ${darkMode ? 'en-dark' : ''}`}>
        <div className="en-chargement" role="status">
          <ChargementEntreprises />
          <span className="ch-etapes" aria-hidden="true">
            <span className="ch-etape ch-etape--1">Étape 1 · La paperasse</span>
            <span className="ch-etape ch-etape--2">Étape 2 · Le carton s’allume</span>
          </span>
          <p className="en-chargement-texte">Chargement des entreprises…</p>
        </div>
      </div>
      </CoqueAdmin>
    )
  }

  return (
    <CoqueAdmin sidebar={rail}>
    <main className={`en-page ${darkMode ? 'en-dark' : ''}`}>
      <div className="en-shell">
        <div className="en-cadre">
        <div className="en-cadre-motif" aria-hidden="true" />
        <header className="en-entete">
          <div className="en-entete-gauche">
            <button
              type="button"
              className="en-retour"
              onClick={() => navigate('/dashboard')}
              aria-label="Retour au tableau de bord"
              title="Retour au tableau de bord"
            >
              <ArrowLeft size={16} aria-hidden="true" />
            </button>
            <div className="en-titre-bloc">
              <KorhogoBlasonSvg size={54} />
              <div>
                <span className="en-eyebrow">Le registre des entreprises</span>
                <h1 className="en-titre">
                  Entreprises<span>.</span>
                </h1>
                <p className="en-sous-titre">
                  Chaque fiche réunit une entreprise : ses employés, ses pointages, ses modules.
                </p>
              </div>
            </div>
          </div>

          <div className="en-entete-actions">
            <button type="button" className="en-bouton" onClick={handleAdd} disabled={abonnementEnCours}>
              <Plus size={15} />
              Nouvelle entreprise
            </button>
          </div>
        </header>
        </div>

        <nav className="en-vues" aria-label="Vues du registre des entreprises">
          <button type="button" className="en-vue" aria-current={!vueAbonnements ? 'page' : undefined} disabled={abonnementEnCours} onClick={() => setParametres({})}>Entreprises</button>
          <button type="button" className="en-vue" aria-current={vueAbonnements ? 'page' : undefined} disabled={abonnementEnCours} onClick={() => ouvrirAbonnements()}>Abonnements et accès</button>
        </nav>
        {vueAbonnements ? <Abonnements entrepriseInitiale={parametres.get('entreprise') || ''} key={admin?.id || 'local'} onBusyChange={setAbonnementEnCours} adminId={admin?.id} /> : <>
        <div className="en-corps">
          <div className="en-colonne">
            {avis && (
              <p className="en-avis" role="status" data-ton={avis.ton}>
                {avis.ton === 'succes' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                <span>{avis.texte}</span>
              </p>
            )}
            {erreurChargement && (erreurChargement.type === 'compteurs' || entreprises.length > 0) && (
              <p className="en-avis" role="alert" data-ton="erreur">
                <AlertTriangle size={14} />
                <span>{erreurChargement.message}</span>
                <button type="button" className="en-bouton-creux" onClick={() => loadData({ dureeMin: 650 })}>
                  Réessayer
                </button>
              </p>
            )}

            <div className="en-outils">
              <div className="en-recherche">
                <Search size={16} />
                <input
                  type="text"
                  placeholder="Nom, code, secteur, email…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  aria-label="Rechercher une entreprise"
                />
                {searchTerm && (
                  <button
                    type="button"
                    className="en-effacer"
                    onClick={() => setSearchTerm('')}
                    aria-label="Effacer la recherche"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <div className="en-compteur">
                <strong>{erreurListeSansDonnees ? '—' : entreprisesFiltrees.length}</strong>
                <span>
                  {erreurListeSansDonnees
                    ? 'non disponible'
                    : `${searchTerm ? `sur ${entreprises.length} ` : ''}${entreprisesFiltrees.length > 1 ? 'entreprises' : 'entreprise'}`}
                </span>
              </div>
            </div>

            <div className="en-liste">
              {erreurListeSansDonnees ? (
                <div className="en-vide" role="alert">
                  <AlertTriangle size={36} color="var(--en-alerte)" />
                  <h3>Le registre n’a pas pu être chargé</h3>
                  <p>{erreurChargement.message}</p>
                  <button type="button" className="en-bouton" onClick={() => loadData({ dureeMin: 650 })}>
                    <RefreshCw size={14} />
                    Réessayer
                  </button>
                </div>
              ) : entreprisesFiltrees.length === 0 ? (
                <div className="en-vide">
                  <KorhogoBlasonSvg size={46} />
                  <h3>{searchTerm ? 'Aucune entreprise dans ce cadre' : 'Aucune entreprise pour l’instant'}</h3>
                  <p>
                    {searchTerm
                      ? 'Aucun nom, code, secteur ou email ne correspond à cette recherche.'
                      : 'Créez votre première entreprise : elle recevra son code, son préfixe de matricules et son pays fiscal.'}
                  </p>
                  {searchTerm ? (
                    <button type="button" className="en-bouton-creux" onClick={() => setSearchTerm('')}>
                      <X size={14} />
                      Effacer la recherche
                    </button>
                  ) : (
                    <button type="button" className="en-bouton" onClick={handleAdd}>
                      <Plus size={15} />
                      Créer une entreprise
                    </button>
                  )}
                </div>
              ) : (
                entreprisesFiltrees.map((entreprise) => (
                  <CarteEntreprise
                    key={entreprise.id}
                    entreprise={entreprise}
                    ouverte={expandedCard === entreprise.id}
                    peutSupprimer={admin?.role === 'super_admin'}
                    onBasculer={() =>
                      setExpandedCard(expandedCard === entreprise.id ? null : entreprise.id)
                    }
                    onAdmins={() => navigate(`/admins?enterprise=${entreprise.id}`)}
                    onModifier={() => handleEdit(entreprise)}
                    onAbonnement={() => ouvrirAbonnements(entreprise.id)}
                    onSupprimer={() => setShowDeleteConfirm(entreprise)}
                  />
                ))
              )}
            </div>
          </div>

          <aside className="en-colonne" aria-label="Chiffres du registre">
            <section className="en-panneau en-panneau--mesures">
              <h2 className="en-panneau-titre">
                <Zap size={12} />
                En résumé
              </h2>
              <div className="en-mesure">
                <span>Entreprises</span>
                <b>{erreurListeSansDonnees ? '—' : entreprises.length}</b>
              </div>
              <div className="en-mesure">
                <span>Employés</span>
                <b>{totalEmployes === null ? '—' : totalEmployes}</b>
              </div>
              <div className="en-mesure">
                <span>Pointages</span>
                <b>{totalPointages === null ? '—' : totalPointages}</b>
              </div>
            </section>

            <section className="en-panneau">
              <h2 className="en-panneau-titre">
                <Shield size={12} />
                Les licences
              </h2>
              {Object.entries(LICENCES).map(([cle, { label, detail }]) => (
                <div className="en-mesure" key={cle}>
                  <span>
                    {label} <em style={{ fontStyle: 'normal' }}>· {detail}</em>
                  </span>
                  <b style={{ fontSize: 13 }}>
                    {entreprises.filter((e) => (e.license_type || 'basic') === cle).length}
                  </b>
                </div>
              ))}
              <details className="en-note-pli">
                <summary>{totalModules} modules allumés</summary>
                <p>
                  Les modules cochés définissent les fonctionnalités activées dans la fiche. Pour les options
                  payantes, l’abonnement doit aussi les inclure. Les six groupes sont : le pointage, la sécurité, l’organisation, la paie, les alertes et les
                  rapports.
                </p>
              </details>
            </section>

            <section className="en-panneau">
              <h2 className="en-panneau-titre">
                <Globe size={12} />
                Le pays d’abord
              </h2>
              <p className="en-note">
                Une entreprise sans pays n’a ni barème ni cotisations : son impôt sort à zéro sans
                que rien ne le signale. Le pays choisi charge sa configuration fiscale dès
                l’enregistrement.
              </p>
              <details className="en-note-pli">
                <summary>Ce qui est chargé</summary>
                <p>
                  Les tranches d’impôt du référentiel et les cotisations sociales du pays. Une
                  configuration réglée à la main n’est jamais écrasée tant que le pays ne change
                  pas.
                </p>
              </details>
            </section>
          </aside>
        </div>
        </>}
      </div>

      {showDeleteConfirm && (
        <div className="en-voile" role="presentation" onClick={() => setShowDeleteConfirm(null)}>
          <div
            className="en-carton en-carton--etroit"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="en-confirme-titre"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="en-carton-tete">
              <AlertTriangle size={18} color="var(--en-alerte)" />
              <div>
                <h2 id="en-confirme-titre">Retirer cette entreprise ?</h2>
                <p>Elle quittera le registre, ses données restent.</p>
              </div>
              <button
                type="button"
                className="en-carton-fermer"
                onClick={() => setShowDeleteConfirm(null)}
                aria-label="Fermer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="en-carton-corps">
              <div className="en-confirmation">
                <Trash2 size={16} color="var(--en-alerte)" />
                <p>
                  <strong>{showDeleteConfirm.name}</strong>
                  <br />
                  {employesEntrepriseASupprimer === null ? (
                    <em>Le nombre d’employés n’a pas pu être vérifié. Actualisez le registre avant de retirer cette entreprise.</em>
                  ) : employesEntrepriseASupprimer > 0 ? (
                    <em>
                      {employesEntrepriseASupprimer} employé
                      {employesEntrepriseASupprimer > 1 ? 's' : ''} encore rattaché
                      {employesEntrepriseASupprimer > 1 ? 's' : ''} — la suppression est
                      impossible.
                    </em>
                  ) : (
                    <em>Cette action ne peut pas être annulée depuis cet écran.</em>
                  )}
                </p>
              </div>
            </div>

            <div className="en-carton-pied">
              <button
                type="button"
                className="en-bouton-creux"
                onClick={() => setShowDeleteConfirm(null)}
              >
                Garder
              </button>
              <button
                type="button"
                className="en-bouton-danger"
                onClick={() => handleDelete(showDeleteConfirm)}
                disabled={employesEntrepriseASupprimer === null || employesEntrepriseASupprimer > 0}
              >
                <Trash2 size={14} />
                Retirer du registre
              </button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div className="en-voile" role="presentation">
          <div
            className="en-carton"
            role="dialog"
            aria-modal="true"
            aria-labelledby="en-form-titre"
          >
            <div className="en-carton-tete">
              <KorhogoBlasonSvg size={34} />
              <div>
                <h2 id="en-form-titre">
                  {editingEntreprise ? 'Modifier l’entreprise' : 'Nouvelle entreprise'}
                </h2>
                <p>
                  {editingEntreprise
                    ? `Modification de ${editingEntreprise.name}`
                    : 'Nom, pays et licence suffisent pour commencer.'}
                </p>
              </div>
              <button
                type="button"
                className="en-carton-fermer"
                onClick={() => setShowModal(false)}
                aria-label="Fermer le formulaire"
              >
                <X size={15} />
              </button>
            </div>

            <div className="en-carton-corps">
              {avis && (
                <p className="en-avis" role="alert" data-ton={avis.ton}>
                  <AlertTriangle size={14} />
                  <span>{avis.texte}</span>
                </p>
              )}

              {/* — 1. L'identité — */}
              <fieldset className="en-section">
                <legend>
                  <Building2 size={11} />
                  L’identité
                </legend>

                <div className="en-champs">
                  <div className="en-logo-champ">
                    <button
                      type="button"
                      className="en-logo-cadre"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Choisir le logo de l’entreprise"
                    >
                      {logoPreview ? (
                        <img src={logoPreview} alt="" />
                      ) : (
                        <Camera size={22} color="var(--en-encre-faible)" />
                      )}
                    </button>
                    <div className="en-logo-legende">
                      <strong>Le logo</strong>
                      <span>
                        JPG, PNG ou WebP, 5 Mo maximum. Il s’affiche dans le cadre, à gauche du nom.
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="en-bouton-creux"
                          style={{ minHeight: 28, fontSize: 10.5, padding: '0 10px' }}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <Upload size={12} />
                          {logoPreview ? 'Remplacer' : 'Choisir'}
                        </button>
                        {logoPreview && (
                          <button
                            type="button"
                            className="en-bouton-danger"
                            style={{ minHeight: 28, fontSize: 10.5, padding: '0 10px' }}
                            onClick={handleRemoveLogo}
                          >
                            <X size={12} />
                            Retirer
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoSelect}
                      style={{ display: 'none' }}
                    />
                  </div>

                  <div className="en-champ en-champ--large">
                    <label className="en-etiquette" htmlFor="en-nom">
                      Nom de l’entreprise <em>*</em>
                    </label>
                    <input
                      id="en-nom"
                      type="text"
                      value={formData.name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      placeholder="Ex. : Pharmacie Blanche Gomes"
                    />
                  </div>

                  <div className="en-champ">
                    <label className="en-etiquette" htmlFor="en-secteur">
                      <Globe size={11} />
                      Secteur
                    </label>
                    <input
                      id="en-secteur"
                      type="text"
                      value={formData.sector}
                      onChange={(e) => setFormData({ ...formData, sector: e.target.value })}
                      placeholder="Ex. : Banque, BTP, santé"
                    />
                  </div>

                  <div className="en-champ">
                    <span className="en-etiquette">
                      <Palette size={11} />
                      Couleur du badge
                    </span>
                    <div className="en-couleur">
                      <input
                        type="color"
                        value={formData.primary_color}
                        onChange={(e) =>
                          setFormData({ ...formData, primary_color: e.target.value })
                        }
                        aria-label="Couleur du badge"
                      />
                      <code>{formData.primary_color}</code>
                      <i
                        aria-hidden="true"
                        style={{
                          background: `linear-gradient(135deg, ${formData.primary_color}, ${formData.primary_color}88)`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </fieldset>

              {/* — 2. Les coordonnées — */}
              <fieldset className="en-section">
                <legend>
                  <Phone size={11} />
                  Les coordonnées
                </legend>
                <div className="en-champs">
                  <div className="en-champ">
                    <label className="en-etiquette" htmlFor="en-email">
                      <Mail size={11} />
                      Email
                    </label>
                    <input
                      id="en-email"
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="contact@entreprise.bj"
                    />
                  </div>
                  <div className="en-champ">
                    <label className="en-etiquette" htmlFor="en-tel">
                      <Phone size={11} />
                      Téléphone
                    </label>
                    <input
                      id="en-tel"
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="+229 01 97 00 00 00"
                    />
                  </div>
                  <div className="en-champ en-champ--large">
                    <label className="en-etiquette" htmlFor="en-adresse">
                      <MapPin size={11} />
                      Adresse
                    </label>
                    <textarea
                      id="en-adresse"
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      placeholder="Rue, quartier, ville…"
                    />
                  </div>
                </div>
              </fieldset>

              {/* — 3. Le pays et les matricules — */}
              <fieldset className="en-section">
                <legend>
                  <Globe size={11} />
                  Le pays et les matricules
                </legend>
                <div className="en-champs">
                  <div className="en-champ">
                    <label className="en-etiquette" htmlFor="en-pays">
                      Pays (fiscalité et droit du travail) *
                    </label>
                    <select
                      id="en-pays"
                      required
                      value={formData.country_code}
                      onChange={(e) =>
                        setFormData({ ...formData, country_code: e.target.value })
                      }
                    >
                      {/*  ⚠️ AUCUN PAYS N'EST PROPOSÉ PAR DÉFAUT (round 148).
                       *  Le pays est la RACINE des règles légales : barème
                       *  fiscal, devise, majorations d'heures supplémentaires,
                       *  jours fériés, plafonds de durée du travail. Un pays
                       *  pré-sélectionné serait un pays non choisi — et une
                       *  entreprise camerounaise par accident. La base refuse
                       *  désormais `NULL` (migration 20261212090000). */}
                      <option value="">— Choisir un pays —</option>
                      {paysDisponibles.map((p) => (
                        <option key={p.country_code} value={p.country_code}>
                          {p.country_name || p.country_code}
                          {!p.default_tax_brackets || p.default_tax_brackets.length === 0
                            ? ' — sans barème'
                            : ''}
                        </option>
                      ))}
                    </select>
                    {/* ══════════════════════════════════════════════════
                        🔀 LE PAYS CHANGE — À L'ADMIN DE DIRE QUOI FAIRE
                        Option B, décision du fondateur du 24/10/2026.
                        On affiche les DEUX modèles. On ne choisit jamais.
                        ══════════════════════════════════════════════════ */}
                    {changementPays && couture?.aConfiguration && (
                      <div
                        className="en-choix-modele"
                        role="group"
                        aria-label="Modèle fiscal du nouveau pays"
                        style={{
                          marginTop: '0.75rem',
                          padding: '0.85rem',
                          border: '1px solid var(--en-trait)',
                          borderRadius: '10px',
                          background: 'var(--en-fond-doux, transparent)',
                        }}
                      >
                        <strong style={{ display: 'block', marginBottom: '.35rem' }}>
                          Cette entreprise change de pays. Que faire de son modèle fiscal ?
                        </strong>
                        <p className="en-aide" style={{ marginTop: 0 }}>
                          Elle a aujourd’hui <b>{couture.cotisations} cotisation(s)</b> et{' '}
                          <b>{couture.baremes} barème(s)</b>. Rien n’est enregistré tant que
                          vous n’avez pas choisi.
                        </p>

                        <label style={{ display: 'block', margin: '.5rem 0', cursor: 'pointer' }}>
                          <input
                            type="radio"
                            name="choix-modele"
                            value="nouveau"
                            checked={choixModele === 'nouveau'}
                            onChange={() => setChoixModele('nouveau')}
                          />{' '}
                          <b>Appliquer le modèle du nouveau pays</b>
                          <span className="en-aide" style={{ display: 'block', marginLeft: '1.4rem' }}>
                            Le modèle actuel est remplacé par celui de{' '}
                            {paysChoisi?.country_name || formData.country_code}.
                            Les lignes que vous avez personnalisées sont conservées.
                          </span>
                        </label>

                        <label style={{ display: 'block', margin: '.5rem 0', cursor: 'pointer' }}>
                          <input
                            type="radio"
                            name="choix-modele"
                            value="garder"
                            checked={choixModele === 'garder'}
                            onChange={() => setChoixModele('garder')}
                          />{' '}
                          <b>Conserver le modèle actuel</b>
                          <span className="en-aide" style={{ display: 'block', marginLeft: '1.4rem' }}>
                            Recommandé seulement si cette entreprise relève encore de la
                            fiscalité précédente. Sinon, des cotisations étrangères
                            subsisteront — par exemple la redevance audiovisuelle
                            camerounaise sur une entreprise sénégalaise.
                          </span>
                        </label>
                      </div>
                    )}

                    {formData.country_code ? (
                      <span className="en-aide" data-ton={sansBareme ? 'alerte' : undefined}>
                        {sansBareme
                          ? 'Ce pays n’a pas de barème d’impôt : les salariés paieraient zéro impôt jusqu’à ce qu’on le renseigne.'
                          : 'Son barème et ses cotisations seront chargés automatiquement à l’enregistrement.'}
                      </span>
                    ) : (
                      <span className="en-aide" data-ton="alerte">
                        Sans pays, l’impôt de cette entreprise ne sera pas calculé.
                      </span>
                    )}
                  </div>

                  <div className="en-champ">
                    <label className="en-etiquette" htmlFor="en-prefixe">
                      <Hash size={11} />
                      Préfixe des matricules
                    </label>
                    <input
                      id="en-prefixe"
                      type="text"
                      value={formData.matricule_prefix}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          matricule_prefix: e.target.value.toUpperCase().slice(0, 5),
                        })
                      }
                      placeholder="Ex. : PBG"
                      maxLength={5}
                    />
                    <span className="en-aide">
                      Format : {formData.matricule_prefix || 'XXX'}-0001,{' '}
                      {formData.matricule_prefix || 'XXX'}-0002…
                    </span>
                  </div>

                  {editingEntreprise && (
                    <div className="en-champ en-champ--large">
                      <label className="en-etiquette" htmlFor="en-code">
                        Code de l’entreprise
                      </label>
                      <input id="en-code" type="text" value={formData.code} disabled />
                      <span className="en-aide">
                        Le code est attribué à la création et ne change plus : il sert de clé aux
                        badges et aux imports.
                      </span>
                    </div>
                  )}
                </div>
              </fieldset>

              {/* — 4. La fermeture automatique — */}
              <fieldset className="en-section">
                <legend>
                  <Timer size={11} />
                  La fermeture automatique
                </legend>

                <div className="en-interrupteur-ligne">
                  <span className="en-interrupteur-texte">
                    <strong>Fermer les pointages à l’heure dite</strong>
                    <span>
                      Une journée oubliée n’est plus comptée en heures supplémentaires.
                    </span>
                  </span>
                  <label className="en-interrupteur">
                    <input
                      type="checkbox"
                      checked={formData.auto_close_enabled}
                      onChange={(e) =>
                        setFormData({ ...formData, auto_close_enabled: e.target.checked })
                      }
                      aria-label="Fermer les pointages à l’heure dite"
                    />
                    <span className="en-piste" />
                  </label>
                </div>

                <div className="en-champs" style={{ marginTop: 10 }}>
                  <div className="en-champ">
                    <label className="en-etiquette" htmlFor="en-heure">
                      <Clock size={11} />
                      Heure de fermeture
                    </label>
                    <input
                      id="en-heure"
                      type="time"
                      value={formData.auto_close_time}
                      onChange={(e) =>
                        setFormData({ ...formData, auto_close_time: e.target.value })
                      }
                      disabled={!formData.auto_close_enabled}
                    />
                  </div>
                  <div className="en-champ">
                    <label className="en-etiquette" htmlFor="en-tolerance">
                      <Timer size={11} />
                      Tolérance (minutes)
                    </label>
                    <input
                      id="en-tolerance"
                      type="number"
                      min="0"
                      max="300"
                      value={formData.auto_close_grace_minutes}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          auto_close_grace_minutes: e.target.value,
                        })
                      }
                      placeholder="0"
                      disabled={!formData.auto_close_enabled}
                    />
                  </div>
                  <div className="en-champ en-champ--large">
                    <span className="en-aide">
                      {formData.auto_close_enabled
                        ? `Fermeture à ${formData.auto_close_time || '23:59'}${
                            Number(formData.auto_close_grace_minutes || 0) > 0
                              ? `, avec ${formData.auto_close_grace_minutes} min de tolérance`
                              : ''
                          }.`
                        : 'La fermeture automatique est désactivée pour cette entreprise.'}
                    </span>
                  </div>
                </div>
              </fieldset>

              {/* — 5. La licence et les modules — */}
              <fieldset className="en-section">
                <legend>
                  <Shield size={11} />
                  La licence et les modules
                </legend>

                <div className="en-champs">
                  <div className="en-champ en-champ--large">
                    <label className="en-etiquette" htmlFor="en-licence">
                      <CreditCard size={11} />
                      Type de licence
                    </label>
                    <select
                      id="en-licence"
                      value={formData.license_type}
                      onChange={(e) =>
                        setFormData({ ...formData, license_type: e.target.value })
                      }
                    >
                      <option value="basic">Basic — gratuit</option>
                      <option value="premium">Premium — abonnement</option>
                      <option value="enterprise">Enterprise — sur mesure</option>
                    </select>
                  </div>
                </div>

                {GROUPES.map((groupe) => {
                  const modules = MODULES.filter((m) => m.groupe === groupe)
                  const allumes = modules.filter((m) => formData[m.key]).length
                  return (
                    <Fragment key={groupe}>
                      <div className="en-sceaux-groupe">
                        <span>{groupe}</span>
                        <b>
                          {allumes} sur {modules.length}
                        </b>
                      </div>
                      <div className="en-sceaux">
                        {modules.map((mod) => {
                          const Icone = mod.icon
                          return (
                            <label className="en-sceau" key={mod.key}>
                              <input
                                type="checkbox"
                                checked={Boolean(formData[mod.key])}
                                onChange={(e) =>
                                  setFormData({ ...formData, [mod.key]: e.target.checked })
                                }
                              />
                              <span className="en-sceau-pastille" aria-hidden="true">
                                <Check size={11} strokeWidth={3.4} />
                              </span>
                              <span className="en-sceau-texte">
                                <b>
                                  <Icone size={10} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                                  {mod.name}
                                </b>
                                <span>{mod.desc}</span>
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    </Fragment>
                  )
                })}
              </fieldset>
            </div>

            <div className="en-carton-pied">
              <button type="button" className="en-bouton-creux" onClick={() => setShowModal(false)}>
                Annuler
              </button>
              <button type="button" className="en-bouton" onClick={handleSave} disabled={uploading}>
                <Save size={14} />
                {uploading
                  ? 'Envoi du logo…'
                  : editingEntreprise
                    ? 'Enregistrer'
                    : 'Créer l’entreprise'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
    </CoqueAdmin>
  )
}

// ── Une carte : un cadre peint sur la toile ────────────────
function CarteEntreprise({ entreprise, ouverte, peutSupprimer, onBasculer, onAdmins, onModifier, onAbonnement, onSupprimer }) {
  const licence = LICENCES[entreprise.license_type] || LICENCES.basic
  const actifs = modulesActifs(entreprise)

  return (
    <article className="en-carte" data-ouvert={ouverte ? 'oui' : 'non'}>
      <div className="en-carte-tete">
        <div className="en-logo">
          {entreprise.logo_url ? (
            <img src={entreprise.logo_url} alt="" />
          ) : (
            <Building2 size={20} color={entreprise.primary_color || 'var(--en-terre)'} />
          )}
        </div>

        <div className="en-infos">
          <div className="en-nom-ligne">
            <span className="en-nom">{entreprise.name}</span>
            <span className="en-licence" data-licence={entreprise.license_type || 'basic'}>
              {licence.label}
            </span>
          </div>

          <div className="en-meta">
            {entreprise.sector && (
              <span>
                <Globe size={10} />
                {entreprise.sector}
              </span>
            )}
            <span>
              <Hash size={10} />
              <strong>{entreprise.code}</strong>
            </span>
            <span>
              <Hash size={10} />
              {entreprise.matricule_prefix || '—'}
            </span>
            {entreprise.email && (
              <span>
                <Mail size={10} />
                {entreprise.email}
              </span>
            )}
          </div>

          <span className="en-modules-pastille" data-vide={actifs === 0 ? 'oui' : 'non'}>
            <Zap size={10} />
            {actifs > 0
              ? `${actifs} module${actifs > 1 ? 's' : ''} allumé${actifs > 1 ? 's' : ''}`
              : 'Aucun module'}
          </span>
        </div>

        <div className="en-chiffres">
          <div className="en-chiffre">
            <b>{compteurRelation(entreprise, 'employees') ?? '—'}</b>
            <span>empl.</span>
          </div>
          <div className="en-chiffre">
            <b>{compteurRelation(entreprise, 'attendances') ?? '—'}</b>
            <span>point.</span>
          </div>
        </div>

        <div className="en-actions">
          <button
            type="button"
            className="en-action"
            data-actif={ouverte ? 'oui' : 'non'}
            onClick={onBasculer}
            title={ouverte ? 'Replier la fiche' : 'Déplier la fiche'}
            aria-expanded={ouverte}
            aria-label={ouverte ? `Replier ${entreprise.name}` : `Déplier ${entreprise.name}`}
          >
            {ouverte ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          <button
            type="button"
            className="en-action"
            onClick={onAdmins}
            title="Voir les administrateurs"
            aria-label={`Voir les administrateurs de ${entreprise.name}`}
          >
            <Shield size={14} />
          </button>
          <button
            type="button"
            className="en-action"
            onClick={onModifier}
            title="Modifier la fiche"
            aria-label={`Modifier ${entreprise.name}`}
          >
            <Edit size={14} />
          </button>
          {peutSupprimer && (
            <button
              type="button"
              className="en-action"
              data-ton="danger"
              onClick={onSupprimer}
              title="Retirer du registre"
              aria-label={`Retirer ${entreprise.name} du registre`}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {ouverte && (
        <div className="en-detail">
          <div className="en-detail-grille">
            <div>
              <h4 className="en-bloc-titre">
                <Mail size={11} />
                Contact
              </h4>
              <div className="en-duo">
                <span>Email</span>
                <span>{entreprise.email || '—'}</span>
              </div>
              <div className="en-duo">
                <span>Téléphone</span>
                <span>{entreprise.phone || '—'}</span>
              </div>
              <div className="en-duo">
                <span>Adresse</span>
                <span>{entreprise.address || '—'}</span>
              </div>
            </div>

            <div>
              <h4 className="en-bloc-titre">
                <Timer size={11} />
                Fermeture auto.
              </h4>
              <div className="en-duo">
                <span>État</span>
                <span>{entreprise.auto_close_enabled ? 'Activée' : 'Désactivée'}</span>
              </div>
              <div className="en-duo">
                <span>Heure</span>
                <span>{entreprise.auto_close_time || '23:59'}</span>
              </div>
              <div className="en-duo">
                <span>Tolérance</span>
                <span>{tolerance(entreprise.auto_close_grace_minutes)}</span>
              </div>
              <div className="en-duo">
                <span>Pays fiscal</span>
                <span>{entreprise.country_code || '—'}</span>
              </div>
            </div>

            <div>
              <h4 className="en-bloc-titre">
                <Zap size={11} />
                Modules
              </h4>
              <div className="en-modules-liste">
                {MODULES.map((mod) => (
                  <span
                    className="en-module-etat"
                    key={mod.key}
                    data-actif={entreprise[mod.key] ? 'oui' : 'non'}
                  >
                    {entreprise[mod.key] ? (
                      <CheckCircle2 size={11} color="var(--en-ok)" />
                    ) : (
                      <XCircle size={11} color="var(--en-encre-faible)" />
                    )}
                    {mod.name}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <button type="button" className="en-bouton-creux en-abonnement-lien" onClick={onAbonnement}>
            <CreditCard size={14} /> Abonnement et accès
          </button>
          <div className="en-teinte">
            <span>Couleur du badge</span>
            <i style={{ background: entreprise.primary_color || '#D4AF37' }} />
            <code>{entreprise.primary_color || '#D4AF37'}</code>
          </div>
        </div>
      )}
    </article>
  )
}
