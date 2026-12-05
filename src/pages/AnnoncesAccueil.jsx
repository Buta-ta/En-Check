// ═══════════════════════════════════════════════════════════
// 📣 ANNONCES D'ACCUEIL — le carrousel média de l'en-tête
//    de l'app Pointage (images, GIF, vidéos courtes).
//
//    Superadministrateur + MFA (AAL2) obligatoires.
//    Contrat : docs/ADMIN-ANNONCES-ACCUEIL-CONTRAT.md
//
//    Flux de publication :
//      1. vérifier le fichier (type, poids, durée si vidéo)
//      2. défi MFA AAL2 si besoin (useAdminMfaCheckpoint)
//      3. envoi vers le bucket `annonces-accueil`
//         (chemin {entreprise}/{annonce-uuid}/{fichier})
//      4. RPC encheck_annonce_accueil_mettre_a_jour (le serveur
//         re-vérifie MIME réel, taille, chemin, durée, cap de 8)
//    La lecture de la liste passe par encheck_annonce_accueil_lister
//    (la table est verrouillée RLS, aucun accès direct).
// ═══════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowDown, ArrowUp, ArrowUpRight, Ban, CheckCircle2, Film,
  Image as ImageIcon, Megaphone, Pencil, Power, RefreshCw, Repeat,
  Trash2, Upload,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useTheme } from '../contexts/ThemeContext'
import { AbomeyBlasonSvg } from '../components/AbomeySvg'
import AdminExplication from '../components/AdminExplication'
import EnteteAnnonces from '../components/EnteteAnnonces'
/*  LA SIDEBAR ET SON RAIL — « exactement comme dans la page employés »
    (26/11). On ne recopie pas le patron : on rend les deux composants
    partagés, `CoqueAdmin` et `SidebarUnique`, avec la fabrique de sections
    que le Planning, Employés et la fiche employé lisent déjà. Une seule
    barre pour toute l'application, donc aucune dérive possible. */
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import EcranApercu from '../components/EcranApercu'
import TuileEtat from '../components/TuileEtat'
/*  LA SCÈNE DE CHARGEMENT — « une tablette sur une table, et dans la
    tablette les mots Pub, Annonces… » (27/11, maquette A). Elle remplace
    un panneau de trois lignes qui ne disait rien de la page. */
import AnnoncesLoadingScreen from '../components/AnnoncesLoadingScreen'
import useAdminMfaCheckpoint from '../hooks/useAdminMfaCheckpoint'
import { currentAdminAccount, accountRpc } from '../services/adminAccounts'
import './AdminAccounts.css'
import './AnnoncesAccueil.css'

// ── Le catalogue des médias autorisés (réduit au même endroit ──
//    que les bornes serveur du contrat)
const TYPES = {
  image: {
    libelle: 'Image', icone: ImageIcon,
    mimes: ['image/jpeg', 'image/png', 'image/webp'],
    ext: ['jpg', 'jpeg', 'png', 'webp'],
    max: 512 * 1024, maxKo: '500 Ko', formats: 'JPEG · PNG · WebP',
  },
  gif: {
    libelle: 'GIF', icone: Repeat,
    mimes: ['image/gif'],
    ext: ['gif'],
    max: 2 * 1024 * 1024, maxKo: '2 Mo', formats: 'GIF animé',
  },
  video: {
    libelle: 'Vidéo', icone: Film,
    mimes: ['video/mp4', 'video/quicktime'],
    ext: ['mp4', 'mov'],
    max: 5 * 1024 * 1024, maxKo: '5 Mo', formats: 'MP4 · MOV (muette)',
  },
}
const MIME_VERS_TYPE = Object.fromEntries(
  Object.entries(TYPES).flatMap(([cle, m]) => m.mimes.map((mime) => [mime, cle])),
)
// Extension canonique par MIME réel (le type est dérivé du MIME, jamais choisi à la main)
const EXT_PAR_MIME = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp',
  'image/gif': '.gif', 'video/mp4': '.mp4', 'video/quicktime': '.mov',
}
const DUREE_MIN = 3, DUREE_MAX = 15, MAX_ANNONCES = 8, VIDEO_MAX_S = 30
const ACCEPT = Object.values(TYPES).flatMap((m) => m.mimes).join(',')

const STATUTS = {
  en_ligne: 'En ligne',
  programmee: 'Programmée',
  expinee: 'Expirée',
  //  Maquette A (26/11) : le badge dit « INACTIVE », au féminin — une annonce,
  //  pas un média. Le mot était déjà juste ; c'est le genre qui se voyait.
  inactive: 'Inactive',
}

/*  CE QUE LE JOURNAL DIT — les actions de la base, en français.
    Sans cette table, la page affichait `publiee` et `modifiee` : le nom de
    la fonction, au participe sans majuscule. */
/*  CE QUE LE JOURNAL DIT, ET COMMENT IL LE DIT — maquette B (26/11).
    La base n'écrit que deux actions (`publiee` quand `is_active`, `modifiee`
    sinon). Chacune a son ton, son icône et son verbe. Une entrée inconnue ne
    disparaît pas : elle garde son nom technique, et c'est tant mieux — un
    journal qui masque une ligne est pire qu'un journal qui parle mal. */
const ACTIONS_JOURNAL = {
  publiee: { verbe: 'Publiée', ton: 'publication', Icone: ArrowUp },
  modifiee: { verbe: 'Modifiée', ton: 'modification', Icone: Pencil },
  supprimee: { verbe: 'Supprimée', ton: 'suppression', Icone: Trash2 },
  desactivee: { verbe: 'Retirée du carrousel', ton: 'retrait', Icone: Ban },
  activee: { verbe: 'Remise dans le carrousel', ton: 'publication', Icone: ArrowUp },
}

function fmtKo(n) {
  if (!Number.isFinite(n)) return ''
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} Mo` : `${Math.round(n / 1024)} Ko`
}
function fmtDate(iso) {
  if (!iso || iso === 'null') return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
}
/*  LA DATE, EN DEUX MORCEAUX — pour les fiches du journal.
    `fmtDate` rend « 24/11/2026 23:20 » d'un seul tenant. La maquette B les
    veut sur deux lignes, la date au-dessus de l'heure. On ne devine pas où
    couper : on demande les deux morceaux séparément au formateur. */
function fmtDateDeuxLignes(iso) {
  if (!iso || iso === 'null') return ['', '']
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ['', '']
  return [
    d.toLocaleDateString('fr-FR'),
    d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
  ]
}
// valeur `datetime-local` ← instant ISO (heure locale)
function pourChampDateTime(iso) {
  if (!iso || iso === 'null') return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('sv-SE').slice(0, 16)
}

export default function AnnoncesAccueil() {
  const navigate = useNavigate()
  const { darkMode, toggleTheme } = useTheme()
  const { ensureMfa, challenge } = useAdminMfaCheckpoint()

  const [listeEntreprises, setListeEntreprises] = useState([])

  const [entreprise, setEntreprise] = useState('')
  const [annonces, setAnnonces] = useState(null) // null = non chargé
  const [journal, setJournal] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  //  La page s'ouvre sur l'APERÇU : c'est la vue de la maquette retenue, et
  //  c'est la plus utile — on voit d'emblée ce que l'employé verra, avec la
  //  liste de ce qui est en ligne à côté. « Médias » reste à un clic, pour
  //  le formulaire complet et les cinq actions de chaque ligne.
  const [view, setView] = useState('apercu')

  /*  CE QUE LA SCÈNE DE CHARGEMENT DIT.
      Calculé ici et pas dans le JSX : la légende dépend de ce qui est
      déjà arrivé. Tant que la liste des entreprises est vide, on lit les
      comptes ; ensuite, on lit les annonces de l'entreprise choisie. La
      scène ne prétend donc jamais charger autre chose que ce qu'elle
      charge vraiment. */
  const entrepriseCourante = listeEntreprises.find((e) => e.id === entreprise) || null
  const legendeChargement = entrepriseCourante
    ? `Lecture des annonces et des médias de ${entrepriseCourante.name}…`
    : listeEntreprises.length
      ? 'Lecture des annonces et des médias de l’entreprise…'
      : 'Lecture de votre compte et des entreprises accessibles…'
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  // formulaire
  const [fichier, setFichier] = useState(null)
  const [apercu, setApercu] = useState(null)
  const [apercuEst, setApercuEst] = useState(null) // type du média d'aperçu
  const [typeMedia, setTypeMedia] = useState('')
  const [avertissement, setAvertissement] = useState('')
  const [duree, setDuree] = useState(5)
  const [debuteLe, setDebuteLe] = useState('')
  const [termineLe, setTermineLe] = useState('')
  const [publier, setPublier] = useState(true)
  const [enEdition, setEnEdition] = useState(null)
  const [ordonne, setOrdonne] = useState(1)
  // Le titre de l'annonce : c'est lui que la carte « Mes medias » montre
  // en premier. Vide = pas de titre en base (NULL), l'affichage retombe
  // sur le libelle du type.
  const [titre, setTitre] = useState('')
  const [confirmationSuppression, setConfirmationSuppression] = useState(null)
  /*  « Passer l'animation » : la scène se coupe dès que la page a
      quelque chose à montrer. Elle ne retarde JAMAIS les données — c'est
      `loading` qui décide — et elle ne les devance pas non plus : tant que
      les annonces ne sont pas arrivées, la scène reste, sinon le clic
      ferait apparaître une page vide. Le drapeau sert donc à une seule
      chose : ne pas regarder une tablette qui défile quand tout est prêt
      et qu'on veut aller plus vite. */
  const [scenePassee, setScenePassee] = useState(false)

  // aperçu carrousel
  const [previewIndex, setPreviewIndex] = useState(0)
  // la maquette A n'a pas de bouton pause : l'ecran d'apercu avance toujours.
  // `lecture` reste constant pour l'effet du carrousel.
  const lecture = true

  const epoch = useRef(0)
  const lock = useRef(false)
  const fileInput = useRef(null)
  /*  LE FORMULAIRE DOIT S'OUVRIR QUAND ON ÉDITE.
      Le bouton « modifier » remplissait bien les champs, mais le `<details>`
      restait fermé : on ne voyait rien se passer. C'était le défaut signalé
      le 26/11. Prendre la ref permet de l'ouvrir sans passer par un état
      parallèle, et sans re-rendre la page. */
  const formRef = useRef(null)

  //  Le nom de l'administrateur, pour la barre. `charger` le lit déjà pour
  //  vérifier le rôle : on le garde au passage au lieu de refaire l'appel.
  const [admin, setAdmin] = useState(null)

  // Deuxième barrière, lisible : le défi MFA (ensureMfa) puis une relecture
  // du niveau de la session. Si la session n'est pas à l'assurance AAL2,
  // on explique au lieu de laisser le serveur renvoyer un refus opaque.
  async function securite() {
    await ensureMfa()
    const { data: nivAal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (!nivAal || nivAal.currentLevel !== 'aal2')
      throw new Error('Second facteur requis (AAL2) : votre session n’est pas vérifiée. Si le défi ne s’ouvre pas, vérifiez vos facteurs MFA dans Mon compte → Sécurité.')
  }

  // ── Comptes + entreprises (une seule fois) ──
  const charger = useCallback(async () => {
    const req = ++epoch.current
    setLoading(true)
    setError('')
    try {
      const actor = await currentAdminAccount()
      setAdmin(actor)
      if (actor.role !== 'super_admin')
        throw new Error('Cet espace est réservé au superadministrateur.')
      /*  `*` ET PAS `id,name` — correction du 27/11.
          La barre a besoin de DEUX choses que cette requête ne ramenait pas :
            · `logo_url`, la photo de l'entreprise dans le sélecteur du rail.
              Sans elle, le rond affichait la lettre du nom ;
            · les colonnes `module_*`, que `sectionsNavAdmin` interroge pour
              savoir quelles sections montrer. Sans elles, le rail se croyait
              sur une entreprise sans aucun module et cachait la moitié des
              pages — le reproche « tu ne mets pas toutes les pages ».
          Le tableau de bord lit déjà `*` : on fait pareil, pour la même
          raison. Rien de secret ne transite : ces colonnes sont déjà
          publiques sur l'entreprise. */
      const comps = await supabase
        .from('enterprises')
        .select('*')
        .eq('is_active', true)
        .order('name')
        .limit(500)
      if (comps.error) throw comps.error
      if (req !== epoch.current) return
      setListeEntreprises(comps.data || [])
      setEntreprise((prev) => prev || (comps.data || [])[0]?.id || '')
    } catch (e) {
      if (req === epoch.current) setError(e.message)
    } finally {
      if (req === epoch.current) setLoading(false)
    }
  }, [])
  useEffect(() => {
    charger()
    return () => { epoch.current++ }
  }, [charger])

  // ── Les annonces de l'entreprise choisie (RPC, MFA requis) ──
  const chargerAnnonces = useCallback(async () => {
    if (!entreprise) return
    setAnnonces(null)
    setNotice(null)
    try {
      await securite()
      const data = await accountRpc('encheck_annonce_accueil_lister', { p_enterprise_id: entreprise })
      if (data?.ok !== true)
        throw new Error(data?.raison === 'entreprise_inconnue' ? 'Entreprise inconnue.' : 'Lecture refusée. Vérifiez votre session MFA.')
      setAnnonces(data.annonces || [])
      setJournal(data.journal || [])
    } catch (e) {
      // annulation du défi MFA = la session est déjà gérée (déconnexion)
      if (e.message === 'Connexion annulée.' || e.message === 'Vérification interrompue.') return
      setAnnonces([])
      setJournal([])
      setNotice({ ton: 'alerte', texte: e.message })
    }
  }, [entreprise, ensureMfa])
  useEffect(() => { chargerAnnonces() }, [chargerAnnonces])

  // ── Le carrousel suit l'entreprise et sa liste ──
  const enLigne = useMemo(
    () => (annonces || []).filter((a) => a.statut === 'en_ligne'),
    [annonces],
  )
  useEffect(() => { setPreviewIndex(0) }, [entreprise])
  useEffect(() => {
    if (!lecture || enLigne.length < 2) return undefined
    const courant = enLigne[Math.min(previewIndex, enLigne.length - 1)]
    if (!courant) return undefined
    const t = window.setTimeout(
      () => setPreviewIndex((i) => (i + 1) % enLigne.length),
      courant.duree_affichage_ms || 5000,
    )
    return () => window.clearTimeout(t)
  }, [lecture, previewIndex, enLigne])

  // ── Choisir un fichier ──
  function analyserFichier(f) {
    setAvertissement('')
    if (!f) return
    const cle = MIME_VERS_TYPE[f.type]
    if (!cle) {
      setAvertissement('Format non autorisé. Formats : image JPEG/PNG/WebP, GIF animé, vidéo MP4/MOV.')
      return
    }
    const meta = TYPES[cle]
    if (f.size > meta.max) {
      setAvertissement(`Fichier trop lourd : ${fmtKo(f.size)} (maximum ${meta.maxKo} pour une ${meta.libelle.toLowerCase()}).`)
      return
    }
    const url = URL.createObjectURL(f)
    setApercu(url)
    setApercuEst(cle)
    setTypeMedia(cle)
    if (cle === 'video') {
      // durée réelle lue depuis les métadonnées, avant l'envoi
      const video = document.createElement('video')
      video.preload = 'metadata'
      video.onloadedmetadata = () => {
        if (video.duration && Number.isFinite(video.duration) && video.duration > VIDEO_MAX_S) {
          URL.revokeObjectURL(url)
          setApercu(null); setApercuEst(null); setTypeMedia(''); setFichier(null)
          setAvertissement(`Vidéo trop longue : ${Math.round(video.duration)} s (maximum ${VIDEO_MAX_S} s).`)
        } else setFichier(f)
      }
      video.onerror = () => setFichier(f) // métadonnées illisibles : le serveur re-contrôle
      video.src = url
    } else if (cle === 'image') {
      setFichier(f)
      const img = new Image()
      img.onload = () => {
        if (img.naturalWidth && img.naturalHeight
          && Math.abs(img.naturalWidth / img.naturalHeight - 16 / 9) > 0.06)
          setAvertissement('Image non 16:9 : elle sera recadrée dans l’en-tête (le cadre de l’app ne change jamais de dimensions).')
      }
      img.src = url
    } else {
      setFichier(f)
    }
  }
  function viderForm() {
    if (apercu) URL.revokeObjectURL(apercu)
    setFichier(null); setApercu(null); setApercuEst(null); setTypeMedia('')
    setAvertissement(''); setDuree(5); setDebuteLe(''); setTermineLe('')
    setPublier(true); setEnEdition(null); setTitre('')
    setOrdonne(Math.max(0, ...(annonces || []).map((a) => a.ordre_publication)) + 1)
    if (fileInput.current) fileInput.current.value = ''
  }
  function ouvrirEdition(a) {
    viderForm()
    setEnEdition(a)
    //  On déplie AVANT de remplir : le champ est alors dans le document, et
    //  `setView('medias')` ramène l'onglet si l'on éditait depuis l'Aperçu.
    setView('medias')
    if (formRef.current) {
      formRef.current.open = true
      formRef.current.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
    if (a.url) { setApercu(a.url); setApercuEst(a.type) } // aperçu = média actuel (pas de copie locale à révoquer)
    setTypeMedia(a.type)
    setDuree(Math.round(a.duree_affichage_ms / 1000))
    setOrdonne(a.ordre_publication)
    setDebuteLe(pourChampDateTime(a.debute_le))
    setTermineLe(pourChampDateTime(a.termine_le))
    setPublier(a.is_active)
    setTitre(a.titre || '')
  }

  // ── Publication / mise à jour (MFA AAL2 avant l'envoi) ──
  const peutEnvoyer = !!(
    entreprise && (fichier || enEdition) && typeMedia
    && duree >= DUREE_MIN && duree <= DUREE_MAX && ordonne >= 1
    && (!debuteLe || !termineLe || new Date(termineLe) > new Date(debuteLe))
    && !(enEdition === null && (annonces || []).length >= MAX_ANNONCES)
  )
  async function envoyer() {
    if (lock.current || !peutEnvoyer) return
    lock.current = true
    setBusy(true)
    setNotice(null)
    try {
      await securite()
      const id = enEdition ? enEdition.id : crypto.randomUUID()
      let chemin = enEdition?.media_path
      if (fichier) {
        // Chemin de stockage : caractères sûrs, troncature qui ne coupe
        // JAMAIS l'extension, et extension forcée au format réel du fichier
        // (dérivé du MIME) si le nom du fichier en manque une ou diverge —
        // le serveur exige une extension cohérente avec le type de média.
        const brut = (fichier.name || 'media').replace(/[^A-Za-z0-9._-]/g, '-')
        const iPoint = brut.lastIndexOf('.')
        const nomPartie = (iPoint > 0 ? brut.slice(0, iPoint) : brut).slice(0, 96) || 'media'
        const extActuelle = iPoint > 0 ? brut.slice(iPoint).toLowerCase() : ''
        const extValides = ((TYPES[typeMedia] || {}).ext || []).map((e) => `.${e}`.toLowerCase())
        const extFinale = extValides.includes(extActuelle) ? brut.slice(iPoint) : (EXT_PAR_MIME[fichier.type] || '')
        chemin = `${entreprise}/${id}/${nomPartie}${extFinale}`
        const { error: errUp } = await supabase.storage
          .from('annonces-accueil')
          .upload(chemin, fichier, { contentType: fichier.type, upsert: true })
        if (errUp)
          throw new Error('Envoi du fichier refusé : ' + (errUp.message || 'vérifiez le format et le poids du fichier.'))
      }
      const res = await accountRpc('encheck_annonce_accueil_mettre_a_jour', {
        p_enterprise_id: entreprise,
        p_id: id,
        p_type_media: typeMedia,
        p_media_path: chemin,
        p_duree_affichage_ms: duree * 1000,
        p_ordre_publication: ordonne,
        p_is_active: publier,
        p_debute_le: debuteLe ? new Date(debuteLe).toISOString() : null,
        p_termine_le: termineLe ? new Date(termineLe).toISOString() : null,
        p_titre: titre.trim(),
      })
      if (res?.ok !== true) throw new Error('Publication refusée par le serveur.')
      // Le fichier remplacé est nettoyé par le RPC (plus de remove côté client).
      setNotice({ ton: 'ok', texte: enEdition ? 'Annonce mise à jour.' : 'Annonce publiée.' })
      viderForm()
      await chargerAnnonces()
    } catch (e) {
      if (e.message === 'Connexion annulée.' || e.message === 'Vérification interrompue.') return
      setNotice({ ton: 'alerte', texte: e.message })
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  // ── Activer / désactiver / supprimer / réordonner ──
  async function basculer(a) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setNotice(null)
    try {
      await securite()
      const res = await accountRpc('encheck_annonce_accueil_mettre_a_jour', {
        p_enterprise_id: entreprise,
        p_id: a.id,
        p_type_media: a.type,
        p_media_path: a.media_path,
        p_duree_affichage_ms: a.duree_affichage_ms,
        p_ordre_publication: a.ordre_publication,
        p_is_active: !a.is_active,
        p_debute_le: a.debute_le === 'null' ? null : a.debute_le,
        p_termine_le: a.termine_le === 'null' ? null : a.termine_le,
      })
      if (res?.ok !== true) throw new Error('Changement refusé par le serveur.')
      setNotice({ ton: 'ok', texte: a.is_active ? 'Annonce désactivée.' : 'Annonce activée.' })
      await chargerAnnonces()
    } catch (e) {
      if (e.message === 'Connexion annulée.' || e.message === 'Vérification interrompue.') return
      setNotice({ ton: 'alerte', texte: e.message })
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function supprimer(a) {
    if (lock.current || confirmationSuppression !== a.id) return
    lock.current = true
    setBusy(true)
    setNotice(null)
    try {
      await securite()
      const res = await accountRpc('encheck_annonce_accueil_supprimer', {
        p_enterprise_id: entreprise,
        p_id: a.id,
      })
      if (res?.ok !== true) throw new Error('Suppression refusée par le serveur.')
      // Le fichier de stockage est supprimé par le RPC (aucun remove client).
      setNotice({ ton: 'ok', texte: 'Annonce supprimée.' })
      setConfirmationSuppression(null)
      if (enEdition?.id === a.id) viderForm()
      await chargerAnnonces()
    } catch (e) {
      if (e.message === 'Connexion annulée.' || e.message === 'Vérification interrompue.') return
      setNotice({ ton: 'alerte', texte: e.message })
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function deplacer(a, dir) {
    if (lock.current) return
    const liste = [...(annonces || [])].sort((x, y) => x.ordre_publication - y.ordre_publication)
    const i = liste.findIndex((x) => x.id === a.id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= liste.length) return
    const [premier, second] = dir > 0 ? [liste[i], liste[j]] : [liste[j], liste[i]]
    const ordreMax = Math.max(...liste.map((x) => x.ordre_publication))
    // Échange en trois temps : un simple A↔B créerait un ordre double
    // interdit par l'index unique (entreprise, ordre_publication).
    const pas = [
      [premier, ordreMax + 1],                       // 1. premier → case libre temporaire
      [second, premier.ordre_publication],           // 2. second ← place de premier
      [premier, second.ordre_publication],           // 3. premier ← place de second
    ]
    lock.current = true
    setBusy(true)
    setNotice(null)
    try {
      await securite()
      for (const [ligne, ordreCible] of pas) {
        const res = await accountRpc('encheck_annonce_accueil_mettre_a_jour', {
          p_enterprise_id: entreprise,
          p_id: ligne.id,
          p_type_media: ligne.type,
          p_media_path: ligne.media_path,
          p_duree_affichage_ms: ligne.duree_affichage_ms,
          p_ordre_publication: ordreCible,
          p_is_active: ligne.is_active,
          p_debute_le: ligne.debute_le === 'null' ? null : ligne.debute_le,
          p_termine_le: ligne.termine_le === 'null' ? null : ligne.termine_le,
        })
        if (res?.ok !== true) throw new Error('Réordonnancement refusé par le serveur.')
      }
      await chargerAnnonces()
    } catch (e) {
      if (e.message === 'Connexion annulée.' || e.message === 'Vérification interrompue.') return
      setNotice({ ton: 'alerte', texte: e.message })
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  // ── Petits nombres pour les mesures ──
  const enProgrammation = (annonces || []).filter((a) => a.statut === 'programmee').length
  const expirees = (annonces || []).filter((a) => a.statut === 'expinee').length
  const triees = useMemo(
    () => [...(annonces || [])].sort((x, y) => x.ordre_publication - y.ordre_publication),
    [annonces],
  )

  /*  Une ligne de media, avec TOUTES ses actions (monter, descendre,
      modifier, activer, supprimer). Rendue a l'identique dans l'onglet Medias
      (pleine largeur) et dans la colonne gauche de l'onglet Apercu (maquette
      A) : une seule source, deux largeurs — aucune action ne se perd.

      `variante === 'apercu'` ajoute le bouton d'action rond de la maquette et
      empile statut / duree. Rien d'autre ne change. */
  const renduLigne = (a, i, variante) => {
    const Meta = TYPES[a.type]
    const enApercu = variante === 'apercu'
    return (
    <div className={`aa-ann-media${enApercu ? ' est-apercu' : ''}`} key={a.id}>
      <span className="aa-ann-vignette">
        {a.type === 'video'
          ? <video src={a.url} muted loop playsInline preload="metadata" />
          : <img src={a.url} alt="" loading="lazy" />}
        <span className="aa-ann-mini-t">{Meta ? Meta.libelle : a.type}</span>
      </span>
      <span className="aa-ann-media-infos">
        {/*  Le TITRE d'abord : c'est ce qu'on lit en balayant la liste.
            Sans titre (les annonces posees avant la colonne), on retombe sur
            le libelle du type — jamais sur une ligne vide. */}
        <span className={`aa-ann-titre-media${a.titre ? '' : ' est-sans-titre'}`}>
          {a.titre || (Meta ? Meta.libelle : a.type)}
        </span>
        <span className="aa-ann-media-ligne1">
          <span className="aa-ann-ordre-n" title={`Position ${a.ordre_publication}`}>
            {a.ordre_publication === 1 ? '1er' : `${a.ordre_publication}e`}
          </span>
          <span className={`aa-ann-puce st-${a.statut}`}>
            <span className="aa-ann-pastille" aria-hidden="true" />
            {STATUTS[a.statut] || a.statut}
          </span>
          {enApercu ? (
            <span className="aa-ann-empile">
              <span>{Math.round(a.duree_affichage_ms / 1000)} s</span>
              {/*  deux gestes, comme la maquette : le crayon ouvre l'editeur
                  au clavier, le bouton rond est la cible large. */}
              <button
                type="button"
                className="aa-ann-crayon"
                title="Modifier"
                aria-label="Modifier"
                disabled={busy}
                onClick={() => ouvrirEdition(a)}
              >
                <Pencil size={13} />
              </button>
              {/*  Le bouton rond fait ce qu'aucun autre bouton ne peut faire
                  depuis cette colonne : SORTIR le media de sa place dans le
                  carrousel. Un media desactive reste visible ici — c'est la
                  maquette, et c'est juste : on voit ce qu'on vient de retirer. */}
              <button
                type="button"
                className={`aa-ann-ouvrir${a.is_active ? '' : ' est-retire'}`}
                title={a.is_active ? 'Retirer du carrousel' : 'Remettre dans le carrousel'}
                aria-label={a.is_active ? 'Retirer du carrousel' : 'Remettre dans le carrousel'}
                disabled={busy}
                onClick={() => basculer(a)}
              >
                {a.is_active ? <ArrowUpRight size={14} /> : <Power size={14} />}
              </button>
            </span>
          ) : (
            <span>{Math.round(a.duree_affichage_ms / 1000)} s</span>
          )}
        </span>
        {!enApercu && (
        <span className="aa-ann-media-detail">
          {Meta ? Meta.libelle : a.type}
          {a.debute_le !== 'null' ? ` · depuis ${fmtDate(a.debute_le)}` : ''}
          {a.termine_le !== 'null' ? ` · jusqu’au ${fmtDate(a.termine_le)}` : ''}
          {a.publie_le !== 'null' ? ` · publiée le ${fmtDate(a.publie_le)}` : ''}
        </span>
        )}
      </span>
      {/*  QUATRE GESTES VISIBLES — maquette A (26/11).
          L'ordre (haut / bas), le crayon qui ouvre l'éditeur, et le geste qui
          sort le média du carrousel. Ce dernier manquait : la liste « Médias »
          affichait des annonces inactives sans offrir de les remettre, alors
          que l'onglet Aperçu, lui, l'avait. La maquette le donnait déjà. */}
      <span className="aa-ann-media-actions">
        <button
          type="button"
          className="aa-ann-act"
          title="Monter dans l’ordre"
          aria-label="Monter dans l’ordre"
          disabled={busy || i === 0}
          onClick={() => deplacer(a, -1)}
        >
          <ArrowUp size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="aa-ann-act"
          title="Descendre dans l’ordre"
          aria-label="Descendre dans l’ordre"
          disabled={busy || i === triees.length - 1}
          onClick={() => deplacer(a, 1)}
        >
          <ArrowDown size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="aa-ann-act"
          title="Modifier"
          aria-label="Modifier"
          disabled={busy}
          onClick={() => ouvrirEdition(a)}
        >
          <Pencil size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="aa-ann-act"
          title={a.is_active ? 'Retirer du carrousel' : 'Remettre dans le carrousel'}
          aria-label={a.is_active ? 'Retirer du carrousel' : 'Remettre dans le carrousel'}
          disabled={busy}
          onClick={() => basculer(a)}
        >
          {a.is_active ? <ArrowUpRight size={15} aria-hidden="true" /> : <Power size={15} aria-hidden="true" />}
        </button>
        {confirmationSuppression === a.id ? (
          <button type="button" className="aa-ann-act est-confirm" disabled={busy} onClick={() => supprimer(a)}>
            Confirmer la suppression
          </button>
        ) : (
          <button
            type="button"
            className="aa-ann-act est-danger"
            title="Supprimer"
            aria-label="Supprimer"
            disabled={busy}
            onClick={() => {
              setConfirmationSuppression(a.id)
              window.setTimeout(() => setConfirmationSuppression((c) => (c === a.id ? null : c)), 5000)
            }}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        )}
      </span>
    </div>
    )
  }

  // ── La barre : ses sections, son nom, son thème ──
  const sectionsNav = sectionsNavAdmin({
    admin,
    // `moduleActif` : la même fabrique que les autres pages. Ici l'entreprise
    // choisie dans la page est la seule qui compte — ses modules sont ceux
    // qu'on peut viser depuis cette page.
    /*  `super_admin` PASSE TOUJOURS — correction du 27/11.
        « tu n'as pas mis toutes les pages ». Ma fabrique lisait les colonnes
        `module_*` de l'entreprise. Or le tableau de bord écrit exactement
        l'inverse pour un super-administrateur :

            admin?.role === 'super_admin' || Boolean(entrepriseActive?.[champ])

        Un super-admin voit TOUT, par définition — c'est lui qui règle les
        modules. Sans cette première moitié, le rail masquait Planning,
        Absences, Retards, Paie, Prédictions… et la barre paraissait vide.
        C'est la page Employés qui avait raison ; c'est elle que je copie. */
    moduleActif: (champ) => {
      if (admin?.role === 'super_admin') return true
      const ligne = (listeEntreprises || []).find((e) => e.id === entreprise)
      return Boolean(ligne?.[champ])
    },
  })

  if (challenge) return challenge

  return (
    <CoqueAdmin
      sidebar={
        <SidebarUnique
            admin={admin}
            sections={sectionsNav}
          nomAdmin={admin ? `${admin.first_name || ''} ${admin.last_name || ''}`.trim() : ''}
          initialeAdmin={(admin?.first_name || 'A').charAt(0)}
          darkMode={darkMode}
          surTheme={toggleTheme}
          surDeconnexion={() => navigate('/login')}
          entreprises={listeEntreprises}
          entrepriseActive={listeEntreprises.find((e) => e.id === entreprise) || null}
          surEntreprise={(e) => setEntreprise(typeof e === 'string' ? e : e?.id || '')}
        />
      }
    >
    <main className="aa-page aa-register">
      <div className="aa-grille">
        <div className="aa-colonne">
          {/* ── La barre de titre ── */}
          <EnteteAnnonces />

          {/* ── PAS DE RACCOURCIS ICI ──
              « Enleve les raccourcis » : la rangee « Aller a » est retiree. Ces
              raccourcis appartiennent aux tableaux de bord, pas a une page de
              reglage — ici ils volaient la premiere ligne de contenu. */}

          {error ? (
            <div role="alert" className="aa-panel">
              <p>{error}</p>
              <button onClick={charger}>Réessayer</button>
            </div>
          ) : loading && !scenePassee && annonces === null ? (
            /*  LA SCÈNE, PLEINE LARGEUR DE LA COLONNE.
                Elle remplace le panneau de trois lignes du 25/11. La
                maquette A a été retenue le 27/11 : la tablette posée sur
                une table, et les mots qui montent dans l'écran.
                La légende dit ce que la page charge À CET INSTANT — les
                comptes d'abord, puis l'entreprise et ses annonces — au lieu
                de « Préparation des annonces… » qui ne nommait rien.

                ⚠ `annonces === null` DANS LA CONDITION — correction du 27/11.
                Sans elle, « Passer » pendant que les annonces chargeaient
                encore affichait la page avec une liste VIDE : on ne montre
                pas « aucune annonce » à quelqu'un qui a cliqué pour aller
                plus vite. Tant que la liste n'est pas là, la scène reste —
                elle ne bloque rien, elle attend la même chose que la page. */
            <AnnoncesLoadingScreen
              darkMode={darkMode}
              legende={legendeChargement}
              nomEntreprise={entrepriseCourante?.name || ''}
              onSkip={() => setScenePassee(true)}
            />
          ) : (
            <>
              {/* ── LA BARRE D'OUTILS ──
                  La maquette B la montre comme une seule pièce de papier :
                  le champ de choix de l'entreprise à gauche, le bouton
                  ACTUALISER en terracotta plein au milieu, le lien d'aide à
                  droite. Mon premier jet n'avait pas touché cette barre — elle
                  gardait le vieux select à coins arrondis et le bouton pâle. */}
              <section className="aa-panel aa-outils-annonces" aria-label="Entreprise ciblée">
                <label className="aa-champ-entreprise">
                  <Megaphone size={13} aria-hidden="true" />
                  <select
                    aria-label="Entreprise des annonces"
                    value={entreprise}
                    onChange={(e) => setEntreprise(e.target.value)}
                  >
                    <option value="" disabled>Choisir une entreprise…</option>
                    {listeEntreprises.map((ent) => (
                      <option key={ent.id} value={ent.id}>{ent.name}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="aa-recharge"
                  disabled={busy || annonces === null}
                  onClick={chargerAnnonces}
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  Actualiser
                </button>
                <AdminExplication titre="Comment ça marche sur l’app Pointage">
                  <p>
                    L’en-tête de l’accueil affiche la photo par défaut immédiatement.
                    S’il existe des annonces actives pour cette entreprise, elles défilent
                    dans un cadre fixe, dans l’ordre choisi ici, pour la durée choisie ici.
                  </p>
                  <p>
                    La vidéo est lue en muette et en boucle ; le GIF se lit tout seul.
                    Zéro annonce, réseau coupé ou média en échec : la photo par défaut,
                    jamais de zone vide, jamais de pointage bloqué.
                  </p>
                  <p>
                    Chaque publication, modification ou suppression passe par votre
                    second facteur (MFA) et est tracée dans le journal.
                  </p>
                </AdminExplication>
              </section>

              {/* ── Les trois chiffres ──
                  Maquette B retenue par le fondateur : trois papiers arrachés,
                  double feutre, un carré brodé dans le coin — et JAMAIS sur le
                  texte. Une tuile porte un chiffre et un libellé (D-014), pas
                  une phrase : les anciens pieds (« Photo par défaut affichée »)
                  sont réduits à un mot. */}
              <section className="aa-metrics" aria-label="État des annonces">
                <TuileEtat
                  rang={0}
                  tissu="indigo"
                  libelle="En ligne"
                  chiffres={[
                    { valeur: enLigne.length },
                    { valeur: `/${annonces === null ? '…' : annonces.length}` },
                  ]}
                  pied={enLigne.length === 0 ? 'Défaut' : 'Diffusées'}
                />
                <TuileEtat
                  rang={1}
                  tissu="ocre"
                  alerte={enProgrammation > 0 || expirees > 0}
                  libelle="Programmées · Expirées"
                  chiffres={[
                    { valeur: enProgrammation },
                    { valeur: expirees },
                  ]}
                  pied={enProgrammation === 0 && expirees === 0 ? 'Aucune' : 'À surveiller'}
                />
                <TuileEtat
                  rang={2}
                  tissu="brique"
                  alerte={(annonces || []).length >= MAX_ANNONCES}
                  libelle="Places utilisées"
                  chiffres={[
                    { valeur: annonces === null ? '…' : annonces.length },
                    { valeur: `/${MAX_ANNONCES}` },
                  ]}
                  jauge={Math.min(1, (annonces || []).length / MAX_ANNONCES)}
                />
              </section>

              {/* ── Les onglets ── */}
              <div className="aa-tabs" role="tablist" aria-label="Sections">
                <button role="tab" aria-pressed={view === 'medias'} onClick={() => setView('medias')}>
                  Médias<span className="aa-tabs-n">{annonces === null ? '' : annonces.length}</span>
                </button>
                <button role="tab" aria-pressed={view === 'apercu'} onClick={() => setView('apercu')}>
                  Aperçu<span className="aa-tabs-n">{enLigne.length}</span>
                </button>
                <button role="tab" aria-pressed={view === 'journal'} onClick={() => setView('journal')}>
                  Journal<span className="aa-tabs-n">{journal.length || ''}</span>
                </button>
              </div>

              {notice && (
                <div role="status" className={`aa-ann-notice ton-${notice.ton}`}>
                  {notice.ton === 'ok' ? <CheckCircle2 size={15} /> : <Megaphone size={15} />}
                  <span>{notice.texte}</span>
                </div>
              )}

              {view === 'medias' && (
                <>
                  {/* ── Le formulaire ── */}
                  <section className="aa-workflow aa-ann-atelier" aria-label={enEdition ? 'Modifier l’annonce' : 'Ajouter une annonce'}>
                    <details
                      ref={formRef}
                      id="aa-ann-formulaire"
                      onToggle={(e) => { if (!e.currentTarget.open) viderForm() }}
                    >
                      <summary>{enEdition ? 'Modifier l’annonce choisie' : `Ajouter un média (${MAX_ANNONCES - (annonces || []).length} place${MAX_ANNONCES - (annonces || []).length > 1 ? 's' : ''} restante${MAX_ANNONCES - (annonces || []).length > 1 ? 's' : ''})`}</summary>
                      <div className="aa-ann-forme">
                        {/* ═══ FEUILLET 1 — LE MÉDIA ═══
                            Maquette B (26/11) : le formulaire se coupe en deux
                            feuillets à onglet. Celui-ci ne porte qu'une chose,
                            la pièce jointe — c'est le geste qu'on fait en
                            premier, et il mérite la place. */}
                        <div className="aa-ann-feuillet aa-ann-feuillet--media">
                          <span className="aa-ann-feuillet-onglet" aria-hidden="true">Le média</span>
                          <label className="aa-ann-upload">
                          <input
                            ref={fileInput}
                            type="file"
                            accept={ACCEPT}
                            disabled={busy}
                            onChange={(e) => analyserFichier(e.target.files?.[0] || null)}
                          />
                          <span className="aa-ann-upload-icone">
                            {(() => {
                              const I = apercuEst ? TYPES[apercuEst]?.icone : null
                              return I ? <I size={20} /> : <Upload size={20} />
                            })()}
                          </span>
                          <span className="aa-ann-upload-texte">
                            <strong>{fichier ? fichier.name : enEdition ? 'Conserver le média actuel ou en choisir un autre' : 'Choisir le fichier'}</strong>
                            <small>{fichier ? `${TYPES[typeMedia]?.libelle || ''} · ${fmtKo(fichier.size)}` : 'Image, GIF ou vidéo — contrôlé avant l’envoi'}</small>
                          </span>
                          {apercu && (
                            <span className="aa-ann-upload-apercu" aria-hidden="true">
                              {apercuEst === 'video'
                                ? <video src={apercu} muted loop playsInline autoPlay />
                                : <img src={apercu} alt="" />}
                            </span>
                          )}
                          </label>
                          <p className="aa-ann-feuillet-rappel">16:9 recommandé · largeur ≤ 1600 px</p>
                        </div>

                        {/* ═══ FEUILLET 2 — LA DIFFUSION ═══ */}
                        <div className="aa-ann-feuillet aa-ann-feuillet--diffusion">
                          <span className="aa-ann-feuillet-onglet" aria-hidden="true">La diffusion</span>

                        {avertissement && (
                          <div role="alert" className="aa-ann-notice ton-alerte">
                            <Megaphone size={15} />
                            <span>{avertissement}</span>
                          </div>
                        )}

                        {/*  LE TITRE — c'est le nom que l'admin lira dans
                            « Mes medias ». 80 caracteres : au-dela, l'affichage
                            de la carte le tronque de toute facon. Facultatif :
                            sans titre, la liste montre le type du media. */}
                        <label className="aa-ann-champ-titre">
                          Titre de l’annonce
                          <input
                            type="text"
                            value={titre}
                            maxLength={80}
                            disabled={busy}
                            placeholder="Ex. : Menu du jour, Consignes de sécurité…"
                            onChange={(e) => setTitre(e.target.value)}
                          />
                          <small className="aa-ann-titre-compte">
                            {titre.trim().length} / 80
                          </small>
                        </label>

                        <div className="aa-ann-grille-champs">
                          <label>
                            Durée d’affichage (secondes)
                            <input
                              type="number"
                              min={DUREE_MIN}
                              max={DUREE_MAX}
                              value={duree}
                              disabled={busy}
                              onChange={(e) => setDuree(Number(e.target.value))}
                            />
                          </label>
                          <label>
                            Ordre de diffusion
                            <input
                              type="number"
                              min={1}
                              max={99}
                              value={ordonne}
                              disabled={busy}
                              onChange={(e) => setOrdonne(Number(e.target.value))}
                            />
                          </label>
                          <label>
                            Début de diffusion (facultatif)
                            <input
                              type="datetime-local"
                              value={debuteLe}
                              disabled={busy}
                              onChange={(e) => setDebuteLe(e.target.value)}
                            />
                          </label>
                          <label>
                            Fin de diffusion (facultatif)
                            <input
                              type="datetime-local"
                              value={termineLe}
                              disabled={busy}
                              onChange={(e) => setTermineLe(e.target.value)}
                            />
                          </label>
                        </div>

                        <label className="aa-ann-case">
                          <input
                            type="checkbox"
                            checked={publier}
                            disabled={busy}
                            onChange={(e) => setPublier(e.target.checked)}
                          />
                          Publier immédiatement (sinon rangée inactive, à activer plus tard)
                        </label>

                        {/*  LES RÈGLES, DANS LE PIED DU FEUILLET — maquette B :
                            un bandeau plus sombre, au ras du bas du papier.
                            Elles ne se lisent pas au même moment que les
                            champs ; les mêler au formulaire les faisait passer
                            pour des consignes à remplir. */}
                        <dl className="aa-ann-regles" aria-label="Règles des fichiers">
                          <div><dt>Image</dt><dd>JPEG · PNG · WebP — ≤ 500 Ko</dd></div>
                          <div><dt>GIF</dt><dd>animé — ≤ 2 Mo · ≤ 30 s</dd></div>
                          <div><dt>Vidéo</dt><dd>MP4 · MOV muette — ≤ 5 Mo · ≤ 30 s</dd></div>
                          <div><dt>Durée</dt><dd>{DUREE_MIN} à {DUREE_MAX} s par média · max {MAX_ANNONCES}</dd></div>
                        </dl>
                        </div>

                        {/*  L'ENVOI SORT DES FEUILLETS — maquette B : le bouton
                            est posé sous le papier, à droite. C'est l'acte qui
                            engage les deux feuillets à la fois ; le mettre dans
                            l'un d'eux aurait dit le contraire. */}
                        <div className="aa-ann-envoi">
                          <button type="button" className="aa-primary" disabled={!peutEnvoyer || busy} onClick={envoyer}>
                            {busy ? 'Publication en cours…' : enEdition ? 'Enregistrer les modifications' : 'Publier'}
                          </button>
                          {(enEdition || fichier) && (
                            <button type="button" disabled={busy} onClick={viderForm}>
                              Annuler
                            </button>
                          )}
                        </div>
                      </div>
                    </details>
                  </section>

                  {/* ── La liste ── */}
                  <section className="aa-panel" aria-label="Les annonces de l’entreprise">
                    {annonces === null ? (
                      <p className="aa-ann-attente">Lecture des annonces (second facteur requis si nécessaire)…</p>
                    ) : annonces.length === 0 ? (
                      <p className="aa-ann-attente">
                        Aucune annonce pour cette entreprise. L’en-tête Pointage affiche la photo par défaut.
                      </p>
                    ) : (
                      triees.map((a, i) => renduLigne(a, i))
                    )}
                  </section>
                </>
              )}

              {view === 'apercu' && (
                /*  LA MAQUETTE A RETENUE — la liste a gauche, l'ecran a droite.
                    On voit ce qu'on a publie ET ce que l'employe verra, dans le
                    meme regard. L'ecran est une tablette posee sur la page, pas
                    la page dans une tablette. */
                <div className="aa-apercu">
                  <section className="aa-apercu-liste" aria-label="Médias en ligne">
                    <div className="aa-apercu-liste-tete">
                      <strong>Mes médias</strong>
                      <small>{enLigne.length} en ligne</small>
                    </div>
                    {enLigne.length === 0 ? (
                      <p className="aa-apercu-vide">
                        Aucune annonce en ligne pour cette entreprise.<br />
                        La borne affiche la photo par defaut.
                      </p>
                    ) : (
                      enLigne.map((a, i) => renduLigne(a, i, 'apercu'))
                    )}
                  </section>

                  <div className="aa-apercu-ecran">
                    <EcranApercu
                      medias={enLigne}
                      index={Math.min(previewIndex, Math.max(0, enLigne.length - 1))}
                      vide={enLigne.length === 0}
                      onPrecedent={() =>
                        setPreviewIndex((i) => (i - 1 + enLigne.length) % enLigne.length)
                      }
                      onSuivant={() =>
                        setPreviewIndex((i) => (i + 1) % enLigne.length)
                      }
                    />

                    {enLigne.length > 1 && (
                      <div className="aa-apercu-pellicule" role="group" aria-label="Choisir le média">
                        {enLigne.map((a, i) => (
                          <button
                            key={a.id}
                            type="button"
                            className={`aa-apercu-mini${i === Math.min(previewIndex, enLigne.length - 1) ? ' est-active' : ''}`}
                            onClick={() => setPreviewIndex(i)}
                            aria-label={`Afficher le média ${i + 1}`}
                            aria-pressed={i === Math.min(previewIndex, enLigne.length - 1)}
                          >
                            {a.type === 'video' ? (
                              <video src={a.url} muted playsInline />
                            ) : (
                              <img src={a.url} alt="" />
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {view === 'journal' && (
                <section className="aa-panel" aria-label="Journal des interventions">
                  {journal.length === 0 ? (
                    <p className="aa-ann-attente">Aucune intervention enregistrée pour cette entreprise.</p>
                  ) : (
                    /*  LE REGISTRE COUSU — maquette B.
                        Une fiche par intervention, son icône dans un carré,
                        le nom du média, puis les réglages. La couture court
                        dans la marge à gauche : c'est elle qui tient les
                        fiches ensemble et qui fait lire le journal de haut en
                        bas comme une page reliée. */
                    <div className="aa-ann-registre">
                      <span className="aa-ann-reliure" aria-hidden="true" />
                      {journal.map((j, i) => {
                        const cle = String(j.action || '').replace('annonce_accueil_', '')
                        const action = ACTIONS_JOURNAL[cle] || {
                          verbe: cle, ton: 'neutre', Icone: Megaphone,
                        }
                        const { Icone } = action
                        const d = j.details || {}
                        const dateLigne = fmtDateDeuxLignes(j.created_at)
                        return (
                          <article key={i} className={`aa-ann-fiche est-${action.ton}`}>
                            <span className="aa-ann-fiche-icone" aria-hidden="true">
                              <Icone size={17} />
                            </span>
                            <span className="aa-ann-fiche-corps">
                              {/*  Le titre d'abord : c'est le nom qu'on
                                  cherche. Les annonces posées avant la
                                  colonne `titre` n'en ont pas — on retombe
                                  alors sur le type, jamais sur du vide. */}
                              <strong className="aa-ann-fiche-titre">
                                {d.titre || (d.type_media === 'video' ? 'Vidéo' : 'Image')}
                              </strong>
                              <small className="aa-ann-fiche-detail">
                                {action.verbe}
                                {d.type_media ? ` · ${d.type_media}` : ''}
                                {d.ordre != null ? ` · ordre ${d.ordre}` : ''}
                                {d.duree_ms ? ` · ${Math.round(d.duree_ms / 1000)} s` : ''}
                              </small>
                            </span>
                            <time className="aa-ann-fiche-temps" dateTime={j.created_at}>
                              <span>{dateLigne[0]}</span>
                              <span>{dateLigne[1]}</span>
                            </time>
                          </article>
                        )
                      })}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </main>
    </CoqueAdmin>
  )
}
