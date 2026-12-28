import { useEffect, useState } from 'react'
import PayrollService from '../../services/payrollService'

/** Vue de contrôle de la période exacte, les modifications restent dans la fiche. */
export default function ElementsPonctuelsPeriode({ enterpriseId, debut, fin, revision = 0, devise, onOuvrirFiche }) {
  const cle = `${enterpriseId}:${debut}:${fin}:${revision}`
  const [lecture, setLecture] = useState({ cle: '', statut: 'chargement', elements: [] })
  useEffect(() => {
    let actif = true
    if (!enterpriseId || !debut || !fin || debut > fin) return () => { actif = false }
    Promise.all([
      PayrollService.getPayrollBonuses(enterpriseId, debut, fin, null, { strict: true }),
      PayrollService.getPayrollDeductions(enterpriseId, debut, fin, null, { strict: true }),
    ]).then(([primes, retenues]) => {
      if (actif) setLecture({ cle, statut: 'ok', elements: [...primes.map(e => ({ ...e, nature: 'Prime' })), ...retenues.map(e => ({ ...e, nature: 'Retenue' }))] })
    }).catch(() => { if (actif) setLecture({ cle, statut: 'erreur', elements: [] }) })
    return () => { actif = false }
  }, [enterpriseId, debut, fin, cle])
  const statut = lecture.cle === cle ? lecture.statut : 'chargement'
  return <details className="pay-card" style={{ padding: 16, margin: '12px 0' }}>
    <summary>Primes et retenues ponctuelles de la période</summary>
    <p>Éléments de la période exacte sélectionnée. Pour ajouter ou corriger un élément, ouvrez la fiche du salarié.</p>
    {(!debut || !fin || debut > fin) ? <p>Choisissez une période valide.</p> : statut === 'chargement' ? <p role="status">Lecture des éléments…</p> : statut === 'erreur' ? <p role="alert">Impossible de lire les éléments de cette période. Réessayez en changeant de période ou en rechargeant la page.</p> : lecture.elements.length === 0 ? <p>Aucun élément ponctuel visible pour cette période.</p> : <ul>
      {lecture.elements.map(e => <li key={`${e.nature}-${e.id}`}>
        {e.nature} · {e.name || 'Sans nom'} · {e.employees?.first_name || ''} {e.employees?.last_name || ''} · {Number(e.amount || 0).toLocaleString('fr-FR')} {devise || ''}{' '}
        <button type="button" className="pw-settings-button" disabled={!e.employee_id} onClick={() => onOuvrirFiche?.(e.employee_id)}>Ouvrir la fiche</button>
      </li>)}
    </ul>}
  </details>
}
