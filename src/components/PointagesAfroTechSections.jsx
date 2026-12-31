import VoyantCloche from './VoyantCloche'
import { classesVoyant } from '../utils/voyantCloche'
import AssistantSearchSlot from './AssistantSearchSlot'
import PageCulturalBand from './PageCulturalBand'
import PlanningPayslipBadge from './PlanningPayslipBadge'
import RetirementAlertBadge from './RetirementAlertBadge'
import { useRetirementAlerts } from '../services/retirementAlerts'
import IgnoredExitNotice from './IgnoredExitNotice'
import { useEffect, useMemo, useRef, useState } from 'react'
import { brutEstime, secondesTravaillees } from '../services/estimationBrut'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  Coffee,
  Edit,
  ExternalLink,
  Lock,
  MapPin,
  MessageCircle,
  Moon,
  QrCode,
  ScanFace,
  Scale,
  Smartphone,
  Sun,
  Timer,
  UserCheck,
  X,
} from 'lucide-react'
import EnCheckBrandMark from './EnCheckBrandMark'
import EnCheckSearchTrigger from './EnCheckSearchTrigger'
import PhotoSignee from './PhotoSignee'
import {
  AdinkraWatermarkSvg,
  CulturalCalabashPauseSvg,
  CulturalPresenceSvg,
  CulturalShieldSvg,
  CulturalTimeDrumSvg,
} from './AfroCulturalSvg'
import {
  estPausePresumee,
  estPauseReelleEffectuee,
  estPointageEnRetard,
  estPresumeeValidee,
  estServiceDeNuit,
  formaterTempsPauseEnDirect,
  pausesVisiblesDansPointages,
} from '../services/pausesService'
import FeatureService from '../services/featureService'
import ModaleCalculJour from './ModaleCalculJour'
import ModaleDureePeriode from './ModaleDureePeriode'
import ControleReposHebdomadaire from './ControleReposHebdomadaire'
import ControleProtectionMineurs from './ControleProtectionMineurs'
import ControleTravailNuit from './ControleTravailNuit'
import { ageAuJour } from '../services/protectionMineurs'
import { estEstimationAStatuer } from '../services/seuilsPointage'
import { estSessionOuverteARegulariser } from '../utils/staleOpenAttendance'
import {
  formaterDureeComplete,
  formaterHeureLocale,
  formaterHeureLocaleShort,
  getHeuresMinutesLocales,
} from '../utils/timezoneUtils'
import '../pages/PointagesAfroTech.css'
import NomEmployeFiche from './NomEmployeFiche'

function lundiIso(dateStr) {
  const date = new Date(`${dateStr}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
  return date.toISOString().slice(0, 10)
}

const isLatePointage = (p) => estPointageEnRetard(p)
const isNightShiftPointage = (p) => estServiceDeNuit(p)

const formatMethodLabel = (method) => {
  const m = String(method || '').toLowerCase()
  if (m.includes('qr')) return 'QR Code'
  if (m.includes('face')) return 'Reco faciale'
  if (m.includes('poste')) return 'Poste kiosque'
  if (m.includes('pin') || m.includes('code')) return 'Code PIN'
  return 'Badge'
}

const getFirstPhotoUrl = (p) => {
  if (!p?.attendances?.length) return null
  for (const att of p.attendances) {
    const url = att?.pointages_photos?.[0]?.photo_url
    if (url) return url
  }
  return null
}

// Carte interactive Leaflet intégrée dans le tiroir d'inspection
function PointageInlineMap({ gps, attendances = [], employeeName = 'Employé' }) {
  const containerRef = useRef(null)
  const mapInstanceRef = useRef(null)

  const gpsPoints = useMemo(() => {
    const pts = (attendances || [])
      .filter((a) => a?.location_lat != null && a?.location_lng != null)
      .map((a) => ({
        id: a.id,
        lat: Number(a.location_lat),
        lng: Number(a.location_lng),
        type: String(a.check_type || '').toLowerCase() === 'out' ? 'Sortie' : 'Entrée',
        time: formaterHeureLocale(a.check_time),
        inZone: a.is_within_zone !== false,
        accuracy: a.gps_accuracy != null ? Math.round(Number(a.gps_accuracy)) : 20,
      }))
      .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng))

    if (!pts.length && gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng)) {
      pts.push({
        id: 'primary',
        lat: gps.lat,
        lng: gps.lng,
        type: 'Pointage',
        time: '',
        inZone: gps.isWithinZone !== false,
        accuracy: gps.accuracy || 20,
      })
    }
    return pts
  }, [attendances, gps])

  useEffect(() => {
    const el = containerRef.current
    if (!el || !gpsPoints.length) return undefined

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove()
      mapInstanceRef.current = null
    }
    if (el._leaflet_id) {
      el._leaflet_id = null
    }

    const first = gpsPoints[0]
    const map = L.map(el, {
      center: [first.lat, first.lng],
      zoom: 16,
      zoomControl: true,
      attributionControl: false,
    })
    mapInstanceRef.current = map

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map)

    const bounds = []
    gpsPoints.forEach((pt) => {
      const color = pt.inZone ? '#26734D' : '#C23B2B'
      L.circle([pt.lat, pt.lng], {
        radius: Math.max(12, Math.min(120, pt.accuracy || 20)),
        color,
        fillColor: color,
        fillOpacity: 0.14,
        weight: 1.5,
      }).addTo(map)

      const pinIcon = L.divIcon({
        className: 'pointages-leaflet-pin',
        html: `<div style="width:28px;height:28px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,0.35);display:grid;place-items:center;color:#fff;font-size:11px;font-weight:800;">📍</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      })

      const marker = L.marker([pt.lat, pt.lng], { icon: pinIcon }).addTo(map)
      marker.bindPopup(
        `<strong>${employeeName}</strong><br/>${pt.type}${pt.time ? ` · ${pt.time}` : ''}<br/><small>${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}</small>`
      )
      bounds.push([pt.lat, pt.lng])
    })

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [26, 26], maxZoom: 17 })
    }

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize()
    }, 180)

    return () => {
      window.clearTimeout(resizeTimer)
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
        mapInstanceRef.current = null
      }
    }
  }, [gpsPoints, employeeName])

  if (!gpsPoints.length) return null

  return (
    <div className="pointages-inline-map-wrap">
      <div
        ref={containerRef}
        className="pointages-inline-map-canvas"
        aria-label={`Carte géolocalisée de ${employeeName}`}
      />
    </div>
  )
}

export function PointagesCulturalHero({ voyant, formattedDate, companyName, displayPointage, displayMode = 'live', onBack, isCurrentDay = true, onOpenEmployeeFiche = null }) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15000)
    return () => window.clearInterval(timer)
  }, [])

  const employee = displayPointage?.employee
  const hasOpenSession = Boolean(displayPointage?.openSessionIn && !displayPointage?.lastOut)
  const possibleOpenStartRaw = hasOpenSession ? (displayPointage?.openSessionIn?.check_time || displayPointage?.firstIn?.check_time) : null
  const possibleOpenStartMs = possibleOpenStartRaw ? new Date(possibleOpenStartRaw).getTime() : null
  const possibleElapsedSeconds = Number.isFinite(possibleOpenStartMs) ? Math.max(0, Math.floor((nowMs - possibleOpenStartMs) / 1000)) : 0
  const isOpen = hasOpenSession && isCurrentDay && Number.isFinite(possibleOpenStartMs) && possibleElapsedSeconds <= 18 * 3600
  const hasUnclosedPastSession = hasOpenSession && !isOpen
  const latestOut = displayPointage?.lastOut?.check_time
  const openStartMs = isOpen ? possibleOpenStartMs : null
  const pausesInsideOpenSession = (displayPointage?.pauses || []).reduce((sum, pause) => {
    if (!pause.estReelleEffectuee || !openStartMs) return sum
    const pauseStart = new Date(pause.debutISO || pause.debut || '').getTime()
    if (!Number.isFinite(pauseStart)) return sum
    const pauseEnd = new Date(pause.finISO || pause.fin || nowMs).getTime()
    if (!Number.isFinite(pauseEnd)) return sum
    const overlap = Math.max(0, Math.min(nowMs, pauseEnd) - Math.max(openStartMs, pauseStart))
    return sum + Math.floor(overlap / 1000)
  }, 0)
  const workedSeconds = secondesTravaillees({ cumuleSecondes: displayPointage?.totalSecondes, debutSessionMs: openStartMs, maintenantMs: nowMs, pauseSecondes: pausesInsideOpenSession })
  const hourlyRate = Number(displayPointage?.hourlyRate)
  const estimate = hasUnclosedPastSession ? null : brutEstime(hourlyRate, workedSeconds)
  const amount = estimate == null ? null : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(estimate))
  const hourlyAmount = Number.isFinite(hourlyRate) && hourlyRate > 0 ? new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(hourlyRate)) : null
  const currencyLabel = ['XOF', 'XAF'].includes(displayPointage?.currency) ? 'FCFA' : displayPointage?.currency
  const initials = employee ? `${employee.first_name?.[0] || ''}${employee.last_name?.[0] || ''}`.toUpperCase() : ''
  const photo = employee?.photo_url || employee?.avatar_url || employee?.profile_photo_url
  const liveTime = `${Math.floor(workedSeconds / 3600)} h ${String(Math.floor((workedSeconds % 3600) / 60)).padStart(2, '0')}`
  const employeeStatus = hasUnclosedPastSession
    ? 'Sortie manquante · journée à régulariser'
    : isOpen
      ? `En activité · ${liveTime} travaillées`
      : latestOut
      ? `Dépointé à ${formaterHeureLocale(latestOut)} · ${liveTime} travaillées`
      : displayPointage?.firstIn
        ? `Pointé · ${liveTime} travaillées`
        : 'Aucun pointage aujourd’hui'
  const labelMode = displayMode === 'selected' ? 'Employé sélectionné' : displayMode === 'recent' ? 'Dernier pointage' : 'Journée en direct'
  const estimateUnavailableReason = hasUnclosedPastSession
    ? 'Sortie manquante : durée à vérifier avant estimation'
    : displayPointage?.estimateUnavailableReason || 'Base de calcul indisponible'

  return (
    <><header className={`pointages-cultural-hero ${classesVoyant(voyant)}`} aria-label="En-tête Pointages">
      <VoyantCloche {...voyant} />
      <div className="pointages-binder">
        <div className="pointages-binder-title">
          {onBack && (
            <button
              type="button"
              className="pointages-back-button"
              onClick={onBack}
              aria-label="Retour à la page précédente"
              title="Retour"
            >
              <ArrowLeft size={16} aria-hidden="true" />
            </button>
          )}
          <span className="pointages-binder-mark"><EnCheckSearchTrigger size={34} /></span>
          <div>
            <span className="pointages-binder-eyebrow">EN-CHECK{companyName ? ` · ${companyName}` : ''}</span>
            <h1>Pointages</h1>
            <p>Registre des présences</p>
          </div>
        </div>
        <div className="pointages-binder-meta">
          {companyName && <div><span>Entreprise</span><strong>{companyName}</strong></div>}
          <div><span>Date</span><strong>{formattedDate}</strong></div>
        </div>
        <aside className={`pointages-live-employee${employee ? ' is-active' : ''}`} aria-label="Journée en direct">
          <span className="pointages-live-label"><i aria-hidden="true" /> {labelMode}</span>
          {employee ? (
            <div className="pointages-live-content">
              {photo ? <img className="pointages-live-avatar" src={photo} alt="" /> : <span className="pointages-live-avatar is-initials" aria-hidden="true">{initials || <UserCheck size={17} />}</span>}
              <div className="pointages-live-person">
                <strong>
                  <NomEmployeFiche
                    employee={employee}
                    surOuvrir={onOpenEmployeeFiche && displayPointage ? () => onOpenEmployeeFiche(displayPointage) : null}
                  >
                    {`${employee.first_name} ${employee.last_name}`}
                  </NomEmployeFiche>
                </strong>
                <span>{employeeStatus}</span>
              </div>
              <div className="pointages-live-amount">
                <strong>{amount == null ? '—' : `${amount}${currencyLabel ? ` ${currencyLabel}` : ''}`}</strong>
                <span title={amount == null ? estimateUnavailableReason : undefined}>{amount == null ? estimateUnavailableReason : `brut estimé · ${hourlyAmount ? `≈ ${hourlyAmount}/h · ` : ''}aujourd’hui`}</span>
              </div>
            </div>
          ) : <span className="pointages-live-empty">Sélectionnez un employé pour voir sa journée et son estimation.</span>}
        </aside>
      </div>
    </header><AssistantSearchSlot /></>
  )
}

export function PointagesExecutiveKpis({
  stats = {},
  pointages = [],
  filterStatus = 'tous',
  selectedDateIsToday = true,
  moduleVisibility = {},
  onUpdateFilter,
}) {
  const total = Number(stats.total ?? pointages.length) || 0
  const presents = Number(stats.presents) || 0
  const absents = Number(stats.absents) || 0
  const conges = Number(stats.en_conge) || 0
  const conflits = Number(stats.conflits) || 0

  const lateCount = useMemo(
    () => pointages.filter((pointage) => isLatePointage(pointage)).length,
    [pointages]
  )
  const presumedCount = useMemo(
    () => pointages.filter((pointage) => pointage.lastOut && estEstimationAStatuer(pointage.lastOut)).length,
    [pointages]
  )
  const missingExitCount = useMemo(
    () => pointages.filter((pointage) => estSessionOuverteARegulariser(pointage, { jourCourant: selectedDateIsToday })).length,
    [pointages, selectedDateIsToday]
  )
  const [nowMs, setNowMs] = useState(() => Date.now())
  const pausesSummary = useMemo(() => {
    let totalCount = 0
    let activeCount = 0
    let unplannedCount = 0
    const activeItems = []
    for (const p of pointages) {
      for (const pa of p.pauses || []) {
        if (!estPauseReelleEffectuee(pa)) continue
        totalCount += 1
        if (pa.ouverte) {
          activeCount += 1
          activeItems.push({ pointage: p, pause: pa, employee: p.employee })
        }
        if (pa.estNonPlanifiee) unplannedCount += 1
      }
    }
    return { totalCount, activeCount, unplannedCount, activeItems, firstActivePause: activeItems[0]?.pause || null }
  }, [pointages])

  useEffect(() => {
    if (!pausesSummary.activeCount) return undefined
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [pausesSummary.activeCount])

  const proofRows = useMemo(() => {
    let pin = 0, qr = 0, gps = 0, face = 0, photo = 0, pauseCount = 0, unplanned = 0
    for (const p of pointages) {
      const method = String(p.firstIn?.method || '').toLowerCase()
      if (method.includes('qr')) qr += 1
      else if (method.includes('pin') || method.includes('code') || method.includes('poste')) pin += 1
      if (p.hasGPS) gps += 1
      if (p.hasFaceRecognition) face += 1
      if (p.hasPhoto) photo += 1
      const pauses = (p.pauses || []).filter(estPauseReelleEffectuee)
      pauseCount += pauses.length
      unplanned += pauses.filter((pause) => pause.estNonPlanifiee).length
    }
    return [
      ['Code PIN / Poste', pin, 'codePinPoste'], ['QR Code', qr, 'qr'],
      ['Géolocalisation', gps, 'gps'], ['Reconnaissance faciale', face, 'face'],
      ['Photos signées', photo, 'photo'], [`Pauses${unplanned ? ` · ${unplanned} hors planning` : ''}`, pauseCount, 'pauses'],
    ].filter(([, , key]) => key === 'pauses' || moduleVisibility[key] === true)
  }, [pointages, moduleVisibility])

  const scheduleBreakdown = useMemo(() => {
    let personal = 0
    let enterprise = 0
    let free = 0
    for (const p of pointages) {
      const mode = p.scheduleInfo?.mode
      if (mode === 'personal') personal += 1
      else if (mode === 'enterprise') enterprise += 1
      else free += 1
    }
    return { personal, enterprise, free }
  }, [pointages])

  const plannedCount = scheduleBreakdown.personal + scheduleBreakdown.enterprise
  const presenceRate = total > 0 ? Math.round((presents / total) * 100) : 0
  const punctualityRate = plannedCount > 0 ? Math.max(0, Math.round(((plannedCount - lateCount) / plannedCount) * 100)) : null
  const exceptionCount = missingExitCount + conflits + presumedCount
  const cards = [
    {
      id: 'presence',
      title: '1. Pointages du jour',
      value: `${presents} / ${total}`,
      badge: `${presenceRate}% présents`,
      subtitle: `${absents} absent${absents > 1 ? 's' : ''} · ${conges} en congé`,
      tone: 'good',
      active: filterStatus === 'present',
      onClick: () => onUpdateFilter && onUpdateFilter('status', filterStatus === 'present' ? 'tous' : 'present'),
      IconSvg: CulturalPresenceSvg,
    },
    {
      id: 'punctuality',
      title: '2. Plannings & retards',
      value: `${lateCount} retard${lateCount > 1 ? 's' : ''}`,
      badge: plannedCount > 0 ? `${lateCount} / ${plannedCount} planifiés` : 'Aucun planning actif',
      subtitle: `${scheduleBreakdown.personal} planning${scheduleBreakdown.personal > 1 ? 's' : ''} individuel${scheduleBreakdown.personal > 1 ? 's' : ''} · ${scheduleBreakdown.enterprise} d’entreprise · ${scheduleBreakdown.free} sans planning`,
      tone: 'amber',
      active: filterStatus === 'retard',
      onClick: () => onUpdateFilter && onUpdateFilter('status', filterStatus === 'retard' ? 'tous' : 'retard'),
      IconSvg: CulturalTimeDrumSvg,
      detail: punctualityRate == null ? 'Pas de planning à évaluer' : `${punctualityRate}% sans retard`,
    },
    {
      id: 'review',
      title: '3. À vérifier',
      value: `${exceptionCount} situation${exceptionCount === 1 ? '' : 's'}`,
      badge: exceptionCount === 0 ? 'Aucune anomalie à traiter' : 'Pointages à régulariser',
      subtitle: 'Sorties manquantes · conflits · sorties présumées',
      tone: exceptionCount > 0 ? 'danger' : 'copper',
      active: filterStatus === 'a_verifier',
      onClick: () => onUpdateFilter && onUpdateFilter('status', filterStatus === 'a_verifier' ? 'tous' : 'a_verifier'),
      IconSvg: CulturalShieldSvg,
      subFilters: [
        { id: 'sortie_manquante', label: `${missingExitCount} sortie${missingExitCount === 1 ? '' : 's'} manquante${missingExitCount === 1 ? '' : 's'}` },
        { id: 'conflit_absence_pointage', label: `${conflits} conflit${conflits === 1 ? '' : 's'}` },
        { id: 'sortie_presumee', label: `${presumedCount} sortie${presumedCount === 1 ? '' : 's'} présumée${presumedCount === 1 ? '' : 's'}` },
      ].map((item) => ({
        ...item,
        active: filterStatus === item.id,
        onClick: () => onUpdateFilter && onUpdateFilter('status', filterStatus === item.id ? 'tous' : item.id),
      })),
    },
  ]

  return (
    <>
      {pausesSummary.activeItems.length > 0 && (
        <section className="pauses-v2-live-banner" aria-label="Pauses réelles en cours en direct">
          <div className="pauses-v2-live-banner-left">
            <span className="pauses-v2-live-pulse-dot" />
            <strong style={{ fontSize: '0.88rem', color: 'var(--pv-text, var(--pt-text, #F7F2EB))' }}>
              {pausesSummary.activeItems.length === 1
                ? '1 collaborateur est actuellement en pause réelle :'
                : `${pausesSummary.activeItems.length} collaborateurs sont actuellement en pause réelle :`}
            </strong>
            {pausesSummary.activeItems.map(({ pause, employee }) => {
              const fullName = `${employee?.first_name || ''} ${employee?.last_name || ''}`.trim() || pause.employe || 'Employé'
              const matricule = employee?.matricule || pause.matricule || ''
              return (
                <span key={pause.id} className="pauses-v2-live-chip">
                  <Timer size={14} color="#f59e0b" />
                  <strong>{fullName}</strong>
                  {matricule && <span style={{ opacity: 0.72 }}>({matricule})</span>}
                  <span style={{ opacity: 0.8 }}>depuis {pause.debutHHMM || '--:--'}</span>
                  <span className="pauses-v2-live-timer-mono">
                    ⏱️ {formaterTempsPauseEnDirect(pause, nowMs)}
                  </span>
                </span>
              )
            })}
          </div>
          <button
            type="button"
            className="pauses-v2-Ghost-btn"
            onClick={() => onUpdateFilter && onUpdateFilter('status', filterStatus === 'pause_en_cours' ? 'tous' : 'pause_en_cours')}
          >
            {filterStatus === 'pause_en_cours' ? 'Voir toute l’équipe' : 'Filtrer les pauses en direct'}
          </button>
        </section>
      )}
      <section className="pointages-kpi-grid" aria-label="Indicateurs clés des pointages">
      {cards.map((card) => {
        const IconSvg = card.IconSvg
        return (
          <button
            type="button"
            key={card.id}
            className={`pointages-kpi-card is-${card.tone}${card.active ? ' is-active' : ''}`}
            onClick={card.onClick}
          >
            <AdinkraWatermarkSvg className="pointages-kpi-watermark" />
            <div className="pointages-kpi-top">
              <span className="pointages-kpi-title">{card.title}</span>
              <span className="pointages-kpi-icon">
                <IconSvg size={21} />
              </span>
            </div>

            <div className="pointages-kpi-main">
              <strong className="pointages-kpi-value">{card.value}</strong>
              <span className="pointages-kpi-badge">{card.badge}</span>
            </div>

            <span className="pointages-kpi-subtitle">{card.subtitle}</span>
            {card.detail && <span className="pointages-kpi-detail">{card.detail}</span>}

            {card.subFilters && (
              <div
                className="pointages-kpi-subfilters"
                onClick={(event) => event.stopPropagation()}
              >
                {card.subFilters.map((sf) => (
                  <span
                    key={sf.id}
                    role="button"
                    tabIndex={0}
                    className={`pointages-kpi-subfilter-chip${sf.active ? ' is-active' : ''}`}
                    onClick={sf.onClick}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        sf.onClick()
                      }
                    }}
                  >
                    {sf.label}
                  </span>
                ))}
              </div>
            )}
          </button>
        )
      })}
        <article className="pointages-kpi-card pointages-kpi-proof-card is-copper" aria-label="Preuves et pauses des modules actifs">
          <AdinkraWatermarkSvg className="pointages-kpi-watermark" />
          <div className="pointages-kpi-top">
            <span className="pointages-kpi-title">4. Preuves & pauses</span>
            <span className="pointages-kpi-icon"><CulturalCalabashPauseSvg size={20} /></span>
          </div>
          <span className="pointages-kpi-detail">Modules actifs de l’entreprise</span>
          <div className="pointages-kpi-proof-list">
            {proofRows.map(([label, count]) => (
              <div className="pointages-kpi-proof-row" key={label}><span>{label}</span><strong>{count}</strong></div>
            ))}
            {proofRows.length === 0 && <span className="pointages-kpi-subtitle">Aucun module de preuve actif</span>}
          </div>
        </article>
      </section>
    </>
  )
}

function smoothPath(points) {
  if (!points.length) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`
    const previous = points[index - 1]
    const before = points[index - 2] || previous
    const after = points[index + 1] || point
    const cp1x = previous.x + (point.x - before.x) / 6
    const cp1y = previous.y + (point.y - before.y) / 6
    const cp2x = point.x - (after.x - previous.x) / 6
    const cp2y = point.y - (after.y - previous.y) / 6
    return `${path} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${point.x} ${point.y}`
  }, '')
}

export function PointagesAnalyticsCharts({ pointages = [] }) {
  //  Heure actuellement parcourue dans le flux 24h (null = aucun filtre).
  //  Les données sont relues à chaque changement de `pointages` : le panneau
  //  de détail est donc toujours synchronisé avec la journée affichée.
  const [activeHour, setActiveHour] = useState(null)
  const hourlyBuckets = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, h) => h)
    const map = new Map(
      hours.map((h) => [
        h,
        {
          hour: h,
          label: `${String(h).padStart(2, '0')}h`,
          isNight: h < 6 || h >= 20,
          inCount: 0,
          outCount: 0,
          entrees: [],
          sorties: [],
        },
      ])
    )

    for (const p of pointages) {
      for (const att of p.attendances || []) {
        if (!att?.check_time) continue
        const hm = getHeuresMinutesLocales(att.check_time)
        const h = hm ? hm.heures : new Date(att.check_time).getHours()
        const clamped = Math.max(0, Math.min(23, h))
        const bucket = map.get(clamped)
        if (!bucket) continue
        const nom = `${p.employee?.first_name || ''} ${p.employee?.last_name || ''}`.trim() || 'Employé'
        const ligne = {
          employeId: p.employee?.id || null,
          nom,
          matricule: p.employee?.matricule || '',
          heure: formaterHeureLocale(att.check_time),
          methode: formatMethodLabel(att.method),
        }
        if (String(att.check_type || '').toLowerCase() === 'in') {
          bucket.inCount += 1
          bucket.entrees.push(ligne)
        } else {
          bucket.outCount += 1
          bucket.sorties.push(ligne)
        }
      }
    }

    return [...map.values()]
  }, [pointages])

  const activeBucket = useMemo(
    () => (activeHour === null ? null : hourlyBuckets.find((b) => b.hour === activeHour) || null),
    [activeHour, hourlyBuckets]
  )


  return (
    <section className="pointages-charts-grid" aria-label="Graphiques d’analyse 24h des pointages">
      <article className="pointages-chart-card">
        <div className="pointages-chart-header">
          <div>
            <h3>Flux 24h des Arrivées, Sorties & Gardes de nuit</h3>
            <p>Activité heure par heure sur les dernières 24h</p>
          </div>
          <div className="pointages-chart-legend">
            <span className="is-in">● Entrées</span>
            <span className="is-out">● Sorties</span>
            <span className="is-night">■ Gardes de nuit</span>
          </div>
        </div>

        <div className="pointages-hourly-chart">
          <svg viewBox="0 0 900 230" className="pointages-hourly-svg" role="img" aria-label="Courbes dynamiques des entrées et sorties sur 24 heures">
            {(() => {
              const left = 42
              const right = 872
              const top = 64
              const baseline = 184
              const hourWidth = (right - left) / 24
              const xForHour = (hour) => left + hour * hourWidth
              const maxCount = Math.max(2, ...hourlyBuckets.map((bucket) => Math.max(bucket.inCount, bucket.outCount)))
              const pointsFor = (key) => hourlyBuckets.map((bucket) => ({
                x: xForHour(bucket.hour + 0.5),
                y: baseline - (bucket[key] / maxCount) * (baseline - top),
              }))
              const entryPoints = pointsFor('inCount')
              const exitPoints = pointsFor('outCount')
              const activePoint = activeBucket
                ? { x: xForHour(activeBucket.hour + 0.5), y: baseline - (activeBucket.inCount / maxCount) * (baseline - top) }
                : null
              const activeEvent = activeBucket?.entrees[0]
              const annotation = activeEvent
                ? `${activeEvent.heure} · Arrivée`
                : activeBucket?.sorties[0]
                  ? `${activeBucket.sorties[0].heure} · Sortie`
                  : activeBucket
                    ? `${activeBucket.label} · ${activeBucket.inCount} entrée(s), ${activeBucket.outCount} sortie(s)`
                    : ''
              const annotationX = activePoint ? Math.max(115, Math.min(right - 115, activePoint.x)) : 0
              const annotationY = activePoint ? Math.max(38, activePoint.y - 26) : 0
              return <>
                <rect className="pointages-night-band" x={left} y="38" width={hourWidth * 6} height="148" rx="8" />
                <rect className="pointages-night-band" x={xForHour(20)} y="38" width={hourWidth * 4} height="148" rx="8" />
                <text className="pointages-night-label" x={left + hourWidth * 3} y="55" textAnchor="middle">Garde de nuit</text>
                <text className="pointages-night-label" x={xForHour(22)} y="55" textAnchor="middle">Garde de nuit</text>
                {[0, 0.5, 1].map((ratio) => {
                  const y = top + ratio * (baseline - top)
                  return <line key={ratio} x1={left} y1={y} x2={right} y2={y} className="pointages-chart-gridline" />
                })}
                <line x1={left} y1={baseline} x2={right} y2={baseline} className="pointages-chart-baseline" />
                <path d={smoothPath(entryPoints)} className="pointages-hourly-line is-in" />
                <path d={smoothPath(exitPoints)} className="pointages-hourly-line is-out" />
                {Array.from({ length: 13 }, (_, index) => index * 2).map((hour) => (
                  <g key={hour} className="pointages-hour-tick">
                    <line x1={xForHour(hour)} y1={baseline} x2={xForHour(hour)} y2={baseline + 5} />
                    <text x={xForHour(hour)} y={baseline + 24} textAnchor={hour === 0 ? 'start' : hour === 24 ? 'end' : 'middle'}>{String(hour).padStart(2, '0')}h</text>
                  </g>
                ))}
                {hourlyBuckets.map((bucket) => {
                  const x = xForHour(bucket.hour + 0.5)
                  const isActive = activeHour === bucket.hour
                  return <g
                    key={bucket.hour}
                    className={`pointages-hourly-slot${isActive ? ' is-active' : ''}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${bucket.label} : ${bucket.inCount} entrée(s), ${bucket.outCount} sortie(s)`}
                    onMouseEnter={() => setActiveHour(bucket.hour)}
                    onClick={() => setActiveHour(isActive ? null : bucket.hour)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setActiveHour(isActive ? null : bucket.hour) }
                      else if (event.key === 'ArrowRight') { event.preventDefault(); setActiveHour((previous) => (previous === null ? 0 : (previous + 1) % 24)) }
                      else if (event.key === 'ArrowLeft') { event.preventDefault(); setActiveHour((previous) => (previous === null ? 23 : (previous + 23) % 24)) }
                      else if (event.key === 'Escape') setActiveHour(null)
                    }}
                  >
                    <rect className="pointages-hourly-hit" x={xForHour(bucket.hour)} y="38" width={hourWidth} height="150" />
                    {bucket.inCount > 0 && <circle cx={x} cy={baseline - (bucket.inCount / maxCount) * (baseline - top)} r={isActive ? 5 : 3.5} className="pointages-hourly-point is-in" />}
                    {bucket.outCount > 0 && <circle cx={x} cy={baseline - (bucket.outCount / maxCount) * (baseline - top)} r={isActive ? 5 : 3.5} className="pointages-hourly-point is-out" />}
                  </g>
                })}
                {activePoint && <g className="pointages-chart-annotation" aria-hidden="true">
                  <line x1={activePoint.x} y1={annotationY + 6} x2={activePoint.x} y2={activePoint.y - 8} />
                  <circle cx={activePoint.x} cy={activePoint.y} r="5" />
                  <text x={annotationX} y={annotationY} textAnchor="middle">{annotation}</text>
                </g>}
              </>
            })()}
          </svg>

          {activeBucket ? (
            <div className="pointages-hourly-detail" role="status" aria-live="polite">
              <div className="pointages-hourly-detail-head">
                <strong>
                  {activeBucket.label}
                  {activeBucket.isNight ? ' · 🌙 Nuit' : ''}
                </strong>
                <span>
                  {activeBucket.entrees.length} entrée
                  {activeBucket.entrees.length > 1 ? 's' : ''} ·{' '}
                  {activeBucket.sorties.length} sortie
                  {activeBucket.sorties.length > 1 ? 's' : ''}
                </span>
                <button
                  type="button"
                  className="pointages-hourly-detail-close"
                  onClick={() => setActiveHour(null)}
                >
                  Fermer
                </button>
              </div>

              {activeBucket.entrees.length === 0 && activeBucket.sorties.length === 0 ? (
                <p className="pointages-hourly-detail-empty">
                  Aucun badge enregistré entre {activeBucket.label} et{' '}
                  {`${String((activeBucket.hour + 1) % 24).padStart(2, '0')}h`}.
                </p>
              ) : (
                <ul className="pointages-hourly-detail-list">
                  {activeBucket.entrees.map((ligne, i) => (
                    <li key={`in-${i}`} className="is-in-row">
                      <span className="pointages-hourly-dot is-in" aria-hidden="true" />
                      <strong>{ligne.nom}</strong>
                      {ligne.matricule ? <em>{ligne.matricule}</em> : null}
                      <span className="pointages-hourly-time">{ligne.heure}</span>
                      <span className="pointages-hourly-method">Entrée · {ligne.methode}</span>
                    </li>
                  ))}
                  {activeBucket.sorties.map((ligne, i) => (
                    <li key={`out-${i}`} className="is-out-row">
                      <span className="pointages-hourly-dot is-out" aria-hidden="true" />
                      <strong>{ligne.nom}</strong>
                      {ligne.matricule ? <em>{ligne.matricule}</em> : null}
                      <span className="pointages-hourly-time">{ligne.heure}</span>
                      <span className="pointages-hourly-method">Sortie · {ligne.methode}</span>
                    </li>
                  ))}
                </ul>
              )}

              <p className="pointages-hourly-detail-hint">
                Cliquez une heure du graphique pour l’ouvrir · ← → pour parcourir · Échap pour quitter.
              </p>
            </div>
          ) : (
            <p className="pointages-hourly-detail-hint is-idle">
              Cliquez sur une heure du graphique (ou utilisez ← →) pour lire qui a badgé, à quelle heure et par quel canal.
            </p>
          )}
        </div>
      </article>


    </section>
  )
}

export function PointagesLivePulseRibbon({
  pointages = [],
  selectedDate,
  selectedEmployeeId,
  onSelectPointage,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  const hasAnyOpenPause = useMemo(
    () => pointages.some((p) => (p.pauses || []).some((pa) => pa.ouverte && estPauseReelleEffectuee(pa))),
    [pointages]
  )

  useEffect(() => {
    if (!hasAnyOpenPause) return undefined
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [hasAnyOpenPause])

  if (!pointages.length) return null

  return (
    <section className="pointages-live-pulse" aria-label="Live Pulse de l’équipe">
      <div className="pointages-live-pulse-header">
        <span className="pointages-live-pulse-title">
          <span className="pointages-live-pulse-dot" />
          Live Pulse · Équipe du jour ({pointages.length})
        </span>
        <div className="pointages-live-pulse-legend">
          <span style={{ color: 'var(--pt-good)' }}>● À l’heure / Présent</span>
          <span style={{ color: 'var(--pt-amber)' }}>● En retard / En pause</span>
          <span style={{ color: '#38BDF8' }}>● Garde de nuit</span>
          <span>● Absent / Congé</span>
        </div>
      </div>

      <div className="pointages-live-pulse-track">
        {pointages.map((p) => {
          const late = isLatePointage(p)
          const night = isNightShiftPointage(p, selectedDate)
          const openRealPause = (p.pauses || []).find((pa) => pa.ouverte && estPauseReelleEffectuee(pa))
          const hasOpenPause = Boolean(openRealPause) || (p.pauses || []).some((pa) => pa.ouverte)
          const isPresent = p.status === 'present' || p.status === 'conflit_absence_pointage'
          const ringColor = hasOpenPause
            ? '#F59E0B'
            : night
              ? '#38BDF8'
              : isPresent
                ? (late ? 'var(--pt-amber)' : 'var(--pt-good)')
                : p.status === 'en_conge'
                  ? '#8B5CF6'
                  : 'rgba(125, 106, 88, 0.35)'
          const stateLabel = openRealPause
            ? `☕ ${formaterTempsPauseEnDirect(openRealPause, nowMs)}`
            : hasOpenPause
              ? '☕ En pause'
              : night
                ? '🌙 Nuit'
                : isPresent
                  ? (late ? 'Retard' : 'Présent')
                  : p.status === 'en_conge'
                    ? 'Congé'
                    : 'Absent'
          const initials = `${p.employee?.first_name?.[0] || ''}${p.employee?.last_name?.[0] || ''}` || 'EC'

          return (
            <button
              type="button"
              key={p.employee?.id}
              className={`pointages-pulse-avatar-btn${selectedEmployeeId === p.employee?.id ? ' is-selected' : ''}`}
              onClick={() => onSelectPointage(p)}
              title={`${p.employee?.first_name || ''} ${p.employee?.last_name || ''} · ${stateLabel}${openRealPause ? ` (depuis ${openRealPause.debutHHMM})` : ''}`}
            >
              <span className="pointages-pulse-ring" style={{ '--ring-color': ringColor }}>
                <span className="pointages-pulse-photo">
                  {p.employee?.photo_url ? (
                    <img src={p.employee.photo_url} alt="" />
                  ) : (
                    initials
                  )}
                </span>
              </span>
              <span className="pointages-pulse-name">{p.employee?.first_name || 'Employé'}</span>
              <span className="pointages-pulse-state" style={{ color: ringColor }}>
                {late && <Timer size={12} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 3 }} />}
                {stateLabel}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function PointagesPassportGrid({
  pointages = [],
  selectedDate,
  selectedEmployeeId,
  hasOvertimeFeature = false,
  onSelectPointage,
  onOpenEmployeeFiche,
  onExamineEstimation,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [explicationDuree, setExplicationDuree] = useState(null)
  const { alertesRetraite } = useRetirementAlerts(pointages.map(p => p.employee).filter(Boolean))

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  if (!pointages.length) return null

  return (
    <section className="pointages-passport-section" aria-label="Passeport de Présence">
      <div className="pointages-passport-grid">
        {pointages.map((p) => {
          const late = isLatePointage(p)
          const night = isNightShiftPointage(p, selectedDate)
          const isPresent = p.status === 'present' || p.status === 'conflit_absence_pointage'
          const sched = p.scheduleInfo || { mode: 'none', label: 'Planning non disponible dans En-Check' }
          const hasScheduleBounds = sched.mode !== 'none' && sched.startTime && sched.endTime
          const needsEstimation = Boolean(p.lastOut && estEstimationAStatuer(p.lastOut))
          const isValidatedEstimation = Boolean(p.lastOut?.is_auto_closed && p.lastOut?.estimation_validee_le && !needsEstimation)
          const isRealExit = Boolean(p.lastOut?.check_time && !p.lastOut.is_auto_closed)

          const entryLabel = p.firstIn?.check_time ? formaterHeureLocale(p.firstIn.check_time) : null
          const entryMethodLabel = p.firstIn ? formatMethodLabel(p.firstIn.method) : null
          const exitLabel = p.lastOut?.check_time ? formaterHeureLocale(p.lastOut.check_time) : null
          const exitMethodLabel = isRealExit ? formatMethodLabel(p.lastOut.method || p.firstIn?.method) : null

          const lundiSelectionne = lundiIso(selectedDate)
          const estMineurDateSelectionnee = ageAuJour(p.employee?.date_of_birth, selectedDate) != null && ageAuJour(p.employee?.date_of_birth, selectedDate) < 18
          const semainePeriode = p.dureePeriode?.semaines?.find((semaine) => semaine.lundi === lundiSelectionne)
          const alerteHebdomadaire = p.dureePeriode?.complet && semainePeriode?.depassementPlafondSecondes > 0
          const alerteAnnuelle = p.dureePeriode?.complet
            && (p.dureePeriode?.approcheContingent || p.dureePeriode?.depassementContingentHeures > 0)
          const reposSemaine = !estMineurDateSelectionnee && (p.dureePeriode?.reposHebdomadaire?.find((periode) => periode.lundi === lundiSelectionne)
            || (hasOvertimeFeature && p.employee?.enterprises?.country_code === 'BJ' && !p.dureePeriode ? (() => {
              const dimanche = new Date(`${lundiSelectionne}T12:00:00Z`)
              dimanche.setUTCDate(dimanche.getUTCDate() + 6)
              return { lundi: lundiSelectionne, dimanche: dimanche.toISOString().slice(0, 10), etat: 'controle_incomplet', alerte: true }
            })() : null))
          const progressPct = isPresent
            ? Math.max(16, Math.min(100, Math.round(((p.totalSecondes || 14400) / (8 * 3600)) * 100)))
            : p.status === 'nuit_rattachee'
              ? 100
              : 0

          //  Pauses réelles + pauses présumées VALIDÉES par un humain : une
          //  pause validée ne disparaît pas de l'écran, elle est seulement
          //  étiquetée (jamais comptée comme réelle).
          const pausesList = pausesVisiblesDansPointages(p.pauses)
          const pausesReelles = (p.pauses || []).filter((pa) => estPauseReelleEffectuee(pa))
          const activePause = pausesReelles.find((pa) => pa.ouverte)
          const presumedValidees = pausesList.filter((pa) => estPresumeeValidee(pa)).length
          const hasUnplannedPause = pausesList.some((pa) => pa.estNonPlanifiee)
          const totalPauseMin = pausesList.reduce((acc, pa) => acc + (Number(pa.dureeMinutes) || 0), 0)
          const initials = `${p.employee?.first_name?.[0] || ''}${p.employee?.last_name?.[0] || ''}` || 'EC'

          return (
            <article
              key={p.employee?.id}
              className={`pointages-passport-card${selectedEmployeeId === p.employee?.id ? ' is-selected' : ''}`}
              onClick={() => onSelectPointage(p)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelectPointage(p)
                }
              }}
            >
              <div className="pointages-passport-top">
                <div className="pointages-passport-avatar">
                  {p.employee?.photo_url ? (
                    <img src={p.employee.photo_url} alt="" />
                  ) : (
                    initials
                  )}
                </div>
                <div className="pointages-passport-identity">
                  <strong>
                    <NomEmployeFiche
                      employee={p.employee}
                      surOuvrir={onOpenEmployeeFiche ? () => onOpenEmployeeFiche(p) : null}
                    >
                      {`${p.employee?.first_name || ''} ${p.employee?.last_name || ''}`.trim()}
                    </NomEmployeFiche>
                  </strong>
                  <span>{p.employee?.matricule}{p.employee?.position ? ` · ${p.employee.position}` : ' · Équipe'}</span>
                </div>
                <div className="pointages-duration-explain" onClick={(event) => event.stopPropagation()}>
                  <button type="button" aria-label="Expliquer le calcul de la durée travaillée" title="Calcul de la durée"
                    onClick={() => setExplicationDuree({ employeeId: p.employee?.id, vue: 'calcul', p })}>
                    <CalendarClock size={17} strokeWidth={2.3} />
                  </button>
                  <button type="button" aria-label="Expliquer la règle juridique sur la durée travaillée" title="Règle juridique"
                    onClick={() => setExplicationDuree({ employeeId: p.employee?.id, vue: 'droit', p })}>
                    <Scale size={14} />
                  </button>
                </div>
                {onOpenEmployeeFiche && (
                  <button
                    type="button"
                    className="pointages-card-fiche-btn"
                    onClick={(event) => {
                      event.stopPropagation()
                      onOpenEmployeeFiche(p)
                    }}
                    title="Ouvrir la fiche de l’employé sans quitter Pointages"
                  >
                    <UserCheck size={12} />
                    <span>Fiche</span>
                  </button>
                )}
              </div>

              <PlanningPayslipBadge entries={p.payslipEntries || []}/>
              <div className="pointages-schedule-tag-row">
                <span className={`pointages-schedule-tag is-${sched.mode}`}>
                  <Calendar size={11} />
                  <span>
                    {sched.label}
                    {hasScheduleBounds ? ` (${sched.startTime} – ${sched.endTime})` : ''}
                  </span>
                </span>
                {night && (
                  <span className="pointages-schedule-tag is-night">
                    <Moon size={11} />
                    <span>Service de nuit</span>
                  </span>
                )}
              </div>

              {/* DISTINCTION EXPLICITE : ENTRÉE BADGÉE vs SORTIE BADGÉE / PRÉSUMÉE À CONFIRMER / PRÉSUMÉE VALIDÉE */}
              <IgnoredExitNotice exits={p.sortiesNonRetenues} />
              <div className="pointages-passport-timeline">
                {isPresent ? (
                  <div className="pointages-explicit-hours">
                    <div className="pointages-explicit-hour-row is-entry">
                      <span className="pointages-explicit-hour-kind">Entrée badgée</span>
                      <strong className="pointages-explicit-hour-val">
                        {entryLabel} · <small>{entryMethodLabel}</small>
                      </strong>
                    </div>

                    {needsEstimation ? (
                      <div className="pointages-explicit-hour-row is-presumed-pending">
                        <span className="pointages-explicit-hour-kind">⏳ Sortie présumée — à confirmer</span>
                        <strong className="pointages-explicit-hour-val">
                          {exitLabel} · <small>À confirmer</small>
                        </strong>
                      </div>
                    ) : isValidatedEstimation ? (
                      <div className="pointages-explicit-hour-row is-presumed-validated">
                        <span className="pointages-explicit-hour-kind">✓ Sortie présumée validée</span>
                        <strong className="pointages-explicit-hour-val">
                          {exitLabel} · <small>Origine présumée</small>
                        </strong>
                      </div>
                    ) : isRealExit ? (
                      <div className="pointages-explicit-hour-row is-real-exit">
                        <span className="pointages-explicit-hour-kind">Sortie badgée</span>
                        <strong className="pointages-explicit-hour-val">
                          {exitLabel} · <small>{exitMethodLabel}</small>
                        </strong>
                      </div>
                    ) : (
                      <div className="pointages-explicit-hour-row is-open-shift">
                        <span className="pointages-explicit-hour-kind">Sortie</span>
                        <strong className="pointages-explicit-hour-val">Session non clôturée (sortie à vérifier)</strong>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="pointages-passport-timeline-top">
                    <span>{p.status === 'nuit_rattachee' ? '🌙 Fin de garde J-1' : 'Sans entrée'}</span>
                    <span>
                      {p.status === 'en_conge'
                        ? 'En congé'
                        : p.status === 'nuit_rattachee'
                          ? `Sortie badgée à ${formaterHeureLocale(p.nuitRattachee?.heure || p.nuitRattachee?.sortie)}`
                          : '—'}
                    </span>
                  </div>
                )}

                <div className={`pointages-passport-bar${late ? ' is-late' : ''}${night ? ' is-night' : ''}`} style={{ marginTop: 8 }}>
                  <span style={{ width: `${progressPct}%` }} />
                </div>

                <div className="pointages-passport-timeline-bottom">
                  {needsEstimation ? (
                    <span className="pointages-unpaid-presumed-note">
                      Durée présumée non payée avant validation ({formaterDureeComplete(p.totalSecondesPresumes || 0)})
                    </span>
                  ) : (
                    <>
                      <span>
                        {p.totalSecondes > 0 ? `Durée : ${formaterDureeComplete(p.totalSecondes)}` : 'Durée : —'}
                      </span>
                      <span>
                        {hasScheduleBounds ? `Prévu ${sched.startTime}–${sched.endTime}` : 'Sans créneau En-Check'}
                      </span>
                      {p.overtimeData?.depassementPlafond && (
                        <button type="button" className="pointages-duration-alert" onClick={(event) => {
                          event.stopPropagation()
                          setExplicationDuree({ employeeId: p.employee?.id, vue: 'droit', p })
                        }}>
                          <AlertTriangle size={12} /> Dépassement journalier · expliquer
                        </button>
                      )}
                      {alerteHebdomadaire && (
                        <button type="button" className="pointages-duration-alert" onClick={(event) => {
                          event.stopPropagation()
                          setExplicationDuree({ employeeId: p.employee?.id, vue: 'calcul', p, periode: { type: 'semaine', lundi: lundiSelectionne } })
                        }}>
                          <AlertTriangle size={12} /> Semaine au-delà du plafond · expliquer
                        </button>
                      )}
                      {alerteAnnuelle && (
                        <button type="button" className="pointages-duration-alert is-year" onClick={(event) => {
                          event.stopPropagation()
                          setExplicationDuree({ employeeId: p.employee?.id, vue: 'calcul', p, periode: { type: 'annee', annee: selectedDate.slice(0, 4) } })
                        }}>
                          <Clock size={12} /> {p.dureePeriode?.depassementContingentHeures > 0 ? 'Contingent annuel estimé dépassé' : 'Contingent annuel proche (90 %)'} · <Scale size={12} /> vérifier
                        </button>
                      )}
                      {!estMineurDateSelectionnee && (
                        <ControleTravailNuit employe={p.employee} date={selectedDate} analyse={p.travailNuit} ferie={p.isHolidayToday} />
                      )}
                      {estMineurDateSelectionnee && (
                        <ControleProtectionMineurs
                          employe={p.employee}
                          date={selectedDate}
                          analyse={p.protectionMineurs}
                          className="pointages-duration-alert is-year"
                        />
                      )}
                      {(reposSemaine?.alerte || p.dureePeriode?.reposQuotidien?.alerte) && (
                        <ControleReposHebdomadaire
                          employe={p.employee}
                          periode={reposSemaine}
                          reposQuotidien={p.dureePeriode?.reposQuotidien}
                          entreprise={p.employee?.enterprises}
                          entrepriseId={p.employee?.enterprise_id}
                          className="pointages-duration-alert is-year"
                        />
                      )}
                      {hasOvertimeFeature && p.overtimeData?.hasOvertime && (
                        <span
                          className="pointages-passport-overtime"
                          title={
                            p.overtimeData.overtimeMajorSeconds > 0
                              ? `Total ${FeatureService.formatOvertimeDisplay(p.overtimeData.totalOvertimeSeconds)} · Normal ${FeatureService.formatOvertimeDisplay(p.overtimeData.overtimeSeconds)} (${p.overtimeData.rateApplied}%) · Majoré ${FeatureService.formatOvertimeDisplay(p.overtimeData.overtimeMajorSeconds)} (${p.overtimeData.rateMajorApplied}%)`
                              : `Heures supplémentaires : ${FeatureService.formatOvertimeDisplay(p.overtimeData.totalOvertimeSeconds)} au taux de ${p.overtimeData.rateApplied}%`
                          }
                        >
                          <span className="pointages-passport-overtime-total">
                            <Timer size={11} />
                            <span>
                              HS {FeatureService.formatOvertimeDisplay(p.overtimeData.totalOvertimeSeconds)}
                            </span>
                          </span>
                          <span className="pointages-passport-overtime-parts">
                            <em className="pointages-passport-overtime-rate">
                              Normal {FeatureService.formatOvertimeDisplay(p.overtimeData.overtimeSeconds)}
                              {' · '}
                              {p.overtimeData.rateApplied}%
                            </em>
                            {p.overtimeData.overtimeMajorSeconds > 0 && (
                              <em className="pointages-passport-overtime-rate is-major">
                                Majoré {FeatureService.formatOvertimeDisplay(p.overtimeData.overtimeMajorSeconds)}
                                {' · '}
                                {p.overtimeData.rateMajorApplied}%
                              </em>
                            )}
                          </span>
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>

              {explicationDuree?.employeeId === p.employee?.id && (explicationDuree.periode
                ? <ModaleDureePeriode pointage={p} periode={explicationDuree.periode} vue={explicationDuree.vue} surFermer={() => setExplicationDuree(null)} />
                : <ModaleCalculJour
                    jour={{ dateStr: selectedDate, totalSecondes: p.totalSecondes, openSessionIn: p.openSessionIn, scheduleInfo: p.scheduleInfo, overtime: {
                      ...(p.overtimeData || {}),
                      depassementPlafond: p.overtimeData?.depassementPlafond,
                    } }}
                    pays={p.employee?.enterprises?.country_code || null}
                    vue={explicationDuree.vue}
                    surFermer={() => setExplicationDuree(null)}
                  />
              )}

              {/* Pauses effectuées (planifiées ou non planifiées) + chronomètre temps réel */}
              {pausesList.length > 0 && (
                <div className={`pointages-pause-inline${activePause ? ' is-live' : ''}`}>
                  <CulturalCalabashPauseSvg size={14} />
                  <span>
                    {activePause ? (
                      <>
                        <strong>⏱️ En pause en direct : {formaterTempsPauseEnDirect(activePause, nowMs)}</strong>
                        {` (depuis ${activePause.debutHHMM})`}
                      </>
                    ) : (
                      <>
                        {pausesList.length} pause{pausesList.length > 1 ? 's' : ''} ({totalPauseMin} min) ·{' '}
                        {pausesList[0].debutHHMM}
                        {pausesList[0].finHHMM ? ` → ${pausesList[0].finHHMM}` : ''}
                      </>
                    )}
                    {hasUnplannedPause && (
                      <em className="pointages-unplanned-pill">Hors planning</em>
                    )}
                    {presumedValidees > 0 && (
                      <em className="pointages-unplanned-pill is-presumed-validated">
                        dont {presumedValidees} présumée{presumedValidees > 1 ? 's' : ''} validée
                        {presumedValidees > 1 ? 's' : ''}
                      </em>
                    )}
                  </span>
                </div>
              )}

              {/* Pause(s) SUPPRIMÉE(S) — ce qui a été retiré ne disparaît pas en silence */}
              {(p.pausesSupprimees || []).length > 0 && (
                <div
                  className="pointages-pause-supprimee"
                  title={`Pause supprimée — ${(p.pausesSupprimees || [])
                    .map((l) =>
                      [
                        `de ${l.debut ? formaterHeureLocaleShort(l.debut) : '--:--'}`,
                        `à ${l.fin ? formaterHeureLocaleShort(l.fin) : 'en cours'}`,
                        l.source === 'presumee' ? 'présumée' : 'réelle',
                      ].join(' · '),
                    )
                    .join(' | ')}`}
                >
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

              {isPresent ? (
                <div className="pointages-passport-badges">
                  {p.hasPhoto && (
                    <span className="pointages-proof-chip is-verified">
                      <Camera size={12} /> Photo vérifiée
                    </span>
                  )}
                  {p.hasGPS && (
                    <span className="pointages-proof-chip is-verified is-geo">
                      <MapPin size={12} />
                      GPS{p.gpsDetails?.distanceMeters != null ? ` · ${p.gpsDetails.distanceMeters}m` : ' validé'}
                    </span>
                  )}
                  {p.hasFaceRecognition && (
                    <span className="pointages-proof-chip is-verified is-face">
                      <ScanFace size={12} />
                      Reco{p.faceDetails?.score != null ? ` ${Math.round(p.faceDetails.score <= 1 ? p.faceDetails.score * 100 : p.faceDetails.score)}%` : ' faciale'}
                    </span>
                  )}
                  {alertesRetraite.get(p.employee?.id) && <div className="pointages-passport-retirement-slot">
                    <RetirementAlertBadge employee={p.employee} alert={alertesRetraite.get(p.employee?.id)} />
                  </div>}
                </div>
              ) : (
                <div className="pointages-passport-empty-status">
                  <span>{p.status === 'en_conge'
                    ? `🌴 Absence / Congé${p.absenceReason ? ` · ${p.absenceReason}` : ''}`
                    : p.status === 'nuit_rattachee'
                      ? '🌙 Fin de garde de nuit rattachée à la veille'
                      : 'Aucun pointage enregistré aujourd’hui'}</span>
                  <RetirementAlertBadge employee={p.employee} alert={alertesRetraite.get(p.employee?.id)} />
                </div>
              )}

              {/* UN SEUL BOUTON « EXAMINER L'ESTIMATION » SUR LE PASSEPORT */}
              {needsEstimation && onExamineEstimation && (
                <div className="pointages-passport-estimation-actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="pointages-passport-est-btn is-examine"
                    onClick={() => onExamineEstimation(p)}
                  >
                    ⏳ Examiner l’estimation ({exitLabel})
                  </button>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}

export function PointagesSlideOverDrawer({
  pointage,
  canEdit,
  isInert = false,
  onModify,
  onOpenEmployeeFiche,
  onExamineEstimation,
  onShareEmployee,
  onClose,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!pointage) return undefined
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [pointage])

  if (!pointage) return null
  const checkPhotoUrl = getFirstPhotoUrl(pointage) || pointage.employee?.photo_url || null
  const needsEstimationDecision = Boolean(pointage.lastOut && estEstimationAStatuer(pointage.lastOut))
  const isValidatedEstimation = Boolean(pointage.lastOut?.is_auto_closed && pointage.lastOut?.estimation_validee_le && !needsEstimationDecision)
  const isRealExit = Boolean(pointage.lastOut?.check_time && !pointage.lastOut.is_auto_closed)
  const sched = pointage.scheduleInfo || { mode: 'none', label: 'Planning non disponible dans En-Check' }
  const gps = pointage.gpsDetails
  const face = pointage.faceDetails
  const pauses = pointage.pauses || []
  const realPauses = pauses.filter((pa) => estPauseReelleEffectuee(pa))
  const presumedPauses = pauses.filter((pa) => estPausePresumee(pa) && pa.statut !== 'ecartee')
  const fullName = `${pointage.employee?.first_name || ''} ${pointage.employee?.last_name || ''}`.trim() || 'Employé'
  const entryMethodLabel = pointage.firstIn ? formatMethodLabel(pointage.firstIn.method) : null
  const exitMethodLabel = isRealExit ? formatMethodLabel(pointage.lastOut.method || pointage.firstIn?.method) : null

  return (
    <div
      className="pointages-drawer-backdrop"
      role="presentation"
      onClick={onClose}
      aria-hidden={isInert || undefined}
      style={isInert ? { pointerEvents: 'none', opacity: 0.45 } : undefined}
    >
      <aside
        className="pointages-drawer"
        role="dialog"
        aria-modal={!isInert}
        aria-label={`Inspection du pointage de ${fullName}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="pointages-drawer-header">
          <div>
            <h3>Inspection du pointage</h3>
            <span style={{ fontSize: 11, color: 'var(--pt-muted)' }}>
              {fullName} · {pointage.employee?.matricule}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {onOpenEmployeeFiche && (
              <button
                type="button"
                className="pointages-card-fiche-btn"
                onClick={() => onOpenEmployeeFiche(pointage)}
              >
                <UserCheck size={13} />
                <span>Fiche employé</span>
              </button>
            )}
            <button type="button" className="pointages-drawer-close" onClick={onClose} aria-label="Fermer l’inspection">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="pointages-drawer-photo-frame">
          {checkPhotoUrl ? (
            <PhotoSignee
              url={checkPhotoUrl}
              alt={`Photo de ${fullName}`}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <div className="pointages-drawer-photo-empty">
              <EnCheckBrandMark size={44} />
              <span>Aucune photo capturée sur ce pointage</span>
            </div>
          )}
        </div>

        <IgnoredExitNotice exits={pointage.sortiesNonRetenues} />
        {/* 1. PLANNING & NATURE EXPLICITE DES HEURES */}
        <div className="pointages-passport-timeline" style={{ marginBottom: 10 }}>
          <div className="pointages-explicit-hours">
            <div className="pointages-explicit-hour-row is-entry">
              <span className="pointages-explicit-hour-kind">Entrée badgée</span>
              <strong className="pointages-explicit-hour-val">
                {pointage.firstIn?.check_time ? `${formaterHeureLocale(pointage.firstIn.check_time)} · ${entryMethodLabel}` : '—'}
              </strong>
            </div>

            {needsEstimationDecision ? (
              <div className="pointages-explicit-hour-row is-presumed-pending">
                <span className="pointages-explicit-hour-kind">⏳ Sortie présumée — à confirmer</span>
                <strong className="pointages-explicit-hour-val">
                  {formaterHeureLocale(pointage.lastOut.check_time)} · À confirmer
                </strong>
              </div>
            ) : isValidatedEstimation ? (
              <div className="pointages-explicit-hour-row is-presumed-validated">
                <span className="pointages-explicit-hour-kind">✓ Sortie présumée validée</span>
                <strong className="pointages-explicit-hour-val">
                  {formaterHeureLocale(pointage.lastOut.check_time)} · Origine présumée conservée
                </strong>
              </div>
            ) : isRealExit ? (
              <div className="pointages-explicit-hour-row is-real-exit">
                <span className="pointages-explicit-hour-kind">Sortie badgée</span>
                <strong className="pointages-explicit-hour-val">
                  {formaterHeureLocale(pointage.lastOut.check_time)} · {exitMethodLabel}
                </strong>
              </div>
            ) : (
              <div className="pointages-explicit-hour-row is-open-shift">
                <span className="pointages-explicit-hour-kind">Sortie</span>
                <strong className="pointages-explicit-hour-val">—</strong>
              </div>
            )}
          </div>

          <div className="pointages-passport-timeline-bottom" style={{ marginTop: 8 }}>
            <span>
              {needsEstimationDecision
                ? `Durée présumée non payée : ${formaterDureeComplete(pointage.totalSecondesPresumes || 0)}`
                : `Durée : ${formaterDureeComplete(pointage.totalSecondes || 0)}`}
            </span>
            <span>
              {sched.label}
              {sched.startTime && sched.endTime ? ` (${sched.startTime}–${sched.endTime})` : ''}
            </span>
          </div>
        </div>

        {/* 2. CARTE INTERACTIVE & POINT GÉOLOCALISÉ */}
        <div className="pointages-drawer-section">
          <div className="pointages-drawer-section-title">
            <MapPin size={14} color="#38BDF8" />
            <strong>Carte & Point géolocalisé de l’employé</strong>
          </div>
          {gps ? (
            <div className="pointages-geo-card">
              <PointageInlineMap
                gps={gps}
                attendances={pointage.attendances}
                employeeName={fullName}
              />
              <div className="pointages-geo-meta">
                <span className={`pointages-geo-zone-pill ${gps.isWithinZone === false ? 'is-out' : 'is-in'}`}>
                  {gps.isWithinZone === false ? '⚠️ Hors zone autorisée' : '✓ Dans le périmètre'}
                </span>
                {gps.distanceMeters != null && <span>Distance : <strong>{gps.distanceMeters} m</strong></span>}
                {gps.accuracy != null && <span>Précision : ±{gps.accuracy} m</span>}
              </div>
              <div className="pointages-geo-coords">
                Coordonnées : {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)}
              </div>
              <a
                className="pointages-geo-map-link"
                href={`https://www.google.com/maps?q=${gps.lat},${gps.lng}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MapPin size={13} />
                <span>Ouvrir dans Google Maps</span>
                <ExternalLink size={12} />
              </a>
            </div>
          ) : (
            <p className="pointages-drawer-muted">Aucune coordonnée GPS enregistrée pour ce pointage.</p>
          )}
        </div>

        {/* 3. RECONNAISSANCE FACIALE */}
        {pointage.hasFaceRecognition && (
          <div className="pointages-drawer-section">
            <div className="pointages-drawer-section-title">
              <ScanFace size={14} color="#7C5CFC" />
              <strong>Reconnaissance faciale</strong>
            </div>
            <div className="pointages-face-card">
              <span>Statut : <strong>{face?.verified ? 'Identité confirmée ✓' : 'Vérifiée'}</strong></span>
              {face?.score != null && (
                <span>Score : <strong>{Math.round(face.score <= 1 ? face.score * 100 : face.score)}%</strong></span>
              )}
              {face?.livenessPassed != null && (
                <span>Preuve de vie : <strong>{face.livenessPassed ? 'Validée' : 'Échec'}</strong></span>
              )}
            </div>
          </div>
        )}

        {/* 4. HISTORIQUE DES PAUSES RÉELLEMENT EFFECTUÉES (NON PRÉSUMÉES) */}
        <div className="pointages-drawer-section">
          <div className="pointages-drawer-section-title">
            <Clock size={14} color="var(--pt-copper)" />
            <strong>Pauses réellement effectuées ({realPauses.length})</strong>
          </div>
          {realPauses.length > 0 ? (
            <div className="pointages-drawer-pauses-list">
              {realPauses.map((pa) => (
                <div className="pointages-drawer-pause-item" key={pa.id}>
                  <div>
                    <strong>
                      {pa.debutHHMM} → {pa.finHHMM || 'En cours'}
                      {pa.estNonPlanifiee && <em className="pointages-unplanned-pill">Hors planning</em>}
                    </strong>
                    <span>
                      {pa.estNonPlanifiee
                        ? 'Pause réelle effectuée (non présumée · hors planning)'
                        : pa.source === 'admin'
                          ? 'Pause réelle enregistrée par l’administrateur'
                          : 'Pause réelle pointée (non présumée)'}
                    </span>
                  </div>
                  <span className={`pointages-drawer-pause-duration${pa.ouverte ? ' is-live' : ''}`}>
                    {pa.ouverte && <Timer size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />}
                    {formaterTempsPauseEnDirect(pa, nowMs)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="pointages-drawer-muted">
              {sched.hasBreak && sched.breakStart
                ? `Créneau de pause prévu (${sched.breakStart} – ${sched.breakEnd || ''}), aucune pause réelle pointée.`
                : 'Aucune pause réelle effectuée aujourd’hui.'}
            </p>
          )}

          {presumedPauses.length > 0 && (
            <div className="pointages-drawer-pauses-list" style={{ marginTop: 8 }}>
              {presumedPauses.map((pa) => (
                <div
                  className="pointages-drawer-pause-item"
                  key={pa.id}
                  style={{ borderStyle: 'dashed', opacity: 0.9 }}
                >
                  <div>
                    <strong>
                      ⏳ {pa.debutHHMM} → {pa.finHHMM || '--:--'}
                    </strong>
                    <span>
                      {pa.statut === 'validee'
                        ? '✓ Pause présumée validée (grille horaire)'
                        : '⏳ Pause présumée du planning — non pointée (hors historique réel)'}
                    </span>
                  </div>
                  <span className="pointages-drawer-pause-duration">
                    {formaterTempsPauseEnDirect(pa, nowMs)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pointages-drawer-actions">
          {needsEstimationDecision && onExamineEstimation && (
            <button
              type="button"
              className="pointages-drawer-btn is-copper"
              onClick={() => onExamineEstimation(pointage)}
            >
              <Clock size={15} />
              <span>⏳ Examiner l’estimation</span>
            </button>
          )}

          {onOpenEmployeeFiche && (
            <button
              type="button"
              className="pointages-drawer-btn is-primary"
              onClick={() => onOpenEmployeeFiche(pointage)}
            >
              <UserCheck size={15} />
              <span>Accéder à la fiche de l’employé</span>
            </button>
          )}

          {/* Actions secondaires regroupées */}
          <div className="pointages-drawer-secondary-row">
            {canEdit && (
              <button
                type="button"
                className="pointages-drawer-btn is-outline"
                onClick={() => {
                  onModify(pointage?.employee?.id || pointage)
                  onClose()
                }}
              >
                <Edit size={14} />
                <span>Modifier le pointage</span>
              </button>
            )}

            <button
              type="button"
              className="pointages-drawer-btn is-outline"
              onClick={() => {
                onShareEmployee(pointage)
                onClose()
              }}
            >
              <MessageCircle size={14} />
              <span>Partager</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  )
}
