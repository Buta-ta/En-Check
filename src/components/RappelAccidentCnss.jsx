import { useEffect, useMemo, useState } from 'react'
import { Mail, Bell, CalendarDays, LockKeyhole } from 'lucide-react'
import ModaleAccident from './ModaleAccident'
import SuiviRappelsAccident from './SuiviRappelsAccident'

// Aucune donnée personnelle ni identifiant de dossier n'est envoyé à Google.
function lienGoogleCalendar(dateLocale, destinataire) {
  if (!['cnss', 'inspection', 'les_deux'].includes(destinataire)) return null
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(dateLocale)) return null
  const debut = new Date(dateLocale)
  if (!Number.isFinite(debut.getTime())) return null
  const fin = new Date(debut.getTime() + 15 * 60 * 1000)
  const format = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  const organismes = { cnss: 'CNSS', inspection: 'inspection du travail', les_deux: 'CNSS et inspection du travail' }
  const params = new URLSearchParams({ action: 'TEMPLATE', text: `Déclaration d’accident du travail · ${organismes[destinataire]}`, dates: `${format(debut)}/${format(fin)}` })
  return `https://calendar.google.com/calendar/render?${params}`
}

export default function RappelAccidentCnss({ entreprise, entrepriseId, api, darkMode, accidents, salaries, onClose }) {
  const [accidentId, setAccidentId] = useState('')
  const [destinataire, setDestinataire] = useState('')
  const [date, setDate] = useState('')
  const [erreur, setErreur] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [capacites, setCapacites] = useState({ email: false, push: false })
  const [canaux, setCanaux] = useState({ email: false, push: false, google: true })
  const [enregistrement, setEnregistrement] = useState(false)
  const [actualisation, setActualisation] = useState(0)
  useEffect(() => {
    let annule = false
    if (!api || !entrepriseId) return () => { annule = true }
    api.rpc('prototype_rappel_capacites', { p_entreprise: entrepriseId }).then(({ data, error }) => {
      if (!annule && !error && Array.isArray(data) && data.length === 1) setCapacites({ email: data[0].email === true, push: data[0].push === true })
    }).catch(() => {})
    return () => { annule = true }
  }, [api, entrepriseId])
  const lien = useMemo(() => lienGoogleCalendar(date, destinataire), [date, destinataire])
  const selectionner = (cle, coche) => {
    const cnss = cle === 'cnss' ? coche : ['cnss', 'les_deux'].includes(destinataire)
    const inspection = cle === 'inspection' ? coche : ['inspection', 'les_deux'].includes(destinataire)
    setDestinataire(cnss && inspection ? 'les_deux' : cnss ? 'cnss' : inspection ? 'inspection' : '')
  }
  const creer = async event => {
    event.preventDefault()
    if (enregistrement) return
    if (!accidents.some(accident => String(accident.id) === accidentId)) { setErreur('Choisissez un accident du registre.'); return }
    if (!lien || new Date(date).getTime() <= Date.now()) { setErreur('Choisissez une démarche et une date future.'); return }
    if (!canaux.email && !canaux.push && !canaux.google) { setErreur('Choisissez au moins un canal.'); return }
    if ((canaux.email && !capacites.email) || (canaux.push && !capacites.push)) { setErreur('Canal indisponible.'); return }
    setErreur(''); setConfirmation('')
    // Ouvrir sur le geste utilisateur avant toute opération asynchrone.
    if (canaux.google) window.open(lien, '_blank', 'noopener,noreferrer')
    if (!canaux.email && !canaux.push) return
    if (!api || !entrepriseId) { setErreur('Rappel En-Check indisponible.'); return }
    setEnregistrement(true)
    try {
      const { data, error } = await api.rpc('prototype_rappel_creer', {
        p_entreprise: entrepriseId, p_accident: accidentId, p_demarche: destinataire,
        p_echeance: new Date(date).toISOString(), p_email: canaux.email, p_push: canaux.push,
      })
      if (error || !data) throw new Error('Rappel indisponible')
      setConfirmation('Rappel En-Check programmé pour vous. Sa réception dépend du service et de vos réglages.')
    } catch {
      setErreur(canaux.google ? 'Programmation En-Check non confirmée. Vérifiez avant de réessayer ; Google Agenda est indépendant.' : 'Programmation non confirmée. Vérifiez avant de réessayer pour éviter un doublon.')
    } finally { setEnregistrement(false); setActualisation(v => v + 1) }
  }

  return <ModaleAccident titre="Rappel de déclaration" idTitre="acc-rappel-titre" entreprise={entreprise} codePays="BJ" darkMode={darkMode} compacte rappel onClose={onClose}>
    <form className="acc-rappel-corps" onSubmit={creer}>
      <p className="acc-rappel-surtitre">Configuration du rappel — En-Check</p>
      <label>Sélection « Accident »
        <select value={accidentId} onChange={e => setAccidentId(e.target.value)} required>
          <option value="">Choisir un accident</option>
          {accidents.map(a => {
            const s = salaries.find(personne => personne.id === a.employee_id)
            return <option key={a.id} value={a.id}>{s ? `${s.last_name || ''} ${s.first_name || ''}`.trim() : 'Salarié indisponible'} · {a.survenu_le ? new Date(a.survenu_le).toLocaleString('fr-FR') : 'date absente'}</option>
          })}
        </select>
      </label>
      <fieldset className="acc-rappel-demarches"><legend>Sélection « Démarche »</legend>
        {[['cnss', 'CNSS', 'Caisse nationale de sécurité sociale'], ['inspection', 'Inspection', 'Inspection du travail']].map(([valeur, libelle, precision]) => {
          const choisi = destinataire === valeur || destinataire === 'les_deux'
          return <label key={valeur} className={choisi ? 'acc-rappel-choisi' : ''}>
            <input type="checkbox" name="demarche-rappel" value={valeur} checked={choisi} onChange={e => selectionner(valeur, e.target.checked)} />
            <span><strong>{libelle}</strong><small>{precision}</small></span>
          </label>
        })}
      </fieldset>
      <label>Date et heure du rappel
        <input type="datetime-local" required value={date} onChange={e => setDate(e.target.value)} />
        <small>Heure de votre appareil. Vérifiez l’alerte dans Google Agenda.</small>
      </label>
      <fieldset className="acc-rappel-canaux"><legend>Canaux</legend>
        <label><Mail size={19} aria-hidden="true" /><span>E-mail En-Check</span><small>{capacites.email ? 'Disponible' : 'Indisponible'}</small><input type="checkbox" checked={canaux.email} disabled={!capacites.email || enregistrement} onChange={e => setCanaux(c => ({ ...c, email: e.target.checked }))} aria-label="E-mail En-Check" /></label>
        <label><Bell size={19} aria-hidden="true" /><span>Notification push En-Check</span><small>{capacites.push ? 'Disponible' : 'Indisponible'}</small><input type="checkbox" checked={canaux.push} disabled={!capacites.push || enregistrement} onChange={e => setCanaux(c => ({ ...c, push: e.target.checked }))} aria-label="Notification push En-Check" /></label>
        <label><CalendarDays size={19} aria-hidden="true" /><span>Google Agenda</span><small>À enregistrer dans Google</small><input type="checkbox" checked={canaux.google} disabled={enregistrement} onChange={e => setCanaux(c => ({ ...c, google: e.target.checked }))} aria-label="Google Agenda" /></label>
      </fieldset>
      <p className="acc-rappel-aide">Dans Google Agenda, enregistrez l’événement et réglez son alerte. Il ne sera ni lié au dossier ni annulé automatiquement.</p>
      {erreur && <p role="alert">{erreur}</p>}
      {confirmation && <p role="status">{confirmation}</p>}
      <button className="acc-btn acc-btn-primaire" type="submit" disabled={!accidents.length || enregistrement}>{canaux.email || canaux.push ? 'Programmer le rappel' : 'Ouvrir Google Agenda ↗'}</button>
      <p className="acc-rappel-confidentialite"><LockKeyhole size={14} aria-hidden="true" /> Aucun dépôt effectué : renseignez séparément la date réelle de dépôt dans le registre.</p>
      {!accidents.length && <p>Aucun accident disponible dans ce registre.</p>}
    </form>
    <SuiviRappelsAccident api={api} entrepriseId={entrepriseId} actualisation={actualisation} accidents={accidents} salaries={salaries} />
  </ModaleAccident>
}
