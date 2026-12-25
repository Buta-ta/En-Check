import { rejoindreListeMessager } from '../utils/messageMessager'
import useVoyantCloche from '../hooks/useVoyantCloche'
import PageCulturalBand from '../components/PageCulturalBand'
import PlanningPayslipBadge from '../components/PlanningPayslipBadge'
import PayslipIndicatorStatus from '../components/PayslipIndicatorStatus'
import useEmployeePayslipIndicators from '../hooks/useEmployeePayslipIndicators'
import useProtectionsPlanningPaie from '../hooks/useProtectionsPlanningPaie'
import PlanningProtectionBadge from '../components/PlanningProtectionBadge'
// ═══════════════════════════════════════════════════════════
// 📊 PAGE POINTAGES AFROFUTURISTE V3
// + ALERTES INTELLIGENTES + STATS ENRICHIES + RECHERCHE
// + TRI + SESSIONS MULTIPLES + GROUPEMENT PAR STATUT
// + PARTAGE WHATSAPP + NOM ADMIN (pas UUID)
// ═══════════════════════════════════════════════════════════
import { useState, useEffect, useMemo, useReducer, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import CurrencyService from '../services/currencyService'
import { tauxHoraireDepuisSalaire } from '../services/estimationBrut'
import { useNavigate, useSearchParams } from 'react-router-dom'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { estSessionOuverteARegulariser } from '../utils/staleOpenAttendance'
import { fusionnerEntreprisesNavigationAdmin } from '../services/navigationAdminModules'
import PageHeader from '../components/PageHeader'
import {
  Footprints, Calendar, Building2, Download, Users, Clock,
  UserCheck, UserX, LogIn, LogOut, ChevronLeft, ChevronRight,
  Trash2, AlertTriangle, X, Camera, Eye, Activity, ArrowRight,
  Edit, Lock, Sparkles, ShieldCheck, CheckCircle2, Ban, Timer,
  TrendingUp, MapPin, ScanFace, Search, ArrowUpDown, ChevronDown,
  ChevronUp, WifiOff, RefreshCw, Shield, Zap, BarChart3,
  AlertCircle, Info, Filter, Share2, MessageCircle, Send,
  Smartphone, Copy, Check, Upload, Radio, CalendarDays
} from 'lucide-react'
import toast from 'react-hot-toast'
import {
  etiquetteEstimation,
  estEstimationAStatuer, estEstimationEcartee,
  estJourneeOubliBadge,
  estIdentifiantDeBase, formatConfianceEstimation,
  chargerSeuilsPointage,
} from '../services/seuilsPointage'
import {
  formaterHeureLocale,
  formaterHeureLocaleShort,
  calculerDureeSecondes,
  formaterDureeComplete,
  minutesDepuisMinuit,
  jourLocal,
  heureLocaleVersUTC,
  getHeuresMinutesLocales,
} from '../utils/timezoneUtils'

import ModifierPointage from '../components/ModifierPointage'
import useDirectPointages from '../hooks/useDirectPointages'
import {
  PERIODE_SONDAGE_MS, aChange, doitSonder, presenterEtat,
} from '../utils/directPointages'
import AnalysePointage from '../components/AnalysePointage'
import { enrichirPropositions } from '../services/propositionsPointage'
// import des pointages depuis une clé USB (fichier de pointeuse)
import ImporterPointages from '../components/ImporterPointages'
// la photo de pointage vient d'un bucket privé : cette pièce
// signe son adresse au moment de l'affichage (les lignes gardent leur photo_url :
// c'est elle que lit la suppression de photo juste en dessous).
import PhotoSignee from '../components/PhotoSignee'
import FeatureService, { FEATURES } from '../services/featureService'
import { chargerDureeTravailPeriode } from '../services/chargerDureeTravailPeriode'
import { ageAuJour, analyserProtectionMineurs, reglesProtectionMineurs } from '../services/protectionMineurs'
import { analyserTravailNuit } from '../services/travailNuit'
import { appliquerExceptionHoraireAuPlanning, chargerExceptionsHoraireDatees } from '../services/exceptionsHoraireDatees'
import HolidayService from '../services/holidayService'
import { fichePays } from '../data/pays'
import { analyserEcartPlanningPointage } from '../services/ecartPlanningPointage'
import { resoudrePointagesJournee } from '../services/hoursCalculator'
import { chargerBadgesTransition, chargerLecturesPointagesTransition, chargerPausesPointagesTransition, calculerPointagesTransition, pausesAfficheesDesPairesVersionnees } from '../components/planning/preparation/pointagesTransition'
import { horairePointagesTransition } from '../components/planning/preparation/horairePointagesTransition'
import { horairePointagesExceptionDatee } from '../components/planning/preparation/horairePointagesExceptionDatee'
import {
  construirePauses,
  estPauseReelleEffectuee,
  estPointageEnRetard,
  estPresumeeValidee,
  estServiceDeNuit,
  formaterTempsPauseEnDirect,
  fusionnerPausesEmploye,
  pausesVisiblesDansPointages,
} from '../services/pausesService'
import { useTheme } from '../contexts/ThemeContext'
import ExaminerEstimationModal from '../components/ExaminerEstimationModal'
import FicheEmployeModal from '../components/FicheEmployeModal'
import PointagesLoadingScreen from '../components/PointagesLoadingScreen'

function decalageDateIso(dateStr, jours) {
  const date = new Date(`${dateStr}T00:00:00Z`)
  if (!Number.isFinite(date.getTime())) return null
  date.setUTCDate(date.getUTCDate() + jours)
  return date.toISOString().slice(0, 10)
}

import {
  PointagesAnalyticsCharts,
  PointagesCulturalHero,
  PointagesExecutiveKpis,
  PointagesLivePulseRibbon,
  PointagesPassportGrid,
  PointagesSlideOverDrawer,
} from '../components/PointagesAfroTechSections'

// ═══════════════════════════════════════════════════════════
// 🔧 REDUCER POUR GÉRER LES ÉTATS COMPLEXES
// ═══════════════════════════════════════════════════════════
const initialState = {
  pointages: [],
  entreprises: [],
  conflicts: [],
  adminsMap: {}, // Map UUID -> {first_name, last_name}
  loading: true,
  error: null,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  lastSync: null,

  // Modals
  showDeleteModal: false,
  itemToDelete: null,
  deleteConfirmText: '',
  showModifierModal: false,
  pointageToModify: null,
  showUpgradeModal: false,
  upgradeFeatureName: '',
  showPhotoModal: false,
  selectedPhoto: null,
  showDeletePhotoModal: false,
  photoToDelete: null,
  showConflictModal: false,
  selectedConflict: null,
  conflictNote: '',
  resolvingConflict: false,
  showAlertsPanel: false,
  showShareModal: false,
  shareData: null,
  expandedCards: {},
  expandedGroups: { present: true, conflit_absence_pointage: true, en_conge: false, jour_ferie: false, absent: false },
}

function reducer(state, action) {
  switch (action.type) {
    case 'SET_POINTAGES':
      return { ...state, pointages: action.payload, cleLectureTransition: action.cleTransition ?? null, loading: false, error: null, lastSync: new Date() }
    case 'SET_ENTREPRISES':
      return { ...state, entreprises: action.payload }
    case 'SET_CONFLICTS':
      return { ...state, conflicts: action.payload }
    case 'SET_ADMINS_MAP':
      return { ...state, adminsMap: action.payload }
    case 'SET_LOADING':
      return { ...state, loading: action.payload, error: action.effacerErreur ? null : state.error }
    case 'SET_ERROR':
      return { ...state, error: action.payload, cleErreurTransition: action.cleTransition ?? null, loading: false }
    case 'SET_ONLINE':
      return { ...state, isOnline: action.payload }
    case 'OPEN_DELETE_MODAL':
      return { ...state, showDeleteModal: true, itemToDelete: action.payload, deleteConfirmText: '' }
    case 'CLOSE_DELETE_MODAL':
      return { ...state, showDeleteModal: false, itemToDelete: null, deleteConfirmText: '' }
    case 'SET_DELETE_CONFIRM_TEXT':
      return { ...state, deleteConfirmText: action.payload }
    case 'OPEN_MODIFIER_MODAL':
      return { ...state, showModifierModal: true, pointageToModify: action.payload }
    case 'CLOSE_MODIFIER_MODAL':
      return { ...state, showModifierModal: false, pointageToModify: null }
    case 'OPEN_UPGRADE_MODAL':
      return { ...state, showUpgradeModal: true, upgradeFeatureName: action.payload }
    case 'CLOSE_UPGRADE_MODAL':
      return { ...state, showUpgradeModal: false, upgradeFeatureName: '' }
    case 'OPEN_PHOTO_MODAL':
      return { ...state, showPhotoModal: true, selectedPhoto: action.payload }
    case 'CLOSE_PHOTO_MODAL':
      return { ...state, showPhotoModal: false, selectedPhoto: null }
    case 'OPEN_DELETE_PHOTO_MODAL':
      return { ...state, showDeletePhotoModal: true, photoToDelete: action.payload }
    case 'CLOSE_DELETE_PHOTO_MODAL':
      return { ...state, showDeletePhotoModal: false, photoToDelete: null }
    case 'OPEN_CONFLICT_MODAL':
      return { ...state, showConflictModal: true, selectedConflict: action.payload, conflictNote: '' }
    case 'CLOSE_CONFLICT_MODAL':
      return { ...state, showConflictModal: false, selectedConflict: null, conflictNote: '' }
    case 'SET_CONFLICT_NOTE':
      return { ...state, conflictNote: action.payload }
    case 'SET_RESOLVING_CONFLICT':
      return { ...state, resolvingConflict: action.payload }
    case 'TOGGLE_ALERTS_PANEL':
      return { ...state, showAlertsPanel: !state.showAlertsPanel }
    case 'OPEN_SHARE_MODAL':
      return { ...state, showShareModal: true, shareData: action.payload }
    case 'CLOSE_SHARE_MODAL':
      return { ...state, showShareModal: false, shareData: null }
    case 'TOGGLE_CARD_EXPANDED':
      return {
        ...state,
        expandedCards: {
          ...state.expandedCards,
          [action.payload]: !state.expandedCards[action.payload]
        }
      }
    case 'TOGGLE_GROUP_EXPANDED':
      return {
        ...state,
        expandedGroups: {
          ...state.expandedGroups,
          [action.payload]: !state.expandedGroups[action.payload]
        }
      }
    default:
      return state
  }
}

// TRADUIRE LA RAISON QUE LE SERVEUR A ÉCRITE.
//    `suspect_reason` est un code, pas une phrase : plusieurs raisons peuvent
//    être empilées, séparées par « | ». On les rend lisibles pour un gérant,
//    et on garde le code brut en dernier recours plutôt que d'inventer.
function raisonSuspect(raison) {
  if (!raison) return 'raison non précisée'

  const lisible = String(raison)
    .split('|')
    .map(brut => brut.trim())
    .filter(Boolean)
    .map(morceau => {
      if (morceau.startsWith('pointage_rapproche:rattrapage')) {
        return 'deux pointages rapprochés (relevé après coup)'
      }
      const proche = morceau.match(/^pointage_rapproche:(\d+)_secondes?$/)
      if (proche) {
        return `pointage à ${proche[1]} s du précédent`
      }
      const horloge = morceau.match(/^horloge_decalee:(-?\d+)_secondes?$/)
      if (horloge) {
        return `horloge du poste décalée de ${Math.abs(Number(horloge[1]))} s`
      }
      const horsFenetre = morceau.match(/^hors_fenetre:(\d+)_secondes?$/)
      if (horsFenetre) {
        return `pointage hors de la fenêtre autorisée (${Math.round(Number(horsFenetre[1]) / 3600)} h)`
      }
      return morceau.replace(/_/g, ' ')
    })

  return lisible.join(' · ')
}

// Vrai si la raison empilée contient une tentative de pointage antidaté :
// c'est plus grave qu'un simple décalage d'horloge.
function raisonGrave(raison) {
  const s = String(raison || '')
  return s.includes('hors_fenetre') || s.includes('delai_incoherent')
    || s.includes('delai_au_dela')
}


// ═══════════════════════════════════════════════════════════
// 🔍 DÉTECTION D'ANOMALIES
// ═══════════════════════════════════════════════════════════
function detectAnomalies(pointages) {
  const anomalies = []

  pointages.forEach(p => {
    const empName = `${p.employee.first_name} ${p.employee.last_name}`
    const empId = p.employee.id

    if (p.lastOut?.is_auto_closed) {
      //  QUATRE états, quatre messages — et ils ne veulent pas dire la même
      //  chose côté argent (arbitrage n°3 : « ÉCARTÉE » ≠ « REMPLACÉE ») :
      //    · présumée EN ATTENTE  → rien n'est payé, il faut trancher ;
      //    · présumée VALIDÉE     → payé, sur décision humaine ;
      //    · REMPLACÉE            → l'employé a fini par badger : l'estimation est
      //      conservée pour mesurer l'erreur, mais ce n'est plus elle qui compte ;
      //    · ÉCARTÉE              → l'admin a jugé l'heure fausse : jamais payée,
      //      jamais comptée, et on ne redemande pas une décision.
      const validee = !!p.lastOut.estimation_validee_le
      const remplacee = !!p.lastOut.estimation_remplacee_le
      const ecartee = estEstimationEcartee(p.lastOut)
      const niveau = p.lastOut.estimation_niveau
      anomalies.push({
        type: 'auto_closed',
        severity: (remplacee || validee || ecartee) ? 'info' : 'warning',
        icon: ecartee ? '🚫' : (remplacee ? '✅' : validee ? '✅' : '⏳'),
        employee: empName, employeeId: empId,
        message: ecartee
          ? `Sortie présumée écartée`
          : remplacee
            ? `Sortie réelle récupérée`
            : validee
              ? `Sortie présumée validée`
              : `Sortie présumée — à valider`,
        detail: ecartee
          ? `Estimation du ${formaterHeureLocale(p.lastOut.check_time)} écartée par l'admin — non payée, non comptée (conservée pour l'audit)`
          : remplacee
            ? `Estimation du ${formaterHeureLocale(p.lastOut.check_time)} remplacée par un vrai badge (conservée pour l'audit)`
            : `Fermée à ${formaterHeureLocale(p.lastOut.check_time)}${niveau ? ` · Niveau ${niveau}` : ''}` +
              (validee ? ' · comptée dans la paie' : ' · NON comptée dans la paie'),
      })
    } else if (p.estimationEcartee) {
      //  L'estimation écartée n'est plus la sortie de la journée (elle ne
      //  compte plus) — mais l'admin doit VOIR qu'il y a eu une décision.
      anomalies.push({
        type: 'estimation_ecartee',
        severity: 'info',
        icon: '🚫',
        employee: empName, employeeId: empId,
        message: `Sortie présumée écartée`,
        detail: `Estimation du ${formaterHeureLocale(p.estimationEcartee.heure)} écartée — journée non fermée, non payée`,
      })
    }

    if (p.firstIn) {
      const inHour = getHeuresMinutesLocales(p.firstIn.check_time).heures
      if (inHour < 5) {
        anomalies.push({
          type: 'early_arrival', severity: 'info', icon: '🌅',
          employee: empName, employeeId: empId,
          message: `Arrivée très matinale`,
          detail: `Pointage à ${formaterHeureLocale(p.firstIn.check_time)}`
        })
      }
    }

    if (p.lastOut && !p.lastOut.is_auto_closed) {
      const outHour = getHeuresMinutesLocales(p.lastOut.check_time).heures
      if (outHour >= 23 || outHour < 2) {
        anomalies.push({
          type: 'late_departure', severity: 'info', icon: '🌙',
          employee: empName, employeeId: empId,
          message: `Départ très tardif`,
          detail: `Sortie à ${formaterHeureLocale(p.lastOut.check_time)}`
        })
      }
    }

    if (p.totalSecondes > 12 * 3600) {
      anomalies.push({
        type: 'long_shift', severity: 'warning', icon: '⏰',
        employee: empName, employeeId: empId,
        message: `Shift anormalement long`,
        detail: `${formaterDureeComplete(p.totalSecondes)} travaillées`
      })
    }

    if (p.status === 'present' && p.totalSecondes > 0 && p.totalSecondes < 2 * 3600) {
      anomalies.push({
        type: 'short_shift', severity: 'info', icon: '⚡',
        employee: empName, employeeId: empId,
        message: `Shift très court`,
        detail: `Seulement ${formaterDureeComplete(p.totalSecondes)}`
      })
    }

    if (p.firstIn?.is_within_zone === false) {
      anomalies.push({
        type: 'out_of_zone', severity: 'critical', icon: '📍',
        employee: empName, employeeId: empId,
        message: `Pointage hors zone`,
        detail: p.firstIn.distance_meters
          ? `À ${p.firstIn.distance_meters < 1000 ? Math.round(p.firstIn.distance_meters) + 'm' : (p.firstIn.distance_meters / 1000).toFixed(1) + 'km'} du site`
          : 'Distance inconnue'
      })
    }

    if (p.firstIn?.gps_accuracy && p.firstIn.gps_accuracy > 100) {
      anomalies.push({
        type: 'gps_imprecise', severity: 'info', icon: '📡',
        employee: empName, employeeId: empId,
        message: `Position GPS imprécise`,
        detail: `Précision : ${Math.round(p.firstIn.gps_accuracy)}m`
      })
    }

    if (p.firstIn?.liveness_passed === false) {
      anomalies.push({
        type: 'liveness_failed', severity: 'critical', icon: '🚨',
        employee: empName, employeeId: empId,
        message: `Échec anti-spoofing`,
        detail: `Liveness non validé`
      })
    }

    if (p.firstIn?.face_score && p.firstIn.face_score < 0.7) {
      anomalies.push({
        type: 'low_face_score', severity: 'warning', icon: '👤',
        employee: empName, employeeId: empId,
        message: `Score facial faible`,
        detail: `Confiance : ${(p.firstIn.face_score * 100).toFixed(0)}%`
      })
    }

    if (p.firstIn?.face_attempts && p.firstIn.face_attempts > 3) {
      anomalies.push({
        type: 'multiple_attempts', severity: 'warning', icon: '🔄',
        employee: empName, employeeId: empId,
        message: `Tentatives multiples`,
        detail: `${p.firstIn.face_attempts} tentatives`
      })
    }

    const modifie = p.attendances.find(x => x.modifie_le)
    if (modifie) {
      anomalies.push({
        type: 'modified', severity: 'info', icon: '✏️',
        employee: empName, employeeId: empId,
        message: `Pointage modifié`,
        //  La carte dit ce qu'elle sait de source sûre : la date du geste, inscrite
        //  sur le pointage par le serveur au moment de la correction. Le nom de la
        //  personne et le motif sont dans le journal des pointages de la journée.
        detail: modifie.modifie_le
          ? `Correction faite le ${new Date(modifie.modifie_le).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} — le journal de la journée dit par qui et pourquoi`
          : `Modification manuelle effectuée`
      })
    }

    const atts = p.attendances
    for (let i = 1; i < atts.length; i++) {
      if (atts[i].check_type === atts[i - 1].check_type) {
        anomalies.push({
          type: 'consecutive_same', severity: 'warning', icon: '🔁',
          employee: empName, employeeId: empId,
          message: `Double ${atts[i].check_type.toUpperCase()} consécutif`,
          detail: `${formaterHeureLocale(atts[i - 1].check_time)} puis ${formaterHeureLocale(atts[i].check_time)}`
        })
        break
      }
    }

    // deux pointages à quelques secondes d'intervalle, même de
    //    types DIFFÉRENTS : une entrée suivie d'une sortie 9 secondes plus tard.
    //    La règle ci-dessus ne voit que deux fois le MÊME type — ce cas-là était
    //    donc totalement invisible (il est dans la production du 25/09).
    //    C'est presque toujours un geste double sur la tablette : le premier
    //    pointage part avec le type que l'application proposait, l'employé
    //    recommence, et c'est le second qui est juste. Sans signal, la journée
    //    garde une session fantôme de quelques secondes — ou reste ouverte si
    //    l'employé est parti après le premier geste.
    //   Seuil : 60 secondes, le MÊME que côté base.
    for (let i = 1; i < atts.length; i++) {
      const ecartSecondes = Math.abs(
        (new Date(atts[i].check_time) - new Date(atts[i - 1].check_time)) / 1000
      )
      if (ecartSecondes < 60) {
        anomalies.push({
          type: 'close_punches', severity: 'warning', icon: '⏱️',
          employee: empName, employeeId: empId,
          message: `Deux pointages à ${Math.round(ecartSecondes)} s d'intervalle`,
          detail: `${formaterHeureLocale(atts[i - 1].check_time)} puis ${formaterHeureLocale(atts[i].check_time)} — à vérifier`
        })
        break
      }
    }

    // CE QUE LE SERVEUR A DÉJÀ SIGNALÉ LUI-MÊME.
    //    Jusqu'ici, toutes les alertes visibles ici étaient RECALCULÉES par le
    //    navigateur : elles ne voyaient donc rien en dehors de la journée
    //    affichée, et ignoraient ce que la base sait déjà. Or le serveur pose
    //    lui-même un drapeau (`suspect` + `suspect_reason`) depuis la 09 —
    //    horloge du poste décalée, pointage antidaté — et depuis la 20 : deux
    //    pointages à moins de 60 secondes d'intervalle. Ce drapeau n'était lu
    //    par AUCUN écran. Le voici, traduit en clair.
    const signales = atts.filter(a => a.suspect === true)
    if (signales.length > 0) {
      const dernier = signales.reduce((plusRecent, a) =>
        new Date(a.check_time) > new Date(plusRecent.check_time) ? a : plusRecent
      )
      anomalies.push({
        type: 'server_flagged',
        severity: signales.some(a => raisonGrave(a.suspect_reason))
          ? 'critical' : 'warning',
        icon: '🚩',
        employee: empName, employeeId: empId,
        message: signales.length > 1
          ? `${signales.length} pointages signalés par le serveur`
          : 'Pointage signalé par le serveur',
        detail: `${formaterHeureLocale(dernier.check_time)} — ${raisonSuspect(dernier.suspect_reason)}`
      })
    }
  })

  return anomalies
}

// ═══════════════════════════════════════════════════════════
// 📊 CALCUL STATS ENRICHIES
// ═══════════════════════════════════════════════════════════
function calculateEnrichedStats(pointages) {
  const presents = pointages.filter(p => p.status === 'present')
  const totalEmployees = pointages.length
  const presentWithTime = presents.filter(p => p.totalSecondes > 0)
  const avgSeconds = presentWithTime.length > 0
    ? presentWithTime.reduce((s, p) => s + p.totalSecondes, 0) / presentWithTime.length
    : 0

  // heure d'arrivée MOYENNE calculée en heure locale de
  // l'entreprise. (L'ancien « FIX » de getHours() vers getUTCHours() avait
  // corrigé l'heure du navigateur… mais introduit l'heure du fuseau UTC.)
  const arrivals = presents.filter(p => p.firstIn).map(p => minutesDepuisMinuit(p.firstIn.check_time))

  const departures = presents.filter(p => p.lastOut).map(p => minutesDepuisMinuit(p.lastOut.check_time))

  const avgArrival = arrivals.length > 0
    ? Math.round(arrivals.reduce((s, m) => s + m, 0) / arrivals.length)
    : null
  const avgDeparture = departures.length > 0
    ? Math.round(departures.reduce((s, m) => s + m, 0) / departures.length)
    : null

  const formatMinutes = (mins) => {
    if (mins === null) return '--:--'
    const h = Math.floor(mins / 60)
    const m = mins % 60
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`
  }

  return {
    presents: presents.length,
    absents: pointages.filter(p => p.status === 'absent').length,
    en_conge: pointages.filter(p => p.status === 'en_conge').length,
    joursFeries: pointages.filter(p => p.status === 'jour_ferie').length,
    conflits: pointages.filter(p => p.status === 'conflit_absence_pointage').length,
    withPhotos: pointages.filter(p => p.hasPhoto).length,
    faceCount: pointages.filter(p => p.hasFaceRecognition && p.status === 'present').length,
    //  Oublis de badge — PRÉDICAT UNIQUE : `estJourneeOubliBadge` (dans
    //  seuilsPointage.js, testé). Une journée compte comme oubli tant qu'elle
    //  n'a AUCUNE sortie réelle : arrivée seule, sortie présumée à statuer (⏳),
    //  ou sortie présumée ÉCARTÉE (🚫 — l'admin vient de dire « cette heure est
    //  fausse » : la vraie sortie manque plus que jamais, le compteur doit le
    //  RECOMPTER — cas MADEDE 16/10). Seuil de 8 h mesuré sur l'arrivée, pas sur
    //  la supposition. Une validée, une remplacée ou un vrai badge ferment la
    //  journée : ce n'est plus un oubli.
    autoClosedCount: pointages.filter((p) => estJourneeOubliBadge(p.attendances)).length,
    modifiedCount: pointages.filter(p => p.attendances.some(a => a.modifie_le)).length,
    outOfZoneCount: pointages.filter(p => p.firstIn?.is_within_zone === false).length,
    overtimeCount: pointages.filter(p => p.overtimeData?.hasOvertime).length,
    totalOvertimeSeconds: pointages.reduce((sum, p) => sum + (p.overtimeData?.totalOvertimeSeconds || 0), 0),
    totalEmployees,
    presenceRate: totalEmployees > 0 ? Math.round((presents.length / totalEmployees) * 100) : 0,
    avgWorkTime: avgSeconds,
    avgArrivalTime: formatMinutes(avgArrival),
    avgDepartureTime: formatMinutes(avgDeparture),
  }
}

// ═══════════════════════════════════════════════════════════
// 📲 GÉNÉRATION MESSAGE WHATSAPP
// ═══════════════════════════════════════════════════════════
function generateWhatsAppMessage(pointage, selectedDate) {
  const p = pointage
  const dateFormatted = new Date(selectedDate).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  })

  let statusText = ''
  let statusEmoji = ''
  switch (p.status) {
    case 'present':
      statusText = 'Présent'
      statusEmoji = '✅'
      break
    case 'absent':
      statusText = 'Absent'
      statusEmoji = '❌'
      break
    case 'en_conge':
      statusText = p.absenceReason === 'maladie' ? 'Maladie' : 'Congé'
      statusEmoji = '🌴'
      break
    case 'jour_ferie':
      statusText = 'Jour férié'
      statusEmoji = '🎌'
      break
    case 'conflit_absence_pointage':
      statusText = 'Conflit RH'
      statusEmoji = '⚠️'
      break
    case 'nuit_rattachee':
      statusText = 'Fin de garde de nuit'
      statusEmoji = '🌙'
      break
    default:
      statusText = 'Inconnu'
      statusEmoji = '❓'
  }

  let message = `📋 *POINTAGE — ${dateFormatted}*\n`
  message += `━━━━━━━━━━━━━━━━━\n`
  message += `👤 *${p.employee.first_name} ${p.employee.last_name}*\n`
  message += `🔢 Matricule: ${p.employee.matricule}\n`
  if (p.employee.position) {
    message += `💼 Poste: ${p.employee.position}\n`
  }
  message += `━━━━━━━━━━━━━━━━━\n`
  message += `${statusEmoji} Statut: *${statusText}*\n`

  if (p.status === 'present' || p.status === 'conflit_absence_pointage') {
    if (p.firstIn) {
      message += `⏰ Entrée: ${formaterHeureLocale(p.firstIn.check_time)}\n`
    }
    if (p.lastOut) {
      message += `⏰ Sortie: ${formaterHeureLocale(p.lastOut.check_time)}${p.lastOut.is_auto_closed ? ' _(auto)_' : ''}\n`
    }
    if (p.totalSecondes > 0) {
      message += `⏱️ Durée: *${formaterDureeComplete(p.totalSecondes)}*\n`
    }
    if (p.totalSecondesPresumes > 0) {
      message += `⏳ Dont présumée (non payée): *${formaterDureeComplete(p.totalSecondesPresumes)}*\n`
    }
    if (p.validPairs && p.validPairs.length > 1) {
      message += `📊 Sessions: ${p.validPairs.length}\n`
    }
  } else if (p.status === 'nuit_rattachee' && p.nuitRattachee) {
    message += `🌙 Garde du ${p.nuitRattachee.jourOrigine} terminée à ${formaterHeureLocale(p.nuitRattachee.heure)}\n`
    message += `⏱️ Durée de la garde: *${formaterDureeComplete(p.nuitRattachee.dureeSecondes)}*\n`
  }

  message += `━━━━━━━━━━━━━━━━━\n`

  if (p.firstIn?.is_within_zone !== null && p.firstIn?.is_within_zone !== undefined) {
    message += p.firstIn.is_within_zone
      ? `📍 Position: Dans la zone ✓\n`
      : `📍 Position: ⚠️ Hors zone\n`
  }

  if (p.hasFaceRecognition) {
    message += `👤 Méthode: Reconnaissance faciale\n`
  }

  if (p.overtimeData?.hasOvertime) {
    message += `⏱️ Heures sup: ${FeatureService.formatOvertimeDisplay(p.overtimeData.totalOvertimeSeconds)}\n`
  }

  message += `━━━━━━━━━━━━━━━━━\n`
  message += `_Envoyé depuis En-Check_`

  return message
}

function generateDailyReportMessage(stats, pointages, selectedDate, entrepriseName) {
  const dateFormatted = new Date(selectedDate).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  })

  let message = `📊 *RAPPORT POINTAGES*\n`
  message += `📅 ${dateFormatted}\n`
  if (entrepriseName && entrepriseName !== 'all') {
    message += `🏢 ${entrepriseName}\n`
  }
  message += `━━━━━━━━━━━━━━━━━\n`
  message += `✅ Présents: *${stats.presents}*\n`
  message += `❌ Absents: *${stats.absents}*\n`
  message += `🌴 Congés: *${stats.en_conge}*\n`
  if (stats.joursFeries > 0) {
    message += `🎌 Jours fériés: *${stats.joursFeries}*\n`
  }
  if (stats.conflits > 0) {
    message += `⚠️ Conflits: *${stats.conflits}*\n`
  }
  message += `━━━━━━━━━━━━━━━━━\n`
  message += `📈 Taux présence: *${stats.presenceRate}%*\n`
  message += `⏱️ Temps moyen: *${formaterDureeComplete(stats.avgWorkTime)}*\n`
  message += `⏰ Arrivée moy: ${stats.avgArrivalTime}\n`
  message += `⏰ Départ moy: ${stats.avgDepartureTime}\n`

  if (stats.autoClosedCount > 0) {
    message += `━━━━━━━━━━━━━━━━━\n`
    message += `⚠️ Oublis badge: ${stats.autoClosedCount}\n`
  }
  if (stats.outOfZoneCount > 0) {
    message += `📍 Hors zone: ${stats.outOfZoneCount}\n`
  }
  if (stats.overtimeCount > 0) {
    message += `⏱️ H. Sup: ${stats.overtimeCount} employé(s)\n`
  }

  message += `━━━━━━━━━━━━━━━━━\n`
  message += `_Envoyé depuis En-Check_`

  return message
}

function shareOnWhatsApp(text, phoneNumber = null) {
  const encoded = encodeURIComponent(text)
  const url = phoneNumber
    ? `https://wa.me/${phoneNumber.replace(/[^0-9]/g, '')}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`
  window.open(url, '_blank')
}

// ═══════════════════════════════════════════════════════════
// 🎯 COMPOSANT PRINCIPAL
// ═══════════════════════════════════════════════════════════
// Le parcours versionné reste une recette interne tant que les RPC et les
// autres clients n'ont pas été publiés ensemble.
export default function Pointages({ semaineVersionneeInterne = false }) {
  const [admin, setAdmin] = useState(null)
  const [afficherImport, setAfficherImport] = useState(false)   //
  const [inspectedPointage, setInspectedPointage] = useState(null)
  const [selectedHeroEmployeeId, setSelectedHeroEmployeeId] = useState(null)
  const [estimationModalTarget, setEstimationModalTarget] = useState(null)
  const [ficheEmployeeTarget, setFicheEmployeeTarget] = useState(null)
  const [minLoadingDone, setMinLoadingDone] = useState(false)
  const finishLoadingIntro = useCallback(() => setMinLoadingDone(true), [])
  const [state, dispatch] = useReducer(reducer, initialState)
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { darkMode, toggleTheme } = useTheme()
  const loadingRef = useRef(false)
  const rechargementEnAttente = useRef(false)
  const loadPointagesRef = useRef(null)
  const bloquerActionRecette = () => {
    if (!semaineVersionneeInterne) return false
    toast.error('Action indisponible pendant la recette des horaires versionnés')
    return true
  }

  // Filtres persistés dans l'URL
  const selectedDate = searchParams.get('date') || jourLocal(new Date()) || new Date().toISOString().split('T')[0]
  const selectedDateIsToday = selectedDate === (jourLocal(new Date()) || new Date().toISOString().split('T')[0])
  const dateDebutProtections = decalageDateIso(selectedDate, -1)
  const dateFinProtections = decalageDateIso(selectedDate, 1)
  const personnesProtections = useMemo(() => state.pointages.map(pointage => pointage.employee).filter(personne => personne?.id && personne?.enterprise_id), [state.pointages])
  const protectionsPlanningPaie = useProtectionsPlanningPaie({
    client: supabase,
    personnes: personnesProtections,
    debut: dateDebutProtections,
    fin: dateFinProtections,
    actif: Boolean(admin) && !semaineVersionneeInterne,
  })
  const protectionPourDatePointage = useCallback((employeeId, date = selectedDate) => {
    const personne = protectionsPlanningPaie.parEmploye?.[employeeId]
    const protection = personne?.statut === 'disponible' ? personne.jours?.[date] : null
    return protection || { date, etat: 'indisponible', niveau: 'gris', bloque: true, peutVerrouiller: false, peutDeverrouiller: false }
  }, [protectionsPlanningPaie, selectedDate])
  const correctionPointageBloquee = useCallback(employeeId => {
    const personne = protectionsPlanningPaie.parEmploye?.[employeeId]
    if (protectionsPlanningPaie.statut === 'inactif' || personne?.statut !== 'disponible') return true
    return [dateDebutProtections, selectedDate, dateFinProtections].some(date => {
      const protection = personne.jours?.[date]
      return !protection || protection.etat === 'indisponible' || protection.bloque === true
    })
  }, [protectionsPlanningPaie, dateDebutProtections, selectedDate, dateFinProtections])
  const selectedEntrepriseId = searchParams.get('entreprise') || 'all'
  const entreprisesSidebar = useMemo(() => fusionnerEntreprisesNavigationAdmin(
    admin?.entreprises,
    admin?.selectedEnterprise,
    state.entreprises,
  ), [admin?.entreprises, admin?.selectedEnterprise, state.entreprises])
  const entrepriseModulesId = admin?.role === 'super_admin'
    ? selectedEntrepriseId
    : (admin?.selectedEnterprise?.id || admin?.enterprise_id)
  const entrepriseActivePointages = entrepriseModulesId && entrepriseModulesId !== 'all'
    ? entreprisesSidebar.find(entreprise => entreprise.id === entrepriseModulesId) || null
    : null
  const moduleActifPourSidebar = champ => admin?.role === 'super_admin' || Boolean(entrepriseActivePointages?.[champ])
  const modulesAnalysePointages = {
    codePinPoste: moduleActifPourSidebar('module_poste_pointage'),
    qr: moduleActifPourSidebar('module_qr_scanner'),
    gps: admin?.role === 'super_admin' || Boolean(entrepriseActivePointages?.module_geolocalisation || entrepriseActivePointages?.module_carte_temps_reel),
    face: moduleActifPourSidebar('module_reconnaissance_faciale'),
    photo: moduleActifPourSidebar('module_photo_pointage'),
    pauses: true,
    isSuperAdmin: admin?.role === 'super_admin',
  }
  const sectionsNavigationPointages = sectionsNavAdmin({ admin, moduleActif: moduleActifPourSidebar })
  const selectionnerEntrepriseSidebar = entreprise => {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous)
      if (entreprise?.id) next.set('entreprise', entreprise.id)
      else next.delete('entreprise')
      return next
    })
  }
  const deconnecterDepuisSidebar = () => {
    localStorage.removeItem('admin')
    localStorage.removeItem('last_enterprise_id')
    navigate('/login')
  }
  const cleLectureTransition = JSON.stringify([admin?.id, admin?.role, admin?.selectedEnterprise?.id, admin?.enterprise_id, selectedEntrepriseId, selectedDate])
  const cleLectureActuelle = useRef(null)
  cleLectureActuelle.current = cleLectureTransition

  // un import doit viser UNE entreprise précise. Quand le
  // filtre est sur « toutes », on retombe sur l'entreprise de l'administrateur.
  const entreprisePourImport =
    (selectedEntrepriseId && selectedEntrepriseId !== 'all')
      ? selectedEntrepriseId
      : (admin?.selectedEnterprise?.id || admin?.enterprise_id || null)
  const entrepriseVoyant = admin?.role === 'super_admin' ? selectedEntrepriseId : (admin?.selectedEnterprise?.id || admin?.enterprise_id)
  const voyantPointages = useVoyantCloche(admin, entrepriseVoyant, 'pointages')
  const searchQuery = searchParams.get('q') || ''
  const filterPhotos = searchParams.get('photos') || 'all'
  const filterGPS = searchParams.get('gps') || 'tous'
  const filterMethode = searchParams.get('methode') || 'toutes'
  const filterStatus = searchParams.get('status') || 'tous'
  const sortBy = searchParams.get('sort') || 'name_asc'
  const viewMode = searchParams.get('view') || 'passport' // 'passport' | 'grouped' | 'list'

  const updateFilter = useCallback((key, value) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      if (value === '' || value === 'all' || value === 'tous' || value === 'toutes' || value === 'name_asc' || value === 'passport') {
        next.delete(key)
      } else {
        next.set(key, value)
      }
      return next
    }, { replace: true })
  }, [setSearchParams])

  // ═════════════════════════════════════════════════════════════════════
  // ⏳ SORTIES PRÉSUMÉES — tranchage humain (arbitrage n°1, §4.1 et §5)
  // ═════════════════════════════════════════════════════════════════════
  //  Une sortie ESTIMÉE par le moteur de clôture n'est pas un badge. Elle est
  //  marquée, affichée, et EXCLUE de la paie tant qu'un humain n'a pas tranché.
  //    · « Valider »  = « cette heure est juste, on peut la payer » ;
  //    · « Écarter »  = « non » → la ligne RESTE en base (c'est la mesure de
  //      l'erreur de l'algorithme, sans elle on ne saura jamais si le Niveau 2
  //      apprend juste) mais ne sera jamais payée.
  //  Le contrôle d'autorisation est DANS la fonction SQL (`encheck_estimation_
  //  statuer`, SECURITY DEFINER + test admin interne) : un bouton caché ici ne
  //  serait pas une sécurité, seulement du maquillage.
  //  Deux ratés ont été corrigés dans ce chemin, le 16/10 : 08:36 un NOM de
  //  paramètre (`p_action` au lieu de `p_decision`) → 404 ; 08:54 un TYPE de
  //  valeur (un id virtuel envoyé comme uuid) → 400. Le premier est gardé par
  //  cablageRpc.test.js, le second par estimationConsignee.test.js — et les deux
  //  se lisent ici, parce qu'aucun outil de ce dépôt ne les voyait passer.
  const [estimationEnCours, setEstimationEnCours] = useState(null)

  //  « TOUJOURS STATUER » (16/10 soir, décision du commanditaire) : les
  //  boutons Valider/Écarter fonctionnent que la sortie présumée soit
  //  CONSIGNÉE en base (mode actif du cron) ou seulement AFFICHÉE à l'écran
  //  (mode ombre). Un seul contrat : `encheck_estimation_decider` —
  //    · Valider → l'heure présumée reste, MARQUÉE (jamais blanchie) ;
  //    · Écarter → l'heure présumée disparaît des écrans (hors calcul),
  //      la décision reste journalisée pour l'audit.
  //  Les NOMS des paramètres sont le contrat avec PostgREST (leçon 404 du
  //  16/10 : `p_action` n'existait pas) ; ne pas les renommer.
  const statuerEstimation = async (ligne, action) => {
    if (bloquerActionRecette()) return
    const attendanceId = ligne?.id || null
    //  Sortie inventée à la lecture : `virtual-out-<uuid de l'ENTRÉE>` — le
    //  uuid après le préfixe EST le pointage d'entrée (estimation_source_id).
    const sourceId = ligne?.estimation_source_id
      || (typeof attendanceId === 'string' && attendanceId.startsWith('virtual-out-')
        ? attendanceId.slice('virtual-out-'.length)
        : null)
    const ligneEnBase = estIdentifiantDeBase(attendanceId) ? attendanceId : null
    if (!ligneEnBase && !sourceId) {
      // `toast.warning` n'existe pas non plus dans react-hot-toast (vérifié sur la
      // bibliothèque installée : error, success, loading, custom, promise,
      // dismiss, remove). Un avis neutre s'écrit `toast(...)`. Constaté le 23/11
      // en passant le contrat qui verrouille la liste — corrigé ici parce que le
      // contrat serait faux sans ça, et qu'un clic sur ce bouton-là plantait de la
      // même façon que Planning.jsx.
      toast('Aucune heure présumée consignée pour cette ligne.')
      return
    }
    setEstimationEnCours(`${attendanceId || sourceId}:${action}`)
    try {
      let reponse
      if (ligne?.__contextuelle) {
        let minutes = 0
        let motif = null
        if (action === 'ajuster') {
          const saisie = window.prompt('Décalage en minutes par rapport à la proposition (ex. -10 ou 15) :', '0')
          if (saisie === null) return
          minutes = Number(saisie)
          if (!Number.isInteger(minutes)) { toast.error('Saisissez un nombre entier de minutes.'); return }
          motif = window.prompt('Motif de cet ajustement (obligatoire) :', '')
          if (!motif?.trim()) return
          const cible = new Date(new Date(ligne.check_time).getTime() + minutes * 60000)
          if (!Number.isFinite(cible.getTime()) || !window.confirm(`Valider la sortie présumée à ${formaterHeureLocale(cible.toISOString())} et la compter en paie ?`)) return
        }
        reponse = await supabase.rpc('encheck_proposition_decider', {
          p_source: sourceId,
          p_decision: action === 'ajuster' ? 'valider' : action,
          p_attendue: ligne.check_time,
          p_ajustement_minutes: minutes,
          p_motif: motif,
        })
      } else {
        reponse = await supabase.rpc('encheck_estimation_decider', {
        p_id: ligneEnBase,
        p_source: sourceId,
        p_decision: action,
        p_heure_sortie: ligne?.check_time || null,
        p_niveau: Number.isFinite(Number(ligne?.estimation_niveau))
          ? Number(ligne.estimation_niveau)
          : null,
        p_confiance: typeof ligne?.estimation_confiance === 'string'
          ? ligne.estimation_confiance
          : null,
        p_motif: null,
      })
      }
      const { data: resultat, error } = reponse
      if (error) {
        toast.error(`Le traitement de cette estimation a échoué : ${error.message}`)
      } else if ((ligne?.__contextuelle && resultat?.ok !== true) || (resultat && resultat.ok === false)) {
        toast.error(resultat?.erreur || 'Le traitement de cette estimation a échoué.')
        if (ligne?.__contextuelle) await loadPointages()
      } else if (resultat && resultat.statut === 'deja_statuee') {
        toast(
          'Cette estimation a déjà été traitée — la page est rechargée.',
        )
        await loadPointages()
      } else {
        toast.success(
          action === 'rejeter'
            ? 'Estimation écartée — cette heure disparaît et la journée reste sans sortie payée.'
            : 'Estimation validée — cette heure reste, marquée « sortie présumée », et compte désormais normalement.',
        )
        await loadPointages()
      }
    } catch (error) {
      toast.error(error.message || 'Décision indisponible, veuillez réessayer.')
    } finally {
      setEstimationEnCours(null)
    }
  }

  // Permissions
  const [canEditPointages, setCanEditPointages] = useState(false)
  const [checkingPermissions, setCheckingPermissions] = useState(true)
  const [hasOvertimeFeature, setHasOvertimeFeature] = useState(false)
  const [overtimeSettings, setOvertimeSettings] = useState(null)

  // Détection online/offline
  useEffect(() => {
    const handleOnline = () => {
      dispatch({ type: 'SET_ONLINE', payload: true })
      toast.success('Connexion rétablie', { icon: '🌐' })
      loadPointages()
    }
    const handleOffline = () => {
      dispatch({ type: 'SET_ONLINE', payload: false })
      toast.error('Connexion perdue', { icon: '📡', duration: 5000 })
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // Init admin
  useEffect(() => {
    const adminData = localStorage.getItem('admin')
    if (!adminData) { navigate('/login'); return }
    const parsed = JSON.parse(adminData)
    setAdmin(parsed)
    loadEntreprises(parsed)
    if (parsed.role !== 'super_admin') {
      const activeId = parsed.selectedEnterprise?.id || parsed.enterprise_id
      if (!searchParams.get('entreprise')) {
        updateFilter('entreprise', activeId)
      }
    }
  }, [navigate])

  // Permissions check
  useEffect(() => {
    const check = async () => {
      if (!admin) return
      setCheckingPermissions(true)
      if (semaineVersionneeInterne) {
        setCanEditPointages(false)
        setCheckingPermissions(false)
        return
      }
      if (admin.role === 'super_admin') {
        setCanEditPointages(true)
        setCheckingPermissions(false)
        return
      }
      const eid = admin.selectedEnterprise?.id || admin.enterprise_id
      if (eid && eid !== 'all') {
        try {
          const ok = await FeatureService.hasFeature(eid, FEATURES.MODIFICATION_POINTAGES)
          setCanEditPointages(ok)
        } catch { setCanEditPointages(false) }
      } else { setCanEditPointages(false) }
      setCheckingPermissions(false)
    }
    check()
  }, [admin, selectedEntrepriseId, semaineVersionneeInterne])

  // Overtime feature check
  useEffect(() => {
    const check = async () => {
      if (!admin) return
      const eid = admin.role === 'super_admin'
        ? selectedEntrepriseId
        : (admin.selectedEnterprise?.id || admin.enterprise_id)

      if (!eid || eid === 'all') {
        if (admin.role === 'super_admin') {
          setHasOvertimeFeature(true)
          setOvertimeSettings({
            daily_threshold: 8, daily_threshold_major: 10,
            rate_normal: 25, rate_major: 50, rate_sunday: 100,
            rate_holiday: 100, include_weekends: true,
          })
        } else {
          setHasOvertimeFeature(false)
          setOvertimeSettings(null)
        }
        return
      }
      try {
        const has = await FeatureService.hasFeature(eid, FEATURES.HEURES_SUPPLEMENTAIRES)
        setHasOvertimeFeature(has)
        if (has) {
          const s = await FeatureService.getOvertimeSettings(eid)
          setOvertimeSettings(s)
        } else { setOvertimeSettings(null) }
      } catch {
        setHasOvertimeFeature(false)
        setOvertimeSettings(null)
      }
    }
    check()
  }, [admin, selectedEntrepriseId])

  // Chargement principal
  useEffect(() => {
    if (admin) loadPointages()
  }, [admin, selectedDate, selectedEntrepriseId, semaineVersionneeInterne])

  useEffect(() => {
    loadPointagesRef.current = loadPointages
  })

  const recharger = useCallback(() => {
    if (loadPointagesRef.current) loadPointagesRef.current()
  }, [])

  // ── LE DIRECT ───────────────────────────────────────────────
  // ⚠️ Un canal PAR TABLE (voir useDirectPointages). L'ancien code
  //    n'en ouvrait qu'un pour les deux : une table non publiée
  //    faisait refuser le canal entier, en silence. Les pointages
  //    eux-mêmes n'arrivaient plus.
  const { etat: etatDirect } = useDirectPointages({
    enterpriseId: selectedEntrepriseId,
    onChangement: recharger,
    actif: !!admin,
  })

  // ── RETOUR SUR L'ONGLET ─────────────────────────────────────
  // Le cas le plus fréquent : l'écran est resté ouvert, l'ordinateur
  // s'est mis en veille, la connexion est tombée. On recharge dès
  // qu'on revient dessus — sans attendre le filet de sécurité.
  useEffect(() => {
    if (!admin) return undefined
    const surVisibilite = () => {
      if (document.visibilityState === 'visible') recharger()
    }
    document.addEventListener('visibilitychange', surVisibilite)
    return () => document.removeEventListener('visibilitychange', surVisibilite)
  }, [admin, recharger])

  // ── LE FILET DE SÉCURITÉ ────────────────────────────────────
  // Toutes les 30 s, une requête minuscule (deux horodatages, ~200
  // octets) : « est-ce que quelque chose a bougé ? ». Le
  // rechargement complet n'a lieu que si la réponse est oui.
  //
  // C'est ce qui couvre ce que le temps réel ne couvrira jamais :
  // le rejeu des pointages faits hors-ligne, qui arrivent en base
  // avec une heure passée, parfois plusieurs heures plus tard.
  const empreinteRef = useRef(null)
  useEffect(() => {
    if (!admin) return undefined
    let vivant = true

    const sonde = async () => {
      if (!doitSonder(document.visibilityState)) return
      try {
        const filtre = selectedEntrepriseId !== 'all' ? selectedEntrepriseId : null
        const dernierPointage = supabase
          .from('attendances').select('created_at')
          .order('created_at', { ascending: false }).limit(1)
        const dernierePause = supabase
          .from('encheck_pauses').select('updated_at')
          .order('updated_at', { ascending: false }).limit(1)
        const [a, b] = await Promise.all([
          filtre ? dernierPointage.eq('enterprise_id', filtre) : dernierPointage,
          filtre ? dernierePause.eq('enterprise_id', filtre) : dernierePause,
        ])
        if (!vivant) return
        const maintenant = {
          attendances: a.data?.[0]?.created_at || null,
          pauses: b.data?.[0]?.updated_at || null,
        }
        if (aChange(empreinteRef.current, maintenant)) {
          empreinteRef.current = maintenant
          recharger()
        }
      } catch {
        /* réseau absent : la prochaine sonde réessaiera, sans rien casser */
      }
    }

    sonde()
    const minuteur = window.setInterval(sonde, PERIODE_SONDAGE_MS)
    return () => {
      vivant = false
      window.clearInterval(minuteur)
    }
  }, [admin, selectedEntrepriseId, recharger])

  const loadEntreprises = async (adminData) => {
    if (adminData.role === 'super_admin') {
      const { data } = await supabase
        .from('enterprises').select('*').eq('is_active', true).order('name')
      dispatch({ type: 'SET_ENTREPRISES', payload: data || [] })
      return
    }

    const enterpriseId = adminData.selectedEnterprise?.id || adminData.enterprise_id
    if (!enterpriseId) {
      dispatch({ type: 'SET_ENTREPRISES', payload: adminData.selectedEnterprise ? [adminData.selectedEnterprise] : [] })
      return
    }
    const { data } = await supabase.from('enterprises').select('*').eq('id', enterpriseId).maybeSingle()
    dispatch({ type: 'SET_ENTREPRISES', payload: data ? [data] : (adminData.selectedEnterprise ? [adminData.selectedEnterprise] : []) })
  }

  const loadPointages = async () => {
    // ⚠️ Un événement temps réel qui tombe PENDANT un chargement ne doit
    //    pas être jeté : deux badges rapprochés sur un réseau lent, et le
    //    second n'apparaissait jamais. On le met en attente, on le rejoue.
    if (loadingRef.current) {
      rechargementEnAttente.current = true
      return
    }
    if (!state.isOnline) {
      if (semaineVersionneeInterne) dispatch({ type: 'SET_ERROR', payload: 'Impossible de charger — vous êtes hors-ligne', cleTransition: cleLectureTransition })
      toast.error('Impossible de charger — vous êtes hors-ligne')
      return
    }
    loadingRef.current = true
    dispatch({ type: 'SET_LOADING', payload: true, effacerErreur: semaineVersionneeInterne })

    try {
      let targetEid = selectedEntrepriseId
      if (admin.role !== 'super_admin') {
        targetEid = admin.selectedEnterprise?.id || admin.enterprise_id
      }

      // Charger les admins pour mapper UUID -> nom
      const { data: adminsData } = await supabase
        .from('admins')
        .select('id, first_name, last_name, email')

      const adminsMap = {}
      adminsData?.forEach(a => {
        adminsMap[a.id] = {
          first_name: a.first_name,
          last_name: a.last_name,
          email: a.email,
          fullName: `${a.first_name || ''} ${a.last_name || ''}`.trim() || a.email || 'Admin'
        }
      })
      dispatch({ type: 'SET_ADMINS_MAP', payload: adminsMap })

      let employeesQuery = supabase
        .from('employees')
        .select(semaineVersionneeInterne
          ? '*, enterprises!employees_enterprise_id_fkey(name, country_code, currency, module_planning, module_heures_supplementaires, auto_close_enabled, auto_close_time, auto_close_grace_minutes, timezone)'
          : '*, enterprises!employees_enterprise_id_fkey(name, country_code, currency, module_planning, module_heures_supplementaires, auto_close_enabled, auto_close_time, auto_close_grace_minutes, timezone)',
          semaineVersionneeInterne ? { count: 'exact' } : undefined)
        .eq('is_active', true)
      if (targetEid !== 'all') employeesQuery = employeesQuery.eq('enterprise_id', targetEid)
      const { data: employees, error: empError, count: employeesCount } = await employeesQuery
      if (empError) throw empError
      if (semaineVersionneeInterne && (!Array.isArray(employees) || employeesCount !== employees.length)) throw new Error('Collaborateurs indisponibles')
      const exceptionsParEmploye = new Map()
      if (!semaineVersionneeInterne) {
        const exceptionsHoraires = await chargerExceptionsHoraireDatees(
          supabase,
          (employees || []).filter((e) => e.enterprises?.module_planning === true),
          selectedDate,
          selectedDate,
        )
        const personnesDatees = Object.values(exceptionsHoraires.parEmploye || {})
        if (personnesDatees.some((p) => p.statut !== 'disponible')) {
          throw new Error('Exceptions horaires indisponibles ou incomplètes. Réessayez avant de consulter les pointages.')
        }
        Object.entries(exceptionsHoraires.parEmploye || {}).forEach(([employeeId, lecture]) => {
          exceptionsParEmploye.set(employeeId, lecture.jours || {})
        })
      }

      // Fenêtre élargie en heure locale : de la veille (J-1) à 00:00 jusqu'au
      // lendemain (J+1) à 14:00 afin d'identifier les gardes de nuit commencées
      // à J-1 et d'inclure les sorties de nuit à J+1.
      // (Arbitrage n°2, faille 2 : la fenêtre commençait à 12:00 la veille —
      // une entrée de 08:54 était INVISIBLE quand on ouvrait le lendemain, et
      // sa sortie de 01:12 se retrouvait orpheline sur la mauvaise journée.)
      const prevDateObj = new Date(`${selectedDate}T00:00:00Z`)
      prevDateObj.setUTCDate(prevDateObj.getUTCDate() - 1)
      const prevDateStr = prevDateObj.toISOString().split('T')[0]

      const nextDateObj = new Date(`${selectedDate}T00:00:00Z`)
      nextDateObj.setUTCDate(nextDateObj.getUTCDate() + 1)
      const nextDateStr = nextDateObj.toISOString().split('T')[0]

      const queryStartISO =
        heureLocaleVersUTC(prevDateStr, 0, 0, 0) ||
        new Date(`${prevDateStr}T00:00:00Z`).toISOString()
      const queryEndISO =
        heureLocaleVersUTC(nextDateStr, 14, 0, 0) ||
        new Date(`${nextDateStr}T14:00:00Z`).toISOString()

      // Sorties PRÉSUMÉES : `anomalie` + les quatre colonnes `estimation_*` arrivent
      // avec la migration des fondations (20261016000001). Sans elles, l'écran ne peut
      // pas distinguer « le moteur a deviné » de « l'employé a badgé » — et le manager
      // ne peut ni valider ni savoir ce qui a été écarté de la paie.
      // ⚠️ Ces explications restent ICI, en commentaire JavaScript : à l'intérieur du
      //    gabarit `.select(`...`)` elles ne sont PAS des commentaires — elles partent
      //    dans l'URL et PostgREST répond 400 (PGRST100 « failed to parse select
      //    parameter »), ce qui vide l'écran de pointages. C'est arrivé en prod le
      //    16/10. Aucun `//` ni `--` ne doit jamais entrer dans une chaîne select.
      const colonnesPointages = `
          id, employee_id, enterprise_id, check_time, check_type,
          method, is_auto_closed, location_lat, location_lng,
          anomalie, estimation_source_id, estimation_validee_le, estimation_remplacee_le,
          estimation_niveau, estimation_confiance,
          gps_accuracy, is_within_zone, distance_meters, geofence_id,
          face_score, face_verified, liveness_passed, face_attempts,
          notes, modifie_le, modifie_par, created_at,
          origine, decision_raison, modifie_par_employe,
          suspect, suspect_reason, clock_skew_seconds, device_id,
          pointages_photos (id, photo_url)
        `
      let attendances
      if (semaineVersionneeInterne) {
        attendances = await chargerBadgesTransition(supabase, {
          employeeIds: (employees || []).map(e => e.id), debut: selectedDate, fin: selectedDate, colonnes: colonnesPointages,
        })
      } else {
        let attQuery = supabase.from('attendances').select(colonnesPointages)
          .gte('check_time', queryStartISO)
          .lte('check_time', queryEndISO)
          .order('check_time', { ascending: true })
        if (targetEid !== 'all') attQuery = attQuery.eq('enterprise_id', targetEid)
        const { data, error } = await attQuery
        if (error) throw error
        attendances = data
      }

      let dureesPeriodes = null
      if (!semaineVersionneeInterne) {
        try {
          dureesPeriodes = await chargerDureeTravailPeriode({
            supabase,
            employes: (employees || []).filter((e) => e.enterprises?.module_heures_supplementaires === true
              || (reglesProtectionMineurs(e.enterprises?.country_code) && ageAuJour(e.date_of_birth, selectedDate) != null && ageAuJour(e.date_of_birth, selectedDate) < 18)),
            date: selectedDate,
            entrepriseId: targetEid,
          })
        } catch (periodError) {
          // Les pointages quotidiens restent consultables, mais une période
          // non chargée intégralement ne peut pas déclencher d'alerte.
          dureesPeriodes = null
          if (import.meta.env.DEV) console.warn('Historique annuel de durée indisponible; alertes de période masquées.', periodError)
        }
      }

      let absQuery = supabase
        .from('absences').select('*')
        .lte('start_date', selectedDate).gte('end_date', selectedDate)
      if (targetEid !== 'all') absQuery = absQuery.eq('enterprise_id', targetEid)
      const { data: absencesData } = await absQuery

      let conflictsQuery = supabase
        .from('attendance_conflicts').select('*')
        .order('created_at', { ascending: false })
      if (targetEid !== 'all') conflictsQuery = conflictsQuery.eq('enterprise_id', targetEid)
      const { data: conflictsData } = await conflictsQuery
      dispatch({ type: 'SET_CONFLICTS', payload: conflictsData || [] })

      const attendancesDuJourSeul = (attendances || []).filter(
        a => (jourLocal(a.check_time) || a.check_time.split('T')[0]) === selectedDate
      )
      // L'écriture historique des conflits repose sur la date civile. Elle
      // n'est pas utilisable pour une recette versionnée et reste inchangée
      // dans le parcours normal.
      if (!semaineVersionneeInterne) await createMissingConflicts(attendancesDuJourSeul, absencesData || [], conflictsData || [])

      const { data: refreshedConflicts } = await conflictsQuery
      dispatch({ type: 'SET_CONFLICTS', payload: refreshedConflicts || [] })

      const enterpriseIds = targetEid !== 'all'
        ? [targetEid]
        : [...new Set(employees?.map(e => e.enterprise_id).filter(Boolean) || [])]
      const payrollSettingsByEnterprise = {}
      let payrollSettingsReadable = true
      if (enterpriseIds.length) {
        try {
          const { data: payrollSettings, error: payrollSettingsError } = await supabase
            .from('payroll_settings')
            .select('enterprise_id, currency, hourly_divisor')
            .in('enterprise_id', enterpriseIds)
          if (payrollSettingsError) throw payrollSettingsError
          for (const settings of payrollSettings || []) payrollSettingsByEnterprise[settings.enterprise_id] = settings
        } catch (settingsError) {
          payrollSettingsReadable = false
          if (import.meta.env.DEV) console.warn('Estimation live de rémunération indisponible : paramètres de paie non lisibles.', settingsError)
        }
      }

      let directPausesQuery = supabase
        .from('encheck_pauses')
        .select('*')
        .eq('jour', selectedDate)
      if (targetEid !== 'all') directPausesQuery = directPausesQuery.eq('enterprise_id', targetEid)

      //  Option payante : on ne lit QUE les affectations des employés affichés.
      //  Sans ce filtre, une affectation d'une autre entreprise (ou d'un
      //  employé qui n'est plus suivi) faisait croire à un « planning
      //  personnalisé » chez une entreprise qui n'a pas souscrit au module.
      const employeeIdsAffiches = (employees || []).map((e) => e.id).filter(Boolean)
      const lecturesTransition = semaineVersionneeInterne
        ? await chargerLecturesPointagesTransition(supabase, {
          personnes: (employees || []).filter(e => e.enterprises?.module_planning === true), debut: selectedDate, fin: selectedDate,
        })
        : null
      // Une lecture échouée ou tronquée ne signifie pas « aucune affectation ».
      // Sans collaborateurs, ne pas lancer de lecture non filtrée.
      const empSchedulesQuery = employeeIdsAffiches.length
        ? supabase
          .from('employee_schedules')
          .select('*, work_schedules(*)', { count: 'exact' })
          .eq('is_active', true)
          .in('employee_id', employeeIdsAffiches)
        : Promise.resolve({ data: [], error: null, count: 0 })

      const [allSchedules, empSchedulesRes, pausesRpcRes, directPausesRes, pausesTransition] = await Promise.all([
        FeatureService.loadSchedules(enterpriseIds, { strict: true, verifierComplet: true })
          .catch(() => { throw new Error('Horaires indisponibles. Réessayez avant de consulter les pointages.') }),
        Promise.resolve(empSchedulesQuery).catch(() => ({ data: null, error: true, count: null })),
        supabase
          .rpc('encheck_pauses_lire', {
            p_enterprise: targetEid === 'all' ? null : targetEid,
            p_du: selectedDate,
            p_au: selectedDate,
          })
          .then((res) => res)
          .catch(() => semaineVersionneeInterne ? ({ data: null, error: true }) : ({ data: [] })),
        directPausesQuery.then((res) => res).catch(() => semaineVersionneeInterne ? ({ data: null, error: true }) : ({ data: [] })),
        semaineVersionneeInterne ? chargerPausesPointagesTransition(supabase, {
          personnes: (employees || []).filter(e => e.enterprises?.module_planning === true), debut: selectedDate, fin: selectedDate,
        }) : null,
      ])
      if (empSchedulesRes?.error || !Array.isArray(empSchedulesRes?.data) || empSchedulesRes.count !== empSchedulesRes.data.length) {
        throw new Error('Affectations horaires indisponibles ou incomplètes. Réessayez avant de consulter les pointages.')
      }
      if (semaineVersionneeInterne && (pausesRpcRes?.error || !Array.isArray(pausesRpcRes?.data) || directPausesRes?.error || !Array.isArray(directPausesRes?.data))) {
        throw new Error('Pauses indisponibles')
      }
      const employeeSchedulesMap = {}
      ;empSchedulesRes.data.forEach(es => {
        if (es.employee_id) employeeSchedulesMap[es.employee_id] = es
      })
      const rawPausesRows = (pausesRpcRes?.data && pausesRpcRes.data.length > 0)
        ? pausesRpcRes.data
        : (directPausesRes?.data || [])
      const pausesByEmployee = {}
      const parsedPauses = construirePauses(rawPausesRows).paies || []
      parsedPauses.forEach((pa) => {
        if (!pa.employe_id) return
        if (!pausesByEmployee[pa.employe_id]) pausesByEmployee[pa.employe_id] = []
        pausesByEmployee[pa.employe_id].push(pa)
      })

      //  Corbeille des pauses : une pause SUPPRIMÉE reste signalée sur la ligne
      //  du jour correspondant, comme sur la case du planning. Fonction
      //  optionnelle : sans le script SQL du 21/10, la map reste vide et la
      //  page fonctionne exactement comme avant.
      const pausesSupprimeesByEmployee = {}
      try {
        const { data: archivesData, error: errArchives } = await supabase.rpc(
          'encheck_pauses_archives_lire',
          {
            p_enterprise: targetEid === 'all' ? null : targetEid,
            p_du: selectedDate,
            p_au: selectedDate,
          }
        )
        for (const ligne of errArchives ? [] : archivesData || []) {
          if (!ligne?.employe_id) continue
          if (ligne.jour && String(ligne.jour).slice(0, 10) !== selectedDate) continue
          if (!pausesSupprimeesByEmployee[ligne.employe_id]) pausesSupprimeesByEmployee[ligne.employe_id] = []
          pausesSupprimeesByEmployee[ligne.employe_id].push(ligne)
        }
      } catch (error) {
        // Cette lecture d'archive est optionnelle : elle ne bloque pas les pointages.
        if (import.meta.env.DEV) console.warn('Archive des pauses indisponible.', error)
      }

      const holidaySets = {}
      const holidayMaps = {}
      const seuilsByEnterprise = {}
      await Promise.all(
        enterpriseIds.map(async (entId) => {
          const holidays = await HolidayService.getHolidaysForRange(entId, selectedDate, selectedDate)
          const active = holidays.filter(h => !h.is_worked)
          holidaySets[entId] = HolidayService.buildHolidaySet(active)
          holidayMaps[entId] = HolidayService.buildHolidayMap(active)
          //  Arbitrage n°2, faille 1 : les seuils (appariement, garde de nuit…)
          //  sont lus en base UNE fois par entreprise, puis passés au moteur.
          //  Sans ça, le réglage `appariement_heures = 20` n'avait AUCUN effet
          //  sur cette page (elle utilisait toujours le défaut 16 h).
          seuilsByEnterprise[entId] = await chargerSeuilsPointage(entId)
        })
      )

      const pointagesData = employees?.map(employee => {
        const employeeHolidaySet = holidaySets[employee.enterprise_id] || new Set()
        const employeeHolidayMap = holidayMaps[employee.enterprise_id] || new Map()
        const holidayToday = employeeHolidayMap.get(selectedDate) || null
        const isHolidayToday = employeeHolidaySet.has(selectedDate)

        const rawEmpAttendances = (attendances || []).filter(a => a.employee_id === employee.id)
        if (semaineVersionneeInterne && rawEmpAttendances.some(a => a.enterprise_id !== employee.enterprise_id)) throw new Error('Périmètre de pointages indisponible')
        const defaultSchedule = FeatureService.getApplicableSchedule(
          employee.enterprise_id,
          selectedDate,
          allSchedules
        )
        //  Option payante « Planning » : seul un `true` explicite l'active.
        //  `null` / `undefined` ne vaut pas « activé », sinon la page affiche
        //  un planning que l'entreprise n'a jamais acheté.
        const planningEnabledOnEnterprise = employee.enterprises?.module_planning === true
        const employeeSchedule = employeeSchedulesMap[employee.id] || null
        const exceptionJour = !semaineVersionneeInterne
          ? exceptionsParEmploye.get(employee.id)?.[selectedDate]
          : null
        // Les exceptions datées remplacent l'affectation récurrente également
        // pour l'auto-clôture des Pointages; le marqueur retiré a zéro jour
        // ouvré et ne fournit jamais 00:00–00:01 comme horaire réel.
        const planningDate = planningEnabledOnEnterprise
          ? !semaineVersionneeInterne
            ? appliquerExceptionHoraireAuPlanning(employeeSchedule, exceptionJour, selectedDate)
            : employeeSchedule
          : null
        const periodeTransition = semaineVersionneeInterne && planningEnabledOnEnterprise ? lecturesTransition?.[employee.id] : null
        const lectureTransition = periodeTransition?.jours?.[selectedDate]
        const estJourVersionne = lectureTransition?.systeme === 'versionne'
        // Le moteur journalier historique d'heures supplémentaires ne traite
        // pas toutes les plages de nuit versionnées. Ne pas afficher ni
        // exporter un résultat ancien ou un faux zéro en recette.
        if (estJourVersionne && employee.enterprises?.module_heures_supplementaires !== false) {
          throw new Error('Heures supplémentaires versionnées indisponibles pour cette entreprise')
        }
        const enterpriseCfg = {
          autoCloseEnabled: employee.enterprises?.auto_close_enabled === true,
          autoCloseTime: (employee.enterprises?.auto_close_time || '23:59:00').slice(0, 8),
          autoCloseGraceMinutes: Number(employee.enterprises?.auto_close_grace_minutes || 0),
        }
        const optionsPointages = {
          enableAutoClose: true,
          //  Pas de planning transmis au moteur si l'option n'est pas payée :
          //  ni retard, ni heure supplémentaire calculés sur un horaire
          //  qui n'appartient pas à l'entreprise.
          employeeSchedule: planningDate,
          defaultSchedule: planningEnabledOnEnterprise ? defaultSchedule : null,
          enterpriseCfg,
          //  Arbitrage n°2, faille 1 : les seuils de la base, enfin transmis.
          seuils: seuilsByEnterprise[employee.enterprise_id] || null,
          //  Le temps de pause n'est pas du travail : on le déduit du temps
          //  travaillé, donc des heures supplémentaires et des exports.
          pauses: estJourVersionne ? (pausesTransition[employee.id] || []) : (pausesByEmployee[employee.id] || []),
          pausesCompletes: estJourVersionne ? true : undefined,
        }
        const {
          attendances: empAttendances, validPairs, totalSecondes, totalSecondesPresumes,
          nuitRattachee, estimationEcartee, sortiesNonRetenues, firstIn, lastOut, openSessionIn, pauseDeduitesSecondes,
        } = semaineVersionneeInterne && planningEnabledOnEnterprise
          ? calculerPointagesTransition({ raw: rawEmpAttendances, date: selectedDate, periode: periodeTransition, fuseau: employee.enterprises?.timezone, options: optionsPointages })
          : resoudrePointagesJournee(rawEmpAttendances, selectedDate, optionsPointages)

        const employeeAbsence = absencesData?.find(abs => abs.employee_id === employee.id)
        const employeeConflicts = (refreshedConflicts || []).filter(
          c => c.employee_id === employee.id && c.status === 'pending'
        )

        let status = 'absent'
        let absenceReason = null
        let conflictData = null

        if (firstIn && employeeAbsence && employeeConflicts.length > 0) {
          status = 'conflit_absence_pointage'
          absenceReason = employeeAbsence.reason
          conflictData = employeeConflicts[0]
        } else if (firstIn) {
          status = 'present'
        } else if (employeeAbsence) {
          status = 'en_conge'
          absenceReason = employeeAbsence.reason
        } else if (nuitRattachee) {
          //  A6 — pas de faux « Absent » le lendemain d'une garde de nuit :
          //  la journée d'hier s'est terminée dans la nuit de ce jour.
          status = 'nuit_rattachee'
        } else if (isHolidayToday) {
          status = 'jour_ferie'
        }

        const hasPhoto = empAttendances.some(a => a.pointages_photos?.length > 0)
        const hasFaceRecognition = empAttendances.some(
          a => a.method === 'face' || a.method === 'pin_face' || a.face_verified === true || a.face_score != null
        )
        const gpsAtt = empAttendances.find(a => a.location_lat != null && a.location_lng != null)
        const hasGPS = Boolean(gpsAtt)
        const gpsDetails = gpsAtt
          ? {
              lat: Number(gpsAtt.location_lat),
              lng: Number(gpsAtt.location_lng),
              accuracy: gpsAtt.gps_accuracy != null ? Math.round(Number(gpsAtt.gps_accuracy)) : null,
              isWithinZone: gpsAtt.is_within_zone,
              distanceMeters: gpsAtt.distance_meters != null ? Math.round(Number(gpsAtt.distance_meters)) : null,
            }
          : null
        const faceAtt = empAttendances.find(
          a => a.method === 'face' || a.method === 'pin_face' || a.face_verified != null || a.face_score != null
        )
        const faceDetails = faceAtt
          ? {
              score: faceAtt.face_score != null ? Number(faceAtt.face_score) : null,
              verified: Boolean(faceAtt.face_verified ?? true),
              livenessPassed: faceAtt.liveness_passed,
              attempts: faceAtt.face_attempts,
            }
          : null

        const empSched = employeeSchedule
        //  Une affectation SANS horaire n'est pas un planning : aucune heure
        //  n'est inventée (jamais de repli « 08:00 – 17:00 »).
        const persoStartRaw = empSched?.use_custom_hours ? empSched.custom_start_time : empSched?.work_schedules?.start_time
        const persoEndRaw = empSched?.use_custom_hours ? empSched.custom_end_time : empSched?.work_schedules?.end_time
        const planningPersoValide =
          planningEnabledOnEnterprise &&
          Boolean(empSched) &&
          Boolean(empSched.use_custom_hours || empSched.work_schedules) &&
          Boolean(persoStartRaw && persoEndRaw)
        const planningGeneralValide =
          planningEnabledOnEnterprise && Boolean(defaultSchedule?.start_time && defaultSchedule?.end_time)
        let scheduleInfo
        if (estJourVersionne) {
          scheduleInfo = horairePointagesTransition({ employee, date: selectedDate, lecture: lectureTransition })
        } else if (exceptionJour?.statut === 'present') {
          scheduleInfo = horairePointagesExceptionDatee(exceptionJour, {
            employeeSchedule: empSched,
            defaultSchedule,
          })
        } else if (planningPersoValide) {
          const hasBreak = empSched.use_custom_hours ? Boolean(empSched.custom_has_break) : Boolean(empSched.work_schedules?.has_break)
          const breakStart = empSched.use_custom_hours ? empSched.custom_break_start : empSched.work_schedules?.break_start
          const breakEnd = empSched.use_custom_hours ? empSched.custom_break_end : empSched.work_schedules?.break_end
          scheduleInfo = {
            mode: 'personal',
            label: empSched.work_schedules?.name && !empSched.use_custom_hours
              ? `Planning perso · ${empSched.work_schedules.name}`
              : 'Planning personnalisé',
            startTime: String(persoStartRaw).slice(0, 5),
            endTime: String(persoEndRaw).slice(0, 5),
            hasBreak,
            breakStart: breakStart ? String(breakStart).slice(0, 5) : null,
            breakEnd: breakEnd ? String(breakEnd).slice(0, 5) : null,
            toleranceMinutes: Number(empSched.work_schedules?.late_tolerance_minutes || 0),
          }
        } else if (planningGeneralValide) {
          scheduleInfo = {
            mode: 'enterprise',
            label: defaultSchedule.name ? `Planning général · ${defaultSchedule.name}` : 'Planning général entreprise',
            startTime: String(defaultSchedule.start_time).slice(0, 5),
            endTime: String(defaultSchedule.end_time).slice(0, 5),
            hasBreak: Boolean(defaultSchedule.has_break),
            breakStart: defaultSchedule.break_start ? String(defaultSchedule.break_start).slice(0, 5) : null,
            breakEnd: defaultSchedule.break_end ? String(defaultSchedule.break_end).slice(0, 5) : null,
            toleranceMinutes: Number(defaultSchedule.late_tolerance_minutes || 0),
          }
        } else {
          scheduleInfo = {
            mode: 'none',
            label: planningEnabledOnEnterprise
              ? 'Aucun créneau En-Check assigné'
              : 'Planning non disponible dans En-Check (option non activée)',
            startTime: null,
            endTime: null,
            hasBreak: false,
            breakStart: null,
            breakEnd: null,
            toleranceMinutes: 0,
          }
        }

        const joursPlanifiesPointage = empSched?.use_custom_hours
          ? empSched.custom_work_days
          : empSched?.work_schedules?.work_days || defaultSchedule?.work_days
        const planningEcart = analyserEcartPlanningPointage({
          date: selectedDate,
          fuseau: employee.enterprises?.timezone || 'UTC',
          horaire: scheduleInfo,
          joursPlanifies: joursPlanifiesPointage,
          exceptionDatee: Boolean(exceptionJour),
          jourVersionne: estJourVersionne,
          entree: firstIn,
          sortie: lastOut,
        })

        // Comparaison du dimanche réellement pointé avec les jours de travail
        // du planning affecté (règle de présentation Benin uniquement). Une
        // absence de données de planning reste explicitement inconnue.
        const dimanchePlanifie = (() => {
          if (String(employee.enterprises?.country_code || '').toUpperCase() !== 'BJ' || !planningEnabledOnEnterprise) return 'inconnu'
          const jourPlanifie = new Date(`${selectedDate}T12:00:00Z`).getUTCDay() || 7
          const jours = empSched?.use_custom_hours
            ? empSched.custom_work_days
            : empSched?.work_schedules?.work_days || defaultSchedule?.work_days
          if (!Array.isArray(jours)) return 'inconnu'
          return jours.includes(jourPlanifie) ? 'travail_prevu' : 'repos_prevu'
        })()

        const employeePauses = fusionnerPausesEmploye({
          pausesTable: estJourVersionne
            ? pausesAfficheesDesPairesVersionnees(pausesTransition[employee.id] || [], validPairs)
            : (pausesByEmployee[employee.id] || []),
          validPairs,
          employee,
          scheduleInfo,
          selectedDate,
        })

        // Règle anti-fraude : aucune heure supplémentaire automatique sur un oubli de dépointage (Auto-Close)
        let overtimeData = null
        if (!estJourVersionne && hasOvertimeFeature && totalSecondes > 0 && !lastOut?.is_auto_closed) {
          // Sans planning journalier, ne pas transformer une valeur absente en
          // seuil zéro (ni produire une ventilation de paie non vérifiable).
          // Le temps pointé reste visible; la modal explique ce qui manque.
          overtimeData = scheduleInfo.mode === 'none'
            ? {
                refus: true,
                refusReason: 'planning_or_daily_threshold_unavailable',
                overtimeSeconds: 0,
                overtimeMajorSeconds: 0,
                totalOvertimeSeconds: 0,
                contractualSeconds: null,
                thresholdSource: 'none',
                rateApplied: null,
                rateMajorApplied: null,
                hasOvertime: false,
              }
            : FeatureService.calculateOvertimeForEmployeeDay({
            totalWorkedSeconds: totalSecondes,
            employeeSchedule: planningDate,
            enterpriseId: employee.enterprise_id,
            dateStr: selectedDate,
            allSchedules,
            overtimeSettings,
            holiday: holidayToday,
            countryCode: employee.enterprises?.country_code || null,
          })
        }

        const payrollSettings = payrollSettingsByEnterprise[employee.enterprise_id] || null
        const salaryBase = Number(employee.salaire_base)
        const currency = CurrencyService.resolveCurrency({ enterprise: employee.enterprises, settings: payrollSettings })
        const hourlyRate = tauxHoraireDepuisSalaire({ salaireBase: salaryBase, hourlyDivisor: payrollSettings?.hourly_divisor, devise: currency, lectureOk: payrollSettingsReadable })
        const estimateUnavailableReason = !payrollSettingsReadable
          ? 'Paramètres de paie indisponibles'
          : !(salaryBase > 0)
            ? 'Salaire de base manquant'
            : !currency
              ? 'Devise non définie'
              : null

        return {
          employee, firstIn, lastOut, openSessionIn, totalSecondes, status, pauseDeduitesSecondes,
          hourlyRate, currency, estimateUnavailableReason,
          pausesSupprimees: pausesSupprimeesByEmployee[employee.id] || [],
          totalSecondesPresumes, nuitRattachee, estimationEcartee, sortiesNonRetenues,
          absenceReason, attendances: empAttendances, hasPhoto,
          hasGPS, gpsDetails, faceDetails, scheduleInfo, pauses: employeePauses,
          conflictData, employeeAbsence, overtimeData,
          dureePeriode: dureesPeriodes?.[employee.id] || null,
          protectionMineurs: reglesProtectionMineurs(employee.enterprises?.country_code)
            ? semaineVersionneeInterne
              ? analyserProtectionMineurs({
                pointages: rawEmpAttendances,
                dateNaissance: employee.date_of_birth,
                fuseau: employee.enterprises?.timezone || 'UTC',
                jusqua: selectedDate,
                ...reglesProtectionMineurs(employee.enterprises?.country_code),
              })
              : dureesPeriodes?.[employee.id]?.protectionMineurs || null
            : null,
          travailNuit: dureesPeriodes?.[employee.id]?.travailNuit || analyserTravailNuit({
            pointages: rawEmpAttendances,
            fuseau: employee.enterprises?.timezone || 'UTC',
            codePays: employee.enterprises?.country_code,
            dateNaissance: employee.date_of_birth,
            jusqua: selectedDate,
            joursFeries: holidayToday ? [selectedDate] : [],
            seuilHebdomadaireHeures: dureesPeriodes?.[employee.id]?.seuilHebdomadaireHeures,
          }),
          hasFaceRecognition, isHolidayToday, holidayToday, validPairs,
          isSunday: new Date(`${selectedDate}T12:00:00Z`).getUTCDay() === 0,
          hasWorkedToday: totalSecondes > 0,
          planningEcart,
          sundayPlanStatus: dimanchePlanifie,
          holidayCalendarSource: fichePays(employee.enterprises?.country_code)?.joursFeries?.source || null,
          reglagesEnSecours: seuilsByEnterprise[employee.enterprise_id]?.chargement === 'secours',
        }
      }) || []

      // Les propositions historiques ne sont pas calculées avec la nouvelle
      // grille ; ne pas les mélanger aux journées de recette versionnées.
      if (!semaineVersionneeInterne || (cleLectureActuelle.current === cleLectureTransition && !rechargementEnAttente.current)) {
        dispatch({ type: 'SET_POINTAGES', payload: semaineVersionneeInterne ? pointagesData : await enrichirPropositions(pointagesData), cleTransition: semaineVersionneeInterne ? cleLectureTransition : null })
      }
    } catch (error) {
      if (!semaineVersionneeInterne || (cleLectureActuelle.current === cleLectureTransition && !rechargementEnAttente.current)) {
        console.error('Erreur chargement pointages:', error)
        dispatch({ type: 'SET_ERROR', payload: error.message || 'Erreur lors du chargement', cleTransition: semaineVersionneeInterne ? cleLectureTransition : null })
        toast.error('Erreur lors du chargement')
      }
    }
    loadingRef.current = false
    if (rechargementEnAttente.current) {
      rechargementEnAttente.current = false
      // une seule reprise : si des événements arrivent encore pendant
      // celle-ci, le cycle suivant s'en chargera
      window.setTimeout(() => loadPointagesRef.current?.(), 0)
    }
  }

  const createMissingConflicts = async (attendances, absences, existingConflicts) => {
    if (!attendances.length || !absences.length) return
    const toCreate = []
    for (const attendance of attendances) {
      const relatedAbsence = absences.find(abs => abs.employee_id === attendance.employee_id)
      if (relatedAbsence) {
        const exists = existingConflicts.some(c =>
          c.attendance_id === attendance.id &&
          c.absence_id === relatedAbsence.id &&
          c.conflict_type === 'attendance_during_absence'
        )
        if (!exists) {
          toCreate.push({
            employee_id: attendance.employee_id,
            enterprise_id: attendance.enterprise_id,
            attendance_id: attendance.id,
            absence_id: relatedAbsence.id,
            conflict_type: 'attendance_during_absence',
            status: 'pending'
          })
        }
      }
    }
    if (toCreate.length > 0) {
      try {
        const { error } = await supabase.from('attendance_conflicts').insert(toCreate)
        if (error && error.code !== '23505') console.error('Erreur création conflits:', error)
      } catch (error) { console.error('Erreur création conflits:', error) }
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 🔍 FILTRAGE + TRI + RECHERCHE (MÉMORISÉ)
  // ═══════════════════════════════════════════════════════════
  const payslipEmployees = useMemo(() => state.pointages.map(p => p.employee), [state.pointages])
  const payslipIndicators = useEmployeePayslipIndicators(payslipEmployees, selectedDate)
  const filteredAndSortedPointages = useMemo(() => {
    let result = [...state.pointages]

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      result = result.filter(p =>
        `${p.employee.first_name} ${p.employee.last_name}`.toLowerCase().includes(q) ||
        p.employee.matricule?.toLowerCase().includes(q) ||
        p.employee.position?.toLowerCase().includes(q)
      )
    }

    if (filterStatus !== 'tous') {
      if (filterStatus === 'retard') {
        result = result.filter(p => estPointageEnRetard(p))
      } else if (filterStatus === 'service_nuit') {
        result = result.filter(p => estServiceDeNuit(p))
      } else if (filterStatus === 'pause_en_cours') {
        result = result.filter(p => (p.pauses || []).some(pa => pa.ouverte))
      } else if (filterStatus === 'sortie_presumee') {
        result = result.filter(p => Boolean(p.lastOut && estEstimationAStatuer(p.lastOut)))
      } else if (filterStatus === 'sortie_manquante') {
        result = result.filter(p => estSessionOuverteARegulariser(p, { jourCourant: selectedDateIsToday }))
      } else if (filterStatus === 'a_verifier') {
        result = result.filter(p => p.status === 'conflit_absence_pointage'
          || estSessionOuverteARegulariser(p, { jourCourant: selectedDateIsToday })
          || Boolean(p.lastOut && estEstimationAStatuer(p.lastOut)))
      } else {
        result = result.filter(p => p.status === filterStatus)
      }
    }

    if (filterPhotos === 'with_photo' || filterPhotos === 'with') result = result.filter(p => p.hasPhoto)
    if (filterPhotos === 'without_photo') result = result.filter(p => !p.hasPhoto)

    if (filterGPS === 'dans_zone') result = result.filter(p => p.firstIn?.is_within_zone === true)
    if (filterGPS === 'hors_zone') result = result.filter(p => p.firstIn?.is_within_zone === false)
    if (filterGPS === 'non_verifie') result = result.filter(p => p.firstIn && p.firstIn.is_within_zone === null)

    if (filterMethode === 'face') result = result.filter(p => p.hasFaceRecognition)
    if (filterMethode === 'sans_face') result = result.filter(p => !p.hasFaceRecognition && p.status === 'present')

    result.sort((a, b) => {
      switch (sortBy) {
        case 'name_asc':
          return `${a.employee.last_name}`.localeCompare(`${b.employee.last_name}`)
        case 'name_desc':
          return `${b.employee.last_name}`.localeCompare(`${a.employee.last_name}`)
        case 'arrival_asc':
          if (!a.firstIn) return 1
          if (!b.firstIn) return -1
          return a.firstIn.check_time.localeCompare(b.firstIn.check_time)
        case 'arrival_desc':
          if (!a.firstIn) return 1
          if (!b.firstIn) return -1
          return b.firstIn.check_time.localeCompare(a.firstIn.check_time)
        case 'duration_desc':
          return b.totalSecondes - a.totalSecondes
        case 'duration_asc':
          return a.totalSecondes - b.totalSecondes
        case 'status': {
          const statusOrder = { conflit_absence_pointage: 0, present: 1, en_conge: 2, jour_ferie: 3, absent: 4 }
          return (statusOrder[a.status] || 5) - (statusOrder[b.status] || 5)
        }
        case 'overtime_desc':
          return (b.overtimeData?.totalOvertimeSeconds || 0) - (a.overtimeData?.totalOvertimeSeconds || 0)
        default:
          return 0
      }
    })

    return result.map(p => ({
      ...p,
      payslipEntries: payslipIndicators.entriesFor(p.employee),
      protection: protectionPourDatePointage(p.employee.id),
      protectionEcritureBloquee: correctionPointageBloquee(p.employee.id),
    }))
  }, [state.pointages, searchQuery, filterStatus, filterPhotos, filterGPS, filterMethode, sortBy, selectedDateIsToday, payslipIndicators.entriesFor, protectionPourDatePointage, correctionPointageBloquee])

  // Groupement par statut
  const groupedPointages = useMemo(() => {
    const groups = {
      present: { label: 'Présents', emoji: '✅', color: '#10B981', items: [] },
      conflit_absence_pointage: { label: 'Conflits RH', emoji: '⚠️', color: '#F97316', items: [] },
      en_conge: { label: 'Congés / Absences justifiées', emoji: '🌴', color: '#8B5CF6', items: [] },
      jour_ferie: { label: 'Jours fériés', emoji: '🎌', color: '#8B5CF6', items: [] },
      absent: { label: 'Absents', emoji: '❌', color: '#EF4444', items: [] },
    }
    filteredAndSortedPointages.forEach(p => {
      if (groups[p.status]) {
        groups[p.status].items.push(p)
      }
    })
    return groups
  }, [filteredAndSortedPointages])

  // Anomalies
  const anomalies = useMemo(() => detectAnomalies(state.pointages), [state.pointages])
  const livePointage = useMemo(() => state.pointages
    .filter(pointage => {
      const session = pointage.openSessionIn
      if (!selectedDateIsToday || pointage.status !== 'present' || pointage.lastOut || !session) return false
      const startMs = new Date(session.check_time).getTime()
      const ageSeconds = (Date.now() - startMs) / 1000
      // Une session ouverte depuis plus de 18 h est une anomalie à régulariser,
      // pas un chronomètre qu'on doit laisser courir dans le bandeau.
      return Number.isFinite(startMs) && ageSeconds >= 0 && ageSeconds <= 18 * 3600
    })
    .sort((a, b) => new Date(b.openSessionIn?.check_time || b.firstIn?.check_time || 0).getTime() - new Date(a.openSessionIn?.check_time || a.firstIn?.check_time || 0).getTime())[0] || null,
  [selectedDateIsToday, state.pointages])
  const selectedPointage = useMemo(() => selectedHeroEmployeeId
    ? state.pointages.find(pointage => pointage.employee?.id === selectedHeroEmployeeId) || inspectedPointage
    : null,
  [inspectedPointage, selectedHeroEmployeeId, state.pointages])
  const handleSelectPointage = useCallback(pointage => {
    if (!pointage?.employee?.id) return
    setSelectedHeroEmployeeId(pointage.employee.id)
    setInspectedPointage(pointage)
  }, [])
  const mostRecentPointage = useMemo(() => {
    const timestampFor = pointage => (pointage.attendances || [])
      .reduce((latest, attendance) => Math.max(latest, new Date(attendance.check_time || 0).getTime()), 0)
    return state.pointages
      .filter(pointage => (pointage.attendances || []).length > 0 || pointage.firstIn || pointage.lastOut)
      .sort((a, b) => timestampFor(b) - timestampFor(a))[0] || null
  }, [state.pointages])
  const pointageForHero = selectedPointage || livePointage || mostRecentPointage
  const pointageHeroMode = selectedPointage ? 'selected' : livePointage ? 'live' : 'recent'

  // Stats
  const stats = useMemo(
    () => calculateEnrichedStats(state.pointages),
    [state.pointages]
  )

  // ═══════════════════════════════════════════════════════════
  // 🎬 ACTIONS
  // ═══════════════════════════════════════════════════════════
  const changeDate = (days) => {
    const date = new Date(selectedDate)
    date.setDate(date.getDate() + days)
    updateFilter('date', date.toISOString().split('T')[0])
  }

  const formatDate = (dateStr) => {
    return new Date(dateStr).toLocaleDateString('fr-FR', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    })
  }

  const getAdminName = (adminId) => {
    if (!adminId) return null
    const admin = state.adminsMap[adminId]
    return admin ? admin.fullName : adminId.substring(0, 8) + '...'
  }

  const getMethodeDisplay = (method) => {
    switch (method) {
      case 'face': return { icon: '👤', label: 'Visage' }
      case 'pin_face': return { icon: '🔢👤', label: 'PIN+Visage' }
      case 'qr_code': return { icon: '📷', label: 'QR Code' }
      case 'qr_photo': return { icon: '📷', label: 'QR+Photo' }
      case 'pin_photo': return { icon: '🔢📸', label: 'PIN+Photo' }
      default: return { icon: '🔢', label: 'PIN' }
    }
  }

  // Photos
  const openPhotoModal = (attendance, employee) => {
    const photo = attendance.pointages_photos?.[0]
    if (photo) {
      dispatch({
        type: 'OPEN_PHOTO_MODAL',
        payload: { ...photo, employee, attendance, check_time: attendance.check_time, check_type: attendance.check_type }
      })
    }
  }

  const handleDeletePhoto = async () => {
    if (bloquerActionRecette()) return
    if (!state.photoToDelete) return
    dispatch({ type: 'SET_LOADING', payload: true })
    try {
      const urlParts = state.photoToDelete.photo_url.split('/attendance-photos/')
      const filePath = urlParts[1]
      if (filePath) await supabase.storage.from('attendance-photos').remove([filePath])
      const { error } = await supabase.from('pointages_photos').delete().eq('id', state.photoToDelete.id)
      if (error) throw error
      toast.success('Photo supprimée')
      dispatch({ type: 'CLOSE_PHOTO_MODAL' })
      dispatch({ type: 'CLOSE_DELETE_PHOTO_MODAL' })
      loadPointages()
    } catch {
      toast.error('Erreur lors de la suppression')
    }
    dispatch({ type: 'SET_LOADING', payload: false })
  }

  // Suppression
  const getDeleteTargetName = () => {
    if (!state.itemToDelete) return ''
    const p = state.pointages.find(p => p.employee.id === state.itemToDelete)
    return p ? `${p.employee.first_name} ${p.employee.last_name}` : ''
  }

  const isDeleteConfirmed = () => {
    const target = getDeleteTargetName()
    return state.deleteConfirmText.trim().toLowerCase() === target.toLowerCase()
  }

  const handleDelete = async () => {
    if (bloquerActionRecette()) return
    if (!state.itemToDelete || !isDeleteConfirmed()) return
    if (correctionPointageBloquee(state.itemToDelete)) {
      toast.error('Protection paie active ou indisponible : la suppression du jour est bloquée.')
      dispatch({ type: 'CLOSE_DELETE_MODAL' })
      return
    }
    dispatch({ type: 'SET_LOADING', payload: true })
    try {
      const startOfDay = `${selectedDate}T00:00:00`
      const endOfDay = `${selectedDate}T23:59:59`
      const { error } = await supabase.from('attendances').delete()
        .eq('employee_id', state.itemToDelete)
        .gte('check_time', startOfDay).lte('check_time', endOfDay)
      if (error) throw error
      toast.success('Pointages supprimés')
      loadPointages()
      dispatch({ type: 'CLOSE_DELETE_MODAL' })
    } catch {
      toast.error('Impossible de supprimer')
    }
    dispatch({ type: 'SET_LOADING', payload: false })
  }

  const handleEditClick = async (empOrPointage) => {
    if (bloquerActionRecette()) return
    const employeeId =
      typeof empOrPointage === 'object' && empOrPointage !== null
        ? empOrPointage.employee?.id || empOrPointage.id
        : empOrPointage

    if (!employeeId) return
    const p = state.pointages.find(p => p.employee.id === employeeId)
    if (correctionPointageBloquee(employeeId)) {
      toast.error('Protection paie active ou indisponible : aucune correction n’a été ouverte.')
      return
    }
    if (!canEditPointages) {
      dispatch({ type: 'OPEN_UPGRADE_MODAL', payload: 'Modification des Pointages' })
      return
    }
    if (p && p.attendances.length > 0) {
      const modifiedAtts = p.attendances.filter(a => a.modifie_le)
      if (modifiedAtts.length > 0) {
        const latestModified = modifiedAtts.sort((a, b) =>
          new Date(b.modifie_le) - new Date(a.modifie_le)
        )[0]
        try {
          const { data: freshAtt } = await supabase
            .from('attendances')
            .select('modifie_le')
            .eq('id', latestModified.id)
            .single()

          if (freshAtt && freshAtt.modifie_le !== latestModified.modifie_le) {
            toast.error('Ce pointage a été modifié par quelqu\'un d\'autre. Rechargement...', { duration: 4000 })
            loadPointages()
            return
          }
          if (!freshAtt) throw new Error('Pointage introuvable pendant la vérification')
        } catch {
          toast.error('Impossible de vérifier le pointage. Réessayez après actualisation.', { duration: 4000 })
          return
        }
      }
    }
    dispatch({ type: 'OPEN_MODIFIER_MODAL', payload: employeeId })
  }

  // Conflits
  const canManageConflict = !semaineVersionneeInterne && ['admin', 'manager', 'super_admin'].includes(admin?.role)

  const resolveConflict = async (action) => {
    if (bloquerActionRecette()) return
    if (!state.selectedConflict?.conflictData) return
    const employeeId = state.selectedConflict.employee?.id || state.selectedConflict.employeeId
    if (employeeId && correctionPointageBloquee(employeeId)) {
      toast.error('Protection paie active ou indisponible : la résolution de ce conflit est bloquée.')
      return
    }
    dispatch({ type: 'SET_RESOLVING_CONFLICT', payload: true })
    try {
      const conflictId = state.selectedConflict.conflictData.id
      const absenceId = state.selectedConflict.employeeAbsence?.id

      if (action === 'kept_absence') {
        const { error } = await supabase.from('attendance_conflicts').update({
          status: 'resolved', resolution_action: 'kept_absence',
          notes: state.conflictNote || 'Absence maintenue',
          resolved_by: admin.id, resolved_at: new Date().toISOString()
        }).eq('id', conflictId)
        if (error) throw error
        toast.success('Conflit résolu')
      } else if (action === 'cancelled_absence') {
        if (absenceId) {
          const { error: delErr } = await supabase.from('absences').delete().eq('id', absenceId)
          if (delErr) throw delErr
        }
        const { error } = await supabase.from('attendance_conflicts').update({
          status: 'resolved', resolution_action: 'cancelled_absence',
          notes: state.conflictNote || 'Absence annulée',
          resolved_by: admin.id, resolved_at: new Date().toISOString()
        }).eq('id', conflictId)
        if (error) throw error
        toast.success('Conflit résolu')
      } else if (action === 'ignored_conflict') {
        const { error } = await supabase.from('attendance_conflicts').update({
          status: 'ignored', resolution_action: 'ignored_conflict',
          notes: state.conflictNote || 'Conflit ignoré',
          resolved_by: admin.id, resolved_at: new Date().toISOString()
        }).eq('id', conflictId)
        if (error) throw error
        toast.success('Conflit ignoré')
      }
      dispatch({ type: 'CLOSE_CONFLICT_MODAL' })
      loadPointages()
    } catch {
      toast.error('Erreur lors de la résolution')
    }
    dispatch({ type: 'SET_RESOLVING_CONFLICT', payload: false })
  }

  // Partage WhatsApp
  const handleShareEmployee = (pointage) => {
    if (bloquerActionRecette()) return
    const message = generateWhatsAppMessage(pointage, selectedDate)
    dispatch({ type: 'OPEN_SHARE_MODAL', payload: { type: 'employee', pointage, message } })
  }


  const handleShareDailyReport = () => {
    if (bloquerActionRecette()) return
    const entrepriseName = selectedEntrepriseId !== 'all'
      ? state.entreprises.find(e => e.id === selectedEntrepriseId)?.name || ''
      : ''
    const message = generateDailyReportMessage(stats, filteredAndSortedPointages, selectedDate, entrepriseName)
    dispatch({ type: 'OPEN_SHARE_MODAL', payload: { type: 'report', message } })
  }

  const copyToClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Copié dans le presse-papier')
    } catch {
      toast.error('Impossible de copier')
    }
  }

  // Export CSV
  const exportCSV = () => {
    if (bloquerActionRecette()) return
    const headers = [
      'Matricule', 'Nom', 'Prénom', 'Poste', 'Entrée', 'Sortie',
      'Temps total', 'Nb sessions', 'Statut', 'Méthode', 'Reco Faciale',
      'Score Facial', 'Liveness', 'Photo', 'Oubli Badge', 'Dans Zone GPS',
      'Distance (m)', 'Précision GPS (m)', 'Conflit', 'Modifié', 'Modifié par', 'Notes',
      ...(hasOvertimeFeature ? ['Heures Sup', 'H.Sup Majorées', 'Taux Normal', 'Taux Majoré'] : [])
    ]

    const escape = (v) => {
      if (v == null) return ''
      const s = String(v)
      return s.includes(',') || s.includes('"') || s.includes('\n') || s.includes(';')
        ? `"${s.replace(/"/g, '""')}"` : s
    }

    const rows = filteredAndSortedPointages.map(p => {
      const modifiedBy = p.attendances.find(a => a.modifie_par)?.modifie_par
      return [
        escape(p.employee.matricule),
        escape(p.employee.last_name),
        escape(p.employee.first_name),
        escape(p.employee.position),
        escape(formaterHeureLocale(p.firstIn?.check_time)),
        escape(formaterHeureLocale(p.lastOut?.check_time)),
        escape(formaterDureeComplete(p.totalSecondes)),
        p.validPairs?.length || 0,
        escape(p.status === 'present' ? 'Présent'
          : p.status === 'en_conge' ? 'En congé'
            : p.status === 'jour_ferie' ? 'Jour férié'
              : p.status === 'conflit_absence_pointage' ? 'Conflit'
                : p.status === 'nuit_rattachee' ? 'Fin de garde de nuit'
                  : 'Absent'),
        escape(p.firstIn?.method || ''),
        p.hasFaceRecognition ? 'Oui' : 'Non',
        p.firstIn?.face_score ? (p.firstIn.face_score * 100).toFixed(0) + '%' : '',
        p.firstIn?.liveness_passed === true ? 'OK' : p.firstIn?.liveness_passed === false ? 'KO' : '',
        p.hasPhoto ? 'Oui' : 'Non',
        //  « Oubli Badge » — MÊME prédicat que le compteur de l'écran
        //  (estJourneeOubliBadge) : Oui = aucune sortie réelle (arrivée seule,
        //  supposition ⏳ à statuer, ou supposition 🚫 écartée) ; Non = journée
        //  fermée (vrai badge, validée, ou remplacée).
        estJourneeOubliBadge(p.attendances) ? 'Oui' : 'Non',
        p.firstIn?.is_within_zone === true ? 'Oui' : p.firstIn?.is_within_zone === false ? 'Non' : '',
        p.firstIn?.distance_meters != null ? Math.round(p.firstIn.distance_meters) : '',
        p.firstIn?.gps_accuracy != null ? Math.round(p.firstIn.gps_accuracy) : '',
        p.status === 'conflit_absence_pointage' ? 'Oui' : 'Non',
        p.attendances.some(a => a.modifie_le) ? 'Oui' : 'Non',
        escape(modifiedBy ? getAdminName(modifiedBy) : ''),
        escape(p.attendances.find(a => a.notes)?.notes || ''),
        ...(hasOvertimeFeature ? [
          p.overtimeData?.hasOvertime ? escape(formaterDureeComplete(p.overtimeData.overtimeSeconds)) : '0',
          p.overtimeData?.overtimeMajorSeconds ? escape(formaterDureeComplete(p.overtimeData.overtimeMajorSeconds)) : '0',
          p.overtimeData?.hasOvertime ? `${p.overtimeData.rateApplied}%` : '',
          p.overtimeData?.overtimeMajorSeconds ? `${p.overtimeData.rateMajorApplied}%` : '',
        ] : [])
      ]
    })

    const BOM = '\uFEFF'
    const csvContent = BOM + [headers.join(';'), ...rows.map(row => row.join(';'))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `pointages_${selectedDate}.csv`
    link.click()
  }

  // ═══════════════════════════════════════════════════════════
  // 🎨 RENDER
  // ═══════════════════════════════════════════════════════════

  // Les erreurs appartiennent elles aussi à une identité, entreprise et date.
  const erreurAffichee = semaineVersionneeInterne && state.cleErreurTransition !== cleLectureTransition ? null : state.error
  const sidebarPointages = admin ? (
    <SidebarUnique
      admin={admin}
      sections={sectionsNavigationPointages}
      nomAdmin={admin.name || admin.email || 'Administrateur'}
      initialeAdmin={(admin.name || admin.email || 'A').charAt(0).toUpperCase()}
      darkMode={darkMode}
      surTheme={toggleTheme}
      surDeconnexion={deconnecterDepuisSidebar}
      entreprises={entreprisesSidebar}
      entrepriseActive={entrepriseActivePointages}
      surEntreprise={selectionnerEntrepriseSidebar}
    />
  ) : null
  // First-visit illustration only; real requests and errors never wait for the artwork.
  if (!erreurAffichee && semaineVersionneeInterne && (state.loading || state.cleLectureTransition !== cleLectureTransition)) {
    return <PointagesLoadingScreen darkMode={darkMode} dataReady={false} onIntroDone={minLoadingDone ? undefined : finishLoadingIntro} onSkip={minLoadingDone ? undefined : finishLoadingIntro} />
  }
  if (!semaineVersionneeInterne) {
    if (!state.error && ((state.loading && !state.pointages.length) || !minLoadingDone)) {
      return <PointagesLoadingScreen darkMode={darkMode} dataReady={!state.loading} onIntroDone={minLoadingDone ? undefined : finishLoadingIntro} onSkip={minLoadingDone ? undefined : finishLoadingIntro} />
    }
  } else if (!erreurAffichee && !minLoadingDone) {
    return <PointagesLoadingScreen darkMode={darkMode} dataReady={!state.loading} onIntroDone={finishLoadingIntro} onSkip={finishLoadingIntro} />
  }

  // État d'erreur
  if (erreurAffichee) {
    return (
      <CoqueAdmin sidebar={sidebarPointages}>
        <div className="pointages-afrotech-shell" data-theme={darkMode ? 'dark' : 'light'} style={styles.container}>
        <main style={styles.main}>
          <div style={styles.errorContainer}>
            <div style={styles.errorIcon}><AlertTriangle size={48} color="#EF4444" /></div>
            <h2 style={styles.errorTitle}>Erreur de chargement</h2>
            <p style={styles.errorMessage}>{erreurAffichee}</p>
            <button onClick={loadPointages} style={styles.retryBtn}>
              <RefreshCw size={18} />
              <span>Réessayer</span>
            </button>
          </div>
        </main>
        <PageCulturalBand pathname="/pointages" placement="bottom"/>
        </div>
      </CoqueAdmin>
    )
  }

  const activeFiltersCount = [
    searchQuery, filterStatus !== 'tous', filterPhotos !== 'all',
    filterGPS !== 'tous', filterMethode !== 'toutes'
  ].filter(Boolean).length

  const anomaliesCritical = anomalies.filter(a => a.severity === 'critical')

  return (
    <>
      <style>{componentCSS}</style>

      <CoqueAdmin sidebar={sidebarPointages}>
        <div className="pointages-afrotech-shell" data-theme={darkMode ? 'dark' : 'light'} style={styles.container}>
        {/* Offline banner */}
        {!state.isOnline && (
          <div style={styles.offlineBanner} role="alert">
            <WifiOff size={18} />
            <span>Vous êtes hors-ligne</span>
          </div>
        )}

        <main style={styles.main}>
          {semaineVersionneeInterne && <p role="status">Recette interne en lecture seule : les calculs incomplets sont refusés et aucun export n’est disponible.</p>}
          <PointagesCulturalHero
            voyant={{ ...voyantPointages, surface: '.pointages-binder', onConsulter: (cible) => {
              if (cible.path.split(/[?#]/)[0] !== '/pointages') { navigate(cible.path); return }
              setSearchParams(prev => {
                const next = new URLSearchParams(prev)
                for (const filtre of ['q', 'photos', 'gps', 'methode', 'status']) next.delete(filtre)
                if (cible.date) next.set('date', cible.date)
                return next
              })
              if (!state.showAlertsPanel) dispatch({ type: 'TOGGLE_ALERTS_PANEL' })
              rejoindreListeMessager('[aria-label="Alertes du jour"], [data-pointages-liste]')
            } }}
            formattedDate={formatDate(selectedDate)}
            companyName={pointageForHero?.employee?.enterprises?.name || admin?.selectedEnterprise?.name || (selectedEntrepriseId !== 'all' ? state.entreprises.find(e => e.id === selectedEntrepriseId)?.name : '')}
            displayPointage={pointageForHero}
            displayMode={pointageHeroMode}
            isCurrentDay={selectedDateIsToday}
            onBack={() => navigate(-1)}
          />

          {/* ═══ TÉMOIN DU DIRECT ═══
              Il ne dit pas « ça devrait marcher », il dit CE QUI SE PASSE.
              Un écran qui se croit en direct et ne l'est pas, c'est le
              défaut qui nous a coûté plusieurs jours de doute. */}
          <div
            data-testid="pointages-etat-direct"
            data-etat={etatDirect}
            title={presenterEtat(etatDirect).aide}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              alignSelf: 'flex-start',
              margin: '0 0 10px 2px',
              padding: '5px 11px 5px 9px',
              borderRadius: 999,
              fontSize: 11, fontWeight: 700, letterSpacing: 0.2,
              background: etatDirect === 'direct'
                ? 'var(--pt-good-soft)'
                : etatDirect === 'fige'
                  ? 'var(--pt-danger-soft)'
                  : 'var(--pt-copper-soft)',
              color: etatDirect === 'direct'
                ? 'var(--pt-good)'
                : etatDirect === 'fige'
                  ? 'var(--pt-danger)'
                  : 'var(--pt-copper-strong)',
              border: '1px solid var(--pt-line)',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 7, height: 7, borderRadius: 999,
                background: 'currentColor',
                opacity: etatDirect === 'direct' ? 1 : 0.55,
              }}
            />
            {presenterEtat(etatDirect).libelle}
          </div>

          {/* ═══ 4 KPI OPÉRATIONNELS ET FILTRABLES ═══ */}
          <PointagesExecutiveKpis
            stats={stats}
            pointages={state.pointages}
            selectedDateIsToday={selectedDateIsToday}
            filterStatus={filterStatus}
            moduleVisibility={modulesAnalysePointages}
            onUpdateFilter={updateFilter}
          />

          {/* ═══ 2 VRAIS GRAPHIQUES D'ANALYSE (FLUX HORAIRE & MÉTHODES) ═══ */}
          <PointagesAnalyticsCharts
            pointages={state.pointages}
          />

          <PointagesLivePulseRibbon
            pointages={filteredAndSortedPointages}
            selectedDate={selectedDate}
            selectedEmployeeId={selectedHeroEmployeeId}
            onSelectPointage={handleSelectPointage}
          />

          {/* ═══ PANNEAU ALERTES ═══ */}
          {state.showAlertsPanel && anomalies.length > 0 && (
            <AlertsPanel
              anomalies={anomalies}
              onClose={() => dispatch({ type: 'TOGGLE_ALERTS_PANEL' })}
            />
          )}

          {/* ═══ FILTRES ═══ */}
          <FiltersSection
            selectedDate={selectedDate}
            selectedEntrepriseId={selectedEntrepriseId}
            searchQuery={searchQuery}
            filterStatus={filterStatus}
            filterMethode={filterMethode}
            filterPhotos={filterPhotos}
            filterGPS={filterGPS}
            sortBy={sortBy}
            entreprises={state.entreprises}
            admin={admin}
            hasOvertimeFeature={hasOvertimeFeature}
            activeFiltersCount={activeFiltersCount}
            loading={state.loading}
            onChangeDate={changeDate}
            onUpdateFilter={updateFilter}
            onExportCSV={exportCSV}
            onImport={() => { if (!bloquerActionRecette()) setAfficherImport(true) }}
            onRefresh={loadPointages}
            onResetFilters={() => {
              setSearchParams(prev => {
                const next = new URLSearchParams()
                if (prev.get('date')) next.set('date', prev.get('date'))
                if (prev.get('entreprise')) next.set('entreprise', prev.get('entreprise'))
                return next
              }, { replace: true })
            }}
          />

          {/* ═══ LISTE HEADER (SÉLECTEUR DE VUE SANS DOUBLON) ═══ */}
          <div style={styles.listHeader} data-pointages-liste>
            <div style={styles.listHeaderLeft}>
              <div style={styles.listHeaderIcon}>
                <Users size={18} color="#F59E0B" />
              </div>
              <h3 style={styles.listTitle}>
                Détail des présences
                <span style={styles.listCount}>{filteredAndSortedPointages.length}</span>
                {filteredAndSortedPointages.length !== state.pointages.length && (
                  <span style={styles.listFiltered}>/ {state.pointages.length}</span>
                )}
              </h3>
            </div>
            <div style={styles.listHeaderRight}>
              <div style={{ display: 'inline-flex', gap: 4 }}>
                <button
                  type="button"
                  onClick={() => updateFilter('view', 'passport')}
                  style={{
                    ...styles.viewToggleBtn,
                    ...(viewMode === 'passport' ? { borderColor: 'var(--pt-copper)', color: 'var(--pt-copper-strong)', background: 'var(--pt-copper-soft)' } : {}),
                  }}
                >
                  <span>Passeports</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateFilter('view', 'grouped')}
                  style={{
                    ...styles.viewToggleBtn,
                    ...(viewMode === 'grouped' ? { borderColor: 'var(--pt-copper)', color: 'var(--pt-copper-strong)', background: 'var(--pt-copper-soft)' } : {}),
                  }}
                >
                  <BarChart3 size={14} />
                  <span className="desktop-only">Groupée</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateFilter('view', 'list')}
                  style={{
                    ...styles.viewToggleBtn,
                    ...(viewMode === 'list' ? { borderColor: 'var(--pt-copper)', color: 'var(--pt-copper-strong)', background: 'var(--pt-copper-soft)' } : {}),
                  }}
                >
                  <Users size={14} />
                  <span className="desktop-only">Liste</span>
                </button>
              </div>
              {state.loading && state.pointages.length > 0 && (
                <RefreshCw size={16} className="spin-icon" color="#F59E0B" />
              )}
            </div>
          </div>

          <PayslipIndicatorStatus status={payslipIndicators}/>
          {/* ═══ LISTE DES POINTAGES (1 SEULE VUE ACTIVE : PASSEPORT, GROUPÉE OU LISTE) ═══ */}
          {filteredAndSortedPointages.length === 0 ? (
            <EmptyState
              searchQuery={searchQuery}
              activeFiltersCount={activeFiltersCount}
              onResetFilters={() => {
                setSearchParams(prev => {
                  const next = new URLSearchParams()
                  if (prev.get('date')) next.set('date', prev.get('date'))
                  if (prev.get('entreprise')) next.set('entreprise', prev.get('entreprise'))
                  return next
                }, { replace: true })
              }}
            />
          ) : viewMode === 'passport' ? (
            <PointagesPassportGrid
              pointages={filteredAndSortedPointages}
              selectedDate={selectedDate}
              selectedEmployeeId={selectedHeroEmployeeId}
              hasOvertimeFeature={hasOvertimeFeature}
              onSelectPointage={handleSelectPointage}
              onOpenEmployeeFiche={(p) => setFicheEmployeeTarget(p)}
              onExamineEstimation={(p) => setEstimationModalTarget(p)}
            />
          ) : viewMode === 'grouped' ? (
            <GroupedList
              groups={groupedPointages}
              expandedGroups={state.expandedGroups}
              expandedCards={state.expandedCards}
              canEdit={canEditPointages}
              statuerEstimation={statuerEstimation}
              estimationEnCours={estimationEnCours}
              canManageConflict={canManageConflict}
              hasOvertimeFeature={hasOvertimeFeature}
              anomalies={anomalies}
              onToggleGroup={(status) => dispatch({ type: 'TOGGLE_GROUP_EXPANDED', payload: status })}
              onToggleCard={(id) => dispatch({ type: 'TOGGLE_CARD_EXPANDED', payload: id })}
              selectedEmployeeId={selectedHeroEmployeeId}
              onSelectPointage={handleSelectPointage}
              onEdit={handleEditClick}
              onDelete={(id) => dispatch({ type: 'OPEN_DELETE_MODAL', payload: id })}
              onConflict={(p) => dispatch({ type: 'OPEN_CONFLICT_MODAL', payload: p })}
              onPhotoClick={openPhotoModal}
              onShare={handleShareEmployee}
              getMethodeDisplay={getMethodeDisplay}
              getAdminName={getAdminName}
            />
          ) : (
            <FlatList
              pointages={filteredAndSortedPointages}
              expandedCards={state.expandedCards}
              canEdit={canEditPointages}
              statuerEstimation={statuerEstimation}
              estimationEnCours={estimationEnCours}
              canManageConflict={canManageConflict}
              hasOvertimeFeature={hasOvertimeFeature}
              anomalies={anomalies}
              onToggleCard={(id) => dispatch({ type: 'TOGGLE_CARD_EXPANDED', payload: id })}
              selectedEmployeeId={selectedHeroEmployeeId}
              onSelectPointage={handleSelectPointage}
              onEdit={handleEditClick}
              onDelete={(id) => dispatch({ type: 'OPEN_DELETE_MODAL', payload: id })}
              onConflict={(p) => dispatch({ type: 'OPEN_CONFLICT_MODAL', payload: p })}
              onPhotoClick={openPhotoModal}
              onShare={handleShareEmployee}
              getMethodeDisplay={getMethodeDisplay}
              getAdminName={getAdminName}
            />
          )}
        </main>
        <PageCulturalBand pathname="/pointages" placement="bottom"/>

          {/* ═══ TIROIR D'INSPECTION RAPIDE (SLIDE-OVER) ═══ */}
          <PointagesSlideOverDrawer
            pointage={inspectedPointage}
            canEdit={canEditPointages}
            isInert={Boolean(estimationModalTarget)}
            onModify={handleEditClick}
            onOpenEmployeeFiche={(p) => setFicheEmployeeTarget(p)}
            onExamineEstimation={(p) => setEstimationModalTarget(p)}
            onShareEmployee={handleShareEmployee}
            onClose={() => setInspectedPointage(null)}
          />

          {/* ═══ FENÊTRE DÉDIÉE : EXAMINER LA SORTIE PRÉSUMÉE ═══ */}
          {estimationModalTarget && (
            <ExaminerEstimationModal
              pointage={estimationModalTarget}
              selectedDate={selectedDate}
              canEdit={canEditPointages}
              statuerEstimation={statuerEstimation}
              estimationEnCours={estimationEnCours}
              onModify={handleEditClick}
              onClose={() => setEstimationModalTarget(null)}
            />
          )}

          {/* ═══ FICHE DE L'EMPLOYÉ (SANS QUITTER LA PAGE POINTAGES) ═══ */}
          {ficheEmployeeTarget && (
            <FicheEmployeModal
              employee={ficheEmployeeTarget.employee}
              scheduleInfo={ficheEmployeeTarget.scheduleInfo}
              canEdit={canEditPointages}
              onClose={() => setFicheEmployeeTarget(null)}
              onSaved={loadPointages}
            />
          )}

          {/* ═══ MODALS ═══ */}

        {/* Modal Suppression */}
        {state.showDeleteModal && (
          <DeleteModal
            targetName={getDeleteTargetName()}
            confirmText={state.deleteConfirmText}
            isConfirmed={isDeleteConfirmed()}
            selectedDate={selectedDate}
            formatDate={formatDate}
            onConfirmTextChange={(t) => dispatch({ type: 'SET_DELETE_CONFIRM_TEXT', payload: t })}
            onCancel={() => dispatch({ type: 'CLOSE_DELETE_MODAL' })}
            onConfirm={handleDelete}
          />
        )}

        {/* Modal Photo */}
        {state.showPhotoModal && state.selectedPhoto && (
          <PhotoModal
            photo={state.selectedPhoto}
            onClose={() => dispatch({ type: 'CLOSE_PHOTO_MODAL' })}
            onDelete={() => dispatch({ type: 'OPEN_DELETE_PHOTO_MODAL', payload: state.selectedPhoto })}
          />
        )}

        {/* Modal Suppression Photo */}
        {state.showDeletePhotoModal && (
          <ConfirmModal
            icon={<Camera size={28} color="#6366F1" />}
            iconBg="rgba(99,102,241,0.15)"
            title="Supprimer la photo ?"
            text="Cette action est irréversible."
            onCancel={() => dispatch({ type: 'CLOSE_DELETE_PHOTO_MODAL' })}
            onConfirm={handleDeletePhoto}
            confirmLabel="Supprimer"
          />
        )}

        {/* Modal Upgrade */}
        {state.showUpgradeModal && (
          <UpgradeModal
            featureName={state.upgradeFeatureName}
            onClose={() => dispatch({ type: 'CLOSE_UPGRADE_MODAL' })}
          />
        )}

        {/* Modal Conflit */}
        {state.showConflictModal && state.selectedConflict && (
          <ConflictModal
            conflict={state.selectedConflict}
            conflictNote={state.conflictNote}
            resolving={state.resolvingConflict}
            onNoteChange={(n) => dispatch({ type: 'SET_CONFLICT_NOTE', payload: n })}
            onResolve={resolveConflict}
            onClose={() => dispatch({ type: 'CLOSE_CONFLICT_MODAL' })}
          />
        )}

        {/* Modal Partage WhatsApp */}
        {state.showShareModal && state.shareData && (
          <ShareModal
            data={state.shareData}
            onClose={() => dispatch({ type: 'CLOSE_SHARE_MODAL' })}
            onShareWhatsApp={(msg, phone) => shareOnWhatsApp(msg, phone)}
            onCopy={copyToClipboard}
          />
        )}

        {/* import depuis une pointeuse (fichier USB) */}
        <ImporterPointages
          open={!semaineVersionneeInterne && afficherImport}
          onClose={() => setAfficherImport(false)}
          enterpriseId={entreprisePourImport}
          onImported={() => { loadPointages(); }}
        />

        {!semaineVersionneeInterne && state.showModifierModal && (() => {
          const employeeData = state.pointages.find(p => p.employee.id === state.pointageToModify)
          return (
            <ModifierPointage
              employeeId={state.pointageToModify}
              employee={employeeData?.employee || null}
              enterpriseId={employeeData?.employee?.enterprise_id || entreprisePourImport}
              selectedDate={selectedDate}
              pointagesJournee={employeeData?.attendances || []}
              protectionBloquee={correctionPointageBloquee(state.pointageToModify)}
              onClose={() => dispatch({ type: 'CLOSE_MODIFIER_MODAL' })}
              onSuccess={loadPointages}
            />
          )
        })()}
        </div>
      </CoqueAdmin>
    </>
  )
}

// ═══════════════════════════════════════════════════════════
// 📦 SOUS-COMPOSANTS
// ═══════════════════════════════════════════════════════════

function SkeletonLoader() {
  return (
    <>
      <div className="skeleton-header">
        <div className="skeleton-bar skeleton-bar-lg"></div>
        <div className="skeleton-bar skeleton-bar-sm"></div>
      </div>
      <div className="skeleton-filters">
        {[1, 2, 3, 4].map(i => <div key={i} className="skeleton-bar skeleton-bar-filter"></div>)}
      </div>
      <div className="skeleton-stats-grid">
        {[1, 2, 3, 4, 5, 6].map(i => (
          <div key={i} className="skeleton-stat-card">
            <div className="skeleton-circle"></div>
            <div className="skeleton-stat-text">
              <div className="skeleton-bar skeleton-bar-number"></div>
              <div className="skeleton-bar skeleton-bar-label"></div>
            </div>
          </div>
        ))}
      </div>
      {[1, 2, 3, 4, 5].map(i => (
        <div key={i} className="skeleton-card" style={{ animationDelay: `${i * 0.1}s` }}>
          <div className="skeleton-card-top">
            <div className="skeleton-avatar"></div>
            <div className="skeleton-card-info">
              <div className="skeleton-bar skeleton-bar-name"></div>
              <div className="skeleton-bar skeleton-bar-meta"></div>
            </div>
            <div className="skeleton-bar skeleton-bar-badge"></div>
          </div>
        </div>
      ))}
    </>
  )
}

function AlertsPanel({ anomalies, onClose }) {
  const critical = anomalies.filter(a => a.severity === 'critical')
  const warning = anomalies.filter(a => a.severity === 'warning')
  const info = anomalies.filter(a => a.severity === 'info')

  return (
    <div style={styles.alertsPanel} role="region" aria-label="Alertes du jour">
      <div style={styles.alertsPanelHeader}>
        <div style={styles.alertsPanelTitle}>
          <AlertTriangle size={18} color="#F97316" />
          <span>Alertes du jour</span>
          <span style={styles.alertsPanelCount}>{anomalies.length}</span>
        </div>
        <button onClick={onClose} style={styles.alertsCloseBtn} aria-label="Fermer">
          <X size={16} />
        </button>
      </div>

      {critical.length > 0 && (
        <div style={styles.alertSection}>
          <div style={{ ...styles.alertSectionTitle, color: '#EF4444' }}>
            🚨 Critiques ({critical.length})
          </div>
          {critical.map((a, i) => (
            <div key={`c-${i}`} style={{ ...styles.alertItem, borderColor: 'rgba(239,68,68,0.2)' }}>
              <span style={styles.alertIcon}>{a.icon}</span>
              <div style={styles.alertContent}>
                <span style={styles.alertEmployee}>{a.employee}</span>
                <span style={styles.alertMessage}>{a.message}</span>
                <span style={styles.alertDetail}>{a.detail}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {warning.length > 0 && (
        <div style={styles.alertSection}>
          <div style={{ ...styles.alertSectionTitle, color: '#F59E0B' }}>
            ⚠️ Avertissements ({warning.length})
          </div>
          {warning.map((a, i) => (
            <div key={`w-${i}`} style={{ ...styles.alertItem, borderColor: 'rgba(245,158,11,0.2)' }}>
              <span style={styles.alertIcon}>{a.icon}</span>
              <div style={styles.alertContent}>
                <span style={styles.alertEmployee}>{a.employee}</span>
                <span style={styles.alertMessage}>{a.message}</span>
                <span style={styles.alertDetail}>{a.detail}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {info.length > 0 && (
        <div style={styles.alertSection}>
          <div style={{ ...styles.alertSectionTitle, color: '#6366F1' }}>
            ℹ️ Informations ({info.length})
          </div>
          {info.map((a, i) => (
            <div key={`i-${i}`} style={{ ...styles.alertItem, borderColor: 'rgba(99,102,241,0.15)' }}>
              <span style={styles.alertIcon}>{a.icon}</span>
              <div style={styles.alertContent}>
                <span style={styles.alertEmployee}>{a.employee}</span>
                <span style={styles.alertMessage}>{a.message}</span>
                <span style={styles.alertDetail}>{a.detail}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
function FiltersSection({
  selectedDate, selectedEntrepriseId, searchQuery,
  filterStatus, filterMethode, filterPhotos, filterGPS,
  sortBy, entreprises, admin, hasOvertimeFeature,
  activeFiltersCount, loading,
  onChangeDate, onUpdateFilter, onExportCSV, onImport, onRefresh, onResetFilters
}) {
  return (
    <div style={styles.filtersContainer}>
      {/* Navigation date */}
      <div style={styles.dateNavRow}>
        <button
          className="afro-nav-btn"
          onClick={() => onChangeDate(-1)}
          style={styles.dateNavBtn}
          aria-label="Jour précédent"
        >
          <ChevronLeft size={20} />
        </button>

        <div style={styles.dateInputWrap}>
          <Calendar size={16} color="#F59E0B" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => onUpdateFilter('date', e.target.value)}
            style={styles.dateInput}
            aria-label="Sélectionner une date"
          />
        </div>

        <button
          className="afro-nav-btn"
          onClick={() => onChangeDate(1)}
          style={styles.dateNavBtn}
          aria-label="Jour suivant"
        >
          <ChevronRight size={20} />
        </button>

        <button
          className="afro-nav-btn"
          onClick={() => onUpdateFilter('date', jourLocal(new Date()) || new Date().toISOString().split('T')[0])}
          style={{ ...styles.dateNavBtn, padding: '8px 14px', fontSize: '12px', fontWeight: '700', color: '#F59E0B' }}
          aria-label="Aujourd'hui"
        >
          Auj.
        </button>
      </div>

      {/* Barre de recherche */}
      <div style={styles.searchRow}>
        <div style={styles.searchInputWrap}>
          <Search size={16} color="#888" />
          <input
            type="text"
            placeholder="Rechercher (nom, matricule, poste)..."
            value={searchQuery}
            onChange={(e) => onUpdateFilter('q', e.target.value)}
            style={styles.searchInput}
            aria-label="Rechercher un employé"
          />
          {searchQuery && (
            <button
              onClick={() => onUpdateFilter('q', '')}
              style={styles.searchClearBtn}
              aria-label="Effacer"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {activeFiltersCount > 0 && (
          <button onClick={onResetFilters} style={styles.clearAllFiltersBtn}>
            <X size={14} />
            <span>{activeFiltersCount} filtre{activeFiltersCount > 1 ? 's' : ''}</span>
          </button>
        )}
      </div>

      {/* Filtres */}
      <div style={styles.filterRow}>
        {admin?.role === 'super_admin' && (
          <div style={styles.filterGroup}>
            <Building2 size={14} color="#F59E0B" />
            <select
              value={selectedEntrepriseId}
              onChange={(e) => onUpdateFilter('entreprise', e.target.value)}
              style={styles.filterSelect}
              aria-label="Filtrer par entreprise"
            >
              <option value="all">Toutes les entreprises</option>
              {entreprises.map(ent => (
                <option key={ent.id} value={ent.id}>{ent.name}</option>
              ))}
            </select>
          </div>
        )}

        <div style={styles.filterGroup}>
          <Filter size={14} color="#10B981" />
          <select
            value={filterStatus}
            onChange={(e) => onUpdateFilter('status', e.target.value)}
            style={styles.filterSelect}
            aria-label="Filtrer par statut"
          >
            <option value="tous">Tous les statuts</option>
            <option value="present">✓ Présents</option>
            <option value="retard">⏰ En retard</option>
            <option value="service_nuit">🌙 Services de nuit (tous)</option>
            <option value="nuit_rattachee">↩️ Fins de garde de la veille</option>
            <option value="pause_en_cours">☕ Pauses en cours</option>
            <option value="sortie_presumee">⏳ Sorties présumées à confirmer</option>
            <option value="absent">✗ Absents</option>
            <option value="en_conge">🌴 En congé</option>
            <option value="jour_ferie">🎌 Jour férié</option>
            <option value="conflit_absence_pointage">⚠ Conflits</option>
          </select>
        </div>

        <div style={styles.filterGroup}>
          <ScanFace size={14} color="#6366F1" />
          <select
            value={filterMethode}
            onChange={(e) => onUpdateFilter('methode', e.target.value)}
            style={styles.filterSelect}
            aria-label="Filtrer par méthode"
          >
            <option value="toutes">Toutes méthodes</option>
            <option value="face">👤 Reco faciale</option>
            <option value="sans_face">🔢 Sans reco</option>
          </select>
        </div>

        <div style={styles.filterGroup}>
          <Camera size={14} color="#8B5CF6" />
          <select
            value={filterPhotos}
            onChange={(e) => onUpdateFilter('photos', e.target.value)}
            style={styles.filterSelect}
            aria-label="Filtrer par photo"
          >
            <option value="all">Photos: Tous</option>
            <option value="with_photo">📸 Avec</option>
            <option value="without_photo">Sans photo</option>
          </select>
        </div>

        <div style={styles.filterGroup}>
          <MapPin size={14} color="#10B981" />
          <select
            value={filterGPS}
            onChange={(e) => onUpdateFilter('gps', e.target.value)}
            style={styles.filterSelect}
            aria-label="Filtrer par GPS"
          >
            <option value="tous">GPS: Tous</option>
            <option value="dans_zone">✓ Dans zone</option>
            <option value="hors_zone">⚠ Hors zone</option>
            <option value="non_verifie">Non vérifié</option>
          </select>
        </div>

        <div style={styles.filterGroup}>
          <ArrowUpDown size={14} color="#F59E0B" />
          <select
            value={sortBy}
            onChange={(e) => onUpdateFilter('sort', e.target.value)}
            style={styles.filterSelect}
            aria-label="Trier par"
          >
            <option value="name_asc">Nom A→Z</option>
            <option value="name_desc">Nom Z→A</option>
            <option value="arrival_asc">Arrivée ↑</option>
            <option value="arrival_desc">Arrivée ↓</option>
            <option value="duration_desc">Durée ↓</option>
            <option value="duration_asc">Durée ↑</option>
            <option value="status">Par statut</option>
            {hasOvertimeFeature && <option value="overtime_desc">H.Sup ↓</option>}
          </select>
        </div>

        <button
          className="afro-export-btn"
          onClick={onExportCSV}
          style={styles.exportBtn}
          aria-label="Exporter CSV"
        >
          <Download size={16} />
          <span className="desktop-only">CSV</span>
        </button>

        <button
          className="afro-import-btn"
          onClick={onImport}
          style={styles.importBtn}
          aria-label="Importer des pointages depuis une pointeuse"
          title="Importer un fichier de pointeuse (clé USB)"
        >
          <Upload size={16} />
          <span className="desktop-only">Importer</span>
        </button>

        <button
          className="afro-nav-btn"
          onClick={onRefresh}
          style={{ ...styles.dateNavBtn, padding: '10px' }}
          aria-label="Rafraîchir"
          disabled={loading}
        >
          <RefreshCw size={16} className={loading ? 'spin-icon' : ''} />
        </button>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
function StatsSection({ stats, hasOvertimeFeature }) {
  return (
    <div style={styles.statsSection}>
      <div style={styles.statsGrid}>
        <StatCard
          icon={<UserCheck size={22} color="#10B981" />}
          iconBg="rgba(16,185,129,0.15)"
          value={stats.presents}
          label="Présents"
          sub={`${stats.presenceRate}%`}
          subColor="#10B981"
        />
        <StatCard
          icon={<UserX size={22} color="#EF4444" />}
          iconBg="rgba(239,68,68,0.15)"
          value={stats.absents}
          label="Absents"
        />
        <StatCard
          icon={<Calendar size={22} color="#8B5CF6" />}
          iconBg="rgba(139,92,246,0.15)"
          value={stats.en_conge}
          label="En congé"
        />
        <StatCard
          icon={<Calendar size={22} color="#C084FC" />}
          iconBg="rgba(192,132,252,0.15)"
          value={stats.joursFeries}
          label="Fériés"
        />
        <StatCard
          icon={<ScanFace size={22} color="#6366F1" />}
          iconBg="rgba(99,102,241,0.15)"
          value={stats.faceCount}
          label="Reco faciale"
        />
        <StatCard
          icon={<ShieldCheck size={22} color="#F97316" />}
          iconBg="rgba(249,115,22,0.15)"
          value={stats.conflits}
          label="Conflits"
        />
        {hasOvertimeFeature && (
          <StatCard
            icon={<Timer size={22} color="#F97316" />}
            iconBg="rgba(249,115,22,0.15)"
            value={stats.overtimeCount}
            label="H. Sup"
            sub={stats.totalOvertimeSeconds > 0
              ? FeatureService.formatOvertimeDisplay(stats.totalOvertimeSeconds)
              : null}
            subColor="#F97316"
          />
        )}
      </div>

      {/* Stats détaillées */}
      <div style={styles.statsDetailRow}>
        <StatDetail icon={<Clock size={13} color="#888" />} label="Temps moyen" value={formaterDureeComplete(stats.avgWorkTime)} />
        <StatDetail icon={<LogIn size={13} color="#10B981" />} label="Arrivée moy." value={stats.avgArrivalTime} />
        <StatDetail icon={<LogOut size={13} color="#F59E0B" />} label="Départ moy." value={stats.avgDepartureTime} />
        <StatDetail icon={<AlertTriangle size={13} color="#EF4444" />} label="Oublis badge" value={stats.autoClosedCount} />
        <StatDetail icon={<Edit size={13} color="#6366F1" />} label="Modifiés" value={stats.modifiedCount} />
        {stats.outOfZoneCount > 0 && (
          <StatDetail icon={<MapPin size={13} color="#EF4444" />} label="Hors zone" value={stats.outOfZoneCount} valueColor="#EF4444" />
        )}
      </div>
    </div>
  )
}

function StatCard({ icon, iconBg, value, label, sub, subColor }) {
  return (
    <div className="afro-stat-card" style={styles.statCard}>
      <div style={{ ...styles.statIconWrap, background: iconBg }}>{icon}</div>
      <div style={styles.statContent}>
        <span style={styles.statNumber}>{value}</span>
        <span style={styles.statLabel}>{label}</span>
        {sub && (
          <span style={{
            fontSize: '11px',
            color: subColor || '#888',
            fontWeight: '700',
            fontFamily: "'SF Mono', monospace"
          }}>
            {sub}
          </span>
        )}
      </div>
    </div>
  )
}

function StatDetail({ icon, label, value, valueColor }) {
  return (
    <div style={styles.statsDetailItem}>
      {icon}
      <span style={styles.statsDetailLabel}>{label}</span>
      <span style={{ ...styles.statsDetailValue, color: valueColor || '#FFF' }}>{value}</span>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
function EmptyState({ searchQuery, activeFiltersCount, onResetFilters }) {
  return (
    <div style={styles.empty}>
      <div style={styles.emptyIcon}><Search size={48} color="#F59E0B" /></div>
      <p style={styles.emptyTitle}>
        {searchQuery ? 'Aucun résultat' : 'Aucun employé trouvé'}
      </p>
      <p style={styles.emptySubtitle}>
        {searchQuery
          ? `Aucun employé ne correspond à "${searchQuery}"`
          : 'Modifiez vos filtres ou sélectionnez une autre date'}
      </p>
      {(searchQuery || activeFiltersCount > 0) && (
        <button onClick={onResetFilters} style={styles.emptyResetBtn}>
          Réinitialiser les filtres
        </button>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
function GroupedList({
  groups, expandedGroups, expandedCards, selectedEmployeeId, onSelectPointage,
  canEdit, canManageConflict, hasOvertimeFeature, anomalies,
  statuerEstimation, estimationEnCours,
  onToggleGroup, onToggleCard, onEdit, onDelete,
  onConflict, onPhotoClick, onShare, getMethodeDisplay, getAdminName
}) {
  const groupOrder = ['conflit_absence_pointage', 'present', 'en_conge', 'jour_ferie', 'absent']

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {groupOrder.map(status => {
        const group = groups[status]
        if (!group || group.items.length === 0) return null

        const isExpanded = expandedGroups[status]

        return (
          <div key={status} style={styles.groupContainer}>
            <button
              onClick={() => onToggleGroup(status)}
              style={styles.groupHeader}
              aria-expanded={isExpanded}
            >
              <div style={styles.groupHeaderLeft}>
                <span style={styles.groupEmoji}>{group.emoji}</span>
                <span style={{ ...styles.groupLabel, color: group.color }}>
                  {group.label}
                </span>
                <span style={{
                  ...styles.groupCount,
                  background: `${group.color}15`,
                  color: group.color,
                  border: `1px solid ${group.color}30`
                }}>
                  {group.items.length}
                </span>
              </div>
              <div style={styles.groupHeaderRight}>
                {status === 'present' && group.items.length > 0 && (
                  <span style={styles.groupAvgTime}>
                    moy. {(() => {
                      const withTime = group.items.filter(p => p.totalSecondes > 0)
                      if (!withTime.length) return '--'
                      const avg = withTime.reduce((s, p) => s + p.totalSecondes, 0) / withTime.length
                      return formaterDureeComplete(avg)
                    })()}
                  </span>
                )}
                {isExpanded
                  ? <ChevronUp size={16} color="#888" />
                  : <ChevronDown size={16} color="#888" />}
              </div>
            </button>

            {isExpanded && (
              <div style={styles.groupItems}>
                {group.items.map((p, index) => (
                  <PointageCard
                    key={p.employee.id}
                    pointage={p}
                    selected={selectedEmployeeId === p.employee.id}
                    onSelect={() => onSelectPointage(p)}
                    index={index}
                    expanded={!!expandedCards[p.employee.id]}
                    canEdit={canEdit}
                    canManageConflict={canManageConflict}
                    hasOvertimeFeature={hasOvertimeFeature}
                    anomalies={anomalies.filter(a => a.employeeId === p.employee.id)}
                    onToggleExpand={() => onToggleCard(p.employee.id)}
                    onEdit={() => onEdit(p.employee.id)}
                    onDelete={() => onDelete(p.employee.id)}
                    onConflict={() => onConflict(p)}
                    onPhotoClick={(att) => onPhotoClick(att, p.employee)}
                    onShare={() => onShare(p)}
                    getMethodeDisplay={getMethodeDisplay}
                    getAdminName={getAdminName}
                    statuerEstimation={statuerEstimation}
                    estimationEnCours={estimationEnCours}
                  />
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
function FlatList({
  pointages, expandedCards, selectedEmployeeId, onSelectPointage,
  canEdit, canManageConflict, hasOvertimeFeature, anomalies,
  statuerEstimation, estimationEnCours,
  onToggleCard, onEdit, onDelete,
  onConflict, onPhotoClick, onShare, getMethodeDisplay, getAdminName
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {pointages.map((p, index) => (
        <PointageCard
          key={p.employee.id}
          pointage={p}
          selected={selectedEmployeeId === p.employee.id}
          onSelect={() => onSelectPointage(p)}
          index={index}
          expanded={!!expandedCards[p.employee.id]}
          canEdit={canEdit}
          canManageConflict={canManageConflict}
          hasOvertimeFeature={hasOvertimeFeature}
          anomalies={anomalies.filter(a => a.employeeId === p.employee.id)}
          onToggleExpand={() => onToggleCard(p.employee.id)}
          onEdit={() => onEdit(p.employee.id)}
          onDelete={() => onDelete(p.employee.id)}
          onConflict={() => onConflict(p)}
          onPhotoClick={(att) => onPhotoClick(att, p.employee)}
          onShare={() => onShare(p)}
          getMethodeDisplay={getMethodeDisplay}
          getAdminName={getAdminName}
          statuerEstimation={statuerEstimation}
          estimationEnCours={estimationEnCours}
        />
      ))}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
// `statuerEstimation` et `estimationEnCours` viennent du composant de page, via
// GroupedList et FlatList : la carte ne les déclare pas elle-même, sinon le bouton
// « Valider » référence un identifiant libre et c'est TOUTE la page qui part en
// ReferenceError (c'est ce qui est arrivé le 16/10, après la PR #6 — et `npm test`
// comme `vite build` ne le voyaient pas : voir src/services/__tests__/
// cablagePointageCard.test.js et eslint.gate.config.js).
function PointageCard({
  pointage: p, index, expanded, selected, onSelect,
  canEdit, canManageConflict, hasOvertimeFeature, anomalies,
  statuerEstimation, estimationEnCours,
  onToggleExpand, onEdit, onDelete, onConflict, onPhotoClick, onShare,
  getMethodeDisplay, getAdminName
}) {
  //  La confiance vit dans une colonne `text` (`attendances.estimation_confiance`,
  //  migration l.65) : convertie UNE fois ici, jamais multipliée à la volée —
  //  `Math.round('faible' * 100)` rendait « confiance NaN% » sur toute ligne réellement estimée.
  const confianceEstimation = formatConfianceEstimation(p.lastOut?.estimation_confiance)
  const statusConfig = {
    present: {
      color: '#10B981', bg: 'rgba(16,185,129,0.12)',
      border: 'rgba(16,185,129,0.25)', label: '✓ Présent', dotColor: '#10B981'
    },
    absent: {
      color: '#EF4444', bg: 'rgba(239,68,68,0.12)',
      border: 'rgba(239,68,68,0.25)', label: '✗ Absent', dotColor: '#EF4444'
    },
    en_conge: {
      color: '#8B5CF6', bg: 'rgba(139,92,246,0.12)', border: 'rgba(139,92,246,0.25)',
      label: `🌴 ${p.absenceReason === 'maladie' ? 'Maladie' : p.absenceReason === 'conge' ? 'Congé' : 'Absence'}`,
      dotColor: '#8B5CF6'
    },
    jour_ferie: {
      color: '#8B5CF6', bg: 'rgba(139,92,246,0.12)', border: 'rgba(139,92,246,0.25)',
      label: `🎌 ${p.holidayToday?.name || 'Jour férié'}`, dotColor: '#8B5CF6'
    },
    conflit_absence_pointage: {
      color: '#F97316', bg: 'rgba(249,115,22,0.12)', border: 'rgba(249,115,22,0.25)',
      label: `⚠ Conflit`, dotColor: '#F97316'
    },
    nuit_rattachee: {
      color: '#38BDF8', bg: 'rgba(56,189,248,0.12)', border: 'rgba(56,189,248,0.25)',
      label: `🌙 Fin de garde de nuit`, dotColor: '#38BDF8'
    }
  }

  const sc = statusConfig[p.status] || statusConfig.absent
  const methode = p.firstIn ? getMethodeDisplay(p.firstIn.method) : null
  const hasAnomalies = anomalies.length > 0
  const hasCriticalAnomaly = anomalies.some(a => a.severity === 'critical')
  const isModified = p.attendances.some(a => a.modifie_le)
  const hasMultipleSessions = (p.validPairs?.length || 0) > 1
  const modifiedEntry = p.attendances.find(a => a.modifie_le)
  const modifiedByName = modifiedEntry?.modifie_par
    ? getAdminName(modifiedEntry.modifie_par)
    : null

  // Une correction faite par l'EMPLOYÉ depuis l'application de pointage,
  // pas par un administrateur. Le détail (ancien type, nouveau type, date)
  // est conservé dans la table `attendance_corrections`.
  const correctionEmploye = p.attendances.find(a => a.modifie_par_employe)
  //  Pauses réellement effectuées + pauses présumées VALIDÉES : une pause
  //  validée reste affichée (elle ne disparaît plus), mais n'est jamais
  //  comptée comme réelle — le libellé le dit explicitement.
  const pausesVisibles = pausesVisiblesDansPointages(p.pauses)
  const presumedValidees = pausesVisibles.filter(pa => estPresumeeValidee(pa)).length
  const realPauses = (p.pauses || []).filter(pa => estPauseReelleEffectuee(pa))
  const activePause = realPauses.find(pa => pa.ouverte) || null
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!activePause) return undefined
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [activePause])

  return (
    <div
      className="afro-pointage-card"
      style={{
        ...styles.pointageCard,
        animationDelay: `${index * 0.04}s`,
        borderColor: activePause
          ? 'rgba(245,158,11,0.45)'
          : hasCriticalAnomaly
            ? 'rgba(239,68,68,0.25)'
            : p.hasFaceRecognition
              ? 'rgba(99,102,241,0.15)'
              : 'rgba(255,255,255,0.06)',
      }}
      role="button"
      tabIndex={0}
      aria-pressed={Boolean(selected)}
      onClick={(event) => { if (!event.target.closest('button, a, input, select, textarea')) onSelect?.() }}
      onKeyDown={(event) => { if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest('button, a, input, select, textarea')) { event.preventDefault(); onSelect?.() } }}
    >
      {/* TOP ROW */}
      <div style={styles.cardTopRow}>
        <div style={styles.cardLeft}>
          <div style={{ ...styles.avatar, border: `2px solid ${activePause ? '#F59E0B' : `${sc.dotColor}40`}` }}>
            {p.employee.photo_url ? (
              <img src={p.employee.photo_url} alt="" style={styles.avatarImg} />
            ) : (
              <span style={styles.avatarInitials}>
                {p.employee.first_name?.[0]}{p.employee.last_name?.[0]}
              </span>
            )}
            <div style={{ ...styles.statusDot, background: activePause ? '#F59E0B' : sc.dotColor }}></div>
          </div>

          <div style={styles.employeeInfo}>
            <PlanningPayslipBadge entries={p.payslipEntries || []}/>
            <PlanningProtectionBadge protection={p.protection} />
            {p.protectionEcritureBloquee && (
              <p role="status" style={{ color: '#9f1239', fontSize: 11, lineHeight: 1.4, margin: '4px 0' }}>
                {p.protection?.etat === 'indisponible'
                  ? 'Protection non vérifiable : les corrections et suppressions restent bloquées.'
                  : p.protection?.libelle || 'Une date liée à cette journée est protégée ; les corrections ordinaires restent bloquées.'}
              </p>
            )}
            <div style={styles.employeeNameRow}>
              <span style={styles.employeeName}>
                {p.employee.first_name} {p.employee.last_name}
              </span>
              {p.hasFaceRecognition && (
                <span className="face-badge" style={styles.faceBadge} title="Reconnaissance faciale">
                  <ScanFace size={10} /> Reco
                </span>
              )}
              {isModified && (
                <span style={styles.modifiedBadgeInline} title="Pointage modifié">✏️</span>
              )}
              {p.hasPhoto && (
                <span style={styles.photoBadgeInline} title="Photo disponible">📸</span>
              )}
            </div>
            <div style={styles.employeeMeta}>
              <span style={styles.employeeMatricule}>{p.employee.matricule}</span>
              {p.employee.position && (
                <span style={styles.employeePosition}>• {p.employee.position}</span>
              )}
              {methode && (
                <span style={styles.methodeBadge}>
                  {methode.icon} {methode.label}
                </span>
              )}
            </div>
          </div>
        </div>

        <div style={styles.cardRight}>
          {activePause && (
            <span className="pauses-v2-live-timer">
              <Timer size={12} />
              <span>☕ En pause · {formaterTempsPauseEnDirect(activePause, nowMs)}</span>
            </span>
          )}
          {hasOvertimeFeature && p.overtimeData?.hasOvertime && (
            <div className="overtime-badge" style={styles.overtimeBadge}>
              <Timer size={11} />
              <span>{FeatureService.formatOvertimeDisplay(p.overtimeData.totalOvertimeSeconds)}</span>
            </div>
          )}
          <div style={{
            ...styles.statusBadge,
            background: sc.bg,
            color: sc.color,
            border: `1px solid ${sc.border}`
          }}>
            {sc.label}
          </div>
        </div>
      </div>

      {/* PAUSES RÉELLES EN DIRECT / EFFECTUÉES */}
      {pausesVisibles.length > 0 && (
        <div
          className={`pointages-pause-inline${activePause ? ' is-live' : ''}`}
          style={{ marginTop: 10, marginBottom: 4 }}
        >
          <Timer size={13} />
          <span>
            {activePause ? (
              <>
                <strong>⏱️ En pause réelle en direct : {formaterTempsPauseEnDirect(activePause, nowMs)}</strong>
                {` (depuis ${activePause.debutHHMM})`}
              </>
            ) : (
              <>
                ☕ {pausesVisibles.length} pause{pausesVisibles.length > 1 ? 's' : ''}
                {presumedValidees > 0
                  ? ` (dont ${presumedValidees} présumée${presumedValidees > 1 ? 's' : ''} validée${presumedValidees > 1 ? 's' : ''})`
                  : ` réelle${pausesVisibles.length > 1 ? 's' : ''}`} :{' '}
                {pausesVisibles.map(pa => `${pa.debutHHMM}→${pa.finHHMM || ''} (${pa.dureeMinutes} min)`).join(' · ')}
                {p.pauseDeduitesSecondes > 0
                  ? ` · ⏸ ${formaterDureeComplete(p.pauseDeduitesSecondes)} déduit${p.pauseDeduitesSecondes > 60 ? 'es' : 'e'} du temps travaillé`
                  : ''}
              </>
            )}
          </span>
        </div>
      )}

      {/* PAUSE(S) SUPPRIMÉE(S) — ce qui a été retiré ne disparaît pas en silence */}
      {(p.pausesSupprimees || []).length > 0 && (
        <div
          className="pointages-pause-supprimee"
          title={`Pause supprimée — ${(p.pausesSupprimees || [])
            .map((l) =>
              [
                `de ${l.debut ? formaterHeureLocaleShort(l.debut) : '--:--'}`,
                `à ${l.fin ? formaterHeureLocaleShort(l.fin) : 'en cours'}`,
                l.source === 'presumee' ? 'présumée' : 'réelle',
                l.restaurable ? 'remetable' : 'non remetable',
              ].join(' · '),
            )
            .join(' | ')}`}
        >
          <Trash2 size={13} />
          <span>
            <strong>
              🗑️ Pause supprimée
              {p.pausesSupprimees.length > 1 ? ` (${p.pausesSupprimees.length})` : ''}
            </strong>
            {` · ${(p.pausesSupprimees || [])
              .map(
                (l) =>
                  `de ${l.debut ? formaterHeureLocaleShort(l.debut) : '--:--'} à ${
                    l.fin ? formaterHeureLocaleShort(l.fin) : 'en cours'
                  } (${l.source === 'presumee' ? 'présumée' : 'réelle'})`
              )
              .join(' · ')}`}
          </span>
        </div>
      )}

      {/* ANOMALIES INLINE */}
      {hasAnomalies && (
        <div style={styles.anomaliesInline}>
          {anomalies.slice(0, expanded ? anomalies.length : 2).map((a, i) => (
            <div key={i} style={{
              ...styles.anomalyChip,
              background: a.severity === 'critical'
                ? 'rgba(239,68,68,0.08)'
                : a.severity === 'warning'
                  ? 'rgba(245,158,11,0.08)'
                  : 'rgba(99,102,241,0.06)',
              borderColor: a.severity === 'critical'
                ? 'rgba(239,68,68,0.2)'
                : a.severity === 'warning'
                  ? 'rgba(245,158,11,0.2)'
                  : 'rgba(99,102,241,0.12)',
              color: a.severity === 'critical'
                ? '#EF4444'
                : a.severity === 'warning'
                  ? '#F59E0B'
                  : '#6366F1',
            }}>
              <span>{a.icon}</span>
              <span>{a.message}</span>
            </div>
          ))}
          {!expanded && anomalies.length > 2 && (
            <span style={styles.anomalyMore}>
              +{anomalies.length - 2}
            </span>
          )}
        </div>
      )}

      {/* TIME ROW */}
      {(p.status === 'present' || p.status === 'conflit_absence_pointage') && (
        <div style={styles.timeRow}>
          <div style={styles.timeBlock}>
            <div style={{ ...styles.timeIconWrap, background: 'rgba(16,185,129,0.12)' }}>
              <LogIn size={14} color="#10B981" />
            </div>
            <div style={styles.timeInfo}>
              <span style={styles.timeLabel}>Entrée</span>
              <span style={{ ...styles.timeValue, color: '#10B981' }}>
                {formaterHeureLocale(p.firstIn?.check_time)}
              </span>
            </div>
          </div>

          <div style={styles.timeSeparator}>
            <div style={styles.timeLine}></div>
            <ArrowRight size={14} color="#F59E0B" />
            <div style={styles.timeLine}></div>
          </div>

          <div style={styles.timeBlock}>
            <div style={{
              ...styles.timeIconWrap,
              background: p.lastOut?.is_auto_closed
                ? 'rgba(239,68,68,0.12)'
                : 'rgba(245,158,11,0.12)'
            }}>
              {p.lastOut?.is_auto_closed
                ? <AlertTriangle size={14} color="#EF4444" />
                : <LogOut size={14} color="#F59E0B" />}
            </div>
            <div style={styles.timeInfo}>
              <span style={{
                ...styles.timeLabel,
                color: p.lastOut?.is_auto_closed ? '#EF4444' : '#666'
              }}>
                {p.lastOut?.is_auto_closed
                  ? (p.lastOut.estimation_validee_le
                      ? 'Sortie présumée ✓'
                      : (estEstimationEcartee(p.lastOut)
                          ? 'Sortie présumée 🚫'
                          : (p.lastOut.estimation_remplacee_le
                              ? 'Sortie (estimation remplacée)'
                              : 'Sortie présumée ⏳')))
                  : 'Sortie'}
              </span>
              <span style={{
                ...styles.timeValue,
                color: p.lastOut?.is_auto_closed ? '#EF4444' : '#F59E0B'
              }}>
                {formaterHeureLocale(p.lastOut?.check_time)}
              </span>
            </div>
          </div>

          <div style={styles.durationBadge}>
            <Clock size={12} color="#F59E0B" />
            <span style={styles.durationText}>
              {formaterDureeComplete(p.totalSecondes)}
              {p.totalSecondesPresumes > 0
                ? ` (+ ${formaterDureeComplete(p.totalSecondesPresumes)} présumée)`
                : ''}
            </span>
          </div>

          {p.reglagesEnSecours && (
            <p role="status" style={{ color: '#B45309', fontSize: 12 }}>
              Réglages indisponibles : valeurs de secours utilisées. Rechargez pour réessayer.
            </p>
          )}
          {p.firstIn?.id && (!p.lastOut || estEstimationAStatuer(p.lastOut)) && !p.estimationEcartee && (
            <AnalysePointage key={p.firstIn.id} sourceId={p.sourceProposition || p.firstIn.id} currentOut={p.lastOut?.check_time || null} context={p.contexteProposition} />
          )}

          {/* 🚫 ESTIMATION ÉCARTÉE — l'admin a jugé l'heure fausse : la journée
              n'est pas fermée, rien n'est compté, et on ne re-propose pas la
              même estimation (arbitrage n°3, cas Mercia). */}
          {p.estimationEcartee && (
            <div style={{ ...styles.estimationNote, color: '#EF4444' }}>
              <Ban size={12} style={{ marginRight: 4 }} />
              Estimation du {formaterHeureLocale(p.estimationEcartee.heure)} écartée — non comptée
            </div>
          )}

          {/* ⏳ SORTIE PRÉSUMÉE — bandeau de décision (1 clic, §5).
              Disparaît dès qu'un humain a statué (validée OU écartée) ou qu'un
              vrai badge est arrivé : on ne demande jamais deux fois la même
              chose. `estEstimationAStatuer` et NON `estEstimationNonValidee` —
              cette dernière reste vraie après un Écarter (elle protège la paie)
              et gardait les boutons affichés à vie (bug du 16/10). */}
          {estEstimationAStatuer(p.lastOut) && (
            <div style={styles.estimationBar}>
              <AlertCircle size={13} color="#F59E0B" />
              <span style={styles.estimationTexte}>
                {etiquetteEstimation(p.lastOut)}
                {` · décision sur ${formaterHeureLocale(p.lastOut.check_time)}`}
                {p.lastOut.estimation_niveau === 5 ? ' · Suggestion forfaitaire +8 h, sans indice observé' : ''}
                {p.lastOut.estimation_niveau
                  ? ` · origine : niveau ${p.lastOut.estimation_niveau}` : ''}
                {confianceEstimation ? ` · confiance ${confianceEstimation}` : ''}
              </span>
              {canEdit && (
                <span style={styles.estimationActions}>
                  {p.lastOut.__contextuelle && <button type="button" style={styles.estimationBtnNo}
                    disabled={Boolean(estimationEnCours)} onClick={() => statuerEstimation(p.lastOut, 'ajuster')}>
                    Ajuster puis valider
                  </button>}
                  <button
                    type="button"
                    style={styles.estimationBtnOk}
                    disabled={Boolean(estimationEnCours)}
                    onClick={() => statuerEstimation(p.lastOut, 'valider')}
                    title="Compter cette sortie dans la paie — l'heure reste, marquée « sortie présumée »"
                  >
                    <CheckCircle2 size={12} /> Valider
                  </button>
                  <button
                    type="button"
                    style={styles.estimationBtnNo}
                    disabled={Boolean(estimationEnCours)}
                    onClick={() => statuerEstimation(p.lastOut, 'rejeter')}
                    title="Ne pas payer : cette heure disparaît des écrans (la décision reste dans l'audit)"
                  >
                    <Ban size={12} /> Écarter
                  </button>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* CONTENU ÉTENDU */}
      {expanded && (
        <>
          {/* Écarts opérationnels planning / pointage; pas de conséquence salariale automatique. */}
          {p.firstIn && p.planningEcart?.statut === 'contexte_inconnu' && (
            <div style={{ ...styles.holidayBox, borderColor: 'rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.08)' }} role="status">
              <Timer size={16} color="#D97706" aria-hidden="true" />
              <div><span style={styles.holidayTitle}>Écart constaté, contexte à confirmer</span><span style={styles.holidaySub}>Le planning ou une borne horaire fiable n’est pas disponible; aucun écart chiffré n’est calculé. Vérifiez l’horaire applicable, une autorisation, une absence ou une correction.</span></div>
            </div>
          )}
          {p.planningEcart?.statut === 'ecart_a_verifier' && (() => {
            const tol = Number(p.scheduleInfo?.toleranceMinutes) || 0
            const retard = p.planningEcart.ecartArriveeMinutes > tol ? p.planningEcart.ecartArriveeMinutes : 0
            const avance = p.planningEcart.ecartDepartMinutes > 0 ? p.planningEcart.ecartDepartMinutes : 0
            if (!retard && !avance) return null
            return <div style={{ ...styles.holidayBox, borderColor: 'rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.08)' }} role="status">
              <Timer size={16} color="#D97706" aria-hidden="true" />
              <div>
                <span style={styles.holidayTitle}>Écart constaté, contexte à confirmer</span>
                <span style={styles.holidaySub}>
                  {retard > 0 && `Arrivée ${retard} min après l’horaire prévu (${p.scheduleInfo.startTime}). `}
                  {avance > 0 && `Départ ${avance} min avant l’horaire prévu (${p.scheduleInfo.endTime}). `}
                  Vérifiez une autorisation, une absence, un changement d’horaire ou une correction du pointage.
                </span>
                <span style={{ ...styles.holidaySub, marginTop: 4 }}>Ce constat opérationnel ne déduit ni infraction ni retenue de salaire.</span>
              </div>
            </div>
          })()}

          {/* Sessions multiples */}
          {hasMultipleSessions && (
            <div style={styles.sessionsContainer}>
              <div style={styles.sessionsTitle}>
                <BarChart3 size={13} color="#6366F1" />
                <span>{p.validPairs.length} sessions</span>
              </div>
              {p.validPairs.map((pair, i) => {
                const dur = calculerDureeSecondes(pair.in.check_time, pair.out.check_time)
                return (
                  <div key={i} style={styles.sessionItem}>
                    <span style={styles.sessionIndex}>#{i + 1}</span>
                    <span style={styles.sessionTime}>
                      {formaterHeureLocale(pair.in.check_time)} → {formaterHeureLocale(pair.out.check_time)}
                    </span>
                    <span style={styles.sessionDuration}>
                      {formaterDureeComplete(dur)}
                    </span>
                    {pair.out.is_auto_closed && (
                      <span style={styles.sessionAutoClosed}>Auto</span>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* Overtime */}
          {hasOvertimeFeature && p.overtimeData?.hasOvertime && (
            <div style={styles.overtimeRow}>
              <Timer size={14} color="#F97316" />
              <div style={styles.overtimeRowInfo}>
                <span style={styles.overtimeRowTitle}>Heures supplémentaires</span>
                <div style={styles.overtimeRowDetails}>
                  <span style={styles.overtimeDetailChip}>
                    <span style={styles.overtimeDetailLabel}>Normal</span>
                    <span style={styles.overtimeDetailValue}>
                      {FeatureService.formatOvertimeDisplay(p.overtimeData.overtimeSeconds)}
                    </span>
                    <span style={styles.overtimeDetailRate}>
                      ({p.overtimeData.rateApplied}%)
                    </span>
                  </span>
                  {p.overtimeData.overtimeMajorSeconds > 0 && (
                    <span style={{
                      ...styles.overtimeDetailChip,
                      borderColor: 'rgba(239,68,68,0.2)',
                      background: 'rgba(239,68,68,0.06)'
                    }}>
                      <span style={styles.overtimeDetailLabel}>Majoré</span>
                      <span style={{ ...styles.overtimeDetailValue, color: '#EF4444' }}>
                        {FeatureService.formatOvertimeDisplay(p.overtimeData.overtimeMajorSeconds)}
                      </span>
                      <span style={{ ...styles.overtimeDetailRate, color: '#EF4444' }}>
                        ({p.overtimeData.rateMajorApplied}%)
                      </span>
                    </span>
                  )}
                  <span style={styles.overtimeTotalChip}>
                    Total: {FeatureService.formatOvertimeDisplay(p.overtimeData.totalOvertimeSeconds)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Conflit */}
          {p.status === 'conflit_absence_pointage' && (
            <div style={styles.conflictInfoBox}>
              <AlertTriangle size={16} color="#F97316" />
              <div>
                <span style={styles.conflictInfoTitle}>Conflit RH détecté</span>
                <span style={styles.conflictInfoSub}>
                  Pointage enregistré pendant une période d'absence active.
                </span>
              </div>
            </div>
          )}

          {/* Travail constaté un dimanche et/ou jour férié : signal factuel, sans conclusion juridique. */}
          {p.hasWorkedToday && (p.isSunday || p.isHolidayToday) && (
            <div style={{ ...styles.holidayBox, borderColor: 'rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.08)' }} role="status">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                {p.isHolidayToday && <span aria-hidden="true" style={{ fontSize: 17, lineHeight: 1 }}>🎌</span>}
                {p.isSunday && <CalendarDays size={17} color="#D97706" aria-hidden="true" />}
                <div>
                  <span style={styles.holidayTitle}>
                    {p.isSunday && p.isHolidayToday ? 'Dimanche · jour férié' : p.isSunday ? 'Dimanche' : 'Jour férié'} · travail pointé
                  </span>
                  <span style={styles.holidaySub}>
                    {p.isHolidayToday ? `${p.holidayToday?.name || 'Jour férié candidat'}${p.holidayCalendarSource ? ` · Source du calendrier : ${p.holidayCalendarSource}` : ' · Source du calendrier non renseignée dans la fiche pays'}. ` : ''}
                    {p.isSunday && p.sundayPlanStatus === 'repos_prevu' ? 'Le planning affecté indique un repos ce dimanche. Vérifiez toute modification ou rotation. ' : p.isSunday && p.sundayPlanStatus === 'travail_prevu' ? 'Le planning affecté indique du travail prévu ce dimanche; vérifiez le roulement et le traitement. ' : p.isSunday ? 'Le planning du dimanche n’est pas disponible ou n’est pas configuré; vérifiez le roulement. ' : ''}
                    Vérifiez aussi le repos hebdomadaire réellement pris et le traitement applicable à l’entreprise.
                  </span>
                  <span style={{ ...styles.holidaySub, marginTop: 4, opacity: 0.85 }}>
                    Ce signal décrit les pointages disponibles; il ne conclut ni à une interdiction ni à une majoration automatique.
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Jour férié non travaillé */}
          {p.status === 'jour_ferie' && (
            <div style={styles.holidayBox}>
              <Calendar size={16} color="#8B5CF6" />
              <div>
                <span style={styles.holidayTitle}>Jour férié</span>
                <span style={styles.holidaySub}>
                  {p.holidayToday?.name || 'Jour férié actif'}
                </span>
              </div>
            </div>
          )}

          {/* Reconnaissance faciale */}
          {p.hasFaceRecognition && p.status === 'present' && (
            <div style={styles.faceRow}>
              <ScanFace size={14} color="#6366F1" />
              <div style={styles.faceInfo}>
                <span style={styles.faceLabel}>Biométrique</span>
                <div style={styles.faceDetails}>
                  <span style={styles.faceBadgeRow}>👤 Reconnaissance faciale</span>
                  {p.firstIn?.face_score && (
                    <span style={styles.faceScore}>
                      Confiance : {(p.firstIn.face_score * 100).toFixed(0)}%
                    </span>
                  )}
                  {p.firstIn?.liveness_passed !== null && p.firstIn?.liveness_passed !== undefined && (
                    <span style={{
                      ...styles.faceScoreBadge,
                      background: p.firstIn.liveness_passed
                        ? 'rgba(16,185,129,0.12)'
                        : 'rgba(239,68,68,0.12)',
                      color: p.firstIn.liveness_passed ? '#10B981' : '#EF4444',
                      border: `1px solid ${p.firstIn.liveness_passed
                        ? 'rgba(16,185,129,0.25)'
                        : 'rgba(239,68,68,0.25)'}`
                    }}>
                      {p.firstIn.liveness_passed ? '✓ Liveness OK' : '⚠ Liveness KO'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Photos */}
          {p.hasPhoto && (
            <div style={styles.photosRow}>
              <div style={styles.photosLabel}>
                <Camera size={12} color="#6366F1" /> Photos
              </div>
              <div style={styles.photoThumbnails}>
                {p.attendances.filter(a => a.pointages_photos?.length > 0).map(a => (
                  <div
                    key={a.id}
                    className="afro-thumbnail"
                    style={styles.thumbnailContainer}
                    onClick={() => onPhotoClick(a)}
                    role="button"
                    tabIndex={0}
                    aria-label="Voir la photo"
                    onKeyDown={(e) => e.key === 'Enter' && onPhotoClick(a)}
                  >
                    <PhotoSignee
                      url={a.pointages_photos[0].photo_url}
                      alt="Photo pointage"
                      style={styles.thumbnail}
                    />
                    <div className="thumb-overlay" style={styles.thumbnailOverlay}>
                      <Eye size={14} color="#FFF" />
                    </div>
                    <span style={{
                      ...styles.thumbnailType,
                      background: a.check_type === 'in'
                        ? 'rgba(16,185,129,0.9)'
                        : 'rgba(245,158,11,0.9)'
                    }}>
                      {a.check_type === 'in' ? 'IN' : 'OUT'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* GPS */}
          {p.firstIn && (p.firstIn.location_lat || p.firstIn.is_within_zone !== null) && (
            <div style={styles.geoRow}>
              <MapPin size={14} color={
                p.firstIn.is_within_zone === true ? '#10B981'
                  : p.firstIn.is_within_zone === false ? '#EF4444'
                    : '#888'
              } />
              <div style={styles.geoInfo}>
                <span style={styles.geoLabel}>Position GPS</span>
                <div style={styles.geoDetails}>
                  {p.firstIn.location_lat && p.firstIn.location_lng ? (
                    <a
                      href={`https://www.google.com/maps?q=${p.firstIn.location_lat},${p.firstIn.location_lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={styles.geoLink}
                    >
                      📍 {Number(p.firstIn.location_lat).toFixed(4)}, {Number(p.firstIn.location_lng).toFixed(4)}
                    </a>
                  ) : (
                    <span style={{ color: '#666', fontSize: '12px' }}>Non disponible</span>
                  )}
                  {p.firstIn.is_within_zone !== null && p.firstIn.is_within_zone !== undefined && (
                    <span style={{
                      ...styles.geoBadge,
                      background: p.firstIn.is_within_zone
                        ? 'rgba(16,185,129,0.12)'
                        : 'rgba(239,68,68,0.12)',
                      color: p.firstIn.is_within_zone ? '#10B981' : '#EF4444',
                      border: `1px solid ${p.firstIn.is_within_zone
                        ? 'rgba(16,185,129,0.25)'
                        : 'rgba(239,68,68,0.25)'}`
                    }}>
                      {p.firstIn.is_within_zone ? '✓ Dans zone' : '⚠ Hors zone'}
                    </span>
                  )}
                  {p.firstIn.distance_meters != null && (
                    <span style={styles.geoDistance}>
                      {p.firstIn.distance_meters < 1000
                        ? `${Math.round(p.firstIn.distance_meters)}m`
                        : `${(p.firstIn.distance_meters / 1000).toFixed(1)}km`}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Provenance du pointage */}
          {(() => {
            const ref = p.firstIn || p.lastOut
            if (!ref) return null
            const d = String(ref.device_id || '')
            let libelle = null
            let couleur = '#6B7280'
            let fond = 'rgba(107,114,128,.12)'

            if (d.startsWith('ADMS ')) {
              libelle = 'Pointeuse réseau' + (d.slice(5) ? ' — ' + d.slice(5) : '')
              couleur = '#0F766E'
              fond = 'rgba(20,184,166,.12)'
            } else if (ref.method === 'import' || d.toLowerCase().startsWith('import')) {
              libelle = 'Fichier importé' + (d.replace(/^import\s*/i, '') ? ' — ' + d.replace(/^import\s*/i, '') : '')
              couleur = '#6D28D9'
              fond = 'rgba(139,92,246,.12)'
            } else if (ref.method === 'face' || ref.method === 'pin_face') {
              libelle = 'Application mobile — reconnaissance du visage'
            } else if (ref.method === 'pin') {
              libelle = 'Application mobile — code confidentiel'
            } else if (ref.method === 'qr') {
              libelle = 'Application mobile — badge'
            } else if (ref.method === 'manual') {
              libelle = 'Saisie manuelle'
              couleur = '#B45309'
              fond = 'rgba(245,158,11,.14)'
            } else if (d) {
              libelle = d
            }

            if (!libelle) return null
            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                <Radio size={13} color={couleur} />
                <span style={{ ...styles.geoLabel }}>Provenance</span>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  padding: '2px 9px', borderRadius: 6, fontSize: 11.5,
                  fontWeight: 700, background: fond, color: couleur,
                }}>
                  {libelle}
                </span>
              </div>
            )
          })()}

          {/* Modification audit */}
          {isModified && modifiedEntry && (
            <div style={styles.modifiedRow}>
              <Edit size={13} color={correctionEmploye ? "#F59E0B" : "#6366F1"} />
              <span style={styles.modifiedText}>
                Modifié le{' '}
                {new Date(modifiedEntry.modifie_le).toLocaleString('fr-FR')}
                {modifiedByName && (
                  <> par <strong style={{ color: '#E5E5E5' }}>{modifiedByName}</strong></>
                )}
                {!modifiedByName && correctionEmploye && (
                  <> par <strong style={{ color: '#F59E0B' }}>l'employé</strong>
                    {' '}(depuis l'application de pointage)
                  </>
                )}
              </span>
            </div>
          )}
        </>
      )}

      {/* ACTIONS */}
      {(p.status === 'present' || p.status === 'absent' ||
        p.status === 'conflit_absence_pointage' || p.status === 'jour_ferie') && (
          <div style={styles.actionsRow}>
            <button
              onClick={(event) => { onSelect?.(); onToggleExpand(event) }}
              style={{ ...styles.expandBtn, ...(selected ? { outline: '2px solid #C88A2B', outlineOffset: 2 } : {}) }}
              aria-label={expanded ? 'Réduire' : 'Voir détails'}
              aria-expanded={expanded}
            >
              {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              <span className="desktop-only">{expanded ? 'Réduire' : 'Détails'}</span>
              {hasMultipleSessions && !expanded && (
                <span style={styles.sessionCountBadge}>
                  {p.validPairs.length} sessions
                </span>
              )}
            </button>

            <div style={styles.actionsRight}>
              <button
                onClick={onShare}
                style={styles.shareBtn}
                aria-label="Partager sur WhatsApp"
                title="Partager sur WhatsApp"
              >
                <Share2 size={15} />
                <span className="desktop-only">Partager</span>
              </button>

              {p.status === 'conflit_absence_pointage' && canManageConflict && (
                <button
                  className="afro-conflict-btn"
                  onClick={onConflict}
                  style={styles.conflictActionBtn}
                  aria-label="Gérer le conflit"
                >
                  <ShieldCheck size={15} />
                  <span className="desktop-only">Conflit</span>
                </button>
              )}

              <button
                className={`afro-action-btn ${!canEdit || p.protectionEcritureBloquee ? 'afro-locked-btn' : ''}`}
                onClick={onEdit}
                disabled={p.protectionEcritureBloquee}
                title={p.protectionEcritureBloquee ? 'Protection paie active ou indisponible : correction bloquée' : undefined}
                style={{ ...styles.editBtn, ...(!canEdit || p.protectionEcritureBloquee ? styles.editBtnLocked : {}) }}
                aria-label={p.protectionEcritureBloquee ? 'Correction bloquée par la protection paie' : canEdit ? 'Modifier' : 'Verrouillé'}
              >
                {canEdit && !p.protectionEcritureBloquee ? <Edit size={15} /> : <Lock size={15} />}
                <span className="desktop-only">
                  {p.protectionEcritureBloquee ? 'Protégé' : canEdit ? 'Modifier' : 'Verrouillé'}
                </span>
                {!canEdit && !p.protectionEcritureBloquee && <Sparkles size={10} color="#F59E0B" />}
              </button>

              {(p.status === 'present' || p.status === 'conflit_absence_pointage') && (
                <button
                  className="afro-delete-btn"
                  onClick={onDelete}
                  disabled={p.protectionEcritureBloquee}
                  title={p.protectionEcritureBloquee ? 'Protection paie active ou indisponible : suppression bloquée' : undefined}
                  style={styles.deleteBtn}
                  aria-label={p.protectionEcritureBloquee ? 'Suppression bloquée par la protection paie' : 'Supprimer'}
                >
                  <Trash2 size={15} />
                  <span className="desktop-only">Supprimer</span>
                </button>
              )}
            </div>
          </div>
        )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
// 📦 MODALS
// ═══════════════════════════════════════════════════════════
function DeleteModal({ targetName, confirmText, isConfirmed, selectedDate, formatDate, onConfirmTextChange, onCancel, onConfirm }) {
  return (
    <div style={styles.modalOverlay} role="dialog" aria-modal="true">
      <div style={styles.confirmModal}>
        <div style={styles.modalIconWrap}>
          <AlertTriangle size={28} color="#EF4444" />
        </div>
        <h3 style={styles.modalTitle}>Confirmer la suppression</h3>
        <p style={styles.modalText}>
          Vous allez supprimer <strong>tous les pointages</strong> de{' '}
          <strong style={{ color: '#F59E0B' }}>{targetName}</strong> pour le {formatDate(selectedDate)}.
        </p>
        <div style={styles.confirmInputGroup}>
          <label style={styles.confirmLabel}>
            Tapez le nom complet pour confirmer :
          </label>
          <div style={styles.confirmInputExample}>{targetName}</div>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => onConfirmTextChange(e.target.value)}
            placeholder="Tapez le nom ici..."
            autoFocus
            style={{
              ...styles.confirmInput,
              borderColor: confirmText && !isConfirmed
                ? 'rgba(239,68,68,0.5)'
                : isConfirmed
                  ? 'rgba(16,185,129,0.5)'
                  : 'rgba(255,255,255,0.1)'
            }}
          />
        </div>
        <div style={styles.modalButtons}>
          <button onClick={onCancel} style={styles.cancelBtn}>Annuler</button>
          <button
            onClick={onConfirm}
            disabled={!isConfirmed}
            style={{
              ...styles.confirmDeleteBtn,
              opacity: isConfirmed ? 1 : 0.4,
              cursor: isConfirmed ? 'pointer' : 'not-allowed',
            }}
          >
            <Trash2 size={16} /> Supprimer
          </button>
        </div>
      </div>
    </div>
  )
}

function ConfirmModal({ icon, iconBg, title, text, onCancel, onConfirm, confirmLabel }) {
  return (
    <div style={styles.modalOverlay} role="dialog" aria-modal="true">
      <div style={styles.confirmModal}>
        <div style={{ ...styles.modalIconWrap, background: iconBg }}>{icon}</div>
        <h3 style={styles.modalTitle}>{title}</h3>
        <p style={styles.modalText}>{text}</p>
        <div style={styles.modalButtons}>
          <button onClick={onCancel} style={styles.cancelBtn}>Annuler</button>
          <button onClick={onConfirm} style={styles.confirmDeleteBtn}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}

function PhotoModal({ photo, onClose, onDelete }) {
  return (
    <div style={styles.modalOverlay} onClick={onClose} role="dialog" aria-modal="true">
      <div style={styles.photoModal} onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} style={styles.closeModalBtn} aria-label="Fermer">
          <X size={20} />
        </button>
        <div style={styles.photoContainer}>
          <PhotoSignee url={photo.photo_url} alt="Photo de pointage" style={styles.fullPhoto} />
        </div>
        <div style={styles.photoModalFooter}>
          <div style={styles.photoModalInfo}>
            <span style={{ color: '#FFF', fontSize: '13px', fontWeight: '600' }}>
              {photo.employee?.first_name} {photo.employee?.last_name}
            </span>
            <span style={{ color: '#888', fontSize: '12px' }}>
              {photo.check_type === 'in' ? 'Entrée' : 'Sortie'} — {formaterHeureLocale(photo.check_time)}
            </span>
          </div>
          <button onClick={onDelete} style={styles.deletePhotoBtn}>
            <Trash2 size={14} /> Supprimer
          </button>
        </div>
      </div>
    </div>
  )
}

function UpgradeModal({ featureName, onClose }) {
  return (
    <div style={styles.modalOverlay} onClick={onClose} role="dialog" aria-modal="true">
      <div style={styles.upgradeModal} onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} style={styles.closeModalBtn} aria-label="Fermer">
          <X size={20} />
        </button>
        <div style={styles.upgradeHeader}>
          <div style={styles.upgradeIconWrap}>
            <Lock size={32} color="#F59E0B" />
          </div>
          <h2 style={styles.upgradeTitle}>Module non activé</h2>
          <p style={styles.upgradeSubtitle}>
            {featureName} nécessite l'activation du module correspondant.
          </p>
        </div>
        <div style={styles.upgradeBody}>
          <div style={styles.upgradeFeatureCard}>
            <div style={styles.upgradeFeatureIcon}>
              <Edit size={24} color="#8B5CF6" />
            </div>
            <div>
              <h4 style={styles.upgradeFeatureName}>{featureName || 'Module Premium'}</h4>
              <p style={styles.upgradeFeatureDesc}>
                Contactez votre administrateur système pour activer ce module.
              </p>
            </div>
          </div>
          <div style={styles.upgradeBenefits}>
            <p style={styles.upgradeBenefitItem}>✓ Correction des oublis de pointage</p>
            <p style={styles.upgradeBenefitItem}>✓ Historique des modifications</p>
            <p style={styles.upgradeBenefitItem}>✓ Traçabilité complète</p>
          </div>
        </div>
        <div style={styles.upgradeFooter}>
          <button onClick={onClose} style={styles.upgradeOkBtn}>J'ai compris</button>
        </div>
      </div>
    </div>
  )
}

function ConflictModal({ conflict, conflictNote, resolving, onNoteChange, onResolve, onClose }) {
  return (
    <div style={styles.modalOverlay} onClick={onClose} role="dialog" aria-modal="true">
      <div style={styles.conflictModal} onClick={(e) => e.stopPropagation()}>
        <div style={styles.conflictModalHeader}>
          <div style={styles.conflictModalTitleWrap}>
            <div style={styles.conflictModalIcon}>
              <AlertTriangle size={24} color="#F97316" />
            </div>
            <div>
              <h2 style={styles.conflictModalTitle}>Gérer le conflit</h2>
              <p style={styles.conflictModalSubtitle}>
                {conflict.employee.first_name} {conflict.employee.last_name}
              </p>
            </div>
          </div>
          <button onClick={onClose} style={styles.closeBtn} aria-label="Fermer">
            <X size={20} />
          </button>
        </div>
        <div style={styles.conflictModalBody}>
          <div style={styles.conflictSummary}>
            <div style={styles.conflictSummaryItem}>
              <span style={styles.conflictSummaryLabel}>Employé</span>
              <span style={styles.conflictSummaryValue}>
                {conflict.employee.first_name} {conflict.employee.last_name}
              </span>
            </div>
            <div style={styles.conflictSummaryItem}>
              <span style={styles.conflictSummaryLabel}>Motif absence</span>
              <span style={styles.conflictSummaryValue}>
                {conflict.absenceReason === 'maladie' ? 'Maladie'
                  : conflict.absenceReason === 'conge' ? 'Congé'
                    : conflict.absenceReason || 'Absence'}
              </span>
            </div>
            <div style={styles.conflictSummaryItem}>
              <span style={styles.conflictSummaryLabel}>Pointage</span>
              <span style={styles.conflictSummaryValue}>
                {formaterHeureLocale(conflict.firstIn?.check_time)}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={styles.fieldLabel}>Note de résolution (optionnel)</label>
            <textarea
              value={conflictNote}
              onChange={(e) => onNoteChange(e.target.value)}
              style={styles.textarea}
              placeholder="Ex: Retour anticipé validé par le responsable..."
            />
          </div>

          <div style={styles.conflictActionsList}>
            <button
              onClick={() => onResolve('kept_absence')}
              style={styles.resolveBtnKeep}
              disabled={resolving}
            >
              <CheckCircle2 size={18} />
              <div style={styles.resolveBtnTextWrap}>
                <span style={styles.resolveBtnTitle}>Maintenir l'absence</span>
                <span style={styles.resolveBtnSub}>Le pointage reste, l'absence est conservée</span>
              </div>
            </button>
            <button
              onClick={() => onResolve('cancelled_absence')}
              style={styles.resolveBtnCancel}
              disabled={resolving}
            >
              <ShieldCheck size={18} />
              <div style={styles.resolveBtnTextWrap}>
                <span style={styles.resolveBtnTitle}>Annuler l'absence</span>
                <span style={styles.resolveBtnSub}>L'absence est supprimée</span>
              </div>
            </button>
            <button
              onClick={() => onResolve('ignored_conflict')}
              style={styles.resolveBtnIgnore}
              disabled={resolving}
            >
              <Ban size={18} />
              <div style={styles.resolveBtnTextWrap}>
                <span style={styles.resolveBtnTitle}>Ignorer le conflit</span>
                <span style={styles.resolveBtnSub}>Marquer comme vu</span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function ShareModal({ data, onClose, onShareWhatsApp, onCopy }) {
  const [phone, setPhone] = useState('')
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    await onCopy(data.message)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div style={styles.modalOverlay} onClick={onClose} role="dialog" aria-modal="true">
      <div style={styles.shareModal} onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} style={styles.closeModalBtn} aria-label="Fermer">
          <X size={20} />
        </button>

        <div style={styles.shareModalHeader}>
          <div style={styles.shareModalIcon}>
            <Share2 size={24} color="#10B981" />
          </div>
          <div>
            <h2 style={styles.shareModalTitle}>
              {data.type === 'report' ? 'Partager le rapport' : 'Partager le pointage'}
            </h2>
            {data.type === 'employee' && data.pointage && (
              <p style={styles.shareModalSub}>
                {data.pointage.employee.first_name} {data.pointage.employee.last_name}
              </p>
            )}
          </div>
        </div>

        {/* Aperçu du message */}
        <div style={styles.sharePreview}>
          <pre style={styles.sharePreviewText}>{data.message}</pre>
        </div>

        {/* Numéro de téléphone optionnel */}
        <div style={styles.sharePhoneGroup}>
          <label style={styles.sharePhoneLabel}>
            <Smartphone size={14} color="#888" />
            Numéro WhatsApp (optionnel)
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+221 77 000 00 00"
            style={styles.sharePhoneInput}
          />
          <span style={styles.sharePhoneHint}>
            Laissez vide pour choisir le destinataire dans WhatsApp
          </span>
        </div>

        {/* Actions */}
        <div style={styles.shareActions}>
          <button onClick={handleCopy} style={styles.shareCopyBtn}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
            <span>{copied ? 'Copié !' : 'Copier'}</span>
          </button>
          <button
            onClick={() => {
              onShareWhatsApp(data.message, phone || null)
              onClose()
            }}
            style={styles.shareWhatsAppBtn}
          >
            <MessageCircle size={18} />
            <span>Envoyer sur WhatsApp</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
// 🎨 CSS
// ═══════════════════════════════════════════════════════════
const skeletonCSS = `
  @keyframes shimmer {
    0% { background-position: -200% 0; }
    100% { background-position: 200% 0; }
  }
  @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }

  .skeleton-bar {
    background: linear-gradient(90deg,
      rgba(255,255,255,0.04) 25%,
      rgba(255,255,255,0.08) 50%,
      rgba(255,255,255,0.04) 75%
    );
    background-size: 200% 100%;
    animation: shimmer 1.5s infinite;
    border-radius: 8px;
  }
  .skeleton-header {
    padding: 20px 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 300px;
  }
  .skeleton-bar-lg { height: 28px; width: 260px; }
  .skeleton-bar-sm { height: 16px; width: 180px; }
  .skeleton-filters {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    margin-bottom: 20px;
  }
  .skeleton-bar-filter { height: 44px; flex: 1 1 200px; min-width: 150px; }
  .skeleton-stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 14px;
    margin-bottom: 24px;
  }
  .skeleton-stat-card {
    background: rgba(20,20,35,0.6);
    border: 1px solid rgba(255,255,255,0.04);
    border-radius: 16px;
    padding: 20px;
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .skeleton-circle {
    width: 48px; height: 48px; border-radius: 14px;
    background: linear-gradient(90deg,
      rgba(255,255,255,0.04) 25%,
      rgba(255,255,255,0.08) 50%,
      rgba(255,255,255,0.04) 75%
    );
    background-size: 200% 100%;
    animation: shimmer 1.5s infinite;
    flex-shrink: 0;
  }
  .skeleton-stat-text { display: flex; flex-direction: column; gap: 6px; }
  .skeleton-bar-number { height: 30px; width: 40px; }
  .skeleton-bar-label { height: 14px; width: 70px; }
  .skeleton-card {
    background: rgba(20,20,35,0.6);
    border: 1px solid rgba(255,255,255,0.04);
    border-radius: 16px;
    padding: 18px;
    margin-bottom: 10px;
    animation: fadeIn 0.5s ease forwards;
    opacity: 0;
  }
  .skeleton-card-top {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 14px;
  }
  .skeleton-avatar {
    width: 44px; height: 44px; border-radius: 12px;
    background: linear-gradient(90deg,
      rgba(255,255,255,0.04) 25%,
      rgba(255,255,255,0.08) 50%,
      rgba(255,255,255,0.04) 75%
    );
    background-size: 200% 100%;
    animation: shimmer 1.5s infinite;
    flex-shrink: 0;
  }
  .skeleton-card-info { flex: 1; display: flex; flex-direction: column; gap: 6px; }
  .skeleton-bar-name { height: 16px; width: 60%; }
  .skeleton-bar-meta { height: 12px; width: 40%; }
  .skeleton-bar-badge { height: 28px; width: 90px; border-radius: 14px; }
`

const componentCSS = skeletonCSS + `
  @keyframes fadeInUp {
    from { opacity: 0; transform: translateY(16px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes pulseGlow {
    0%, 100% { box-shadow: 0 0 4px rgba(249,115,22,0.3); }
    50% { box-shadow: 0 0 12px rgba(249,115,22,0.6); }
  }
  @keyframes facePulse {
    0%, 100% { box-shadow: 0 0 4px rgba(99,102,241,0.3); }
    50% { box-shadow: 0 0 10px rgba(99,102,241,0.6); }
  }
  @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

  .spin-icon { animation: spin 1s linear infinite; }

  .afro-pointage-card {
    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1) !important;
    animation: fadeInUp 0.35s ease forwards;
    opacity: 0;
  }
  .afro-pointage-card:hover {
    transform: translateY(-1px) !important;
    box-shadow: 0 8px 32px rgba(0,0,0,0.3) !important;
    border-color: rgba(245,158,11,0.2) !important;
  }
  .afro-stat-card { transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); }
  .afro-stat-card:hover {
    transform: translateY(-4px) scale(1.01) !important;
    box-shadow: 0 12px 40px rgba(0,0,0,0.35) !important;
  }
  .afro-nav-btn:hover {
    background: rgba(245,158,11,0.15) !important;
    color: #F59E0B !important;
  }
  .afro-export-btn:hover {
    background: linear-gradient(135deg, #D97706, #B45309) !important;
    transform: translateY(-1px) !important;
  }
  .afro-thumbnail:hover { transform: scale(1.1) !important; }
  .afro-thumbnail:hover .thumb-overlay { opacity: 1 !important; }
  .afro-action-btn:hover {
    background: rgba(245,158,11,0.12) !important;
    color: #F59E0B !important;
  }
  .afro-delete-btn:hover {
    background: rgba(239,68,68,0.12) !important;
    color: #EF4444 !important;
  }
  .afro-conflict-btn:hover { background: rgba(249,115,22,0.15) !important; }
  .afro-locked-btn { opacity: 0.5; cursor: not-allowed !important; }
  .overtime-badge { animation: pulseGlow 2s ease-in-out infinite; }
  .face-badge { animation: facePulse 2.5s ease-in-out infinite; }

  .desktop-only { display: inline; }
  @media (max-width: 768px) {
    .desktop-only { display: none !important; }
  }

  ::-webkit-scrollbar { width: 6px; }
  ::-webkit-scrollbar-track { background: var(--pt-canvas); }
  ::-webkit-scrollbar-thumb { background: var(--pt-copper); border-radius: 3px; }
  select option { background: var(--pt-surface); color: var(--pt-ink); }
`

// ═══════════════════════════════════════════════════════════
// 🎨 STYLES
// ═══════════════════════════════════════════════════════════
const styles = {
  container: {
    minHeight: '100vh', background: 'var(--pt-canvas)', display: 'flex', alignItems: 'flex-start', flexWrap: 'wrap',
    position: 'relative', overflow: 'visible'
  },
  bgPattern: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    pointerEvents: 'none', zIndex: 0
  },
  bgOrb1: {
    position: 'fixed', top: '-15%', right: '-10%',
    width: '500px', height: '500px', borderRadius: '50%',
    pointerEvents: 'none', zIndex: 0
  },
  bgOrb2: {
    position: 'fixed', bottom: '-25%', left: '-10%',
    width: '600px', height: '600px', borderRadius: '50%',
    pointerEvents: 'none', zIndex: 0
  },

  offlineBanner: {
    position: 'fixed', top: 0, left: 0, right: 0, zIndex: 1000,
    background: 'linear-gradient(135deg, #DC2626, #B91C1C)',
    color: '#FFF', padding: '10px 20px',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    gap: '10px', fontSize: '13px', fontWeight: '600'
  },

  main: {
    padding: 'clamp(12px, 3vw, 24px)',
    maxWidth: 'none', flex: '1 1 0', minWidth: 0, margin: '0 auto',
    position: 'relative', zIndex: 1
  },

  // Error
  errorContainer: {
    textAlign: 'center', padding: '80px 20px',
    background: 'var(--pt-surface)', borderRadius: '24px',
    border: '1px solid rgba(239,68,68,0.2)',
    maxWidth: '500px', margin: '40px auto'
  },
  errorIcon: {
    width: '80px', height: '80px', borderRadius: '20px',
    background: 'rgba(239,68,68,0.1)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    margin: '0 auto 24px'
  },
  errorTitle: { color: 'var(--pt-ink)', fontSize: '22px', fontWeight: '700', margin: '0 0 12px' },
  errorMessage: { color: 'var(--pt-muted)', fontSize: '14px', margin: '0 0 28px', lineHeight: '1.5' },
  retryBtn: {
    display: 'inline-flex', alignItems: 'center', gap: '8px',
    background: 'linear-gradient(135deg, #F59E0B, #D97706)',
    color: '#000', border: 'none', borderRadius: '12px',
    padding: '14px 28px', fontSize: '15px', fontWeight: '700', cursor: 'pointer'
  },

  // Title
  titleSection: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: '20px', flexWrap: 'wrap', gap: '12px'
  },
  titleLeft: { display: 'flex', alignItems: 'center', gap: '14px' },
  titleIcon: {
    width: '48px', height: '48px', borderRadius: '14px',
    background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.2)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
  },
  pageTitle: {
    color: 'var(--pt-ink)', fontSize: 'clamp(18px, 3.5vw, 26px)',
    fontWeight: '600', margin: 0
  },
  pageSubtitle: {
    color: 'var(--pt-muted)', fontSize: '13px',
    margin: '2px 0 0 0', textTransform: 'capitalize'
  },
  titleRight: {
    display: 'flex', alignItems: 'center',
    gap: '8px', flexWrap: 'wrap'
  },
  permBadge: {
    display: 'flex', alignItems: 'center', gap: '5px',
    padding: '5px 12px', borderRadius: '20px',
    fontSize: '11px', fontWeight: '600', border: '1px solid', whiteSpace: 'nowrap'
  },
  alertsBadge: {
    display: 'flex', alignItems: 'center', gap: '6px',
    padding: '6px 12px', borderRadius: '20px',
    fontSize: '12px', fontWeight: '700', border: '1px solid', cursor: 'pointer',
    background: 'none'
  },
  shareReportBtn: {
    display: 'flex', alignItems: 'center', gap: '6px',
    background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)',
    color: '#10B981', padding: '6px 14px', borderRadius: '20px',
    fontSize: '12px', fontWeight: '600', cursor: 'pointer',
    transition: 'all 0.2s'
  },

  // Alerts Panel
  alertsPanel: {
    background: 'var(--pt-surface)', backdropFilter: 'blur(12px)',
    border: '1px solid var(--pt-line)', borderRadius: '18px',
    padding: '20px', marginBottom: '20px',
    maxHeight: '380px', overflowY: 'auto'
  },
  alertsPanelHeader: {
    display: 'flex', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: '16px'
  },
  alertsPanelTitle: {
    display: 'flex', alignItems: 'center', gap: '10px',
    color: 'var(--pt-ink)', fontSize: '15px', fontWeight: '700'
  },
  alertsPanelCount: {
    background: 'rgba(249,115,22,0.15)', color: '#F97316',
    padding: '2px 10px', borderRadius: '10px',
    fontSize: '12px', fontWeight: '700'
  },
  alertsCloseBtn: {
    background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '8px', padding: '6px', cursor: 'pointer',
    color: 'var(--pt-muted)', display: 'flex'
  },
  alertSection: { marginBottom: '12px' },
  alertSectionTitle: {
    fontSize: '11px', fontWeight: '700', marginBottom: '8px',
    textTransform: 'uppercase', letterSpacing: '0.5px'
  },
  alertItem: {
    display: 'flex', alignItems: 'flex-start', gap: '10px',
    padding: '9px 11px', borderRadius: '10px', border: '1px solid',
    marginBottom: '5px', background: 'var(--pt-surface-soft)'
  },
  alertIcon: { fontSize: '15px', flexShrink: 0, marginTop: '1px' },
  alertContent: {
    display: 'flex', flexDirection: 'column', gap: '2px', flex: 1
  },
  alertEmployee: { color: 'var(--pt-ink)', fontSize: '13px', fontWeight: '600' },
  alertMessage: { color: 'var(--pt-ink-soft)', fontSize: '12px' },
  alertDetail: {
    color: 'var(--pt-muted)', fontSize: '11px',
    fontFamily: "'SF Mono', monospace"
  },

  // Filters
  filtersContainer: {
    marginBottom: '20px',
    display: 'flex', flexDirection: 'column', gap: '10px'
  },
  dateNavRow: {
    display: 'flex', alignItems: 'center', gap: '6px',
    background: 'var(--pt-surface)',
    border: '1px solid var(--pt-line)',
    borderRadius: '14px', padding: '5px'
  },
  dateNavBtn: {
    background: 'var(--pt-copper-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '10px', padding: '10px', color: 'var(--pt-copper-strong)',
    cursor: 'pointer', display: 'flex', alignItems: 'center',
    justifyContent: 'center', transition: 'all 0.2s ease', flexShrink: 0
  },
  dateInputWrap: {
    display: 'flex', alignItems: 'center', gap: '8px',
    flex: 1, justifyContent: 'center', padding: '0 6px'
  },
  dateInput: {
    border: 'none', background: 'transparent',
    fontSize: '14px', color: 'var(--pt-ink)', cursor: 'pointer',
    outline: 'none', fontFamily: 'inherit', maxWidth: '140px'
  },
  searchRow: {
    display: 'flex', gap: '8px', alignItems: 'center'
  },
  searchInputWrap: {
    display: 'flex', alignItems: 'center', gap: '10px',
    background: 'var(--pt-surface)',
    border: '1px solid var(--pt-line)',
    padding: '10px 16px', borderRadius: '12px', flex: 1
  },
  searchInput: {
    border: 'none', background: 'transparent',
    fontSize: '14px', color: 'var(--pt-ink)', outline: 'none',
    width: '100%', fontFamily: 'inherit'
  },
  searchClearBtn: {
    background: 'var(--pt-surface-soft)', border: 'none',
    borderRadius: '6px', padding: '4px', cursor: 'pointer',
    color: 'var(--pt-muted)', display: 'flex', flexShrink: 0
  },
  clearAllFiltersBtn: {
    display: 'flex', alignItems: 'center', gap: '6px',
    background: 'rgba(239,68,68,0.08)',
    border: '1px solid rgba(239,68,68,0.15)',
    color: '#EF4444', borderRadius: '10px', padding: '8px 14px',
    fontSize: '12px', fontWeight: '600', cursor: 'pointer',
    whiteSpace: 'nowrap', flexShrink: 0
  },
  filterRow: {
    display: 'flex', gap: '8px',
    flexWrap: 'wrap', alignItems: 'stretch'
  },
  filterGroup: {
    display: 'flex', alignItems: 'center', gap: '8px',
    background: 'var(--pt-surface)',
    border: '1px solid var(--pt-line)',
    padding: '8px 12px', borderRadius: '10px',
    flex: '1 1 150px', minWidth: '120px'
  },
  filterSelect: {
    border: 'none', background: 'transparent',
    fontSize: '13px', color: 'var(--pt-ink)', cursor: 'pointer',
    outline: 'none', width: '100%', fontFamily: 'inherit'
  },
  exportBtn: {
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    gap: '6px', background: 'linear-gradient(135deg, #C87B3E, #9C5321)',
    color: '#FFF', padding: '10px 16px', borderRadius: '10px',
    border: 'none', fontWeight: '700', fontSize: '13px',
    cursor: 'pointer', transition: 'all 0.3s', flexShrink: 0
  },

  // bouton d'import. Violet volontairement : l'œil ne doit pas
  // confondre « sortir mes données » (doré) et « faire entrer des pointages »
  // (violet), deux gestes aux conséquences très différentes.
  importBtn: {
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    gap: '6px', background: 'linear-gradient(135deg, #3D2B1F, #231911)',
    color: '#fff', padding: '10px 16px', borderRadius: '10px',
    border: 'none', fontWeight: '700', fontSize: '13px',
    cursor: 'pointer', transition: 'all 0.3s', flexShrink: 0
  },

  // Stats
  statsSection: { marginBottom: '24px' },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))',
    gap: '10px', marginBottom: '10px'
  },
  statCard: {
    background: 'var(--pt-surface)',
    borderRadius: '16px', padding: 'clamp(12px, 2.5vw, 18px)',
    display: 'flex', alignItems: 'center', gap: '12px',
    border: '1px solid var(--pt-line)', cursor: 'default'
  },
  statIconWrap: {
    width: '42px', height: '42px', borderRadius: '12px',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
  },
  statContent: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  statNumber: {
    fontSize: 'clamp(20px, 3vw, 28px)',
    fontWeight: '700', color: 'var(--pt-ink)', lineHeight: 1
  },
  statLabel: { fontSize: '11px', color: 'var(--pt-muted)', fontWeight: '500', marginTop: '2px' },

  statsDetailRow: {
    display: 'flex', gap: '8px', flexWrap: 'wrap',
    padding: '10px 14px',
    background: 'var(--pt-surface)',
    border: '1px solid var(--pt-line)',
    borderRadius: '12px'
  },
  statsDetailItem: {
    display: 'flex', alignItems: 'center', gap: '6px',
    flex: '1 1 auto', minWidth: 'fit-content'
  },
  statsDetailLabel: { color: 'var(--pt-muted)', fontSize: '11px', whiteSpace: 'nowrap' },
  statsDetailValue: {
    color: 'var(--pt-ink)', fontSize: '12px', fontWeight: '700',
    fontFamily: "'SF Mono', monospace"
  },

  // List header
  listHeader: {
    display: 'flex', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: '12px'
  },
  listHeaderLeft: { display: 'flex', alignItems: 'center', gap: '10px' },
  listHeaderIcon: {
    width: '34px', height: '34px', borderRadius: '10px',
    background: 'var(--pt-copper-soft)',
    display: 'flex', alignItems: 'center', justifyContent: 'center'
  },
  listTitle: {
    color: 'var(--pt-ink)', fontSize: '15px', fontWeight: '700',
    margin: 0, display: 'flex', alignItems: 'center', gap: '8px'
  },
  listCount: {
    background: 'var(--pt-copper-soft)', color: 'var(--pt-copper-strong)',
    padding: '2px 9px', borderRadius: '10px',
    fontSize: '12px', fontWeight: '700'
  },
  listFiltered: { color: 'var(--pt-muted)', fontSize: '12px' },
  listHeaderRight: {
    display: 'flex', alignItems: 'center', gap: '10px'
  },
  viewToggleBtn: {
    display: 'flex', alignItems: 'center', gap: '6px',
    background: 'var(--pt-surface)',
    border: '1px solid var(--pt-line)',
    borderRadius: '10px', padding: '7px 12px',
    color: 'var(--pt-ink-soft)', cursor: 'pointer', fontSize: '12px',
    fontWeight: '600', transition: 'all 0.2s'
  },

  // Empty
  empty: {
    textAlign: 'center', padding: '50px 20px',
    background: 'var(--pt-surface)', borderRadius: '20px',
    border: '1px solid var(--pt-line)'
  },
  emptyIcon: {
    width: '72px', height: '72px', borderRadius: '18px',
    background: 'var(--pt-copper-soft)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    margin: '0 auto 18px'
  },
  emptyTitle: { color: 'var(--pt-ink)', fontSize: '17px', fontWeight: '600', margin: '0 0 6px' },
  emptySubtitle: { color: 'var(--pt-muted)', fontSize: '13px', margin: '0 0 20px' },
  emptyResetBtn: {
    background: 'var(--pt-copper-soft)',
    border: '1px solid var(--pt-line)',
    color: 'var(--pt-copper-strong)', borderRadius: '10px',
    padding: '10px 24px', fontSize: '13px',
    fontWeight: '600', cursor: 'pointer'
  },

  // Group
  groupContainer: {
    background: 'var(--pt-surface)',
    border: '1px solid var(--pt-line)',
    borderRadius: '16px', overflow: 'hidden',
    boxShadow: '0 6px 18px rgba(61, 43, 31, 0.04)'
  },
  groupHeader: {
    width: '100%', display: 'flex', justifyContent: 'space-between',
    alignItems: 'center', padding: '14px 18px',
    background: 'transparent', border: 'none', cursor: 'pointer',
    transition: 'background 0.2s',
  },
  groupHeaderLeft: { display: 'flex', alignItems: 'center', gap: '10px' },
  groupHeaderRight: { display: 'flex', alignItems: 'center', gap: '10px' },
  groupEmoji: { fontSize: '18px' },
  groupLabel: { fontSize: '14px', fontWeight: '700' },
  groupCount: {
    padding: '2px 10px', borderRadius: '10px',
    fontSize: '12px', fontWeight: '700'
  },
  groupAvgTime: {
    color: 'var(--pt-muted)', fontSize: '11px',
    fontFamily: "'SF Mono', monospace"
  },
  groupItems: {
    display: 'flex', flexDirection: 'column',
    gap: '6px', padding: '0 8px 8px 8px'
  },

  // Pointage Card
  pointageCard: {
    background: 'var(--pt-surface)',
    borderRadius: '14px', border: '1px solid var(--pt-line)',
    padding: 'clamp(12px, 2.5vw, 16px)',
    display: 'flex', flexDirection: 'column', gap: '10px',
    overflow: 'hidden'
  },
  cardTopRow: {
    display: 'flex', justifyContent: 'space-between',
    alignItems: 'center', gap: '10px'
  },
  cardLeft: {
    display: 'flex', alignItems: 'center',
    gap: '10px', flex: 1, minWidth: 0
  },
  cardRight: {
    display: 'flex', alignItems: 'center',
    gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end'
  },
  avatar: {
    width: '42px', height: '42px', borderRadius: '12px',
    background: 'var(--pt-surface-soft)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden', flexShrink: 0, position: 'relative'
  },
  avatarImg: { width: '100%', height: '100%', objectFit: 'cover' },
  avatarInitials: {
    color: 'var(--pt-copper-strong)', fontWeight: '700',
    fontSize: '14px', letterSpacing: '1px'
  },
  statusDot: {
    position: 'absolute', bottom: '-1px', right: '-1px',
    width: '10px', height: '10px', borderRadius: '50%',
    border: '2px solid var(--pt-surface)'
  },
  employeeInfo: { flex: 1, minWidth: 0 },
  employeeNameRow: {
    display: 'flex', alignItems: 'center',
    gap: '6px', flexWrap: 'wrap'
  },
  employeeName: { fontWeight: '700', color: 'var(--pt-ink)', fontSize: '14px' },
  employeeMeta: {
    display: 'flex', alignItems: 'center', gap: '6px',
    color: 'var(--pt-muted)', fontSize: '11px', marginTop: '2px', flexWrap: 'wrap'
  },
  employeeMatricule: { fontFamily: "'SF Mono', monospace", fontSize: '11px' },
  employeePosition: { color: 'var(--pt-muted)', fontSize: '11px' },
  faceBadge: {
    display: 'inline-flex', alignItems: 'center', gap: '3px',
    background: 'rgba(99,102,241,0.12)',
    border: '1px solid rgba(99,102,241,0.3)',
    color: '#6366F1', padding: '1px 7px', borderRadius: '6px',
    fontSize: '9px', fontWeight: '700'
  },
  modifiedBadgeInline: { fontSize: '12px' },
  photoBadgeInline: { fontSize: '12px' },
  methodeBadge: {
    display: 'inline-flex', alignItems: 'center',
    background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    color: 'var(--pt-ink-soft)', padding: '0px 6px', borderRadius: '5px',
    fontSize: '10px', fontWeight: '600'
  },
  statusBadge: {
    padding: '4px 11px', borderRadius: '14px',
    fontSize: '11px', fontWeight: '700', whiteSpace: 'nowrap'
  },
  overtimeBadge: {
    display: 'flex', alignItems: 'center', gap: '4px',
    background: 'rgba(249,115,22,0.12)',
    border: '1px solid rgba(249,115,22,0.3)',
    color: '#F97316', padding: '3px 8px', borderRadius: '8px',
    fontSize: '10px', fontWeight: '800', fontFamily: "'SF Mono', monospace"
  },

  // Anomalies
  anomaliesInline: {
    display: 'flex', flexWrap: 'wrap', gap: '5px', alignItems: 'center'
  },
  anomalyChip: {
    display: 'inline-flex', alignItems: 'center', gap: '5px',
    padding: '2px 9px', borderRadius: '7px',
    fontSize: '11px', fontWeight: '600', border: '1px solid'
  },
  anomalyMore: { color: 'var(--pt-muted)', fontSize: '11px', fontWeight: '600' },

  // Time row
  timeRow: {
    display: 'flex', alignItems: 'center', gap: '8px',
    background: 'var(--pt-surface-soft)', borderRadius: '10px',
    padding: '10px', flexWrap: 'wrap'
  },
  timeBlock: {
    display: 'flex', alignItems: 'center', gap: '8px',
    flex: '1 1 auto', minWidth: '90px'
  },
  timeIconWrap: {
    width: '28px', height: '28px', borderRadius: '8px',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
  },
  timeInfo: { display: 'flex', flexDirection: 'column' },
  timeLabel: {
    fontSize: '9px', textTransform: 'uppercase',
    letterSpacing: '0.8px', fontWeight: '600', color: 'var(--pt-muted)'
  },
  timeValue: {
    fontSize: '15px', fontWeight: '700',
    fontFamily: "'SF Mono', monospace", letterSpacing: '0.5px'
  },
  timeSeparator: {
    display: 'flex', alignItems: 'center', gap: '4px', flex: '0 0 auto'
  },
  timeLine: { width: '14px', height: '1px', background: 'rgba(184,107,53,0.28)' },
  durationBadge: {
    display: 'flex', alignItems: 'center', gap: '5px',
    background: 'var(--pt-copper-soft)',
    border: '1px solid var(--pt-line)',
    padding: '5px 10px', borderRadius: '8px', marginLeft: 'auto'
  },
  durationText: {
    color: 'var(--pt-copper-strong)', fontSize: '12px', fontWeight: '700',
    fontFamily: "'SF Mono', monospace"
  },

  // Sessions
  sessionsContainer: {
    background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '10px', padding: '10px'
  },
  sessionsTitle: {
    display: 'flex', alignItems: 'center', gap: '6px',
    color: 'var(--pt-copper-strong)', fontSize: '11px', fontWeight: '700',
    marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px'
  },
  sessionItem: {
    display: 'flex', alignItems: 'center', gap: '8px',
    padding: '5px 8px', borderRadius: '6px',
    background: 'var(--pt-surface)',
    marginBottom: '4px', flexWrap: 'wrap'
  },
  sessionIndex: {
    color: 'var(--pt-copper-strong)', fontWeight: '700',
    fontSize: '11px', fontFamily: "'SF Mono', monospace"
  },
  sessionTime: {
    color: 'var(--pt-ink)', fontFamily: "'SF Mono', monospace", fontSize: '12px'
  },
  sessionDuration: {
    color: 'var(--pt-copper-strong)', fontWeight: '700',
    fontFamily: "'SF Mono', monospace",
    fontSize: '12px', marginLeft: 'auto'
  },
  estimationBar: {
    display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
    marginTop: 8, padding: '7px 10px',
    background: 'var(--pt-copper-soft)',
    border: '1px solid var(--pt-copper)',
    borderRadius: 10,
  },
  estimationTexte: { fontSize: 12, color: 'var(--pt-ink)', fontWeight: 600, flex: 1, minWidth: 160 },
  estimationActions: { display: 'inline-flex', flexWrap: 'wrap', gap: 6 },
  estimationNote: { fontSize: 11, color: '#B45309', fontStyle: 'italic', whiteSpace: 'nowrap' },
  estimationBtnOk: {
    display: 'inline-flex', alignItems: 'center', gap: 4,
    padding: '8px 10px', minHeight: 36, fontSize: 12, fontWeight: 700, cursor: 'pointer',
    background: '#26734D', color: '#FFFFFF', border: 'none', borderRadius: 8,
  },
  estimationBtnNo: {
    display: 'inline-flex', alignItems: 'center', gap: 4,
    padding: '8px 10px', minHeight: 36, fontSize: 12, fontWeight: 700, cursor: 'pointer',
    background: 'var(--pt-surface)', color: 'var(--pt-ink)',
    border: '1px solid var(--pt-line)', borderRadius: 8,
  },
  sessionAutoClosed: {
    background: 'rgba(239,68,68,0.1)', color: '#EF4444',
    padding: '1px 6px', borderRadius: '4px',
    fontSize: '9px', fontWeight: '700'
  },

  // Overtime
  overtimeRow: {
    display: 'flex', alignItems: 'flex-start', gap: '10px',
    background: 'rgba(249,115,22,0.05)',
    border: '1px solid rgba(249,115,22,0.12)',
    borderRadius: '10px', padding: '10px'
  },
  overtimeRowInfo: {
    display: 'flex', flexDirection: 'column', gap: '6px', flex: 1
  },
  overtimeRowTitle: {
    color: '#F97316', fontSize: '11px', fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: '0.5px'
  },
  overtimeRowDetails: {
    display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center'
  },
  overtimeDetailChip: {
    display: 'flex', alignItems: 'center', gap: '5px',
    padding: '3px 8px', borderRadius: '6px',
    background: 'rgba(249,115,22,0.06)',
    border: '1px solid rgba(249,115,22,0.15)', fontSize: '11px'
  },
  overtimeDetailLabel: {
    color: '#888', fontWeight: '600',
    textTransform: 'uppercase', fontSize: '8px', letterSpacing: '0.3px'
  },
  overtimeDetailValue: {
    color: '#F97316', fontWeight: '800', fontFamily: "'SF Mono', monospace"
  },
  overtimeDetailRate: { color: '#F97316', fontWeight: '600', opacity: 0.7, fontSize: '9px' },
  overtimeTotalChip: {
    display: 'flex', alignItems: 'center', gap: '4px',
    padding: '3px 10px', borderRadius: '6px',
    background: 'rgba(249,115,22,0.15)',
    border: '1px solid rgba(249,115,22,0.3)',
    color: '#F97316', fontSize: '11px', fontWeight: '800',
    fontFamily: "'SF Mono', monospace"
  },

  // Conflict / Holiday
  conflictInfoBox: {
    display: 'flex', alignItems: 'flex-start', gap: '10px',
    background: 'rgba(249,115,22,0.06)',
    border: '1px solid rgba(249,115,22,0.15)',
    borderRadius: '10px', padding: '10px'
  },
  conflictInfoTitle: {
    display: 'block', color: '#F97316',
    fontSize: '12px', fontWeight: '700'
  },
  conflictInfoSub: {
    display: 'block', color: '#BFA48A',
    fontSize: '11px', marginTop: '2px'
  },
  holidayBox: {
    display: 'flex', alignItems: 'flex-start', gap: '10px',
    background: 'rgba(139,92,246,0.06)',
    border: '1px solid rgba(139,92,246,0.15)',
    borderRadius: '10px', padding: '10px'
  },
  holidayTitle: {
    display: 'block', color: '#8B5CF6',
    fontSize: '12px', fontWeight: '700'
  },
  holidaySub: {
    display: 'block', color: '#C4B5FD',
    fontSize: '11px', marginTop: '2px'
  },

  // Face
  faceRow: {
    display: 'flex', alignItems: 'flex-start', gap: '10px',
    background: 'rgba(99,102,241,0.04)',
    border: '1px solid rgba(99,102,241,0.12)',
    borderRadius: '10px', padding: '10px'
  },
  faceInfo: { display: 'flex', flexDirection: 'column', gap: '5px', flex: 1 },
  faceLabel: {
    color: '#6366F1', fontSize: '10px', fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: '0.5px'
  },
  faceDetails: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' },
  faceBadgeRow: { color: '#6366F1', fontSize: '12px', fontWeight: '600' },
  faceScore: {
    color: '#888', fontSize: '11px', fontWeight: '600',
    fontFamily: "'SF Mono', monospace",
    background: 'rgba(255,255,255,0.04)',
    padding: '2px 7px', borderRadius: '5px'
  },
  faceScoreBadge: {
    padding: '2px 8px', borderRadius: '6px', fontSize: '10px',
    fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '3px'
  },

  // Photos
  photosRow: {
    display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap'
  },
  photosLabel: {
    display: 'flex', alignItems: 'center', gap: '5px',
    color: '#6366F1', fontSize: '10px', fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: '0.5px'
  },
  photoThumbnails: { display: 'flex', gap: '6px', flexWrap: 'wrap' },
  thumbnailContainer: {
    position: 'relative', cursor: 'pointer',
    borderRadius: '8px', overflow: 'hidden',
    border: '2px solid rgba(245,158,11,0.25)',
    transition: 'all 0.2s', flexShrink: 0
  },
  thumbnail: { width: '40px', height: '40px', objectFit: 'cover', display: 'block' },
  thumbnailOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.5)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    opacity: 0, transition: 'opacity 0.2s'
  },
  thumbnailType: {
    position: 'absolute', bottom: '2px', right: '2px',
    padding: '1px 4px', borderRadius: '3px',
    fontSize: '7px', fontWeight: '800', color: '#000'
  },

  // GPS
  geoRow: {
    display: 'flex', alignItems: 'flex-start', gap: '10px',
    background: 'rgba(16,185,129,0.03)',
    border: '1px solid rgba(16,185,129,0.08)',
    borderRadius: '10px', padding: '10px'
  },
  geoInfo: { display: 'flex', flexDirection: 'column', gap: '5px', flex: 1 },
  geoLabel: {
    color: '#10B981', fontSize: '10px', fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: '0.5px'
  },
  geoDetails: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' },
  geoLink: {
    color: '#10B981', fontSize: '11px', textDecoration: 'none',
    fontFamily: "'SF Mono', monospace",
    borderBottom: '1px dashed rgba(16,185,129,0.3)'
  },
  geoBadge: {
    padding: '2px 8px', borderRadius: '6px', fontSize: '10px',
    fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '3px'
  },
  geoDistance: {
    color: '#888', fontSize: '10px', fontWeight: '600',
    fontFamily: "'SF Mono', monospace",
    background: 'rgba(255,255,255,0.04)',
    padding: '2px 7px', borderRadius: '5px'
  },

  // Modified
  modifiedRow: {
    display: 'flex', alignItems: 'center', gap: '8px',
    padding: '6px 10px',
    background: 'rgba(99,102,241,0.04)',
    border: '1px solid rgba(99,102,241,0.1)',
    borderRadius: '8px'
  },
  modifiedText: { color: '#888', fontSize: '11px' },

  // Actions
  actionsRow: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    borderTop: '1px solid var(--pt-line)',
    paddingTop: '10px', marginTop: '2px',
    gap: '8px', flexWrap: 'wrap'
  },
  actionsRight: { display: 'flex', gap: '5px', flexWrap: 'wrap' },
  expandBtn: {
    display: 'flex', alignItems: 'center', gap: '5px',
    background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '8px', padding: '6px 11px',
    color: 'var(--pt-ink-soft)', cursor: 'pointer', fontSize: '12px',
    fontWeight: '600', transition: 'all 0.2s'
  },
  sessionCountBadge: {
    background: 'rgba(99,102,241,0.1)', color: '#6366F1',
    padding: '1px 7px', borderRadius: '6px',
    fontSize: '10px', fontWeight: '700'
  },
  shareBtn: {
    display: 'flex', alignItems: 'center', gap: '5px',
    background: 'var(--pt-good-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '8px', padding: '6px 11px',
    color: 'var(--pt-good)', cursor: 'pointer', fontSize: '12px',
    fontWeight: '600', transition: 'all 0.2s'
  },
  conflictActionBtn: {
    display: 'flex', alignItems: 'center', gap: '5px',
    background: 'rgba(249,115,22,0.08)',
    border: '1px solid rgba(249,115,22,0.15)',
    borderRadius: '8px', padding: '6px 11px',
    color: '#F97316', cursor: 'pointer', fontSize: '12px',
    fontWeight: '600', transition: 'all 0.2s'
  },
  editBtn: {
    display: 'flex', alignItems: 'center', gap: '5px',
    background: 'var(--pt-copper-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '8px', padding: '6px 11px',
    color: 'var(--pt-copper-strong)', cursor: 'pointer', fontSize: '12px',
    fontWeight: '600', transition: 'all 0.2s'
  },
  editBtnLocked: {
    background: 'var(--pt-surface-soft)',
    borderColor: 'var(--pt-line)', color: 'var(--pt-muted)'
  },
  deleteBtn: {
    display: 'flex', alignItems: 'center', gap: '5px',
    background: 'var(--pt-danger-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '8px', padding: '6px 11px',
    color: 'var(--pt-danger)', cursor: 'pointer', fontSize: '12px',
    fontWeight: '600', transition: 'all 0.2s'
  },

  // Modals communs
  modalOverlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(23, 18, 14, 0.58)', backdropFilter: 'blur(8px)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    padding: '16px', zIndex: 1000
  },
  confirmModal: {
    background: 'var(--pt-surface)', border: '1px solid var(--pt-line)',
    borderRadius: '22px', width: '100%', maxWidth: '460px',
    padding: 'clamp(20px, 5vw, 32px)', textAlign: 'center',
    boxShadow: '0 20px 60px rgba(0,0,0,0.35)'
  },
  modalIconWrap: {
    width: '60px', height: '60px', borderRadius: '16px',
    background: 'rgba(239,68,68,0.12)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    margin: '0 auto 18px'
  },
  modalTitle: {
    fontSize: '18px', fontWeight: '700', color: 'var(--pt-ink)', marginBottom: '10px'
  },
  modalText: {
    color: 'var(--pt-muted)', marginBottom: '20px', lineHeight: 1.6, fontSize: '13px'
  },
  confirmInputGroup: { textAlign: 'left', marginBottom: '22px' },
  confirmLabel: {
    display: 'block', color: 'var(--pt-ink-soft)', fontSize: '12px',
    marginBottom: '8px', fontWeight: '500'
  },
  confirmInputExample: {
    background: 'var(--pt-copper-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '8px', padding: '8px 12px',
    color: 'var(--pt-copper-strong)', fontSize: '14px', fontWeight: '700',
    marginBottom: '10px', fontFamily: "'SF Mono', monospace"
  },
  confirmInput: {
    width: '100%', padding: '11px 14px',
    borderRadius: '10px', border: '1px solid var(--pt-line)',
    background: 'var(--pt-surface-soft)', color: 'var(--pt-ink)',
    fontSize: '14px', outline: 'none', fontFamily: 'inherit',
    boxSizing: 'border-box', transition: 'border-color 0.2s'
  },
  modalButtons: { display: 'flex', gap: '10px' },
  cancelBtn: {
    flex: 1, padding: '12px',
    background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    color: 'var(--pt-ink)', borderRadius: '12px',
    fontWeight: '600', fontSize: '13px', cursor: 'pointer'
  },
  confirmDeleteBtn: {
    flex: 1, padding: '12px',
    background: 'linear-gradient(135deg, #EF4444, #B91C1C)',
    color: '#FFF', border: 'none', borderRadius: '12px',
    fontWeight: '700', fontSize: '13px', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    gap: '6px', transition: 'opacity 0.2s'
  },
  closeModalBtn: {
    position: 'absolute', top: '12px', right: '12px',
    background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '10px', width: '36px', height: '36px',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: 'var(--pt-ink)', zIndex: 10
  },

  // Photo Modal
  photoModal: {
    background: 'var(--pt-surface)', border: '1px solid var(--pt-line)',
    borderRadius: '22px', width: '100%', maxWidth: '520px',
    maxHeight: '90vh', overflow: 'hidden', position: 'relative',
    display: 'flex', flexDirection: 'column',
    boxShadow: '0 20px 60px rgba(0,0,0,0.35)'
  },
  photoContainer: {
    background: '#111', display: 'flex', alignItems: 'center',
    justifyContent: 'center', flex: 1, overflow: 'hidden', minHeight: '200px'
  },
  fullPhoto: { width: '100%', maxHeight: '50vh', objectFit: 'contain' },
  photoModalFooter: {
    padding: '14px 18px', borderTop: '1px solid var(--pt-line)',
    display: 'flex', justifyContent: 'space-between', alignItems: 'center'
  },
  photoModalInfo: { display: 'flex', flexDirection: 'column', gap: '2px' },
  deletePhotoBtn: {
    display: 'flex', alignItems: 'center', gap: '6px',
    background: 'rgba(239,68,68,0.1)',
    border: '1px solid rgba(239,68,68,0.2)',
    color: '#EF4444', borderRadius: '8px',
    padding: '7px 14px', fontSize: '12px', fontWeight: '600', cursor: 'pointer'
  },

  // Upgrade Modal
  upgradeModal: {
    background: 'var(--pt-surface)', border: '1px solid var(--pt-line)',
    borderRadius: '22px', width: '100%', maxWidth: '460px',
    maxHeight: '90vh', overflow: 'auto', position: 'relative',
    boxShadow: '0 20px 60px rgba(0,0,0,0.35)'
  },
  upgradeHeader: {
    textAlign: 'center', padding: '36px 28px 20px',
    borderBottom: '1px solid var(--pt-line)'
  },
  upgradeIconWrap: {
    width: '64px', height: '64px', borderRadius: '18px',
    background: 'var(--pt-copper-soft)',
    border: '1px solid var(--pt-line)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    margin: '0 auto 18px'
  },
  upgradeTitle: {
    color: 'var(--pt-ink)', fontSize: '20px', fontWeight: '700', margin: '0 0 8px'
  },
  upgradeSubtitle: { color: 'var(--pt-muted)', fontSize: '13px', margin: 0, lineHeight: 1.5 },
  upgradeBody: { padding: '20px 28px' },
  upgradeFeatureCard: {
    display: 'flex', alignItems: 'flex-start', gap: '14px',
    padding: '18px', background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '14px', marginBottom: '16px'
  },
  upgradeFeatureIcon: {
    width: '44px', height: '44px', borderRadius: '12px',
    background: 'var(--pt-copper-soft)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
  },
  upgradeFeatureName: {
    color: 'var(--pt-ink)', fontSize: '15px', fontWeight: '600', margin: '0 0 4px'
  },
  upgradeFeatureDesc: { color: 'var(--pt-muted)', fontSize: '12px', margin: 0, lineHeight: 1.5 },
  upgradeBenefits: {
    background: 'var(--pt-good-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '10px', padding: '14px'
  },
  upgradeBenefitItem: {
    color: 'var(--pt-good)', fontSize: '12px', margin: '0 0 6px',
    display: 'flex', alignItems: 'center', gap: '6px'
  },
  upgradeFooter: {
    padding: '18px 28px 28px',
    borderTop: '1px solid var(--pt-line)', textAlign: 'center'
  },
  upgradeOkBtn: {
    padding: '12px 28px',
    background: 'linear-gradient(135deg, #C87B3E, #9C5321)',
    color: '#FFF', border: 'none', borderRadius: '12px',
    fontSize: '14px', fontWeight: '700', cursor: 'pointer'
  },

  // Conflict Modal
  conflictModal: {
    background: 'var(--pt-surface)', border: '1px solid var(--pt-line)',
    borderRadius: '22px', width: '100%', maxWidth: '540px',
    maxHeight: '90vh', overflow: 'auto',
    boxShadow: '0 20px 60px rgba(0,0,0,0.35)'
  },
  conflictModalHeader: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '20px', borderBottom: '1px solid var(--pt-line)'
  },
  conflictModalTitleWrap: { display: 'flex', alignItems: 'center', gap: '12px' },
  conflictModalIcon: {
    width: '42px', height: '42px', borderRadius: '12px',
    background: 'rgba(249,115,22,0.12)',
    display: 'flex', alignItems: 'center', justifyContent: 'center'
  },
  conflictModalTitle: {
    color: 'var(--pt-ink)', fontSize: '18px', fontWeight: '700', margin: 0
  },
  conflictModalSubtitle: { color: '#F97316', fontSize: '12px', margin: '3px 0 0' },
  closeBtn: {
    width: '34px', height: '34px', borderRadius: '10px',
    background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    color: 'var(--pt-muted)', display: 'flex', alignItems: 'center',
    justifyContent: 'center', cursor: 'pointer'
  },
  conflictModalBody: {
    padding: '20px', display: 'flex', flexDirection: 'column', gap: '18px'
  },
  conflictSummary: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
    gap: '10px'
  },
  conflictSummaryItem: {
    background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '10px', padding: '12px'
  },
  conflictSummaryLabel: {
    display: 'block', color: 'var(--pt-muted)', fontSize: '10px',
    marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '0.5px'
  },
  conflictSummaryValue: {
    display: 'block', color: 'var(--pt-ink)', fontSize: '13px', fontWeight: '600'
  },
  fieldLabel: { color: 'var(--pt-ink-soft)', fontSize: '12px', fontWeight: '500' },
  textarea: {
    minHeight: '80px', resize: 'vertical',
    padding: '12px 14px', borderRadius: '10px',
    border: '1px solid var(--pt-line)',
    background: 'var(--pt-surface-soft)',
    color: 'var(--pt-ink)', fontFamily: 'inherit', fontSize: '13px', outline: 'none'
  },
  conflictActionsList: { display: 'flex', flexDirection: 'column', gap: '10px' },
  resolveBtnKeep: {
    display: 'flex', alignItems: 'center', gap: '12px', padding: '14px',
    borderRadius: '12px', border: '1px solid rgba(16,185,129,0.2)',
    background: 'rgba(16,185,129,0.06)', color: '#10B981',
    cursor: 'pointer', textAlign: 'left'
  },
  resolveBtnCancel: {
    display: 'flex', alignItems: 'center', gap: '12px', padding: '14px',
    borderRadius: '12px', border: '1px solid rgba(99,102,241,0.2)',
    background: 'rgba(99,102,241,0.06)', color: '#6366F1',
    cursor: 'pointer', textAlign: 'left'
  },
  resolveBtnIgnore: {
    display: 'flex', alignItems: 'center', gap: '12px', padding: '14px',
    borderRadius: '12px', border: '1px solid rgba(107,114,128,0.2)',
    background: 'rgba(107,114,128,0.06)', color: 'var(--pt-muted)',
    cursor: 'pointer', textAlign: 'left'
  },
  resolveBtnTextWrap: { display: 'flex', flexDirection: 'column', gap: '3px' },
  resolveBtnTitle: { fontSize: '13px', fontWeight: '700' },
  resolveBtnSub: { fontSize: '11px', opacity: 0.8 },

  // Share Modal
  shareModal: {
    background: 'var(--pt-surface)', border: '1px solid var(--pt-line)',
    borderRadius: '22px', width: '100%', maxWidth: '520px',
    maxHeight: '90vh', overflow: 'auto', position: 'relative',
    boxShadow: '0 20px 60px rgba(0,0,0,0.35)'
  },
  shareModalHeader: {
    display: 'flex', alignItems: 'center', gap: '14px',
    padding: '20px 20px 16px'
  },
  shareModalIcon: {
    width: '46px', height: '46px', borderRadius: '14px',
    background: 'rgba(16,185,129,0.1)',
    border: '1px solid rgba(16,185,129,0.2)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
  },
  shareModalTitle: {
    color: 'var(--pt-ink)', fontSize: '18px', fontWeight: '700', margin: 0
  },
  shareModalSub: { color: '#10B981', fontSize: '13px', margin: '3px 0 0' },
  sharePreview: {
    margin: '0 20px',
    background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    borderRadius: '12px', padding: '14px',
    maxHeight: '200px', overflowY: 'auto'
  },
  sharePreviewText: {
    color: 'var(--pt-ink)', fontSize: '12px', lineHeight: '1.6',
    fontFamily: "'SF Mono', monospace",
    margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word'
  },
  sharePhoneGroup: {
    display: 'flex', flexDirection: 'column', gap: '6px',
    padding: '16px 20px 8px'
  },
  sharePhoneLabel: {
    display: 'flex', alignItems: 'center', gap: '6px',
    color: 'var(--pt-muted)', fontSize: '12px', fontWeight: '600',
    textTransform: 'uppercase', letterSpacing: '0.5px'
  },
  sharePhoneInput: {
    padding: '11px 14px', border: '1px solid var(--pt-line)',
    borderRadius: '10px', background: 'var(--pt-surface-soft)',
    color: 'var(--pt-ink)', fontSize: '14px', outline: 'none', fontFamily: 'inherit'
  },
  sharePhoneHint: {
    color: 'var(--pt-muted)', fontSize: '11px'
  },
  shareActions: {
    display: 'flex', gap: '10px', padding: '16px 20px 24px',
    flexWrap: 'wrap'
  },
  shareCopyBtn: {
    display: 'flex', alignItems: 'center', gap: '7px',
    background: 'var(--pt-surface-soft)',
    border: '1px solid var(--pt-line)',
    color: 'var(--pt-ink)', borderRadius: '12px',
    padding: '12px 20px', fontSize: '14px',
    fontWeight: '600', cursor: 'pointer', flex: '0 0 auto'
  },
  shareWhatsAppBtn: {
    display: 'flex', alignItems: 'center', gap: '8px',
    background: 'linear-gradient(135deg, #25D366, #128C7E)',
    color: '#FFF', border: 'none', borderRadius: '12px',
    padding: '12px 24px', fontSize: '14px',
    fontWeight: '700', cursor: 'pointer', flex: 1,
    justifyContent: 'center'
  },
}