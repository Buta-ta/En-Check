import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import './ModaleSemaineEntreprise.css'

const MESSAGE_INDISPONIBLE = 'Réglage indisponible : les protections serveur ne sont pas confirmées. Aucune modification n’est possible ici. Les restrictions actuelles restent en vigueur.'

export default function ModaleReglesPlanning({ entreprise, onClose }) {
  const fermeture = useRef(null)

  useEffect(() => {
    const ancien = document.activeElement
    fermeture.current?.focus()
    return () => ancien?.focus?.()
  }, [])

  useEffect(() => {
    const clavier = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose?.()
        return
      }
      if (event.key !== 'Tab') return

      const boite = fermeture.current?.closest('[role="dialog"]')
      const elements = [...(boite?.querySelectorAll('button:not(:disabled)') || [])]
      if (!elements.length) return
      if (event.shiftKey && document.activeElement === elements[0]) {
        event.preventDefault()
        elements.at(-1).focus()
      } else if (!event.shiftKey && document.activeElement === elements.at(-1)) {
        event.preventDefault()
        elements[0].focus()
      }
    }
    document.addEventListener('keydown', clavier)
    return () => document.removeEventListener('keydown', clavier)
  }, [onClose])

  return <div className="sk-semaine-voile" onMouseDown={event => { if (event.target === event.currentTarget) onClose?.() }}>
    <section className="sk-semaine-feuille" role="dialog" aria-modal="true" aria-labelledby="regles-planning-titre">
      <header className="sk-semaine-entete">
        <div>
          <p className="sk-semaine-sur-titre">Planning · Paramètres</p>
          <h2 id="regles-planning-titre">Règles de modification</h2>
          <p className="sk-regles-planning-identifiant">Identifiant entreprise : <strong>{entreprise?.name || 'Aucune entreprise sélectionnée'}</strong></p>
        </div>
        <button ref={fermeture} type="button" className="sk-semaine-fermer" aria-label="Fermer" onClick={() => onClose?.()}><X size={19}/></button>
      </header>
      <div className="sk-semaine-contenu">
        {!entreprise?.id && <p className="sk-semaine-avis" role="status">Sélectionnez une entreprise dans la barre latérale pour consulter ses règles.</p>}
        <p className="sk-semaine-erreur" role="alert">{MESSAGE_INDISPONIBLE}</p>
        <section className="sk-semaine-version sk-regles-planning" aria-labelledby="regles-planning-etat">
          <h3 id="regles-planning-etat">État des règles</h3>
          <p className="sk-semaine-note" role="status"><strong>Règles prévues, non confirmées actives.</strong></p>
          <ul className="sk-regles-planning-liste">
            <li>Pour une date passée, un motif est obligatoire.</li>
            <li>Si un bulletin est établi pour la personne et la période, seul un administrateur autorisé peut corriger, après avertissement et confirmation. Aucun bulletin établi ne sera recalculé automatiquement.</li>
          </ul>
          <p className="sk-semaine-note">Un aperçu de paie reste provisoire et ne constitue pas un bulletin établi.</p>
        </section>
      </div>
      <footer className="sk-semaine-pied">
        <button type="button" onClick={() => onClose?.()}>Fermer</button>
      </footer>
    </section>
  </div>
}
