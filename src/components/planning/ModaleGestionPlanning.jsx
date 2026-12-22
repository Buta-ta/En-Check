import { createElement, useEffect, useMemo, useRef, useState } from 'react'
import {
  Briefcase,
  Building2,
  CalendarDays,
  CalendarRange,
  Check,
  Clock3,
  Copy,
  Plus,
  Settings2,
  X,
} from 'lucide-react'

const PORTÉES = [
  { id: 'collaborateur', titre: 'Horaire habituel du collaborateur', Icone: Clock3, description: 'Rythme récurrent d’une personne' },
  { id: 'date', titre: 'Horaire non récurrent', Icone: CalendarDays, description: 'Une date uniquement, sans modifier l’horaire habituel' },
  { id: 'semaine-entreprise', titre: 'Semaine type entreprise', Icone: CalendarRange, description: 'Définir la semaine de référence' },
  { id: 'entreprise', titre: 'Planning général de l’entreprise', Icone: Building2, description: 'Horaire appliqué par défaut' },
  { id: 'regles', titre: 'Règles de planification', Icone: Settings2, description: 'Délais et protections de modification' },
  { id: 'modeles', titre: 'Modèles réutilisables', Icone: Copy, description: 'Parcourir les modèles à glisser sur la grille' },
  { id: 'horaire-entreprise', titre: 'Créer un horaire entreprise', Icone: Briefcase, description: 'Ajouter un modèle de planning partagé' },
  { id: 'modele-personnalise', titre: 'Nouveau modèle En-Check', Icone: Plus, description: 'Créer un horaire, une pause, un repos ou une absence' },
  { id: 'semaine-versionnee', titre: 'Semaine générale versionnée', Icone: CalendarDays, description: 'Consulter les versions datées de l’entreprise', interne: true },
]

function dateIsoValide(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const valeur = new Date(`${date}T00:00:00.000Z`)
  return Number.isFinite(valeur.getTime()) && valeur.toISOString().slice(0, 10) === date
}

function messageDisponibilite(selection, contexte, entrepriseDisponible, employeId, semaineVersionneeDisponible, dateSelectionnee) {
  if (selection === 'collaborateur' && !contexte?.employeeId && !contexte?.collaborateurEnCreation && !employeId) {
    return 'Sélectionnez un collaborateur pour ouvrir son horaire habituel.'
  }
  if (selection === 'date' && contexte?.collaborateurEnCreation) {
    return 'Enregistrez d’abord la fiche avant de créer une exception sur une date.'
  }
  if (selection === 'date' && !contexte?.employeeId && !employeId) {
    return 'Sélectionnez un collaborateur pour créer un horaire non récurrent.'
  }
  if (selection === 'date' && !dateIsoValide(dateSelectionnee)) {
    return 'Choisissez une date pour cet horaire non récurrent.'
  }
  if (['semaine-entreprise', 'entreprise', 'horaire-entreprise'].includes(selection) && !entrepriseDisponible) {
    return 'Sélectionnez une entreprise dans la barre latérale avant de continuer.'
  }
  if (selection === 'semaine-versionnee' && (!entrepriseDisponible || !semaineVersionneeDisponible)) {
    return 'La semaine générale versionnée n’est pas disponible pour cette entreprise.'
  }
  return ''
}

function nomPortee(selection, contexte, employeSelectionne) {
  if (!selection) return 'Choisissez une destination'
  if (selection === 'collaborateur') {
    const nom = contexte?.employeeName || employeSelectionne
    return nom ? `l’horaire habituel de ${nom}` : 'l’horaire habituel d’un collaborateur'
  }
  if (selection === 'date') {
    const nom = contexte?.employeeName || employeSelectionne
    return nom ? `un horaire non récurrent pour ${nom}` : 'un horaire non récurrent pour un collaborateur'
  }
  const portee = PORTÉES.find(option => option.id === selection)
  return portee?.titre.toLocaleLowerCase('fr-FR') || 'le planning'
}

export default function ModaleGestionPlanning({
  initialScope = null,
  contexte = null,
  employes = [],
  entrepriseDisponible = true,
  semaineVersionneeDisponible = false,
  peutGererRegles = false,
  scopesDisponibles = null,
  onClose,
  onContinue,
}) {
  const portees = useMemo(
    () => PORTÉES.filter(portee =>
      (!Array.isArray(scopesDisponibles) || scopesDisponibles.includes(portee.id)) &&
      (!portee.interne || semaineVersionneeDisponible) &&
      (portee.id !== 'regles' || peutGererRegles),
    ),
    [scopesDisponibles, semaineVersionneeDisponible, peutGererRegles],
  )
  const porteeInitiale = portees.some(portee => portee.id === initialScope) ? initialScope : ''
  const [selection, setSelection] = useState(porteeInitiale)
  const [employeId, setEmployeId] = useState(contexte?.employeeId || '')
  const [dateSelectionnee, setDateSelectionnee] = useState(contexte?.date || '')
  const fermetureRef = useRef(null)
  const optionsRef = useRef({})
  const employe = employes.find(personne => personne.id === employeId)
  const nomEmploye = contexte?.employeeName || [employe?.first_name, employe?.last_name].filter(Boolean).join(' ')
  const raisonIndisponible = messageDisponibilite(selection, contexte, entrepriseDisponible, employeId, semaineVersionneeDisponible, dateSelectionnee)
  const peutContinuer = Boolean(selection) && !raisonIndisponible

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
        const elements = [...(boite?.querySelectorAll('button:not(:disabled), select:not(:disabled), [tabindex="0"]') || [])]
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
    const prochain = (index + sens + portees.length) % portees.length
    setSelection(portees[prochain].id)
    optionsRef.current[portees[prochain].id]?.focus()
  }

  const ouvrir = () => {
    if (!peutContinuer) return
    if (selection === 'collaborateur') {
      onContinue?.(selection, { employeeId: contexte?.employeeId || employeId })
      return
    }
    if (selection === 'date') {
      onContinue?.(selection, { employeeId: contexte?.employeeId || employeId, date: dateSelectionnee })
      return
    }
    onContinue?.(selection, {})
  }

  const fermerDepuisFond = (event) => {
    if (event.target === event.currentTarget) onClose?.()
  }
  const detailsPortee = nomPortee(selection, contexte, nomEmploye)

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
            <p id="gestion-planning-consigne">Choisissez la fonction à ouvrir. Chaque réglage garde sa portée.</p>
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

        <div className="sk-gestion-planning-choix" role="radiogroup" aria-label="Fonctions du planning">
          {portees.map(({ id, titre, Icone, description }, index) => {
            const active = selection === id
            const sousTitre = id === 'collaborateur'
              ? nomEmploye
                ? `Pour ${nomEmploye} · récurrent`
                : description
              : id === 'date' && nomEmploye
                ? `Pour ${nomEmploye} · une date uniquement`
                : description

            return (
              <button
                key={id}
                ref={(element) => { optionsRef.current[id] = element }}
                type="button"
                className={`sk-gestion-planning-option${active ? ' is-active' : ''}`}
                role="radio"
                aria-checked={active}
                data-scope={id}
                onClick={() => setSelection(id)}
                onKeyDown={(event) => choisirAvecClavier(event, index)}
              >
                {createElement(Icone, { className: 'sk-gestion-planning-option-icone', size: 27, strokeWidth: 2.2, 'aria-hidden': true })}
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

        {['collaborateur', 'date'].includes(selection) && !contexte?.employeeId && !contexte?.collaborateurEnCreation && (
          <div className="sk-gestion-planning-employe">
            <label htmlFor="gestion-planning-employe">Collaborateur</label>
            <select id="gestion-planning-employe" value={employeId} onChange={event => setEmployeId(event.target.value)}>
              <option value="">Sélectionner un collaborateur</option>
              {employes.map(personne => <option key={personne.id} value={personne.id}>
                {[personne.first_name, personne.last_name].filter(Boolean).join(' ') || personne.matricule || 'Collaborateur'}
              </option>)}
            </select>
            {!employes.length && <span>Aucun collaborateur disponible dans ce périmètre.</span>}
          </div>
        )}

        {selection === 'date' && !contexte?.collaborateurEnCreation && (
          <div className="sk-gestion-planning-employe sk-gestion-planning-date">
            <label htmlFor="gestion-planning-date">Date concernée</label>
            <input
              id="gestion-planning-date"
              type="date"
              value={dateSelectionnee}
              aria-describedby="gestion-planning-date-aide"
              onChange={event => setDateSelectionnee(event.target.value)}
            />
            <span id="gestion-planning-date-aide">Cette modification ne changera pas l’horaire habituel. Les droits, délais et protections de paie seront vérifiés avant l’enregistrement.</span>
          </div>
        )}

        <div className={`sk-gestion-planning-portee${raisonIndisponible ? ' has-warning' : ''}`} aria-live="polite">
          <span className="sk-gestion-planning-portee-icone" aria-hidden="true">
            <Check size={18} strokeWidth={3} />
          </span>
          <div>
            <strong>{selection ? `Destination : ${detailsPortee}` : detailsPortee}</strong>
            {nomEmploye && ['collaborateur', 'date'].includes(selection) && (
              <span className="sk-gestion-planning-portee-detail">Collaborateur déjà sélectionné : {nomEmploye}</span>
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
            Ouvrir
          </button>
        </footer>
      </section>
    </div>
  )
}
