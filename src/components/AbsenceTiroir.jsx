import AbsencesCulturalBand from './AbsencesCulturalBand'
// ═══════════════════════════════════════════════════════════
// 🗂️ TIROIR DE DÉTAIL D'UNE ABSENCE
//
// Panneau latéral ouvert depuis le calendrier mensuel : on y LIT
// l'absence et on y PREND une décision (approuver / refuser / modifier).
//
// Doctrine En-Check : approuver ou refuser change un STATUT. Supprimer
// est un autre geste, volontaire et confirmé en deux temps — il retire
// la ligne partout, calendrier des absences et planning compris.
// ═══════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'
import { X, Paperclip, Pencil, Check, Ban, CalendarOff, Trash2 } from 'lucide-react'
import { styleBarreAbsence } from '../constants/motifsAbsence'
import { useMotifsAbsence } from '../hooks/useMotifsAbsence'
import { formaterDateCourt, formaterHorodatage } from '../services/absencesCalendrier'

export default function AbsenceTiroir({
  absence,
  darkMode = true,
  joursOuvres = null,
  solde = null,
  conflit = null,
  onClose,
  onChangerStatut,
  onModifier,
  onVoirDocument,
  onSupprimer,
}) {
  // La suppression se confirme en deux clics : pas de geste définitif
  // sur un simple clic dans le tiroir
  const [confirmation, setConfirmation] = useState(false)
  useEffect(() => {
    const surTouche = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', surTouche)
    return () => window.removeEventListener('keydown', surTouche)
  }, [onClose])

  const { motifs } = useMotifsAbsence()

  if (!absence) return null

  const theme = {
    fond: 'var(--abs-bg-elevated)',
    texte: 'var(--abs-text)',
    texteDoux: 'var(--abs-text-soft)',
    bordure: 'var(--abs-border-strong)',
    bloc: 'var(--abs-bg-soft)',
    ombre: '0 24px 60px rgba(0,0,0,0.45)',
  }

  const style = styleBarreAbsence(absence, motifs)
  const nom = `${absence.employees?.first_name || ''} ${absence.employees?.last_name || ''}`.trim() || 'Employé'

  const bloc = { background: theme.bloc, border: `1px solid ${theme.bordure}`, borderRadius: 14, padding: 14, marginBottom: 14 }
  const titre = { margin: 0, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: theme.texteDoux, marginBottom: 6 }
  const valeur = { margin: 0, fontSize: 14, color: theme.texte, fontWeight: 600 }

  return (
    <>
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 1000 }}
        aria-hidden="true"
      />

      <aside className="abs-drawer-theme" data-theme={darkMode ? 'dark' : 'light'}
        role="dialog"
        aria-modal="true"
        aria-label={`Absence de ${nom}`}
        data-testid="absence-tiroir"
        style={{
          position: 'fixed', top: 0, right: 0, bottom: 0,
          width: 'min(430px, 100%)',
          background: theme.fond,
          borderLeft: `1px solid ${theme.bordure}`,
          boxShadow: theme.ombre,
          zIndex: 1001,
          overflowY: 'auto',
          padding: 22,
          fontFamily: 'inherit',
        }}
      >
        <AbsencesCulturalBand drawer/>
        {/* ─── En-tête ─── */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            {absence.employees?.photo_url ? (
              <img
                src={absence.employees.photo_url}
                alt=""
                style={{
                  width: 42, height: 42, borderRadius: 12, flexShrink: 0,
                  objectFit: 'cover', border: `1px solid ${style.bordure}`,
                }}
              />
            ) : (
              <div style={{
                width: 42, height: 42, borderRadius: 12, flexShrink: 0,
                background: style.fond, border: `1px solid ${style.bordure}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20,
              }}>
                {style.motif.emoji}
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 16, fontWeight: 700, color: theme.texte }}>{style.motif.label}</p>
              <p style={{ margin: 0, fontSize: 12, color: theme.texteDoux, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {nom}
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Fermer" style={{
            background: 'transparent', border: `1px solid ${theme.bordure}`, borderRadius: 10,
            width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', color: theme.texteDoux, flexShrink: 0,
          }}>
            <X size={16} />
          </button>
        </div>

        {/* ─── Statut ─── */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
          <span style={{
            background: style.statut.bg, color: style.statut.color,
            border: `1px solid ${style.statut.color}55`,
            borderRadius: 999, padding: '5px 12px', fontSize: 12, fontWeight: 700,
          }}>
            {style.statut.label}
          </span>
          {absence.document_url && (
            <span style={{
              background: theme.bloc, color: theme.texteDoux, border: `1px solid ${theme.bordure}`,
              borderRadius: 999, padding: '5px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6,
            }}>
              <Paperclip size={12} /> Justificatif
            </span>
          )}
          {conflit && conflit.status === 'pending' && (
            <span style={{
              background: 'rgba(249,115,22,0.12)', color: 'var(--abs-orange)', border: '1px solid rgba(249,115,22,0.3)',
              borderRadius: 999, padding: '5px 12px', fontSize: 12, fontWeight: 700,
            }}>
              ⚡ Conflit de pointage
            </span>
          )}
        </div>

        {/* ─── Période ─── */}
        <div style={bloc}>
          <p style={titre}>Période</p>
          <p style={valeur}>
            Du {formaterDateCourt(absence.start_date)} au {formaterDateCourt(absence.end_date)}
          </p>
          {joursOuvres !== null && (
            <p style={{ margin: '6px 0 0', fontSize: 13, color: theme.texteDoux }}>
              {joursOuvres} jour{joursOuvres > 1 ? 's' : ''} compté{joursOuvres > 1 ? 's' : ''}
              {absence.count_holidays_as_leave ? ' · jours fériés inclus' : ' · jours fériés exclus'}
            </p>
          )}
        </div>

        {/* ─── Soldes ─── */}
        <div style={bloc}>
          <p style={titre}>Solde de congés payés</p>
          {absence.reason !== 'conge' ? (
            <p style={{ margin: 0, fontSize: 13, color: theme.texteDoux }}>
              Non applicable : cette absence n’est pas de type « Congé payé ».
            </p>
          ) : solde ? (
            <p style={valeur}>🌴 {solde.restant} j restants sur {solde.plafond} j</p>
          ) : (
            <p style={{ margin: 0, fontSize: 13, color: theme.texteDoux }}>Solde non calculé</p>
          )}
        </div>

        {/* ─── Justificatif ─── */}
        {absence.document_url ? (
          <button onClick={() => onVoirDocument?.(absence)} style={{
            ...bloc, width: '100%', display: 'flex', alignItems: 'center', gap: 10,
            cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', color: theme.texte,
          }}>
            <Paperclip size={16} color="var(--abs-amber)" />
            <span style={{ fontSize: 14, fontWeight: 600 }}>Voir le justificatif</span>
          </button>
        ) : (
          <div style={bloc}>
            <p style={titre}>Justificatif</p>
            <p style={{ margin: 0, fontSize: 13, color: theme.texteDoux }}>Aucun document joint</p>
          </div>
        )}

        {/* ─── Notes ─── */}
        {absence.notes && (
          <div style={bloc}>
            <p style={titre}>Notes</p>
            <p style={{ margin: 0, fontSize: 13, color: theme.texte, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
              {absence.notes}
            </p>
          </div>
        )}

        {/* ─── Historique ─── */}
        <div style={bloc}>
          <p style={titre}>Historique</p>
          <p style={{ margin: 0, fontSize: 13, color: theme.texteDoux, lineHeight: 1.7 }}>
            Déclarée le {formaterHorodatage(absence.created_at)}
            {absence.employees?.matricule ? ` · Matricule ${absence.employees.matricule}` : ''}
          </p>
        </div>

        {/* ─── Décisions ─── */}
        <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
          {absence.status !== 'approuve' && (
            <button data-testid="tiroir-approuver" onClick={() => onChangerStatut?.(absence, 'approuve')} style={{
              flex: 1, padding: 13, borderRadius: 12, border: 'none', cursor: 'pointer',
              background: 'linear-gradient(135deg, #166534, #14532d)', color: '#FFF',
              fontWeight: 700, fontSize: 14, fontFamily: 'inherit',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}>
              <Check size={16} /> Approuver
            </button>
          )}
          {absence.status !== 'refuse' && (
            <button data-testid="tiroir-refuser" onClick={() => onChangerStatut?.(absence, 'refuse')} style={{
              flex: 1, padding: 13, borderRadius: 12, cursor: 'pointer',
              background: 'transparent', border: '1px solid rgba(239,68,68,0.5)', color: 'var(--abs-coral)',
              fontWeight: 700, fontSize: 14, fontFamily: 'inherit',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}>
              <Ban size={16} /> Refuser
            </button>
          )}
        </div>

        <button onClick={() => onModifier?.(absence)} style={{
          width: '100%', marginTop: 10, padding: 12, borderRadius: 12, cursor: 'pointer',
          background: 'transparent', border: `1px solid ${theme.bordure}`, color: theme.texteDoux,
          fontWeight: 600, fontSize: 13, fontFamily: 'inherit',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        }}>
          <Pencil size={14} /> Modifier l’absence
        </button>

        {onSupprimer && (confirmation ? (
          <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
            <button
              data-testid="tiroir-confirmer-suppression"
              onClick={() => onSupprimer?.(absence)}
              style={{
                flex: 2, padding: 12, borderRadius: 12, cursor: 'pointer',
                background: 'linear-gradient(135deg,#EF4444,#B91C1C)', border: 'none', color: '#FFF',
                fontWeight: 700, fontSize: 13, fontFamily: 'inherit',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}
            >
              <Trash2 size={14} /> Confirmer la suppression
            </button>
            <button
              onClick={() => setConfirmation(false)}
              style={{
                flex: 1, padding: 12, borderRadius: 12, cursor: 'pointer',
                background: 'transparent', border: `1px solid ${theme.bordure}`, color: theme.texteDoux,
                fontWeight: 600, fontSize: 13, fontFamily: 'inherit',
              }}
            >
              Annuler
            </button>
          </div>
        ) : (
          <button
            data-testid="tiroir-supprimer"
            onClick={() => setConfirmation(true)}
            style={{
              width: '100%', marginTop: 10, padding: 12, borderRadius: 12, cursor: 'pointer',
              background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.35)', color: 'var(--abs-coral)',
              fontWeight: 600, fontSize: 13, fontFamily: 'inherit',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
          >
            <Trash2 size={14} /> Supprimer l’absence
          </button>
        ))}

        <p style={{ margin: '14px 0 0', fontSize: 11, color: theme.texteDoux, display: 'flex', alignItems: 'center', gap: 6, lineHeight: 1.6 }}>
          <CalendarOff size={12} />
          Approuver ou refuser change le statut de l’absence. La suppression l’efface partout, planning compris.
        </p>
        <AbsencesCulturalBand position="bottom" drawer/>
      </aside>
    </>
  )
}
