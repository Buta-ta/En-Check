import { useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import PaieDrawer from './PaieDrawer'
import './FichePrimesRetenues.css'

export default function ModificationRecurrenteFiche({ element, nature, action, enterpriseId, employeeId, onClose, onSaved }) {
  const pourcentage = nature === 'prime' && element.calculation_type === 'percentage'
  const pret = nature === 'retenue' && element.calculation_type === 'remaining'
  const desactiver = action === 'desactiver'
  const arreter = action === 'arreter'
  const [moisArret, setMoisArret] = useState('')
  const [montant, setMontant] = useState(String((nature === 'prime' ? (pourcentage ? element.percentage : element.amount) : element.monthly_amount) ?? ''))
  const [enCours, setEnCours] = useState(false)
  const [incertain, setIncertain] = useState(false)
  const [erreur, setErreur] = useState('')
  const verrou = useRef(false)
  const confirmer = async () => {
    const valeur = Number(montant)
    if (verrou.current || incertain || (!desactiver && !arreter && (!Number.isFinite(valeur) || valeur <= 0)) || (arreter && !/^\d{4}-\d{2}$/.test(moisArret))) return
    verrou.current = true; setEnCours(true); setErreur('')
    const { allowance_types: _prime, deduction_types: _retenue, ...observe } = element
    try {
      const { data, error } = await supabase.rpc(arreter ? 'encheck_paie_regle_arreter' : 'encheck_paie_regle_recurrente_modifier', {
        p_entreprise: enterpriseId, p_employee: employeeId, p_nature: nature, p_observe: observe,
        ...(arreter ? { p_date: `${moisArret}-01` } : { p_action: action, p_montant: desactiver ? null : valeur }),
      })
      if (error) {
        if (error.code && !String(error.code).startsWith('PGRST') && /^[0-9A-Z]{5}$/.test(error.code)) {
          setErreur(error.message || 'Modification refusée. Relisez la fiche.')
          return
        }
        throw error
      }
      if (data?.enregistre !== true || data.id !== element.id || data.action !== action) throw new Error('Réponse incomplète')
      try { await onSaved?.() } catch { setErreur('Enregistré, mais la liste n’a pas pu être actualisée.'); setIncertain(true); return }
      onClose()
    } catch {
      setIncertain(true); setErreur('Opération non confirmée. Fermez puis relisez la fiche avant de recommencer.')
    } finally { verrou.current = false; setEnCours(false) }
  }
  const nom = nature === 'prime' ? (element.custom_name || element.allowance_types?.name || 'Prime') : (element.name || element.deduction_types?.name || 'Retenue')
  return <PaieDrawer className="fiche-paie-drawer" title={arreter ? 'Arrêter les prochaines périodes' : desactiver ? 'Désactiver la règle' : 'Modifier le montant'} onClose={onClose} busy={enCours} help={arreter ? 'Choisissez un mois futur. Les périodes antérieures restent inchangées.' : 'La modification est possible uniquement si aucune période couverte ne possède déjà de bulletin ou de protection.'}>
    <div className="fiche-ponctuel-form">
      <p><strong>{nom}</strong><br />Du {element.start_date || '—'}{element.end_date ? ` au ${element.end_date}` : ' · sans date de fin'}</p>
      {arreter ? <label>Arrêter à partir du mois<input type="month" value={moisArret} onChange={e => setMoisArret(e.target.value)} /></label> : desactiver ? <p>La règle sera désactivée, mais conservée dans l’historique. Aucun bulletin ne sera supprimé.</p> : <label>{pret ? 'Mensualité' : pourcentage ? 'Pourcentage du salaire de base' : 'Montant'}<input type="number" min="0" step="any" value={montant} onChange={e => setMontant(e.target.value)} /></label>}
      {pret && <small>Le capital et le solde enregistré ne sont pas modifiés. Arrêter une retenue ne signifie pas que le prêt est remboursé ou annulé.</small>}
      <small>{arreter ? 'Les paies chevauchant la date d’arrêt nécessiteront une vérification. Pour un nouveau montant, créez ensuite une nouvelle règle à partir de ce mois.' : 'Si la règle couvre une période déjà protégée, arrêtez-la pour un mois futur sans effacer l’historique.'}</small>
      {erreur && <p role="alert">{erreur}</p>}
      <div className="fiche-ponctuel-actions"><button type="button" onClick={onClose} disabled={enCours}>Annuler</button><button type="button" onClick={confirmer} disabled={enCours || incertain || (!desactiver && !arreter && (!Number.isFinite(Number(montant)) || Number(montant) <= 0)) || (arreter && !/^\d{4}-\d{2}$/.test(moisArret))}>{enCours ? 'Enregistrement…' : arreter ? 'Confirmer l’arrêt' : desactiver ? 'Confirmer la désactivation' : 'Enregistrer le montant'}</button></div>
    </div>
  </PaieDrawer>
}
