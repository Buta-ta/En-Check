import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw, Save, X } from 'lucide-react'
import './ModaleSemaineEntreprise.css'

const ROLES_AUTORISES = new Set(['admin', 'super_admin'])
const MESSAGE_INDISPONIBLE = 'Réglage indisponible : les règles de protection n’ont pas pu être confirmées. Aucune modification ne sera proposée.'

function normaliserRegles(data, entrepriseId) {
  if (!data || data.entreprise_id !== entrepriseId || data.protection_active !== true ||
    ![7, 30].includes(data.delai_jours) || !Number.isInteger(data.revision) || data.revision < 0 ||
    typeof data.peut_modifier !== 'boolean') return null
  return {
    delai_jours: data.delai_jours,
    revision: data.revision,
    peut_modifier: data.peut_modifier,
  }
}

async function lireRegles(client, entrepriseId) {
  const { data, error } = await client.rpc('encheck_planning_regles_v1_lire', {
    p_enterprise: entrepriseId,
  })
  if (error) throw error
  const regles = normaliserRegles(data, entrepriseId)
  if (!regles) throw new Error('Réponse des règles Planning illisible.')
  return regles
}

export default function ModaleReglesPlanning({ client, entreprise, role, onClose }) {
  const fermeture = useRef(null)
  const enCours = useRef(false)
  const monte = useRef(true)
  const [tentativeLecture, setTentativeLecture] = useState(0)
  const [etat, setEtat] = useState({ statut: 'chargement' })
  const [delaiChoisi, setDelaiChoisi] = useState(null)
  const [enregistrement, setEnregistrement] = useState(false)
  const [erreur, setErreur] = useState('')
  const [message, setMessage] = useState('')
  const autoriseLocalement = ROLES_AUTORISES.has(role)

  useEffect(() => {
    monte.current = true
    const precedent = document.activeElement
    fermeture.current?.focus()
    return () => {
      monte.current = false
      precedent?.focus?.()
    }
  }, [])

  useEffect(() => {
    let vivant = true
    setErreur('')
    setMessage('')
    setDelaiChoisi(null)

    if (!entreprise?.id) {
      setEtat({ statut: 'sans-entreprise' })
      return () => { vivant = false }
    }
    if (!autoriseLocalement) {
      setEtat({ statut: 'interdit' })
      return () => { vivant = false }
    }
    if (typeof client?.rpc !== 'function') {
      setEtat({ statut: 'indisponible' })
      return () => { vivant = false }
    }

    setEtat({ statut: 'chargement' })
    lireRegles(client, entreprise.id)
      .then(regles => {
        if (!vivant) return
        setEtat({ statut: 'pret', ...regles })
        setDelaiChoisi(regles.delai_jours)
      })
      .catch(() => {
        if (vivant) setEtat({ statut: 'indisponible' })
      })

    return () => { vivant = false }
  }, [client, entreprise?.id, autoriseLocalement, tentativeLecture])

  const fermer = useCallback(() => {
    if (!enCours.current) onClose?.()
  }, [onClose])

  useEffect(() => {
    const clavier = event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        fermer()
        return
      }
      if (event.key !== 'Tab') return

      const boite = fermeture.current?.closest('[role="dialog"]')
      const elements = [...(boite?.querySelectorAll('button:not(:disabled), input:not(:disabled)') || [])]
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
  }, [fermer])

  const reessayerLecture = () => {
    setErreur('')
    setMessage('')
    setEtat({ statut: 'chargement' })
    setTentativeLecture(nombre => nombre + 1)
  }

  const enregistrer = async () => {
    if (enCours.current || etat.statut !== 'pret' || etat.peut_modifier !== true ||
      !autoriseLocalement || ![7, 30].includes(delaiChoisi) || delaiChoisi === etat.delai_jours) return

    enCours.current = true
    setEnregistrement(true)
    setErreur('')
    setMessage('')
    const revisionLue = etat.revision
    const delaiDemande = delaiChoisi

    try {
      const { data, error: erreurRpc } = await client.rpc('encheck_planning_regles_v1_enregistrer', {
        p_enterprise: entreprise.id,
        p_delai_jours: delaiDemande,
        p_revision: revisionLue,
      })
      if (erreurRpc) throw erreurRpc

      const enregistre = normaliserRegles(data, entreprise.id)
      if (!enregistre || enregistre.delai_jours !== delaiDemande ||
        enregistre.revision !== revisionLue + 1 || enregistre.peut_modifier !== true) {
        throw new Error('Réponse d’enregistrement illisible.')
      }
      if (!monte.current) return
      setEtat({ statut: 'pret', ...enregistre })
      setDelaiChoisi(enregistre.delai_jours)
      setMessage(`Règle enregistrée : les modifications rétroactives sont limitées à ${enregistre.delai_jours} jours.`)
    } catch (erreurRpc) {
      if (!monte.current) return
      const conflit = erreurRpc?.code === '40001'
      try {
        const relecture = await lireRegles(client, entreprise.id)
        if (!monte.current) return
        setEtat({ statut: 'pret', ...relecture })
        setDelaiChoisi(relecture.delai_jours)
        setErreur(conflit
          ? 'Les règles ont changé depuis leur lecture. La valeur actuelle a été rechargée; vérifiez-la avant de réessayer.'
          : 'L’enregistrement n’a pas été confirmé. La valeur actuelle a été relue sur le serveur; vérifiez-la avant toute nouvelle tentative.')
      } catch {
        if (!monte.current) return
        setEtat({ statut: 'indisponible' })
        setDelaiChoisi(null)
        setErreur('L’enregistrement n’a pas pu être confirmé et les règles actuelles ne peuvent pas être relues. Fermez puis rouvrez cette fenêtre avant toute nouvelle tentative.')
      }
    } finally {
      enCours.current = false
      if (monte.current) setEnregistrement(false)
    }
  }

  const peutEnregistrer = etat.statut === 'pret' && etat.peut_modifier === true &&
    autoriseLocalement && [7, 30].includes(delaiChoisi) && delaiChoisi !== etat.delai_jours && !enregistrement

  return <div className="sk-semaine-voile" onMouseDown={event => { if (event.target === event.currentTarget) fermer() }}>
    <section className="sk-semaine-feuille" role="dialog" aria-modal="true" aria-labelledby="regles-planning-titre">
      <header className="sk-semaine-entete">
        <div>
          <p className="sk-semaine-sur-titre">Planning · Paramètres</p>
          <h2 id="regles-planning-titre">Règles de modification</h2>
          <p className="sk-regles-planning-identifiant">Entreprise : <strong>{entreprise?.name || 'Aucune entreprise sélectionnée'}</strong></p>
        </div>
        <button ref={fermeture} type="button" className="sk-semaine-fermer" aria-label="Fermer" disabled={enregistrement} onClick={fermer}><X size={19}/></button>
      </header>
      <div className="sk-semaine-contenu">
        {!entreprise?.id && <p className="sk-semaine-avis" role="status">Sélectionnez une entreprise dans la barre latérale pour consulter ses règles.</p>}
        {etat.statut === 'interdit' && <p className="sk-semaine-erreur" role="alert">Accès réservé à un administrateur autorisé. Ces réglages ne sont pas disponibles pour votre rôle.</p>}
        {etat.statut === 'chargement' && entreprise?.id && autoriseLocalement && <p role="status">Lecture des règles et vérification des protections serveur…</p>}
        {etat.statut === 'indisponible' && <>
          <p className="sk-semaine-erreur" role="alert">{erreur || MESSAGE_INDISPONIBLE}</p>
          {entreprise?.id && autoriseLocalement && <button type="button" className="sk-regles-planning-reessayer" onClick={reessayerLecture} disabled={enregistrement}><RefreshCw size={15}/> Réessayer la lecture</button>}
        </>}

        {etat.statut === 'pret' && <section className="sk-semaine-version sk-regles-planning" aria-labelledby="regles-planning-etat">
          <h3 id="regles-planning-etat">État des règles</h3>
          <p className="sk-semaine-note" role="status"><strong>Protections serveur confirmées.</strong> Délai actuellement actif : {etat.delai_jours} jours.</p>
          {etat.peut_modifier ? <fieldset className="sk-regles-planning-choix" disabled={enregistrement}>
            <legend>Nouveau délai de modification rétroactive</legend>
            {[7, 30].map(delai => <label key={delai} className={`sk-regles-planning-option${delaiChoisi === delai ? ' is-selected' : ''}`}>
              <input
                type="radio"
                name="regles-planning-delai"
                value={delai}
                checked={delaiChoisi === delai}
                onChange={() => { setDelaiChoisi(delai); setErreur(''); setMessage('') }}
              />
              <span>{delai} jours{delai === 7 ? ' · valeur par défaut' : ''}</span>
            </label>)}
          </fieldset> : <p className="sk-semaine-note" role="status">Consultation seule : vos droits ne permettent pas de modifier ce réglage.</p>}
          <ul className="sk-regles-planning-liste">
            <li>Un motif est obligatoire pour toute modification d’une date passée.</li>
            <li>Les contrôles serveur continuent de protéger les périodes couvertes par la paie et d’exiger les confirmations prévues. Aucun bulletin établi n’est recalculé automatiquement.</li>
          </ul>
          {erreur && <p className="sk-semaine-erreur" role="alert">{erreur}</p>}
          {message && <p className="sk-semaine-succes" role="status">{message}</p>}
          <p className="sk-semaine-note">Révision serveur : {etat.revision}.</p>
        </section>}
      </div>
      <footer className="sk-semaine-pied">
        <button type="button" onClick={fermer} disabled={enregistrement}>Fermer</button>
        {etat.statut === 'pret' && etat.peut_modifier === true && <button type="button" className="sk-semaine-enregistrer" onClick={enregistrer} disabled={!peutEnregistrer}>
          <Save size={15}/>{enregistrement ? 'Enregistrement…' : 'Enregistrer'}
        </button>}
      </footer>
    </section>
  </div>
}
