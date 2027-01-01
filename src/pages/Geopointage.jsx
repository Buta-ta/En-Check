// ═══════════════════════════════════════════════════════════
// 🗿 LA PORTE DU PLATEAU — GÉOPOINTAGE
//
// Une seule page, deux travaux : voir où l'on pointe, et tracer
// les zones où l'on a le droit de pointer. L'écran des zones ne
// vit plus à part — il est descendu sous le plateau, dans le même
// panneau gravé, avec les mêmes registres et les mêmes gestes.
//
// De haut en bas : les registres qui comptent la journée, les
// outils qui filtrent, le plateau (la carte) et sa colonne
// d'employés, puis les zones du site — leur rayon, leur mode,
// leur état — qu'on trace, modifie, éteint ou supprime sur place.
//
// Toute la mécanique d'origine est conservée : mêmes requêtes,
// même canal temps réel, mêmes filtres, mêmes marqueurs, même
// fiche, et les mêmes tables `geofences` / `attendances`.
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useNavigate } from 'react-router-dom'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import { DogonBlasonSvg } from '../components/DogonSvg'
import { useTheme } from '../contexts/ThemeContext'
import './Geopointage.css'
import {
  ArrowLeft, MapPin, Users, Calendar, X, Activity,
  CheckCircle2, AlertTriangle, XCircle, Camera,
  LogIn, LogOut, Navigation, Search, RefreshCw, Building2,
  Plus, Edit2, Trash2, Save, Lock, Unlock, Layers,
} from 'lucide-react'
import L from 'leaflet'
import 'leaflet.markercluster'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'
import { formaterHeureLocale } from '../utils/timezoneUtils'
import NomEmployeFiche from '../components/NomEmployeFiche'
import useFicheEmploye from '../hooks/useFicheEmploye'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

// Les couleurs que Leaflet attend en JavaScript, pas en CSS.
const COULEUR_ZONE = { bloquante: '#EF4444', libre: '#10B981' }

// Les quatre clés de statut — mêmes valeurs que la base.
const CLES_STATUT = [
  { cle: 'tous', libelle: 'Tous' },
  { cle: 'dans_zone', libelle: 'Dans la zone' },
  { cle: 'hors_zone', libelle: 'Hors zone' },
  { cle: 'non_verifie', libelle: 'Non vérifié' },
]

const etatDe = (dansZone) => (dansZone === true ? 'ok' : dansZone === false ? 'hors' : 'inconnu')

const initialesDe = (employe) => {
  const a = (employe?.first_name || '').trim().charAt(0)
  const b = (employe?.last_name || '').trim().charAt(0)
  return `${a}${b}`.toUpperCase() || '?'
}

const distanceLisible = (metres) =>
  metres == null
    ? ''
    : metres < 1000
      ? `${metres} m`
      : `${(metres / 1000).toFixed(1)} km`

export default function Geopointage() {
  const { ouvrir: ouvrirFiche, modale: modaleFiche } = useFicheEmploye()
  const { entrepriseId: entrepriseActiveIdContexte } = useEntrepriseActiveOptionnel()
  const entrepriseActiveIdRef = useRef(entrepriseActiveIdContexte)
  entrepriseActiveIdRef.current = entrepriseActiveIdContexte

  const [admin, setAdmin] = useState(null)
  const [loading, setLoading] = useState(true)
  const [mapReady, setMapReady] = useState(false)
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0])
  const [selectedEntrepriseId, setSelectedEntrepriseId] = useState(() => entrepriseActiveIdContexte || 'all')
  const [entreprises, setEntreprises] = useState([])
  const [pointages, setPointages] = useState([])
  const [zones, setZones] = useState([])
  const [selectedEmployeData, setSelectedEmployeData] = useState(null)
  const [filterStatut, setFilterStatut] = useState('tous')
  const [filterEmploye, setFilterEmploye] = useState('tous')
  const [employees, setEmployees] = useState([])
  const [enterpriseName, setEnterpriseName] = useState('')
  const [avis, setAvis] = useState(null)
  const [recherche, setRecherche] = useState('')

  // ── les zones du site, gérées sur cette même page ──
  const [zonesGestion, setZonesGestion] = useState([])
  const [zonesChargees, setZonesChargees] = useState(false)
  // `null` : la fenêtre est fermée. Sinon, la zone en cours d'écriture.
  const [formulaireZone, setFormulaireZone] = useState(null)
  const [zoneASupprimer, setZoneASupprimer] = useState(null)
  const [avisZone, setAvisZone] = useState(null)
  const [positionEnCours, setPositionEnCours] = useState(false)
  const [enregistrementZone, setEnregistrementZone] = useState(false)
  const [zoneEnCoursDeSuppression, setZoneEnCoursDeSuppression] = useState(null)

  const mapRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const clusterGroupRef = useRef(null)
  const circlesRef = useRef([])
  const zoneLabelMarkersRef = useRef([])
  const channelRef = useRef(null)
  const demandeCarte = useRef(0)
  const demandeZones = useRef(0)

  const navigate = useNavigate()
  // La même bascule que le reste de l'application : le choix suit l'admin
  // d'une page à l'autre et se retient d'une visite à l'autre.
  const { darkMode, toggleTheme } = useTheme()

  // ═══════════════════════════════════════════════════════════
  // 🔧 INITIALISATION ADMIN
  // ═══════════════════════════════════════════════════════════

  useEffect(() => {
    const adminData = localStorage.getItem('admin')
    if (!adminData) { navigate('/login'); return }

    let parsedAdmin
    try { parsedAdmin = JSON.parse(adminData) } catch { navigate('/login'); return }
    setAdmin(parsedAdmin)

    const entName = parsedAdmin.selectedEnterprise?.name || parsedAdmin.enterprise_name || ''
    setEnterpriseName(entName)

    if (parsedAdmin.role === 'super_admin') {
      loadEntreprises()
      setLoading(false)
    } else {
      const activeId = parsedAdmin.selectedEnterprise?.id || parsedAdmin.enterprise_id
      setSelectedEntrepriseId(activeId)
      if (activeId) {
        supabase.from('enterprises').select('*').eq('id', activeId).maybeSingle()
          .then(({ data }) => { if (data) { setEntreprises([data]); setEnterpriseName(data.name) } })
      }
    }
  }, [navigate])

  useEffect(() => {
    if (admin) loadData()
  }, [admin, selectedDate, selectedEntrepriseId])

  // Une zone appartient à une entreprise : « toutes » n'en a pas.
  // Le super administrateur choisit donc celle dont il trace les zones.
  const entrepriseDesZones = (() => {
    if (selectedEntrepriseId && selectedEntrepriseId !== 'all') return selectedEntrepriseId
    if (admin && admin.role !== 'super_admin') {
      return admin.selectedEnterprise?.id || admin.enterprise_id || null
    }
    return null
  })()

  useEffect(() => {
    if (admin) chargerZonesGestion()
  }, [admin, selectedEntrepriseId])

  // ═══════════════════════════════════════════════════════════
  // 🗺️ INITIALISER LA CARTE (avec retry)
  // ═══════════════════════════════════════════════════════════

  useEffect(() => {
    let attempts = 0
    const maxAttempts = 20
    let timerId = null

    const tryInitMap = () => {
      attempts++
      if (mapInstanceRef.current) return

      if (mapRef.current) {
        if (mapRef.current._leaflet_id) {
          mapRef.current._leaflet_id = null
          mapRef.current.innerHTML = ''
        }
        try {
          mapInstanceRef.current = L.map(mapRef.current, {
            zoomControl: true,
            scrollWheelZoom: true,
          }).setView([46.603354, 1.888334], 6)

          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19,
          }).addTo(mapInstanceRef.current)

          // Initialiser le cluster group
          clusterGroupRef.current = L.markerClusterGroup({
            maxClusterRadius: 60,
            showCoverageOnHover: false,
            zoomToBoundsOnClick: true,
            spiderfyOnMaxZoom: true,
            iconCreateFunction: (cluster) => {
              const count = cluster.getChildCount()
              const taille = count < 5 ? 'petit' : count < 10 ? 'moyen' : 'grand'
              const size = count < 5 ? 42 : count < 10 ? 50 : 58
              return L.divIcon({
                html: `
                  <div class="ct-groupe ct-groupe--${taille}">
                    <b>${count}</b>
                    <span>emp.</span>
                  </div>
                `,
                className: 'custom-marker',
                iconSize: [size, size],
                iconAnchor: [size / 2, size / 2],
              })
            },
          })

          mapInstanceRef.current.addLayer(clusterGroupRef.current)

          console.log('✅ Carte + cluster initialisés à la tentative', attempts)
          setMapReady(true)
          return
        } catch (err) {
          console.error('❌ Erreur init carte:', err)
          mapInstanceRef.current = null
          if (mapRef.current) {
            mapRef.current._leaflet_id = null
            mapRef.current.innerHTML = ''
          }
        }
      }

      if (attempts < maxAttempts) {
        timerId = setTimeout(tryInitMap, 200)
      }
    }

    timerId = setTimeout(tryInitMap, 300)
    return () => { if (timerId) clearTimeout(timerId) }
  }, [])

  useEffect(() => {
    if (mapInstanceRef.current && mapReady) updateMap()
  }, [pointages, zones, filterStatut, filterEmploye, mapReady])

  useEffect(() => {
    return () => {
      demandeCarte.current += 1
      demandeZones.current += 1
      if (channelRef.current) supabase.removeChannel(channelRef.current)
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
        mapInstanceRef.current = null
      }
    }
  }, [])

  // La fiche se ferme à la touche Échap, comme une vraie fenêtre.
  useEffect(() => {
    if (!selectedEmployeData) return undefined
    const surTouche = (e) => {
      if (e.key === 'Escape') setSelectedEmployeData(null)
    }
    window.addEventListener('keydown', surTouche)
    return () => window.removeEventListener('keydown', surTouche)
  }, [selectedEmployeData])

  // ═══════════════════════════════════════════════════════════
  // 📡 CHARGER ENTREPRISES
  // ═══════════════════════════════════════════════════════════

  const loadEntreprises = async () => {
    const { data, error } = await supabase
      .from('enterprises').select('*').eq('is_active', true).order('name')
    if (error) { setAvis('La liste des entreprises n’a pas pu être chargée.'); return }
    const liste = data || []
    setEntreprises(liste)
    const retenueContexte = liste.find((ent) => ent.id === entrepriseActiveIdRef.current)
    const idAncien = localStorage.getItem('selected_enterprise_id')
    const retenueHistorique = liste.find((ent) => ent.id === idAncien)
    const choisie = retenueContexte || retenueHistorique
    if (choisie && choisie.id !== selectedEntrepriseId) {
      demandeCarte.current += 1
      demandeZones.current += 1
      setPointages([]); setZones([]); setEmployees([]); setZonesGestion([])
      setZonesChargees(false)
      setSelectedEntrepriseId(choisie.id)
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 📊 CHARGER DONNÉES
  // ═══════════════════════════════════════════════════════════

  const loadData = async () => {
    const demande = ++demandeCarte.current
    setLoading(true)
    setAvis(null)
    try {
      let targetId = selectedEntrepriseId
      if (admin.role !== 'super_admin') {
        targetId = admin.selectedEnterprise?.id || admin.enterprise_id
      }

      if (admin.role !== 'super_admin' && !targetId) {
        setZones([]); setEmployees([]); setPointages([])
        return
      }

      // Zones
      let zonesQuery = supabase.from('geofences').select('*').eq('is_active', true)
      if (targetId && targetId !== 'all') {
        zonesQuery = zonesQuery.eq('enterprise_id', targetId)
      }
      const { data: zonesData } = await zonesQuery
      if (demande !== demandeCarte.current) return
      setZones(zonesData || [])

      // Employés
      let empQuery = supabase
        .from('employees').select('id, first_name, last_name, matricule').eq('is_active', true)
      if (targetId && targetId !== 'all') {
        empQuery = empQuery.eq('enterprise_id', targetId)
      }
      const { data: empData } = await empQuery
      if (demande !== demandeCarte.current) return
      setEmployees(empData || [])

      // Pointages avec GPS
      const startOfDay = new Date(`${selectedDate}T00:00:00`).toISOString()
      const endOfDay = new Date(`${selectedDate}T23:59:59`).toISOString()

      let ptQuery = supabase
        .from('attendances')
        .select(`
          *,
          employees (id, first_name, last_name, matricule, photo_url),
          geofences (id, name),
          pointages_photos (id, photo_url)
        `)
        .gte('check_time', startOfDay)
        .lte('check_time', endOfDay)
        .not('location_lat', 'is', null)
        .not('location_lng', 'is', null)
        .order('check_time', { ascending: true })

      if (targetId && targetId !== 'all') {
        ptQuery = ptQuery.eq('enterprise_id', targetId)
      }

      const { data: ptData, error } = await ptQuery
      if (demande !== demandeCarte.current) return
      if (error) throw error
      setPointages(ptData || [])

      // Realtime
      if (channelRef.current) supabase.removeChannel(channelRef.current)
      const filter = targetId && targetId !== 'all'
        ? `enterprise_id=eq.${targetId}` : undefined

      channelRef.current = supabase
        .channel(`carte-realtime-${targetId}-${Date.now()}`)
        .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'attendances',
          ...(filter ? { filter } : {}),
        }, (payload) => {
          if (demande === demandeCarte.current && payload.new.location_lat && payload.new.location_lng) {
            loadData()
          }
        })
        .subscribe()

    } catch (error) {
      if (demande !== demandeCarte.current) return
      console.error('Erreur chargement carte:', error)
      setAvis("La carte n'a pas pu se mettre à jour. Vérifiez la connexion, puis réessayez.")
    } finally {
      if (demande === demandeCarte.current) setLoading(false)
    }
  }

  // ═══════════════════════════════════════════════════════════
  // ⬡ LES ZONES DU SITE — lues pour la gestion, pas seulement pour la carte
  //
  // La carte ne montre que les zones actives : elle raconte la
  // journée. La gestion, elle, doit voir aussi les zones éteintes —
  // sinon une zone qu'on vient d'éteindre disparaîtrait de l'écran
  // et l'on ne pourrait plus la rallumer.
  // ═══════════════════════════════════════════════════════════

  const chargerZonesGestion = async () => {
    const demande = ++demandeZones.current
    if (!entrepriseDesZones) {
      setZonesGestion([])
      setZonesChargees(true)
      return
    }
    try {
      const { data, error } = await supabase
        .from('geofences')
        .select('*')
        .eq('enterprise_id', entrepriseDesZones)
        .order('created_at', { ascending: false })
      if (demande !== demandeZones.current) return
      if (error) throw error
      setZonesGestion(data || [])
      setAvisZone(null)
    } catch (erreur) {
      if (demande !== demandeZones.current) return
      console.error('Erreur chargement des zones :', erreur)
      setAvisZone({ ton: 'alerte', texte: 'Les zones n’ont pas pu être chargées. Vérifiez la connexion, puis réessayez.' })
    } finally {
      if (demande === demandeZones.current) setZonesChargees(true)
    }
  }

  const ouvrirFormulaireZone = (zone = null) => {
    setAvisZone(null)
    setFormulaireZone(
      zone
        ? {
            id: zone.id,
            name: zone.name || '',
            latitude: String(zone.latitude ?? ''),
            longitude: String(zone.longitude ?? ''),
            radius_meters: Number(zone.radius_meters) || 200,
            is_blocking: Boolean(zone.is_blocking),
            is_active: zone.is_active !== false,
          }
        : {
            id: null,
            name: '',
            latitude: '',
            longitude: '',
            radius_meters: 200,
            is_blocking: false,
            is_active: true,
          },
    )
  }

  const fermerFormulaireZone = () => setFormulaireZone(null)

  const poserCentreDeZone = (champ, valeur) => {
    setFormulaireZone((zone) => ({ ...zone, [champ]: valeur }))
  }

  // Le navigateur situe d'abord au plus juste, puis retombe sur le réseau
  // (WiFi / 4G) : un chantier couvert n'a pas toujours le GPS.
  const obtenirPositionActuelle = () => {
    if (!navigator.geolocation) {
      setAvisZone({ ton: 'alerte', texte: 'Ce navigateur ne sait pas vous situer : la géolocalisation n’y est pas disponible.' })
      return
    }
    if (positionEnCours) return
    setPositionEnCours(true)

    const poser = (position) => {
      setFormulaireZone((zone) => ({
        ...zone,
        latitude: position.coords.latitude.toFixed(6),
        longitude: position.coords.longitude.toFixed(6),
      }))
      setPositionEnCours(false)
    }

    const approximatif = () => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          poser(position)
          setAvisZone({ ton: 'ok', texte: 'Position approximative obtenue (réseau). Ajustez-la en cliquant sur la carte.' })
        },
        () => {
          setPositionEnCours(false)
          setAvisZone({
            ton: 'alerte',
            texte: 'Position introuvable. Autorisez la localisation, ou cliquez sur la carte pour poser le centre.',
          })
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
      )
    }

    navigator.geolocation.getCurrentPosition(
      poser,
      (erreur) => {
        if (erreur.code === erreur.POSITION_UNAVAILABLE || erreur.code === erreur.TIMEOUT) {
          approximatif()
          return
        }
        setPositionEnCours(false)
        setAvisZone({
          ton: 'alerte',
          texte: erreur.code === erreur.PERMISSION_DENIED
            ? 'Localisation refusée. Autorisez l’accès dans les réglages du navigateur, ou cliquez sur la carte.'
            : 'Position introuvable. Rapprochez-vous d’une fenêtre, ou cliquez sur la carte.',
        })
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    )
  }

  const enregistrerZone = async (evenement) => {
    evenement.preventDefault()
    if (!formulaireZone) return
    if (!entrepriseDesZones) {
      setAvisZone({ ton: 'alerte', texte: 'Choisissez d’abord une entreprise : une zone lui appartient.' })
      return
    }

    const nom = formulaireZone.name.trim()
    const latitude = Number(formulaireZone.latitude)
    const longitude = Number(formulaireZone.longitude)
    if (!nom) {
      setAvisZone({ ton: 'alerte', texte: 'Donnez un nom à la zone : c’est ce nom que l’employé verra à son pointage.' })
      return
    }
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setAvisZone({ ton: 'alerte', texte: 'Il manque le centre de la zone. Utilisez votre position, ou cliquez sur la carte.' })
      return
    }

    const donnees = {
      enterprise_id: entrepriseDesZones,
      name: nom,
      latitude,
      longitude,
      radius_meters: Number(formulaireZone.radius_meters) || 200,
      is_blocking: Boolean(formulaireZone.is_blocking),
      is_active: formulaireZone.is_active !== false,
    }

    setEnregistrementZone(true)
    setAvisZone(null)
    try {
      const requete = formulaireZone.id
        ? supabase.from('geofences').update(donnees).eq('id', formulaireZone.id)
        : supabase.from('geofences').insert(donnees)
      const { error } = await requete
      if (error) throw error

      setFormulaireZone(null)
      await chargerZonesGestion()
      await loadData()
      setAvisZone({
        ton: 'ok',
        texte: formulaireZone.id ? `Zone « ${nom} » enregistrée.` : `Zone « ${nom} » créée.`,
      })
    } catch (erreur) {
      console.error('Erreur enregistrement zone :', erreur)
      setAvisZone({ ton: 'alerte', texte: `La zone n’a pas pu être enregistrée : ${erreur.message || 'erreur inconnue'}.` })
    } finally {
      setEnregistrementZone(false)
    }
  }

  const basculerZone = async (zone) => {
    setAvisZone(null)
    setZoneEnCoursDeSuppression(zone.id)
    try {
      const { error } = await supabase
        .from('geofences')
        .update({ is_active: !zone.is_active })
        .eq('id', zone.id)
      if (error) throw error
      await chargerZonesGestion()
      await loadData()
      setAvisZone({ ton: 'ok', texte: zone.is_active ? `Zone « ${zone.name} » éteinte.` : `Zone « ${zone.name} » rallumée.` })
    } catch (erreur) {
      console.error('Erreur bascule zone :', erreur)
      setAvisZone({ ton: 'alerte', texte: 'L’état de la zone n’a pas pu être changé.' })
    } finally {
      setZoneEnCoursDeSuppression(null)
    }
  }

  // Avant de supprimer, on regarde ce qui s'y rattache : l'historique
  // des pointages est conservé, seule la référence à la zone s'efface.
  const demanderSuppressionZone = async (zone) => {
    setAvisZone(null)
    setZoneEnCoursDeSuppression(zone.id)
    let nbPointages = 0
    try {
      const { count, error } = await supabase
        .from('attendances')
        .select('*', { count: 'exact', head: true })
        .eq('geofence_id', zone.id)
      if (error) throw error
      nbPointages = count || 0
    } catch (erreur) {
      console.warn('Pointages liés illisibles :', erreur)
    } finally {
      setZoneEnCoursDeSuppression(null)
    }
    setZoneASupprimer({ zone, nbPointages })
  }

  const confirmerSuppressionZone = async () => {
    if (!zoneASupprimer) return
    const { zone, nbPointages } = zoneASupprimer
    setZoneEnCoursDeSuppression(zone.id)
    try {
      if (nbPointages > 0) {
        const { error: detacher } = await supabase
          .from('attendances')
          .update({ geofence_id: null })
          .eq('geofence_id', zone.id)
        if (detacher) throw detacher
      }
      const { error } = await supabase.from('geofences').delete().eq('id', zone.id)
      if (error) throw error

      setZoneASupprimer(null)
      await chargerZonesGestion()
      await loadData()
      setAvisZone({
        ton: 'ok',
        texte: nbPointages > 0
          ? `Zone « ${zone.name} » supprimée. ${nbPointages} pointage${nbPointages > 1 ? 's' : ''} conservé${nbPointages > 1 ? 's' : ''}, sans référence à la zone.`
          : `Zone « ${zone.name} » supprimée.`,
      })
    } catch (erreur) {
      console.error('Erreur suppression zone :', erreur)
      setAvisZone({
        ton: 'alerte',
        texte: erreur.code === '23503'
          ? 'Suppression impossible : des données sont encore liées à cette zone.'
          : `La zone n’a pas pu être supprimée : ${erreur.message || 'erreur inconnue'}.`,
      })
    } finally {
      setZoneEnCoursDeSuppression(null)
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 👥 REGROUPER PAR EMPLOYÉ (Option D)
  // ═══════════════════════════════════════════════════════════

  const regrouperParEmploye = (pointagesList) => {
    const map = {}

    pointagesList.forEach((p) => {
      const empId = p.employee_id
      if (!map[empId]) {
        map[empId] = {
          employee: p.employees,
          pointages: [],
          location_lat: p.location_lat,
          location_lng: p.location_lng,
          is_within_zone: p.is_within_zone,
          distance_meters: p.distance_meters,
          geofence: p.geofences,
          lastType: p.check_type,
          lastTime: p.check_time,
        }
      }

      map[empId].pointages.push(p)
      // Mettre à jour avec le pointage le plus récent
      map[empId].location_lat = p.location_lat
      map[empId].location_lng = p.location_lng
      map[empId].is_within_zone = p.is_within_zone
      map[empId].distance_meters = p.distance_meters
      map[empId].geofence = p.geofences
      map[empId].lastType = p.check_type
      map[empId].lastTime = p.check_time
    })

    return Object.values(map)
  }

  // ═══════════════════════════════════════════════════════════
  // 🗺️ METTRE À JOUR LA CARTE
  // ═══════════════════════════════════════════════════════════

  const updateMap = () => {
    if (!mapInstanceRef.current || !clusterGroupRef.current) return

    // Nettoyer le cluster
    clusterGroupRef.current.clearLayers()

    // Nettoyer les cercles et labels de zones
    circlesRef.current.forEach((c) => c.remove())
    zoneLabelMarkersRef.current.forEach((m) => m.remove())
    circlesRef.current = []
    zoneLabelMarkersRef.current = []

    // ── Zones géofencées ──
    zones.forEach((zone) => {
      try {
        const teinte = zone.is_blocking ? COULEUR_ZONE.bloquante : COULEUR_ZONE.libre

        const circle = L.circle([zone.latitude, zone.longitude], {
          color: teinte,
          fillColor: teinte,
          fillOpacity: 0.12,
          radius: zone.radius_meters,
          weight: 2,
          dashArray: zone.is_blocking ? '6, 4' : null,
        }).addTo(mapInstanceRef.current)

        const zoneIcon = L.divIcon({
          className: 'custom-marker',
          html: `<span class="ct-zone-carte" data-bloque="${zone.is_blocking ? 'oui' : 'non'}">${zone.name}</span>`,
          iconAnchor: [0, 0],
        })

        const zoneMarker = L.marker([zone.latitude, zone.longitude], {
          icon: zoneIcon,
          zIndexOffset: -100,
        }).addTo(mapInstanceRef.current)

        zoneMarker.bindPopup(`
          <div class="ct-popup ct-popup--zone">
            <strong class="ct-popup-nom">${zone.name}</strong>
            <p class="ct-popup-ligne">Rayon : ${zone.radius_meters} m</p>
            <p class="ct-popup-ligne" data-bloque="${zone.is_blocking ? 'oui' : 'non'}">
              ${zone.is_blocking ? 'Zone bloquante' : 'Zone non bloquante'}
            </p>
          </div>
        `)

        circlesRef.current.push(circle)
        zoneLabelMarkersRef.current.push(zoneMarker)
      } catch (e) {
        console.warn('Erreur dessin zone:', e)
      }
    })

    // ── Filtrer les pointages ──
    const filtered = pointages.filter((p) => {
      if (filterStatut === 'dans_zone' && p.is_within_zone !== true) return false
      if (filterStatut === 'hors_zone' && p.is_within_zone !== false) return false
      if (filterStatut === 'non_verifie' && p.is_within_zone !== null) return false
      if (filterEmploye !== 'tous' && p.employee_id !== filterEmploye) return false
      return true
    })

    // ── Option D : 1 marqueur par employé ──
    const employes = regrouperParEmploye(filtered)

    employes.forEach((data) => {
      try {
        const {
          employee: emp,
          location_lat,
          location_lng,
          is_within_zone,
          lastType,
          pointages: empPointages,
          distance_meters,
          geofence,
        } = data

        if (!location_lat || !location_lng) return

        const etat = etatDe(is_within_zone)
        const estPresent = lastType === 'in'
        const statusLabel = estPresent ? 'Présent' : 'Sorti'

        const icon = L.divIcon({
          className: 'custom-marker',
          html: `
            <div class="ct-pin" data-etat="${etat}">
              ${estPresent ? '<span class="ct-pin-halo" aria-hidden="true"></span>' : ''}
              <span class="ct-pin-medaillon">${initialesDe(emp)}</span>
              <span class="ct-pin-plaque" data-etat="${estPresent ? 'present' : 'sorti'}">
                ${statusLabel}
              </span>
            </div>
          `,
          iconSize: [54, 68],
          iconAnchor: [27, 56],
          popupAnchor: [0, -56],
        })

        const marker = L.marker([location_lat, location_lng], { icon })

        marker.on('click', () => setSelectedEmployeData(data))

        // Popup avec tous les pointages du jour
        const avatarHtml = emp?.photo_url
          ? `<img class="ct-popup-portrait" src="${emp.photo_url}" alt="" />`
          : `<span class="ct-popup-portrait">${initialesDe(emp)}</span>`

        const pointagesHtml = empPointages.map(p => `
          <div class="ct-popup-pointage">
            <span class="ct-popup-type" data-type="${p.check_type === 'in' ? 'in' : 'out'}">
              ${p.check_type === 'in' ? 'IN' : 'OUT'}
            </span>
            <span class="ct-popup-heure">${formaterHeureLocale(p.check_time)}</span>
            <span class="ct-popup-etat" data-ton="${etatDe(p.is_within_zone)}">
              ${p.is_within_zone === true ? 'Dans la zone'
                : p.is_within_zone === false ? 'Hors zone' : 'Non vérifié'}
            </span>
          </div>
        `).join('')

        marker.bindPopup(`
          <div class="ct-popup">
            <header class="ct-popup-tete">
              ${avatarHtml}
              <div class="ct-popup-identite">
                <strong class="ct-popup-nom">${emp?.first_name || ''} ${emp?.last_name || ''}</strong>
                <span class="ct-popup-matricule">${emp?.matricule || ''}</span>
                <span class="ct-popup-statut" data-ton="${estPresent ? 'ok' : 'attente'}">
                  ${statusLabel}
                </span>
              </div>
            </header>

            <div class="ct-popup-journee">
              <p class="ct-popup-section">Pointages du jour</p>
              ${pointagesHtml}
            </div>

            <footer class="ct-popup-pied">
              <span class="ct-popup-etat" data-ton="${etat}">
                ${is_within_zone === true ? 'Dans la zone'
                  : is_within_zone === false ? 'Hors zone' : 'Non vérifié'}
              </span>
              ${distance_meters != null
                ? `<span class="ct-popup-ligne">${distanceLisible(distance_meters)} de la zone</span>`
                : ''}
              ${geofence?.name ? `<span class="ct-popup-ligne">${geofence.name}</span>` : ''}
            </footer>
          </div>
        `)

        // Ajouter au cluster (Option B)
        clusterGroupRef.current.addLayer(marker)
      } catch (e) {
        console.warn('Erreur dessin marqueur:', e)
      }
    })

    // Ajuster la vue
    const allElements = [
      ...circlesRef.current,
      ...zoneLabelMarkersRef.current,
    ]

    try {
      const clusterBounds = clusterGroupRef.current.getBounds()
      if (clusterBounds.isValid()) {
        mapInstanceRef.current.fitBounds(clusterBounds.pad(0.15))
      } else if (allElements.length > 0) {
        const group = L.featureGroup(allElements)
        const bounds = group.getBounds()
        if (bounds.isValid()) {
          mapInstanceRef.current.fitBounds(bounds.pad(0.15))
        }
      }
    } catch (e) {
      console.warn('fitBounds ignoré:', e)
    }
  }

  // ═══════════════════════════════════════════════════════════
  // 📍 MA POSITION
  // ═══════════════════════════════════════════════════════════

  const centrerSurMaPosition = () => {
    if (!navigator.geolocation) {
      setAvis("Ce navigateur ne sait pas vous situer : la géolocalisation n'y est pas disponible.")
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!mapInstanceRef.current) return
        setAvis(null)
        mapInstanceRef.current.setView([coords.latitude, coords.longitude], 15)

        const myIcon = L.divIcon({
          className: 'custom-marker',
          html: '<span class="ct-moi"></span>',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        })

        const m = L.marker([coords.latitude, coords.longitude], { icon: myIcon })
          .addTo(mapInstanceRef.current)
          .bindPopup('<div class="ct-popup ct-popup--zone"><strong class="ct-popup-nom">Votre position</strong></div>')
          .openPopup()

        setTimeout(() => m.remove(), 6000)
      },
      () => setAvis("Impossible d'obtenir votre position. Autorisez la localisation dans le navigateur, puis réessayez.")
    )
  }

  // ═══════════════════════════════════════════════════════════
  // 📊 STATS
  // ═══════════════════════════════════════════════════════════

  const employesGroupes = regrouperParEmploye(pointages)

  const stats = {
    total: employesGroupes.length,
    presents: employesGroupes.filter((e) => e.lastType === 'in').length,
    sortis: employesGroupes.filter((e) => e.lastType === 'out').length,
    horsZone: employesGroupes.filter((e) => e.is_within_zone === false).length,
    nonVerifie: employesGroupes.filter((e) => e.is_within_zone === null).length,
  }

  const filteredPointages = pointages.filter((p) => {
    if (filterStatut === 'dans_zone' && p.is_within_zone !== true) return false
    if (filterStatut === 'hors_zone' && p.is_within_zone !== false) return false
    if (filterStatut === 'non_verifie' && p.is_within_zone !== null) return false
    if (filterEmploye !== 'tous' && p.employee_id !== filterEmploye) return false
    return true
  })

  const filteredEmployes = regrouperParEmploye(filteredPointages)

  // Le filtre de recherche ne touche qu'à l'affichage de la colonne.
  const employesAffiches = filteredEmployes.filter((data) => {
    const q = recherche.trim().toLowerCase()
    if (!q) return true
    const nom = `${data.employee?.first_name || ''} ${data.employee?.last_name || ''}`.toLowerCase()
    return nom.includes(q) || (data.employee?.matricule || '').toLowerCase().includes(q)
  })

  const entrepriseAffichee = selectedEntrepriseId === 'all' && admin?.role === 'super_admin'
    ? 'Toutes les entreprises'
    : entreprises.find((ent) => ent.id === selectedEntrepriseId)?.name || enterpriseName || 'Entreprise non renseignée'

  const entrepriseActive = entreprises.find((ent) => ent.id === selectedEntrepriseId) || null
  const sectionsNav = sectionsNavAdmin({
    admin,
    moduleActif: (champ) => admin?.role === 'super_admin' || Boolean(entrepriseActive?.[champ]),
  })
  const nomAdmin = `${admin?.first_name || ''} ${admin?.last_name || ''}`.trim()
    || admin?.name || admin?.email || 'Administrateur'

  const changerEntreprise = (choix) => {
    if (admin?.role !== 'super_admin') return
    const id = typeof choix === 'string' ? choix : choix?.id || 'all'
    if (id === selectedEntrepriseId || (id !== 'all' && !entreprises.some((ent) => ent.id === id))) return
    if (enregistrementZone || zoneEnCoursDeSuppression || positionEnCours) {
      setAvis('Attendez la fin de l’opération avant de changer d’entreprise.')
      return
    }
    if (formulaireZone && !window.confirm('Abandonner la zone en cours et changer d’entreprise ?')) return
    demandeCarte.current += 1
    demandeZones.current += 1
    if (channelRef.current) { supabase.removeChannel(channelRef.current); channelRef.current = null }
    setPointages([]); setZones([]); setEmployees([]); setZonesGestion([])
    setZonesChargees(false); setLoading(true); setFilterEmploye('tous')
    setSelectedEmployeData(null); setFormulaireZone(null); setZoneASupprimer(null)
    setAvis(null); setAvisZone(null); setSelectedEntrepriseId(id)
  }

  const deconnexion = async () => {
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw error
    } catch (error) {
      console.error('Déconnexion :', error)
      setAvis('Déconnexion impossible. Réessayez dans un instant.')
      return
    }
    localStorage.removeItem('admin')
    localStorage.removeItem('last_enterprise_id')
    localStorage.removeItem('selected_enterprise_id')
    navigate('/login')
  }

  const pointagesGps = pointages.length

  // ═══════════════════════════════════════════════════════════
  // 🖥️ RENDER
  // ═══════════════════════════════════════════════════════════

  return (
    <CoqueAdmin sidebar={<SidebarUnique
            admin={admin}
            sections={sectionsNav} nomAdmin={nomAdmin} initialeAdmin={nomAdmin.charAt(0).toUpperCase()}
      darkMode={darkMode} surTheme={toggleTheme} surDeconnexion={deconnexion}
      entreprises={entreprises} entrepriseActive={entrepriseActive} surEntreprise={changerEntreprise}
    />}>
    <div className="ct-page">
      <header className="ct-entete">
        <div className="ct-entete-corps">
        <button
          type="button"
          className="ct-retour"
          onClick={() => navigate('/dashboard')}
          aria-label="Revenir au tableau de bord"
          title="Tableau de bord"
        >
          <ArrowLeft size={16} />
        </button>
        <DogonBlasonSvg size={48} />
        <div className="ct-titre-bloc">
          <span className="ct-eyebrow">La porte du plateau</span>
          <h1 className="ct-titre">
            Géopointage<span>.</span>
          </h1>
          <p className="ct-sous-titre">
            Les pointages géolocalisés du jour, et les zones où l’on a le droit de pointer.
          </p>
        </div>
        <div className="ct-entete-droite">
          <span className="ct-direct">
            <i aria-hidden="true" />
            En direct
          </span>
        </div>
        </div>
      </header>

      <main className="ct-coque">

        {/* ── Le seuil : l'entreprise et les autres écrans ── */}
        <section className="ct-seuil" aria-label="Entreprise">
          <div className="ct-seuil-entreprise">
            <span className="ct-seuil-libelle">Entreprise</span>
            <span className="ct-seuil-nom">{entrepriseAffichee}</span>
            <span className="ct-seuil-fait">
              <MapPin size={11} aria-hidden="true" />
              {stats.total} employé{stats.total > 1 ? 's' : ''} géolocalisé{stats.total > 1 ? 's' : ''}
            </span>
            {loading && <span className="ct-seuil-fait">Mise à jour…</span>}
          </div>

        </section>

        {avis && (
          <p className="ct-avis" role="status">
            <AlertTriangle size={13} aria-hidden="true" />
            {avis}
          </p>
        )}

        {/* ── Les registres de la journée ── */}
        <section className="ct-registres" aria-label="Les registres de la journée">
          {[
            { icone: Users, ton: 'bois', valeur: stats.total, libelle: 'Employés GPS' },
            { icone: CheckCircle2, ton: 'ok', valeur: stats.presents, libelle: 'Présents' },
            { icone: LogOut, ton: 'attente', valeur: stats.sortis, libelle: 'Sortis' },
            { icone: AlertTriangle, ton: 'alerte', valeur: stats.horsZone, libelle: 'Hors zone' },
            { icone: XCircle, ton: 'neutre', valeur: stats.nonVerifie, libelle: 'Non vérifié' },
          ].map(({ icone: Icone, ton, valeur, libelle }) => (
            <div key={libelle} className="ct-stele" data-ton={ton}>
              <span className="ct-stele-marque">
                <Icone size={18} aria-hidden="true" />
              </span>
              <span className="ct-stele-texte">
                <span className="ct-stele-nombre">{valeur}</span>
                <span className="ct-stele-libelle">{libelle}</span>
              </span>
            </div>
          ))}
        </section>

        {/* ── Les outils : la date, l'entreprise, l'employé, le statut ── */}
        <div className="ct-outils">
          <label className="ct-champ ct-champ-date">
            <span className="ct-etiquette">
              <Calendar size={11} aria-hidden="true" />
              Date
            </span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Choisir le jour observé"
            />
          </label>

          <label className="ct-champ ct-champ-select">
            <span className="ct-etiquette">
              <Users size={11} aria-hidden="true" />
              Employé
            </span>
            <select
              value={filterEmploye}
              onChange={(e) => setFilterEmploye(e.target.value)}
              aria-label="Choisir un employé"
            >
              <option value="tous">Tous les employés</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.first_name} {emp.last_name} ({emp.matricule})
                </option>
              ))}
            </select>
          </label>

          <div className="ct-champ ct-champ-statut">
            <span className="ct-etiquette">Statut</span>
            <div className="ct-cles" role="group" aria-label="Filtrer par statut de pointage">
              {CLES_STATUT.map(({ cle, libelle }) => (
                <button
                  key={cle}
                  type="button"
                  className="ct-cle"
                  aria-pressed={filterStatut === cle}
                  onClick={() => setFilterStatut(cle)}
                >
                  <i aria-hidden="true" />
                  {libelle}
                </button>
              ))}
            </div>
          </div>

          <div className="ct-boutons">
            <button
              type="button"
              className="ct-bouton-creux"
              onClick={loadData}
              title="Recharger les pointages du jour"
            >
              <RefreshCw size={14} aria-hidden="true" />
              Actualiser
            </button>
            <button type="button" className="ct-bouton" onClick={centrerSurMaPosition}>
              <Navigation size={14} aria-hidden="true" />
              Ma position
            </button>
          </div>
        </div>

        {/* ── L'atelier : le plateau et les employés ── */}
        <div className="ct-atelier">

          <div className="ct-colonne">
            <div className="ct-cadre">
              <div className="ct-cadre-tete">
                <h2 className="ct-cadre-titre">
                  <Activity size={12} aria-hidden="true" />
                  Localisation des pointages
                </h2>
                <span className="ct-cadre-note">
                  {pointagesGps} pointage{pointagesGps > 1 ? 's' : ''} GPS
                  {' · '}
                  {zones.length} zone{zones.length > 1 ? 's' : ''}
                </span>
              </div>

              <div className="ct-linteau" aria-hidden="true" />

              <div className="ct-carte-niche">
                <div ref={mapRef} className="ct-carte" />

                {loading && (
                  <div className="ct-voile ct-voile--charge">
                    <span className="ct-balayage" aria-hidden="true" />
                    <p>Chargement des pointages…</p>
                    <span className="ct-voile-note">La carte se met à jour.</span>
                  </div>
                )}

                {!loading && pointages.length === 0 && (
                  <div className="ct-voile ct-voile--vide">
                    <div className="ct-vide" role="status">
                      <span className="ct-vide-sceau" aria-hidden="true">
                        <MapPin size={20} />
                      </span>
                      <p className="ct-vide-titre">Aucun pointage GPS pour cette date.</p>
                      <p className="ct-vide-note">
                        Les pointages apparaîtront ici en temps réel.
                      </p>
                      <span className="ct-vide-chevrons" aria-hidden="true" />
                    </div>
                  </div>
                )}

                {/* LÉGENDE */}
                <div className="ct-legende" aria-label="Légende de la carte">
                  <h4 className="ct-legende-titre">
                    <MapPin size={11} aria-hidden="true" />
                    Légende
                  </h4>

                  <div className="ct-legende-corps">
                    <div className="ct-legende-groupe">
                      <p className="ct-legende-section">Sur le site</p>
                      <div className="ct-legende-ligne">
                        <span className="ct-point ct-point--plein" data-ton="ok" />
                        <span>Présent</span>
                      </div>
                      <div className="ct-legende-ligne">
                        <span className="ct-point ct-point--plein" data-ton="attente" />
                        <span>Sorti</span>
                      </div>
                      <div className="ct-legende-ligne">
                        <span className="ct-point" data-ton="alerte" />
                        <span>Hors zone</span>
                      </div>
                    </div>

                    <div className="ct-legende-groupe">
                      <p className="ct-legende-section">Zone GPS</p>
                      <div className="ct-legende-ligne">
                        <span className="ct-point ct-point--plein" data-ton="ok" />
                        <span>Non bloquante</span>
                      </div>
                      <div className="ct-legende-ligne">
                        <span className="ct-point ct-point--creux" data-ton="alerte" />
                        <span>Bloquante</span>
                      </div>
                    </div>

                    <div className="ct-legende-groupe">
                      <p className="ct-legende-section">Groupe</p>
                      <div className="ct-legende-ligne">
                        <span className="ct-pastille">12</span>
                        <span>Employés réunis</span>
                      </div>
                    </div>

                    <div className="ct-legende-groupe">
                      <p className="ct-legende-section">Votre position</p>
                      <div className="ct-legende-ligne">
                        <span className="ct-point" data-ton="moi" />
                        <span>Ma position</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ── La colonne des employés ── */}
          <aside className="ct-colonne">
            <div className="ct-liste">
              <div className="ct-liste-tete">
                <h3 className="ct-liste-titre">
                  <Users size={12} aria-hidden="true" />
                  Employés du jour
                </h3>
                <span className="ct-liste-compte">
                  {filteredEmployes.length} sur {stats.total}
                </span>
              </div>

              <label className="ct-recherche">
                <Search size={13} aria-hidden="true" />
                <input
                  type="search"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Chercher un nom ou un matricule"
                  aria-label="Chercher un employé dans la liste"
                />
              </label>

              {employesAffiches.length > 0 ? (
                <ul className="ct-planches">
                  {employesAffiches.map((data, idx) => {
                    const etat = etatDe(data.is_within_zone)
                    const estPresent = data.lastType === 'in'
                    return (
                      <li key={data.employee?.id || idx}>
                        <button
                          type="button"
                          className="ct-planche"
                          data-etat={etat}
                          onClick={() => setSelectedEmployeData(data)}
                          aria-label={`Voir la fiche de ${data.employee?.first_name || ''} ${data.employee?.last_name || ''}`}
                        >
                          <span className="ct-planche-avatar">
                            {data.employee?.photo_url ? (
                              <img src={data.employee.photo_url} alt="" />
                            ) : (
                              initialesDe(data.employee)
                            )}
                          </span>

                          <span className="ct-planche-infos">
                            <span className="ct-planche-nom">
                              <NomEmployeFiche employee={data.employee} surOuvrir={ouvrirFiche} />
                              {modaleFiche}
                            </span>
                            <span className="ct-planche-meta">
                              {data.employee?.matricule}
                              {' · '}
                              {data.pointages.length} pointage{data.pointages.length > 1 ? 's' : ''}
                              {data.geofence?.name && ` · ${data.geofence.name}`}
                            </span>
                          </span>

                          <span className="ct-planche-droite">
                            <span className="ct-grain" data-ton={estPresent ? 'ok' : 'attente'}>
                              {estPresent
                                ? <LogIn size={10} aria-hidden="true" />
                                : <LogOut size={10} aria-hidden="true" />}
                              {estPresent ? 'Présent' : 'Sorti'}
                            </span>
                            <span className="ct-planche-meta">
                              {formaterHeureLocale(data.lastTime)}
                            </span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <div className="ct-liste-vide">
                  <MapPin size={20} aria-hidden="true" />
                  <p>
                    {recherche.trim()
                      ? 'Aucun nom ne correspond à cette recherche.'
                      : pointages.length === 0
                        ? 'Aucun pointage GPS sur cette date.'
                        : 'Aucun employé ne correspond à ces filtres.'}
                  </p>
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* ── Les zones du site : tracées, éteintes, reprises ici ── */}
        <section className="ct-zones" aria-label="Les zones de pointage du site">
          <div className="ct-zones-tete">
            <div className="ct-zones-introduction">
              <h2 className="ct-zones-titre">
                <Layers size={16} aria-hidden="true" />
                Les zones du site
              </h2>
              <span className="ct-zones-note">
                {zonesGestion.length} zone{zonesGestion.length > 1 ? 's' : ''}
                {' · '}
                {zonesGestion.filter((zone) => zone.is_active).length} active{zonesGestion.filter((zone) => zone.is_active).length > 1 ? 's' : ''}
                {zonesGestion.some((zone) => zone.is_blocking)
                  ? ` · ${zonesGestion.filter((zone) => zone.is_blocking).length} bloquante${zonesGestion.filter((zone) => zone.is_blocking).length > 1 ? 's' : ''}`
                  : ''}
              </span>
            </div>
            <button
              type="button"
              className="ct-bouton"
              onClick={() => ouvrirFormulaireZone()}
              disabled={!entrepriseDesZones}
              title={entrepriseDesZones ? 'Tracer une nouvelle zone' : 'Choisissez une entreprise'}
            >
              <Plus size={14} aria-hidden="true" />
              Tracer une zone
            </button>
          </div>

          {avisZone && (
            <p className="ct-avis ct-avis--zone" data-ton={avisZone.ton} role="status">
              {avisZone.ton === 'ok'
                ? <CheckCircle2 size={13} aria-hidden="true" />
                : <AlertTriangle size={13} aria-hidden="true" />}
              {avisZone.texte}
            </p>
          )}

          {!entrepriseDesZones ? (
            <p className="ct-zones-vide">
              <MapPin size={16} aria-hidden="true" />
              <span>Choisissez une entreprise dans les outils : une zone lui appartient.</span>
            </p>
          ) : !zonesChargees ? (
            <p className="ct-zones-vide">
              <RefreshCw size={16} className="ct-tourne" aria-hidden="true" />
              <span>Chargement des zones…</span>
            </p>
          ) : zonesGestion.length === 0 ? (
            <div className="ct-zones-vide ct-zones-vide--vide">
              <MapPin size={18} aria-hidden="true" />
              <p>Aucune zone tracée pour cette entreprise.</p>
              <p className="ct-zones-vide-note">
                Une zone, c’est un centre, un rayon, et le choix de refuser — ou non —
                un pointage fait dehors.
              </p>
            </div>
          ) : (
            <ul className="ct-zones-liste">
              {zonesGestion.map((zone, index) => (
                <li
                  className="ct-zone"
                  key={zone.id}
                  data-active={zone.is_active ? 'oui' : 'non'}
                  data-mode={zone.is_blocking ? 'bloquante' : 'libre'}
                  data-occupee={zoneEnCoursDeSuppression === zone.id ? 'oui' : 'non'}
                >
                  <span className="ct-zone-numero">{String(index + 1).padStart(2, '0')}</span>

                  <span className="ct-zone-identite">
                    <span className="ct-zone-nom">{zone.name}</span>
                    <span className="ct-zone-meta">
                      <MapPin size={13} aria-hidden="true" />
                      {Number(zone.latitude).toFixed(5)}, {Number(zone.longitude).toFixed(5)}
                      {' · '}
                      rayon {zone.radius_meters} m
                    </span>
                  </span>

                  <span className="ct-zone-etats">
                    <span className="ct-grain" data-ton={zone.is_blocking ? 'alerte' : 'ok'}>
                      {zone.is_blocking
                        ? <Lock size={9} aria-hidden="true" />
                        : <Unlock size={9} aria-hidden="true" />}
                      {zone.is_blocking ? 'Bloquante' : 'Non bloquante'}
                    </span>
                    <span className="ct-grain" data-ton={zone.is_active ? 'ok' : 'neutre'}>
                      {zone.is_active ? 'Active' : 'Éteinte'}
                    </span>
                  </span>

                  <span className="ct-zone-actions">
                    <button
                      type="button"
                      className="ct-lien"
                      onClick={() => ouvrirFormulaireZone(zone)}
                      aria-label={`Modifier la zone ${zone.name}`}
                    >
                      <Edit2 size={12} aria-hidden="true" />
                      Modifier
                    </button>
                    <button
                      type="button"
                      className="ct-lien"
                      onClick={() => basculerZone(zone)}
                      aria-label={zone.is_active ? `Éteindre la zone ${zone.name}` : `Rallumer la zone ${zone.name}`}
                    >
                      {zone.is_active
                        ? <Lock size={12} aria-hidden="true" />
                        : <Unlock size={12} aria-hidden="true" />}
                      {zone.is_active ? 'Éteindre' : 'Rallumer'}
                    </button>
                    <button
                      type="button"
                      className="ct-lien ct-lien--danger"
                      onClick={() => demanderSuppressionZone(zone)}
                      aria-label={`Supprimer la zone ${zone.name}`}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                      Supprimer
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      {/* ── La fiche d'un employé ── */}
      {selectedEmployeData && (
        <div className="ct-fond" onClick={() => setSelectedEmployeData(null)}>
          <div
            className="ct-fiche"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ct-fiche-titre"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="ct-fiche-tete">
              <span className="ct-fiche-portrait" data-etat={etatDe(selectedEmployeData.is_within_zone)}>
                {selectedEmployeData.employee?.photo_url ? (
                  <img src={selectedEmployeData.employee.photo_url} alt="" />
                ) : (
                  initialesDe(selectedEmployeData.employee)
                )}
              </span>

              <div className="ct-fiche-titres">
                <h2 id="ct-fiche-titre">
                  {selectedEmployeData.employee?.first_name}{' '}
                  {selectedEmployeData.employee?.last_name}
                </h2>
                <p className="ct-fiche-matricule">
                  {selectedEmployeData.employee?.matricule}
                  {' · '}
                  dernier relevé à {formaterHeureLocale(selectedEmployeData.lastTime)}
                </p>
              </div>

              <button
                type="button"
                className="ct-fermer"
                onClick={() => setSelectedEmployeData(null)}
                aria-label="Fermer la fiche"
                autoFocus
              >
                <X size={16} />
              </button>
            </header>

            <div className="ct-fiche-corps">
              <div className="ct-fiche-sceaux">
                <span
                  className="ct-grain"
                  data-ton={selectedEmployeData.lastType === 'in' ? 'ok' : 'attente'}
                >
                  {selectedEmployeData.lastType === 'in' ? 'Présent' : 'Sorti'}
                </span>
                <span className="ct-grain" data-ton={etatDe(selectedEmployeData.is_within_zone)}>
                  {selectedEmployeData.is_within_zone === true ? 'Dans la zone'
                    : selectedEmployeData.is_within_zone === false ? 'Hors zone'
                    : 'Non vérifié'}
                </span>
              </div>

              <div className="ct-fiche-infos">
                <div className="ct-fiche-info ct-fiche-info--large">
                  <span className="ct-fiche-libelle">Position GPS</span>
                  <a
                    className="ct-gps"
                    href={`https://www.google.com/maps?q=${selectedEmployeData.location_lat},${selectedEmployeData.location_lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MapPin size={12} aria-hidden="true" />
                    {Number(selectedEmployeData.location_lat).toFixed(5)},{' '}
                    {Number(selectedEmployeData.location_lng).toFixed(5)}
                  </a>
                </div>

                {selectedEmployeData.distance_meters != null && (
                  <div className="ct-fiche-info">
                    <span className="ct-fiche-libelle">Distance à la zone</span>
                    <span className="ct-fiche-valeur">
                      {distanceLisible(selectedEmployeData.distance_meters)}
                    </span>
                  </div>
                )}

                {selectedEmployeData.geofence?.name && (
                  <div className="ct-fiche-info">
                    <span className="ct-fiche-libelle">Zone</span>
                    <span className="ct-fiche-valeur">{selectedEmployeData.geofence.name}</span>
                  </div>
                )}
              </div>

              <section className="ct-journee">
                <h3 className="ct-journee-titre">
                  <Calendar size={11} aria-hidden="true" />
                  Pointages du jour ({selectedEmployeData.pointages.length})
                </h3>

                <ol className="ct-pointages">
                  {selectedEmployeData.pointages.map((p, i) => (
                    <li className="ct-pointage" key={i}>
                      <span className="ct-heure">{formaterHeureLocale(p.check_time)}</span>
                      <span
                        className="ct-type"
                        data-type={p.check_type === 'in' ? 'in' : 'out'}
                      >
                        {p.check_type === 'in' ? 'IN' : 'OUT'}
                      </span>
                      <span
                        className="ct-pointage-etat"
                        data-ton={etatDe(p.is_within_zone)}
                      >
                        {p.is_within_zone === true ? 'Dans la zone'
                          : p.is_within_zone === false ? 'Hors zone'
                          : 'Non vérifié'}
                      </span>
                      {p.pointages_photos?.length > 0 && (
                        <span className="ct-photo" title="Photo du pointage">
                          <Camera size={11} aria-hidden="true" />
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* ── La zone : on la trace ici, sans quitter la page ── */}
      {formulaireZone && (
        <div
          className="ct-fond"
          onClick={fermerFormulaireZone}
        >
          <form
            className="ct-formulaire"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ct-zone-titre"
            onClick={(evenement) => evenement.stopPropagation()}
            onSubmit={enregistrerZone}
          >
            <header className="ct-formulaire-tete">
              <div className="ct-formulaire-titres">
                <p className="ct-eyebrow">Zones de pointage</p>
                <h2 className="ct-formulaire-titre" id="ct-zone-titre">
                  {formulaireZone.id ? 'Modifier la zone' : 'Tracer une zone'}
                </h2>
              </div>
              <button
                type="button"
                className="ct-fermer"
                onClick={fermerFormulaireZone}
                aria-label="Fermer la zone"
              >
                <X size={16} />
              </button>
            </header>

            <div className="ct-formulaire-corps">
              <label className="ct-champ ct-champ-large">
                <span className="ct-etiquette">Nom de la zone</span>
                <input
                  type="text"
                  value={formulaireZone.name}
                  onChange={(evenement) => poserCentreDeZone('name', evenement.target.value)}
                  placeholder="Siège, entrepôt, chantier…"
                  maxLength={80}
                  required
                />
              </label>

              <div className="ct-formulaire-outil">
                <button
                  type="button"
                  className="ct-bouton-creux"
                  onClick={obtenirPositionActuelle}
                  disabled={positionEnCours}
                >
                  {positionEnCours
                    ? <RefreshCw size={14} className="ct-tourne" aria-hidden="true" />
                    : <Navigation size={14} aria-hidden="true" />}
                  {positionEnCours ? 'Recherche de la position…' : 'Utiliser ma position actuelle'}
                </button>
                <span className="ct-formulaire-aide">
                  Ou cliquez sur la carte pour poser le centre.
                </span>
              </div>

              <CarteDeZone
                latitude={formulaireZone.latitude}
                longitude={formulaireZone.longitude}
                rayon={formulaireZone.radius_meters}
                bloquante={formulaireZone.is_blocking}
                onPointer={(latitude, longitude) => {
                  setFormulaireZone((zone) => ({
                    ...zone,
                    latitude: latitude.toFixed(6),
                    longitude: longitude.toFixed(6),
                  }))
                }}
              />

              <div className="ct-formulaire-duo">
                <label className="ct-champ">
                  <span className="ct-etiquette">Latitude</span>
                  <input
                    type="number"
                    step="0.000001"
                    value={formulaireZone.latitude}
                    onChange={(evenement) => poserCentreDeZone('latitude', evenement.target.value)}
                    required
                  />
                </label>
                <label className="ct-champ">
                  <span className="ct-etiquette">Longitude</span>
                  <input
                    type="number"
                    step="0.000001"
                    value={formulaireZone.longitude}
                    onChange={(evenement) => poserCentreDeZone('longitude', evenement.target.value)}
                    required
                  />
                </label>
              </div>

              <label className="ct-champ ct-champ-large ct-champ-curseur">
                <span className="ct-etiquette">Rayon · {formulaireZone.radius_meters} m</span>
                <input
                  type="range"
                  min="50"
                  max="5000"
                  step="50"
                  value={formulaireZone.radius_meters}
                  onChange={(evenement) => poserCentreDeZone('radius_meters', Number(evenement.target.value))}
                />
                <span className="ct-curseur-bornes">
                  <span>50 m</span>
                  <span>5 000 m</span>
                </span>
              </label>

              <div className="ct-formulaire-choix">
                <label className="ct-option">
                  <input
                    type="checkbox"
                    checked={formulaireZone.is_blocking}
                    onChange={(evenement) => poserCentreDeZone('is_blocking', evenement.target.checked)}
                  />
                  <span className="ct-option-texte">
                    <span className="ct-option-titre">Zone bloquante</span>
                    <span className="ct-option-note">Un pointage fait hors de ce cercle est refusé.</span>
                  </span>
                </label>
                <label className="ct-option">
                  <input
                    type="checkbox"
                    checked={formulaireZone.is_active}
                    onChange={(evenement) => poserCentreDeZone('is_active', evenement.target.checked)}
                  />
                  <span className="ct-option-texte">
                    <span className="ct-option-titre">Zone active</span>
                    <span className="ct-option-note">Éteinte, elle reste dans la liste mais n’est plus appliquée.</span>
                  </span>
                </label>
              </div>
            </div>

            <footer className="ct-formulaire-pied">
              <p className="ct-formulaire-aide">
                {formulaireZone.is_blocking
                  ? 'Bloquante : le pointage hors zone est refusé.'
                  : 'Non bloquante : le pointage hors zone est enregistré et signalé.'}
              </p>
              <button type="button" className="ct-bouton-creux" onClick={fermerFormulaireZone}>
                Annuler
              </button>
              <button type="submit" className="ct-bouton" disabled={enregistrementZone}>
                <Save size={14} aria-hidden="true" />
                {enregistrementZone
                  ? 'Enregistrement…'
                  : formulaireZone.id ? 'Enregistrer la zone' : 'Créer la zone'}
              </button>
            </footer>
          </form>
        </div>
      )}

      {/* ── La suppression d'une zone se demande une fois ── */}
      {zoneASupprimer && (
        <div className="ct-fond" onClick={() => setZoneASupprimer(null)}>
          <div
            className="ct-formulaire ct-formulaire--etroit"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ct-suppression-titre"
            onClick={(evenement) => evenement.stopPropagation()}
          >
            <header className="ct-formulaire-tete">
              <div className="ct-formulaire-titres">
                <p className="ct-eyebrow">Zones de pointage</p>
                <h2 className="ct-formulaire-titre" id="ct-suppression-titre">
                  Supprimer la zone « {zoneASupprimer.zone.name} »
                </h2>
              </div>
              <button
                type="button"
                className="ct-fermer"
                onClick={() => setZoneASupprimer(null)}
                aria-label="Fermer la confirmation"
              >
                <X size={16} />
              </button>
            </header>

            <div className="ct-formulaire-corps">
              <p className="ct-formulaire-texte">
                La zone disparaît de la carte et de cette liste. Cette action ne se défait pas.
              </p>
              {zoneASupprimer.nbPointages > 0 ? (
                <p className="ct-formulaire-texte ct-formulaire-texte--attention">
                  <AlertTriangle size={14} aria-hidden="true" />
                  {zoneASupprimer.nbPointages} pointage{zoneASupprimer.nbPointages > 1 ? 's sont' : ' est'} rattaché{zoneASupprimer.nbPointages > 1 ? 's' : ''} à cette zone.
                  Les pointages sont conservés : seule leur référence à la zone s’efface.
                </p>
              ) : (
                <p className="ct-formulaire-texte">Aucun pointage n’est rattaché à cette zone.</p>
              )}
            </div>

            <footer className="ct-formulaire-pied">
              <p className="ct-formulaire-aide" />
              <button type="button" className="ct-bouton-creux" onClick={() => setZoneASupprimer(null)}>
                Annuler
              </button>
              <button
                type="button"
                className="ct-bouton ct-bouton--danger"
                onClick={confirmerSuppressionZone}
                disabled={zoneEnCoursDeSuppression === zoneASupprimer.zone.id}
              >
                <Trash2 size={14} aria-hidden="true" />
                {zoneEnCoursDeSuppression === zoneASupprimer.zone.id ? 'Suppression…' : 'Supprimer la zone'}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
    </CoqueAdmin>
  )
}

// ═══════════════════════════════════════════════════════════
// 🗺️ LA CARTE DU FORMULAIRE — un cercle qu'on pose au doigt
//
// Elle vit dans la fenêtre de la zone et nulle part ailleurs :
// elle se crée à l'ouverture, se retire à la fermeture. Le clic
// pose le centre ; le rayon et le mode se dessinent en direct,
// avec les deux couleurs de zone du produit (vert libre, rouge
// bloquante).
// ═══════════════════════════════════════════════════════════

function CarteDeZone({ latitude, longitude, rayon, bloquante, onPointer }) {
  const support = useRef(null)
  const carteRef = useRef(null)
  const cercleRef = useRef(null)
  const marqueurRef = useRef(null)
  const pointerRef = useRef(onPointer)

  // le clic lit toujours la dernière version du rappel, sans
  // recréer la carte à chaque rendu
  useEffect(() => {
    pointerRef.current = onPointer
  }, [onPointer])

  useEffect(() => {
    if (!support.current || carteRef.current) return undefined

    const lat = Number(latitude)
    const lng = Number(longitude)
    const pose = latitude !== '' && longitude !== '' && Number.isFinite(lat) && Number.isFinite(lng)

    const carte = L.map(support.current, { scrollWheelZoom: true })
      .setView(pose ? [lat, lng] : [6.3654, 2.4183], pose ? 16 : 6)

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(carte)

    carte.on('click', (evenement) => {
      pointerRef.current?.(evenement.latlng.lat, evenement.latlng.lng)
    })

    carteRef.current = carte
    // La fenêtre s'ouvre dans la page : la taille du cadre n'est
    // connue qu'une fois posée, on redemande le calcul.
    setTimeout(() => carte.invalidateSize(), 120)

    return () => {
      carte.remove()
      carteRef.current = null
      cercleRef.current = null
      marqueurRef.current = null
    }
  }, [])

  useEffect(() => {
    const carte = carteRef.current
    if (!carte) return

    const lat = Number(latitude)
    const lng = Number(longitude)
    if (latitude === '' || longitude === '' || !Number.isFinite(lat) || !Number.isFinite(lng)) return

    const teinte = bloquante ? COULEUR_ZONE.bloquante : COULEUR_ZONE.libre

    if (cercleRef.current) cercleRef.current.remove()
    if (marqueurRef.current) marqueurRef.current.remove()

    cercleRef.current = L.circle([lat, lng], {
      color: teinte,
      fillColor: teinte,
      fillOpacity: 0.14,
      radius: Number(rayon) || 200,
      weight: 2,
      dashArray: bloquante ? '6, 4' : null,
    }).addTo(carte)

    marqueurRef.current = L.marker([lat, lng]).addTo(carte)
    carte.setView([lat, lng], Math.max(carte.getZoom(), 15))
  }, [latitude, longitude, rayon, bloquante])

  return (
    <div className="ct-formulaire-carte">
      <div ref={support} className="ct-carte-zone" />
      <p className="ct-formulaire-aide">
        Cliquez sur la carte : le centre de la zone se pose là.
      </p>
    </div>
  )
}
