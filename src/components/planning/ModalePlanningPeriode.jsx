// Recette interne sur la page Planning. Ne pas activer en production avant
// convergence des lecteurs et des écritures existantes.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { datesPlanning, enregistrerCasesPlanning, lireDonneesCasesPlanning } from '../../services/planningCases'
import './preparation/ModaleSemaine.css'

const libelle = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const heures = c => ({ debut: c?.debut || '', fin: c?.fin || '', pause: typeof c?.pause === 'boolean' ? c.pause : null, pauseDebut: c?.pauseDebut || '', pauseFin: c?.pauseFin || '' })

/** Une seule fenêtre pour les cases générales ou les cases d'une personne. */
export default function ModalePlanningPeriode({ client, enterpriseId, employeeId = null, nomCible, dateInitiale, onClose, onEnregistre }) {
  const [reference, setReference] = useState(dateInitiale)
  const [periode, setPeriode] = useState('semaine')
  const [lecture, setLecture] = useState(null)
  const [cases, setCases] = useState([])
  const [erreur, setErreur] = useState('')
  const [motif, setMotif] = useState('')
  const [enCours, setEnCours] = useState(false)
  const verrou = useRef(false)
  const closeRef = useRef(null)
  const sectionRef = useRef(null)
  const uid = useId()
  const dates = useMemo(() => {
    try { return datesPlanning(reference, periode) } catch { return [] }
  }, [reference, periode])
  const cle = `${enterpriseId}:${employeeId || 'general'}:${reference}:${periode}`
  useEffect(() => { const precedent = document.activeElement; closeRef.current?.focus(); return () => precedent?.focus?.() }, [])
  useEffect(() => {
    let actif = true
    if (!dates.length) return () => { actif = false }
    lireDonneesCasesPlanning(client, { enterpriseId, employeeIds: employeeId ? [employeeId] : [], debut: dates[0], fin: dates.at(-1) })
      .then(({ lignes, dateMinimale }) => {
        if (!actif) return
        const cible = lignes.filter(l => l.employee_id === employeeId)
        setCases(dates.map(jour => {
          const ligne = cible.find(l => l.jour === jour)
          return { jour, action: 'conserver', ...heures(ligne?.actif ? ligne : null), revision: ligne?.revision ?? null }
        }))
        setLecture({ cle, ok: true, dateMinimale })
      }).catch(() => { if (actif) setLecture({ cle, ok: false }) })
    return () => { actif = false }
  }, [client, enterpriseId, employeeId, cle, dates])
  const disponible = lecture?.cle === cle && lecture.ok
  const correction = disponible && cases.some(c => c.action !== 'conserver' && c.jour < lecture.dateMinimale)
  const quitter = () => {
    if (enCours) return
    if (cases.some(c => c.action !== 'conserver') && !window.confirm('Fermer sans enregistrer les modifications ?')) return
    onClose()
  }
  const clavier = e => {
    if (e.key === 'Escape') { e.stopPropagation(); quitter(); return }
    if (e.key !== 'Tab') return
    const elements = [...(sectionRef.current?.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])') || [])].filter(el => el.getClientRects().length)
    if (!elements.length) return
    if (e.shiftKey && (document.activeElement === elements[0] || !sectionRef.current.contains(document.activeElement))) { e.preventDefault(); elements.at(-1).focus() }
    else if (!e.shiftKey && (document.activeElement === elements.at(-1) || !sectionRef.current.contains(document.activeElement))) { e.preventDefault(); elements[0].focus() }
  }
  const changer = (jour, patch) => setCases(lignes => lignes.map(l => l.jour === jour ? { ...l, ...patch } : l))
  const copierHeures = () => setCases(lignes => {
    const source = lignes.find(c => c.action === 'travaille')
    if (!source) return lignes
    return lignes.map(c => c.action === 'travaille' ? { ...c, ...heures(source) } : c)
  })
  const changerPeriode = action => {
    if (cases.some(c => c.action !== 'conserver') && !window.confirm('Changer de période effacera les modifications non enregistrées. Continuer ?')) return
    setErreur(''); action()
  }
  const soumettre = async e => {
    e.preventDefault()
    if (!disponible || verrou.current) return
    const selection = cases.filter(c => c.action !== 'conserver').map(c => ({
      jour: c.jour, actif: c.action === 'travaille', debut: c.action === 'travaille' ? c.debut : null,
      fin: c.action === 'travaille' ? c.fin : null, pause: c.action === 'travaille' ? c.pause : false,
      pauseDebut: c.action === 'travaille' && c.pause ? c.pauseDebut : null,
      pauseFin: c.action === 'travaille' && c.pause ? c.pauseFin : null, repriseGeneral: c.action === 'general', revision: c.revision,
    }))
    if (!selection.length) { setErreur('Choisissez au moins un jour à modifier.'); return }
    if (correction && !motif.trim()) { setErreur('Indiquez le motif de la correction.'); return }
    verrou.current = true; setEnCours(true); setErreur('')
    try {
      await enregistrerCasesPlanning(client, { enterpriseId, employeeId, jours: selection, motif: correction ? motif : null })
      onClose()
      try { Promise.resolve(onEnregistre?.()).catch(() => {}) } catch { /* l'écriture a réussi */ }
    } catch (echec) { setErreur(echec?.message || 'Enregistrement impossible.') }
    finally { verrou.current = false; setEnCours(false) }
  }
  return <div className="sem-voile" onClick={quitter} onKeyDownCapture={clavier}>
    <section ref={sectionRef} role="dialog" aria-modal="true" aria-labelledby={`${uid}-titre`} className="sem-feuille" onClick={e => e.stopPropagation()}>
      <header className="sem-entete"><div><h2 id={`${uid}-titre`}>Planifier plusieurs jours</h2><p>{nomCible}</p></div><button ref={closeRef} type="button" aria-label="Fermer" className="sem-fermer" disabled={enCours} onClick={quitter}>×</button></header>
      <form className="sem-formulaire" onSubmit={soumettre} noValidate>
        <div className="sem-contenu">
          <fieldset className="sem-mode" disabled={enCours}><legend>Période</legend>
            <label><input type="radio" name={`${uid}-periode`} checked={periode === 'semaine'} onChange={() => changerPeriode(() => setPeriode('semaine'))} /> Semaine</label>
            <label><input type="radio" name={`${uid}-periode`} checked={periode === 'mois'} onChange={() => changerPeriode(() => setPeriode('mois'))} /> Mois</label>
            <label>Date <input type="date" value={reference} onChange={e => { const valeur = e.target.value; changerPeriode(() => setReference(valeur)) }} /></label>
          </fieldset>
          <p>Seuls les jours modifiés seront enregistrés. Toute correction d’aujourd’hui ou du passé nécessite un motif. Les pointages, pauses et paies déjà établis ne sont pas recalculés automatiquement.</p>
          {disponible && <div className="sem-actions-periode">
            <button type="button" disabled={enCours} onClick={() => setCases(lignes => lignes.map(c => ({ ...c, action: 'travaille' })))}>Marquer tous les jours travaillés</button>
            <button type="button" disabled={enCours || cases.filter(c => c.action === 'travaille').length < 2} onClick={copierHeures}>Copier les heures du premier jour travaillé</button>
          </div>}
          {!disponible ? <p role={lecture?.cle === cle && !lecture.ok ? 'alert' : 'status'}>{!dates.length ? 'Choisissez une date valide.' : lecture?.cle === cle && !lecture.ok ? 'Impossible de charger le planning. Fermez puis réessayez.' : 'Chargement du planning…'}</p> : cases.map(c => <fieldset className="sem-jour" key={c.jour} disabled={enCours}>
            <legend>{libelle(c.jour)}{c.jour < lecture.dateMinimale ? ' — correction' : ''}</legend>
            <label>Action <select aria-label={`Action ${c.jour}`} value={c.action} onChange={e => changer(c.jour, { action: e.target.value })}>
              <option value="conserver">Ne pas modifier</option><option value="travaille">Travaillé</option><option value="repos">Repos</option>{employeeId && <option value="general">Reprendre l’horaire général</option>}
            </select></label>
            {c.action === 'travaille' && <div className="sem-heures">
              <label>Début <input type="time" aria-label={`Début ${c.jour}`} value={c.debut} onChange={e => changer(c.jour, { debut: e.target.value })} /></label>
              <label>Fin <input type="time" aria-label={`Fin ${c.jour}`} value={c.fin} onChange={e => changer(c.jour, { fin: e.target.value })} /></label>
              <label>Pause <select aria-label={`Pause ${c.jour}`} value={c.pause === null ? '' : String(c.pause)} onChange={e => changer(c.jour, { pause: e.target.value === '' ? null : e.target.value === 'true' })}>
                <option value="">À préciser</option><option value="true">Avec pause</option><option value="false">Sans pause</option>
              </select></label>
              {c.pause && <><label>Début pause <input type="time" aria-label={`Début pause ${c.jour}`} value={c.pauseDebut} onChange={e => changer(c.jour, { pauseDebut: e.target.value })} /></label><label>Fin pause <input type="time" aria-label={`Fin pause ${c.jour}`} value={c.pauseFin} onChange={e => changer(c.jour, { pauseFin: e.target.value })} /></label></>}
            </div>}
          </fieldset>)}
          {correction && <label>Motif de correction obligatoire <textarea aria-label="Motif de correction" maxLength={500} value={motif} onChange={e => setMotif(e.target.value)} disabled={enCours} /></label>}
          {erreur && <p role="alert" className="sem-erreurs">{erreur}</p>}
        </div>
        <footer className="sem-pied"><button type="button" disabled={enCours} onClick={quitter}>Annuler</button><button type="submit" className="sem-enregistrer" disabled={!disponible || enCours}>{enCours ? 'Enregistrement…' : 'Appliquer les jours choisis'}</button></footer>
      </form>
    </section>
  </div>
}
