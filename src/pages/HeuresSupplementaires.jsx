import { OvertimeLoadingScreen } from '../components/OvertimeExperience'
// ═══════════════════════════════════════════════════════════
// ⏱️ PAGE HEURES SUPPLÉMENTAIRES - AFROFUTURISTE
// ═══════════════════════════════════════════════════════════
import { useMemo, useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useNavigate } from 'react-router-dom'
/*  LA SIDEBAR ET SON RAIL — sa demande du 27/11 : « ramène la sidebar + son rail
    dans cette page, et n'oublie pas d'afficher les images des entreprises qui y
    sont ». Le patron n'est pas recopié : `CoqueAdmin` + `SidebarUnique` +
    `sectionsNavAdmin`, la même fabrique que Planning, Employés, Pauses, Retards,
    Absences et Jours fériés. La rubrique « Heures supplémentaires » y figure déjà
    (`sectionsNavAdmin.js`, ligne 73, gardée par `module_heures_supplementaires`),
    donc le rail s'allume ici tout seul.

    ⚠️ Le thème. Cette page a perdu SON bouton sombre/clair le 26/12 (« enlever
    les raccourcis, le bouton sombre/clair »), et le verrou qui le dit est dans
    `overtimeBrandAlignment.test.js`. Ce qui était défendu n'était pas de changer
    de thème : c'était d'entretenir UN SECOND thème à côté du global — une classe
    `.ot-dark` locale et son ancre `encheck.theme`. `useTheme()` n'est donc lu ici
    que pour BRANCHER la commande de la barre, jamais pour habiller la page : la
    page ne pose ni `data-theme`, ni classe, ni écriture de localStorage. */
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { useTheme } from '../contexts/ThemeContext'

import OvertimeDashboard, {
  OvertimeRulesDrawer,
} from '../components/OvertimeDashboard'
import ConstatHeuresComplementaires from '../components/ConstatHeuresComplementaires'
import TauxHeuresComplementaires from '../components/TauxHeuresComplementaires'
import ChangementFondement from '../components/ChangementFondement'
import BandeauNotifications from '../components/BandeauNotifications'
import TraceNotifications from '../components/TraceNotifications'
import EnSavoirPlusDoc from '../components/EnSavoirPlusDoc'
import { AIDE } from '../data/aide'
import {
  tauxALaDate,
  enregistrerTaux,
} from '../services/tauxHeuresComplementairesService'
import {
  alerterHeuresEnAttente,
  demanderChangementFondement,
  actesDeChangementFondement,
  appliquerEtNotifier,
  confirmerEtNotifier,
  notificationsNonLues,
  marquerNotificationLue,
  notificationsPourSuperadmin,
} from '../services/notificationsEntrepriseService'
import {
  overtimePeriod,
  csvCell,
  loadOvertimeRows,
  overtimeWorkedSeconds,
} from '../utils/overtimePresentation'
import { resoudrePlafondJournalier, plafondJournalierPays } from '../services/plafondJournalierPays'
import { reglesPays, DOMAINE_HS } from '../lib/conformiteTempsTravail'
import { baremeHebdomadaire } from '../lib/decompteHebdomadaire'
import { baremeDuSocle } from '../services/baremeDuSocle'
import { constatHeuresComplementaires } from '../lib/constatHeuresComplementaires'
import { heuresHebdomadairesDepuisMensuel } from '../lib/contratTravail'
import './HeuresSupplementaires.css'
import PageHeader from '../components/PageHeader'
import ConformiteTempsTravail from '../components/ConformiteTempsTravail'
import RecalculBenin from '../components/RecalculBenin'
import {
  recalculerEntreprisesBenin,
  construireChampsRectification,
} from '../services/recalculEntreprisesBjn'
import { appliquerRecalcul } from '../services/recalculPays'
import { rectifierBulletin } from '../services/rectificationBulletins'
import BlocAccesRefuse from '../components/BlocAccesRefuse'
import FeatureService, { FEATURES } from '../services/featureService'
import HolidayService from '../services/holidayService'
import { Settings, Save, X, Lock, Info } from 'lucide-react'
import toast from 'react-hot-toast'
import { formaterDureeComplete } from '../utils/timezoneUtils'
import { ETIQUETTE_INDISPONIBLE } from '../lib/controleDisponible'

export default function HeuresSupplementaires() {
  /*  LE THÈME N'EST PLUS UNE AFFAIRE DE CETTE PAGE (26/12 : « enlever les
      raccourcis, le bouton sombre/clair »). `darkMode` ne sert plus à habiller :
      les jetons de la maison s'inversent à la racine (`[data-theme='dark']`,
      tokens.css), donc la page lit le thème GLOBAL et n'a plus de classe
      `.ot-dark` à entretenir à côté — deux thèmes l'un sur l'autre, c'est celui
      qui gagne par accident. */
  const requestId = useRef(0)
  /*  Le thème vient de la racine de l'application (`[data-theme='dark']`,
      tokens.css) : cette page ne l'habille pas, elle le transmet à la barre. */
  const { darkMode, toggleTheme } = useTheme()
  const [loadError, setLoadError] = useState('')
  const [admin, setAdmin] = useState(null)
  const [entreprises, setEntreprises] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedEntrepriseId, setSelectedEntrepriseId] = useState('all')

  // Période
  const [viewMode, setViewMode] = useState('daily') // daily, weekly, monthly
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split('T')[0],
  )

  // Feature & Settings
  const [accessChecked, setAccessChecked] = useState(false)
  const [hasAccess, setHasAccess] = useState(false)
  //  ⚠️ POURQUOI CE DIAGNOSTIC EXISTE
  //  Avant, l'ecran refusait l'acces en affichant TOUJOURS la meme phrase :
  //  « La gestion des heures supplementaires necessite l'activation du module ».
  //  Pour deux entreprises reelles (69d9f838, 586d6be9), c'est FAUX : leur
  //  module EST active, c'est l'abonnement qui manque. Un ecran qui dit le
  //  contraire de la verite envoie l'administrateur chercher au mauvais
  //  endroit -- et c'est moi qui avais ecrit cette phrase.
  const [diagnostic, setDiagnostic] = useState(null)
  const [overtimeSettings, setOvertimeSettings] = useState(null)
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [settingsForm, setSettingsForm] = useState({})
  /*  🚧 ROUND 185 — le plafond journalier du PAYS de l'entreprise affichée.
      ⚠️ `null` = ce pays n'en déclare pas : l'écran le dit au lieu d'inventer.
         Jamais un 8 ou un 12 de repli (voir services/plafondJournalierPays.js). */
  const plafondPays = (() => {
    const id = admin?.role === 'super_admin'
      ? selectedEntrepriseId
      : (admin?.selectedEnterprise?.id || admin?.enterprise_id)
    const ent = (entreprises || []).find((e) => e.id === id)
    return plafondJournalierPays(ent?.country_code || null)
  })()
  /*  🚧 ROUND 186 — CE PAYS DÉCOMPTE-T-IL À LA SEMAINE ?
      ⚠️ Quand oui, `daily_threshold` et `daily_threshold_major` n'ont plus
         rien à déclencher : la paie compte à la semaine (art. 147), et laisser
         ces deux champs dans le formulaire, c'est laisser croire qu'ils
         changent quelque chose. Ils ne changent rien — et le `|| 8` de la
         sauvegarde les réécrivait en plus à chaque enregistrement.
      ⚠️ Le barème vient de la fiche pays, comme la paie. `baremePays.source`
         vaut 'pays' quand le pays déclare vraiment ses taux : c'est la seule
         preuve qui autorise à retirer les champs du formulaire. Un pays muet
         garde son formulaire complet — on ne lui retire pas un réglage au nom
         d'une règle qu'on n'a pas lue. */
  const dates = overtimePeriod(selectedDate, viewMode)

  /*  ⚖️ ROUND 191 — LE SOCLE JURIDIQUE EST MAINTENANT BRANCHÉ ICI.
      ⚠️ CE QUI ÉTAIT ÉCRIT AVANT, ET QUI ÉTAIT FAUX : le barème venait
         uniquement de `reglesPays`, c'est-à-dire de la fiche pays embarquée
         dans le code. Le socle versionné — celui qui porte la source, la
         preuve et l'article — n'était lu NULLE PART par un calcul. L'écran
         du socle disait « non branché », et c'était vrai.
      ⚠️ POURQUOI UN `useState` ET UN `useEffect`, PAS UN APPEL DIRECT :
         `construireSemaine` est SYNCHRONE (hoursCalculator l.2369) et ne peut
         pas attendre une RPC. On lit donc le socle AVANT le calcul et on lui
         passe le résultat. Un `await` glissé dans le calculateur aurait rendu
         une promesse à la place d'un barème, et la paie aurait compté zéro.
      ⚠️ ET SI LA LECTURE ÉCHOUE, LE BARÈME DE LA FICHE RESTE, MAIS LE
         RÉSULTAT PORTE `socleIllisible` : le calcul continue, l'écran le dit.
         Un repli muet ferait croire que le socle a parlé alors qu'il n'a pas
         répondu — c'est exactement ce que la maison s'interdit. */
  /*  ⚖️ ROUND 191 — LE TAUX DES HEURES COMPLÉMENTAIRES, LU POUR DE VRAI.
      ⚠️ `null` AU DÉPART N'EST PAS « 0 % ». C'est « on ne sait pas encore »,
         puis « aucun taux fixé » quand la lecture a répondu zéro ligne. Les
         trois états sont distincts et l'écran les distingue : un taux à 0 %
         affiché par défaut ferait payer zéro une heure qui vaut quelque chose.
      ⚠️ UNE LECTURE RATÉE N'EST PAS « PAS DE TAUX ». On garde `tauxErreur`
         pour que l'écran le dise au lieu de proposer une saisie comme si de
         rien n'était — sinon un admin remplirait un champ déjà rempli. */
  const [tauxActuel, setTauxActuel] = useState(null)
  const [tauxErreur, setTauxErreur] = useState(null)
  /*  ⚖️ ROUND 198 — LES ACTES DE CHANGEMENT DE FONDEMENT ET LES NOTIFICATIONS.
      ⚠️ Deux états séparés, et ils ne se déduisent pas l'un de l'autre : un
         acte peut être appliqué sans que l'entreprise ait été prévenue
         (`notifiee_le` vide), et c'est précisément ce que l'écran doit dire. */
  const [actesFondement, setActesFondement] = useState([])
  const [notifications, setNotifications] = useState([])
  /*  🔔 ROUND 199 — LA TRACE DU SUPERADMINISTRATEUR.
      ⚠️ Il en a besoin pour suivre ce qu'il dépose : sans elle, il envoie des
         informations sans jamais savoir si elles sont arrivées. La base rend
         zéro ligne à un administrateur d'entreprise — c'est l'écran qui, en
         plus, le lui explique. */
  const [traceNotifications, setTraceNotifications] = useState([])
  const [traceErreur, setTraceErreur] = useState(null)

  const [socleBareme, setSocleBareme] = useState(null)
  const entrepriseActiveId = (() => {
    const id = admin?.role === 'super_admin'
      ? selectedEntrepriseId
      : (admin?.selectedEnterprise?.id || admin?.enterprise_id)
    return id || null
  })()
  const paysActif = (entreprises || [])
    .find((e) => e.id === entrepriseActiveId)?.country_code || null

  useEffect(() => {
    if (!entrepriseActiveId) { setTauxActuel(null); setTauxErreur(null); return undefined }
    let actif = true
    tauxALaDate({ entrepriseId: entrepriseActiveId })
      .then((r) => {
        if (!actif) return
        if (r.ok) { setTauxActuel(r.taux); setTauxErreur(null) }
        else { setTauxActuel(null); setTauxErreur(r.motif) }
      })
      .catch((e) => {
        if (!actif) return
        setTauxActuel(null)
        setTauxErreur(e?.message || 'lecture du taux impossible')
      })
    return () => { actif = false }
  }, [entrepriseActiveId])

  /*  ⚖️ ROUND 198 — LES ACTES ET LES NOTIFICATIONS, CHARGÉS ENSEMBLE.
      ⚠️ UN SEUL EFFET POUR LES DEUX, et c'est volontaire : l'écran d'un acte
         appliqué sans notification dit « l'entreprise n'a pas été prévenue »,
         et cette phrase dépend des DEUX lectures. Deux effets séparés
         produiraient un rendu intermédiaire où l'acte paraît muet alors qu'une
         notification vient d'être déposée.
      ⚠️ Une lecture qui échoue n'efface pas l'autre : on garde ce qu'on a et
         on n'affiche pas de notification inventée. */
  useEffect(() => {
    if (!entrepriseActiveId) {
      setActesFondement([])
      setNotifications([])
      return undefined
    }
    let actif = true
    Promise.all([
      actesDeChangementFondement({ entrepriseId: entrepriseActiveId }),
      notificationsNonLues({ entrepriseId: entrepriseActiveId }),
    ]).then(([rActes, rNotifs]) => {
      if (!actif) return
      if (rActes.ok) setActesFondement(rActes.actes)
      if (rNotifs.ok) setNotifications(rNotifs.notifications)
    }).catch(() => { /* on n'invente rien : les deux listes restent vides */ })
    return () => { actif = false }
  }, [entrepriseActiveId])

  /*  🔔 ROUND 199 — LA TRACE, LUE SEULEMENT PAR QUI PEUT LA VOIR.
      ⚠️ On ne l'appelle que pour un superadministrateur : la base refuserait
         de toute façon (la fonction rend zéro ligne), mais l'appeler pour un
         administrateur d'entreprise reviendrait à sonder une porte qu'on sait
         fermée. */
  useEffect(() => {
    if (admin?.role !== 'super_admin') { setTraceNotifications([]); setTraceErreur(null); return undefined }
    let actif = true
    notificationsPourSuperadmin({ entrepriseId: entrepriseActiveId || null })
      .then((r) => {
        if (!actif) return
        if (r.ok) { setTraceNotifications(r.notifications); setTraceErreur(null) }
        else { setTraceNotifications([]); setTraceErreur(r.motif) }
      })
      .catch((e) => {
        if (!actif) return
        setTraceNotifications([])
        setTraceErreur(e?.message || 'lecture impossible')
      })
    return () => { actif = false }
  }, [admin?.role, entrepriseActiveId])

  useEffect(() => {
    if (!paysActif) { setSocleBareme(null); return undefined }
    let actif = true
    baremeDuSocle({
      pays: paysActif,
      reglesPays: reglesPays(paysActif, DOMAINE_HS),
      date: dates?.debut || null,
    })
      .then((b) => { if (actif) setSocleBareme(b) })
      .catch(() => { if (actif) setSocleBareme(null) })
    return () => { actif = false }
  }, [paysActif, dates?.debut])

  const decompteHebdoPays = (() => {
    if (!paysActif) return null
    /*  ⚠️ LE BARÈME EST CELUI QUI VIENT DU SOCLE DÈS QU'IL EXISTE, même quand
        il est en désaccord avec la fiche : `baremeAvecSocle` a déjà tranché
        (`valeurQuiSApplique`) et porte `desaccords`. Reprendre la fiche ici
        écraserait silencieusement cette décision.
        ⚠️ MAIS LA CONDITION `source === 'pays'` RESTE : elle dit que le pays
        déclare VRAIMENT ses taux. Un pays muet garde son formulaire complet —
        on ne lui retire pas un réglage au nom d'une règle qu'on n'a pas lue. */
    const bareme = socleBareme
      || baremeHebdomadaire(reglesPays(paysActif, DOMAINE_HS))
    return bareme.source === 'pays' ? bareme : null
  })()
  const [savingSettings, setSavingSettings] = useState(false)
  //  D'où vient le seuil ? `provenance.origine` ∈ entreprise | defaut_produit |
  //  historique_incertain | inconnue. G7 : l'écran doit le dire, pas le deviner.
  const [provenance, setProvenance] = useState(null)

  // Data
  const [overtimeData, setOvertimeData] = useState([])
  /*  ⚖️ ROUND 190 — LA DURÉE DU CONTRAT, PAR SALARIÉ.
      Sans elle, le seuil de 40 h s'applique à un salarié qui a signé pour
      20 h. `employeeId → heures par semaine`, lu dans
      `employee_payroll_profiles` (la colonne est MENSUELLE là-bas).
      Un salarié absent de cette table n'est pas « à temps plein » : il est
      inconnu, et le constat le dit. */
  const [heuresContractuellesParEmploye, setHeuresContractuellesParEmploye] = useState(
    () => new Map(),
  )

  const navigate = useNavigate()

  useEffect(() => {
    const adminData = localStorage.getItem('admin')
    if (!adminData) {
      navigate('/login')
      return
    }

    const parsedAdmin = JSON.parse(adminData)
    setAdmin(parsedAdmin)

    /*  La requête des entreprises tourne pour TOUT LE MONDE depuis ce chapitre :
        le rail a besoin de l'entreprise active — sa pastille d'image et son nom —
        même quand le compte n'en voit qu'une. C'est `loadEntreprises` qui borne la
        requête au rôle, parce qu'un compte d'entreprise ne peut pas lire la table
        entière (politique d'accès), pas un `if` qui l'en prive silencieusement. */
    loadEntreprises(parsedAdmin)
    if (parsedAdmin.role !== 'super_admin') {
      const activeId =
        parsedAdmin.selectedEnterprise?.id || parsedAdmin.enterprise_id
      setSelectedEntrepriseId(activeId)
    }
  }, [navigate])

  // Ignore late permission/settings responses after an enterprise switch.
  useEffect(() => {
    let active = true
    setAccessChecked(false)
    setHasAccess(false)
    setDiagnostic(null)
    setOvertimeSettings(null)
    setProvenance(null)
    setSettingsForm({})
    const checkAccess = async () => {
      if (!admin) return
      const enterpriseId =
        admin.role === 'super_admin'
          ? selectedEntrepriseId
          : admin.selectedEnterprise?.id || admin.enterprise_id
      try {
        const access =
          enterpriseId === 'all'
            ? admin.role === 'super_admin'
            : !!enterpriseId &&
              (await FeatureService.hasFeature(
                enterpriseId,
                FEATURES.HEURES_SUPPLEMENTAIRES,
              ))
        //  ⚠️ `AvecOrigine` et pas `getOvertimeSettings` : la seconde fusionne
        //  les défauts avec la ligne en base et perd le fait qu'un seuil ait
        //  été CHOISI. C'est exactement le mensonge de libellé corrigé ici.
        const complet =
          access && enterpriseId !== 'all'
            ? await FeatureService.getOvertimeSettingsAvecOrigine(enterpriseId)
            : null

        //  On ne demande POURQUOI que lorsque l'acces est refuse : un appel
        //  supplementaire a chaque ouverture d'ecran serait du bruit.
        //  `diagnosticFeature` ne decide rien -- `hasFeature` a deja decide.
        //  Elle DECRIT. Si elle echoue, on garde le message generique : une
        //  panne du diagnostic ne doit pas rouvrir l'acces.
        let diag = null
        if (!access && enterpriseId && enterpriseId !== 'all') {
          try {
            diag = await FeatureService.diagnosticFeature(
              enterpriseId,
              FEATURES.HEURES_SUPPLEMENTAIRES,
            )
          } catch {
            diag = null
          }
        }

        if (!active) return
        setOvertimeSettings(complet?.settings || null)
        setProvenance(complet?.provenance || null)
        setSettingsForm(complet?.settings || {})
        setDiagnostic(diag)
        setHasAccess(access)
      } catch {
        if (active) setHasAccess(false)
      } finally {
        if (active) setAccessChecked(true)
      }
    }
    checkAccess()
    return () => {
      active = false
      requestId.current++
    }
  }, [admin, selectedEntrepriseId])

  useEffect(() => {
    if (admin && hasAccess && accessChecked) loadOvertimeData()
    return () => {
      requestId.current++
    }
  }, [
    admin,
    selectedDate,
    selectedEntrepriseId,
    hasAccess,
    accessChecked,
    overtimeSettings,
    viewMode,
  ])

  const loadEntreprises = async (adminData) => {
    /*  « N'oublie pas d'afficher les images des entreprises qui y sont. » — la
        leçon est déjà écrite dans la page Absences, et elle coûte cher à
        rediscover : la pastille du rail (`SelecteurEntreprise`) lit `logo_url` et
        le fait signer par `PhotoSignee`. Une requête qui ne demande PAS la colonne
        laisse la lettre du nom à l'écran, et on croit le logo perdu alors qu'il
        n'a jamais été demandé. `select('*')` la rapporte.

        Deux branches, un seul objet d'état : la liste pour le super_admin (le
        filtre « Toutes les entreprises » de l'en-tête la lit aussi), SA ligne
        pour un compte d'entreprise — `maybeSingle()` parce que la politique
        d'accès ne lui laisse pas lire la table entière, et qu'une liste vide ici
        éteindrait la pastille du rail sans un mot. */
    const requete = supabase.from('enterprises').select('*')
    if (adminData.role === 'super_admin') {
      const { data } = await requete.eq('is_active', true).order('name')
      setEntreprises(data || [])
      return
    }
    const propre =
      adminData.selectedEnterprise?.id || adminData.enterprise_id
    if (!propre) return
    const { data } = await requete.eq('id', propre).maybeSingle()
    setEntreprises(data ? [data] : [])
  }

  const loadOvertimeData = async () => {
    const request = ++requestId.current
    setLoading(true)
    setLoadError('')
    setOvertimeData([])
    try {
      let targetEnterpriseId = selectedEntrepriseId
      if (admin.role !== 'super_admin') {
        targetEnterpriseId = admin.selectedEnterprise?.id || admin.enterprise_id
      }

      let employeesQuery = supabase
        .from('employees')
        .select('*, enterprises(name)')
        .eq('is_active', true)
        .order('id')

      if (targetEnterpriseId !== 'all') {
        employeesQuery = employeesQuery.eq('enterprise_id', targetEnterpriseId)
      }

      const employees = await loadOvertimeRows(employeesQuery)

      /*  ⚖️ ROUND 190 — LES DURÉES CONTRACTUELLES, EN UNE REQUÊTE.
          ⚠️ Une erreur ici ne doit PAS vider l'écran : les heures sup restent
             calculables, seule la tranche « complémentaires » devient
             inconnue. On signale et on continue. */
      const contrats = new Map()
      const idsEmployes = (employees || []).map((e) => e.id).filter(Boolean)
      if (idsEmployes.length) {
        const { data: profils, error: profilsErr } = await supabase
          .from('employee_payroll_profiles')
          .select('employee_id, contract_hours_per_month, is_active')
          .in('employee_id', idsEmployes)
          .eq('is_active', true)
        if (!profilsErr) {
          for (const profil of profils || []) {
            //  ⚠️ La conversion n'est pas réécrite ici : elle vit dans
            //     `contratTravail.heuresHebdomadairesDepuisMensuel`, avec les
            //     deux autres endroits qui en avaient besoin. Quatre copies
            //     d'un même 52/12 finissent par diverger.
            const heures = heuresHebdomadairesDepuisMensuel(profil.contract_hours_per_month)
            if (heures) contrats.set(profil.employee_id, heures)
          }
        }
      }

      const startOfDay = new Date(`${dates[0]}T00:00:00Z`)
      const endOfNextDay = new Date(`${dates.at(-1)}T00:00:00Z`)
      endOfNextDay.setUTCDate(endOfNextDay.getUTCDate() + 1)
      endOfNextDay.setUTCHours(16, 0, 0, 0)

      let attendancesQuery = supabase
        .from('attendances')
        .select('*')
        .gte('check_time', startOfDay.toISOString())
        .lte('check_time', endOfNextDay.toISOString())
        .order('check_time', { ascending: true })
        .order('id')

      if (targetEnterpriseId !== 'all') {
        attendancesQuery = attendancesQuery.eq(
          'enterprise_id',
          targetEnterpriseId,
        )
      }

      const attendances = await loadOvertimeRows(attendancesQuery)

      const enterpriseIds =
        targetEnterpriseId !== 'all'
          ? [targetEnterpriseId]
          : [
              ...new Set(
                employees?.map((e) => e.enterprise_id).filter(Boolean) || [],
              ),
            ]

      const allSchedules = await FeatureService.loadSchedules(enterpriseIds)

      // Resolve settings per company; never apply one company's rates to another.
      const settingsByEnterprise = new Map()
      const loadedHolidayMap = new Map()
      await Promise.all(
        enterpriseIds.map(async (entId) => {
          settingsByEnterprise.set(
            entId,
            targetEnterpriseId !== 'all'
              ? overtimeSettings
              : await FeatureService.getOvertimeSettings(entId),
          )
          // Sequential dates bound provider concurrency to the number of enterprises.
          for (const date of dates) {
            const holiday = await HolidayService.isHoliday(entId, date)
            if (holiday) loadedHolidayMap.set(`${entId}:${date}`, holiday)
          }
        }),
      )

      // ══════════════════════════════════════════════════════════
      // ✅ NOUVEAU : Charger les plannings employés en une requête
      // ══════════════════════════════════════════════════════════
      const employeeIds = employees?.map((e) => e.id) || []

      const allEmployeeSchedules = employeeIds.length
        ? await loadOvertimeRows(
            supabase
              .from('employee_schedules')
              .select('*, work_schedules(*)')
              .in('employee_id', employeeIds)
              .eq('is_active', true)
              .order('id'),
          )
        : []

      const employeeScheduleMap = new Map()
      ;(allEmployeeSchedules || []).forEach((es) => {
        employeeScheduleMap.set(es.employee_id, es)
      })

      /*  🚧 ROUND 185 — LE PLAFOND JOURNALIER VIENT DU PAYS (art. 146).
          ⚠️ Le calcul appliquait un seuil de 8 h qu'AUCUN texte béninois ne
             prévoit, et facturait « 8 h 52 d'heures sup » une journée de
             16 h 53 alors que la loi plafonne à 12 h. Le plafond se lit
             maintenant dans la fiche pays, par entreprise — jamais une
             constante du produit. */
      const paysParEntreprise = new Map()
      const plafondParEntreprise = new Map()
      ;(entreprises || []).forEach((e) => {
        paysParEntreprise.set(e.id, e.country_code || null)
        plafondParEntreprise.set(
          e.id,
          resoudrePlafondJournalier(e.country_code, settingsByEnterprise.get(e.id)?.plafond_journalier_heures ?? null),
        )
      })

      // ══════════════════════════════════════════════════════════

      const results =
        dates
          .flatMap((dateStr) =>
            (employees || []).map((employee) => {
              const empAttendances =
                attendances?.filter((a) => a.employee_id === employee.id) || []

              const totalSecondes = overtimeWorkedSeconds(
                empAttendances,
                dateStr,
              )

              // ══════════════════════════════════════════════════════
              // ✅ APPEL UNIQUE AU MOTEUR CENTRAL
              // ══════════════════════════════════════════════════════
              const holiday =
                loadedHolidayMap.get(`${employee.enterprise_id}:${dateStr}`) ||
                null

              const overtime = FeatureService.calculateOvertimeForEmployeeDay({
                totalWorkedSeconds: totalSecondes,
                employeeSchedule: employeeScheduleMap.get(employee.id) || null,
                enterpriseId: employee.enterprise_id,
                dateStr,
                allSchedules,
                overtimeSettings: settingsByEnterprise.get(
                  employee.enterprise_id,
                ),
                holiday,
                //  ⚖️ Le pays de CETTE entreprise, pas celui de l'écran.
                countryCode: paysParEntreprise.get(employee.enterprise_id) || null,
                plafondJourEntreprise: plafondParEntreprise.get(employee.enterprise_id)?.valeur ?? null,
              })

              return {
                employee,
                dateStr,
                totalSecondes,
                overtime,
                schedule: overtime.appliedSchedule || null,
                attendanceCount: empAttendances.length,
                isHoliday: !!holiday,
                holidayName: holiday?.name || null,
              }
            }),
          )
          //  ⚠️ Un jour REFUSÉ reste visible même s'il n'a pas d'heures
          //     calculables : le faire disparaître cacherait justement ce que
          //     l'utilisateur doit corriger.
          .filter((r) => r.totalSecondes > 0 || r.overtime?.refus)
          .sort(
            (a, b) =>
              (b.overtime.totalOvertimeSeconds || 0) -
              (a.overtime.totalOvertimeSeconds || 0),
          ) || []

      if (request === requestId.current) {
        setOvertimeData(results)
        setHeuresContractuellesParEmploye(contrats)
      }
    } catch (error) {
      console.error('Erreur chargement heures sup:', error)
      if (request === requestId.current)
        setLoadError(
          'Impossible de charger les pointages. Réessayez pour obtenir des résultats fiables.',
        )
    }
    if (request === requestId.current) setLoading(false)
  }

  // Save settings
  const handleSaveSettings = async () => {
    const enterpriseId =
      admin.role === 'super_admin'
        ? selectedEntrepriseId
        : admin.selectedEnterprise?.id || admin.enterprise_id

    if (!enterpriseId || enterpriseId === 'all') {
      toast.error('Sélectionnez une entreprise')
      return
    }

    const fields = [
      ['overtime_major_after_hours', 0.5, 8],
      ['rate_normal', 0.01, Infinity],
      ['rate_major', 0.01, Infinity],
      ['rate_sunday', 0.01, Infinity],
      ['rate_holiday', 0.01, Infinity],
    ]
    if (
      fields.some(
        ([key, min, max]) =>
          settingsForm[key] != null &&
          (settingsForm[key] === '' ||
            !Number.isFinite(settingsForm[key]) ||
            settingsForm[key] < min ||
            settingsForm[key] > max),
      )
    ) {
      toast.error(
        'Vérifiez les valeurs : taux strictement positifs et palier entre 0,5 et 8 heures.',
      )
      return
    }
    /*  🚧 LE PLAFOND JOURNALIER — validé AVANT d'atteindre la base.
        ⚠️ Une valeur au-dessus du plafond légal n'est PAS une erreur de
           saisie : c'est un refus de principe. On laisse passer la sauvegarde
           (l'entreprise peut aussi choisir de baisser), mais on prévient que
           la valeur du pays sera appliquée à la place. La règle vit dans
           `resoudrePlafondJournalier`, pas ici — un écran ne décide pas du droit. */
    if (settingsForm.plafond_journalier_heures !== undefined
        && settingsForm.plafond_journalier_heures !== '') {
      const demande = Number(settingsForm.plafond_journalier_heures)
      if (!Number.isFinite(demande) || demande <= 0) {
        toast.error('Le plafond journalier doit être un nombre d’heures strictement positif.')
        return
      }
      const resolu = resoudrePlafondJournalier(
        plafondPays ? (entreprises.find((e) => e.id === enterpriseId)?.country_code || null) : null,
        demande,
      )
      if (resolu.refus) toast.error(resolu.refus.motif)
    }

    //  Une case cochée sans seuil valide produirait une alerte fantôme : on
    //  refuse la sauvegarde plutôt que d'enregistrer un réglage inopérant.
    if (settingsForm.alerte_hebdo_activee === true) {
      const seuil = Number(settingsForm.weekly_threshold)
      if (!Number.isFinite(seuil) || seuil <= 0 || seuil > 168) {
        toast.error(
          'Indiquez un seuil hebdomadaire entre 1 et 168 heures pour activer l’alerte.',
        )
        return
      }
    }
    if (savingSettings) return
    setSavingSettings(true)
    try {
      /*  🚧 ROUND 186 — CE QUE L'ÉCRAN N'AFFICHE PAS NE S'ÉCRIT PAS.
          ⚠️ `settingsForm` contient TOUJOURS `daily_threshold` : la lecture le
             remplit avec les défauts fusionnés, même quand le champ a disparu
             de l'écran parce que le pays décompte à la semaine. Le transmettre
             tel quel aurait suffi à réécrire 8 en base à chaque sauvegarde —
             le `|| 8` serait revenu par la porte du formulaire.
          ⚠️ On retire donc explicitement les clés que cet écran ne montre pas
             dans ce cas. Retirées du payload, elles ne sont pas écrites, et la
             ligne en base garde la valeur qu'un humain a posée. */
      const chargeUtile = decompteHebdoPays
        ? Object.fromEntries(
          Object.entries(settingsForm).filter(
            ([cle]) => cle !== 'daily_threshold' && cle !== 'daily_threshold_major',
          ),
        )
        : settingsForm

      const resultat = await FeatureService.saveOvertimeSettings(
        enterpriseId,
        chargeUtile,
      )

      //  ⚖️ LE PLANCHER LÉGAL PARLE AVANT LE « OK » (round 149).
      //  Un refus n'est pas une panne : c'est le pays qui impose un minimum.
      //  On affiche le chiffre saisi, le plancher, et la source — jamais
      //  « erreur lors de la sauvegarde », qui ferait croire à un bug.
      if (resultat && resultat.ok === false) {
        if (resultat.motif === 'sous_plancher_legal') {
          toast.error(resultat.message, { duration: 9000 })
        } else {
          toast.error(resultat.message || 'Sauvegarde refusée.')
        }
        return
      }

      toast.success('Paramètres sauvegardés')
      setOvertimeSettings({ ...settingsForm })
      setShowSettingsModal(false)
    } catch {
      toast.error(
        'Erreur lors de la sauvegarde. Vos modifications sont conservées.',
      )
    } finally {
      setSavingSettings(false)
    }
  }

  const exportCSV = () => {
    const headers = [
      'Date',
      'Matricule',
      'Nom',
      'Prénom',
      'Poste',
      'Temps travaillé',
      'Seuil',
      'Heures Sup',
      'H.Sup Majorées',
      'Total H.Sup',
      'Taux Normal',
      'Taux Majoré',
    ]

    const rows = overtimeData.map((r) => [
      r.dateStr,
      r.employee.matricule,
      r.employee.last_name,
      r.employee.first_name,
      r.employee.position || '',
      formaterDureeComplete(r.totalSecondes),
      formaterDureeComplete(r.overtime.contractualSeconds || 0),
      r.overtime.hasOvertime
        ? formaterDureeComplete(r.overtime.overtimeSeconds)
        : '0',
      r.overtime.overtimeMajorSeconds
        ? formaterDureeComplete(r.overtime.overtimeMajorSeconds)
        : '0',
      r.overtime.hasOvertime
        ? formaterDureeComplete(r.overtime.totalOvertimeSeconds)
        : '0',
      r.overtime.hasOvertime ? `${r.overtime.rateApplied}%` : '',
      r.overtime.overtimeMajorSeconds ? `${r.overtime.rateMajorApplied}%` : '',
    ])

    const csvContent = [
      headers.map(csvCell).join(','),
      ...rows.map((r) => r.map(csvCell).join(',')),
    ].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `heures_sup_${dates[0]}_${dates.at(-1)}.csv`
    /*  L'ancre est AJOUTÉE au document avant le clic, puis retirée. Une ancre
          détachée ne déclenche le téléchargement que selon le navigateur — et un
          bouton qui « ne fait rien » est exactement le reproche reçu ce matin.
          Ce point n'est PAS verrouillé par un test : il n'y a pas de navigateur
          dans ce dépôt, et `URL.createObjectURL` n'existe pas en jsdom. */
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  //  ⚠️ G7 / V-B3 : l'écran affiche des heures et un seuil. S'il ne peut pas
  //  évaluer le contrôle hebdomadaire, il le DIT — un tableau plein de chiffres
  //  muet sur le contrôle se lit comme une conformité constatée.
  //
  //  On ne réutilise pas `pourquoiControleIndisponible` tel quel : ici, le
  //  moteur de paie n'est pas passé, c'est le RÉGLAGE qui parle. On construit
  //  donc le même objet, avec le même vocabulaire, à partir de l'origine lue.
  const etatControle = useMemo(() => {
    if (!hasAccess) return null
    const seuil = Number(settingsForm.weekly_threshold)
    const seuilChoisi = Number.isFinite(seuil) && seuil > 0

    if (!seuilChoisi) {
      return {
        etiquette: ETIQUETTE_INDISPONIBLE,
        raison: 'Aucun seuil hebdomadaire choisi : le dépassement n’est pas mesuré.',
      }
    }
    if (settingsForm.alerte_hebdo_activee !== true) {
      return {
        etiquette: ETIQUETTE_INDISPONIBLE,
        raison: 'L’alerte n’est pas activée : aucun dépassement n’est signalé.',
      }
    }
    //  Origine incertaine : la valeur existe, mais personne ne peut prouver
    //  qu'elle a été CHOISIE. On le dit sans retirer l'alerte (la case est la
    //  preuve de l'acte, décision du 24/10/2026).
    if (provenance?.origine === 'historique_incertain') {
      return {
        etiquette: 'Origine à confirmer',
        raison: `Seuil de ${seuil} h identique à un défaut du produit : impossible de savoir s’il a été choisi.`,
      }
    }
    if (provenance?.origine === 'inconnue') {
      return {
        etiquette: 'Origine inconnue',
        raison: 'Le seuil enregistré n’a pas pu être relu : son origine n’est pas établie.',
      }
    }
    return null
  }, [hasAccess, settingsForm.weekly_threshold, settingsForm.alerte_hebdo_activee, provenance])

  /* ═══ LA BARRE ET SON RAIL — la demande du 27/11 ═══
      Une seule fabrique de sections pour toutes les pages de l'admin : cette
      page ne se décrit pas une navigation, elle la demande. La rubrique
      « Heures supplémentaires » y figure déjà (`sectionsNavAdmin.js`), gardée
      par `module_heures_supplementaires` — le rail s'allume donc ici tout seul,
      et le jour où la liste change, cette page suit sans y toucher.

      `moduleActif` : pour le super_admin, tout est montré — la page voisine
      s'ouvre par SA propre porte, pas par un grisonnement décidé ici. Pour un
      compte d'entreprise, c'est la ligne lue en base qui décide. */
  const sectionsNav = sectionsNavAdmin({
    admin,
    moduleActif: (champ) => {
      if (admin?.role === 'super_admin') return true
      const propre = admin?.selectedEnterprise?.id || admin?.enterprise_id
      const ligne = entreprises.find((e) => e.id === propre)
      return Boolean(ligne?.[champ])
    },
  })
  const nomAdmin =
    `${admin?.first_name || ''} ${admin?.last_name || ''}`.trim() ||
    admin?.name ||
    admin?.email ||
    'Administrateur'
  /*  L'entreprise que la pastille du rail doit montrer. Pour un compte
      d'entreprise, la liste n'a qu'une ligne et le filtre de l'en-tête reste à
      `null` : on retombe donc sur cette ligne, sinon la pastille s'éteindrait
      sans un mot (la leçon est la même qu'à la page Absences). */
  const entrepriseActive =
    entreprises.find((e) => e.id === selectedEntrepriseId) ||
    (admin?.role !== 'super_admin' ? entreprises[0] : null) ||
    null

  /*  Le rail change d'entreprise comme le filtre de l'en-tête : la même
      séquence, pas un second chemin — un `requestId` qui ne s'incrémenterait pas
      ici laisserait la réponse en retard de la période précédente écrire sur la
      nouvelle. Le tiroir des règles se referme avec le changement : ses champs
      portent les réglages de l'entreprise que l'on quitte. */
  const surEntreprise = (choix) => {
    const id = typeof choix === 'string' ? choix : choix?.id || null
    if (id === selectedEntrepriseId) return
    requestId.current++
    setOvertimeData([])
    setLoading(true)
    setSelectedEntrepriseId(id)
    setShowSettingsModal(false)
  }

  /*  ⚖️ LE CONSTAT DES HEURES COMPLÉMENTAIRES (round 190).
      ⚠️ Il se calcule à partir des lignes DÉJÀ rendues par le moteur : cet
         écran ne reconstruit aucune semaine, il relit un total de secondes.
         Le calcul vit dans `constatHeuresComplementaires` — un écran ne
         décide pas du droit, il l'affiche.
      ⚠️ `useMemo` ET PAS une affectation nue : recalculer ce regroupement à
         chaque rendu (il y en a beaucoup, cette page est animée) ferait
         clignoter le tri par gravité. */
  const constatComplementaires = useMemo(
    () => constatHeuresComplementaires({
      lignes: overtimeData,
      paysParEntreprise: new Map(
        (entreprises || []).map((e) => [e.id, e.country_code || null]),
      ),
      heuresContractuellesParEmploye,
      /*  ⚖️ ROUND 193 — LE CONSTAT REÇOIT LE TAUX POUR NE PAS MENTIR.
          ⚠️ Sans lui, l'encadré affirmait « comptées et non valorisées »
             pendant que le bulletin payait le taux. Le constat ne calcule
             toujours aucun montant : il dit seulement si un taux existe, sur
             quoi il repose, et depuis quand personne n'a relu le texte. */
      tauxHeuresComplementaires: tauxActuel,
    }),
    [overtimeData, entreprises, heuresContractuellesParEmploye, tauxActuel],
  )

  /*  🔔 ROUND 199 — L'ALERTE « HEURES EN ATTENTE » A ENFIN UN ÉMETTEUR.
      ⚠️ AVANT CE BLOC, le type `heures_complementaires_en_attente` existait en
         base sans que personne ne le produise : la dette était visible sur le
         bulletin du salarié et dans l'encadré, mais l'employeur n'en était
         prévenu nulle part. Une dette qu'on ne découvre qu'en cherchant n'est
         pas signalée, elle est disponible.

      ⚠️ PLACÉ APRÈS LE `useMemo` DU CONSTAT, ET C'EST UN DÉFAUT CORRIGÉ.
         Une première version le mettait plus haut dans le fichier : l'effet
         s'exécutait au rendu, avant que la constante qu'il lit n'existe, et
         la page levait une erreur de portée. Le hoisting ne s'applique pas
         aux `const` de bloc.

      ⚠️ LA DÉCISION N'EST PAS PRISE ICI. `alerterHeuresEnAttente` porte les
         trois garde-fous (seuil, mémoire, empreinte). Cet effet se déclenche à
         chaque rendu : c'est bien la décision qui empêche le bruit, pas le
         fait qu'on l'appelle rarement.

      ⚠️ ON NE BLOQUE PAS L'ÉCRAN SUR CET ENVOI : un échec d'alerte ne doit
         pas empêcher de consulter ses heures. */
  useEffect(() => {
    if (!entrepriseActiveId) return
    const heures = constatComplementaires?.total?.heuresComplementaires || 0
    if (!(heures > 0)) return
    alerterHeuresEnAttente({
      entrepriseId: entrepriseActiveId,
      heures,
      periode: dates?.[0] ? String(dates[0]).slice(0, 7) : null,
      notificationsExistantes: notifications,
    }).catch(() => { /* une alerte qui échoue ne casse pas l'écran */ })
  }, [entrepriseActiveId, constatComplementaires, notifications, dates])

  return (
    <CoqueAdmin
      sidebar={
        <SidebarUnique
            admin={admin}
            sections={sectionsNav}
          nomAdmin={nomAdmin}
          initialeAdmin={
            (admin?.first_name || nomAdmin || 'A').charAt(0).toUpperCase()
          }
          darkMode={darkMode}
          surTheme={toggleTheme}
          surDeconnexion={() => {
            localStorage.removeItem('admin')
            localStorage.removeItem('last_enterprise_id')
            navigate('/login')
          }}
          entreprises={entreprises}
          entrepriseActive={entrepriseActive}
          surEntreprise={surEntreprise}
        />
      }
    >
    <div className="ot-page">
      <PageHeader title="Heures supplémentaires" />
      <div className="ot-bandeau-bogolan" aria-hidden="true" />
      <main className="ot-main">
        {!accessChecked ? (
          <OvertimeLoadingScreen checkingAccess />
        ) : !hasAccess ? (
          <BlocAccesRefuse diagnostic={diagnostic} onRetour={() => navigate('/pointages')} />
        ) : (
          <>
            {/*  ⏱️ LE CONTRÔLE INDISPONIBLE TIENT EN UNE LIGNE.
                ⚠️ La phrase entière reste — elle est la seule à dire POURQUOI
                    le dépassement n'est pas mesuré — mais elle n'occupe plus
                    trois lignes au-dessus des chiffres : elle s'ouvre. */}
            {etatControle && (
              <p className="ot-controle-indisponible" role="status">
                <strong className="ot-controle-mot">{etatControle.etiquette}</strong>
                <span>{etatControle.raison}</span>
              </p>
            )}
            {/*  ⚠️ CE QUE LE PAYS EXIGE, FACE À CE QUE L'ENTREPRISE A RÉGLÉ.
                 Le module existait avec 601 lignes de tests et aucun écran :
                 une règle qui ne s'affiche pas ne protège personne. */}
            {entrepriseActive?.country_code && overtimeSettings && (
              <ConformiteTempsTravail
                pays={entrepriseActive.country_code}
                config={overtimeSettings}
              />
            )}
            {/*  ⚖️ LE RECALCUL — RÉSERVÉ AU SUPER_ADMIN.
                 ⚠️ Il réécrit la paie de TOUTES les entreprises béninoises :
                    ce n'est pas une action d'entreprise, c'est une action de
                    plateforme. Un administrateur d'entreprise ne voit même pas
                    le bouton — et le service, lui, ne dépend pas de l'écran. */}
            {admin?.role === 'super_admin' && (
              <RecalculBenin
                preparer={async () => {
                  //  ⚠️ Aucune entreprise n'est passée : le périmètre vient du
                  //     pays, pas de l'écran. C'est là que « ne concerne que
                  //     les entreprises enregistrées au Bénin » est appliqué.
                  return recalculerEntreprisesBenin()
                }}
                appliquer={(lignes) => appliquerRecalcul({
                  lignes,
                  rectifier: rectifierBulletin,
                  regulariserBaisse: true,
                  construireChamps: (l) => construireChampsRectification(l, {
                    original: l.originalComplet || {},
                    enterprise: entreprises.find((e) => e.id === l.enterpriseId) || {},
                  }),
                })}
              />
            )}
            {/*  ⚖️ ROUND 190 — CE QUE LE CONTRAT CHANGE AU CONSTAT.
                 Le constat est rendu par un composant à part : il se teste
                 sur ses vraies données, sans monter les cinq lectures de
                 cette page. Un écran qui ne peut pas être testé finit par ne
                 plus être vérifié du tout. */}
            <ConstatHeuresComplementaires constat={constatComplementaires} />

            {/*  ⚖️ ROUND 191 — LE TAUX SE SAISIT LÀ OÙ IL SE LIT.
                 ⚠️ Ce bloc existait dans le round 191 sous forme de module
                    testé, mais AUCUN écran ne le montait : c'est exactement la
                    dette qu'on vient de payer (une règle déclarée et jamais
                    branchée). Il est donc monté ici, à côté du constat qu'il
                    explique — pas dans un écran qui ne le calcule pas. */}
            {/*  🔔 ROUND 198 — CE QUE L'ENTREPRISE APPREND EN ARRIVANT.
                ⚠️ AVANT l'écran du taux : une règle changée sans accord doit
                   se voir avant qu'on lise le taux qu'elle a produit. */}
            <BandeauNotifications
              notifications={notifications}
              onMarquerLue={async (n) => {
                const r = await marquerNotificationLue({ notificationId: n.id })
                if (!r.ok) return
                /*  ⚠️ On retire de la liste APRÈS confirmation de la base. Le
                    retrait optimiste ferait disparaître une information qui
                    n'est pas enregistrée comme lue, et elle reviendrait au
                    prochain chargement sans explication. */
                setNotifications((liste) => liste.filter((x) => x.id !== n.id))
              }}
            />

            {tauxErreur ? (
              /*  ⚠️ LE MESSAGE TECHNIQUE NE S'AFFICHE PLUS.
                  La capture du 13/12 montrait « Could not find the function
                  public.encheck_taux_hc_a_la_date(p_enterprise) in the schema
                  cache » en pleine page. Pour un dirigeant, ça ne veut pas
                  dire « non vérifié », ça veut dire « le logiciel est cassé ».
                  Il reste lisible, mais dans le détail, et en français. */
              <p className="ot-aide ot-aide--replie" role="status">
                <strong>Le taux des heures complémentaires n’a pas pu être lu.</strong>{' '}
                Cela ne prouve pas qu’aucun taux n’existe.{' '}
                <details className="ot-detail-technique">
                  <summary>Détail technique</summary>
                  <code>{tauxErreur}</code>
                </details>
              </p>
            ) : admin?.role === 'super_admin' || entrepriseActiveId ? (
              <TauxHeuresComplementaires
                tauxActuel={tauxActuel}
                desactive={Boolean(tauxErreur)}
                onEnregistrer={async (saisie) => {
                  const r = await enregistrerTaux({
                    entrepriseId: entrepriseActiveId,
                    saisie,
                  })
                  //  ⚠️ Un refus de la base doit REMONTER au composant, qui
                  //     l'affiche tel quel : l'avaler ici ferait croire à un
                  //     enregistrement réussi.
                  if (!r.ok) throw new Error(r.motif)
                  const relu = await tauxALaDate({ entrepriseId: entrepriseActiveId })
                  if (relu.ok) setTauxActuel(relu.taux)
                }}
              />
            ) : null}

            {/*  ⚖️ ROUND 198 — L'ÉCRAN QUI MANQUAIT À L'ACTE.
                ⚠️ Il est monté À CÔTÉ du taux, pas ailleurs : c'est le même
                   objet (ce taux, ce fondement), et le séparer obligerait à
                   se souvenir de deux écrans pour une seule décision. */}
            {entrepriseActiveId || admin?.role === 'super_admin' ? (
              <ChangementFondement
                regle={tauxActuel}
                actes={actesFondement}
                role={admin?.role}
                desactive={Boolean(tauxErreur)}
                onDemander={async (saisie) => {
                  const r = await demanderChangementFondement({
                    entrepriseId: entrepriseActiveId,
                    ...saisie,
                  })
                  if (!r.ok) throw new Error(r.motif)
                  const relus = await actesDeChangementFondement({ entrepriseId: entrepriseActiveId })
                  if (relus.ok) setActesFondement(relus.actes)
                }}
                onConfirmer={async (acte) => {
                  const r = await confirmerEtNotifier({ acteId: acte.id, accepter: true })
                  if (!r.ok) throw new Error(r.motif)
                  const relus = await actesDeChangementFondement({ entrepriseId: entrepriseActiveId })
                  if (relus.ok) setActesFondement(relus.actes)
                }}
                onRefuser={async (acte, { motif }) => {
                  const r = await confirmerEtNotifier({ acteId: acte.id, accepter: false, motif })
                  if (!r.ok) throw new Error(r.motif)
                  const relus = await actesDeChangementFondement({ entrepriseId: entrepriseActiveId })
                  if (relus.ok) setActesFondement(relus.actes)
                }}
                onAppliquer={async (acte, { sansConfirmation, motif }) => {
                  /*  ⚠️ ON APPELLE LA VARIANTE NOTIFIANTE, JAMAIS `appliquer`
                      seul : une application silencieuse est exactement le
                      défaut que ce round ferme. */
                  const r = await appliquerEtNotifier({
                    acteId: acte.id, sansConfirmation, motif,
                  })
                  if (!r.ok) throw new Error(r.motif)
                  const relus = await actesDeChangementFondement({ entrepriseId: entrepriseActiveId })
                  if (relus.ok) setActesFondement(relus.actes)
                  const reluTaux = await tauxALaDate({ entrepriseId: entrepriseActiveId })
                  if (reluTaux.ok) setTauxActuel(reluTaux.taux)
                  /*  ⚠️ ET LA TRACE SE RELIT APRÈS L'APPLICATION : c'est à cet
                      instant qu'une notification vient d'être déposée pour
                      l'entreprise. La laisser en arrière-plan afficherait
                      « aucune notification » juste après en avoir déposé une.
                      ⚠️ ON NE DÉPEND PAS D'UN RAFRAÎCHISSEMENT POUR L'AFFICHER :
                      l'acte qu'on vient d'appliquer EST la notification
                      déposée. On la montre avec ses zéros de lecture — « personne
                      ne l'a encore lue » est exact à cette seconde-là — puis on
                      recharge pour laisser la base dire le reste. */
                  const idLocal = `acte-${acte.id}`
                  setTraceNotifications((avant) => [{
                    id: idLocal,
                    entreprise_nom: entreprises.find((e) => e.id === entrepriseActiveId)?.name || null,
                    gravite: 'information',
                    titre: 'Le fondement de la règle de paie a changé après application de votre décision',
                    creee_le: new Date().toISOString(),
                    lue_par: 0, administrateurs: 0, lu_par_tous: false,
                  }, ...(avant || []).filter((n) => String(n.id) !== idLocal)])
                  const reluTrace = await notificationsPourSuperadmin({
                    entrepriseId: entrepriseActiveId || null,
                  })
                  if (reluTrace.ok && reluTrace.notifications.length) {
                    setTraceNotifications(reluTrace.notifications)
                  }
                }}
              />
            ) : null}

            {/*  🔔 ROUND 199 — CE QUE LE SUPERADMINISTRATEUR PEUT VÉRIFIER.
                ⚠️ Monté juste après l'acte : c'est la suite logique — on
                   applique, puis on regarde si l'entreprise l'a appris. */}
            {admin?.role === 'super_admin' ? (
              <TraceNotifications
                notifications={traceNotifications}
                estSuperAdmin
                erreur={traceErreur}
              />
            ) : null}

            <OvertimeDashboard
              rows={overtimeData}
              dates={dates}
              mode={viewMode}
              setMode={setViewMode}
              selectedDate={selectedDate}
              setDate={setSelectedDate}
              loading={loading}
              error={loadError}
              retry={loadOvertimeData}
              enterprises={entreprises}
              enterpriseId={selectedEntrepriseId}
              setEnterprise={(id) => {
                requestId.current++
                setOvertimeData([])
                setLoading(true)
                setSelectedEntrepriseId(id)
                setShowSettingsModal(false)
              }}
              isSuperAdmin={admin?.role === 'super_admin'}
              canEdit={admin?.role === 'super_admin' || admin?.role === 'admin'}
              onSettings={() => setShowSettingsModal(true)}
              onExport={exportCSV}
              />
          </>
        )}
      </main>

      {showSettingsModal && (
        <OvertimeRulesDrawer
          busy={savingSettings}
          onClose={() => setShowSettingsModal(false)}
        >
          <div className="ot-rules-header">
            <div className="ot-rules-titre">
              <span className="ot-coin">
                <Settings size={20} aria-hidden="true" />
              </span>
              <div>
                <h2>Règles de calcul</h2>
                <span className="ot-aide">Configuration des seuils et taux</span>
              </div>
            </div>
            <button
              aria-label="Fermer les règles"
              disabled={savingSettings}
              onClick={() => setShowSettingsModal(false)}
              className="ch-btn-contour ot-carre"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="ot-rules-body">
            <details>
              <summary>Comment les seuils sont-ils définis ?</summary>
              <div className="ot-info">
                <Info size={16} className="ot-info-icone" aria-hidden="true" />
                <div>
                  <p className="ot-info-titre">Le Planning définit le seuil de base</p>
                  <p className="ot-info-texte">
                    Les heures contractuelles sont calculées automatiquement
                    depuis le planning (ex: 08h-17h avec 1h pause = 8h de
                    seuil). Ces paramètres définissent uniquement les{' '}
                    <strong>taux de majoration</strong> et{' '}
                    <strong>l'écart déclenchant le taux majoré</strong>.
                  </p>
                </div>
              </div>
            </details>
            {/*  🚧 ROUND 185 — LE PLAFOND JOURNALIER, SÉPARÉ DU DÉCLENCHEMENT.
                ⚠️ Deux notions que le produit confondait :
                   · le DÉCLENCHEMENT (ci-dessous) décide quand une heure
                     devient supplémentaire ;
                   · le PLAFOND (ici) dit jusqu'où la loi autorise à aller.
                   Une journée au-delà du plafond n'est pas « plus d'heures
                   sup » : c'est une journée hors cadre légal. */}
            <div className="ot-rules-section">
              <h3>Plafond journalier</h3>
              {plafondPays ? (
                <>
                  <p className="ot-aide">
                    <strong>{plafondPays.valeur} h par jour</strong>
                    {plafondPays.article ? ` — ${plafondPays.article}` : ''}.
                    C'est un <strong>maximum</strong> : vous pouvez le baisser, jamais
                    le relever. Ce n'est pas un seuil de déclenchement — les
                    heures supplémentaires se décomptent à la semaine.
                  </p>
                  <div className="ot-champ">
                    <label className="ot-etiquette" htmlFor="ot-plafond_journalier_heures">
                      Votre plafond (heures) — laisser vide pour {plafondPays.valeur} h
                    </label>
                    <input
                      id="ot-plafond_journalier_heures"
                      disabled={savingSettings}
                      type="number"
                      step="0.5"
                      min="0.5"
                      max={plafondPays.valeur}
                      placeholder={String(plafondPays.valeur)}
                      value={settingsForm.plafond_journalier_heures ?? ''}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          plafond_journalier_heures:
                            e.target.value === '' ? '' : Number(e.target.value),
                        })
                      }
                      className="ot-champ-cadre"
                    />
                    <span className="ot-aide">
                      {settingsForm.plafond_journalier_heures
                        && Number(settingsForm.plafond_journalier_heures) > plafondPays.valeur
                        ? `⚠️ ${settingsForm.plafond_journalier_heures} h dépasse le plafond légal de ${plafondPays.valeur} h : ${plafondPays.valeur} h sera appliqué et le dépassement signalé.`
                        : `Au-delà de cette durée, la journée est signalée comme dépassement — elle n'est pas majorée davantage.`}
                    </span>
                  </div>
                </>
              ) : (
                <EnSavoirPlusDoc
                  entree={AIDE.HEURES_SUPPLEMENTAIRES_PLAFOND}
                  quand="pays_muet"
                  titre="Pourquoi le produit n’invente pas de plafond"
                  className="ot-aide"
                />
              )}
            </div>

            {decompteHebdoPays ? (
              /*  🚧 ROUND 186 — UN PAYS QUI DÉCOMPTE À LA SEMAINE N'A RIEN À
                  DÉCLENCHER AU JOUR.

                  ⚠️ CE QUI ÉTAIT AFFICHÉ ICI. Un champ « après combien d'heures
                     sup » et un exemple qui posait 8 h de travail contractuel
                     EN DUR : « 0h → 8h = temps contractuel ». Au Bénin, la
                     semaine légale est de 40 h (art. 142) et le décompte se fait
                     sur la semaine (art. 147) : ce champ ne déclenchait rien du
                     tout, et l'exemple décrivait une règle qui n'existe pas.
                  ⚠️ Le champ n'est pas seulement masqué : il QUITTE le
                     formulaire. Une valeur absente ne s'écrit pas, donc la ligne
                     en base garde celle qu'un humain a posée — c'est la moitié
                     du nettoyage du `|| 8`. */
              <div className="ot-rules-section">
                <h3>Déclenchement</h3>
                <p className="ot-aide">
                  Ce pays décompte les heures supplémentaires{' '}
                  <strong>à la semaine</strong> : le déclenchement est le seuil
                  hebdomadaire de {decompteHebdoPays.seuilHebdo} h
                  {decompteHebdoPays.article ? ` (${decompteHebdoPays.article})` : ''},
                  puis {decompteHebdoPays.tauxPalier1} % jusqu'à{' '}
                  {decompteHebdoPays.palier1Jusqua} h et{' '}
                  {decompteHebdoPays.tauxPalier2} % au-delà. Il n'y a pas de
                  seuil journalier de déclenchement à régler : la journée n'est
                  là que pour le plafond du dessus.
                </p>
                <EnSavoirPlusDoc
                  entree={AIDE.HEURES_SUPPLEMENTAIRES_DECOMPTE}
                  quand="pays_decompte_semaine"
                  titre="Pourquoi une journée longue ne déclenche rien"
                  className="ot-aide"
                />
                {/*  ⚖️ ROUND 191 — D'OÙ VIENT CE BARÈME, ET CE QU'ON N'A PAS PU LIRE.
                    ⚠️ Un chiffre sans provenance est un chiffre qu'on croit
                       tombé du ciel. Ici, deux provenances coexistent : la
                       fiche pays (dans le code) et le socle versionné (en
                       base). Dire laquelle a parlé évite qu'un lecteur
                       attribue à la loi ce qu'un fichier de code a écrit.
                    ⚠️ ET QUAND LA BASE N'A PAS RÉPONDU, ON LE DIT. Un
                       `socleIllisible` silencieux ferait passer le barème de
                       la fiche pour un barème vérifié. */}
                {/*  ⚠️ `phrase` EST DÉJÀ ÉCRITE PAR `baremeSocleBranche`. On ne
                    la réécrit pas ici : deux formulations finiraient par ne plus
                    dire la même chose, et c'est celle du module qui est testée. */}
                {decompteHebdoPays.origineSocle > 0 && (
                  <p className="ot-aide">
                    <strong>Provenance :</strong>{' '}
                    {decompteHebdoPays.origineSocle > 1
                      ? `${decompteHebdoPays.origineSocle} règles viennent du socle versionné`
                      : 'une règle vient du socle versionné'}
                    , avec sa source et sa date de lecture en base.
                  </p>
                )}
                <p className="ot-aide">{decompteHebdoPays.phrase}</p>
                {/*  ⚖️ ROUND 192 (R7) — L'ÂGE DES TEXTES QUI ONT FONDU CE BARÈME.
                    ⚠️ Rien n'est affiché quand aucune règle du socle n'a servi
                       (`ton: 'aucune'`) : la fiche pays n'est pas une preuve
                       lue, et lui coller une date serait un mensonge de plus. */}
                {decompteHebdoPays.fraicheurTexte && (
                  <p className="ot-aide">
                    <strong>Âge de la preuve :</strong>{' '}
                    {decompteHebdoPays.fraicheurTexte}
                  </p>
                )}
              </div>
            ) : (
              <div className="ot-rules-section">
                <h3>Déclenchement</h3>
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-overtime_major_after_hours">
                    Après combien d'heures sup (heures)
                  </label>
                  <input
                    id="ot-overtime_major_after_hours"
                    disabled={savingSettings}
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="8"
                    value={settingsForm.overtime_major_after_hours ?? 2}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        overtime_major_after_hours:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                  <span className="ot-aide">
                    Ex: 2 → les 2 premières heures sup à taux normal, le reste à
                    taux majoré
                  </span>
                </div>

                {/*  ⚠️ L'EXEMPLE NE CODE PLUS « 8 h » EN DUR.
                        Il lisait 8 h de travail contractuel alors que le seuil
                        de l'entreprise est un réglage : un pays à 10 h voyait un
                        exemple faux. On lit le seuil réellement enregistré, et
                        quand il n'est pas connu, on le DIT au lieu d'inventer. */}
                <details>
                  <summary>Exemple de répartition par palier</summary>
                  {(() => {
                    const seuilJour = Number(settingsForm.daily_threshold)
                    const majorApres = Number(
                      settingsForm.overtime_major_after_hours ?? 2,
                    )
                    if (!Number.isFinite(seuilJour) || seuilJour <= 0) {
                      return (
                        <div className="ot-palier">
                          <p className="ot-palier-titre">
                            Aperçu indisponible
                          </p>
                          <p className="ot-aide">
                            Aucun seuil journalier n'est enregistré pour cette
                            entreprise : l'aperçu ne peut pas poser ses bornes
                            sans les inventer.
                          </p>
                        </div>
                      )
                    }
                    return (
                      <div className="ot-palier">
                        <p className="ot-palier-titre">
                          Aperçu du calcul (seuil enregistré : {seuilJour} h)
                        </p>
                        <p>
                          0h → {seuilJour}h = temps contractuel (pas de
                          majoration)
                        </p>
                        <p className="ot-palier-nombre">
                          {seuilJour}h → {seuilJour + majorApres}h = +{majorApres}h
                          à {settingsForm.rate_normal ?? 25}% (taux normal)
                        </p>
                        <p className="ot-palier-nombre">
                          Au-delà de {seuilJour + majorApres}h = taux majoré{' '}
                          {settingsForm.rate_major ?? 50}%
                        </p>
                      </div>
                    )
                  })()}
                </details>
              </div>
            )}

            <div className="ot-rules-section">
              <h3>Majorations</h3>
              <div className="ot-rang">
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-rate_normal">
                    Taux normal (%)
                  </label>
                  <input
                    id="ot-rate_normal"
                    min="0.01"
                    step="0.01"
                    disabled={savingSettings}
                    type="number"
                    value={settingsForm.rate_normal ?? 25}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        rate_normal:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                  <span className="ot-aide">Premières heures sup</span>
                </div>
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-rate_major">
                    Taux majoré (%)
                  </label>
                  <input
                    id="ot-rate_major"
                    min="0.01"
                    step="0.01"
                    disabled={savingSettings}
                    type="number"
                    value={settingsForm.rate_major ?? 50}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        rate_major:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                  <span className="ot-aide">
                    Après {settingsForm.overtime_major_after_hours ?? 2}h sup
                  </span>
                </div>
              </div>
            </div>

            <div className="ot-rules-section">
              <h3>
                Jours particuliers
              </h3>
              <div className="ot-rang">
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-rate_sunday">
                    Taux dimanche (%)
                  </label>
                  <input
                    id="ot-rate_sunday"
                    min="0.01"
                    step="0.01"
                    disabled={savingSettings}
                    type="number"
                    value={settingsForm.rate_sunday ?? 100}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        rate_sunday:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                </div>
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-rate_holiday">
                    Taux jours fériés (%)
                  </label>
                  <input
                    id="ot-rate_holiday"
                    min="0.01"
                    step="0.01"
                    disabled={savingSettings}
                    type="number"
                    value={settingsForm.rate_holiday ?? 100}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        rate_holiday:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                </div>
              </div>
              <label className="ot-bascule">
                <input
                  disabled={savingSettings}
                  type="checkbox"
                  checked={settingsForm.include_weekends || false}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      include_weekends: e.target.checked,
                    })
                  }
                />
                <span>Calculer les heures sup le weekend</span>
              </label>
            </div>

            {/*  ⏰ Seuil et alerte : deux objets distincts (décision 24/10/2026).
                Le seuil peut servir de point de repère sans que personne ne
                veuille être prévenu — d'où la case séparée. Et aucune alerte
                ne se déduit d'une valeur : seule la case l'allume. */}
            <div className="ot-rules-section">
              <h3>
                Alerte hebdomadaire
              </h3>
              <div className="ot-rang">
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-weekly_threshold">
                    Seuil hebdomadaire (heures)
                  </label>
                  <input
                    id="ot-weekly_threshold"
                    min="1"
                    max="168"
                    step="0.5"
                    disabled={savingSettings}
                    type="number"
                    value={settingsForm.weekly_threshold ?? ''}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        weekly_threshold:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                </div>
              </div>
              <label className="ot-bascule">
                <input
                  id="ot-alerte_hebdo_activee"
                  disabled={savingSettings}
                  type="checkbox"
                  checked={settingsForm.alerte_hebdo_activee === true}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      alerte_hebdo_activee: e.target.checked,
                    })
                  }
                />
                <span>M’alerter au-delà de ce seuil</span>
              </label>
              <small className="ot-aide">
                Le seuil et l’alerte sont deux choses : vous pouvez fixer un
                seuil sans être prévenu. Sans case cochée, aucune alerte n’est
                produite. 48 h est une valeur proposée par le produit, pas une
                obligation.
              </small>
            </div>
          </div>

          <div className="ot-rules-footer">
            {/*  Le kit ne connaît qu'une seule espèce de bouton — l'argile pleine.
                « Annuler » n'a donc pas le droit d'être un troisième objet : il
                prend le CONTOUR du kit (même gabarit, même cerclage, encre sur
                papier) et laisse la charge à « Sauvegarder ». */}
            <button
              disabled={savingSettings}
              onClick={() => setShowSettingsModal(false)}
              className="ch-btn-contour"
            >
              Annuler
            </button>
            {/*  LA PLEINE DE L'ÉCRAN est ici : c'est le seul geste qui écrit. */}
            <button
              className="ch-btn-pleine"
              onClick={handleSaveSettings}
              disabled={savingSettings}
            >
              <Save size={16} />
              {savingSettings ? 'Sauvegarde...' : 'Sauvegarder'}
            </button>
          </div>
        </OvertimeRulesDrawer>
      )}
    </div>
    </CoqueAdmin>
  )
}
