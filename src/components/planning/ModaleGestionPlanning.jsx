import { useEffect, useRef, useState } from 'react'
import {
  Building2,
  CalendarDays,
  Check,
  Copy,
  Settings2,
  UserRound,
  X,
} from 'lucide-react'

const PORTÉES = [
  { id: 'date', titre: 'Cette date', Icone: CalendarDays },
  { id: 'collaborateur', titre: 'Horaire habituel du collaborateur', Icone: UserRound },
  { id: 'entreprise', titre: 'Planning général de l’entreprise', Icone: Building2, description: 'Horaire appliqué par défaut' },
  { id: 'regles', titre: 'Règles de planification', Icone: Settings2 },
  {
    id: 'modeles',
    titre: 'Modèles d’horaires réutilisables',
    Icone: Copy,
    description: 'Modèles à appliquer, sans changer le planning général',
  },
]

function dateCourte(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null
  const valeur = new Date(`${date}T12:00:00Z`)
  if (!Number.isFinite(valeur.getTime()) || valeur.toISOString().slice(0, 10) !== date) return null
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(valeur)
}

function nomPortee(selection, contexte) {
  if (selection === 'date') return 'cette date uniquement'
  if (selection === 'collaborateur') {
    return contexte?.employeeName
      ? `l’horaire habituel de ${contexte.employeeName}`
      : 'l’horaire habituel d’un collaborateur'
  }
  if (selection === 'entreprise') return 'l’entreprise entière'
  if (selection === 'regles') return 'les règles de planification'
  return 'les modèles réutilisables'
}

function messageDisponibilite(selection, contexte, entrepriseDisponible, modelesNecessitentEntreprise) {
  if (selection === 'date') {
    if (!contexte?.employeeId || !contexte?.date) {
      return 'Pour modifier une seule date, ouvrez cette fenêtre depuis une case de collaborateur.'
    }
    if (!dateCourte(contexte.date)) {
      return 'La date de cette case est illisible : rouvrez le Planning puis sélectionnez une date valide.'
    }
    if (contexte.dateInterdite) {
      return 'Cette date est protégée par un jour férié, un congé ou une absence : aucune exception ne peut être ouverte ici.'
    }
  }
  if (selection === 'collaborateur' && !contexte?.employeeId) {
    return 'Pour modifier un horaire habituel, ouvrez cette fenêtre depuis la ligne du collaborateur concerné.'
  }
  if (selection === 'entreprise' && !entrepriseDisponible) {
    return 'Sélectionnez une entreprise dans la barre latérale avant de modifier son planning général.'
  }
  if (selection === 'modeles' && modelesNecessitentEntreprise && !entrepriseDisponible) {
    return 'Sélectionnez une entreprise dans la barre latérale avant de créer un modèle d’horaires entreprise.'
  }
  return ''
}

export default function ModaleGestionPlanning({
  initialScope = 'regles',
  contexte = null,
  entrepriseDisponible = true,
  modelesNecessitentEntreprise = false,
  onClose,
  onContinue,
}) {
  const [selection, setSelection] = useState(initialScope)
  const fermetureRef = useRef(null)
  const optionsRef = useRef({})
  const nomEmploye = contexte?.employeeName || ''
  const date = dateCourte(contexte?.date)
  const raisonIndisponible = messageDisponibilite(selection, contexte, entrepriseDisponible, modelesNecessitentEntreprise)
  const peutContinuer = !raisonIndisponible

  useEffect(() => {
    const precedent = document.activeElement
    fermetureRef.current?.focus()
    return () => precedent?.focus?.()
  }, [])

  useEffect(() => {
    const touche = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose?.()
        return
      }
      if (event.key === 'Tab') {
        const boite = fermetureRef.current?.closest('[role="dialog"]')
        const elements = [...(boite?.querySelectorAll('button:not(:disabled), [tabindex="0"]') || [])]
        if (elements.length && event.shiftKey && document.activeElement === elements[0]) {
          event.preventDefault()
          elements.at(-1).focus()
        } else if (elements.length && !event.shiftKey && document.activeElement === elements.at(-1)) {
          event.preventDefault()
          elements[0].focus()
        }
      }
    }
    document.addEventListener('keydown', touche)
    return () => document.removeEventListener('keydown', touche)
  }, [onClose])

  const choisirAvecClavier = (event, index) => {
    const sens = event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? -1
        : 0
    if (!sens) return
    event.preventDefault()
    const prochain = (index + sens + PORTÉES.length) % PORTÉES.length
    setSelection(PORTÉES[prochain].id)
    optionsRef.current[PORTÉES[prochain].id]?.focus()
  }

  const ouvrir = () => {
    if (!peutContinuer) return
    onContinue?.(selection)
  }

  const fermerDepuisFond = (event) => {
    if (event.target === event.currentTarget) onClose?.()
  }

  return (
    <div className="sk-gestion-planning-voile" onMouseDown={fermerDepuisFond}>
      <section
        className="sk-gestion-planning-feuille"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gestion-planning-titre"
        aria-describedby="gestion-planning-consigne"
      >
        <header className="sk-gestion-planning-entete">
          <div className="sk-gestion-planning-marque" aria-hidden="true"><Settings2 size={23} /></div>
          <div className="sk-gestion-planning-titres">
            <h2 id="gestion-planning-titre">Gérer le planning</h2>
            <p id="gestion-planning-consigne">Choisissez d’abord ce que vous voulez modifier.</p>
          </div>
          <button
            ref={fermetureRef}
            type="button"
            className="sk-gestion-planning-fermer"
            aria-label="Fermer"
            onClick={onClose}
          >
            <X size={21} />
          </button>
        </header>

        <div className="sk-gestion-planning-choix" role="radiogroup" aria-label="Portée de la modification">
          {PORTÉES.map(({ id, titre, Icone, description }, index) => {
            const active = selection === id
            const sousTitre = id === 'date'
              ? date
                ? `Exception pour ${date}`
                : 'Exception datée · une seule date'
              : id === 'collaborateur'
                ? nomEmploye
                  ? `Pour ${nomEmploye} · horaire récurrent`
                  : ''
                : description

            return (
              <button
                key={id}
                ref={(element) => { optionsRef.current[id] = element }}
                type="button"
                className={`sk-gestion-planning-option${active ? ' is-active' : ''}${id === 'date' ? ' is-date' : ''}`}
                role="radio"
                aria-checked={active}
                data-scope={id}
                onClick={() => setSelection(id)}
                onKeyDown={(event) => choisirAvecClavier(event, index)}
              >
                <Icone className="sk-gestion-planning-option-icone" size={31} strokeWidth={2.2} aria-hidden="true" />
                <span className="sk-gestion-planning-option-texte">
                  <strong>{titre}</strong>
                  {sousTitre && <span>{sousTitre}</span>}
                </span>
                <span className="sk-gestion-planning-radio" aria-hidden="true">
                  {active && <span />}
                </span>
              </button>
            )
          })}
        </div>

        <div className={`sk-gestion-planning-portee${raisonIndisponible ? ' has-warning' : ''}`} aria-live="polite">
          <span className="sk-gestion-planning-portee-icone" aria-hidden="true">
            <Check size={18} strokeWidth={3} />
          </span>
          <div>
            <strong>Portée : {nomPortee(selection, contexte)}</strong>
            {contexte?.employeeName && selection === 'date' && date && (
              <span className="sk-gestion-planning-portee-detail">{contexte.employeeName} · {date}</span>
            )}
            {raisonIndisponible && <span className="sk-gestion-planning-portee-message">{raisonIndisponible}</span>}
          </div>
        </div>

        <footer className="sk-gestion-planning-pied">
          <button type="button" className="sk-gestion-planning-annuler" onClick={onClose}>Annuler</button>
          <button
            type="button"
            className="sk-gestion-planning-continuer"
            disabled={!peutContinuer}
            onClick={ouvrir}
          >
            Continuer
          </button>
        </footer>
      </section>
    </div>
  )
}
