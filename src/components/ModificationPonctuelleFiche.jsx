import { useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import PaieDrawer from './PaieDrawer'
import './FichePrimesRetenues.css'

export default function ModificationPonctuelleFiche({ element, action, enterpriseId, employeeId, onClose, onSaved }) {
  const [nom, setNom] = useState(element.name || '')
  const [montant, setMontant] = useState(String(element.amount ?? ''))
  const [motif, setMotif] = useState(element.reason || '')
  const [enCours, setEnCours] = useState(false)
  const [incertain, setIncertain] = useState(false)
  const [erreur, setErreur] = useState('')
  const verrou = useRef(false)
  const suppression = action === 'supprimer'
  const confirmer = async () => {
    const valeur = Number(montant)
    if (verrou.current || incertain || (!suppression && (!nom.trim() || !Number.isFinite(valeur) || valeur <= 0))) return
    verrou.current = true; setEnCours(true); setErreur('')
    const { nature, ...observe } = element
    try {
      const { data, error } = await supabase.rpc('encheck_paie_element_ponctuel_modifier', {
        p_entreprise: enterpriseId, p_employee: employeeId,
        p_nature: nature === 'Prime' ? 'prime' : 'retenue', p_action: action,
        p_observe: observe, p_nom: suppression ? null : nom.trim(), p_montant: suppression ? null : valeur,
        p_motif: suppression ? null : motif.trim() || null,
      })
      if (error) {
        // Une erreur PostgreSQL confirmée est distincte d'une réponse réseau perdue.
        if (error.code && !String(error.code).startsWith('PGRST') && /^[0-9A-Z]{5}$/.test(error.code)) {
          setErreur(error.message || 'Modification refusée. Relisez la fiche.')
          return
        }
        throw error
      }
      if (data?.enregistre !== true || data.id !== element.id || data.action !== action) throw new Error('Réponse incomplète')
      try { await onSaved?.() } catch { setErreur('Opération enregistrée, mais la liste n’a pas pu être actualisée.'); setIncertain(true); return }
      onClose()
    } catch {
      setIncertain(true)
      setErreur('Opération non confirmée. Fermez puis relisez la fiche avant de recommencer.')
    } finally { verrou.current = false; setEnCours(false) }
  }
  return <PaieDrawer className="fiche-paie-drawer" title={suppression ? 'Supprimer cet élément ponctuel' : 'Modifier cet élément ponctuel'} onClose={onClose} busy={enCours} help="La période et le salarié restent inchangés. Un bulletin ou une protection existante bloque cette opération.">
    <div className="fiche-ponctuel-form">
      <p><strong>{element.nature} · {element.name}</strong><br />Période : {element.period_start} au {element.period_end}</p>
      {suppression ? <p>Confirmez la suppression de cet élément ponctuel. L’opération est enregistrée dans le journal ; aucun bulletin n’est supprimé.</p> : <>
        <label>Libellé<input value={nom} maxLength={200} onChange={e => setNom(e.target.value)} /></label>
        <label>Montant<input type="number" min="0" step="any" value={montant} onChange={e => setMontant(e.target.value)} /></label>
        <label>Motif ou précision<textarea value={motif} maxLength={1000} onChange={e => setMotif(e.target.value)} /></label>
        <small>La classification et les autres caractéristiques restent inchangées.</small>
      </>}
      {erreur && <p role="alert">{erreur}</p>}
      <div className="fiche-ponctuel-actions"><button type="button" onClick={onClose} disabled={enCours}>Annuler</button><button type="button" onClick={confirmer} disabled={enCours || incertain || (!suppression && (!nom.trim() || !Number.isFinite(Number(montant)) || Number(montant) <= 0))}>{enCours ? 'Enregistrement…' : suppression ? 'Confirmer la suppression' : 'Enregistrer la modification'}</button></div>
    </div>
  </PaieDrawer>
}
