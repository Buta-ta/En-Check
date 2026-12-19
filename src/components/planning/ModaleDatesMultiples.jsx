import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarPlus, Plus, Save, X } from 'lucide-react'
import { chargerExceptionsHoraireDatees } from '../../services/exceptionsHoraireDatees'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ISO_TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const fmtDate = date => ISO_DATE.test(date || '')
  ? new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
  : date
function aujourdHui(fuseau) {
  if (!fuseau) return null
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
    const p = Object.fromEntries(parts.map(x => [x.type, x.value]))
    return `${p.year}-${p.month}-${p.day}`
  } catch { return null }
}
function lendemain(date) {
  if (!ISO_DATE.test(date || '')) return ''
  const valeur = new Date(`${date}T00:00:00Z`)
  valeur.setUTCDate(valeur.getUTCDate() + 1)
  return valeur.toISOString().slice(0, 10)
}
function dansDouzeMois(date) {
  if (!ISO_DATE.test(date || '')) return ''
  // Anniversaire civil; le 29 février retombe sur le dernier jour disponible.
  const limite = new Date(`${date}T00:00:00Z`)
  const jour = limite.getUTCDate()
  limite.setUTCDate(1)
  limite.setUTCFullYear(limite.getUTCFullYear() + 1)
  const dernierJour = new Date(Date.UTC(limite.getUTCFullYear(), limite.getUTCMonth() + 1, 0)).getUTCDate()
  limite.setUTCDate(Math.min(jour, dernierJour))
  return limite.toISOString().slice(0, 10)
}
const duree = (a, b) => (b - a + 1440) % 1440
const minutes = heure => ISO_TIME.test(heure || '') ? Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3)) : null
function erreurFormulaire(form) {
  if (!['travail', 'repos', 'entreprise'].includes(form.etat)) return 'Choisissez un statut pour les dates sélectionnées.'
  if (form.etat !== 'travail') return ''
  const debut = minutes(form.debut), fin = minutes(form.fin)
  if (debut === null || fin === null || debut === fin) return 'Renseignez une arrivée et un départ différents.'
  if (form.pause) {
    const pauseDebut = minutes(form.pause_debut), pauseFin = minutes(form.pause_fin)
    if (pauseDebut === null || pauseFin === null || pauseDebut === pauseFin ||
      duree(debut, pauseDebut) + duree(pauseDebut, pauseFin) > duree(debut, fin)) {
      return 'La pause doit être complète et comprise dans le service.'
    }
  }
  return ''
}
function formDepuis(initial, horaireApplique) {
  const source = initial && ['travail', 'repos', 'entreprise'].includes(initial.etat) ? initial : null
  const etat = source?.etat || (horaireApplique?.isRest ? 'repos' : horaireApplique?.start_time && horaireApplique?.end_time ? 'travail' : '')
  return {
    etat,
    debut: source?.debut || horaireApplique?.start_time?.slice?.(0, 5) || '',
    fin: source?.fin || horaireApplique?.end_time?.slice?.(0, 5) || '',
    pause: source?.pause ?? horaireApplique?.has_break === true,
    pause_debut: source?.pause_debut || horaireApplique?.break_start?.slice?.(0, 5) || '',
    pause_fin: source?.pause_fin || horaireApplique?.break_end?.slice?.(0, 5) || '',
  }
}
function horairesDuForm(form) {
  return form.etat === 'travail'
    ? { debut: form.debut, fin: form.fin, pause: !!form.pause, ...(form.pause ? { pause_debut: form.pause_debut, pause_fin: form.pause_fin } : {}) }
    : null
}

export default function ModaleDatesMultiples({ client, employe, date, fuseau, initial = null, horaireApplique = null, onClose, onActualiser }) {
  const aujourdhui = aujourdHui(fuseau)
  const demain = lendemain(aujourdhui)
  const dateLimite = useMemo(() => dansDouzeMois(aujourdhui), [aujourdhui])
  const origineDansLaPeriode = Boolean(
    ISO_DATE.test(date || '') && aujourdhui && date > aujourdhui && date <= dateLimite,
  )
  const [dates, setDates] = useState(() => origineDansLaPeriode ? [date] : [])
  const [dateAAjouter, setDateAAjouter] = useState(() => origineDansLaPeriode ? date : demain)
  const [form, setForm] = useState(() => formDepuis(initial, horaireApplique))
  const [apercu, setApercu] = useState(null)
  const [erreur, setErreur] = useState('')
  const [statut, setStatut] = useState('pret')
  const fermetureRef = useRef(null)
  const verrou = useRef(false)
  const actif = useRef(true)
  const nomEmploye = [employe?.first_name, employe?.last_name].filter(Boolean).join(' ') || 'Collaborateur'
  const busy = statut === 'preparation' || statut === 'enregistrement'

  useEffect(() => {
    actif.current = true
    const precedent = document.activeElement
    fermetureRef.current?.focus()
    return () => { actif.current = false; precedent?.focus?.() }
  }, [])

  const fermer = () => {
    if (!verrou.current) onClose?.()
  }
  useEffect(() => {
    const touche = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(); return }
      if (e.key !== 'Tab') return
      const dialog = fermetureRef.current?.closest('[role="dialog"]')
      const elements = [...(dialog?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)') || [])]
      if (elements.length && e.shiftKey && document.activeElement === elements[0]) { e.preventDefault(); elements.at(-1).focus() }
      else if (elements.length && !e.shiftKey && document.activeElement === elements.at(-1)) { e.preventDefault(); elements[0].focus() }
    }
    document.addEventListener('keydown', touche)
    return () => document.removeEventListener('keydown', touche)
  })

  const ajouterDate = () => {
    if (!ISO_DATE.test(dateAAjouter) || !aujourdhui || dateAAjouter <= aujourdhui || dateAAjouter > dateLimite) {
      setErreur('Choisissez une date future dans les douze prochains mois.')
      return
    }
    if (dates.includes(dateAAjouter)) {
      setErreur('Cette date est déjà dans la sélection.')
      return
    }
    if (dates.length >= 31) {
      setErreur('Sélectionnez au maximum 31 dates à la fois.')
      return
    }
    const candidates = [...dates, dateAAjouter].sort()
    const ecart = Math.floor((new Date(`${candidates.at(-1)}T00:00:00Z`) - new Date(`${candidates[0]}T00:00:00Z`)) / 86400000)
    if (ecart > 365) {
      setErreur('Choisissez des dates dans une même période de douze mois pour pouvoir les vérifier ensemble.')
      return
    }
    setDates(candidates)
    setErreur('')
    setApercu(null)
  }
  const retirerDate = cible => {
    setDates(ancien => ancien.filter(d => d !== cible))
    setErreur('')
    setApercu(null)
  }
  const changer = valeurs => {
    setForm(ancien => ({ ...ancien, ...valeurs }))
    setErreur('')
    setApercu(null)
  }

  const preparer = async () => {
    if (verrou.current || !aujourdhui || !dates.length || dates.length > 31) return
    const datesTriees = [...new Set(dates)].sort()
    const ecartJours = Math.floor((new Date(`${datesTriees.at(-1)}T00:00:00Z`) - new Date(`${datesTriees[0]}T00:00:00Z`)) / 86400000)
    if (datesTriees.some(d => !ISO_DATE.test(d) || d <= aujourdhui || d > dateLimite) || ecartJours > 365) {
      setErreur('Toutes les dates doivent être futures et tenir dans une même période de douze mois.')
      return
    }
    const probleme = erreurFormulaire(form)
    if (probleme) { setErreur(probleme); return }
    verrou.current = true
    setStatut('preparation')
    setErreur('')
    setApercu(null)
    try {
      const lecture = await chargerExceptionsHoraireDatees(client, [employe], datesTriees[0], datesTriees.at(-1))
      if (!actif.current) return
      const personne = lecture.parEmploye?.[employe.id]
      if (personne?.statut !== 'disponible') throw new Error('Les exceptions de ces dates ne peuvent pas être vérifiées. Aucun changement n’a été enregistré.')
      const lignes = datesTriees.map(jour => {
        const lu = personne.jours?.[jour]
        if (!lu || !Number.isInteger(lu.revision) || !['absent', 'present'].includes(lu.statut)) throw new Error('La lecture d’une des dates est incomplète. Aucun changement n’a été enregistré.')
        return {
          date: jour,
          revision_attendue: lu.statut === 'present' ? lu.revision : 0,
          etat: form.etat,
          horaire: horairesDuForm(form),
          remplace: lu.statut === 'present',
        }
      })
      setApercu({ lignes, remplacements: lignes.filter(l => l.remplace).length })
      setStatut('pret')
    } catch (e) {
      if (actif.current) {
        setErreur(e?.message || 'Impossible de préparer cette modification. Aucun changement n’a été enregistré.')
        setStatut('pret')
      }
    } finally {
      verrou.current = false
    }
  }

  const enregistrer = async () => {
    if (verrou.current || statut !== 'pret' || !apercu?.lignes?.length) return
    verrou.current = true
    setStatut('enregistrement')
    setErreur('')
    try {
      const lignes = apercu.lignes.map(({ date: jour, revision_attendue, etat, horaire }) => ({ date: jour, revision_attendue, etat, horaire }))
      const { data, error: erreurRpc } = await client.rpc('encheck_horaire_exception_datee_enregistrer', {
        p_enterprise: employe.enterprise_id,
        p_employee: employe.id,
        p_jours: lignes,
      })
      if (erreurRpc) throw erreurRpc
      if (!actif.current) return
      if (!data || data.enregistre !== true || !Array.isArray(data.jours) || data.jours.length !== lignes.length ||
        data.jours.some((j, i) => j?.date !== lignes[i].date || !Number.isInteger(j.revision) || j.revision !== lignes[i].revision_attendue + 1)) {
        throw new Error('Réponse d’enregistrement illisible')
      }
      onActualiser?.()
      setApercu(null)
      setStatut('terminee')
    } catch {
      if (actif.current) {
        setApercu(null)
        setStatut('incertain')
        setErreur('Enregistrement non confirmé. Fermez puis rouvrez la fenêtre pour relire les dates avant toute nouvelle tentative.')
      }
    } finally {
      verrou.current = false
    }
  }

  return <div className="sk-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) fermer() }}>
    <section className="sk-modal-box sk-modal-box--defilable sk-multi-dates" role="dialog" aria-modal="true" aria-labelledby="multi-dates-titre">
      <header className="sk-modal-head">
        <div><h2 id="multi-dates-titre" className="sk-modal-title">Appliquer à plusieurs dates</h2><span className="sk-modal-sub">{nomEmploye} · départ depuis le {fmtDate(date)}</span></div>
        <button ref={fermetureRef} type="button" className="sk-back-btn" aria-label="Fermer" disabled={busy} onClick={fermer}><X size={16} /></button>
      </header>
      <div className="sk-modal-body">
        {horaireApplique && <section className="sk-multi-horaire-source" aria-label="Horaire repris depuis la case">
          <strong>{horaireApplique.name || (horaireApplique.isRest ? 'Repos' : 'Horaire appliqué')}</strong>
          <span>{horaireApplique.isRest ? 'Repos' : horaireApplique.start_time && horaireApplique.end_time ? `${horaireApplique.start_time.slice(0, 5)}–${horaireApplique.end_time.slice(0, 5)}${horaireApplique.has_break ? ` · pause ${horaireApplique.break_start?.slice(0, 5)}–${horaireApplique.break_end?.slice(0, 5)}` : ''}` : 'Aucun créneau actuellement appliqué'}</span>
        </section>}
        <p className="sk-modal-note">Le statut et les heures saisis ci-dessous seront appliqués uniquement aux dates futures sélectionnées. La couleur choisie dans l’éditeur précédent reste propre à sa date et n’est pas copiée sur les autres cases.</p>
        {!aujourdhui && <p role="alert">Fuseau horaire indisponible : aucune exception datée ne peut être enregistrée.</p>}
        {ISO_DATE.test(date || '') && date <= (aujourdhui || '') && <p className="sk-modal-note">La date de départ est passée ou correspond à aujourd’hui : elle reste conservée comme contexte, mais seules des dates futures peuvent être ajoutées.</p>}
        {ISO_DATE.test(date || '') && date > dateLimite && <p className="sk-modal-note">La date de départ dépasse la fenêtre de douze mois. Choisissez des dates futures dans les douze prochains mois pour continuer.</p>}
        <section className="sk-multi-dates-selection" aria-labelledby="multi-dates-selection-titre">
          <h3 id="multi-dates-selection-titre"><CalendarPlus size={16} /> Dates sélectionnées</h3>
          <div className="sk-multi-dates-ajout">
            <label htmlFor="multi-date-ajouter">Ajouter une date
              <input id="multi-date-ajouter" className="sk-input" type="date" min={demain || undefined} max={dateLimite || undefined} value={dateAAjouter} disabled={busy || statut === 'incertain' || statut === 'terminee' || !demain} onChange={e => setDateAAjouter(e.target.value)} />
            </label>
            <button type="button" className="sk-btn-secondary" onClick={ajouterDate} disabled={busy || statut === 'incertain' || statut === 'terminee'}><Plus size={14} /> Ajouter</button>
          </div>
          {dates.length ? <ul className="sk-multi-dates-liste">{dates.map(jour => <li key={jour}>
            <time dateTime={jour}>{fmtDate(jour)}</time>
            <button type="button" className="sk-multi-date-retirer" aria-label={`Retirer le ${fmtDate(jour)}`} disabled={busy || statut === 'incertain' || statut === 'terminee'} onClick={() => retirerDate(jour)}><X size={14} /></button>
          </li>)}</ul> : <p className="sk-modal-note">Ajoutez au moins une date future pour continuer.</p>}
        </section>
        <fieldset className="sk-multi-dates-form" disabled={busy || statut === 'incertain' || statut === 'terminee'}>
          <legend>Modification à appliquer</legend>
          <label className="sk-field-label" htmlFor="multi-dates-etat">Statut des dates</label>
          <select className="sk-select" id="multi-dates-etat" value={form.etat} onChange={e => changer({ etat: e.target.value })}>
            <option value="">Choisir un statut…</option><option value="travail">Horaire personnalisé</option><option value="repos">Repos</option><option value="entreprise">Suivre l’entreprise</option>
          </select>
          {form.etat === 'travail' && <>
            <div className="sk-row-2"><label>Arrivée<input className="sk-input" type="time" value={form.debut} onChange={e => changer({ debut: e.target.value })} /></label><label>Départ<input className="sk-input" type="time" value={form.fin} onChange={e => changer({ fin: e.target.value })} /></label></div>
            <label className="sk-field-label sk-field-label--geste"><input type="checkbox" checked={form.pause} onChange={e => changer({ pause: e.target.checked })} /> Inclure une pause</label>
            {form.pause && <div className="sk-row-2"><label>Début pause<input className="sk-input" type="time" value={form.pause_debut} onChange={e => changer({ pause_debut: e.target.value })} /></label><label>Fin pause<input className="sk-input" type="time" value={form.pause_fin} onChange={e => changer({ pause_fin: e.target.value })} /></label></div>}
            <p className="sk-modal-note">Si le départ est avant l’arrivée, le service se termine le lendemain.</p>
          </>}
        </fieldset>
        {erreur && <p role="alert" className="sk-multi-dates-erreur">{erreur}</p>}
        {statut === 'terminee' && <p role="status" className="sk-multi-dates-succes">Horaires appliqués aux dates confirmées. Le planning va être actualisé.</p>}
        {apercu && <section className="sk-multi-dates-apercu" aria-label="Aperçu des dates">
          <strong>{apercu.lignes.length} date(s) sélectionnée(s)</strong>
          {apercu.remplacements > 0 && <p>{apercu.remplacements} exception(s) déjà enregistrée(s) seront remplacées.</p>}
          <ul>{apercu.lignes.map(ligne => <li key={ligne.date}><time dateTime={ligne.date}>{fmtDate(ligne.date)}</time><span>{ligne.etat === 'repos' ? 'Repos' : ligne.etat === 'entreprise' ? 'Suivre l’entreprise' : `${ligne.horaire.debut}–${ligne.horaire.fin}${ligne.horaire.pause ? ` · pause ${ligne.horaire.pause_debut}–${ligne.horaire.pause_fin}` : ''}`}</span></li>)}</ul>
          <button type="button" className="sk-btn-publish" disabled={statut !== 'pret'} onClick={enregistrer}><Save size={14} /> Confirmer et enregistrer {apercu.lignes.length} date(s)</button>
        </section>}
      </div>
      <footer className="sk-modal-foot">
        <button type="button" className="sk-btn-secondary" onClick={fermer} disabled={busy}>Fermer</button>
        <button type="button" className="sk-btn-publish" onClick={preparer} disabled={busy || statut === 'incertain' || statut === 'terminee' || !dates.length || !aujourdhui}>
          {statut === 'preparation' ? 'Vérification des dates…' : statut === 'enregistrement' ? 'Enregistrement…' : statut === 'terminee' ? 'Enregistré' : 'Prévisualiser'}
        </button>
      </footer>
    </section>
  </div>
}
