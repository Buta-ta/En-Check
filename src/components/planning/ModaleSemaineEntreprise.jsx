import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import './ModaleSemaineEntreprise.css'
import { chargerExceptionsHoraireDatees } from '../../services/exceptionsHoraireDatees'
import { publierChangementPlanning } from '../../utils/planningTempsReel'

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
function dateDansFuseau(fuseau, decalage = 0) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
    const valeurs = Object.fromEntries(parts.map((p) => [p.type, p.value]))
    const date = new Date(Date.UTC(Number(valeurs.year), Number(valeurs.month) - 1, Number(valeurs.day) + decalage))
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
  } catch {
    return new Date(Date.now() + decalage * 86400000).toISOString().slice(0, 10)
  }
}
function ajouterJoursIso(iso, n) {
  const date = new Date(`${iso}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return ''
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}
function prochainLundi(fuseau) {
  const aujourdhui = dateDansFuseau(fuseau)
  const jour = new Date(`${aujourdhui}T00:00:00Z`).getUTCDay()
  return ajouterJoursIso(aujourdhui, jour === 1 ? 7 : (8 - jour) % 7)
}
function joursEntreIso(debut, fin) {
  const a = ajouterJoursIso(debut, 0), b = ajouterJoursIso(fin, 0)
  if (!a || !b || b < a) return null
  const total = Math.floor((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000) + 1
  if (total < 1 || total > 366) return null
  return Array.from({ length: total }, (_, i) => ajouterJoursIso(a, i))
}
function jourIso(date) {
  const jour = new Date(`${date}T00:00:00Z`).getUTCDay()
  return Number.isFinite(jour) ? (jour || 7) : null
}

export default function ModaleSemaineEntreprise({ client, entreprise, employes, onClose, onExceptionsUpdated }) {
  const [mode, setMode] = useState('entreprise')
  const [employeId, setEmployeId] = useState('')
  const [jours, setJours] = useState(() => nouvelleSemaine())
  const [revision, setRevision] = useState(null)
  const [revisionHistorique, setRevisionHistorique] = useState(null)
  const [dateEffet, setDateEffet] = useState(() => dateDansFuseau(entreprise.timezone, 1))
  const [publication, setPublication] = useState(false)
  const [publicationBloquee, setPublicationBloquee] = useState(false)
  const [publicationMessage, setPublicationMessage] = useState('')
  const [erreurHistorique, setErreurHistorique] = useState('')
  const [periodeAppliquer, setPeriodeAppliquer] = useState(() => {
    const debut = prochainLundi(entreprise.timezone)
    return { debut, fin: ajouterJoursIso(debut, 6), jours: [true, true, true, true, true, false, false] }
  })
  const [application, setApplication] = useState({ statut: 'repos', apercu: null, erreur: '' })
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
  const applicationEnCours = application.statut === 'preparation' || application.statut === 'ecriture'

  useEffect(() => {
    actifRef.current = true
    const ancienFocus = document.activeElement
    fermerRef.current?.focus()
    return () => { actifRef.current = false; ancienFocus?.focus?.() }
  }, [])

  useEffect(() => {
    let vivant = true
    setChargement(true); setRevision(null); setRevisionHistorique(null); setErreur(''); setMessage('')
    setErreurHistorique(''); setPublicationMessage(''); setPublicationBloquee(false)
    setDateEffet(dateDansFuseau(entreprise.timezone, 1))
    setModifie(false); setReouvertureRequise(false); setActif(0)
    if (mode === 'employe' && !employeId) {
      setJours(nouvelleSemaine(mode)); setChargement(false)
      return () => { vivant = false }
    }
    const lire = async () => {
      try {
        const nom = mode === 'employe' ? 'encheck_semaine_employe_lire' : 'encheck_semaine_entreprise_lire'
        const params = mode === 'employe' ? { p_enterprise: entreprise.id, p_employee: employeId } : { p_enterprise: entreprise.id }
        const { data, error } = await client.rpc(nom, params)
        if (!vivant) return
        if (error) throw error
        const etats = mode === 'employe' ? ['indefini', 'entreprise', 'repos', 'travail'] : ['indefini', 'repos', 'travail']
        if (!data || !Number.isInteger(data.revision) || (data.jours !== null && (!Array.isArray(data.jours) || data.jours.length !== 7 || data.jours.some((j, i) => !j || j.jour !== i + 1 || !etats.includes(j.etat))))) throw new Error('Réponse illisible')
        setJours(data.jours ?? nouvelleSemaine(mode))
        setRevision(data.revision)
        if (mode === 'entreprise') {
          try {
            const { data: historique, error: erreurLecture } = await client.rpc('encheck_semaine_entreprise_version_lire', {
              p_enterprise: entreprise.id,
              p_jour: dateDansFuseau(entreprise.timezone, 0),
            })
            if (erreurLecture) throw erreurLecture
            if (!historique || typeof historique.revision_historique !== 'string' || !/^\d+$/.test(historique.revision_historique)) throw new Error('Réponse d’historique illisible')
            if (vivant) setRevisionHistorique(historique.revision_historique)
          } catch {
            if (vivant) setErreurHistorique('Historique des dates d’effet indisponible. La semaine peut être consultée, mais ne peut pas être datée.')
          }
        }
      } catch {
        if (vivant) setErreur('Impossible de charger la semaine. Aucun changement ne peut être enregistré. Vérifiez vos droits ou réessayez plus tard.')
      } finally {
        if (vivant) setChargement(false)
      }
    }
    lire()
    return () => { vivant = false }
  }, [client, entreprise.id, mode, employeId])

  const fermer = () => {
    if (enregistrement || publication || applicationEnCours) return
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

  const changerVue = (action) => {
    if (enregistrement || publication || applicationEnCours || enCours.current) return
    if (modifie && !window.confirm('Changer de sélection sans enregistrer les modifications ?')) return
    setRevision(null)
    setChargement(true)
    action()
  }
  const changer = (valeurs) => {
    setJours((anciens) => anciens.map((j, i) => i === actif ? { ...j, ...valeurs } : j))
    setModifie(true); setErreur(''); setMessage(''); setPublicationMessage(''); setApplication({ statut: 'repos', apercu: null, erreur: '' })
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
      const nom = mode === 'employe' ? 'encheck_semaine_employe_enregistrer' : 'encheck_semaine_entreprise_enregistrer'
      const params = { p_enterprise: entreprise.id, p_jours: propres, p_revision: revision, ...(mode === 'employe' ? { p_employee: employeId } : {}) }
      const { data, error } = await client.rpc(nom, params)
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
  const publierVersionDatee = async () => {
    if (enCours.current || mode !== 'entreprise' || revision === null || revision < 1 || revisionHistorique === null || modifie || publicationBloquee) return
    if (!jours.some((j) => j.etat !== 'indefini')) {
      setErreurHistorique('Définissez au moins un jour avant de valider une version datée.')
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateEffet) || dateEffet <= dateDansFuseau(entreprise.timezone, 0)) {
      setErreurHistorique('Choisissez une date future dans le fuseau de l’entreprise.')
      return
    }
    enCours.current = true; setPublication(true); setErreurHistorique(''); setPublicationMessage('')
    try {
      const { data, error } = await client.rpc('encheck_semaine_entreprise_version_creer', {
        p_enterprise: entreprise.id,
        p_date_effet: dateEffet,
        p_revision_brouillon: revision,
        p_revision_historique: revisionHistorique,
      })
      if (error) throw error
      const id = String(data ?? '')
      if (!/^\d+$/.test(id)) throw new Error('Réponse illisible')
      if (!actifRef.current) return
      setRevisionHistorique(id)
      setPublicationMessage(`Version enregistrée avec effet le ${dateEffet}. Elle n’est pas encore appliquée à la grille des employés.`)
      onExceptionsUpdated?.()
    } catch (e) {
      if (actifRef.current) {
        if (e?.code === '22023') {
          setPublicationBloquee(false)
          setErreurHistorique('Date refusée : choisissez une date future postérieure aux versions déjà programmées.')
        } else {
          setRevisionHistorique(null)
          setPublicationBloquee(true)
          setErreurHistorique('Publication non confirmée. Fermez puis rouvrez le modal pour relire l’historique avant de réessayer.')
        }
      }
    } finally {
      enCours.current = false
      if (actifRef.current) setPublication(false)
    }
  }

  const preparerApplication = async () => {
    if (enCours.current || mode !== 'employe' || !employeId || revision === null || revision < 1 || modifie || reouvertureRequise) return
    const dates = joursEntreIso(periodeAppliquer.debut, periodeAppliquer.fin)
    if (!dates || dates.length > 31) {
      setApplication({ statut: 'erreur', apercu: null, erreur: 'Choisissez une période valide de 31 jours maximum.' })
      return
    }
    if (dates[0] <= dateDansFuseau(entreprise.timezone, 0)) {
      setApplication({ statut: 'erreur', apercu: null, erreur: 'La période ne peut contenir que des dates futures.' })
      return
    }
    const choisies = dates.filter((date) => periodeAppliquer.jours[jourIso(date) - 1])
    if (!choisies.length) {
      setApplication({ statut: 'erreur', apercu: null, erreur: 'Sélectionnez au moins un jour de la semaine.' })
      return
    }
    enCours.current = true
    setApplication({ statut: 'preparation', apercu: null, erreur: '' })
    try {
      const lecture = await chargerExceptionsHoraireDatees(client, employes.filter((e) => e.id === employeId), dates[0], dates[dates.length - 1])
      const personne = lecture.parEmploye?.[employeId]
      if (personne?.statut !== 'disponible') throw new Error('Exceptions datées indisponibles')
      const lignes = []
      let nonDefinies = 0
      for (const date of choisies) {
        const numeroJour = jourIso(date)
        const modele = jours[numeroJour - 1]
        if (!modele || modele.etat === 'indefini') { nonDefinies += 1; continue }
        if (!['travail', 'repos', 'entreprise'].includes(modele.etat)) throw new Error('État de semaine employé invalide')
        let horaire = null
        if (modele.etat === 'travail') {
          const erreurJour = verifier(modele)
          if (erreurJour) throw new Error(`${NOMS[numeroJour - 1]} : ${erreurJour}`)
          horaire = {
            debut: modele.debut,
            fin: modele.fin,
            pause: !!modele.pause,
            ...(modele.pause ? { pause_debut: modele.pause_debut, pause_fin: modele.pause_fin } : {}),
          }
        }
        const existant = personne.jours?.[date]
        if (!existant) throw new Error('Lecture incomplète de la période')
        lignes.push({
          date,
          revision_attendue: existant.statut === 'present' ? existant.revision : 0,
          etat: modele.etat,
          horaire,
          remplace: existant.statut === 'present',
        })
      }
      if (!lignes.length) throw new Error('Aucun horaire défini ne correspond aux jours sélectionnés. Les jours « À définir » ne seront pas appliqués.')
      setApplication({
        statut: 'pret',
        erreur: '',
        apercu: { lignes, nonDefinies, remplacements: lignes.filter((l) => l.remplace).length },
      })
    } catch (e) {
      setApplication({ statut: 'erreur', apercu: null, erreur: e?.message || 'Impossible de préparer cette application. Aucun changement n’a été écrit.' })
    } finally {
      enCours.current = false
    }
  }

  const enregistrerApplication = async () => {
    const apercu = application.apercu
    if (enCours.current || application.statut !== 'pret' || !apercu?.lignes?.length) return
    enCours.current = true
    setApplication({ ...application, statut: 'ecriture', erreur: '' })
    try {
      const lignes = apercu.lignes.map(({ date, revision_attendue, etat, horaire }) => ({ date, revision_attendue, etat, horaire }))
      const { data, error } = await client.rpc('encheck_horaire_exception_datee_enregistrer', {
        p_enterprise: entreprise.id,
        p_employee: employeId,
        p_jours: lignes,
      })
      if (error) throw error
      if (!data || data.enregistre !== true || !Array.isArray(data.jours) || data.jours.length !== lignes.length ||
        data.jours.some((j, i) => j?.date !== lignes[i].date || !Number.isInteger(j.revision))) {
        throw new Error('Réponse d’enregistrement illisible')
      }
      setApplication({ statut: 'terminee', apercu, erreur: `Horaires appliqués à ${lignes.length} date(s) future(s). Les jours « À définir » ont été laissés inchangés.` })
      void publierChangementPlanning(client, entreprise.id)
      onExceptionsUpdated?.()
    } catch {
      setApplication({ statut: 'incertain', apercu: null, erreur: 'Enregistrement non confirmé. Fermez puis rouvrez le modal pour relire les dates avant toute nouvelle tentative.' })
    } finally {
      enCours.current = false
    }
  }

  const jour = jours[actif]
  const prevu = dureePrevue(jour)
  const bloque = chargement || enregistrement || publication || applicationEnCours || revision === null || reouvertureRequise

  return <div className="sk-semaine-voile" onMouseDown={(e) => { if (e.target === e.currentTarget) fermer() }}>
    <section className="sk-semaine-feuille" role="dialog" aria-modal="true" aria-labelledby="semaine-entreprise-titre">
      <header className="sk-semaine-entete">
        <div><p className="sk-semaine-sur-titre">Planning · Semaine type</p><h2 id="semaine-entreprise-titre">Horaires du planning</h2><p>{entreprise.name}</p></div>
        <button ref={fermerRef} type="button" className="sk-semaine-fermer" onClick={fermer} disabled={enregistrement || publication} aria-label="Fermer"><X size={19} /></button>
      </header>
      <div className="sk-semaine-contenu">
        <div className="sk-semaine-avis"><strong>Configuration séparée.</strong> Ces horaires ne sont pas encore appliqués aux employés et ne changent ni les pointages ni les heures supplémentaires.</div>
        <div className="sk-semaine-portees" aria-label="Portée de la semaine type">
          <button type="button" aria-pressed={mode === 'entreprise'} disabled={enregistrement || publication} onClick={() => { if (mode !== 'entreprise') changerVue(() => setMode('entreprise')) }}>Entreprise</button>
          <button type="button" aria-pressed={mode === 'employe'} disabled={enregistrement || publication} onClick={() => { if (mode !== 'employe') changerVue(() => setMode('employe')) }}>Employé</button>
        </div>
        {mode === 'entreprise' && <section className="sk-semaine-version">
          <label className="sk-semaine-label" htmlFor="sem-date-effet">Date d’effet de la semaine entreprise</label>
          <input id="sem-date-effet" type="date" min={dateDansFuseau(entreprise.timezone, 1)} value={dateEffet} disabled={enregistrement || publication} onChange={(e) => { setDateEffet(e.target.value); setPublicationMessage(''); setErreurHistorique(''); setPublicationBloquee(false) }} />
          <p className="sk-semaine-note">Cette version sera conservée à partir de cette date. Elle ne modifie pas encore la grille des employés ; les dates passées restent inchangées.</p>
          {erreurHistorique && <p className="sk-semaine-erreur" role="alert">{erreurHistorique}</p>}
          {publicationMessage && <p className="sk-semaine-succes" role="status">{publicationMessage}</p>}
          {!erreurHistorique && revisionHistorique === null && !chargement && <p className="sk-semaine-note" role="status">Lecture de l’historique indisponible : aucune version ne sera publiée.</p>}
          <button type="button" className="sk-semaine-version-publier" onClick={publierVersionDatee} disabled={bloque || revision < 1 || revisionHistorique === null || modifie || publicationBloquee}>
            {publication ? 'Validation…' : modifie || revision < 1 ? 'Enregistrez d’abord la semaine' : 'Valider cette semaine à la date choisie'}
          </button>
        </section>}
        {mode === 'employe' && <div className="sk-semaine-collaborateur">
          <label className="sk-semaine-label" htmlFor="sem-collaborateur">Collaborateur</label>
          <select id="sem-collaborateur" disabled={enregistrement} value={employeId} onChange={(e) => { const id = e.target.value; changerVue(() => { setEmployeId(id); setApplication({ statut: 'repos', apercu: null, erreur: '' }) }) }}>
            <option value="">Sélectionner un collaborateur</option>
            {employes.map((e) => <option key={e.id} value={e.id}>{[e.first_name, e.last_name].filter(Boolean).join(' ') || e.matricule || 'Collaborateur'}</option>)}
          </select>
          {!employes.length && <p className="sk-semaine-note">Aucun collaborateur disponible pour cette entreprise.</p>}
        </div>}
        {mode === 'employe' && employeId && revision !== null && <section className="sk-semaine-application" aria-labelledby="sem-application-titre">
          <h3 id="sem-application-titre">Appliquer aux dates choisies</h3>
          <p className="sk-semaine-note">Les horaires définis seront enregistrés par date. « Suivre l’entreprise » reste lié à sa version effective ; les jours « À définir » ne seront pas appliqués.</p>
          <div className="sk-semaine-application-periode">
            <label>Du<input type="date" min={dateDansFuseau(entreprise.timezone, 1)} value={periodeAppliquer.debut} disabled={applicationEnCours} onChange={(e) => { setPeriodeAppliquer((p) => ({ ...p, debut: e.target.value })); setApplication({ statut: 'repos', apercu: null, erreur: '' }) }} /></label>
            <label>Au<input type="date" min={periodeAppliquer.debut || dateDansFuseau(entreprise.timezone, 1)} value={periodeAppliquer.fin} disabled={applicationEnCours} onChange={(e) => { setPeriodeAppliquer((p) => ({ ...p, fin: e.target.value })); setApplication({ statut: 'repos', apercu: null, erreur: '' }) }} /></label>
          </div>
          <p className="sk-semaine-label">Jours à appliquer</p>
          <div className="sk-semaine-application-jours">
            {NOMS.map((nom, i) => <label key={nom}><input type="checkbox" checked={!!periodeAppliquer.jours[i]} disabled={applicationEnCours} onChange={(e) => {
              setPeriodeAppliquer((p) => ({ ...p, jours: p.jours.map((v, index) => index === i ? e.target.checked : v) }))
              setApplication({ statut: 'repos', apercu: null, erreur: '' })
            }} />{nom.slice(0, 3)}</label>)}
          </div>
          <p className="sk-semaine-application-avertissement"><strong>À savoir :</strong> une exception datée déjà présente sera remplacée après confirmation. D’anciens choix locaux invisibles dans ce navigateur ou d’autres navigateurs peuvent être masqués, mais ne seront pas supprimés.</p>
          {modifie && <p className="sk-semaine-note" role="status">Enregistrez d’abord la semaine type avant de la préparer pour des dates.</p>}
          {['erreur', 'incertain'].includes(application.statut) && application.erreur && <p className="sk-semaine-erreur" role="alert">{application.erreur}</p>}
          {application.statut === 'terminee' && <p className="sk-semaine-succes" role="status">{application.erreur}</p>}
          {application.statut === 'pret' && application.apercu && <div className="sk-semaine-apercu" aria-label="Aperçu des horaires à appliquer">
            <strong>{application.apercu.lignes.length} date(s) sélectionnée(s)</strong>
            {application.apercu.remplacements > 0 && <p className="sk-semaine-application-avertissement">{application.apercu.remplacements} exception(s) datée(s) existante(s) seront remplacées.</p>}
            {application.apercu.nonDefinies > 0 && <p className="sk-semaine-note">{application.apercu.nonDefinies} date(s) « À définir » ignorée(s), sans supposer un repos.</p>}
            <ul>{application.apercu.lignes.map((ligne) => <li key={ligne.date}>
              <time dateTime={ligne.date}>{new Date(`${ligne.date}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</time>
              <span>{ligne.etat === 'entreprise' ? 'Suivre l’entreprise' : ligne.etat === 'repos' ? 'Repos' : `${ligne.horaire.debut}–${ligne.horaire.fin}${ligne.horaire.pause ? ` · pause ${ligne.horaire.pause_debut}–${ligne.horaire.pause_fin}` : ''}`}</span>
            </li>)}</ul>
            <button type="button" className="sk-semaine-version-publier" onClick={enregistrerApplication} disabled={applicationEnCours}>
              {applicationEnCours ? 'Enregistrement…' : application.apercu.remplacements ? 'Confirmer et remplacer les dates sélectionnées' : 'Confirmer l’application aux dates sélectionnées'}
            </button>
          </div>}
          <button type="button" onClick={preparerApplication} disabled={bloque || revision < 1 || modifie || applicationEnCours || application.statut === 'incertain' || application.statut === 'terminee'}>
            {application.statut === 'preparation' ? 'Vérification des dates…' : revision < 1 ? 'Enregistrez d’abord la semaine' : 'Prévisualiser l’application'}
          </button>
        </section>}
        {chargement && <p role="status">Chargement de la semaine…</p>}
        {erreur && <p className="sk-semaine-erreur" role="alert">{erreur}</p>}
        {message && <p className="sk-semaine-succes" role="status">{message}</p>}
        {!chargement && revision !== null && <>
          <p className="sk-semaine-label">Choisir un jour</p>
          <div className="sk-semaine-jours" aria-label="Jours de la semaine">
            {jours.map((j, i) => <button type="button" key={j.jour} disabled={enregistrement || publication} aria-pressed={actif === i} onClick={() => setActif(i)}>
              <strong>{NOMS[i].slice(0, 3)}</strong><span>{j.etat === 'travail' ? 'Horaire' : j.etat === 'repos' ? 'Repos' : j.etat === 'entreprise' ? 'Entreprise' : 'À définir'}</span>
            </button>)}
          </div>
          <fieldset className="sk-semaine-jour" disabled={enregistrement || publication || reouvertureRequise}>
            <legend>{NOMS[actif]}</legend>
            <label className="sk-semaine-label" htmlFor="sem-etat">Statut du jour</label>
            <select id="sem-etat" value={jour.etat} onChange={(e) => changer({ etat: e.target.value, ...(e.target.value === 'travail' && !jour.debut ? { debut: '08:00', fin: '17:00', pause: false } : {}) })}>
              <option value="indefini">À définir</option>{mode === 'employe' && <option value="entreprise">Suivre l’entreprise</option>}<option value="travail">{mode === 'employe' ? 'Horaire personnalisé' : 'Horaire de travail'}</option><option value="repos">Repos</option>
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
            {jour.etat === 'indefini' && <p className="sk-semaine-note">Ce jour n’a pas encore été défini. Il ne signifie ni repos ni choix de l’horaire de l’entreprise.</p>}
            {jour.etat === 'entreprise' && <p className="sk-semaine-note">Ce jour suivra la semaine type de l’entreprise lors d’une prochaine étape. Si le jour entreprise est à définir, aucun repos n’est supposé.</p>}
          </fieldset>
        </>}
      </div>
      <footer className="sk-semaine-pied"><button type="button" onClick={fermer} disabled={enregistrement || publication}>Fermer</button><button type="button" className="sk-semaine-enregistrer" onClick={enregistrer} disabled={bloque || !modifie}>{enregistrement ? 'Enregistrement…' : 'Enregistrer'}</button></footer>
    </section>
  </div>
}
