import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { lirePagesCnss } from '../lib/lecturePagesCnss'

export default function RegroupementsCnss({ entrepriseId, debut, fin, salaries, bulletins, onHistoriqueChange, onOperationStart = null }) {
  const [salarieId, setSalarieId] = useState('')
  const [source, setSource] = useState('')
  const [confirme, setConfirme] = useState(null)
  const [historique, setHistorique] = useState(null)
  const [revision, setRevision] = useState(0)
  const [envoi, setEnvoi] = useState(false)
  const [relecture, setRelecture] = useState(false)
  const [message, setMessage] = useState('')
  const verrou = useRef(false)
  const candidats = useMemo(() => bulletins.filter(b => b.enterprise_id === entrepriseId && b.is_deleted === false &&
    b.est_vivant === true && b.is_rectification === false && b.status === 'sent' && b.sent_at && b.period_start >= debut && b.period_end <= fin), [bulletins, entrepriseId, debut, fin])
  const groupes = useMemo(() => salaries.filter(s => candidats.filter(b => b.employee_id === s.id).length >= 2), [salaries, candidats])
  const retenus = candidats.filter(b => b.employee_id === salarieId).sort((a, b) => a.period_start.localeCompare(b.period_start))
  const signature = JSON.stringify([salarieId, source, retenus.map(b => [b.id, b.period_start, b.period_end, b.version, b.sent_at, b.gross_salary, b.worked_days, b.worked_hours, b.details?.earnings, b.details?.profile?.salary_type])])
  const confirmationValide = confirme === signature
  useEffect(() => {
    let annule = false
    const terminer = onOperationStart?.() || (() => {})
    setHistorique(null)
    onHistoriqueChange?.({ entrepriseId, debut, fin, lignes: null })
    lirePagesCnss(() => supabase.from('cnss_regroupements_tracees')
      .select('id, enterprise_id, employee_id, periode_debut, periode_fin, numero_ordre, bulletins, source, confirmation_employeur, auteur_id, cree_le')
      .eq('enterprise_id', entrepriseId).eq('periode_debut', debut).eq('periode_fin', fin))
      .then(lignes => { if (!annule) { setHistorique(lignes); onHistoriqueChange?.({ entrepriseId, debut, fin, lignes }) } })
      .catch(() => { if (!annule) { setHistorique(null); onHistoriqueChange?.({ entrepriseId, debut, fin, lignes: null }) } })
      .finally(terminer)
    return () => { annule = true; terminer() }
  }, [entrepriseId, debut, fin, revision, onHistoriqueChange, onOperationStart])

  async function enregistrer(e) {
    e.preventDefault()
    if (verrou.current || envoi || relecture || !Array.isArray(historique) || !confirmationValide || retenus.length < 2 || source.trim().length < 5) return
    const terminer = onOperationStart?.() || (() => {})
    verrou.current = true; setEnvoi(true); setMessage(''); setHistorique(null)
    onHistoriqueChange?.({ entrepriseId, debut, fin, lignes: null })
    try {
      const refs = retenus.map(b => ({ id: b.id, period_start: b.period_start, period_end: b.period_end, version: b.version,
        sent_at: b.sent_at, gross_salary: b.gross_salary, worked_days: b.worked_days, worked_hours: b.worked_hours,
        earnings: b.details?.earnings ?? null, salary_type: b.details?.profile?.salary_type ?? null }))
      const { data, error } = await supabase.rpc('encheck_cnss_confirmer_regroupement', {
        p_entreprise: entrepriseId, p_salarie: salarieId, p_debut: debut, p_fin: fin,
        p_bulletins: refs, p_source: source.trim(), p_confirmation_employeur: true,
      })
      if (error || !data) throw error || new Error('Enregistrement non confirmé')
      setSource(''); setConfirme(false); setSalarieId('')
      setMessage('Regroupement enregistré. Vérifiez également le type, les quantités et les gains de chaque bulletin.')
    } catch {
      setConfirme(false); setRelecture(true)
      setMessage('Enregistrement non confirmé. Relisez l’historique avant de réessayer ; une opération en cours peut apparaître plus tard.')
    } finally { verrou.current = false; setEnvoi(false); setRevision(r => r + 1); terminer() }
  }
  return <section id="decl-regroupements" className="decl-carte" aria-label="Regroupements CNSS">
    <h2>Regrouper des bulletins partiels</h2>
    <p>Le regroupement concerne des périodes distinctes, sans modifier les bulletins. Les éventuelles rectifications ou périodes chevauchantes doivent être vérifiées séparément.</p>
    <form onSubmit={enregistrer}>
      <label>Salarié <select value={salarieId} onChange={e => { setSalarieId(e.target.value); setConfirme(false) }}><option value="">Choisir un salarié</option>
        {groupes.map(s => <option key={s.id} value={s.id}>{[s.first_name, s.last_name].filter(Boolean).join(' ')}</option>)}
      </select></label>
      {retenus.length > 0 && <ul>{retenus.map(b => <li key={b.id}>{b.slip_number || b.id} — {b.period_start} au {b.period_end} — brut {b.gross_salary ?? 'absent'} — jours {b.worked_days ?? 'absents'} — heures {b.worked_hours ?? 'absentes'}</li>)}</ul>}
      <label>Source <input type="text" minLength="5" maxLength="500" value={source} onChange={e => { setSource(e.target.value); setConfirme(false) }} required /></label>
      <label><input type="checkbox" checked={confirmationValide} onChange={e => setConfirme(e.target.checked ? signature : null)} /> Je confirme que l’employeur a validé le regroupement de ces bulletins et sa source.</label>
      <button type="submit" className="decl-btn" disabled={!salarieId || !confirmationValide || envoi || relecture || historique === null}>Enregistrer le regroupement</button>
      {message && <p role="status">{message}</p>}
    </form>
    <h3>Historique des regroupements</h3>
    {historique === null ? <p>Historique indisponible ou non chargé. <button type="button" disabled={envoi} onClick={() => setRevision(r => r + 1)}>Relire</button></p> : historique.length === 0 ? <p>Aucun regroupement pour cette période.</p> : <ul>{historique.map(h => <li key={h.id}>{h.employee_id} — {h.bulletins?.length} bulletins — {h.source} — auteur {h.auteur_id} — {h.cree_le}</li>)}</ul>}
    {relecture && historique !== null && <label><input type="checkbox" onChange={e => { if (e.target.checked) setRelecture(false) }} /> J’ai relu l’historique avant de reprendre.</label>}
  </section>
}
