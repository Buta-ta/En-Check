// Exception d'une seule date, indépendante de l'horaire habituel. Réservée à
// la recette interne : les RPC correspondantes ne sont pas ouvertes en prod.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { JOURS, preparerSemaine, semaineVide } from './semaine'
import { annulerException, chargerException, enregistrerException } from '../../../../supabase/preparations/horaires/editeurSemaine'
import './ModaleSemaine.css'

function numeroJour(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const d = new Date(`${date}T00:00:00Z`)
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === date ? d.getUTCDay() || 7 : null
}

export default function ModaleExceptionConnectee({ client, enterpriseId, employeeId, jour, onClose, onEnregistre }) {
  const [lecture, setLecture] = useState(null)
  const [form, setForm] = useState(null)
  const [sauvegarde, setSauvegarde] = useState(null)
  const [erreur, setErreur] = useState('')
  const cle = `${enterpriseId}:${employeeId}:${jour}`
  const busy = sauvegarde?.cle === cle && sauvegarde.client === client
  const cycle = useRef(null), section = useRef(null), fermer = useRef(null)
  const n = numeroJour(jour)
  useLayoutEffect(() => {
    const courant = { actif: true, verrou: false }
    cycle.current = courant
    return () => { courant.actif = false }
  }, [cle, client])
  useEffect(() => {
    const precedent = document.activeElement
    fermer.current?.focus()
    return () => precedent?.focus?.()
  }, [])
  useEffect(() => {
    let actif = true
    setForm(null); setErreur('')
    chargerException(client, { enterpriseId, employeeId, jour }).then(r => {
      if (!actif) return
      setLecture({ cle, client, resultat: r })
      const j = r.version?.jours?.find(ligne => ligne.jour === n)
      setForm(j ? { ...j, debut: j.debut || '', fin: j.fin || '', pauseDebut: j.pauseDebut || '', pauseFin: j.pauseFin || '' } : { ...semaineVide()[n - 1], actif: null })
    }).catch(() => { if (actif) setLecture({ cle, client, erreur: true }) })
    return () => { actif = false }
  }, [client, enterpriseId, employeeId, jour, cle, n])
  const etat = lecture?.cle === cle && lecture.client === client ? lecture : null
  const modifiable = Boolean(etat?.resultat && n && jour >= etat.resultat.dateMinimale)
  const notifier = () => {
    onClose()
    if (onEnregistre) { try { Promise.resolve(onEnregistre()).catch(() => {}) } catch { /* écriture déjà effectuée */ } }
  }
  const ecrire = async supprimer => {
    const courant = cycle.current
    if (!courant?.actif || courant.verrou || !modifiable || !form) return
    let jours
    if (!supprimer) {
      const s = semaineVide(); s[n - 1] = form
      const resultat = preparerSemaine(s)
      if (resultat.erreurs.length) { setErreur(form.actif === null ? 'Choisissez travaillé ou repos.' : resultat.erreurs[0]); return }
      jours = resultat.jours
    }
    courant.verrou = true; setSauvegarde({ cle, client }); setErreur('')
    try {
      if (supprimer) await annulerException(client, { enterpriseId, employeeId, jour, version: etat.resultat.version.id })
      else await enregistrerException(client, { enterpriseId, employeeId, jour, jours, version: etat.resultat.version?.id ?? null })
      if (courant?.actif) notifier()
    } catch { if (courant?.actif) setErreur('Modification impossible. Rechargez pour vérifier les droits ou une modification concurrente.') }
    finally { courant.verrou = false; if (courant.actif) setSauvegarde(null) }
  }
  const clavier = e => {
    if (e.key === 'Escape') { e.stopPropagation(); if (!busy) onClose(); return }
    if (e.key !== 'Tab') return
    const els = [...(section.current?.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled])') || [])].filter(el => el.getClientRects().length)
    if (!els.length) return
    if (e.shiftKey && (document.activeElement === els[0] || !section.current.contains(document.activeElement))) { e.preventDefault(); els.at(-1).focus() }
    else if (!e.shiftKey && (document.activeElement === els.at(-1) || !section.current.contains(document.activeElement))) { e.preventDefault(); els[0].focus() }
  }
  return <div className="sem-voile" onKeyDownCapture={clavier}>
    <section ref={section} className="sem-feuille" role="dialog" aria-modal="true" aria-label="Exception datée">
      <header className="sem-entete"><div><h2>Exception datée</h2><p>{n ? `${JOURS[n - 1]} · ${jour}` : 'Date indisponible'}</p></div><button ref={fermer} type="button" className="sem-fermer" aria-label="Fermer" disabled={busy} onClick={onClose}>×</button></header>
      <div className="sem-contenu">
        {!etat ? <p role="status">Chargement du planning…</p> : etat.erreur ? <p role="alert">Exception indisponible. Fermez puis réessayez.</p> : !modifiable ? <p role="alert">Cette date ne peut pas être modifiée ; seules les dates à partir du {etat.resultat.dateMinimale} sont autorisées.</p> : form && <>
          <p>Cette modification concerne uniquement cette date, sans changer l’horaire habituel.</p>
          <label>État <select aria-label="État du jour" value={form.actif === null ? '' : form.actif ? 'travail' : 'repos'} disabled={busy} onChange={e => setForm(f => ({ ...f, actif: e.target.value === 'travail' ? true : e.target.value === 'repos' ? false : null }))}><option value="">Choisir</option><option value="travail">Travaillé</option><option value="repos">Repos</option></select></label>
          {form.actif === true && <div className="sem-heures">
            <label>Début<input aria-label="Début" type="time" value={form.debut} disabled={busy} onChange={e => setForm(f => ({ ...f, debut: e.target.value }))} /></label>
            <label>Fin<input aria-label="Fin" type="time" value={form.fin} disabled={busy} onChange={e => setForm(f => ({ ...f, fin: e.target.value }))} /></label>
            <label className="sem-pause"><input type="checkbox" checked={form.pause} disabled={busy} onChange={e => setForm(f => ({ ...f, pause: e.target.checked }))} /> Pause</label>
            {form.pause && <><label>Début pause<input aria-label="Début pause" type="time" value={form.pauseDebut} disabled={busy} onChange={e => setForm(f => ({ ...f, pauseDebut: e.target.value }))} /></label><label>Fin pause<input aria-label="Fin pause" type="time" value={form.pauseFin} disabled={busy} onChange={e => setForm(f => ({ ...f, pauseFin: e.target.value }))} /></label></>}
          </div>}
          <p className="sem-avis">Les dates planifiées dans le passé ne seront pas affectées.</p>
          {erreur && <p role="alert" className="sem-erreurs">{erreur}</p>}
        </>}
      </div>
      <footer className="sem-pied"><button type="button" disabled={busy} onClick={onClose}>Fermer</button>{modifiable && etat.resultat.version && !etat.resultat.version.supprime && <button type="button" disabled={busy} onClick={() => ecrire(true)}>Supprimer l’exception</button>}{modifiable && <button type="button" className="sem-enregistrer" disabled={busy || !form} onClick={() => ecrire(false)}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>}</footer>
    </section>
  </div>
}
