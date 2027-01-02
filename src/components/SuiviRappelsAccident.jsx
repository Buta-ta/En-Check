import { useEffect, useState } from 'react'

const LIBELLES = {
  attente: 'En attente', envoi: 'En cours · résultat non confirmé', accepte: 'Accepté par le service · réception non confirmée',
  echec: 'Échec de l’envoi', incertain: 'Résultat incertain · ne pas relancer sans vérification', annule: 'Annulé',
}
const DEMARCHES = { cnss: 'CNSS', inspection: 'Inspection du travail', les_deux: 'CNSS et inspection du travail' }

export default function SuiviRappelsAccident({ api, entrepriseId, actualisation, accidents, salaries }) {
  const [version, setVersion] = useState(0)
  const [rappels, setRappels] = useState(null)
  const [erreur, setErreur] = useState('')
  const [avisAnnulation, setAvisAnnulation] = useState('')
  const [annulation, setAnnulation] = useState(null)
  useEffect(() => {
    let actif = true
    if (!api || !entrepriseId) return () => { actif = false }
    api.rpc('prototype_rappel_lister', { p_entreprise: entrepriseId }).then(({ data, error }) => {
      if (!actif) return
      if (error || !Array.isArray(data)) { setRappels(null); setErreur('Suivi En-Check indisponible.') }
      else { setRappels(data); setErreur('') }
    }).catch(() => { if (actif) { setRappels(null); setErreur('Suivi En-Check indisponible.') } })
    return () => { actif = false }
  }, [api, entrepriseId, actualisation, version])

  const annuler = async id => {
    if (annulation) return
    setAnnulation(id); setAvisAnnulation('')
    try {
      const { data, error } = await api.rpc('prototype_rappel_annuler', { p_entreprise: entrepriseId, p_id: id })
      if (error || data !== true) throw new Error('non confirmé')
      setAvisAnnulation('Rappel En-Check annulé.')
    } catch { setAvisAnnulation('Annulation non confirmée : le traitement a peut-être déjà commencé. Vérifiez le suivi.') }
    finally { setAnnulation(null); setVersion(v => v + 1) }
  }
  if (!api || !entrepriseId) return null
  return <section className="acc-rappel-suivi" aria-label="Mes rappels En-Check">
    <div className="acc-rappel-suivi-titre"><strong>Mes rappels En-Check</strong><button type="button" className="acc-btn-mini" onClick={() => setVersion(v => v + 1)}>Actualiser</button></div>
    {erreur && <p role="status">{erreur}</p>}
    {avisAnnulation && <p role="status">{avisAnnulation}</p>}
    {rappels?.length === 0 && <p>Aucun rappel En-Check enregistré.</p>}
    {rappels?.map(r => {
      const accident = accidents.find(a => String(a.id) === String(r.accident_id))
      const personne = salaries.find(s => s.id === accident?.employee_id)
      return <article key={r.id} className="acc-rappel-suivi-ligne">
      <strong>{DEMARCHES[r.demarche] || 'Démarche'} · {new Date(r.echeance).toLocaleString('fr-FR')}</strong>
      <small>Accident : {personne ? `${personne.last_name || ''} ${personne.first_name || ''}`.trim() : 'fiche indisponible'}{accident?.survenu_le ? ` · ${new Date(accident.survenu_le).toLocaleDateString('fr-FR')}` : ''}</small>
      {r.email && <small>E-mail : {LIBELLES[r.email_etat] || 'État indisponible'}</small>}
      {r.push && <small>Push : {LIBELLES[r.push_etat] || 'État indisponible'}</small>}
      {r.etat === 'programme' && <button type="button" className="acc-btn-mini" disabled={!!annulation} onClick={() => annuler(r.id)}>Annuler ce rappel</button>}
    </article>})}
    <small>Annuler ici ne supprime pas un événement Google Agenda. Un envoi déjà commencé ne peut pas être rappelé.</small>
  </section>
}
