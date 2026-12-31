import { useEffect, useRef } from 'react'
import {
  Ban,
  CalendarOff,
  CheckCircle2,
  ChevronRight,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react'
import { getMotifConfig } from '../constants/motifsAbsence'
import './ConflitAbsenceModal.css'

const DECISIONS = [
  {
    action: 'kept_absence',
    className: 'maintenir',
    icon: CheckCircle2,
    title: 'Maintenir l’absence',
    subtitle: 'Conserver l’absence et le pointage.',
  },
  {
    action: 'cancelled_absence',
    className: 'annuler',
    icon: CalendarOff,
    title: 'Annuler l’absence',
    subtitle: 'Le pointage est conservé, l’absence annulée.',
  },
  {
    action: 'ignored_conflict',
    className: 'ignorer',
    icon: Ban,
    title: 'Ignorer le conflit',
    subtitle: 'Marquer comme vu sans autre modification.',
  },
]

function dateSansHeure(value, avecAnnee = false) {
  if (!value) return ''
  const estDateSeule = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
  const date = estDateSeule ? new Date(`${value}T12:00:00Z`) : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    ...(avecAnnee ? { year: 'numeric' } : {}),
    ...(estDateSeule ? { timeZone: 'UTC' } : {}),
  })
}

function periodeAbsence(debut, fin) {
  if (!debut) return '—'
  const memeJour = String(debut).slice(0, 10) === String(fin || debut).slice(0, 10)
  const anneeDifferente = String(debut).slice(0, 4) !== String(fin || debut).slice(0, 4)
  const premierJour = dateSansHeure(debut, anneeDifferente)
  if (memeJour) return premierJour || '—'
  const dernierJour = dateSansHeure(fin, anneeDifferente)
  return [premierJour, dernierJour].filter(Boolean).join(' – ') || '—'
}

function formatPointage(attendance, timeZone) {
  if (!attendance?.check_time) return ''
  const date = new Date(attendance.check_time)
  if (Number.isNaN(date.getTime())) return ''

  const optionsDate = { day: 'numeric', month: 'short', year: 'numeric' }
  const optionsHeure = { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }
  const formater = (options) => {
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        ...options,
        ...(timeZone ? { timeZone } : {}),
      }).format(date)
    } catch {
      return new Intl.DateTimeFormat('fr-FR', options).format(date)
    }
  }

  const type = String(attendance.check_type || '').toLowerCase()
  const libelle = type === 'in' ? 'Entrée' : type === 'out' ? 'Sortie' : 'Pointage'
  return `${libelle} · ${formater(optionsDate)} · ${formater(optionsHeure)}`
}

function nomEmploye(personne) {
  const nom = [personne?.first_name, personne?.last_name].filter(Boolean).join(' ').trim()
  return nom || 'Employé'
}

export default function ConflitAbsenceModal({
  open = true,
  absence,
  employee,
  attendance,
  attendanceLoading = false,
  attendanceError = false,
  note = '',
  onNoteChange,
  resolving = false,
  onResolve,
  onClose,
  idPrefix = 'conflit-absence',
}) {
  const closeButtonRef = useRef(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return undefined
    const focusBeforeOpen = document.activeElement
    const overflowBeforeOpen = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    const onKeyDown = (event) => {
      if (event.key === 'Escape') onCloseRef.current?.()
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = overflowBeforeOpen
      if (focusBeforeOpen?.isConnected) focusBeforeOpen.focus()
    }
  }, [open])

  if (!open) return null

  const motif = absence?.reason ? getMotifConfig(absence.reason).label.toLocaleLowerCase('fr-FR') : 'Non précisé'
  const periode = periodeAbsence(absence?.start_date, absence?.end_date)
  const pointage = formatPointage(attendance, absence?.enterprises?.timezone)
  const employe = nomEmploye(employee || absence?.employees)

  return (
    <div
      className="conflit-absence-voile"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
      data-testid="conflit-absence-voile"
    >
      <section
        className="conflit-absence-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${idPrefix}-titre`}
        aria-describedby={`${idPrefix}-explication`}
        onClick={(event) => event.stopPropagation()}
        data-testid="conflit-absence-modal"
      >
        <header className="conflit-absence-entete">
          <div className="conflit-absence-sceau" aria-hidden="true"><ShieldCheck size={25} /></div>
          <div className="conflit-absence-intro">
            <h2 id={`${idPrefix}-titre`}>Examiner le conflit</h2>
            <p>{employe}</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="conflit-absence-fermer"
            onClick={() => onClose?.()}
            aria-label="Fermer la fenêtre de conflit"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="conflit-absence-corps">
          <div className="conflit-absence-contexte" id={`${idPrefix}-explication`}>
            <h3>Conflit détecté</h3>
            <p>
              Une présence a été pointée pendant une absence déclarée.{' '}
              <strong>Rien n’est modifié avant votre choix ; le pointage reste conservé.</strong>
            </p>
          </div>

          <div className="conflit-absence-faits" role="group" aria-label="Faits liés au conflit">
            <div className="conflit-absence-fait conflit-absence-fait-motif">
              <span>Motif d’absence</span>
              <strong>{motif}</strong>
            </div>
            <div className="conflit-absence-fait conflit-absence-fait-periode">
              <span>Période</span>
              <strong>{periode}</strong>
            </div>
            <div className="conflit-absence-fait conflit-absence-fait-pointage" aria-live="polite">
              <span>Pointage réel</span>
              <strong>
                {attendanceLoading ? (
                  <span className="conflit-absence-chargement" role="status"><RefreshCw size={14} aria-hidden="true" /> Lecture du pointage réel…</span>
                ) : pointage || (attendanceError
                  ? 'Le pointage lié ne peut pas être affiché pour le moment.'
                  : 'Aucun pointage associé à ce conflit.')}
              </strong>
            </div>
          </div>

          <div className="conflit-absence-note">
            <label htmlFor={`${idPrefix}-note`}>Note de résolution <span>(facultatif)</span></label>
            <textarea
              id={`${idPrefix}-note`}
              value={note}
              onChange={(event) => onNoteChange?.(event.target.value)}
              placeholder="Ajouter un contexte pour le suivi…"
              rows={3}
              disabled={resolving}
            />
          </div>
        </div>

        <footer className="conflit-absence-pied" aria-label="Résolution du conflit">
          <div className="conflit-absence-pied-entete">
            <h3>Choisir une décision</h3>
            <p>Votre choix sera conservé dans l’historique du conflit.</p>
          </div>
          <div className="conflit-absence-decisions" role="group" aria-label="Choisir une décision">
            {DECISIONS.map(({ action, className, icon: Icon, title, subtitle }) => (
              <button
                key={action}
                type="button"
                className={`conflit-absence-decision conflit-absence-decision-${className}`}
                onClick={() => onResolve?.(action)}
                disabled={resolving || attendanceLoading || !onResolve}
                data-testid={`abs-conflit-action-${action}`}
              >
                <Icon size={22} aria-hidden="true" />
                <span className="conflit-absence-decision-texte">
                  <strong>{title}</strong>
                  <small>{subtitle}</small>
                </span>
                <ChevronRight size={19} aria-hidden="true" />
              </button>
            ))}
          </div>
          {resolving && <p className="conflit-absence-en-cours" role="status">Enregistrement de la décision…</p>}
        </footer>
      </section>
    </div>
  )
}
