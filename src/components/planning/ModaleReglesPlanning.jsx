import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import './ModaleSemaineEntreprise.css'

// Contrat réservé à la future politique serveur. Une réponse partielle ou une
// API absente ne doit jamais activer un réglage qui ne serait pas appliqué.
function lireReponse(data, entrepriseId) {
  if (!data || data.entreprise_id !== entrepriseId || data.protection_active !== true ||
      ![7, 30].includes(data.delai_jours) || !Number.isInteger(data.revision) || data.revision < 0 ||
      typeof data.peut_modifier !== 'boolean') throw new Error('Réglage indisponible')
  return data
}

export default function ModaleReglesPlanning({ client, entreprise, onClose }) {
  const [lecture, setLecture] = useState({ statut: 'chargement' })
  const [choix, setChoix] = useState(null)
  const fermeture = useRef(null), verrou = useRef(false), vivant = useRef(true)
  useEffect(() => {
    vivant.current = true
    const ancien = document.activeElement
    fermeture.current?.focus()
    return () => { vivant.current = false; ancien?.focus?.() }
  }, [])
  useEffect(() => {
    let actif = true
    if (!entreprise?.id) return undefined
    client.rpc('encheck_planning_regles_v1_lire', { p_enterprise: entreprise.id }).then(({ data, error }) => {
      if (error) throw error
      const regles = lireReponse(data, entreprise.id)
      if (actif) { setLecture({ statut: 'pret', regles }); setChoix(regles.delai_jours) }
    }).catch(() => { if (actif) setLecture({ statut: 'indisponible' }) })
    return () => { actif = false }
  }, [client, entreprise?.id])
  const fermer = () => { if (!verrou.current) onClose() }
  useEffect(() => {
    const clavier = e => {
      if (e.key === 'Escape') { e.stopPropagation(); fermer(); return }
      if (e.key !== 'Tab') return
      const boite = fermeture.current?.closest('[role="dialog"]')
      const elements = [...(boite?.querySelectorAll('button:not(:disabled),select:not(:disabled)') || [])]
      if (elements.length && e.shiftKey && document.activeElement === elements[0]) { e.preventDefault(); elements.at(-1).focus() }
      else if (elements.length && !e.shiftKey && document.activeElement === elements.at(-1)) { e.preventDefault(); elements[0].focus() }
    }
    document.addEventListener('keydown', clavier)
    return () => document.removeEventListener('keydown', clavier)
  })
  const sauvegarder = async () => {
    if (verrou.current || lecture.statut !== 'pret' || !lecture.regles.peut_modifier || choix === lecture.regles.delai_jours || ![7, 30].includes(choix)) return
    verrou.current = true
    setLecture(l => ({ ...l, statut: 'enregistrement' }))
    try {
      const { data, error } = await client.rpc('encheck_planning_regles_v1_enregistrer', { p_enterprise: entreprise.id, p_delai_jours: choix, p_revision: lecture.regles.revision })
      if (error) throw error
      const regles = lireReponse(data, entreprise.id)
      if (regles.delai_jours !== choix || regles.revision !== lecture.regles.revision + 1) throw new Error('Réponse non confirmée')
      if (vivant.current) { setLecture({ statut: 'pret', regles, message: 'Réglage enregistré.' }); setChoix(regles.delai_jours) }
    } catch {
      if (vivant.current) setLecture({ statut: 'incertain' })
    } finally { verrou.current = false }
  }
  return <div className="sk-semaine-voile" onMouseDown={e => { if (e.target === e.currentTarget) fermer() }}>
    <section className="sk-semaine-feuille" role="dialog" aria-modal="true" aria-labelledby="regles-planning-titre">
      <header className="sk-semaine-entete"><div><p className="sk-semaine-sur-titre">Planning · Paramètres</p><h2 id="regles-planning-titre">Règles de modification</h2><p>{entreprise?.name || 'Aucune entreprise sélectionnée'}</p></div><button ref={fermeture} type="button" className="sk-semaine-fermer" aria-label="Fermer" disabled={lecture.statut === 'enregistrement'} onClick={fermer}><X size={19}/></button></header>
      <div className="sk-semaine-contenu">
        {!entreprise?.id && <p className="sk-semaine-avis" role="status">Sélectionnez une entreprise dans la barre latérale pour consulter ses règles.</p>}
        {entreprise?.id && lecture.statut === 'chargement' && <p role="status">Vérification des règles…</p>}
        {entreprise?.id && lecture.statut === 'indisponible' && <p className="sk-semaine-erreur" role="alert">Réglage indisponible : les protections serveur ne sont pas confirmées. Aucune modification n’est possible ici. Les restrictions actuelles restent en vigueur.</p>}
        {lecture.statut === 'incertain' && <p className="sk-semaine-erreur" role="alert">Enregistrement non confirmé. Fermez puis rouvrez cette fenêtre pour vérifier le réglage avant de réessayer.</p>}
        {lecture.regles && <><label className="sk-semaine-label" htmlFor="regles-delai">Limite pour corriger une date passée</label><select id="regles-delai" value={choix ?? ''} disabled={lecture.statut !== 'pret' || !lecture.regles.peut_modifier} onChange={e => setChoix(Number(e.target.value))}><option value="7">7 jours</option><option value="30">30 jours</option></select>{!lecture.regles.peut_modifier && <p className="sk-semaine-note">Seul un administrateur autorisé peut modifier ce réglage.</p>}{lecture.message && <p role="status">{lecture.message}</p>}</>}
        {lecture.statut !== 'pret' && <p className="sk-semaine-note"><strong>Règles prévues, non confirmées actives.</strong></p>}
        <p className="sk-semaine-note">Pour une date passée : motif obligatoire. Si un bulletin est établi pour la personne et la période, seul un administrateur autorisé pourra corriger après avertissement et confirmation. Aucun bulletin établi ne sera recalculé automatiquement.</p>
        <p className="sk-semaine-note">Un aperçu de paie reste provisoire : il ne constitue pas un bulletin établi.</p>
      </div>
      <footer className="sk-semaine-pied"><button type="button" onClick={fermer} disabled={lecture.statut === 'enregistrement'}>Fermer</button><button type="button" className="sk-semaine-enregistrer" onClick={sauvegarder} disabled={lecture.statut !== 'pret' || !lecture.regles?.peut_modifier || choix === lecture.regles.delai_jours}>Enregistrer</button></footer>
    </section>
  </div>
}
