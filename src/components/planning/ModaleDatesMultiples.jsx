import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarPlus, Plus, Save, X } from 'lucide-react'
import { chargerExceptionsHoraireDatees } from '../../services/exceptionsHoraireDatees'
import { publierChangementPlanning } from '../../utils/planningTempsReel'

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
function decalageDate(date, jours) {
  if (!ISO_DATE.test(date || '')) return ''
  const valeur = new Date(`${date}T00:00:00Z`)
  valeur.setUTCDate(valeur.getUTCDate() + jours)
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
const ecartJours = (debut, fin) => Math.floor((new Date(`${fin}T00:00:00Z`) - new Date(`${debut}T00:00:00Z`)) / 86400000)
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

async function lireDatesSelectionnees(client, employe, dates) {
  // Le lecteur de plage accepte au plus 366 jours. Une sélection peut combiner
  // le bord rétroactif (30 jours) et l’horizon futur d’un an : la découper évite
  // d’élargir la plage SQL ou de rendre l’aperçu incomplet.
  const groupes = []
  let groupe = []
  for (const date of dates) {
    if (groupe.length && ecartJours(groupe[0], date) > 365) {
      groupes.push(groupe)
      groupe = []
    }
    groupe.push(date)
  }
  if (groupe.length) groupes.push(groupe)
  const resultat = {}
  for (const datesGroupe of groupes) {
    const lecture = await chargerExceptionsHoraireDatees(client, [employe], datesGroupe[0], datesGroupe.at(-1))
    const personne = lecture.parEmploye?.[employe.id]
    if (personne?.statut !== 'disponible') {
      throw new Error('La lecture des exceptions de ces dates est incomplète ou indisponible. Aucun changement n’a été enregistré.')
    }
    for (const date of datesGroupe) {
      const jour = personne.jours?.[date]
      if (!jour || !Number.isInteger(jour.revision) || !['absent', 'present'].includes(jour.statut)) {
        throw new Error('La lecture d’une des dates est incomplète. Aucun changement n’a été enregistré.')
      }
      resultat[date] = jour
    }
  }
  return resultat
}

export default function ModaleDatesMultiples({ client, employe, date, fuseau, initial = null, horaireApplique = null, onClose, onActualiser }) {
  const aujourdhui = aujourdHui(fuseau)
  const demain = decalageDate(aujourdhui, 1)
  const dateLimite = useMemo(() => dansDouzeMois(aujourdhui), [aujourdhui])
  const [regles, setRegles] = useState({ statut: 'chargement', delai_jours: null })
  const dateMin = regles.statut === 'pret' ? decalageDate(aujourdhui, -regles.delai_jours) : ''
  const origineDansLaPeriode = Boolean(
    ISO_DATE.test(date || '') && dateMin && aujourdhui && date >= dateMin && date <= dateLimite,
  )
  const [dates, setDates] = useState([])
  const [dateAAjouter, setDateAAjouter] = useState('')
  const [form, setForm] = useState(() => formDepuis(initial, horaireApplique))
  const [apercu, setApercu] = useState(null)
  const [motif, setMotif] = useState('')
  const [confirmation, setConfirmation] = useState(false)
  const [erreur, setErreur] = useState('')
  const [statut, setStatut] = useState('pret')
  const fermetureRef = useRef(null)
  const verrou = useRef(false)
  const actif = useRef(true)
  const initialisationDates = useRef(false)
  const nomEmploye = [employe?.first_name, employe?.last_name].filter(Boolean).join(' ') || 'Collaborateur'
  const busy = statut === 'preparation' || statut === 'enregistrement'
  const reglesDisponibles = regles.statut === 'pret'

  useEffect(() => {
    actif.current = true
    const precedent = document.activeElement
    fermetureRef.current?.focus()
    return () => { actif.current = false; precedent?.focus?.() }
  }, [])

  useEffect(() => {
    let vivant = true
    if (!aujourdhui || !employe?.enterprise_id || !employe?.id) {
      setRegles({ statut: 'indisponible', delai_jours: null })
      return () => { vivant = false }
    }
    client.rpc('encheck_planning_exceptions_datees_v1_preparer', {
      p_enterprise: employe.enterprise_id,
      p_employee: employe.id,
      p_dates: [aujourdhui],
    }).then(({ data, error: erreurRpc }) => {
      if (erreurRpc) throw erreurRpc
      const jour = data?.jours?.[0]
      if (!data || data.protection_active !== true || data.complet !== true ||
        data.entreprise_id !== employe.enterprise_id || data.employee_id !== employe.id ||
        ![7, 30].includes(Number(data.delai_jours)) || !Array.isArray(data.jours) || data.jours.length !== 1 ||
        jour?.date !== aujourdhui || typeof jour.autorise !== 'boolean' ||
        typeof jour.motif_requis !== 'boolean' || typeof jour.bulletin_protege !== 'boolean') {
        throw new Error('Réponse des protections Planning incomplète')
      }
      if (vivant) setRegles({ statut: 'pret', delai_jours: Number(data.delai_jours) })
    }).catch(() => {
      if (vivant) setRegles({ statut: 'indisponible', delai_jours: null })
    })
    return () => { vivant = false }
  }, [client, employe?.enterprise_id, employe?.id, aujourdhui])

  useEffect(() => {
    if (regles.statut !== 'pret' || initialisationDates.current) return
    initialisationDates.current = true
    setDateAAjouter(demain || '')
    if (origineDansLaPeriode) setDates([date])
  }, [regles.statut, demain, origineDansLaPeriode, date])

  const fermer = () => {
    if (!verrou.current) onClose?.()
  }
  useEffect(() => {
    const touche = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(); return }
      if (e.key !== 'Tab') return
      const dialog = fermetureRef.current?.closest('[role="dialog"]')
      const elements = [...(dialog?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)') || [])]
      if (elements.length && e.shiftKey && document.activeElement === elements[0]) { e.preventDefault(); elements.at(-1).focus() }
      else if (elements.length && !e.shiftKey && document.activeElement === elements.at(-1)) { e.preventDefault(); elements[0].focus() }
    }
    document.addEventListener('keydown', touche)
    return () => document.removeEventListener('keydown', touche)
  })

  const effacerApercu = () => {
    setApercu(null)
    setMotif('')
    setConfirmation(false)
  }
  const ajouterDate = () => {
    if (!reglesDisponibles || !ISO_DATE.test(dateAAjouter || '') || !dateMin || !dateLimite ||
      dateAAjouter < dateMin || dateAAjouter > dateLimite) {
      setErreur(`Choisissez une date entre le ${fmtDate(dateMin)} et le ${fmtDate(dateLimite)}.`)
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
    setDates(ancien => [...ancien, dateAAjouter].sort())
    setErreur('')
    effacerApercu()
  }
  const retirerDate = cible => {
    setDates(ancien => ancien.filter(d => d !== cible))
    setErreur('')
    effacerApercu()
  }
  const changer = valeurs => {
    setForm(ancien => ({ ...ancien, ...valeurs }))
    setErreur('')
    effacerApercu()
  }

  const preparer = async () => {
    if (verrou.current || !reglesDisponibles || !aujourdhui || !dateMin || !dates.length || dates.length > 31) return
    const datesTriees = [...new Set(dates)].sort()
    if (datesTriees.length !== dates.length || datesTriees.some(d => !ISO_DATE.test(d) || d < dateMin || d > dateLimite)) {
      setErreur(`Toutes les dates doivent respecter la fenêtre rétroactive de ${regles.delai_jours} jours et l’horizon affiché.`)
      return
    }
    const probleme = erreurFormulaire(form)
    if (probleme) { setErreur(probleme); return }
    verrou.current = true
    setStatut('preparation')
    setErreur('')
    effacerApercu()
    try {
      const { data: droits, error: erreurDroits } = await client.rpc('encheck_planning_exceptions_datees_v1_preparer', {
        p_enterprise: employe.enterprise_id,
        p_employee: employe.id,
        p_dates: datesTriees,
      })
      if (erreurDroits) throw new Error('Les droits et protections des dates ne peuvent pas être vérifiés.')
      if (!droits || droits.protection_active !== true || droits.complet !== true ||
        droits.entreprise_id !== employe.enterprise_id || droits.employee_id !== employe.id ||
        ![7, 30].includes(Number(droits.delai_jours)) || Number(droits.delai_jours) !== regles.delai_jours ||
        droits.aujourdhui !== aujourdhui || !Array.isArray(droits.jours) || droits.jours.length !== datesTriees.length) {
        throw new Error('Les règles de date ont changé ou sont incomplètes. Fermez puis rouvrez la fenêtre avant de réessayer.')
      }
      const autorisations = datesTriees.map((dateCible, index) => {
        const ligne = droits.jours[index]
        if (!ligne || ligne.date !== dateCible || typeof ligne.autorise !== 'boolean' ||
          typeof ligne.motif_requis !== 'boolean' || typeof ligne.bulletin_protege !== 'boolean') {
          throw new Error('La vérification d’une date est incomplète. Aucun changement n’a été enregistré.')
        }
        return ligne
      })
      const dateRefusee = autorisations.find(ligne => !ligne.autorise)
      if (dateRefusee) {
        if (dateRefusee.raison === 'hors_limite') throw new Error(`Une date dépasse la limite rétroactive de ${regles.delai_jours} jours.`)
        if (dateRefusee.raison === 'bulletin_protege') throw new Error('Une période est protégée par un bulletin et ne peut pas être modifiée par votre rôle.')
        throw new Error('Une ou plusieurs dates ne sont pas modifiables selon les droits Planning.')
      }

      const exceptions = await lireDatesSelectionnees(client, employe, datesTriees)
      if (!actif.current) return
      const droitsParDate = new Map(autorisations.map(ligne => [ligne.date, {
        motif_requis: ligne.motif_requis || ligne.date < droits.aujourdhui,
        bulletin_protege: ligne.bulletin_protege,
      }]))
      const lignes = datesTriees.map(jour => {
        const lu = exceptions[jour]
        const protection = droitsParDate.get(jour)
        return {
          date: jour,
          revision_attendue: lu.statut === 'present' ? lu.revision : 0,
          etat: form.etat,
          horaire: horairesDuForm(form),
          remplace: lu.statut === 'present',
          motif_requis: protection.motif_requis,
          bulletin_protege: protection.bulletin_protege,
        }
      })
      setApercu({
        lignes,
        remplacements: compterRemplacements(lignes),
        motif_requis: lignes.some(ligne => ligne.motif_requis),
        bulletin_protege: lignes.some(ligne => ligne.bulletin_protege),
        delai_jours: regles.delai_jours,
      })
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
    if (apercu.motif_requis && !motif.trim()) {
      setErreur('Renseignez un motif pour les dates passées ou protégées.')
      return
    }
    if (apercu.bulletin_protege && !confirmation) {
      setErreur('Confirmez avoir pris connaissance des périodes couvertes par un bulletin établi.')
      return
    }
    verrou.current = true
    setStatut('enregistrement')
    setErreur('')
    try {
      const lignes = apercu.lignes.map(({ date: jour, revision_attendue, etat, horaire }) => ({ date: jour, revision_attendue, etat, horaire }))
      const { data, error: erreurRpc } = await client.rpc('encheck_planning_exceptions_datees_v1_enregistrer', {
        p_enterprise: employe.enterprise_id,
        p_employee: employe.id,
        p_jours: lignes,
        p_motif: motif.trim() || null,
        p_confirmation: confirmation === true,
      })
      if (erreurRpc) throw erreurRpc
      if (!actif.current) return
      if (!data || data.enregistre !== true || !Array.isArray(data.jours) || data.jours.length !== lignes.length ||
        data.jours.some((j, i) => j?.date !== lignes[i].date || !Number.isInteger(j.revision) || j.revision !== lignes[i].revision_attendue + 1)) {
        throw new Error('Réponse d’enregistrement illisible')
      }
      void publierChangementPlanning(client, employe.enterprise_id)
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
        <p className="sk-modal-note">L’horaire saisi sera appliqué uniquement aux dates sélectionnées : aujourd’hui, le futur et le passé dans la limite de {reglesDisponibles ? `${regles.delai_jours} jours` : 'la règle entreprise'}. Les modifications passées exigent un motif. Les périodes de paie protégées ne sont jamais recalculées automatiquement.</p>
        {regles.statut === 'chargement' && <p role="status">Vérification des règles et protections Planning…</p>}
        {regles.statut === 'indisponible' && <p role="alert">Règles de modification indisponibles. La sélection et toute écriture horaire restent bloquées tant que les protections serveur ne sont pas confirmées.</p>}
        {!aujourdhui && <p role="alert">Fuseau horaire indisponible : aucune exception datée ne peut être enregistrée.</p>}
        {reglesDisponibles && ISO_DATE.test(date || '') && !origineDansLaPeriode && <p className="sk-modal-note">La date de départ reste le contexte de l’éditeur; elle n’est pas sélectionnée car elle se trouve hors de la fenêtre autorisée. Vous pouvez choisir d’autres dates permises.</p>}
        <section className="sk-multi-dates-selection" aria-labelledby="multi-dates-selection-titre">
          <h3 id="multi-dates-selection-titre"><CalendarPlus size={16} /> Dates sélectionnées</h3>
          <div className="sk-multi-dates-ajout">
            <label htmlFor="multi-date-ajouter">Ajouter une date
              <input id="multi-date-ajouter" className="sk-input" type="date" min={dateMin || undefined} max={dateLimite || undefined} value={dateAAjouter} disabled={busy || statut === 'incertain' || statut === 'terminee' || !reglesDisponibles || !dateMin} onChange={e => setDateAAjouter(e.target.value)} />
            </label>
            <button type="button" className="sk-btn-secondary" onClick={ajouterDate} disabled={busy || statut === 'incertain' || statut === 'terminee' || !reglesDisponibles}><Plus size={14} /> Ajouter</button>
          </div>
          {dates.length ? <ul className="sk-multi-dates-liste">{dates.map(jour => <li key={jour}>
            <time dateTime={jour}>{fmtDate(jour)}</time>
            <button type="button" className="sk-multi-date-retirer" aria-label={`Retirer le ${fmtDate(jour)}`} disabled={busy || statut === 'incertain' || statut === 'terminee'} onClick={() => retirerDate(jour)}><X size={14} /></button>
          </li>)}</ul> : <p className="sk-modal-note">Sélectionnez au moins une date autorisée.</p>}
        </section>
        <fieldset className="sk-multi-dates-form" disabled={busy || statut === 'incertain' || statut === 'terminee' || !reglesDisponibles}>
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
          {apercu.bulletin_protege && <p>Une ou plusieurs dates sont couvertes par un bulletin établi. La période protégée ne sera pas recalculée automatiquement; une confirmation administrateur est requise.</p>}
          <ul>{apercu.lignes.map(ligne => <li key={ligne.date}>
            <span className="sk-multi-date-apercu-resume">
              <time dateTime={ligne.date}>{fmtDate(ligne.date)}</time>
              <span>{ligne.etat === 'repos' ? 'Repos' : ligne.etat === 'entreprise' ? 'Suivre l’entreprise' : `${ligne.horaire.debut}–${ligne.horaire.fin}${ligne.horaire.pause ? ` · pause ${ligne.horaire.pause_debut}–${ligne.horaire.pause_fin}` : ''}`}</span>
            </span>
            <span className="sk-multi-date-apercu-protections">
              {ligne.motif_requis && <small>Motif requis</small>}
              {ligne.bulletin_protege && <small>Bulletin établi · confirmation requise</small>}
              {!ligne.motif_requis && !ligne.bulletin_protege && <small>Aucune protection de paie détectée</small>}
            </span>
          </li>)}</ul>
          {apercu.motif_requis && <label className="sk-field-label" htmlFor="multi-dates-motif">Motif requis pour les dates passées ou protégées
            <textarea id="multi-dates-motif" value={motif} maxLength={1000} disabled={busy} onChange={e => { setMotif(e.target.value); setErreur('') }} />
          </label>}
          {apercu.bulletin_protege && <label className="sk-field-label sk-field-label--geste"><input type="checkbox" checked={confirmation} disabled={busy} onChange={e => { setConfirmation(e.target.checked); setErreur('') }} /> Je confirme avoir pris connaissance des périodes protégées.</label>}
          <button type="button" className="sk-btn-publish" disabled={statut !== 'pret' || (apercu.motif_requis && !motif.trim()) || (apercu.bulletin_protege && !confirmation)} onClick={enregistrer}><Save size={14} /> Confirmer et enregistrer {apercu.lignes.length} date(s)</button>
        </section>}
      </div>
      <footer className="sk-modal-foot">
        <button type="button" className="sk-btn-secondary" onClick={fermer} disabled={busy}>Fermer</button>
        <button type="button" className="sk-btn-publish" onClick={preparer} disabled={busy || statut === 'incertain' || statut === 'terminee' || !dates.length || !reglesDisponibles || !aujourdhui}>
          {statut === 'preparation' ? 'Vérification des dates…' : statut === 'enregistrement' ? 'Enregistrement…' : statut === 'terminee' ? 'Enregistré' : 'Prévisualiser'}
        </button>
      </footer>
    </section>
  </div>
}

function compterRemplacements(lignes) {
  return lignes.filter(ligne => ligne.remplace).length
}
