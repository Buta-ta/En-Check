import { lireAccidentPourAbsence } from '../services/accidentAbsenceService'
import { rejoindreListeMessager } from '../utils/messageMessager'
import useVoyantCloche from '../hooks/useVoyantCloche'
import AbsencesLoadingScreen from '../components/AbsencesLoadingScreen'
// ═══════════════════════════════════════════════════════════
// 🌴 PAGE GESTION DES ABSENCES & CONGÉS - V7
// Avec jours fériés intégrés + affichage calendrier corrigé
// ═══════════════════════════════════════════════════════════

import { useState, useEffect, useMemo, useCallback, useLayoutEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { signedPrivateDocumentUrl, supprimerDocumentPrive } from '../services/privateDocumentStorage'
import { useNavigate } from 'react-router-dom'
// Absences, 27/11/2026 (3e passage) : le fondateur a choisi la figure du transat
// (`maquettes/absences-haut-E-cremaillere.png`) et posé trois règles pour toutes les
// pages qu'on retouche depuis : « enlève les raccourcis », « un bandeau motif
// bogolan servira autrement », « enlève le bouton clair/sombre ». La page ne monte
// donc plus le rail de `RaccourcisPages`, et le tissu ne borde plus l'en-tête — il
// reste dans les deux tiroirs, qui sont des feuilles qui glissent.
import { soldeMoyen, prochainRetour, formatRetourFr } from '../services/congesRestants'
import { findConflictForAbsence, findNextPendingConflict, getPendingConflictsWithAbsences } from '../services/attendanceConflicts'
import { BogolanPastilleSvg } from '../components/BogolanMudclothSvg'
import AbsencesCalendrier from '../components/AbsencesCalendrier'
import { STATUTS_ABSENCE, getMotifConfig } from '../constants/motifsAbsence'
import { compterJoursOuvres, isoLocal } from '../services/absencesCalendrier'
import { confronterCongesAuPlancher, tauxDefautConges } from '../services/leaveBalanceService'
import { obligationPays, sourcesDeLObligation } from '../data/pays'
import { PREUVE } from '../lib/socleJuridique'
import AbsencesMotifsManager from '../components/AbsencesMotifsManager'
import AbsencesKpiCards from '../components/AbsencesKpiCards'
import AbsenceFormulaire from '../components/AbsenceFormulaire'
import { AbsencesSelectMotifs, AbsencesLegendeMotifs, AbsencesStatsMotifs } from '../components/AbsencesFiltres'
import { DemandeCongeCard } from '../components/DemandeCongeCard'
import { AbsencesFil } from '../components/AbsencesFil'
import { supprimerDemandeEtSesAbsences } from '../services/lienDemandeAbsence'
import AbsencesChemise from '../components/AbsencesChemise'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { cibleRetour } from '../lib/monEntreprise'
import { MotifsAbsenceProvider } from '../contexts/MotifsAbsenceContext'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import { useTheme } from '../contexts/ThemeContext'
import useLoadingMinimum from '../hooks/useLoadingMinimum'
import useAbsencesKpiVisibility from '../hooks/useAbsencesKpiVisibility'
import './AbsencesAfroTech.css'
import HolidayService from '../services/holidayService'
import LeaveBalanceService from '../services/leaveBalanceService'
import { Footprints, Trash2, X, Save, CalendarOff, User, FileText, AlertTriangle, Clock, Search, Edit3, Check, XCircle, Download, ChevronLeft, ChevronRight, Calendar, CalendarDays, List, TrendingUp, Timer, BarChart3, Filter, Hourglass, RefreshCw, CheckCircle2, AlertCircle, Upload, Paperclip, Eye, FileImage, File, ZoomIn, ZoomOut, ExternalLink, ShieldCheck, Ban, Inbox, MessageSquare, Scale } from 'lucide-react'
import toast from 'react-hot-toast'
import './AbsencesFelicitation.css'

// ═══════════════════════════════════════════════════════════
// UTILITAIRES
// ═══════════════════════════════════════════════════════════
function countCalendarDays(startStr, endStr) {
  const diff = Math.ceil((new Date(endStr) - new Date(startStr)) / (1000 * 60 * 60 * 24)) + 1
  return diff > 0 ? diff : 0
}

function getTemporalStatus(startStr, endStr) {
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const start = new Date(startStr)
  const end = new Date(endStr)
  if (now < start) return 'a_venir'
  if (now > end) return 'passee'
  return 'en_cours'
}

function formatDateFr(dateStr) {
  return new Date(dateStr + 'T12:00:00Z').toLocaleDateString('fr-FR', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC'
  })
}

function formatDateLong(dateStr) {
  return new Date(dateStr + 'T12:00:00Z').toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
  })
}

function formatDateTimeFr(dateTime, timeZone) {
  if (!dateTime) return 'Date inconnue'
  const date = new Date(dateTime)
  if (Number.isNaN(date.getTime())) return 'Date inconnue'
  const options = {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }
  try {
    return date.toLocaleString('fr-FR', options)
  } catch {
    return date.toLocaleString('fr-FR', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    })
  }
}

function getDaysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate()
}

function getFileType(url) {
  if (!url) return null
  const ext = url.split('.').pop().toLowerCase().split('?')[0]
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'image'
  if (ext === 'pdf') return 'pdf'
  return 'other'
}

function getFileName(url) {
  if (!url) return ''
  const parts = url.split('/')
  const name = parts[parts.length - 1].split('?')[0]
  const match = name.match(/^\d+_(.+)$/)
  return match ? match[1] : name
}

// ═══════════════════════════════════════════════════════════
// CONSTANTES
// ═══════════════════════════════════════════════════════════
// Les motifs et leurs couleurs vivent dans src/constants/motifsAbsence.js :
// la page, le calendrier mensuel et le tiroir partagent la même source.

const LEAVE_TYPES = {
  conge_paye: { label: 'Congé payé', emoji: '🏖️', color: 'var(--abs-emerald)', motifId: 'conge' },
  conge_maladie: { label: 'Congé maladie', emoji: '🏥', color: 'var(--abs-amber)', motifId: 'maladie' },
  conge_familial: { label: 'Congé familial', emoji: '👨‍👩‍👧', color: 'var(--abs-violet)', motifId: 'autre' },
  conge_sans_solde: { label: 'Congé sans solde', emoji: '📋', color: '#6B7280', motifId: 'autre' },
  permission: { label: 'Permission', emoji: '🎫', color: 'var(--abs-indigo)', motifId: 'autre' },
  autre: { label: 'Autre', emoji: '📝', color: 'var(--abs-text-faint)', motifId: 'autre' },
}

const TEMPORAL_CONFIG = {
  en_cours: { label: 'En cours', color: 'var(--abs-amber)', bg: 'rgba(245,158,11,0.12)', icon: Timer },
  a_venir: { label: 'À venir', color: 'var(--abs-indigo)', bg: 'rgba(59,130,246,0.12)', icon: Clock },
  passee: { label: 'Terminée', color: 'var(--abs-text-soft)', bg: 'rgba(107,114,128,0.12)', icon: CheckCircle2 }
}

const STATUS_CONFIG = {
  en_attente: { ...STATUTS_ABSENCE.en_attente, icon: Hourglass },
  approuve: { ...STATUTS_ABSENCE.approuve, icon: CheckCircle2 },
  refuse: { ...STATUTS_ABSENCE.refuse, icon: XCircle }
}

const ITEMS_PER_PAGE = 12
const MAX_FILE_SIZE = 5 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

// ═══════════════════════════════════════════════════════════
// COMPOSANT UPLOAD ZONE
// ═══════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════
// COMPOSANT VISUALISEUR DE DOCUMENT
// ═══════════════════════════════════════════════════════════
function DocumentViewer({ url, onClose, employeeName, absenceInfo }) {
  const [zoom, setZoom] = useState(1)
  const [loading, setLoading] = useState(true)
  const fileType = getFileType(url)
  const fileName = getFileName(url)

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,.95)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16 }} onClick={onClose}>
      <div style={{ background: 'var(--abs-bg-elevated)', borderRadius: 20, width: '100%', maxWidth: 900, maxHeight: '95vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: '1px solid var(--abs-line)', boxShadow: '0 25px 80px rgba(0,0,0,.5)' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--abs-line-soft)', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Paperclip size={18} color="var(--abs-amber)" />
            <div>
              <h3 style={{ color: 'var(--abs-text)', fontSize: 16, fontWeight: 600, margin: 0 }}>Justificatif</h3>
              {employeeName && <p style={{ color: 'var(--abs-text-soft)', fontSize: 12, margin: '2px 0 0 0' }}>{employeeName}</p>}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {fileType === 'image' && (
              <>
                <button onClick={() => setZoom(z => Math.max(z - .25, .5))} style={viewerBtnStyle}><ZoomOut size={18} /></button>
                <span style={{ color: 'var(--abs-text-soft)', fontSize: 12, minWidth: 45, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
                <button onClick={() => setZoom(z => Math.min(z + .25, 3))} style={viewerBtnStyle}><ZoomIn size={18} /></button>
              </>
            )}
            <a href={url} target="_blank" rel="noopener noreferrer" style={viewerBtnStyle}><ExternalLink size={18} /></a>
            <a href={url} download style={viewerBtnStyle}><Download size={18} /></a>
            <button onClick={onClose} style={{ ...viewerBtnStyle, color: 'var(--abs-coral)', borderColor: 'rgba(239,68,68,.25)', background: 'rgba(239,68,68,.1)' }}><X size={20} /></button>
          </div>
        </div>
        <div style={{ flex: 1, overflow: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, background: 'rgba(0,0,0,.2)', minHeight: 300 }}>
          {loading && <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, color: 'var(--abs-text-soft)' }}><RefreshCw size={32} color="var(--abs-amber)" style={{ animation: 'spin 1s linear infinite' }} /><p>Chargement...</p></div>}
          {fileType === 'image' && <img src={url} alt="Justificatif" style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: 8, transform: `scale(${zoom})`, transition: 'transform .2s ease', display: loading ? 'none' : 'block' }} onLoad={() => setLoading(false)} />}
          {fileType === 'pdf' && <iframe src={url} style={{ width: '100%', height: '70vh', border: 'none', borderRadius: 8, display: loading ? 'none' : 'block' }} title="Document PDF" onLoad={() => setLoading(false)} />}
          {fileType === 'other' && <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, color: 'var(--abs-text-soft)', textAlign: 'center' }}><File size={48} color='var(--abs-text-faint)' /><p>Aperçu non disponible</p><a href={url} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--abs-amber)', textDecoration: 'none', padding: '10px 20px', background: 'rgba(245,158,11,.1)', borderRadius: 8, fontWeight: 500 }}><Download size={16} /> Télécharger</a></div>}
        </div>
        <div style={{ padding: '12px 20px', borderTop: '1px solid var(--abs-line-soft)', background: 'rgba(0,0,0,.1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ color: 'var(--abs-text)', fontSize: 12, fontWeight: 500 }}>📄 {fileName}</span>
            {absenceInfo && <span style={{ color: 'var(--abs-text-soft)', fontSize: 11 }}>{absenceInfo}</span>}
          </div>
        </div>
      </div>
    </div>
  )
}

const viewerBtnStyle = {
  background: 'var(--abs-line-soft)',
  border: '1px solid var(--abs-line)',
  borderRadius: 8,
  width: 36,
  height: 36,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'var(--abs-text)',
  cursor: 'pointer',
  textDecoration: 'none',
  flexShrink: 0,
}

// ═══════════════════════════════════════════════════════════
// COMPOSANT CARTE ABSENCE
// ═══════════════════════════════════════════════════════════
function AbsenceCard({ absence, admin, onEdit, onDelete, onStatusChange, onViewDocument, onManageConflict, conflict, index, holidaySet, holidayMapByDate }) {
  const config = getMotifConfig(absence.reason)

  const nbJoursOuvres = HolidayService.countWorkingDays(
    absence.start_date,
    absence.end_date,
    holidaySet || new Set(),
    true
  )
  const nbJoursCalendaires = countCalendarDays(absence.start_date, absence.end_date)
  const feriesInPeriod = holidaySet
    ? [...holidaySet].filter(d => d >= absence.start_date && d <= absence.end_date).length
    : 0

  const temporal = getTemporalStatus(absence.start_date, absence.end_date)
  const tc = TEMPORAL_CONFIG[temporal]
  const absStatus = absence.status || 'approuve'
  const sc = STATUS_CONFIG[absStatus] || STATUS_CONFIG.approuve
  const TemporalIcon = tc.icon
  const StatusIcon = sc.icon
  const hasDocument = !!absence.document_url
  const docType = getFileType(absence.document_url)
  const canManageConflict = ['admin', 'manager', 'super_admin'].includes(admin?.role)
  const hasConflict = !!conflict
  const conflictPending = conflict?.status === 'pending'

  const holidayNamesInRange = holidaySet
    ? [...holidaySet]
        .filter(d => d >= absence.start_date && d <= absence.end_date)
        .map(d => holidayMapByDate?.get(d)?.name)
        .filter(Boolean)
    : []

  return (
    <div className="afro-card absence-card-hover" style={{ ...CS.card, animationDelay: `${index * 0.03}s`, ...(hasConflict && conflictPending ? { borderColor: 'rgba(249,115,22,.25)' } : {}) }}>
      <div style={CS.topBadges}>
        {/* La tuile de motif, en tête de ligne : le bogolan de la page, posé là
            comme un tampon d'atelier (maquette validée, point 4). */}
        <span className="abs-tuile" aria-hidden="true"><BogolanPastilleSvg size={22} couleur="var(--abs-copper)" /></span>
        <div style={{ ...CS.badge, background: tc.bg, color: tc.color, border: `1px solid color-mix(in srgb, ${tc.color} 25%, transparent)` }}>
          <TemporalIcon size={11} /> {tc.label}
        </div>
        <div style={{ ...CS.badge, background: sc.bg, color: 'var(--abs-text)', border: `1px solid color-mix(in srgb, ${sc.color} 25%, transparent)` }}>
          <StatusIcon size={11} /> {sc.label}
        </div>
        {hasDocument && (
          <div style={{ ...CS.badge, background: 'rgba(59,130,246,0.12)', color: 'var(--abs-indigo)', border: '1px solid rgba(59,130,246,0.3)' }}>
            <Paperclip size={11} /> Doc
          </div>
        )}
        {feriesInPeriod > 0 && (
          <div style={{ ...CS.badge, background: 'color-mix(in srgb, var(--abs-violet) 12%, transparent)', color: 'var(--abs-violet)', border: '1px solid color-mix(in srgb, var(--abs-violet) 25%, transparent)' }}>
            🎌 {feriesInPeriod} férié{feriesInPeriod > 1 ? 's' : ''}
          </div>
        )}
        {hasConflict && conflictPending && (
          <div style={{ ...CS.badge, background: 'color-mix(in srgb, var(--abs-orange) 12%, transparent)', color: 'var(--abs-orange)', border: '1px solid color-mix(in srgb, var(--abs-orange) 30%, transparent)' }}>
            <AlertTriangle size={11} /> Conflit
          </div>
        )}
        {hasConflict && !conflictPending && (
          <div style={{ ...CS.badge, background: 'rgba(107,114,128,.12)', color: 'var(--abs-text-faint)', border: '1px solid rgba(107,114,128,.2)' }}>
            <CheckCircle2 size={11} /> Conflit traité
          </div>
        )}
      </div>

      <div style={CS.cardHeader}>
        <div style={CS.employeeInfo}>
          <div style={CS.avatar}>
            {absence.employees?.photo_url
              ? <img src={absence.employees.photo_url} alt="" style={CS.avatarImg} />
              : <User size={18} color="var(--abs-amber)" />}
          </div>
          <div style={CS.empDetails}>
            <h4 style={CS.empName}>{absence.employees?.first_name} {absence.employees?.last_name}</h4>
            <span style={CS.empMatricule}>{absence.employees?.matricule}</span>
          </div>
        </div>
        <div style={{ ...CS.reasonBadge, background: config.bg, color: 'var(--abs-text)', border: `1px solid color-mix(in srgb, ${config.color} 25%, transparent)` }}>
          <span style={CS.reasonEmoji}>{config.emoji}</span>
          <span style={CS.reasonLabel}>{config.label}</span>
        </div>
      </div>

      <div style={CS.datesRow}>
        <div style={CS.dateBox}>
          <span style={CS.dateLabel}>DÉBUT</span>
          <span style={CS.dateValue}>{formatDateFr(absence.start_date)}</span>
        </div>
        <div style={CS.daysBadge}>
          <span style={CS.daysNumber}>{nbJoursOuvres}</span>
          <span style={CS.daysLabel}>ouvré{nbJoursOuvres > 1 ? 's' : ''}</span>
          <span style={{ fontSize: '9px', color: 'var(--abs-text-soft)', marginTop: '2px' }}>
            ({nbJoursCalendaires} cal.)
          </span>
        </div>
        <div style={{ ...CS.dateBox, textAlign: 'right' }}>
          <span style={CS.dateLabel}>FIN</span>
          <span style={CS.dateValue}>{formatDateFr(absence.end_date)}</span>
        </div>
      </div>

      {holidayNamesInRange.length > 0 && (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          padding: '10px 12px',
          background: 'rgba(139,92,246,0.06)',
          border: '1px solid rgba(139,92,246,0.15)',
          borderRadius: 10,
        }}>
          <span style={{ color: 'var(--abs-violet)', fontSize: 11, fontWeight: 700 }}>Jours fériés inclus</span>
          {holidayNamesInRange.slice(0, 3).map((name, idx) => (
            <span key={idx} style={{ color: 'var(--abs-violet)', fontSize: 11 }}>• {name}</span>
          ))}
          {holidayNamesInRange.length > 3 && (
            <span style={{ color: 'var(--abs-violet)', fontSize: 11 }}>+{holidayNamesInRange.length - 3} autres</span>
          )}
        </div>
      )}

      {hasConflict && conflictPending && (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 14px', background: 'rgba(249,115,22,.08)', border: '1px solid rgba(249,115,22,.18)', borderRadius: 12 }}>
          <AlertTriangle size={16} color="var(--abs-orange)" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <p style={{ color: 'var(--abs-orange)', fontSize: 13, fontWeight: 700, margin: '0 0 4px 0' }}>Conflit RH détecté</p>
            <p style={{ color: 'var(--abs-text-soft)', fontSize: 12, margin: 0, lineHeight: '1.4' }}>
              Un pointage a été enregistré pendant cette absence. Action requise.
            </p>
          </div>
        </div>
      )}

      {hasConflict && !conflictPending && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'color-mix(in srgb, var(--abs-text-faint) 6%, transparent)', border: '1px solid color-mix(in srgb, var(--abs-text-faint) 15%, transparent)', borderRadius: 12 }}>
          <CheckCircle2 size={16} color="var(--abs-text-faint)" />
          <p style={{ color: 'var(--abs-text-faint)', fontSize: 12, margin: 0 }}>
            Conflit traité ({conflict.status === 'resolved'
              ? conflict.resolution_action === 'kept_absence' ? 'absence maintenue'
                : conflict.resolution_action === 'cancelled_absence' ? 'absence annulée'
                : 'résolu'
              : 'ignoré'})
          </p>
        </div>
      )}

      {absence.notes && (
        <div style={CS.notesBox}>
          <FileText size={13} color="var(--abs-text-soft)" style={{ flexShrink: 0, marginTop: 1 }} />
          <span style={CS.notesText}>{absence.notes}</span>
        </div>
      )}

      {hasDocument && (
        <button onClick={() => onViewDocument(absence)} style={CS.docButton}>
          {docType === 'image' ? <FileImage size={16} /> : <File size={16} />}
          <span>Voir le justificatif</span>
          <Eye size={14} style={{ marginLeft: 'auto' }} />
        </button>
      )}

      <div style={CS.cardFooter}>
        <div style={CS.footerLeft}>
          {admin?.role === 'super_admin' && absence.enterprises?.name && (
            <span style={CS.enterpriseTag}>🏢 {absence.enterprises.name}</span>
          )}
        </div>
        <div style={CS.footerActions}>
          {hasConflict && conflictPending && canManageConflict && (
            <button onClick={() => onManageConflict(absence, conflict)} style={CS.conflictBtn} title="Gérer conflit">
              <ShieldCheck size={14} />
            </button>
          )}
          {(admin?.role === 'super_admin' || admin?.role === 'admin' || admin?.role === 'manager') && absStatus === 'en_attente' && (
            <>
              <button onClick={() => onStatusChange(absence.id, 'approuve')} style={CS.approveBtn} title="Approuver"><Check size={14} /></button>
              <button onClick={() => onStatusChange(absence.id, 'refuse')} style={CS.refuseBtn} title="Refuser"><X size={14} /></button>
            </>
          )}
          <button onClick={() => onEdit(absence)} style={CS.editBtn} title="Modifier"><Edit3 size={14} /></button>
          <button onClick={() => onDelete(absence.id)} style={CS.deleteBtn} title="Supprimer"><Trash2 size={14} /></button>
        </div>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ═══════════════════════════════════════════════════════════
/*  LA FABRICATION D'UN SOLDE SE LIT, ELLE NE SE REJOUERAIT PAS.
    la colonne `calculation_details` de la table des soldes porte ce que le
    service a EFFECTIVEMENT utilisé au recalcul (`months_worked`,
    `leave_days_per_month`, `annual_leave_cap`, `leave_carry_over`). Le composant ne re-compte donc plus
    les mois « à la main » sur la date d'embauche : recopié, le calcul devenait
    faux dès que l'écran tournait en décembre (la capture du fondateur montrait
    « 2 × 11 mois » sous un « 24 j » qui valait 2 × 12), et faux aussi pour les
    salariés sans `hire_date` — « date inconnue » pendant que le nombre, lui,
    sortait de nulle part. Un solde jamais recalculé le dit, au lieu d'être expliqué. */
const fabricationSolde = (item) => {
  const d = item?.calculation_details
  if (!d) return 'jamais recalculé — lancez un recalcul pour dater ce nombre'
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
  const parMois = num(d.leave_days_per_month)
  const mois = num(d.months_worked)
  const morceaux = [`${parMois} j/mois × ${mois} mois`]
  if (d.annual_leave_cap && Number(item.total_acquired) >= Number(d.annual_leave_cap)) {
    morceaux.push(`plafonné à ${d.annual_leave_cap} j`)
  }
  if (Number(d.carry_over ?? item.carry_over_previous) > 0) {
    morceaux.push(`report N-1 ${item.carry_over_previous} j`)
  }
  return morceaux.join(' · ')
}

/** La fabrication du SOLDE : acquis + report − pris − attente. Le nombre est lu
    sur les colonnes, il n'est pas redessiné — cette ligne ne fait que les nommer. */
const fabricationSoldeNette = (item) => {
  const d = item?.calculation_details
  if (!d) return 'non recalculé'
  const r = (n) => Math.round((Number(n) || 0) * 100) / 100
  return `${r(item.total_acquired)} + ${r(item.carry_over_previous)} − ${r(item.total_taken)} − ${r(item.total_pending)}`
}

/** Les dates de recalcul de la table. Un solde sans date est un solde qu'on ne
    peut pas contester ; des dates qui s'étalent disent qu'une ligne n'a pas suivi
    le dernier changement de configuration. La table réelle est dans ce cas (un
    solde daté du 15/05/2026 parmi des recalculs du 23/11/2026), donc la borne
    basse se lit, elle ne se cache pas derrière la plus récente. */
const datesDeRecalcul = (items) => {
  const triees = items.map((i) => i.last_calculated_at).filter(Boolean).sort()
  if (!triees.length) return 'aucun recalcul enregistré'
  const jour = (iso) => {
    const d = new Date(iso)
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
  }
  const [min, max] = [jour(triees[0]), jour(triees[triees.length - 1])]
  return min === max ? `recalculés le ${min}` : `recalculés entre le ${min} et le ${max}`
}

// ⚖️ 16/12 — HORLOGE : le calcul du solde, ligne par ligne, lu dans la base.
// Rien n'est rejoué ici : `calculation_details` porte le taux configuré, le taux
// appliqué et le plancher légal calculés au moment du recalcul.
function ModaleCalculConges({ lignes = [], annee, onFermer }) {
  const jourDe = (v) => (v == null ? '—' : `${Number(v)} j`)
  return (
    <div style={S.overlay} onClick={onFermer}>
      <div style={{ ...S.modal, maxWidth: 720 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="modale-calcul-titre" data-testid="modale-calcul-conges">
        <div style={S.modalHeader}>
          <h2 id="modale-calcul-titre" style={S.modalTitleText}><Clock size={18} aria-hidden="true" /> Calcul des soldes {annee}</h2>
          <button type="button" onClick={onFermer} style={S.closeBtnModal} aria-label="Fermer"><X size={20} /></button>
        </div>
        <p className="abs-config-note">
          Acquis = taux appliqué × mois travaillés, plafonné. Solde = acquis + report − pris − en attente.
          Le taux appliqué ne descend jamais sous le plancher légal de la fiche pays.
        </p>
        {lignes.length === 0 ? (
          <p className="abs-config-note">Aucun solde calculé. Lancez un recalcul.</p>
        ) : (
          <div role="table" aria-label="Calcul détaillé par employé">
            {lignes.map((item) => {
              const d = item.calculation_details || {}
              const remonte = d.taux_remonte_au_plancher === true
              return (
                <div key={item.id || item.employee_id} role="row" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.4fr) repeat(4, minmax(0,1fr)) minmax(0,1fr)', gap: 8, padding: '10px 0', borderTop: '1px solid var(--abs-line-soft)', fontSize: 13 }}>
                  <span role="cell" style={{ fontWeight: 600 }}>{item.employees?.first_name} {item.employees?.last_name}</span>
                  <span role="cell">{jourDe(d.leave_days_per_month)}/mois{remonte ? ' ⚠' : ''}</span>
                  <span role="cell">{d.months_worked ?? '—'} mois</span>
                  <span role="cell">{jourDe(item.total_acquired)} acquis</span>
                  <span role="cell">{jourDe(item.total_taken)} pris</span>
                  <span role="cell" style={{ fontWeight: 700 }}>{jourDe(item.balance)} solde</span>
                </div>
              )
            })}
          </div>
        )}
        {lignes.some((i) => i.calculation_details?.taux_remonte_au_plancher) && (
          <p className="abs-config-note" role="note">
            ⚠ Taux remonté au plancher légal : le réglage saisi est inférieur à la loi, le calcul applique le minimum.
          </p>
        )}
      </div>
    </div>
  )
}

// ⚖️ 16/12 — BALANCE : la conformité, et d'où vient chaque chiffre. Chaque source
// de la fiche pays est affichée avec sa référence, son niveau de preuve et ses liens.
const LIBELLE_PREUVE = {
  [PREUVE.LU]: 'Texte lu',
  [PREUVE.LU_PARTIELLEMENT]: 'Lu en partie',
  [PREUVE.RESUME_SEULEMENT]: 'Résumé seulement',
  [PREUVE.NON_LU]: 'Non lu',
}

function ModaleConformiteConges({ constat, sources, onFermer, onCorriger, vueConsolidee = false }) {
  const verdict = !constat?.connu
    ? { titre: 'Pas de comparaison possible', alerte: false }
    : constat.sens === 'INFRACTION'
      ? { titre: 'En dessous du plancher légal', alerte: true }
      : constat.sens === 'FAVORABLE'
        ? { titre: 'Au-dessus du plancher légal', alerte: false }
        : { titre: 'Au plancher légal', alerte: false }
  const liensDe = (src) => [
    src.url && { libelle: 'Texte source', href: src.url },
    src.url_secours && { libelle: 'Copie de secours', href: src.url_secours },
    src.url_texte_complet && { libelle: 'Texte complet', href: src.url_texte_complet },
  ].filter(Boolean)
  return (
    <div style={S.overlay} onClick={onFermer}>
      <div style={{ ...S.modal, maxWidth: 680 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="modale-conformite-titre" data-testid="modale-conformite-conges">
        <div style={S.modalHeader}>
          <h2 id="modale-conformite-titre" style={S.modalTitleText}><Scale size={18} aria-hidden="true" /> Conformité légale : congés</h2>
          <button type="button" onClick={onFermer} style={S.closeBtnModal} aria-label="Fermer"><X size={20} /></button>
        </div>

        {vueConsolidee ? (
          <div className="abs-config-plancher" data-testid="conformite-conges-vue-consolidee">
            <span className="abs-config-plancher-titre">Pas de comparaison propre à un pays</span>
            <p>La vue consolidée rassemble des entreprises qui peuvent relever de législations différentes.</p>
            <p>Choisissez une entreprise dans le rail pour voir son plancher légal et les sources qui s’y appliquent.</p>
          </div>
        ) : (
          <div className={`abs-config-plancher${verdict.alerte ? ' abs-config-plancher--alerte' : ''}`} role={verdict.alerte ? 'alert' : undefined}>
            <span className="abs-config-plancher-titre">{verdict.titre}</span>
            {constat?.texte && <p>{constat.texte}</p>}
            {constat?.connu && (
              <p className="abs-config-plancher-source">
                {constat.pays} · {constat.article || 'art. 158'}
                {constat.plafondLegal ? ` · plafond légal ${constat.plafondLegal} j` : ''}
              </p>
            )}
          </div>
        )}

        <h3 style={{ margin: '20px 0 8px', fontSize: 15 }}>Sources de la règle</h3>
        {vueConsolidee ? (
          <p className="abs-config-note">Les sources légales ne sont pas fusionnées entre plusieurs pays.</p>
        ) : sources.resolues.length === 0 ? (
          <p className="abs-config-note">Aucune source déclarée pour ce pays.</p>
        ) : sources.resolues.map((src) => (
          <section key={src.cle} style={{ borderTop: '1px solid var(--abs-line-soft)', padding: '12px 0' }}>
            <p style={{ margin: 0, fontWeight: 600 }}>{src.reference}</p>
            <p className="abs-config-note" style={{ margin: '4px 0' }}>
              {src.editeur ? `${src.editeur} · ` : ''}{LIBELLE_PREUVE[src.preuve] || src.preuve}
            </p>
            {src.lu && <p className="abs-config-note" style={{ margin: '4px 0' }}>{src.lu}</p>}
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 6 }}>
              {liensDe(src).map((l) => (
                <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <ExternalLink size={14} aria-hidden="true" /> {l.libelle}
                </a>
              ))}
            </div>
          </section>
        ))}
        {!vueConsolidee && sources.introuvables.length > 0 && (
          <p role="alert" className="abs-config-note">Source introuvable pour : {sources.introuvables.join(', ')}</p>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 16 }}>
          <button type="button" onClick={onFermer} className="abs-config-action abs-config-action-secondaire">Fermer</button>
          {verdict.alerte && (
            <button type="button" onClick={onCorriger} className="abs-config-action">Corriger le réglage</button>
          )}
        </div>
      </div>
    </div>
  )
}

// ⚖️ 16/12 — réglage au-dessus du plancher légal : félicitation animée, une seule fois.
function FelicitationConges({ appliqueAnnuel, plancherAnnuel, article, onFin }) {
  // Le minuteur ne doit pas repartir à chaque rendu du parent : on garde la
  // dernière fonction de fermeture dans une référence, et le délai part une fois.
  const finRef = useRef(onFin)
  useLayoutEffect(() => {
    finRef.current = onFin
  }, [onFin])
  useEffect(() => {
    const t = setTimeout(() => finRef.current?.(), 5000)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="abs-felicitation" role="status" aria-live="polite" data-testid="abs-felicitation">
      <span className="abs-felicitation-titre">
        <span className="abs-felicitation-etoiles" aria-hidden="true">✨</span>
        Réglage enregistré au-dessus du minimum légal
      </span>
      <p>
        {appliqueAnnuel} j par an, contre {plancherAnnuel} j exigés ({article || 'art. 158'}).
        Vos salariés ont plus que le droit minimum.
      </p>
    </div>
  )
}

export default function Absences() {
  const { entrepriseId: entrepriseActiveIdContexte } = useEntrepriseActiveOptionnel()
  const entrepriseActiveIdRef = useRef(entrepriseActiveIdContexte)
  entrepriseActiveIdRef.current = entrepriseActiveIdContexte

  const [admin, setAdmin] = useState(null)
  const [accessChecked, setAccessChecked] = useState(false)
  const [absences, setAbsences] = useState([])
  const [employes, setEmployes] = useState([])
  const [entreprises, setEntreprises] = useState([])
  const [conflicts, setConflicts] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedEntrepriseId, setSelectedEntrepriseId] = useState(() => entrepriseActiveIdContexte || 'all')
  const entrepriseVoyant = admin?.role === 'super_admin' ? selectedEntrepriseId : (admin?.selectedEnterprise?.id || admin?.enterprise_id)
  const voyantAbsences = useVoyantCloche(admin, entrepriseVoyant, 'absences', accessChecked)

  const [holidaysByEnterprise, setHolidaysByEnterprise] = useState({})
  const [holidayMapsByEnterprise, setHolidayMapsByEnterprise] = useState({})

  const [activeTab, setActiveTab] = useState('absences')

    const [paysEntreprise, setPaysEntreprise] = useState(null)
    const [leaveConfig, setLeaveConfig] = useState({
    leave_days_per_month: 1.75,
    annual_leave_cap: 30,
    leave_carry_over: false,
    leave_reference_date: 'hire_date',
  })
  const [savingLeaveConfig, setSavingLeaveConfig] = useState(false)
  const [recalculatingBalances, setRecalculatingBalances] = useState(false)
  const [leaveBalancesPreview, setLeaveBalancesPreview] = useState([])
  const [celebrationConges, setCelebrationConges] = useState(null)
  const [showCalculConges, setShowCalculConges] = useState(false)
  const [showConformiteConges, setShowConformiteConges] = useState(false)
  const [loadingLeaveBalancesPreview, setLoadingLeaveBalancesPreview] = useState(false)
  const demandeDonneesAbsences = useRef(0)
  const demandeDemandesConges = useRef(0)
  const demandeConfigConges = useRef(0)
  const demandeSoldesConges = useRef(0)

  const [leaveRequests, setLeaveRequests] = useState([])
  const [loadingRequests, setLoadingRequests] = useState(false)
  const [requestFilter, setRequestFilter] = useState('all')
  const [showReviewModal, setShowReviewModal] = useState(false)
  const [selectedRequest, setSelectedRequest] = useState(null)
  const [reviewComment, setReviewComment] = useState('')
  const [reviewAction, setReviewAction] = useState(null)
  const [submittingReview, setSubmittingReview] = useState(false)

  const [searchQuery, setSearchQuery] = useState('')
  const [filterMotif, setFilterMotif] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterTemporal, setFilterTemporal] = useState('all')
  const [filterPeriod, setFilterPeriod] = useState('all')
  const [filterConflict, setFilterConflict] = useState('all')
  const [customDateFrom, setCustomDateFrom] = useState('')
  const [customDateTo, setCustomDateTo] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [sortBy, setSortBy] = useState('date_desc')

  // 'planning' = calendrier mensuel par employé (vue par défaut)
  const [viewMode, setViewMode] = useState('planning')
  const [calendarDate, setCalendarDate] = useState(new Date())
  const [selectedCalendarDay, setSelectedCalendarDay] = useState(null)

  const [currentPage, setCurrentPage] = useState(1)

  const [showModal, setShowModal] = useState(false)
  const [editingAbsence, setEditingAbsence] = useState(null)
  const [accidentOrigine, setAccidentOrigine] = useState(null)
  const [accidentACharger, setAccidentACharger] = useState(() => window.history.state?.usr?.accidentId || null)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [itemToDelete, setItemToDelete] = useState(null)
  const [showEmployeeHistory, setShowEmployeeHistory] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [overlapWarning, setOverlapWarning] = useState(null)
  const [viewingDocument, setViewingDocument] = useState(null)

  const [showConflictModal, setShowConflictModal] = useState(false)
  const [selectedConflictData, setSelectedConflictData] = useState(null)
  const [conflictNote, setConflictNote] = useState('')
  const [resolvingConflict, setResolvingConflict] = useState(false)
  const conflictAttendanceRequest = useRef(0)

  const [showDeleteRequestModal, setShowDeleteRequestModal] = useState(false)
  const [requestToDelete, setRequestToDelete] = useState(null)

  const navigate = useNavigate()
  // Le bouton clair/sombre est sorti de la page à la demande du fondateur (27/11).
  // Le thème, lui, reste : `data-theme` en dépend, et il vient de
  // `localStorage['encheck.theme']` (D-005) — retirer le bouton ne remet pas la page
  // en clair de force, il retire l'interrupteur de CET écran.
  const { darkMode, toggleTheme } = useTheme()
  const [kpiVisibles, setKpiVisibles] = useAbsencesKpiVisibility()
  /* le plancher de la scène, en un seul endroit : `minLoadingDone` n'est PAS un
     second `loading` — la page se montre quand LES DONNÉES sont là, l'écran ne
     fait que réclamer son droit de regard sur la première peinture. */
  const { minLoadingDone, skipLoading } = useLoadingMinimum()
  const [formData, setFormData] = useState({
    employee_id: '',
    start_date: new Date().toISOString().split('T')[0],
    end_date: new Date().toISOString().split('T')[0],
    reason: 'conge',
    status: 'approuve',
    notes: '',
    document_file: null,
    existing_document_url: null,
    remove_document: false,
    count_holidays_as_leave: false,
  })

  // ─── CHARGEMENT ───────────────────────────────────────
  const loadEntreprises = useCallback(async (own = null) => {
    /* own : la liste à charger quand l'admin n'est pas super_admin. Le rail a
       besoin de l'entreprise ACTIVE — sa pastille d'image, son nom — alors
       qu'avant cette requête ne tournait que pour le super_admin et que le
       filtre « Toutes entreprises » restait seul demandeur. On ne demande
       jamais `*` en force : un rôle non super ne peut pas lire la table des
       entreprises, d'où le filtre sur son propre identifiant. */
    let requete = supabase.from('enterprises').select('*')
    requete = own
      ? requete.eq('id', own).maybeSingle()
      : requete.eq('is_active', true).order('name')
    const { data } = await requete
    const liste = own ? (data ? [data] : []) : (data || [])
    setEntreprises(liste)
    return liste
  }, [])

  const checkAccess = useCallback(async (parsedAdmin) => {
    if (parsedAdmin.role === 'super_admin') {
      const liste = await loadEntreprises()
      const activeId = entrepriseActiveIdRef.current && liste.some((ent) => ent.id === entrepriseActiveIdRef.current)
        ? entrepriseActiveIdRef.current
        : 'all'
      const entrepriseActive = liste.find((ent) => ent.id === activeId) || null
      setSelectedEntrepriseId(activeId)
      setPaysEntreprise(entrepriseActive?.country_code || null)
      setLeaveConfig({
        leave_days_per_month: tauxDefautConges(entrepriseActive?.country_code || null),
        annual_leave_cap: 30,
        leave_carry_over: false,
        leave_reference_date: 'hire_date',
      })
      setAccessChecked(true)
      return
    }
    const enterpriseId = parsedAdmin.selectedEnterprise?.id || parsedAdmin.enterprise_id
    if (!enterpriseId) { toast.error('Accès non autorisé'); navigate('/dashboard'); return }
    try {
      const { data: entreprise } = await supabase.from('enterprises').select('module_conges, country_code').eq('id', enterpriseId).single()
      if (!entreprise?.module_conges) { toast.error("Le module Absences & Congés n'est pas activé pour votre entreprise"); navigate('/dashboard'); return }
      setSelectedEntrepriseId(enterpriseId)
      setPaysEntreprise(entreprise?.country_code || null)
      setLeaveConfig({
        leave_days_per_month: tauxDefautConges(entreprise?.country_code || null),
        annual_leave_cap: 30,
        leave_carry_over: false,
        leave_reference_date: 'hire_date',
      })
      await loadEntreprises(enterpriseId)
      setAccessChecked(true)
    } catch {
      toast.error('Erreur de vérification des accès')
      navigate('/dashboard')
    }
  }, [loadEntreprises, navigate])

  useEffect(() => {
    const adminData = localStorage.getItem('admin')
    if (!adminData) { navigate('/login'); return }
    const parsed = JSON.parse(adminData)
    setAdmin(parsed)
    checkAccess(parsed)
  }, [checkAccess, navigate])

  useEffect(() => { setCurrentPage(1) }, [searchQuery, filterMotif, filterStatus, filterTemporal, filterPeriod, filterConflict, sortBy])

  // L'identifiant de navigation n'est qu'une intention : on relit l'accident
  // sous RLS et on ne préremplit jamais de dates d'arrêt supposées.
  useEffect(() => {
    if (!accidentACharger || !accessChecked || loading) return undefined
    let annule = false
    ;(async () => {
      const { data, error } = await lireAccidentPourAbsence(supabase, accidentACharger)
      if (annule) return
      const personne = data && employes.find(e => e.id === data.employee_id && e.enterprise_id === data.enterprise_id)
      setAccidentACharger(null)
      if (window.history.state?.usr?.accidentId) window.history.replaceState({ ...window.history.state, usr: null }, '')
      if (error || !personne) { toast.error('Accident ou salarié inaccessible dans cette entreprise.'); return }
      setAccidentOrigine(data)
      setEditingAbsence(null)
      setFormData({ employee_id: data.employee_id, start_date: '', end_date: '', reason: 'autre', status: 'en_attente', notes: '', document_file: null, existing_document_url: null, remove_document: false, count_holidays_as_leave: false })
      setOverlapWarning(null)
      setShowModal(true)
    })()
    return () => { annule = true }
  }, [accidentACharger, accessChecked, loading, employes])

  const getHolidaySet = useCallback((enterpriseId) => holidaysByEnterprise[enterpriseId] || new Set(), [holidaysByEnterprise])
  const getHolidayMap = useCallback((enterpriseId) => holidayMapsByEnterprise[enterpriseId] || new Map(), [holidayMapsByEnterprise])

  const loadData = useCallback(async () => {
    const demande = ++demandeDonneesAbsences.current
    setLoading(true)
    try {
      let targetId = selectedEntrepriseId
      if (admin.role !== 'super_admin') targetId = admin.selectedEnterprise?.id || admin.enterprise_id

      let empQuery = supabase
        .from('employees')
        .select('id, first_name, last_name, matricule, enterprise_id, photo_url')
        .eq('is_active', true)
        .order('first_name')
      if (targetId !== 'all') empQuery = empQuery.eq('enterprise_id', targetId)
      const { data: empData } = await empQuery
      if (demande !== demandeDonneesAbsences.current) return
      setEmployes(empData || [])

      let absQuery = supabase
        .from('absences')
        .select(`
          id, employee_id, enterprise_id, start_date, end_date, reason, status, notes, document_url, created_at,
          count_holidays_as_leave,
          employees (id, first_name, last_name, matricule, photo_url),
          enterprises (name, timezone)
        `)
        .order('start_date', { ascending: false })
      if (targetId !== 'all') absQuery = absQuery.eq('enterprise_id', targetId)
      const { data: absData, error } = await absQuery
      if (demande !== demandeDonneesAbsences.current) return
      if (error) throw error
      setAbsences(absData || [])

      let conflictQuery = supabase.from('attendance_conflicts').select('*').order('created_at', { ascending: false })
      if (targetId !== 'all') conflictQuery = conflictQuery.eq('enterprise_id', targetId)
      const { data: conflictsData } = await conflictQuery
      if (demande !== demandeDonneesAbsences.current) return
      setConflicts(conflictsData || [])

      const enterpriseIdsToLoad = targetId === 'all'
        ? [...new Set((empData || []).map(e => e.enterprise_id).filter(Boolean))]
        : [targetId]

      const holidaySets = {}
      const holidayMaps = {}
      await Promise.all(
        enterpriseIdsToLoad.map(async (entId) => {
          const start = `${calendarDate.getFullYear()}-${String(calendarDate.getMonth() + 1).padStart(2, '0')}-01`
          const end = `${calendarDate.getFullYear()}-${String(calendarDate.getMonth() + 1).padStart(2, '0')}-${String(getDaysInMonth(calendarDate.getFullYear(), calendarDate.getMonth())).padStart(2, '0')}`
          const holidays = await HolidayService.getHolidaysForRange(entId, start, end)
          const nonWorked = holidays.filter(h => !h.is_worked)
          holidaySets[entId] = HolidayService.buildHolidaySet(nonWorked)
          holidayMaps[entId] = HolidayService.buildHolidayMap(nonWorked)
        })
      )
      if (demande !== demandeDonneesAbsences.current) return
      setHolidaysByEnterprise(holidaySets)
      setHolidayMapsByEnterprise(holidayMaps)
    } catch (error) {
      if (demande === demandeDonneesAbsences.current) {
        console.error('Erreur chargement:', error)
        toast.error('Erreur lors du chargement')
      }
    }
    if (demande === demandeDonneesAbsences.current) setLoading(false)
  }, [selectedEntrepriseId, admin, calendarDate])

  const loadLeaveRequests = useCallback(async () => {
    const demande = ++demandeDemandesConges.current
    setLoadingRequests(true)
    try {
      let targetId = selectedEntrepriseId
      if (admin?.role !== 'super_admin') targetId = admin?.selectedEnterprise?.id || admin?.enterprise_id

      let query = supabase.from('leave_requests').select(`
        *,
        employees (id, first_name, last_name, matricule, photo_url, department, position),
        enterprises (name)
      `).order('created_at', { ascending: false })

      if (targetId && targetId !== 'all') query = query.eq('enterprise_id', targetId)
      const { data, error } = await query
      if (demande !== demandeDemandesConges.current) return
      if (error) throw error
      setLeaveRequests(data || [])
    } catch (err) {
      if (demande === demandeDemandesConges.current) {
        console.error('Erreur chargement demandes:', err)
        toast.error('Erreur lors du chargement des demandes')
      }
    }
    if (demande === demandeDemandesConges.current) setLoadingRequests(false)
  }, [selectedEntrepriseId, admin])

  const loadLeaveConfig = useCallback(async () => {
    const demande = ++demandeConfigConges.current
    try {
      let targetId = selectedEntrepriseId
      if (admin?.role !== 'super_admin') {
        targetId = admin?.selectedEnterprise?.id || admin?.enterprise_id
      }

      if (!targetId || targetId === 'all') {
        setLeaveConfig({
          leave_days_per_month: tauxDefautConges(null),
          annual_leave_cap: 30,
          leave_carry_over: false,
          leave_reference_date: 'hire_date',
        })
        return
      }

      const { data, error } = await supabase
        .from('payroll_settings')
        .select('leave_days_per_month, annual_leave_cap, leave_carry_over, leave_reference_date')
        .eq('enterprise_id', targetId)
        .maybeSingle()

      if (demande !== demandeConfigConges.current) return
      if (error) throw error

      setLeaveConfig({
        leave_days_per_month: parseFloat(data?.leave_days_per_month) || tauxDefautConges(paysEntreprise),
        annual_leave_cap: parseInt(data?.annual_leave_cap) || 30,
        leave_carry_over: !!data?.leave_carry_over,
        leave_reference_date: data?.leave_reference_date || 'hire_date',
      })
    } catch (err) {
      if (demande === demandeConfigConges.current) {
        console.error('Erreur chargement config congés:', err)
        toast.error('Erreur lors du chargement de la configuration des congés')
      }
    }
  }, [selectedEntrepriseId, admin, paysEntreprise])

  const loadLeaveBalancesPreview = useCallback(async () => {
    const demande = ++demandeSoldesConges.current
    try {
      let targetId = selectedEntrepriseId
      if (admin?.role !== 'super_admin') {
        targetId = admin?.selectedEnterprise?.id || admin?.enterprise_id
      }

      if (!targetId || targetId === 'all') {
        setLeaveBalancesPreview([])
        setLoadingLeaveBalancesPreview(false)
        return
      }

      setLoadingLeaveBalancesPreview(true)

      const year = new Date().getFullYear()
      const balances = await LeaveBalanceService.getEnterpriseBalances(targetId, year)
      if (demande !== demandeSoldesConges.current) return
      // les employés désactivés restent invisibles partout ailleurs, donc ici aussi
      setLeaveBalancesPreview((balances || []).filter((b) => b.employees?.is_active !== false))
    } catch (err) {
      if (demande === demandeSoldesConges.current) {
        console.error('Erreur chargement aperçu soldes congés:', err)
        toast.error('Erreur lors du chargement des soldes de congés')
      }
    }
    if (demande === demandeSoldesConges.current) setLoadingLeaveBalancesPreview(false)
  }, [selectedEntrepriseId, admin])

  useEffect(() => {
    if (!admin || !accessChecked) return
    loadData()
    loadLeaveRequests()
    loadLeaveConfig()
    loadLeaveBalancesPreview()
  }, [admin, accessChecked, loadData, loadLeaveRequests, loadLeaveConfig, loadLeaveBalancesPreview])

  /*  RAFRAÎCHIR LES SOLDES APRÈS UN GESTE QUI LES CHANGE.
      Rien en base ne le fait : les trois triggers des absences, des demandes et des
      soldes n'émettent que des notifications (vérifié en base le 09/12/2026). Le solde
      d'un employé ne bougeait donc qu'au clic sur « Recalculer tous les soldes », et
      restait faux entre-temps — un chiffre périmé que rien à l'écran ne signalait.

      Un seul chemin, appelé par les CINQ gestes qui déplacent un solde : approbation
      d'une demande, enregistrement ou modification d'une absence de congé, changement
      de statut, suppression d'une absence, suppression d'une demande. Un seul calcul,
      une seule lecture — la règle de la maison.

      Le recalcul ne bloque jamais le geste : s'il échoue, on le dit et la page garde
      ce qu'elle a déjà chargé. Un solde en retard se rattrape ; un formulaire perdu,
      non. */
  const rafraichirSoldes = useCallback(async (employeeIds = []) => {
    try {
      const annee = new Date().getFullYear()
      const ids = [...new Set((employeeIds || []).filter(Boolean))]
      await Promise.all(ids.map(id => LeaveBalanceService.recalculateForEmployee(id, annee)))
      await loadLeaveBalancesPreview()
    } catch (err) {
      console.error('Erreur rafraîchissement des soldes:', err)
      toast.error("Le geste est enregistré, mais les soldes n'ont pas pu être recalculés")
    }
  }, [loadLeaveBalancesPreview])


    const handleSaveLeaveConfig = async () => {
    try {
      let targetId = selectedEntrepriseId
      if (admin?.role !== 'super_admin') {
        targetId = admin?.selectedEnterprise?.id || admin?.enterprise_id
      }

      if (!targetId || targetId === 'all') {
        toast.error('Sélectionnez une entreprise')
        return
      }

      //  ⚖️ GARDE LÉGALE (16/12) : une valeur sous le plancher de la fiche pays
      //     n'est PAS enregistrée. Le message le dit, et rien n'est écrit en base.
      const constatSaisie = confronterCongesAuPlancher(paysEntreprise, {
        leave_days_per_month: leaveConfig.leave_days_per_month,
      })
      if (constatSaisie.connu && constatSaisie.sens === 'INFRACTION') {
        toast.error(
          `Cette valeur ne sera pas enregistrée : ${constatSaisie.appliqueMensuel} j/mois est en dessous du minimum légal de ${constatSaisie.plancherMensuel} j/mois (${constatSaisie.article || 'art. 158'}).`,
          { duration: 6000 },
        )
        return
      }

      setSavingLeaveConfig(true)

      //  ⚠️ 16/12 — LA DEVISE VA AVEC LE RÉGLAGE. Sans elle, la base applique son
      //     défaut (XAF) ; le déclencheur `trg_sync_payroll_settings_currency` refuse
      //     alors une entreprise en XOF (Bénin, Sénégal) : 400 à chaque enregistrement.
      const { data: entrepriseDevise } = await supabase
        .from('enterprises')
        .select('currency')
        .eq('id', targetId)
        .single()

      const payload = {
        enterprise_id: targetId,
        ...(entrepriseDevise?.currency ? { currency: entrepriseDevise.currency } : {}),
        leave_days_per_month: parseFloat(leaveConfig.leave_days_per_month) || tauxDefautConges(paysEntreprise),
        annual_leave_cap: parseInt(leaveConfig.annual_leave_cap) || 30,
        leave_carry_over: !!leaveConfig.leave_carry_over,
        leave_reference_date: leaveConfig.leave_reference_date || 'hire_date',
      }

      const { error } = await supabase
        .from('payroll_settings')
        .upsert(payload, { onConflict: 'enterprise_id' })

      if (error) throw error

      toast.success('Configuration des congés enregistrée')
      if (constatSaisie.connu && constatSaisie.sens === 'FAVORABLE') {
        setCelebrationConges({ id: Date.now(), texte: constatSaisie.texte, appliqueAnnuel: constatSaisie.appliqueAnnuel, plancherAnnuel: constatSaisie.plancherAnnuel, article: constatSaisie.article })
      }
      await loadLeaveConfig()
    } catch (err) {
      console.error('Erreur sauvegarde config congés:', err)
      toast.error(`Erreur lors de la sauvegarde${err?.message ? ` : ${err.message}` : ''}`)
    }
    setSavingLeaveConfig(false)
  }

  const handleRecalculateLeaveBalances = async () => {
    try {
      let targetId = selectedEntrepriseId
      if (admin?.role !== 'super_admin') {
        targetId = admin?.selectedEnterprise?.id || admin?.enterprise_id
      }

      if (!targetId || targetId === 'all') {
        toast.error('Sélectionnez une entreprise')
        return
      }

      setRecalculatingBalances(true)

      const year = new Date().getFullYear()
      const result = await LeaveBalanceService.recalculateAllBalances(targetId, year)

      toast.success(`Recalcul terminé : ${result.success}/${result.total} employé(s) mis à jour`)
      await loadLeaveBalancesPreview()
    } catch (err) {
      console.error('Erreur recalcul congés:', err)
      toast.error('Erreur lors du recalcul des soldes')
    }
    setRecalculatingBalances(false)
  }

  const uploadDocument = async (file, folder = 'absences', enterpriseId = null) => {
    if (!enterpriseId) throw new Error('Entreprise du document introuvable.')
    const ext = file.name.split('.').pop().toLowerCase()
    const fileName = `${folder}/${enterpriseId}/${crypto.randomUUID()}.${ext}`
    const { error } = await supabase.storage.from('documents').upload(fileName, file, { contentType: file.type })
    if (error) throw error
    return fileName
  }

  const deleteDocument = async (reference) => {
    if (!reference) return
    await supprimerDocumentPrive(reference, 'documents')
  }

  const openReviewModal = (request, action) => {
    setSelectedRequest(request)
    setReviewAction(action)
    setReviewComment('')
    setShowReviewModal(true)
  }

  const handleReviewRequest = async () => {
    if (!selectedRequest || !reviewAction) return
    setSubmittingReview(true)
    try {
      const { error: updateError } = await supabase.from('leave_requests').update({
        status: reviewAction,
        reviewed_by: admin.id,
        reviewed_at: new Date().toISOString(),
        review_comment: reviewComment || null,
        updated_at: new Date().toISOString(),
      }).eq('id', selectedRequest.id)
      if (updateError) throw updateError

      if (reviewAction === 'approuve') {
        const leaveTypeConfig = LEAVE_TYPES[selectedRequest.leave_type] || LEAVE_TYPES.autre
        const hSet = getHolidaySet(selectedRequest.enterprise_id)
        const feriesInRange = [...hSet].filter(d => d >= selectedRequest.start_date && d <= selectedRequest.end_date)
        const notesBase = selectedRequest.reason ? `[Demande employé] ${selectedRequest.reason}` : '[Approuvé via espace employé]'
        const notes =
          feriesInRange.length > 0
            ? `${notesBase}\n[Jours fériés exclus automatiquement: ${feriesInRange.length}]`
            : notesBase

        const { error: absError } = await supabase.from('absences').insert({
          employee_id: selectedRequest.employee_id,
          enterprise_id: selectedRequest.enterprise_id,
          leave_request_id: selectedRequest.id,
          start_date: selectedRequest.start_date,
          end_date: selectedRequest.end_date,
          reason: leaveTypeConfig.motifId,
          status: 'approuve',
          notes,
          document_url: selectedRequest.document_url || null,
          created_by: admin.id,
          count_holidays_as_leave: false,
        })
        if (absError) throw absError
        toast.success('Demande approuvée et absence créée !')
      } else {
        toast.success('Demande refusée')
      }

      setShowReviewModal(false)
      setSelectedRequest(null)
      setReviewComment('')
      setReviewAction(null)
      await Promise.all([loadLeaveRequests(), loadData()])

      // Un congé approuvé déplace le solde : le recalcul suit, par le chemin unique.
      if (reviewAction === 'approuve') {
        await rafraichirSoldes([selectedRequest.employee_id])
      }
    } catch (err) {
      console.error('Erreur review:', err)
      toast.error('Erreur lors du traitement')
    }
    setSubmittingReview(false)
  }

  const handleDeleteRequest = async (request) => {
    try {
      // la demande et les absences qu'elle avait créées partent ensemble :
      // sans ça, le congé restait affiché dans le planning
      const retirees = await supprimerDemandeEtSesAbsences(request, { supprimerFichier: deleteDocument })
      toast.success(
        retirees > 0
          ? `Demande supprimée — ${retirees} absence${retirees > 1 ? 's' : ''} retirée${retirees > 1 ? 's' : ''} du planning`
          : 'Demande supprimée'
      )
      loadLeaveRequests()
      loadData()
      // la demande part avec l'absence qu'elle avait créée : le solde revient aussi
      await rafraichirSoldes([request?.employee_id])
    } catch (err) {
      console.error('Erreur suppression demande:', err)
      toast.error('Erreur lors de la suppression')
    }
  }

  const confirmDeleteRequest = (request) => {
    setRequestToDelete(request)
    setShowDeleteRequestModal(true)
  }

  const executeDeleteRequest = async () => {
    if (!requestToDelete) return
    await handleDeleteRequest(requestToDelete)
    setShowDeleteRequestModal(false)
    setRequestToDelete(null)
  }

  const getConflictForAbsence = useCallback(
    (absenceId) => findConflictForAbsence(conflicts, absenceId),
    [conflicts],
  )

  const pendingConflictTargets = useMemo(
    () => getPendingConflictsWithAbsences(conflicts, absences),
    [conflicts, absences],
  )

  // Conflits de pointage indexés par absence (pour le calendrier)
  const conflitParAbsence = useMemo(() => {
    const map = {}
    conflicts.forEach(c => { if (c.absence_id) map[c.absence_id] = c })
    return map
  }, [conflicts])

  // Jours de congé déjà pris dans l'année affichée, par employé.
  // Un congé refusé ne consomme rien ; les fériés suivent la règle de l'absence.
  const joursPrisParEmploye = useMemo(() => {
    const annee = calendarDate.getFullYear()
    const debutAnnee = `${annee}-01-01`
    const finAnnee = `${annee}-12-31`
    const map = {}
    absences.forEach(a => {
      if ((a.reason || 'autre') !== 'conge') return
      if (a.status === 'refuse') return
      if (!a.start_date || !a.end_date) return
      if (a.end_date < debutAnnee || a.start_date > finAnnee) return
      const debut = a.start_date < debutAnnee ? debutAnnee : a.start_date
      const fin = a.end_date > finAnnee ? finAnnee : a.end_date
      map[a.employee_id] = (map[a.employee_id] || 0)
        + compterJoursOuvres(debut, fin, getHolidaySet(a.enterprise_id), a.count_holidays_as_leave)
    })
    return map
  }, [absences, calendarDate, getHolidaySet])

  // Le solde de congés et le jour du prochain retour. Depuis R1 (2/12), ces deux
  // nombres ne sont plus portés par un bloc au-dessus de la rangée : ils descendent
  // DANS la rangée, sur la septième planche, et `transat` n'est plus qu'un passage —
  // la page calcule, le composant affiche. Le MÊME calcul que celui de la planche des
  // congés restants (`services/congesRestants`), jamais un second : deux affichages
  // d'un nombre se tolèrent, deux calculs non.
  //
  // 09/12/2026 — le nombre vient des SOLDES, plus du plafond. La table des soldes
  // est déjà lue pour le tableau de la configuration (`leaveBalancesPreview`) :
  // c'est le seul endroit où le service de paie a écrit 24 quand la carte annonçait 30.
  // Aucun solde chargé → `null`, et l'écran affiche « — » au lieu d'un 30 inventé.
  const soldesParEmploye = useMemo(() => {
    if (!leaveBalancesPreview.length) return null
    const map = {}
    leaveBalancesPreview.forEach(b => {
      if (b.employee_id) map[b.employee_id] = b.balance
    })
    return map
  }, [leaveBalancesPreview])

  const transat = useMemo(() => ({
    jours: soldeMoyen({ employes, soldesParEmploye }),
    retour: formatRetourFr(prochainRetour(absences, isoLocal(new Date()))),
  }), [employes, soldesParEmploye, absences])

  // Le geste du retour est celui de la maison (MonEntreprise, fiche employé, annuaire) :
  // on repart D'OÙ L'ON VIENT, et sans historique derrière on atterrit au tableau de
  // bord. La page écrivait `navigate('/dashboard')` sous une flèche qui dit « retour » :
  // un bouton qui annonce une chose et en fait une autre est plus cassé qu'un bouton absent.
  const surRetour = () => {
    const cible = cibleRetour(window.history.state?.idx)
    if (cible === 'precedent') navigate(-1)
    else navigate(cible)
  }


  const closeConflictModal = () => {
    conflictAttendanceRequest.current += 1
    setShowConflictModal(false)
    setSelectedConflictData(null)
    setConflictNote('')
  }

  const openConflictModal = async (absence, conflict) => {
    const requestId = ++conflictAttendanceRequest.current
    const hasAttendanceId = Boolean(conflict.attendance_id)
    setSelectedConflictData({
      absence,
      conflict,
      attendance: null,
      attendanceLoading: hasAttendanceId,
      attendanceError: !hasAttendanceId,
    })
    setConflictNote('')
    setShowConflictModal(true)

    if (!hasAttendanceId) return
    try {
      const { data: attendance, error } = await supabase
        .from('attendances')
        .select('id, check_time, check_type, method, is_auto_closed, created_at')
        .eq('id', conflict.attendance_id)
        .maybeSingle()
      if (error) throw error
      if (requestId !== conflictAttendanceRequest.current) return
      setSelectedConflictData((current) => current?.conflict?.id === conflict.id
        ? { ...current, attendance: attendance || null, attendanceLoading: false, attendanceError: !attendance }
        : current)
    } catch {
      if (requestId !== conflictAttendanceRequest.current) return
      setSelectedConflictData((current) => current?.conflict?.id === conflict.id
        ? { ...current, attendanceLoading: false, attendanceError: true }
        : current)
    }
  }

  const resolveConflict = async (action) => {
    if (!selectedConflictData?.conflict) return
    setResolvingConflict(true)
    try {
      const conflictId = selectedConflictData.conflict.id
      const absenceId = selectedConflictData.absence.id
      if (action === 'kept_absence') {
        const { error } = await supabase.from('attendance_conflicts').update({
          status: 'resolved',
          resolution_action: 'kept_absence',
          notes: conflictNote || 'Absence maintenue malgré le pointage',
          resolved_by: admin.id,
          resolved_at: new Date().toISOString()
        }).eq('id', conflictId)
        if (error) throw error
        toast.success('Conflit résolu : absence maintenue')
      } else if (action === 'cancelled_absence') {
        const { error: delError } = await supabase.from('absences').delete().eq('id', absenceId)
        if (delError) throw delError
        const { error } = await supabase.from('attendance_conflicts').update({
          status: 'resolved',
          resolution_action: 'cancelled_absence',
          notes: conflictNote || 'Absence annulée suite au pointage',
          resolved_by: admin.id,
          resolved_at: new Date().toISOString()
        }).eq('id', conflictId)
        if (error) throw error
        toast.success('Conflit résolu : absence annulée')
      } else if (action === 'ignored_conflict') {
        const { error } = await supabase.from('attendance_conflicts').update({
          status: 'ignored',
          resolution_action: 'ignored_conflict',
          notes: conflictNote || 'Conflit ignoré',
          resolved_by: admin.id,
          resolved_at: new Date().toISOString()
        }).eq('id', conflictId)
        if (error) throw error
        toast.success('Conflit ignoré')
      }
      setShowConflictModal(false)
      setSelectedConflictData(null)
      setConflictNote('')
      loadData()
    } catch (error) {
      console.error('Erreur résolution:', error)
      toast.error('Erreur lors de la résolution du conflit')
    }
    setResolvingConflict(false)
  }

  // LE CHERCHER FILTRE AUSSI LA GRILLE. La barre était branchée sur la liste et
  // les cartes, jamais sur le planning : « quand on cherche un employé, rien ne se
  // passe dans la grille calendrier, il devrait trier, juste me montrer l'employé
  // que je recherche » (fondateur, 12/12). Un seul prédicat, écrit ici, lu par les
  // deux — pas un `filter` recopié dans les deux étages.
  const employésDuChamp = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return employes
    return employes.filter((e) =>
      `${e.first_name ?? ''} ${e.last_name ?? ''}`.toLowerCase().includes(q) ||
      (e.matricule ?? '').toLowerCase().includes(q)
    )
  }, [employes, searchQuery])

  const filteredAbsences = useMemo(() => {
    let result = [...absences]
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter(a =>
        `${a.employees?.first_name} ${a.employees?.last_name}`.toLowerCase().includes(q) ||
        a.employees?.matricule?.toLowerCase().includes(q)
      )
    }
    if (filterMotif !== 'all') result = result.filter(a => a.reason === filterMotif)
    if (filterStatus !== 'all') result = result.filter(a => (a.status || 'approuve') === filterStatus)
    if (filterTemporal !== 'all') result = result.filter(a => getTemporalStatus(a.start_date, a.end_date) === filterTemporal)
    if (filterConflict !== 'all') {
      result = result.filter(a => {
        const c = getConflictForAbsence(a.id)
        if (filterConflict === 'with_conflict') return !!c && c.status === 'pending'
        if (filterConflict === 'no_conflict') return !c || c.status !== 'pending'
        return true
      })
    }
    if (filterPeriod !== 'all') {
      const now = new Date()
      let from, to
      switch (filterPeriod) {
        case 'this_month': from = new Date(now.getFullYear(), now.getMonth(), 1); to = new Date(now.getFullYear(), now.getMonth() + 1, 0); break
        case 'last_month': from = new Date(now.getFullYear(), now.getMonth() - 1, 1); to = new Date(now.getFullYear(), now.getMonth(), 0); break
        case 'this_year': from = new Date(now.getFullYear(), 0, 1); to = new Date(now.getFullYear(), 11, 31); break
        case 'custom':
          if (customDateFrom) from = new Date(customDateFrom)
          if (customDateTo) to = new Date(customDateTo)
          break
      }
      if (from || to) {
        result = result.filter(a => {
          const s = new Date(a.start_date), e = new Date(a.end_date)
          if (from && to) return e >= from && s <= to
          if (from) return e >= from
          if (to) return s <= to
          return true
        })
      }
    }
    result.sort((a, b) => {
      switch (sortBy) {
        case 'date_asc': return new Date(a.start_date) - new Date(b.start_date)
        case 'date_desc': return new Date(b.start_date) - new Date(a.start_date)
        case 'name_asc': return `${a.employees?.first_name}`.localeCompare(`${b.employees?.first_name}`)
        case 'name_desc': return `${b.employees?.first_name}`.localeCompare(`${a.employees?.first_name}`)
        case 'duration_desc': {
          const aDays = HolidayService.countWorkingDays(a.start_date, a.end_date, getHolidaySet(a.enterprise_id), !a.count_holidays_as_leave)
          const bDays = HolidayService.countWorkingDays(b.start_date, b.end_date, getHolidaySet(b.enterprise_id), !b.count_holidays_as_leave)
          return bDays - aDays
        }
        default: return 0
      }
    })
    return result
  }, [absences, searchQuery, filterMotif, filterStatus, filterTemporal, filterPeriod, filterConflict, customDateFrom, customDateTo, sortBy, getConflictForAbsence, getHolidaySet])

  const anneeSoldes = new Date().getFullYear()

  /** « 2026-10-22 » — sert à repérer les demandes qui commencent aujourd'hui */
  const cleJourLocal = (d) => {
    const dt = d instanceof Date ? d : new Date(typeof d === 'string' && d.length <= 10 ? `${d}T12:00:00Z` : d)
    return dt.toISOString().slice(0, 10)
  }
  const formaterDateCourte = (d) => new Date(`${String(d).slice(0, 10)}T12:00:00Z`)
    .toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  /** Au clic sur une carte : décider si c'est en attente, voir la pièce jointe sinon */
  // ═══  LE FIL (maquette `absences-calendrier-D-fil.png`, 8/12) ═══
  // La fiche détachée du fil est tenue ici, pas dans le composant : c'est la
  // page qui possède les gestes (ouvrir, approuver, refuser, joindre), le fil
  // ne fait que les appeler. `DemandeCongeCard` reste donc la fiche ouverte —
  // la pendre et la détacher ne sont pas deux présentations d'une même
  // demande, c'est la même demande dans deux états du geste.
  const [ficheEnMain, setFicheEnMain] = useState(null)

  // une demande approuvée a laissé une absence derrière elle (`leave_request_id`) :
  // c'est par là qu'on retrouve son conflit de pointage, pas par un nouveau calcul
  const absencesParDemande = useMemo(() => {
    const map = {}
    absences.forEach(a => { if (a.leave_request_id) map[a.leave_request_id] = a })
    return map
  }, [absences])

  const conflitsParDemande = useMemo(() => {
    const map = {}
    leaveRequests.forEach(r => {
      const a = absencesParDemande[r.id]
      if (a && conflitParAbsence[a.id]) map[r.id] = conflitParAbsence[a.id]
    })
    return map
  }, [leaveRequests, absencesParDemande, conflitParAbsence])

  // les soldes cloués à droite du fil : les mêmes nombres que lit la poutre,
  // c'est-à-dire les SOLDES calculés (`soldesParEmploye`), triés du plus court au plus
  // long. Un employé dont le solde n'est pas calculé ne figure pas au fil : afficher
  // `plafond − pris` pour lui, c'était annoncer 30 à quelqu'un qui en a 24 (09/12/2026).
  const soldesDuFil = useMemo(() => {
    const plafond = leaveConfig.annual_leave_cap || 30
    if (!soldesParEmploye) return []
    const concernes = new Map()
    leaveRequests.forEach(r => {
      const id = r.employee_id
      if (id == null || concernes.has(id)) return
      const lu = soldesParEmploye[id]
      if (lu == null || !Number.isFinite(Number(lu))) return
      const restant = Math.max(0, Number(lu))
      concernes.set(id, {
        id,
        initiales: `${(r.employees?.first_name || '?')[0]}${(r.employees?.last_name || '?')[0]}`.toUpperCase(),
        pris: joursPrisParEmploye[id] || 0,
        plafond,
        restant,
        court: restant <= 0,
      })
    })
    return [...concernes.values()].sort((a, b) => a.restant - b.restant).slice(0, 6)
  }, [leaveRequests, joursPrisParEmploye, leaveConfig.annual_leave_cap, soldesParEmploye])

  const ouvrirDemande = (d) => {
    if (d.status === 'en_attente') openReviewModal(d, 'approuve')
    else if (d.document_url) handleViewRequestDocument(d)
  }

  const filteredRequests = useMemo(() => {
    if (requestFilter === 'all') return leaveRequests
    return leaveRequests.filter(r => r.status === requestFilter)
  }, [leaveRequests, requestFilter])

  const pendingRequestsCount = leaveRequests.filter(r => r.status === 'en_attente').length
  const totalPages = Math.ceil(filteredAbsences.length / ITEMS_PER_PAGE)
  const paginatedAbsences = filteredAbsences.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE)

  const stats = useMemo(() => {
    const now = new Date(); now.setHours(0, 0, 0, 0)
    const cm = now.getMonth(), cy = now.getFullYear()
    const enCours = absences.filter(a => getTemporalStatus(a.start_date, a.end_date) === 'en_cours').length
    const ceMois = absences.filter(a => {
      const s = new Date(a.start_date + 'T12:00:00Z')
      return s.getUTCMonth() === cm && s.getUTCFullYear() === cy
    }).length
    const joursMois = absences.filter(a => {
      const s = new Date(a.start_date + 'T12:00:00Z')
      return s.getUTCMonth() === cm && s.getUTCFullYear() === cy
    }).reduce((sum, a) => {
      if (a.count_holidays_as_leave) return sum + countCalendarDays(a.start_date, a.end_date)
      return sum + HolidayService.countWorkingDays(a.start_date, a.end_date, getHolidaySet(a.enterprise_id), true)
    }, 0)

    const enAttente = absences.filter(a => (a.status || 'approuve') === 'en_attente').length
    const conflitsPending = pendingConflictTargets.length
    return { enCours, ceMois, joursMois, enAttente, conflitsPending }
  }, [absences, pendingConflictTargets, getHolidaySet])

  const checkOverlap = useCallback((empId, startDate, endDate, excludeId = null) => {
    if (!empId || !startDate || !endDate) return null
    const s = new Date(startDate), e = new Date(endDate)
    return absences.find(a => {
      if (a.employee_id !== empId) return false
      if (excludeId && a.id === excludeId) return false
      return s <= new Date(a.end_date) && e >= new Date(a.start_date)
    }) || null
  }, [absences])

  useEffect(() => {
    if (showModal) setOverlapWarning(checkOverlap(formData.employee_id, formData.start_date, formData.end_date, editingAbsence?.id))
  }, [formData.employee_id, formData.start_date, formData.end_date, showModal, checkOverlap, editingAbsence])

  const calendarData = useMemo(() => {
    const year = calendarDate.getFullYear()
    const month = calendarDate.getMonth()
    const daysInMonth = getDaysInMonth(year, month)
    const firstDay = new Date(year, month, 1).getDay()
    const adj = firstDay === 0 ? 6 : firstDay - 1
    const days = []
    for (let i = 0; i < adj; i++) days.push(null)

    let currentHolidaySet = new Set()
    let currentHolidayMap = new Map()
    if (admin?.role === 'super_admin') {
      if (selectedEntrepriseId !== 'all') {
        currentHolidaySet = getHolidaySet(selectedEntrepriseId)
        currentHolidayMap = getHolidayMap(selectedEntrepriseId)
      }
    } else {
      const entId = admin?.selectedEnterprise?.id || admin?.enterprise_id
      currentHolidaySet = getHolidaySet(entId)
      currentHolidayMap = getHolidayMap(entId)
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

      const dayAbs = absences.filter(a => {
        if (admin?.role === 'super_admin' && selectedEntrepriseId !== 'all' && a.enterprise_id !== selectedEntrepriseId) return false
        return dateStr >= a.start_date && dateStr <= a.end_date
      })

      const isHoliday = currentHolidaySet.has(dateStr)
      const holiday = currentHolidayMap.get(dateStr) || null

      days.push({
        day: d,
        date: dateStr,
        absences: dayAbs,
        isHoliday,
        holiday,
      })
    }
    return days
  }, [calendarDate, absences, admin, selectedEntrepriseId, getHolidaySet, getHolidayMap])

  // prefill vient du dock ou d’une case du calendrier : { employee_id, start_date, end_date, reason }
  const handleAdd = (prefill = null) => {
    setAccidentOrigine(null)
    const aujourdhui = new Date().toISOString().split('T')[0]
    setEditingAbsence(null)
    setFormData({
      employee_id: prefill?.employee_id ?? (employes.length > 0 ? employes[0].id : ''),
      start_date: prefill?.start_date ?? aujourdhui,
      end_date: prefill?.end_date ?? aujourdhui,
      reason: prefill?.reason ?? 'conge',
      status: 'approuve',
      notes: '',
      document_file: null,
      existing_document_url: null,
      remove_document: false,
      count_holidays_as_leave: false,
    })
    setOverlapWarning(null)
    setShowModal(true)
  }

  const handleEdit = (abs) => {
    setAccidentOrigine(null)
    setEditingAbsence(abs)
    setFormData({
      employee_id: abs.employee_id,
      start_date: abs.start_date,
      end_date: abs.end_date,
      reason: abs.reason,
      status: abs.status || 'approuve',
      notes: abs.notes || '',
      document_file: null,
      existing_document_url: abs.document_url || null,
      remove_document: false,
      count_holidays_as_leave: !!abs.count_holidays_as_leave,
    })
    setOverlapWarning(null)
    setShowModal(true)
  }

  const getModalEnterpriseId = () => {
    if (admin?.role === 'super_admin') {
      const emp = employes.find(e => e.id === formData.employee_id)
      return emp?.enterprise_id || selectedEntrepriseId
    }
    return admin?.selectedEnterprise?.id || admin?.enterprise_id
  }

  const getModalHolidaySet = () => getHolidaySet(getModalEnterpriseId())
  const getModalHolidayMap = () => getHolidayMap(getModalEnterpriseId())

  const getModalLeaveCount = () => {
    if (!formData.start_date || !formData.end_date) return 0
    if (formData.count_holidays_as_leave) return countCalendarDays(formData.start_date, formData.end_date)
    return HolidayService.countWorkingDays(formData.start_date, formData.end_date, getModalHolidaySet(), true)
  }

  const getModalHolidaysInRange = () => {
    const hSet = getModalHolidaySet()
    return [...hSet].filter(d => d >= formData.start_date && d <= formData.end_date)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!formData.employee_id) { toast.error('Sélectionnez un employé'); return }
    if (accidentOrigine && formData.employee_id !== accidentOrigine.employee_id) { toast.error('Le salarié doit correspondre à celui de l’accident.'); return }
    if (!formData.start_date || !formData.end_date) { toast.error('Renseignez les dates de l’absence.'); return }
    if (new Date(formData.start_date) > new Date(formData.end_date)) { toast.error('La date de fin doit être après le début'); return }
    if (overlapWarning) {
      const ok = window.confirm(`⚠️ Chevauchement détecté avec une absence du ${formatDateFr(overlapWarning.start_date)} au ${formatDateFr(overlapWarning.end_date)}.\n\nContinuer ?`)
      if (!ok) return
    }
    setUploading(true)
    let documentChargePourAccident = false
    try {
      const { data: empDetails, error: empErr } = await supabase
        .from('employees')
        .select('enterprise_id')
        .eq('id', formData.employee_id)
        .single()
      if (empErr) throw empErr

      let documentUrl = formData.existing_document_url
      if (formData.document_file) {
        if (formData.existing_document_url) await deleteDocument(formData.existing_document_url)
        documentUrl = await uploadDocument(formData.document_file, 'absences', empDetails.enterprise_id)
        if (accidentOrigine) documentChargePourAccident = true
        else toast.success('Document uploadé ✅')
      } else if (formData.remove_document && formData.existing_document_url) {
        await deleteDocument(formData.existing_document_url)
        documentUrl = null
      }

      const holidaysInRange = getModalHolidaysInRange()
      const holidayNames = holidaysInRange.map(d => getModalHolidayMap().get(d)?.name).filter(Boolean)
      let notes = formData.notes || null

      if (holidayNames.length > 0 && !formData.count_holidays_as_leave) {
        const holidayNote = `[Jours fériés exclus du décompte: ${holidayNames.join(', ')}]`
        notes = notes ? `${notes}\n${holidayNote}` : holidayNote
      } else if (holidayNames.length > 0 && formData.count_holidays_as_leave) {
        const holidayNote = `[Jours fériés inclus volontairement dans le congé: ${holidayNames.join(', ')}]`
        notes = notes ? `${notes}\n${holidayNote}` : holidayNote
      }

      const record = {
        employee_id: formData.employee_id,
        enterprise_id: empDetails.enterprise_id,
        start_date: formData.start_date,
        end_date: formData.end_date,
        reason: formData.reason,
        status: formData.status,
        notes,
        document_url: documentUrl,
        count_holidays_as_leave: !!formData.count_holidays_as_leave,
        updated_at: new Date().toISOString(),
      }

      if (editingAbsence) {
        const { error } = await supabase.from('absences').update(record).eq('id', editingAbsence.id)
        if (error) throw error
        toast.success('Absence modifiée ✅')
      } else if (accidentOrigine) {
        if (empDetails.enterprise_id !== accidentOrigine.enterprise_id) throw new Error('L’entreprise ne correspond plus à celle de l’accident.')
        const { error } = await supabase.rpc('encheck_creer_absence_accident', {
          p_accident: accidentOrigine.id, p_debut: record.start_date, p_fin: record.end_date,
          p_motif: record.reason, p_statut: record.status, p_notes: record.notes,
          p_document_url: record.document_url, p_compter_feries: record.count_holidays_as_leave,
        })
        if (error) throw error
        toast.success('Absence enregistrée et liée à l’accident.')
        setAccidentOrigine(null)
      } else {
        record.created_by = admin.id
        const { error } = await supabase.from('absences').insert([record])
        if (error) throw error
        toast.success('Absence enregistrée ✅')
      }

      setShowModal(false)
      loadData()
      // une absence de congé, approuvée, change le solde de son employé
      if (record.reason === 'conge' && record.status === 'approuve') {
        await rafraichirSoldes([record.employee_id])
      }
    } catch (error) {
      console.error('Erreur sauvegarde:', error)
      toast.error(error.message || 'Erreur lors de l\'enregistrement')
      if (documentChargePourAccident) toast.error('Le justificatif a été téléversé, mais l’enregistrement de l’absence n’est pas confirmé. Relisez les absences avant de recommencer ; le fichier peut rester stocké.')
    }
    setUploading(false)
  }

  const handleStatusChange = async (id, newStatus) => {
    try {
      const absence = absences.find(a => a.id === id)
      const { error } = await supabase.from('absences').update({ status: newStatus, updated_at: new Date().toISOString() }).eq('id', id)
      if (error) throw error
      toast.success(newStatus === 'approuve' ? '✅ Approuvée' : '❌ Refusée')
      loadData()
      // approuver ou refuser un congé déplace le solde dans les deux sens
      if (absence?.reason === 'conge') await rafraichirSoldes([absence.employee_id])
    } catch {
      toast.error('Erreur changement de statut')
    }
  }

  const confirmDelete = (id) => {
    setItemToDelete(id)
    setShowDeleteModal(true)
  }

  const handleDelete = async () => {
    if (!itemToDelete) return
    setUploading(true)
    try {
      const absence = absences.find(a => a.id === itemToDelete)
      if (absence?.document_url) await deleteDocument(absence.document_url)
      const { error } = await supabase.from('absences').delete().eq('id', itemToDelete)
      if (error) throw error
      toast.success('Absence supprimée')
      setShowDeleteModal(false)
      setItemToDelete(null)
      loadData()
      // les jours repris par la suppression reviennent au solde
      if (absence?.reason === 'conge') await rafraichirSoldes([absence.employee_id])
    } catch {
      toast.error('Impossible de supprimer')
    }
    setUploading(false)
  }

  const handleViewDocument = async (absence) => {
    try {
      const url = await signedPrivateDocumentUrl(absence.document_url)
      const motif = getMotifConfig(absence.reason)
      setViewingDocument({
        url,
        employeeName: `${absence.employees?.first_name} ${absence.employees?.last_name}`,
        absenceInfo: `${motif.emoji} ${motif.label} • ${formatDateFr(absence.start_date)} → ${formatDateFr(absence.end_date)}`
      })
    } catch (error) {
      toast.error(error.message)
    }
  }

  const handleViewRequestDocument = async (request) => {
    try {
      const url = await signedPrivateDocumentUrl(request.document_url)
      const leaveType = LEAVE_TYPES[request.leave_type] || LEAVE_TYPES.autre
      setViewingDocument({
        url,
        employeeName: `${request.employees?.first_name} ${request.employees?.last_name}`,
        absenceInfo: `${leaveType.emoji} ${leaveType.label} • ${formatDateFr(request.start_date)} → ${formatDateFr(request.end_date)}`
      })
    } catch (error) {
      toast.error(error.message)
    }
  }

  const handleExportCSV = () => {
    if (filteredAbsences.length === 0) { toast.error('Aucune donnée'); return }
    const headers = ['Employé', 'Matricule', 'Début', 'Fin', 'Jours décomptés', 'Jours calendaires', 'Fériés inclus', 'Motif', 'Statut', 'Conflit', 'Justificatif', 'Notes']
    const rows = filteredAbsences.map(a => {
      const conflict = getConflictForAbsence(a.id)
      const hSet = getHolidaySet(a.enterprise_id)
      const joursDecomptes = a.count_holidays_as_leave
        ? countCalendarDays(a.start_date, a.end_date)
        : HolidayService.countWorkingDays(a.start_date, a.end_date, hSet, true)
      const joursCalendaires = countCalendarDays(a.start_date, a.end_date)
      return [
        `${a.employees?.first_name || ''} ${a.employees?.last_name || ''}`,
        a.employees?.matricule || '',
        a.start_date,
        a.end_date,
        joursDecomptes,
        joursCalendaires,
        a.count_holidays_as_leave ? 'Oui' : 'Non',
        getMotifConfig(a.reason).label,
        a.status || 'approuve',
        conflict ? (conflict.status === 'pending' ? 'En attente' : conflict.status === 'resolved' ? 'Résolu' : 'Ignoré') : 'Aucun',
        a.document_url ? 'Oui' : 'Non',
        `"${(a.notes || '').replace(/"/g, '""')}"`
      ]
    })
    const csv = [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `absences_${new Date().toISOString().split('T')[0]}.csv`
    link.click()
    URL.revokeObjectURL(url)
    toast.success(`${filteredAbsences.length} ligne(s) exportée(s) 📁`)
  }

  const employeeHistory = useMemo(() => {
    if (!showEmployeeHistory) return { absences: [], stats: {}, totalJours: 0 }
    const empAbs = absences.filter(a => a.employee_id === showEmployeeHistory.id).sort((a, b) => new Date(b.start_date) - new Date(a.start_date))
    const statsByReason = {}
    empAbs.forEach(a => {
      const jours = a.count_holidays_as_leave
        ? countCalendarDays(a.start_date, a.end_date)
        : HolidayService.countWorkingDays(a.start_date, a.end_date, getHolidaySet(a.enterprise_id), true)
      statsByReason[a.reason] = (statsByReason[a.reason] || 0) + jours
    })
    const totalJours = empAbs.reduce((s, a) => {
      const jours = a.count_holidays_as_leave
        ? countCalendarDays(a.start_date, a.end_date)
        : HolidayService.countWorkingDays(a.start_date, a.end_date, getHolidaySet(a.enterprise_id), true)
      return s + jours
    }, 0)
    return { absences: empAbs, stats: statsByReason, totalJours }
  }, [showEmployeeHistory, absences, getHolidaySet])

  const resetFilters = () => {
    setSearchQuery('')
    setFilterMotif('all')
    setFilterStatus('all')
    setFilterTemporal('all')
    setFilterPeriod('all')
    setFilterConflict('all')
    setCustomDateFrom('')
    setCustomDateTo('')
    setSortBy('date_desc')
  }

  // La bannière ouvre directement le premier conflit exploitable, sans détour
  // par une liste filtrée : les faits utiles arrivent dans la modale d'arbitrage.
  const showPendingConflicts = () => {
    const next = findNextPendingConflict(conflicts, absences)
    if (!next) {
      toast.error('Aucun conflit associé à une absence disponible.')
      return
    }
    openConflictModal(next.absence, next.conflict)
  }

  // L'entreprise active décide des motifs visibles (globaux + les siens)
  const entrepriseActiveId = admin?.role === 'super_admin'
    ? selectedEntrepriseId
    : (admin?.selectedEnterprise?.id || admin?.enterprise_id)

  const entrepriseActivePourRail =
    entreprises.find((e) => e.id === selectedEntrepriseId)
    || (admin?.role !== 'super_admin' ? (entreprises[0] || null) : null)

  const changerEntrepriseDepuisRail = (choix) => {
    if (admin?.role !== 'super_admin') return
    const id = typeof choix === 'string' ? choix : choix?.id || 'all'
    if (id !== 'all' && !entreprises.some((ent) => ent.id === id)) return
    if (id === selectedEntrepriseId) return

    const entrepriseChoisie = entreprises.find((ent) => ent.id === id) || null
    const pays = entrepriseChoisie?.country_code || null
    setSelectedEntrepriseId(id)
    setPaysEntreprise(pays)
    setLeaveConfig({
      leave_days_per_month: tauxDefautConges(pays),
      annual_leave_cap: 30,
      leave_carry_over: false,
      leave_reference_date: 'hire_date',
    })
    setAbsences([])
    setEmployes([])
    setConflicts([])
    setLeaveRequests([])
    setLeaveBalancesPreview([])
    setHolidaysByEnterprise({})
    setHolidayMapsByEnterprise({})
    setLoading(true)
    setLoadingRequests(true)
    setLoadingLeaveBalancesPreview(id !== 'all')
    setShowConformiteConges(false)
    demandeDonneesAbsences.current += 1
    demandeDemandesConges.current += 1
    demandeConfigConges.current += 1
    demandeSoldesConges.current += 1
  }

  /*  L'écran d'attente est LA CARTE DES EMPLOYÉS (08/12 : « utilise cette même
      animation, juste retravaille ça comme dans la page employés ») — même plancher
      que Pauses et le Planning : la scène a le temps d'être vue, mais la page
      s'affiche dès que LA DONNÉE est là, jamais dès que le minuteur est passé.
      `checkingAccess` n'est plus un état de l'écran : la carte n'a qu'un titre, et
      c'est la page qui le choisit. */
  if (!accessChecked || (loading && absences.length === 0) || !minLoadingDone) {
    return (
      <AbsencesLoadingScreen
        darkMode={darkMode}
        dataReady={!loading}
        nomEntreprise={admin?.selectedEnterprise?.name || entrepriseActivePourRail?.name || ''}
        accessChecked={accessChecked}
        onSkip={() => {
          skipLoading()
          if (!accessChecked) return
          setLoading(false)
        }}
      />
    )
  }

  /* ═══ LE RAIL ET LA BARRE (demande du 08/12 : « RAMENE THE SIDEBAR ET LE
     RAIL DANS LA PAGE ABSENCE — n'oublie pas d'afficher les images respectives
     des entreprises dans la sidebar comme dans la page employées »).
     La page se rend elle-même sous <CoqueAdmin> : pas de route dédiée à
     modifier, et le rail se retrouve piloté par la MÊME fabrique de sections
     que la page Employés — `sectionsNavAdmin`, une liste pour toutes les
     pages, jamais un patron recopié.

     ⚠️ « comme dans la page employées » veut dire l'IMAGE de l'entreprise,
     pas sa lettre : `SelecteurEntreprise` lit `logo_url` (signé par
     `PhotoSignee`) sur les objets passés dans `entreprises`. C'est pour ça
     que `loadEntreprises` demande `*` et tourne aussi pour un admin non
     super : une requête qui ne rapporte pas `logo_url` laisse la lettre du
     nom, et on croit le logo perdu alors qu'il n'a jamais été demandé.
     (`entrepriseActiveId` et `entrepriseActivePourRail` se calculent plus haut,
     avant l'écran d'attente : la carte de chargement lit le nom de l'entreprise,
     et un `const` déclaré APRÈS ce `return` est dans sa zone morte — le premier
     rendu plantait d'un `ReferenceError`.) */
  const nomAdmin =
    `${admin?.first_name || ''} ${admin?.last_name || ''}`.trim() ||
    admin?.name || admin?.email || 'Administrateur'
  const sectionsNav = sectionsNavAdmin({
    admin,
    // Le module de CETTE page est déjà gardé plus haut (`checkAccess`) : le
    // rail, lui, montre toutes les rubriques — la page voisine est autorisée
    // ou non par sa propre porte, pas par un grisonnement ici.
    moduleActif: () => true,
  })
  const surDeconnexion = () => {
    localStorage.removeItem('admin')
    localStorage.removeItem('last_enterprise_id')
    navigate('/login')
  }

  return (
    <MotifsAbsenceProvider enterpriseId={entrepriseActiveId}>
    <>
      <style>{`
  /* ═══════════════════════════════════════════════════════════
     🧺 CE QUE CETTE BALISE SAIT FAIRE : les quatre images de mouvement que le
     JSX de la page appelle en inline, et les deux effets de survol des cartes
     qu'elle monte. Rien de plus.

     Le 26/12, elle portait encore neuf kilooctets d'héritage : « RESPONSIVE
     MOBILE — CORRECTIONS CRITIQUES », « AMÉLIORATION TACTILE », « CORRECTIONS
     OVERFLOW ». Ces trois rubriques choisissaient des sélecteurs que cette page
     n'écrit plus (.cal-day, .stats-grid, .modal-content, .filter-item, .search-box,
     .config-grid : vingt-huit d'entre eux ne sont montés par AUCUN composant du
     dépôt) — mais elles les écrivaient SANS PORTÉE. Une balise de page peignait
     donc l'application : dès que les Absences étaient montées, les stats de
     Pointages passaient en deux colonnes, « button { min-height: 44px !important } »
     enflait chaque pince du pli — dont l'aplomb se règle au pixel, case de
     30 et carré de 22 — et « body { overflow-x: hidden } » coupait le
     défilement du rail et du tableau. « Rends la page responsive » ne veut pas
     dire empiler les rustines : les cotes de repli du pli, de la tringle et de
     la pile de configuration vivent dans AbsencesAfroTech.css, à la largeur du
     composant qui les porte.
     ═══════════════════════════════════════════════════════════ */

  @keyframes fadeIn{from{opacity:0}to{opacity:1}}
  @keyframes slideUp{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:translateY(0)}}
  @keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}}
  @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}

  .afro-card{animation:slideUp .4s ease both}
  .absence-card-hover{transition:border-color .2s ease,transform .2s ease}
  .absence-card-hover:hover{border-color:var(--charte-encre);transform:translateY(-2px)}
  .cal-day-click{cursor:pointer;transition:transform .2s ease}
  .cal-day-click:hover{transform:scale(1.02)}
  .doc-view-btn{transition:background-color .2s ease}
  .doc-view-btn:hover{background:var(--charte-bordure)}

  @media (prefers-reduced-motion: reduce) {
    /* la page ne supprime pas le mouvement des AUTRES écrans — seule sa
       portée ; l'astérisque est là parce que la commande est inline, donc
       gagne contre toute feuille (aucun backtick ici : cette balise EST un
       gabarit, le caractère le fermerait) */
    .abs-page [style*='animation']{animation:none !important;opacity:1 !important}
  }
`}</style>

      <CoqueAdmin
        sidebar={
          <SidebarUnique
            admin={admin}
            sections={sectionsNav}
            nomAdmin={nomAdmin}
            initialeAdmin={(admin?.first_name || nomAdmin || 'A').charAt(0).toUpperCase()}
            darkMode={darkMode}
            surTheme={toggleTheme}
            surDeconnexion={surDeconnexion}
            entreprises={entreprises}
            entrepriseActive={entrepriseActivePourRail}
            surEntreprise={changerEntrepriseDepuisRail}
          />
        }
      >
      <div className="abs-page" data-theme={darkMode ? 'dark' : 'light'} style={S.container}>
        {/* ═══ LA SECTION DU HAUT — maquette `maquettes/absences-titre-C-chemise.png` ═══
            UNE chemise, pas une bande au-dessus d'une rangée : les trois onglets de
            section sortent du bord haut de la feuille, et l'onglet ouvert y est SOUDÉ
            (sa pâte est celle de la feuille, sa bordure du bas n'existe pas). La feuille
            porte l'empreinte, le titre et les deux commandes ; dessous, c'est déjà la poutre.
            Ce qui n'est plus là : le rail de raccourcis, la lune, la lisière de bogolan
            (27/11), et le conteneur propre des onglets — deux bordures, deux fonds et
            deux rayons économisés. */}
        <AbsencesChemise
          voyant={{ ...voyantAbsences, onConsulter: () => {
            setActiveTab('demandes')
            setRequestFilter('en_attente')
            rejoindreListeMessager('.abs-demandes')
          } }}
          titre="En-Check · ABSENCES & CONGÉS"
          sousTitre="Congés, maladies, formations et justificatifs"
          onglets={[
            { id: 'absences', libelle: 'Absences' },
            {
              id: 'demandes',
              libelle: 'Demandes employés',
              compte: pendingRequestsCount > 0 ? pendingRequestsCount : leaveRequests.length,
              alerte: pendingRequestsCount > 0,
            },
            { id: 'config_conges', libelle: 'Configuration congés' },
          ]}
          ongletActif={activeTab}
          surChoixOnglet={setActiveTab}
          surRetour={surRetour}
          kpiVisibles={kpiVisibles}
          surChangerKpiVisibles={activeTab === 'absences' ? setKpiVisibles : undefined}
          surExporter={handleExportCSV}
          surDeclarer={() => handleAdd()}
        />

        <main style={S.main}>
          {/* 2. LA POUTRE (maquette `maquettes/absences-raccord-R1-poutre.png`, 2/12) :
              les sept pancartes — les six compteurs et le solde — pendent AU BORD DU BAS
              de la chemise, plus de bloc entre les deux. Les trois onglets de section
              restent soudés au bord haut de la feuille (28/11). */}

          {activeTab === 'absences' && (
            <>
              <AbsencesKpiCards
                visibles={kpiVisibles}
                absences={absences}
                employes={employes}
                conflitsEnAttente={stats.conflitsPending}
                soldesParEmploye={soldesParEmploye}
                plafondConges={leaveConfig.annual_leave_cap || 30}
                jours={transat.jours}
                retour={transat.retour}
                onVoirConflits={showPendingConflicts}
                onVoirDemandes={() => setActiveTab('demandes')}
              />

              {pendingConflictTargets.length > 0 && (
                <section className="abs-conflit-banniere" role="status" aria-live="polite" data-testid="abs-conflits-banniere">
                  <div className="abs-conflit-banniere-sceau" aria-hidden="true">
                    <AlertTriangle size={25} />
                  </div>
                  <div className="abs-conflit-banniere-copy">
                    <p className="abs-conflit-banniere-titre">
                      {pendingConflictTargets.length} conflit{pendingConflictTargets.length > 1 ? 's' : ''} pointage / absence à arbitrer
                    </p>
                    <p className="abs-conflit-banniere-texte">
                      Une présence a été pointée pendant une absence déclarée. Vérifiez les faits avant de décider.
                    </p>
                  </div>
                  <span className="abs-conflit-banniere-compteur" aria-label={`Premier conflit sur ${pendingConflictTargets.length}`}>
                    1 sur {pendingConflictTargets.length}
                  </span>
                  <button type="button" onClick={showPendingConflicts} className="abs-conflit-banniere-action" data-testid="abs-arbitrer-prochain-conflit">
                    <span>Arbitrer le prochain conflit</span>
                    <ChevronRight size={20} aria-hidden="true" />
                  </button>
                </section>
              )}

              {/* LA BARRE D'OUTILS, À LA COTE (12/12). Elle était écrite en `style`
                  inline — coins de douze, fond blanc flottant, ambre d'accent : un
                  morceau d'une autre page posé au-dessus de la grille, et le
                  fondateur l'a signalée comme une section à reprendre (« il faut
                  retravailler cette section »). Les trois boîtes prennent donc les
                  cotes de la feuille : règle de trois, encre, coin de plaque, aucun
                  relief. Un seul écritage maintenant : `abs-outils*` dans
                  `AbsencesAfroTech.css`. */}
              <div className="toolbar-top abs-outils">
                <div className="abs-toolbar-left abs-outils-gauche">
                  <div className="abs-outils-boite abs-outils-champ">
                    <Search size={16} aria-hidden="true" />
                    <input type="text" aria-label="Rechercher un employé" placeholder="Rechercher un employé..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
                    {searchQuery && <button type="button" className="abs-outils-vider" aria-label="Effacer la recherche" onClick={() => setSearchQuery('')}><X size={14} /></button>}
                  </div>
                </div>
                <div className="abs-toolbar-right abs-outils-droite">
                  {/* Le compte « N absences / M » ne se paie plus une ligne pour lui
                      (13/12 : « optimise l'espace pour moins scroller ») : le
                      plateau écrit déjà le bilan de la période, et un nombre écrit
                      deux fois se contredit à la première retouche. Il se range en
                      tête de la rive droite du bandeau, et n'existe que là où il
                      est la SEULE mesure — la liste et le mois. */}
                  {viewMode !== 'planning' && (
                    <div className="abs-outils-compte" data-testid="abs-compte-ligne">
                      {filteredAbsences.length} absence{filteredAbsences.length > 1 ? 's' : ''}
                      {filteredAbsences.length !== absences.length && <span className="abs-outils-compte-total"> / {absences.length}</span>}
                    </div>
                  )}
                  <button type="button" className="abs-outils-pince" aria-label="Afficher les filtres" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}><Filter size={18} /></button>
                  <div className="abs-outils-vues" role="group" aria-label="Mode d'affichage">
                    <button type="button" className="abs-outils-vue" aria-pressed={viewMode === 'planning'} onClick={() => setViewMode('planning')} title="Planning — calendrier par employé"><CalendarDays size={15} /><span>Planning</span></button>
                    <button type="button" className="abs-outils-vue" aria-pressed={viewMode === 'calendar'} onClick={() => setViewMode('calendar')} title="Mois — grille du mois"><Calendar size={15} /><span>Mois</span></button>
                    <button type="button" className="abs-outils-vue" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')} title="Liste — cartes détaillées"><List size={15} /><span>Liste</span></button>
                  </div>
                  {/* Export et « + Déclarer » ne sont plus ici : la maquette validée
                      les garde sur la seule ligne d'en-tête (juste au-dessus du
                      cadre), où ils existent déjà — `handleExportCSV` et `handleAdd`
                      étaient branchés deux fois, ils ne le sont plus qu'une. */}
                </div>
              </div>

              {viewMode === 'list' && filterConflict === 'with_conflict' && (
                <div className="abs-couture-alerte" role="status" aria-live="polite" data-testid="abs-conflits-resultats">
                  <AlertTriangle size={20} color="var(--abs-orange)" aria-hidden="true" />
                  <p style={{ color: 'var(--abs-orange)', fontSize: 14, fontWeight: 600, margin: 0 }}>
                    {filteredAbsences.length > 0
                      ? `Conflits en attente : ${stats.conflitsPending} · Absences concernées : ${filteredAbsences.length}. Ouvrez l'action d'arbitrage sur une carte.`
                      : 'Aucun conflit en attente associé aux absences chargées.'}
                  </p>
                </div>
              )}

              {showFilters && (
                <div className="filters-panel" style={S.filtersPanel}>
                  <div style={S.filterItem}>
                    <label style={S.filterLabel}>Motif</label>
                    <AbsencesSelectMotifs value={filterMotif} onChange={setFilterMotif} style={S.filterSelectSmall} />
                  </div>
                  <div style={S.filterItem}>
                    <label style={S.filterLabel}>Statut</label>
                    <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={S.filterSelectSmall}>
                      <option value="all">Tous</option>
                      <option value="en_attente">⏳ En attente</option>
                      <option value="approuve">✅ Approuvé</option>
                      <option value="refuse">❌ Refusé</option>
                    </select>
                  </div>
                  <div style={S.filterItem}>
                    <label style={S.filterLabel}>État</label>
                    <select value={filterTemporal} onChange={e => setFilterTemporal(e.target.value)} style={S.filterSelectSmall}>
                      <option value="all">Tous</option>
                      <option value="en_cours">🔶 En cours</option>
                      <option value="a_venir">🔵 À venir</option>
                      <option value="passee">⚪ Terminée</option>
                    </select>
                  </div>
                  <div style={S.filterItem}>
                    <label style={S.filterLabel}>Conflit</label>
                    <select value={filterConflict} onChange={e => setFilterConflict(e.target.value)} style={S.filterSelectSmall}>
                      <option value="all">Tous</option>
                      <option value="with_conflict">⚠ Avec conflit</option>
                      <option value="no_conflict">✓ Sans conflit</option>
                    </select>
                  </div>
                  <div style={S.filterItem}>
                    <label style={S.filterLabel}>Période</label>
                    <select value={filterPeriod} onChange={e => setFilterPeriod(e.target.value)} style={S.filterSelectSmall}>
                      <option value="all">Toutes</option>
                      <option value="this_month">Ce mois</option>
                      <option value="last_month">Mois dernier</option>
                      <option value="this_year">Cette année</option>
                      <option value="custom">Personnalisé</option>
                    </select>
                  </div>
                  <div style={S.filterItem}>
                    <label style={S.filterLabel}>Trier</label>
                    <select value={sortBy} onChange={e => setSortBy(e.target.value)} style={S.filterSelectSmall}>
                      <option value="date_desc">Date ↓</option>
                      <option value="date_asc">Date ↑</option>
                      <option value="name_asc">Nom A→Z</option>
                      <option value="name_desc">Nom Z→A</option>
                      <option value="duration_desc">Durée ↓</option>
                    </select>
                  </div>
                  {filterPeriod === 'custom' && (
                    <>
                      <div style={S.filterItem}>
                        <label style={S.filterLabel}>Du</label>
                        <input type="date" value={customDateFrom} onChange={e => setCustomDateFrom(e.target.value)} style={S.filterSelectSmall} />
                      </div>
                      <div style={S.filterItem}>
                        <label style={S.filterLabel}>Au</label>
                        <input type="date" value={customDateTo} onChange={e => setCustomDateTo(e.target.value)} style={S.filterSelectSmall} />
                      </div>
                    </>
                  )}
                  <button onClick={resetFilters} style={S.resetBtn}><RefreshCw size={14} /> Réinitialiser</button>
                </div>
              )}

              {/* Le dock « Motifs à glisser-déposer » est enlevé de la vue (9/12,
                  à la demande du fondateur) : les sept pinces de la tringle
                  portent le même motif et se glissent sur une ligne. La page n'a
                  plus à ménager une colonne pour un panneau qui répétait une
                  rangée de la tringle. */}
              {viewMode === 'planning' && (
                <AbsencesCalendrier
                  absences={absences}
                  employes={employésDuChamp}
                  darkMode={darkMode}
                  annee={calendarDate.getFullYear()}
                  mois={calendarDate.getMonth()}
                  onChangerMois={(delta) => {
                    setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + delta, 1))
                    setSelectedCalendarDay(null)
                  }}
                  getHolidaySet={getHolidaySet}
                  soldesConges={calendarDate.getFullYear() === anneeSoldes
                    ? Object.fromEntries(leaveBalancesPreview.map(b => [b.employee_id, b]))
                    : null}
                  conflitParAbsence={conflitParAbsence}
                  onModifier={handleEdit}
                  onChangerStatut={(a, statut) => handleStatusChange(a.id, statut)}
                  onVoirDocument={handleViewDocument}
                  onSupprimer={(a) => confirmDelete(a.id)}
                  onDeclarer={handleAdd}
                  onDeposerMotif={({ employeeId, dateIso, motifId }) =>
                    handleAdd({ employee_id: employeeId, start_date: dateIso, end_date: dateIso, reason: motifId })
                  }
                />
              )}

              {viewMode === 'list' && (
                <>
                  <div className="abs-list" style={S.list}>
                    {paginatedAbsences.length === 0 ? (
                      <div style={S.empty}>
                        <CalendarOff size={48} color="var(--abs-text-soft)" style={{ marginBottom: 16 }} />
                        <p style={S.emptyTitle}>Aucune absence trouvée</p>
                        <p style={S.emptySubtitle}>
                          {filterConflict === 'with_conflict'
                            ? 'Aucun conflit en attente à afficher.'
                            : searchQuery || filterMotif !== 'all' ? 'Modifiez vos filtres' : 'Aucune absence enregistrée'}
                        </p>
                      </div>
                    ) : paginatedAbsences.map((abs, i) => (
                      <AbsenceCard
                        key={abs.id}
                        absence={abs}
                        admin={admin}
                        onEdit={handleEdit}
                        onDelete={confirmDelete}
                        onStatusChange={handleStatusChange}
                        onViewDocument={handleViewDocument}
                        onManageConflict={openConflictModal}
                        conflict={getConflictForAbsence(abs.id)}
                        index={i}
                        holidaySet={getHolidaySet(abs.enterprise_id)}
                        holidayMapByDate={getHolidayMap(abs.enterprise_id)}
                      />
                    ))}
                  </div>
                  {totalPages > 1 && (
                    <div style={S.pagination}>
                      <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} style={{ ...S.pageBtn, opacity: currentPage === 1 ? .3 : 1 }}><ChevronLeft size={18} /></button>
                      <span style={{ color: 'var(--abs-text-soft)', fontSize: 13 }}>{currentPage} / {totalPages}</span>
                      <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} style={{ ...S.pageBtn, opacity: currentPage === totalPages ? .3 : 1 }}><ChevronRight size={18} /></button>
                    </div>
                  )}
                </>
              )}

              {viewMode === 'calendar' && (
                <div className="abs-month-panel" style={S.calContainer}>
                  <div style={S.calHeader}>
                    <button onClick={() => { setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1)); setSelectedCalendarDay(null) }} style={S.calNavBtn}><ChevronLeft size={20} /></button>
                    <h3 style={S.calTitle}>{calendarDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</h3>
                    <button onClick={() => { setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1)); setSelectedCalendarDay(null) }} style={S.calNavBtn}><ChevronRight size={20} /></button>
                  </div>
                  <div className="abs-month-grid" style={S.calGrid}>
                    {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <div key={i} style={S.calDayHeader}>{d}</div>)}
                    {calendarData.map((cell, idx) => {
                      if (!cell) return <div key={`e${idx}`} style={S.calDayEmpty} />
                      const todayStr = new Date().toISOString().split('T')[0]
                      const isToday = cell.date === todayStr
                      const hasAbs = cell.absences.length > 0
                      const isSelected = selectedCalendarDay?.date === cell.date
                      const isWeekend = new Date(cell.date + 'T12:00:00Z').getUTCDay() === 0 || new Date(cell.date + 'T12:00:00Z').getUTCDay() === 6
                      const hasConflictOnDay = cell.absences.some(a => { const c = getConflictForAbsence(a.id); return c && c.status === 'pending' })

                      return (
                        <div
                          key={cell.date}
                          className={`abs-month-day ${hasAbs ? 'cal-day-click' : ''}`}
                          onClick={() => hasAbs && setSelectedCalendarDay(isSelected ? null : cell)}
                          style={{
                            ...S.calDay,
                            ...(isWeekend ? S.calDayWeekend : {}),
                            ...(isToday ? S.calDayToday : {}),
                            ...(hasAbs ? S.calDayHasAbs : {}),
                            ...(isSelected ? S.calDaySelected : {}),
                            ...(hasConflictOnDay ? { borderColor: 'rgba(249,115,22,.4)' } : {}),
                            ...(cell.isHoliday ? { background: 'rgba(139,92,246,0.05)', borderColor: 'rgba(139,92,246,0.18)' } : {})
                          }}
                        >
                          <div style={S.calDayTop}>
                            <span style={{ ...S.calDayNum, ...(isToday ? { color: 'var(--abs-amber)' } : {}) }}>{cell.day}</span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              {cell.isHoliday && <span style={{ fontSize: 10 }}>🎌</span>}
                              {hasAbs && <span style={S.calAbsCount}>{cell.absences.length}</span>}
                            </div>
                          </div>

                          {cell.isHoliday && (
                            <div style={{ fontSize: 9, color: 'var(--abs-violet)', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {cell.holiday?.name}
                            </div>
                          )}

                          {hasAbs && (
                            <div style={S.calEmpList}>
                              {cell.absences.slice(0, 3).map((a, i) => {
                                const mc = getMotifConfig(a.reason)
                                const c = getConflictForAbsence(a.id)
                                return (
                                  <div key={i} style={S.calEmpItem}>
                                    <div style={{ ...S.calEmpDot, background: c && c.status === 'pending' ? '#F97316' : mc.color }} />
                                    <span style={S.calEmpName}>{a.employees?.first_name} {a.employees?.last_name?.[0]}.</span>
                                  </div>
                                )
                              })}
                              {cell.absences.length > 3 && <span style={S.calMore}>+{cell.absences.length - 3} autres</span>}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  {selectedCalendarDay && selectedCalendarDay.absences.length > 0 && (
                    <div style={S.calDetail}>
                      <div style={S.calDetailHeader}>
                        <span style={S.calDetailTitle}>📅 {formatDateLong(selectedCalendarDay.date)}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {selectedCalendarDay.isHoliday && (
                            <span style={{ background: 'rgba(139,92,246,0.12)', color: 'var(--abs-violet)', padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
                              🎌 {selectedCalendarDay.holiday?.name}
                            </span>
                          )}
                          <span style={S.calDetailCount}>{selectedCalendarDay.absences.length} absent{selectedCalendarDay.absences.length > 1 ? 's' : ''}</span>
                          <button onClick={() => setSelectedCalendarDay(null)} style={S.calDetailClose}><X size={16} /></button>
                        </div>
                      </div>
                      <div style={S.calDetailList}>
                        {selectedCalendarDay.absences.map((a, i) => {
                          const mc = getMotifConfig(a.reason)
                          const conflict = getConflictForAbsence(a.id)
                          return (
                            <div key={i} style={S.calDetailItem}>
                              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(245,158,11,.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                                {a.employees?.photo_url
                                  ? <img src={a.employees.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 10 }} />
                                  : <User size={18} color="var(--abs-amber)" />}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <p style={S.calDetailName}>{a.employees?.first_name} {a.employees?.last_name}</p>
                                <p style={S.calDetailMeta}>{a.employees?.matricule} · {formatDateFr(a.start_date)} → {formatDateFr(a.end_date)}</p>
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                                <div style={{ ...S.calDetailBadge, background: mc.bg, color: 'var(--abs-text)', border: `1px solid color-mix(in srgb, ${mc.color} 25%, transparent)` }}>{mc.emoji} {mc.label}</div>
                                {conflict && conflict.status === 'pending' && (
                                  <div style={{ ...S.calDetailBadge, background: 'color-mix(in srgb, var(--abs-orange) 12%, transparent)', color: 'var(--abs-orange)', border: '1px solid color-mix(in srgb, var(--abs-orange) 30%, transparent)', fontSize: 9 }}>⚠ Conflit</div>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <div style={S.calLegend}>
                    <AbsencesLegendeMotifs
                      styleItem={S.calLegendItem}
                      styleDot={S.calLegendDot}
                      styleLabel={S.calLegendLabel}
                      extra={[
                        { id: 'conflit', couleur: '#F97316', texte: 'Conflit RH' },
                        { id: 'ferie', texte: 'Jour férié', emoji: '🎌' },
                      ]}
                    />
                  </div>
                </div>
              )}
            </>
          )}

          {/* LE FIL tient cet onglet, vide ou plein (reprise du 8/12 au soir) :
              l'état vide était un panneau pointillé posé à la place du dessin,
              si bien qu'une entreprise sans demande ne voyait jamais la figure.
              Le fil se tend aussi sans linge — c'est même là qu'on voit le crochet
              et la corde, et le « + Déclarer » du haut de bande est ce qu'on a
              de mieux à proposer à un fil vide. */}
          {activeTab === 'demandes' && (
            <div className="abs-demandes">
              {/* LE RANG DES DEMANDES (08/12 : « retravaille cette section »). Une
                  seule file : l'alerte à gauche, les quatre statuts à droite, une
                  règle d'encre de trois pixels entre les deux — la règle du
                  plateau, pas un filet pointillé et pas un second bandeau. Les
                  pastilles sont les pinces de la grille : carrées, cerclées,
                  pleines d'argile quand elles sont en main. Le rouge est réservé à
                  l'alerte, parce qu'une pastille de filtre n'a rien à signaler. */}
              <div className="abs-demandes-rang">
                {pendingRequestsCount > 0 && (
                  <div className="abs-demandes-segment abs-demandes-alerte">
                    <span className="abs-demandes-sceau" aria-hidden="true"><Inbox size={16} /></span>
                    <div>
                      <p className="abs-demandes-alerte-nombre">
                        <span className="abs-demandes-compte">{pendingRequestsCount}</span>{' '}
                        demande{pendingRequestsCount > 1 ? 's' : ''} en attente de validation
                      </p>
                      <p className="abs-demandes-alerte-note">Les employés attendent votre réponse</p>
                    </div>
                  </div>
                )}

                <div className="abs-demandes-segment abs-demandes-filtres" data-testid="abs-demandes-filtres" role="group" aria-label="Filtrer les demandes par statut">
                  {[
                    { key: 'all', label: '📨 Toutes' },
                    { key: 'en_attente', label: '⏳ En attente' },
                    { key: 'approuve', label: '✅ Approuvées' },
                    { key: 'refuse', label: '❌ Refusées' },
                  ].map(f => {
                    const count = f.key === 'all' ? leaveRequests.length : leaveRequests.filter(r => r.status === f.key).length
                    return (
                      <button
                        key={f.key}
                        type="button"
                        className="abs-demandes-pastille"
                        data-testid={`abs-demande-filtre-${f.key}`}
                        aria-pressed={requestFilter === f.key}
                        onClick={() => setRequestFilter(f.key)}
                      >
                        <span>{f.label}</span>
                        <span className="abs-demandes-compte">{count}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {loadingRequests ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '60px' }}>
                  <div style={{ width: 40, height: 40, border: '3px solid var(--abs-line-soft)', borderTopColor: 'var(--abs-amber)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                  <p style={{ color: 'var(--abs-text-faint)', marginTop: 12, fontSize: 14 }}>Chargement...</p>
                </div>
              ) : (
                <>
                  <AbsencesFil
                    demandes={filteredRequests}
                    filtre={requestFilter}
                    conflitsParDemande={conflitsParDemande}
                    feriers={getHolidaySet}
                    soldes={soldesDuFil}
                    enMain={ficheEnMain}
                    surChoisir={(id) => setFicheEnMain((d) => (d === id ? null : id))}
                    surDeclarer={() => handleAdd()}
                    surApprouver={(d) => openReviewModal(d, 'approuve')}
                    surRefuser={(d) => openReviewModal(d, 'refuse')}
                    surDocument={handleViewRequestDocument}
                  />

                  {/* CE QUI EST DÉTACHÉ SE POSE. La fiche en main est la seule
                      présentation détaillée de la demande : `DemandeCongeCard`,
                      avec ses boutons et ses pièces jointes, posée sous le fil.
                      Rien n'est dupliqué — la fiche pendue ne montre que ce
                      qu'il faut pour reconnaître le linge. */}
                  {ficheEnMain && (() => {
                    const demande = leaveRequests.find(r => String(r.id) === String(ficheEnMain))
                    if (!demande) return null
                    return (
                      <div className="abs-fil-table" data-testid="abs-fil-table">
                        <div className="abs-fil-table-tete">
                          <p className="abs-fil-table-legende">La fiche en main · posée sur la table</p>
                          <button
                            type="button"
                            className="abs-fil-table-reprendre"
                            onClick={() => setFicheEnMain(null)}
                          >
                            Rependre la fiche
                          </button>
                        </div>
                        <DemandeCongeCard
                          demande={demande}
                          cleJour={cleJourLocal}
                          fmtDate={formaterDateCourte}
                          busy={submittingReview && selectedRequest?.id === demande.id}
                          onVoir={ouvrirDemande}
                          onApprouver={(d) => openReviewModal(d, 'approuve')}
                          onRefuser={(d) => openReviewModal(d, 'refuse')}
                          onSupprimer={confirmDeleteRequest}
                        />
                      </div>
                    )
                  })()}
                </>
              )}
            </div>
          )}


                    {activeTab === 'config_conges' && (
            <div className="abs-config-pile" data-testid="abs-config-pile">
              <AbsencesMotifsManager absences={absences} />

              {/* UNE SEULE CARTE pour les réglages et leur recalcul : la carte
                  « Recalcul des soldes » était une QUATRIEME feuille cerclée pour
                  un titre, une phrase et un bouton — un pied de carte dit la même
                  chose pour trois pixels d'encre. » */}
              <section className="abs-config-carte">
                <header className="abs-config-tete">
                  <div>
                    <h3>Configuration des congés</h3>
                    <p className="abs-config-note">
                      Ces paramètres servent à l’espace employé, aux fiches de paie et au calcul des soldes ci-dessous.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="abs-config-action abs-config-action-secondaire" onClick={() => setShowConformiteConges(true)} aria-label="Voir la conformité légale des congés">
                      <Scale size={16} /><span>Conformité</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    className="abs-config-action"
                    onClick={handleSaveLeaveConfig}
                    disabled={savingLeaveConfig}
                  >
                    {savingLeaveConfig ? <RefreshCw size={16} /> : <Save size={16} />}
                    <span>{savingLeaveConfig ? 'Enregistrement…' : 'Enregistrer'}</span>
                  </button>
                </header>

                <div className="abs-config-grille">
                  <label className="abs-config-champ">
                    <span className="abs-config-etiquette">Jours acquis par mois</span>
                    <input
                      type="number"
                      step="0.25"
                      value={leaveConfig.leave_days_per_month}
                      onChange={e => setLeaveConfig(prev => ({ ...prev, leave_days_per_month: e.target.value }))}
                      placeholder={String(tauxDefautConges(paysEntreprise))}
                    />
                    <span className="abs-config-aide">
                      <span className="abs-config-mono">
                        {(12 * (parseFloat(leaveConfig.leave_days_per_month) || 0)).toFixed(1)} j
                      </span>{' '}
                      sur une année pleine
                    </span>
                  </label>

                  {/*  ⚖️ ROUND 176 — CE QUE LA LOI EXIGE, FACE À CE QUI EST RÉGLÉ.
                       ⚠️ Placé SOUS le taux d'acquisition, parce que c'est le
                          seul endroit où l'écart se lit sans chercher. Un
                          avertissement relégué en bas de page ne serait pas
                          vu par la personne qui change le chiffre. */}
                  {(() => {
                    const constat = confronterCongesAuPlancher(paysEntreprise, leaveConfig)
                    if (!constat.connu) return null
                    const enDessous = constat.sens === 'INFRACTION'
                    return (
                      <div
                        className={`abs-config-plancher${enDessous ? ' abs-config-plancher--alerte' : ''}`}
                        role={enDessous ? 'alert' : undefined}
                      >
                        <span className="abs-config-plancher-titre">
                          {enDessous
                            ? 'En dessous du plancher légal'
                            : constat.sens === 'FAVORABLE'
                              ? 'Plus favorable que la loi'
                              : 'Au plancher légal'}
                        </span>
                        <p>{constat.texte}</p>
                        <p className="abs-config-plancher-source">
                          {constat.pays} · {constat.article || 'art. 158'}
                          {constat.plafondLegal
                            ? ` · plafond légal ${constat.plafondLegal} j`
                            : ''}
                        </p>
                      </div>
                    )
                  })()}

                  <label className="abs-config-champ">
                    <span className="abs-config-etiquette">Plafond annuel</span>
                    <input
                      type="number"
                      value={leaveConfig.annual_leave_cap}
                      onChange={e => setLeaveConfig(prev => ({ ...prev, annual_leave_cap: e.target.value }))}
                      placeholder="30"
                    />
                    <span className="abs-config-aide">
                      Au-delà, l’acquisition s’arrête — une année pleine vaut{' '}
                      <span className="abs-config-mono">
                        {(12 * (parseFloat(leaveConfig.leave_days_per_month) || 0)).toFixed(1)} j
                      </span>
                    </span>
                  </label>

                  {/* « Méthode d’acquisition des congés » était une note sous le
                      champ, alors qu'elle ne faisait que RENOMMER l'étiquette du
                      dessus : le titre du groupe est l'étiquette, la note dit ce
                      que le choix change. */}
                  <fieldset className="abs-config-champ" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
                    <legend>Référence de calcul</legend>
                    <select
                      value={leaveConfig.leave_reference_date}
                      onChange={e => setLeaveConfig(prev => ({ ...prev, leave_reference_date: e.target.value }))}
                    >
                      <option value="hire_date">Depuis la date d’embauche</option>
                      <option value="calendar_year">Année civile</option>
                    </select>
                    <span className="abs-config-aide">
                      Date d’embauche : chacun acquiert à partir de son premier jour. Année civile : tous acquièrent du 1er janvier.
                    </span>
                  </fieldset>
                </div>

                <label className="abs-config-bascule">
                  <input
                    type="checkbox"
                    checked={leaveConfig.leave_carry_over}
                    onChange={e => setLeaveConfig(prev => ({ ...prev, leave_carry_over: e.target.checked }))}
                  />
                  <span>
                    <span className="abs-config-bascule-strong">Autoriser le report des congés N-1</span>
                    <span className="abs-config-bascule-note">
                      Si activé, le solde positif de l’année précédente est reporté automatiquement.
                    </span>
                  </span>
                </label>

                <footer className="abs-config-pied">
                  <span className="abs-config-note">
                    Le recalcul relit les absences VALIDÉES de l’année pour tous les employés actifs de l’entreprise.
                  </span>
                  <button
                    type="button"
                    className="abs-config-action abs-config-action-secondaire"
                    onClick={handleRecalculateLeaveBalances}
                    disabled={recalculatingBalances}
                  >
                    <RefreshCw size={16} />
                    <span>{recalculatingBalances ? 'Recalcul…' : 'Recalculer tous les soldes'}</span>
                  </button>
                </footer>
              </section>

              <section className="abs-config-carte">
                <header className="abs-config-tete">
                  <div>
                    <h3>Soldes de congés {anneeSoldes}</h3>
                    <p className="abs-config-note">
                      Jours ouvrés, absences approuvées seulement, employés actifs. Sous chaque nombre, sa fabrication :
                      acquis = taux mensuel × mois travaillés, solde = acquis + report − pris − attente.
                    </p>
                  </div>
                  {!loadingLeaveBalancesPreview && leaveBalancesPreview.length > 0 && (
                    <div className="abs-soldes-repere">
                      <button type="button" className="abs-config-action abs-config-action-secondaire" onClick={() => setShowCalculConges(true)} aria-label="Voir le calcul du solde">
                        <Clock size={16} /><span>Calcul</span>
                      </button>
                      <span className="abs-demandes-compte">{leaveBalancesPreview.length} employé{leaveBalancesPreview.length > 1 ? 's' : ''}</span>
                      <span className="abs-config-note">{datesDeRecalcul(leaveBalancesPreview)}</span>
                    </div>
                  )}
                </header>

                {loadingLeaveBalancesPreview ? (
                  <div className="abs-config-note" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <RefreshCw size={20} style={{ animation: 'spin 0.8s linear infinite' }} />
                    <span>Chargement des soldes…</span>
                  </div>
                ) : leaveBalancesPreview.length === 0 ? (
                  <div style={S.emptyMini}>
                    <CalendarDays size={20} color='var(--abs-text-faint)' />
                    <span>Aucun solde disponible. Lancez un recalcul.</span>
                  </div>
                ) : (
                  <div className="abs-soldes-table" data-testid="abs-soldes-liste" role="region" aria-label="Soldes de congés, tableau défilant" tabIndex={0}>
                    <div className="abs-soldes-ligne abs-soldes-tete">
                      <span>Employé</span>
                      <span className="abs-soldes-col">Acquis</span>
                      <span className="abs-soldes-col">Pris</span>
                      <span className="abs-soldes-col">En attente</span>
                      <span className="abs-soldes-col">Solde</span>
                    </div>

                    {leaveBalancesPreview.map((item, index) => {
                      const acquis = item.total_acquired || 0
                      const pris = item.total_taken || 0
                      const attente = item.total_pending || 0
                      const pct = acquis > 0 ? Math.min(100, Math.round((pris / acquis) * 100)) : 0
                      const solde = item.balance || 0
                      const initiales = `${item.employees?.first_name?.[0] || ''}${item.employees?.last_name?.[0] || ''}`.toUpperCase()
                      return (
                        <div
                          key={item.id || `${item.employee_id}-${index}`}
                          className="abs-soldes-ligne"
                          data-testid="abs-solde-ligne"
                          data-employe={item.employee_id}
                        >
                          <div className="abs-soldes-identité">
                            {item.employees?.photo_url
                              ? <img className="abs-soldes-sceau abs-soldes-sceau--photo" src={item.employees.photo_url} alt="" />
                              : <span className="abs-soldes-sceau" aria-hidden="true">{initiales}</span>}
                            <span className="abs-soldes-identité-nom">
                              <span className="abs-soldes-nom" title={`${item.employees?.first_name || ''} ${item.employees?.last_name || ''}`}>
                                {item.employees?.first_name} {item.employees?.last_name}
                              </span>
                              <span className="abs-soldes-matricule">
                                {item.employees?.matricule || '—'}
                                {item.employees?.department ? ` · ${item.employees.department}` : ''}
                              </span>
                            </span>
                          </div>

                          {/* la fabrication est lue dans la base (`calculation_details`),
                              pas rejouée ici : rejouée, elle contredit le nombre dès que
                              la page tourne un autre jour de l'année */}
                          <div className="abs-soldes-nombre">
                            <span className="abs-soldes-chiffre">{acquis} j</span>
                            <span className="abs-soldes-fabrication" title={fabricationSolde(item)}>{fabricationSolde(item)}</span>
                          </div>

                          <div className="abs-soldes-nombre">
                            <span className="abs-soldes-chiffre">{pris} j</span>
                            <span className="abs-soldes-jauge" title={`${pct} % de l’acquis pris`}>
                              <span className="abs-soldes-jauge-plein" data-plein={pct >= 100 ? 'vrai' : 'faux'} style={{ width: `${pct}%` }} />
                            </span>
                          </div>

                          <div className="abs-soldes-nombre">
                            <span className="abs-soldes-chiffre">{attente} j</span>
                            {Number(item.pending_calendar_days) > attente && (
                              <span className="abs-soldes-fabrication">{item.pending_calendar_days} j calendaires</span>
                            )}
                          </div>

                          <div className="abs-soldes-nombre">
                            <span className="abs-soldes-solde" data-negatif={solde < 0 ? 'vrai' : 'faux'}>{solde} j</span>
                            <span className="abs-soldes-fabrication" title={fabricationSoldeNette(item)}>{fabricationSoldeNette(item)}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </main>

        {/* ═══ MODAL AJOUT/MODIF ABSENCE ═══ */}
        <AbsenceFormulaire
          darkMode={darkMode}
          ouvert={showModal}
          valeurs={formData}
          onChanger={(patch) => setFormData((precedent) => ({ ...precedent, ...patch }))}
          onFermer={() => { if (!uploading) { setShowModal(false); setAccidentOrigine(null) } }}
          onEnregistrer={handleSave}
          employes={accidentOrigine ? employes.filter(e => e.id === accidentOrigine.employee_id) : employes}
          origineAccident={!!accidentOrigine}
          edition={!!editingAbsence}
          uploading={uploading}
          joursDecomptes={getModalLeaveCount()}
          joursCalendaires={
            formData.start_date && formData.end_date && formData.end_date >= formData.start_date
              ? countCalendarDays(formData.start_date, formData.end_date)
              : 0
          }
          feries={getModalHolidaysInRange().map((d) => ({ date: d, nom: getModalHolidayMap().get(d)?.name || null }))}
          chevauchement={overlapWarning}
          solde={(() => {
            // Le solde affiché ici est celui des SOLDES, pas `plafond − pris` : le
            // plafond n'est qu'un maximum, et l'annoncer comme un reste faisait dire
            // « Reste 30 sur 30 » à un employé qui en avait 24 (09/12/2026). Sans solde
            // calculé, `null` : le bloc se tait au lieu d'inventer.
            const id = formData.employee_id
            const lu = id && soldesParEmploye && formData.start_date?.slice(0, 4) === String(anneeSoldes) && formData.end_date?.slice(0, 4) === String(anneeSoldes) ? soldesParEmploye[id] : null
            if (lu == null || !Number.isFinite(Number(lu))) return null
            return {
              pris: joursPrisParEmploye[id] ?? 0,
              plafond: leaveConfig.annual_leave_cap || 30,
              restant: Number(lu),
            }
          })()}
          onVoirHistorique={(emp) => setShowEmployeeHistory(emp)}
        />

        {/* ═══ MODAL REVIEW DEMANDE EMPLOYÉ ═══ */}
        {showCalculConges && (
          <ModaleCalculConges
            lignes={leaveBalancesPreview}
            annee={anneeSoldes}
            onFermer={() => setShowCalculConges(false)}
          />
        )}

        {showConformiteConges && (
          <ModaleConformiteConges
            constat={confronterCongesAuPlancher(paysEntreprise, leaveConfig)}
            sources={admin?.role === 'super_admin' && selectedEntrepriseId === 'all'
              ? { resolues: [], introuvables: [] }
              : sourcesDeLObligation(paysEntreprise, obligationPays(paysEntreprise, 'conges'))}
            vueConsolidee={admin?.role === 'super_admin' && selectedEntrepriseId === 'all'}
            onFermer={() => setShowConformiteConges(false)}
            onCorriger={() => { setShowConformiteConges(false); document.querySelector('.abs-config-champ input')?.focus() }}
          />
        )}

        {celebrationConges && (
          <FelicitationConges
            key={celebrationConges.id}
            appliqueAnnuel={celebrationConges.appliqueAnnuel}
            plancherAnnuel={celebrationConges.plancherAnnuel}
            article={celebrationConges.article}
            onFin={() => setCelebrationConges(null)}
          />
        )}

        {showReviewModal && selectedRequest && (
          <div style={S.overlay} onClick={() => !submittingReview && setShowReviewModal(false)}>
            <div style={{ background: 'var(--abs-bg-elevated)', border: `1px solid ${reviewAction === 'approuve' ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)'}`, borderRadius: 24, width: '100%', maxWidth: 500, boxShadow: '0 20px 60px rgba(0,0,0,0.5)', animation: 'slideUp 0.3s ease forwards', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px', borderBottom: '1px solid var(--abs-line-soft)', background: reviewAction === 'approuve' ? 'rgba(16,185,129,0.05)' : 'rgba(239,68,68,0.05)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: reviewAction === 'approuve' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {reviewAction === 'approuve' ? <Check size={22} color="var(--abs-emerald)" /> : <X size={22} color="var(--abs-coral)" />}
                  </div>
                  <div>
                    <h2 style={{ color: 'var(--abs-text)', fontSize: 18, fontWeight: 700, margin: 0 }}>
                      {reviewAction === 'approuve' ? 'Approuver la demande' : 'Refuser la demande'}
                    </h2>
                    <p style={{ color: reviewAction === 'approuve' ? 'var(--abs-emerald)' : 'var(--abs-coral)', fontSize: 13, margin: '4px 0 0 0' }}>
                      {selectedRequest.employees?.first_name} {selectedRequest.employees?.last_name}
                    </p>
                  </div>
                </div>
                <button onClick={() => setShowReviewModal(false)} style={{ background: 'var(--abs-line-soft)', border: '1px solid var(--abs-line-soft)', borderRadius: 10, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--abs-text-soft)', cursor: 'pointer' }}><X size={18} /></button>
              </div>
              <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ padding: 16, background: 'var(--abs-fill-soft)', borderRadius: 14, border: '1px solid var(--abs-line-soft)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    { label: 'Type', value: `${LEAVE_TYPES[selectedRequest.leave_type]?.emoji || ''} ${LEAVE_TYPES[selectedRequest.leave_type]?.label || selectedRequest.leave_type}` },
                    {
                      label: 'Période',
                      value: `${new Date(selectedRequest.start_date + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC' })} → ${new Date(selectedRequest.end_date + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC' })}`
                    },
                    {
                      label: 'Durée',
                      value: (() => {
                        const hSet = getHolidaySet(selectedRequest.enterprise_id)
                        const ouvrés = HolidayService.countWorkingDays(selectedRequest.start_date, selectedRequest.end_date, hSet, true)
                        const calendaire = countCalendarDays(selectedRequest.start_date, selectedRequest.end_date)
                        const feriesCount = [...hSet].filter(d => d >= selectedRequest.start_date && d <= selectedRequest.end_date).length
                        return feriesCount > 0
                          ? `${ouvrés} jours ouvrés (${calendaire} cal. − ${feriesCount} férié${feriesCount > 1 ? 's' : ''})`
                          : `${ouvrés} jour${ouvrés > 1 ? 's' : ''}`
                      })()
                    },
                  ].map((item, i, arr) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: i < arr.length - 1 ? '1px solid var(--abs-fill)' : 'none' }}>
                      <span style={{ color: 'var(--abs-text-soft)', fontSize: 13 }}>{item.label}</span>
                      <span style={{ color: 'var(--abs-text)', fontSize: 13, fontWeight: 600 }}>{item.value}</span>
                    </div>
                  ))}
                </div>

                {selectedRequest.document_url && (
                  <button
                    className="doc-view-btn"
                    onClick={() => handleViewRequestDocument(selectedRequest)}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: 10, color: 'var(--abs-indigo)', fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.2s ease', textAlign: 'left' }}
                  >
                    {getFileType(selectedRequest.document_url) === 'image' ? <FileImage size={15} /> : <File size={15} />}
                    <span>Voir le justificatif joint</span>
                    <Eye size={14} style={{ marginLeft: 'auto' }} />
                  </button>
                )}

                {reviewAction === 'approuve' && (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 14px', background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.15)', borderRadius: 12 }}>
                    <CheckCircle2 size={18} color="var(--abs-emerald)" style={{ flexShrink: 0, marginTop: 1 }} />
                    <p style={{ color: 'var(--abs-emerald)', fontSize: 13, margin: 0, lineHeight: '1.5' }}>
                      Une absence sera automatiquement créée dans le registre des absences. Les jours fériés seront exclus du décompte.
                    </p>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ color: 'var(--abs-text)', fontSize: 13, fontWeight: 500 }}>
                    Message pour l'employé
                    <span style={{ color: 'var(--abs-text-faint)', fontWeight: 400 }}> (optionnel)</span>
                  </label>
                  <textarea
                    value={reviewComment}
                    onChange={e => setReviewComment(e.target.value)}
                    placeholder={reviewAction === 'approuve' ? 'Ex: Bonne vacances ! Votre demande est acceptée.' : 'Ex: Effectif insuffisant pour cette période...'}
                    style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid var(--abs-line)', background: 'var(--abs-fill-soft)', color: 'var(--abs-text)', fontSize: 14, fontFamily: 'inherit', resize: 'vertical', minHeight: 90, outline: 'none' }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, padding: '16px 24px', borderTop: '1px solid var(--abs-line-soft)' }}>
                <button onClick={() => setShowReviewModal(false)} disabled={submittingReview} style={{ flex: 1, padding: 14, background: 'var(--abs-line-soft)', border: '1px solid var(--abs-line-soft)', color: 'var(--abs-text)', borderRadius: 12, fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
                  Annuler
                </button>
                <button onClick={handleReviewRequest} disabled={submittingReview} style={{ flex: 2, padding: 14, background: reviewAction === 'approuve' ? 'linear-gradient(135deg, #166534, #14532d)' : 'linear-gradient(135deg, #EF4444, #B91C1C)', color: '#FFF', border: 'none', borderRadius: 12, fontWeight: 700, fontSize: 14, cursor: submittingReview ? 'not-allowed' : 'pointer', fontFamily: 'inherit', opacity: submittingReview ? 0.7 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  {submittingReview ? 'Traitement...' : reviewAction === 'approuve' ? <><Check size={16} /> Approuver</> : <><X size={16} /> Refuser</>}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ═══ MODAL SUPPRESSION ABSENCE ═══ */}
        {showDeleteModal && (
          <div style={S.overlay}>
            <div style={{ background: 'var(--abs-bg-elevated)', border: '1px solid var(--abs-line)', borderRadius: 24, width: '100%', maxWidth: 420, padding: 36, textAlign: 'center', animation: 'slideUp .3s ease forwards' }}>
              <div style={{ width: 68, height: 68, borderRadius: 18, background: 'rgba(239,68,68,.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                <AlertTriangle size={32} color="var(--abs-coral)" />
              </div>
              <h3 style={{ color: 'var(--abs-text)', fontSize: 20, fontWeight: 600, margin: '0 0 12px 0' }}>Supprimer cette absence ?</h3>
              <p style={{ color: 'var(--abs-text-soft)', fontSize: 14, marginBottom: 28, lineHeight: '1.5' }}>
                Cette action est irréversible : l’absence disparaîtra aussi du planning.
              </p>
              <div style={{ display: 'flex', gap: 12 }}>
                <button onClick={() => setShowDeleteModal(false)} style={{ flex: 1, padding: 14, background: 'var(--abs-line-soft)', color: 'var(--abs-text)', border: '1px solid var(--abs-line-soft)', borderRadius: 12, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 }}>Annuler</button>
                <button onClick={handleDelete} style={{ flex: 1, padding: 14, background: 'linear-gradient(135deg,#EF4444,#B91C1C)', color: '#FFF', border: 'none', borderRadius: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 }} disabled={uploading}>
                  {uploading ? 'Suppression...' : 'Supprimer'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ═══ MODAL HISTORIQUE EMPLOYÉ ═══ */}
        {showEmployeeHistory && (
          <div style={S.overlay} onClick={() => setShowEmployeeHistory(null)}>
            <div style={{ ...S.modal, maxWidth: 600 }} onClick={e => e.stopPropagation()}>
              <div style={S.modalHeader}>
                <h2 style={S.modalTitleText}>📋 {showEmployeeHistory.first_name} {showEmployeeHistory.last_name}</h2>
                <button onClick={() => setShowEmployeeHistory(null)} style={S.closeBtnModal}><X size={20} /></button>
              </div>
              <div style={S.histStats}>
                <div style={S.histTotalBox}>
                  <span style={S.histTotalNum}>{employeeHistory.totalJours}</span>
                  <span style={S.histTotalLabel}>jours décomptés</span>
                </div>
                <div style={S.histBreakdown}>
                  <AbsencesStatsMotifs stats={employeeHistory.stats} styleRow={S.histMotifRow} />
                  {employeeHistory.totalJours === 0 && <p style={{ color: 'var(--abs-text-soft)', fontSize: 13, margin: 0 }}>Aucune absence</p>}
                </div>
              </div>
              <div style={S.histList}>
                {employeeHistory.absences.map(a => {
                  const mc = getMotifConfig(a.reason)
                  const conflict = getConflictForAbsence(a.id)
                  const jours = a.count_holidays_as_leave
                    ? countCalendarDays(a.start_date, a.end_date)
                    : HolidayService.countWorkingDays(a.start_date, a.end_date, getHolidaySet(a.enterprise_id), true)
                  return (
                    <div key={a.id} style={S.histItem}>
                      <div style={{ ...S.histDot, background: mc.color }}></div>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--abs-text)', fontSize: 13, fontWeight: 500 }}>{mc.emoji} {mc.label}</span>
                          <span style={{ color: 'var(--abs-amber)', fontSize: 12, fontWeight: 700 }}>{jours}j</span>
                        </div>
                        <span style={{ color: 'var(--abs-text-soft)', fontSize: 12 }}>{formatDateFr(a.start_date)} → {formatDateFr(a.end_date)}</span>
                        {a.count_holidays_as_leave && <span style={{ display: 'block', color: 'var(--abs-violet)', fontSize: 11, marginTop: 2 }}>🎌 Jours fériés inclus dans le décompte</span>}
                        {conflict && conflict.status === 'pending' && <span style={{ display: 'block', color: 'var(--abs-orange)', fontSize: 11, marginTop: 2 }}>⚠ Conflit en attente</span>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* ═══ MODALE D'ARBITRAGE DU CONFLIT ═══ */}
        {showConflictModal && selectedConflictData && (
          <div className="abs-conflit-voile" onClick={closeConflictModal} data-testid="abs-conflit-voile">
            <section
              className="abs-conflit-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="abs-conflit-titre"
              aria-describedby="abs-conflit-explication"
              onClick={(event) => event.stopPropagation()}
              data-testid="abs-conflit-modal"
            >
              <header className="abs-conflit-modal-entete">
                <div className="abs-conflit-modal-sceau" aria-hidden="true"><AlertTriangle size={24} /></div>
                <div className="abs-conflit-modal-intro">
                  <span className="abs-conflit-etiquette">Décision requise</span>
                  <h2 id="abs-conflit-titre">Arbitrer un conflit pointage / absence</h2>
                  <p id="abs-conflit-explication">
                    Une présence a été pointée pendant une absence déclarée. Comparez les événements avant de choisir.
                  </p>
                </div>
                <button type="button" className="abs-conflit-fermer" onClick={closeConflictModal} aria-label="Fermer la fenêtre d’arbitrage">
                  <X size={20} aria-hidden="true" />
                </button>
              </header>

              <div className="abs-conflit-modal-corps">
                <div className="abs-conflit-identite">
                  <div className="abs-conflit-collaborateur">
                    <span>Collaborateur</span>
                    <strong>{selectedConflictData.absence.employees?.first_name} {selectedConflictData.absence.employees?.last_name}</strong>
                  </div>
                  <span className="abs-conflit-motif">
                    {getMotifConfig(selectedConflictData.absence.reason).label}
                    {' · '}{formatDateFr(selectedConflictData.absence.start_date)}
                    {selectedConflictData.absence.start_date !== selectedConflictData.absence.end_date
                      ? ` → ${formatDateFr(selectedConflictData.absence.end_date)}`
                      : ''}
                  </span>
                </div>

                <div className="abs-conflit-timeline" aria-label="Événements à comparer">
                  <article className="abs-conflit-evenement abs-conflit-evenement-absence">
                    <span className="abs-conflit-point" aria-hidden="true" />
                    <div className="abs-conflit-evenement-texte">
                      <h3>Absence déclarée</h3>
                      <p>{formatDateLong(selectedConflictData.absence.start_date)}{selectedConflictData.absence.start_date !== selectedConflictData.absence.end_date ? ` → ${formatDateLong(selectedConflictData.absence.end_date)}` : ''}</p>
                      <span className="abs-conflit-evenement-sous-texte">{getMotifConfig(selectedConflictData.absence.reason).label}</span>
                    </div>
                  </article>
                  <span className="abs-conflit-lien" aria-hidden="true" />
                  <article className="abs-conflit-evenement abs-conflit-evenement-pointage" aria-live="polite">
                    <span className="abs-conflit-point" aria-hidden="true" />
                    <div className="abs-conflit-evenement-texte">
                      {selectedConflictData.attendanceLoading ? (
                        <>
                          <h3>Présence pointée</h3>
                          <p className="abs-conflit-chargement"><RefreshCw size={14} aria-hidden="true" /> Lecture du pointage réel…</p>
                        </>
                      ) : selectedConflictData.attendance ? (
                        <>
                          <h3>Présence pointée <span className="abs-conflit-a-verifier">À vérifier</span></h3>
                          <p>
                            {selectedConflictData.attendance.check_type === 'in' ? 'Entrée' : selectedConflictData.attendance.check_type === 'out' ? 'Sortie' : 'Pointage'}
                            {' · '}{formatDateTimeFr(selectedConflictData.attendance.check_time, selectedConflictData.absence.enterprises?.timezone)}
                          </p>
                          <span className="abs-conflit-evenement-sous-texte">
                            {selectedConflictData.attendance.is_auto_closed || selectedConflictData.attendance.method === 'auto_close'
                              ? 'Clôture automatique'
                              : 'Pointage enregistré'}
                          </span>
                        </>
                      ) : (
                        <>
                          <h3>Présence pointée</h3>
                          <p className="abs-conflit-pointage-indisponible">
                            {selectedConflictData.attendanceError
                              ? 'Le pointage lié ne peut pas être affiché pour le moment.'
                              : 'Aucun pointage associé à ce conflit.'}
                          </p>
                          <span className="abs-conflit-evenement-sous-texte">Aucune heure fictive n’est affichée.</span>
                        </>
                      )}
                    </div>
                  </article>
                </div>

                <p className="abs-conflit-regle"><AlertCircle size={17} aria-hidden="true" />
                  Rien n’est modifié avant votre choix. Le pointage reste conservé quelle que soit la décision.
                </p>

                <div className="abs-conflit-note">
                  <label htmlFor="abs-conflit-note">Note de résolution <span>(facultatif)</span></label>
                  <textarea
                    id="abs-conflit-note"
                    value={conflictNote}
                    onChange={(event) => setConflictNote(event.target.value)}
                    placeholder="Ex. : retour anticipé confirmé par le responsable…"
                    rows={2}
                  />
                </div>

                <div className="abs-conflit-decisions" aria-label="Choisir une décision">
                  {[
                    { action: 'kept_absence', icon: CheckCircle2, className: 'maintenir', title: 'Maintenir l’absence', subtitle: 'L’absence reste enregistrée ; le pointage est conservé.' },
                    { action: 'cancelled_absence', icon: ShieldCheck, className: 'annuler', title: 'Annuler l’absence', subtitle: 'L’absence est supprimée ; le pointage reste enregistré.' },
                    { action: 'ignored_conflict', icon: Ban, className: 'ignorer', title: 'Ignorer le conflit', subtitle: 'Aucune donnée métier ne change ; le conflit passe en ignoré.' },
                  ].map((item) => (
                    <button
                      key={item.action}
                      type="button"
                      className={`abs-conflit-decision abs-conflit-decision-${item.className}`}
                      onClick={() => resolveConflict(item.action)}
                      disabled={resolvingConflict || selectedConflictData.attendanceLoading}
                      data-testid={`abs-conflit-action-${item.action}`}
                    >
                      <item.icon size={21} aria-hidden="true" />
                      <span className="abs-conflit-decision-titre">{item.title}</span>
                      <span className="abs-conflit-decision-texte">{item.subtitle}</span>
                    </button>
                  ))}
                </div>
                {resolvingConflict && <p className="abs-conflit-en-cours" role="status">Enregistrement de la décision…</p>}
              </div>
            </section>
          </div>
        )}

        {/* ═══ VISUALISEUR DOCUMENT ═══ */}
        {viewingDocument && (
          <DocumentViewer
            url={viewingDocument.url}
            employeeName={viewingDocument.employeeName}
            absenceInfo={viewingDocument.absenceInfo}
            onClose={() => setViewingDocument(null)}
          />
        )}

        {/* ═══ MODAL CONFIRMATION SUPPRESSION DEMANDE ═══ */}
        {showDeleteRequestModal && requestToDelete && (
          <div style={S.overlay} onClick={() => setShowDeleteRequestModal(false)}>
            <div style={{ background: 'var(--abs-bg-elevated)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 24, width: '100%', maxWidth: 440, padding: 36, textAlign: 'center', boxShadow: '0 20px 60px rgba(0,0,0,0.5)', animation: 'slideUp 0.3s ease forwards' }} onClick={e => e.stopPropagation()}>
              <div style={{ width: 68, height: 68, borderRadius: 18, background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                <Trash2 size={32} color="var(--abs-coral)" />
              </div>
              <h3 style={{ color: 'var(--abs-text)', fontSize: 20, fontWeight: 700, margin: '0 0 12px 0' }}>Supprimer cette demande ?</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: 'var(--abs-fill-soft)', border: '1px solid var(--abs-line-soft)', borderRadius: 12, marginBottom: 16, textAlign: 'left' }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(245,158,11,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
                  {requestToDelete.employees?.photo_url
                    ? <img src={requestToDelete.employees.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <span style={{ color: 'var(--abs-amber)', fontWeight: 700, fontSize: 13 }}>{requestToDelete.employees?.first_name?.[0]}{requestToDelete.employees?.last_name?.[0]}</span>
                  }
                </div>
                <div>
                  <p style={{ color: 'var(--abs-text)', fontSize: 14, fontWeight: 600, margin: 0 }}>
                    {requestToDelete.employees?.first_name} {requestToDelete.employees?.last_name}
                  </p>
                  <p style={{ color: 'var(--abs-text-soft)', fontSize: 12, margin: '2px 0 0 0' }}>
                    {LEAVE_TYPES[requestToDelete.leave_type]?.emoji} {LEAVE_TYPES[requestToDelete.leave_type]?.label}
                    {' · '}
                    {new Date(requestToDelete.start_date + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC' })}
                    {' → '}
                    {new Date(requestToDelete.end_date + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC' })}
                  </p>
                </div>
              </div>
              {requestToDelete.status === 'approuve' && (
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 14px', background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 12, marginBottom: 20, textAlign: 'left' }}>
                  <AlertTriangle size={18} color="var(--abs-amber)" style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <p style={{ color: 'var(--abs-amber)', fontSize: 13, fontWeight: 700, margin: '0 0 4px 0' }}>Suppression en cascade</p>
                    <p style={{ color: 'var(--abs-text-soft)', fontSize: 12, margin: 0, lineHeight: '1.5' }}>
                      Cette demande a été approuvée. L'absence correspondante dans le registre sera également supprimée.
                    </p>
                  </div>
                </div>
              )}
              {requestToDelete.status !== 'approuve' && (
                <p style={{ color: 'var(--abs-text-soft)', fontSize: 14, marginBottom: 24, lineHeight: '1.5' }}>Cette action est irréversible.</p>
              )}
              <div style={{ display: 'flex', gap: 12 }}>
                <button onClick={() => { setShowDeleteRequestModal(false); setRequestToDelete(null) }} style={{ flex: 1, padding: 14, background: 'var(--abs-line-soft)', border: '1px solid var(--abs-line-soft)', color: 'var(--abs-text)', borderRadius: 12, fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
                  Annuler
                </button>
                <button onClick={executeDeleteRequest} style={{ flex: 1, padding: 14, background: 'linear-gradient(135deg, #EF4444, #B91C1C)', color: '#FFF', border: 'none', borderRadius: 12, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <Trash2 size={16} />
                  {requestToDelete.status === 'approuve' ? 'Supprimer tout' : 'Supprimer'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      </CoqueAdmin>
    </>
    </MotifsAbsenceProvider>
  )
}

// ═══════════════════════════════════════════════════════════
// STYLES ONGLETS
// ═══════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════
// STYLES CARTE (CS)
// ═══════════════════════════════════════════════════════════
const CS = {
  card: { background: 'var(--abs-bg-elevated)', border: '1px solid var(--abs-line-soft)', borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column', gap: 12, transition: 'all .3s ease' },
  topBadges: { display: 'flex', gap: 6, flexWrap: 'wrap' },
  badge: { padding: '3px 8px', borderRadius: 16, fontSize: 10, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 },
  cardHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' },
  employeeInfo: { display: 'flex', alignItems: 'center', gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 10, background: 'rgba(245,158,11,.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 },
  avatarImg: { width: '100%', height: '100%', objectFit: 'cover' },
  empDetails: { minWidth: 0 },
  empName: { color: 'var(--abs-text)', fontSize: 14, fontWeight: 600, margin: '0 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  empMatricule: { color: 'var(--abs-text-soft)', fontSize: 11 },
  reasonBadge: { padding: '4px 10px', borderRadius: 8, fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 },
  reasonEmoji: { fontSize: 12 },
  reasonLabel: { textTransform: 'uppercase', letterSpacing: .3 },
  datesRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--abs-fill-soft)', padding: 12, borderRadius: 10, gap: 8 },
  dateBox: { display: 'flex', flexDirection: 'column', gap: 2 },
  dateLabel: { color: 'var(--abs-text-faint)', fontSize: 9, textTransform: 'uppercase', letterSpacing: .5 },
  dateValue: { color: 'var(--abs-text)', fontSize: 12, fontWeight: 500 },
  daysBadge: { display: 'flex', flexDirection: 'column', alignItems: 'center', background: 'rgba(245,158,11,.12)', border: '1px solid rgba(245,158,11,.25)', borderRadius: 10, padding: '6px 14px', minWidth: 50 },
  daysNumber: { color: 'var(--abs-amber)', fontSize: 18, fontWeight: 800, lineHeight: '1' },
  daysLabel: { color: 'var(--abs-amber)', fontSize: 9, opacity: .8 },
  notesBox: { display: 'flex', gap: 8, padding: 10, background: 'var(--abs-fill-soft)', borderRadius: 8, borderLeft: '2px solid rgba(245,158,11,.3)' },
  notesText: { color: 'var(--abs-text-soft)', fontSize: 12, lineHeight: 1.4, fontStyle: 'italic', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' },
  docButton: { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: 'rgba(59,130,246,.08)', border: '1px solid rgba(59,130,246,.2)', borderRadius: 10, color: 'var(--abs-indigo)', fontSize: 12, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.2s ease' },
  cardFooter: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid var(--abs-fill)', gap: 8 },
  footerLeft: { display: 'flex', alignItems: 'center', gap: 8 },
  enterpriseTag: { color: 'var(--abs-amber)', fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  footerActions: { display: 'flex', gap: 5, flexShrink: 0 },
  approveBtn: { background: 'rgba(16,185,129,.1)', border: '1px solid rgba(16,185,129,.2)', padding: 6, borderRadius: 7, color: 'var(--abs-emerald)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  refuseBtn: { background: 'rgba(239,68,68,.1)', border: '1px solid rgba(239,68,68,.2)', padding: 6, borderRadius: 7, color: 'var(--abs-coral)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  editBtn: { background: 'rgba(59,130,246,.1)', border: '1px solid rgba(59,130,246,.2)', padding: 6, borderRadius: 7, color: 'var(--abs-indigo)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  deleteBtn: { background: 'rgba(239,68,68,.1)', border: '1px solid rgba(239,68,68,.2)', padding: 6, borderRadius: 7, color: 'var(--abs-coral)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  conflictBtn: { background: 'rgba(249,115,22,.1)', border: '1px solid rgba(249,115,22,.25)', padding: 7, borderRadius: 8, color: 'var(--abs-orange)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
}

// ═══════════════════════════════════════════════════════════
// STYLES PRINCIPAUX (S)
// ═══════════════════════════════════════════════════════════
const S = {
  container: { background: 'var(--abs-bg)' },
  loadingContainer: { minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--abs-bg)', gap: 16 },
  loadingText: { color: 'var(--abs-text-soft)', marginTop: 20 },
  main: { padding: 20, maxWidth: 1200, margin: '0 auto' },
  statsGrid: { 
    display: 'grid', 
     gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', // ✅ Au lieu de repeat(6, 1fr)
    gap: 14, 
    marginBottom: 24 
  },
  statCard: { background: 'var(--abs-bg-elevated)', border: '1px solid var(--abs-line-soft)', borderRadius: 16, padding: 20, display: 'flex', alignItems: 'center', gap: 16, transition: 'all .3s ease', minWidth: 0, },
  statIcon: { width: 48, height: 48, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  statNumber: { color: 'var(--abs-text)', fontSize: 26, fontWeight: 800, margin: '0 0 2px 0', lineHeight: '1' },
  statLabel: { color: 'var(--abs-text-soft)', fontSize: 12, margin: 0, whiteSpace: 'nowrap',  textOverflow: 'ellipsis', // ✅ AJOUT : Coupe le texte avec ...
    maxWidth: '100%',},
  toolbar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 },
  toolbarLeft: { display: 'flex', alignItems: 'center', gap: 12, flex: '1 1 300px', flexWrap: 'wrap' },
  toolbarRight: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  searchBox: { display: 'flex', alignItems: 'center', gap: 10, background: 'var(--abs-bg-elevated)', border: '1px solid var(--abs-line-soft)', padding: '10px 16px', borderRadius: 12, flex: '1 1 220px', minWidth: 200 },
  searchInput: { background: 'transparent', border: 'none', color: 'var(--abs-text)', width: '100%', fontSize: 14, fontFamily: 'inherit', outline: 'none' },
  clearSearch: { background: 'none', border: 'none', color: 'var(--abs-text-faint)', cursor: 'pointer', padding: 2, display: 'flex' },
  filterGroup: { display: 'flex', alignItems: 'center', gap: 10, background: 'var(--abs-bg-elevated)', border: '1px solid var(--abs-line-soft)', padding: '10px 16px', borderRadius: 12, flex: '0 1 250px' },
  filterSelect: { background: 'transparent', border: 'none', color: 'var(--abs-text)', width: '100%', fontSize: 14, fontFamily: 'inherit', outline: 'none' },
  iconBtn: { border: '1px solid var(--abs-line-soft)', borderRadius: 12, width: 42, height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all .2s' },
  viewToggle: { display: 'flex', background: 'var(--abs-bg-elevated)', border: '1px solid var(--abs-line-soft)', borderRadius: 12, overflow: 'hidden' },
  viewBtn: { background: 'transparent', border: 'none', color: 'var(--abs-text-faint)', padding: '10px 14px', cursor: 'pointer', display: 'flex', alignItems: 'center', transition: 'all .2s' },
  viewBtnActive: { background: 'rgba(245,158,11,.15)', color: 'var(--abs-amber)' },
  filtersPanel: { display: 'flex', flexWrap: 'wrap', gap: 14, background: 'var(--abs-bg-elevated)', border: '1px solid var(--abs-line-soft)', borderRadius: 16, padding: 20, marginBottom: 20, alignItems: 'flex-end', animation: 'slideUp .3s ease forwards' },
  filterItem: { display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 160px', minWidth: 140 },
  filterLabel: { color: 'var(--abs-text-soft)', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: .5 },
  filterSelectSmall: { background: 'var(--abs-fill-soft)', border: '1px solid var(--abs-line)', color: 'var(--abs-text)', padding: '10px 12px', borderRadius: 10, fontSize: 13, fontFamily: 'inherit' },
  resetBtn: { display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(239,68,68,.1)', border: '1px solid rgba(239,68,68,.2)', color: 'var(--abs-coral)', padding: '10px 16px', borderRadius: 10, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', alignSelf: 'flex-end' },
  resultText: { color: 'var(--abs-text)', fontSize: 14, fontWeight: 500 },
  list: { 
    display: 'grid', 
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))', // ✅ Responsive
    gap: 16 
  },

  empty: { gridColumn: '1/-1', textAlign: 'center', padding: '60px 20px', background: 'var(--abs-bg-elevated)', borderRadius: 20, border: '1px dashed var(--abs-line)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 },
  emptyTitle: { color: 'var(--abs-text)', fontSize: 18, fontWeight: 600, margin: 0 },
  emptySubtitle: { color: 'var(--abs-text-soft)', fontSize: 14, margin: 0 },
  pagination: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 32, paddingBottom: 20 },
  pageBtn: { background: 'var(--abs-line-soft)', border: '1px solid var(--abs-line-soft)', color: 'var(--abs-text)', width: 38, height: 38, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontFamily: 'inherit' },
  calContainer: { background: 'var(--abs-bg-elevated)', border: '1px solid var(--abs-line-soft)', borderRadius: 20, padding: 24, animation: 'slideUp .4s ease forwards' },
  calHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  calTitle: { color: 'var(--abs-text)', fontSize: 22, fontWeight: 700, margin: 0, textTransform: 'capitalize' },
  calNavBtn: { background: 'var(--abs-line-soft)', border: '1px solid var(--abs-line-soft)', borderRadius: 12, width: 42, height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--abs-text)', cursor: 'pointer' },
  calGrid: { display: 'grid', gridTemplateColumns: 'repeat(7,minmax(0,1fr))', gap: 4 },
  calDayHeader: { textAlign: 'center', color: 'var(--abs-text-soft)', fontSize: 12, fontWeight: 600, padding: '10px 0' },
  calDay: { minHeight: 110, background: 'var(--abs-fill-soft)', borderRadius: 10, padding: 8, border: '1px solid transparent', display: 'flex', flexDirection: 'column', gap: 4 },
  calDayEmpty: { minHeight: 110 },
  calDayWeekend: { background: 'var(--abs-fill-soft)', opacity: .6 },
  calDayToday: { border: '1px solid rgba(245,158,11,.4)', background: 'rgba(245,158,11,.05)' },
  calDayHasAbs: { background: 'rgba(239,68,68,.04)', border: '1px solid rgba(239,68,68,.15)' },
  calDaySelected: { background: 'rgba(245,158,11,.1)', border: '1px solid rgba(245,158,11,.5)', boxShadow: '0 0 20px rgba(245,158,11,.15)' },
  calDayTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  calDayNum: { color: 'var(--abs-text)', fontSize: 13, fontWeight: 600 },
  calAbsCount: { background: 'rgba(239,68,68,.2)', color: 'var(--abs-coral)', fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 10, minWidth: 18, textAlign: 'center' },
  calEmpList: { display: 'flex', flexDirection: 'column', gap: 2, marginTop: 2, overflow: 'hidden' },
  calEmpItem: { display: 'flex', alignItems: 'center', gap: 4 },
  calEmpDot: { width: 6, height: 6, borderRadius: '50%', flexShrink: 0 },
  calEmpName: { color: 'var(--abs-text-soft)', fontSize: 10, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  calMore: { color: 'var(--abs-text-soft)', fontSize: 9, fontStyle: 'italic', paddingLeft: 10 },
  calDetail: { marginTop: 20, background: 'var(--abs-fill-soft)', border: '1px solid rgba(245,158,11,.15)', borderRadius: 16, padding: 20, animation: 'slideUp .3s ease forwards' },
  calDetailHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingBottom: 12, borderBottom: '1px solid var(--abs-line-soft)', flexWrap: 'wrap', gap: 10 },
  calDetailTitle: { color: 'var(--abs-text)', fontSize: 16, fontWeight: 600, margin: 0, textTransform: 'capitalize' },
  calDetailCount: { background: 'rgba(239,68,68,.15)', color: 'var(--abs-coral)', padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700 },
  calDetailClose: { background: 'var(--abs-line-soft)', border: 'none', borderRadius: 8, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--abs-text-soft)', cursor: 'pointer' },
  calDetailList: { display: 'flex', flexDirection: 'column', gap: 10 },
  calDetailItem: { display: 'flex', alignItems: 'center', gap: 14, padding: 14, background: 'var(--abs-fill-soft)', borderRadius: 12, border: '1px solid var(--abs-fill)', flexWrap: 'wrap' },
  calDetailName: { color: 'var(--abs-text)', fontSize: 15, fontWeight: 600, margin: '0 0 4px 0' },
  calDetailMeta: { color: 'var(--abs-text-soft)', fontSize: 12, margin: 0 },
  calDetailBadge: { padding: '4px 10px', borderRadius: 8, fontSize: 10, fontWeight: 700, whiteSpace: 'nowrap' },
  calLegend: { display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--abs-line-soft)' },
  calLegendItem: { display: 'flex', alignItems: 'center', gap: 6 },
  calLegendDot: { width: 10, height: 10, borderRadius: '50%' },
  calLegendLabel: { color: 'var(--abs-text-soft)', fontSize: 12 },
  overlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,.85)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16, animation: 'fadeIn .2s ease' },
  modal: { background: 'var(--abs-bg-elevated)', border: '1px solid var(--abs-line)', borderRadius: 24, width: '100%', maxWidth: 540, padding: 28, boxShadow: '0 25px 70px rgba(0,0,0,.6)', maxHeight: '90vh', overflowY: 'auto', animation: 'slideUp .3s ease forwards' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  modalTitleText: { color: 'var(--abs-text)', fontSize: 20, fontWeight: 700, margin: 0 },
  closeBtnModal: { background: 'var(--abs-line-soft)', border: '1px solid var(--abs-line-soft)', borderRadius: 10, width: 38, height: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--abs-text-soft)', cursor: 'pointer' },
  form: { display: 'flex', flexDirection: 'column', gap: 18 },
  formRow: { display: 'flex', gap: 14 },
  input: { background: 'var(--abs-fill-soft)', border: '1px solid var(--abs-line)', color: 'var(--abs-text)', padding: '12px 16px', borderRadius: 12, fontSize: 14, fontFamily: 'inherit', width: '100%', boxSizing: 'border-box' },
  daysCounter: { display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', background: 'rgba(245,158,11,.08)', border: '1px solid rgba(245,158,11,.15)', borderRadius: 12, flexWrap: 'wrap' },
  overlapBox: { display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px', background: 'rgba(245,158,11,.08)', border: '1px solid rgba(245,158,11,.25)', borderRadius: 12 },
  overlapTitle: { color: 'var(--abs-amber)', fontSize: 13, fontWeight: 700, margin: '0 0 4px 0' },
  overlapText: { color: 'var(--abs-text-soft)', fontSize: 12, margin: 0, lineHeight: '1.4' },
  reasonGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(120px,1fr))', gap: 8 },
  modalFooter: { display: 'flex', gap: 12, marginTop: 8 },
  saveBtn: { flex: 2, padding: 14, background: 'linear-gradient(135deg,#F59E0B,#D97706)', color: '#000', border: 'none', borderRadius: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 },
  histStats: { display: 'flex', gap: 20, marginBottom: 24, padding: 20, background: 'var(--abs-fill-soft)', borderRadius: 16, border: '1px solid var(--abs-line-soft)' },
  histTotalBox: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minWidth: 90, borderRight: '1px solid var(--abs-line-soft)', paddingRight: 20 },
  histTotalNum: { color: 'var(--abs-amber)', fontSize: 36, fontWeight: 800, lineHeight: '1' },
  histTotalLabel: { color: 'var(--abs-text-soft)', fontSize: 12, marginTop: 4 },
  histBreakdown: { display: 'flex', flexDirection: 'column', gap: 8, flex: 1 },
  histMotifRow: { display: 'flex', alignItems: 'center', gap: 8 },
  histList: { maxHeight: 300, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 },
  histItem: { display: 'flex', alignItems: 'center', gap: 12, padding: 12, background: 'var(--abs-fill-soft)', borderRadius: 10 },
    histDot: { width: 8, height: 8, borderRadius: '50%', flexShrink: 0 },
  emptyMini: {
    minHeight: 90,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    color: 'var(--abs-text-soft)',
    fontSize: 13,
    background: 'var(--abs-fill-soft)',
    border: '1px dashed var(--abs-line-soft)',
    borderRadius: 14,
    marginTop: 8,
    padding: 16,
  },
}
