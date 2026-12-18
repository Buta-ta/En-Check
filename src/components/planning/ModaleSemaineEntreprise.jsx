import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import './ModaleSemaineEntreprise.css'

const NOMS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const nouvelleSemaine = () => NOMS.map((_, i) => ({ jour: i + 1, etat: 'indefini' }))
const minutes = (heure) => {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(heure || '')) return null
  const [h, m] = heure.split(':').map(Number)
  return h * 60 + m
}
const duree = (a, b) => (b - a + 1440) % 1440

function verifier(jour) {
  if (jour.etat !== 'travail') return null
  const debut = minutes(jour.debut), fin = minutes(jour.fin)
  if (debut === null || fin === null || debut === fin) return 'Renseignez une arrivée et un départ différents.'
  if (jour.pause) {
    const pd = minutes(jour.pause_debut), pf = minutes(jour.pause_fin)
    if (pd === null || pf === null || pd === pf || duree(debut, pd) + duree(pd, pf) > duree(debut, fin)) {
      return 'La pause doit être complète et comprise dans le service.'
    }
  }
  return null
}
function dureePrevue(jour) {
  if (jour.etat !== 'travail' || verifier(jour)) return null
  let valeur = duree(minutes(jour.debut), minutes(jour.fin))
  if (jour.pause) valeur -= duree(minutes(jour.pause_debut), minutes(jour.pause_fin))
  return `${Math.floor(valeur / 60)} h ${String(valeur % 60).padStart(2, '0')}`
}

export default function ModaleSemaineEntreprise({ client, entreprise, onClose }) {
  const [jours, setJours] = useState(nouvelleSemaine)
  const [revision, setRevision] = useState(null)
  const [actif, setActif] = useState(0)
  const [chargement, setChargement] = useState(true)
  const [enregistrement, setEnregistrement] = useState(false)
  const [erreur, setErreur] = useState('')
  const [message, setMessage] = useState('')
  const [modifie, setModifie] = useState(false)
  const [reouvertureRequise, setReouvertureRequise] = useState(false)
  const fermerRef = useRef(null)
  const enCours = useRef(false)
  const actifRef = useRef(true)

  useEffect(() => {
    actifRef.current = true
    const ancienFocus = document.activeElement
    fermerRef.current?.focus()
    const lire = async () => {
      try {
        const { data, error } = await client.rpc('encheck_semaine_entreprise_lire', { p_enterprise: entreprise.id })
        if (!actifRef.current) return
        if (error) throw error
        if (!data || !Number.isInteger(data.revision) || (data.jours !== null && (!Array.isArray(data.jours) || data.jours.length !== 7 || data.jours.some((j, i) => !j || j.jour !== i + 1 || !['indefini', 'repos', 'travail'].includes(j.etat))))) throw new Error('Réponse illisible')
        setJours(data.jours ?? nouvelleSemaine())
        setRevision(data.revision)
      } catch {
        if (actifRef.current) setErreur('Impossible de charger la semaine. Aucun changement ne peut être enregistré. Vérifiez vos droits ou réessayez plus tard.')
      } finally {
        if (actifRef.current) setChargement(false)
      }
    }
    lire()
    return () => { actifRef.current = false; ancienFocus?.focus?.() }
  }, [client, entreprise.id])

  const fermer = () => {
    if (enregistrement) return
    if (modifie && !window.confirm('Fermer sans enregistrer les modifications ?')) return
    onClose()
  }
  useEffect(() => {
    const touche = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); fermer() }
      if (e.key === 'Tab') {
        const dialog = fermerRef.current?.closest('[role="dialog"]')
        const items = dialog ? Array.from(dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]')) : []
        if (!items.length) return
        if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[items.length - 1].focus() }
        else if (!e.shiftKey && document.activeElement === items[items.length - 1]) { e.preventDefault(); items[0].focus() }
      }
    }
    document.addEventListener('keydown', touche)
    return () => document.removeEventListener('keydown', touche)
  })

  const changer = (valeurs) => {
    setJours((anciens) => anciens.map((j, i) => i === actif ? { ...j, ...valeurs } : j))
    setModifie(true); setErreur(''); setMessage('')
  }
  const enregistrer = async () => {
    if (enCours.current || revision === null) return
    const invalide = jours.findIndex((j) => verifier(j))
    if (invalide >= 0) { setActif(invalide); setErreur(`${NOMS[invalide]} : ${verifier(jours[invalide])}`); return }
    enCours.current = true; setEnregistrement(true); setErreur(''); setMessage('')
    try {
      const propres = jours.map((j) => j.etat === 'travail'
        ? { jour: j.jour, etat: j.etat, debut: j.debut, fin: j.fin, pause: !!j.pause, pause_debut: j.pause ? j.pause_debut : null, pause_fin: j.pause ? j.pause_fin : null }
        : { jour: j.jour, etat: j.etat })
      const { data, error } = await client.rpc('encheck_semaine_entreprise_enregistrer', { p_enterprise: entreprise.id, p_jours: propres, p_revision: revision })
      if (error) throw error
      if (!Number.isInteger(data)) throw new Error('Réponse illisible')
      if (!actifRef.current) return
      setRevision(data); setJours(propres); setModifie(false); setMessage('Semaine enregistrée. Elle ne modifie pas encore le planning des employés.')
    } catch (e) {
      if (actifRef.current) {
        setReouvertureRequise(true)
        setErreur(e?.code === '40001' ? 'Cette semaine a été modifiée ailleurs. Fermez puis rouvrez le formulaire avant de réessayer.' : 'Enregistrement non confirmé. Fermez puis rouvrez le formulaire pour vérifier la semaine enregistrée avant de réessayer.')
      }
    } finally {
      enCours.current = false
      if (actifRef.current) setEnregistrement(false)
    }
  }
  const jour = jours[actif]
  const prevu = dureePrevue(jour)
  const bloque = chargement || enregistrement || revision === null || reouvertureRequise

  return <div className="sk-semaine-voile" onMouseDown={(e) => { if (e.target === e.currentTarget) fermer() }}>
    <section className="sk-semaine-feuille" role="dialog" aria-modal="true" aria-labelledby="semaine-entreprise-titre">
      <header className="sk-semaine-entete">
        <div><p className="sk-semaine-sur-titre">Planning · Entreprise</p><h2 id="semaine-entreprise-titre">Horaires du planning</h2><p>Semaine type · {entreprise.name}</p></div>
        <button ref={fermerRef} type="button" className="sk-semaine-fermer" onClick={fermer} disabled={enregistrement} aria-label="Fermer"><X size={19} /></button>
      </header>
      <div className="sk-semaine-contenu">
        <div className="sk-semaine-avis"><strong>Configuration séparée.</strong> Ces horaires ne sont pas encore appliqués aux employés et ne changent ni les pointages ni les heures supplémentaires.</div>
        {chargement && <p role="status">Chargement de la semaine…</p>}
        {erreur && <p className="sk-semaine-erreur" role="alert">{erreur}</p>}
        {message && <p className="sk-semaine-succes" role="status">{message}</p>}
        {!chargement && revision !== null && <>
          <p className="sk-semaine-label">Choisir un jour</p>
          <div className="sk-semaine-jours" aria-label="Jours de la semaine">
            {jours.map((j, i) => <button type="button" key={j.jour} disabled={enregistrement} aria-pressed={actif === i} onClick={() => setActif(i)}>
              <strong>{NOMS[i].slice(0, 3)}</strong><span>{j.etat === 'travail' ? 'Horaire' : j.etat === 'repos' ? 'Repos' : 'À définir'}</span>
            </button>)}
          </div>
          <fieldset className="sk-semaine-jour" disabled={enregistrement || reouvertureRequise}>
            <legend>{NOMS[actif]}</legend>
            <label className="sk-semaine-label" htmlFor="sem-etat">Statut du jour</label>
            <select id="sem-etat" value={jour.etat} onChange={(e) => changer({ etat: e.target.value, ...(e.target.value === 'travail' && !jour.debut ? { debut: '08:00', fin: '17:00', pause: false } : {}) })}>
              <option value="indefini">À définir</option><option value="travail">Horaire de travail</option><option value="repos">Repos</option>
            </select>
            {jour.etat === 'travail' && <>
              <div className="sk-semaine-heures">
                <label>Début<input type="time" value={jour.debut || ''} onChange={(e) => changer({ debut: e.target.value })} /></label>
                <label>Fin<input type="time" value={jour.fin || ''} onChange={(e) => changer({ fin: e.target.value })} /></label>
              </div>
              <label className="sk-semaine-pause"><input type="checkbox" checked={!!jour.pause} onChange={(e) => changer({ pause: e.target.checked })} /> Inclure une pause</label>
              {jour.pause && <div className="sk-semaine-heures">
                <label>Début de pause<input type="time" value={jour.pause_debut || ''} onChange={(e) => changer({ pause_debut: e.target.value })} /></label>
                <label>Fin de pause<input type="time" value={jour.pause_fin || ''} onChange={(e) => changer({ pause_fin: e.target.value })} /></label>
              </div>}
              <p className="sk-semaine-duree">{prevu ? `${prevu} prévues` : 'Durée prévue à compléter'}</p>
              <p className="sk-semaine-note">Si la fin est avant le début, le service se termine le lendemain.</p>
            </>}
            {jour.etat === 'indefini' && <p className="sk-semaine-note">Ce jour n’a pas encore été défini. Il n’est pas considéré comme un repos.</p>}
          </fieldset>
        </>}
      </div>
      <footer className="sk-semaine-pied"><button type="button" onClick={fermer} disabled={enregistrement}>Fermer</button><button type="button" className="sk-semaine-enregistrer" onClick={enregistrer} disabled={bloque || !modifie}>{enregistrement ? 'Enregistrement…' : 'Enregistrer'}</button></footer>
    </section>
  </div>
}
