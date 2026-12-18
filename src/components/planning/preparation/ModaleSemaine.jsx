// Composant préparatoire non branché aux écritures existantes. Son intégration
// exige une sauvegarde versionnée et une date minimale calculée côté serveur.
import { useEffect, useId, useRef, useState } from 'react'
import { copierJour, JOURS, preparerSemaine } from './semaine'
import './ModaleSemaine.css'

function dateValide(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false
  const d = new Date(`${s}T00:00:00Z`)
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === s
}

export default function ModaleSemaine({ titre = 'Semaine personnalisable', sousTitre, initialSemaine, initialEffet = '', dateMinimale, onClose, onSave, apercu = false }) {
  const [semaine, setSemaine] = useState(() => initialSemaine.map(j => ({ ...j })))
  const [effet, setEffet] = useState(initialEffet)
  const [source, setSource] = useState(1)
  const [cibles, setCibles] = useState([])
  const [erreurs, setErreurs] = useState([])
  const [busy, setBusy] = useState(false)
  const section = useRef(null)
  const closeRef = useRef(null)
  const sauvegardeEnCours = useRef(false)
  const uid = useId()
  useEffect(() => {
    const precedent = document.activeElement
    closeRef.current?.focus()
    return () => precedent?.focus?.()
  }, [])
  const modifier = (jour, patch) => setSemaine(s => s.map(j => j.jour === jour ? { ...j, ...patch } : j))
  const clavier = e => {
    if (e.key === 'Escape') { e.stopPropagation(); if (!busy) onClose(); return }
    if (e.key !== 'Tab') return
    const els = [...(section.current?.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])') || [])].filter(el => el.getClientRects().length)
    if (!els.length) return
    if (e.shiftKey && (document.activeElement === els[0] || !section.current.contains(document.activeElement))) { e.preventDefault(); els.at(-1).focus() }
    else if (!e.shiftKey && (document.activeElement === els.at(-1) || !section.current.contains(document.activeElement))) { e.preventDefault(); els[0].focus() }
  }
  const enregistrer = async e => {
    e.preventDefault()
    if (apercu || sauvegardeEnCours.current) return
    const resultat = preparerSemaine(semaine)
    const messages = [...resultat.erreurs]
    if (!dateValide(dateMinimale)) messages.push('La date minimale est indisponible. Réessayez après avoir rechargé.')
    else if (!dateValide(effet) || effet < dateMinimale) messages.push(`Choisissez une date d’effet à partir du ${dateMinimale}.`)
    if (messages.length) { setErreurs(messages); return }
    sauvegardeEnCours.current = true
    setErreurs([]); setBusy(true)
    try { await onSave({ effet, jours: resultat.jours }) }
    catch { setErreurs(['La semaine n’a pas pu être enregistrée. Réessayez après avoir vérifié le planning.']) }
    finally { sauvegardeEnCours.current = false; setBusy(false) }
  }
  return <div className="sem-voile" onKeyDownCapture={clavier} onClick={() => { if (!busy) onClose() }}>
    <section className="sem-feuille" role="dialog" aria-modal="true" aria-labelledby={`${uid}-titre`} ref={section} onClick={e => e.stopPropagation()}>
      <header className="sem-entete"><div><h2 id={`${uid}-titre`}>{titre}</h2>{sousTitre && <p>{sousTitre}</p>}</div><button ref={closeRef} type="button" className="sem-fermer" aria-label="Fermer" disabled={busy} onClick={onClose}>×</button></header>
      <form className="sem-formulaire" onSubmit={enregistrer} noValidate>
        <div className="sem-contenu">
          {apercu && <p role="status">Aperçu vierge : il ne représente pas votre planning actuel. Aucune modification n’est enregistrée.</p>}
          {semaine.map(j => <fieldset className="sem-jour" key={j.jour} disabled={busy}>
            <legend>{JOURS[j.jour - 1]}</legend>
            <label className="sem-actif"><input type="checkbox" checked={j.actif} onChange={e => modifier(j.jour, { actif: e.target.checked })} /> {j.actif ? 'Ouvert / travaillé' : 'Fermé / repos'}</label>
            {j.actif && <div className="sem-heures">
              <label>Début <input type="time" aria-label={`Début ${JOURS[j.jour - 1]}`} value={j.debut} onChange={e => modifier(j.jour, { debut: e.target.value })} /></label>
              <label>Fin <input type="time" aria-label={`Fin ${JOURS[j.jour - 1]}`} value={j.fin} onChange={e => modifier(j.jour, { fin: e.target.value })} /></label>
              <label className="sem-pause"><input type="checkbox" checked={j.pause === true} onChange={e => modifier(j.jour, { pause: e.target.checked })} /> Pause</label>
              {j.pause && <><label>Début pause <input type="time" aria-label={`Début pause ${JOURS[j.jour - 1]}`} value={j.pauseDebut} onChange={e => modifier(j.jour, { pauseDebut: e.target.value })} /></label><label>Fin pause <input type="time" aria-label={`Fin pause ${JOURS[j.jour - 1]}`} value={j.pauseFin} onChange={e => modifier(j.jour, { pauseFin: e.target.value })} /></label></>}
            </div>}
          </fieldset>)}
          <details className="sem-copier"><summary>Copier sur d’autres jours</summary>
            <label>Copier le jour <select value={source} onChange={e => { setSource(Number(e.target.value)); setCibles([]) }}>{JOURS.map((nom, i) => <option value={i + 1} key={nom}>{nom}</option>)}</select></label>
            <fieldset><legend>Vers les jours sélectionnés</legend>{JOURS.map((nom, i) => i + 1 !== source && <label key={nom}><input type="checkbox" checked={cibles.includes(i + 1)} onChange={e => setCibles(c => e.target.checked ? [...c, i + 1] : c.filter(n => n !== i + 1))} /> {nom}</label>)}</fieldset>
            <button type="button" disabled={busy || !cibles.length} onClick={() => { setSemaine(s => copierJour(s, source, cibles)); setCibles([]) }}>Copier</button>
          </details>
          <label className="sem-date">Date d’effet <input type="date" value={effet} min={dateValide(dateMinimale) ? dateMinimale : undefined} onChange={e => setEffet(e.target.value)} disabled={busy} required /></label>
          {!apercu && <p className="sem-avis">Les dates planifiées dans le passé ne seront pas affectées.</p>}
          {erreurs.length > 0 && <div role="alert" className="sem-erreurs"><ul>{erreurs.map((message, i) => <li key={i}>{message}</li>)}</ul></div>}
        </div>
        <footer className="sem-pied"><button type="button" disabled={busy} onClick={onClose}>{apercu ? 'Fermer' : 'Annuler'}</button>{!apercu && <button type="submit" className="sem-enregistrer" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>}</footer>
      </form>
    </section>
  </div>
}
