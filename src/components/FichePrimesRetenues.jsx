import { useEffect, useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { supabase } from '../lib/supabase'
import './FichePrimesRetenues.css'
import ModificationPonctuelleFiche from './ModificationPonctuelleFiche'
import ModificationRecurrenteFiche from './ModificationRecurrenteFiche'

// Suggestions descriptives uniquement : elles ne créent aucune règle de paie.
export const EXEMPLES_PRIMES = [
  'Indemnité de transport', 'Indemnité de logement', 'Prime de panier / Indemnité repas',
  "Prime d’ancienneté", 'Prime de responsabilité', 'Prime de technicité', 'Prime de risque',
  'Prime de pénibilité / salissure', 'Prime de performance', "Prime d’objectif", "Prime d’assiduité",
  'Prime de rendement', '13ème mois', "Prime de fin d’année", 'Prime de vacances',
  'Prime de mariage', 'Prime de naissance', 'Prime de rentrée scolaire',
  'Indemnité de représentation', 'Indemnité téléphone', 'Indemnité carburant',
  'Indemnité vestimentaire', 'Indemnité télétravail',
]
// Le texte reste une mention RH, distincte des éléments réellement enregistrés.
export function ChoixTypesPrimes({ enterpriseId, valeur, onChange, disabled }) {
  const [etat, setEtat] = useState({ chargement: true, types: [], erreur: false })
  useEffect(() => {
    let actif = true
    if (!enterpriseId) return () => { actif = false }
    supabase.from('allowance_types').select('id, name').eq('enterprise_id', enterpriseId).eq('is_active', true).order('display_order').then(({ data, error }) => {
      if (actif) setEtat({ chargement: false, types: error ? [] : data || [], erreur: Boolean(error) })
    }, () => { if (actif) setEtat({ chargement: false, types: [], erreur: true }) })
    return () => { actif = false }
  }, [enterpriseId])
  const valeurs = valeur.split(';').map(v => v.trim()).filter(Boolean)
  function choisir(nom, coche) {
    if (coche) onChange(valeur.trim() ? `${valeur.replace(/\s+$/, '')}; ${nom}` : nom)
    else onChange(valeur.split(';').filter(v => v.trim() !== nom).join(';').trim())
  }
  const suggestions = [...EXEMPLES_PRIMES]
  for (const t of etat.types) {
    if (t.name && !suggestions.some(nom => nom.toLocaleLowerCase('fr') === t.name.toLocaleLowerCase('fr'))) suggestions.push(t.name)
  }
  return <div className="fiche-primes-choix">
    <details className="fiche-primes-mention-details">
      <summary>Mention ou précision complémentaire</summary>
      <label htmlFor="fiche-primes-mention">Primes et avantages</label>
      <input id="fiche-primes-mention" type="text" disabled={disabled} value={valeur} onChange={e => onChange(e.target.value)} placeholder="Ex. transport ; logement" />
      <div className="fiche-primes-types" role="group" aria-label="Exemples de primes et avantages">
        {suggestions.map(nom => <label key={nom} className="fiche-primes-puce"><input type="checkbox" disabled={disabled} checked={valeurs.includes(nom)} onChange={e => choisir(nom, e.target.checked)} /><span>{nom}</span></label>)}
      </div>
      {etat.erreur && <small role="status">Les types propres à l’entreprise sont indisponibles ; les exemples restent proposés.</small>}
      <small>Cette mention ne crée pas de prime en paie. Pour définir son montant, utilisez « Gérer les primes et retenues ».</small>
    </details>
    {!valeur.trim() ? null : <small>Mention : {valeur}</small>}
  </div>
}

const dateFr = valeur => valeur ? valeur.split('-').reverse().join('/') : 'sans date de fin'
const argent = (n, devise) => `${Number(n || 0).toLocaleString('fr-FR')} ${devise || ''}`.trim()
function moisActuel() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
function periode(mois) { const [a, m] = mois.split('-').map(Number); return { debut: `${mois}-01`, fin: `${mois}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}` } }

export function ResumePrimesRetenues({ enterpriseId, employeeId, revision, moisInitial = '', modifiable = false, onChanged }) {
  const [action, setAction] = useState(null)
  const [recurrente, setRecurrente] = useState(null)
  const [mois, setMois] = useState(() => moisInitial || moisActuel())
  const [etat, setEtat] = useState({ cle: '', erreur: false, primes: [], retenues: [], ponctuels: [], devise: '' })
  const cle = `${enterpriseId}-${employeeId}-${mois}-${revision}`
  useEffect(() => {
    let actif = true
    const { debut, fin } = periode(mois)
    const base = (table, selection = '*') => supabase.from(table).select(selection).eq('enterprise_id', enterpriseId).eq('employee_id', employeeId)
    Promise.all([
      base('employee_allowances', '*, allowance_types(name)').eq('is_active', true).order('start_date', { ascending: false }),
      base('employee_deductions', '*, deduction_types(name)').order('start_date', { ascending: false }),
      base('payroll_bonuses').lte('period_start', fin).gte('period_end', debut).order('period_start', { ascending: false }),
      base('payroll_deductions').lte('period_start', fin).gte('period_end', debut).order('period_start', { ascending: false }),
      supabase.from('enterprises').select('currency').eq('id', enterpriseId).single(),
    ]).then(([primes, retenues, bonus, deductions, entreprise]) => {
      if (!actif) return
      if ([primes, retenues, bonus, deductions, entreprise].some(r => r.error || !r.data)) { setEtat({ cle, erreur: true, primes: [], retenues: [], ponctuels: [], devise: '' }); return }
      setEtat({ cle, devise: entreprise.data.currency || '', erreur: false, primes: primes.data || [], retenues: retenues.data || [], ponctuels: [...(bonus.data || []).map(x => ({ ...x, nature: 'Prime' })), ...(deductions.data || []).map(x => ({ ...x, nature: 'Retenue' }))] })
    }).catch(() => { if (actif) setEtat({ cle, erreur: true, primes: [], retenues: [], ponctuels: [], devise: '' }) })
    return () => { actif = false }
  }, [enterpriseId, employeeId, mois, revision, cle])
  return <section className="fiche-primes-resume" aria-label="Primes et retenues enregistrées">
    <div className="fiche-primes-titre"><ClipboardList size={19} /><h3>Éléments enregistrés</h3></div>
    {etat.cle !== cle ? <p role="status">Chargement des éléments de paie…</p> : etat.erreur ? <p role="alert">Impossible de lire les éléments de paie. Réessayez en rouvrant la fiche.</p> : <>
      <p>Les règles récurrentes sont affichées avec leurs dates, même lorsqu’elles ne concernent pas le mois choisi. Les bulletins déjà établis ne sont pas modifiés ici.</p>
      <h4>Primes récurrentes</h4>
      {etat.primes.length ? etat.primes.map(p => <div className="fiche-primes-ligne" key={p.id}><span><b>{p.custom_name || p.allowance_types?.name || 'Prime'}</b> · {p.calculation_type === 'percentage' ? `${p.percentage} % du salaire de base` : argent(p.amount, etat.devise)}</span><small>Du {dateFr(p.start_date)}{p.end_date ? ` au ${dateFr(p.end_date)}` : ' · sans date de fin'}</small>{modifiable && <div className="fiche-ponctuel-actions"><button type="button" onClick={() => setRecurrente({ element: p, nature: 'prime', action: 'modifier' })} aria-label={`Modifier la prime ${p.custom_name || p.allowance_types?.name || ''}`}>Modifier</button><button type="button" onClick={() => setRecurrente({ element: p, nature: 'prime', action: 'arreter' })} aria-label={`Arrêter la prime ${p.custom_name || p.allowance_types?.name || ''}`}>Arrêter</button><button type="button" onClick={() => setRecurrente({ element: p, nature: 'prime', action: 'desactiver' })} aria-label={`Désactiver la prime ${p.custom_name || p.allowance_types?.name || ''}`}>Désactiver</button></div>}</div>) : <p className="fiche-primes-vide">Aucune prime récurrente enregistrée.</p>}
      <h4>Retenues récurrentes et prêts</h4>
      {etat.retenues.length ? etat.retenues.map(r => <div className="fiche-primes-ligne" key={r.id}><span><b>{r.name || r.deduction_types?.name || 'Retenue'}</b> · {argent(r.monthly_amount, etat.devise)} / mois</span><small>{({ active: 'Active', paused: 'En pause', completed: 'Soldée', cancelled: 'Annulée' })[r.status] || 'Statut non renseigné'} · du {dateFr(r.start_date)}{r.end_date ? ` au ${dateFr(r.end_date)}` : ' · sans date de fin'}</small>{r.calculation_type === 'remaining' && <><small>Solde enregistré : {r.remaining_balance == null ? 'non renseigné' : argent(r.remaining_balance, etat.devise)}</small><small>Le calcul ne change pas le solde. La retenue est enregistrée à l’établissement ; le paiement est suivi séparément.</small></>}{modifiable && r.is_active === true && <div className="fiche-ponctuel-actions"><button type="button" onClick={() => setRecurrente({ element: r, nature: 'retenue', action: 'modifier' })} aria-label={`Modifier la retenue ${r.name || ''}`}>Modifier</button><button type="button" onClick={() => setRecurrente({ element: r, nature: 'retenue', action: 'arreter' })} aria-label={`Arrêter la retenue ${r.name || ''}`}>Arrêter</button>{r.calculation_type !== 'remaining' && <button type="button" onClick={() => setRecurrente({ element: r, nature: 'retenue', action: 'desactiver' })} aria-label={`Désactiver la retenue ${r.name || ''}`}>Désactiver</button>}</div>}</div>) : <p className="fiche-primes-vide">Aucune retenue récurrente enregistrée.</p>}
      <div className="fiche-primes-mois"><h4>Éléments ponctuels</h4><label>Mois <input type="month" value={mois} onChange={e => { if (e.target.value) setMois(e.target.value) }} /></label></div>
      <small>Éléments dont la période touche ce mois ; la paie retient ceux correspondant exactement à sa période.</small>
      {etat.ponctuels.length ? etat.ponctuels.map(p => <div className="fiche-primes-ligne" key={`${p.nature}-${p.id}`}><span><b>{p.name || p.nature}</b> · {p.nature} · {argent(p.amount, etat.devise)}</span><small>Du {dateFr(p.period_start)} au {dateFr(p.period_end)}</small>{modifiable && <div className="fiche-ponctuel-actions"><button type="button" onClick={() => setAction({ element: p, action: 'modifier' })} aria-label={`Modifier ${p.name || p.nature}`}>Modifier</button><button type="button" onClick={() => setAction({ element: p, action: 'supprimer' })} aria-label={`Supprimer ${p.name || p.nature}`}>Supprimer</button></div>}</div>) : <p className="fiche-primes-vide">Aucun élément ponctuel pour ce mois.</p>}
      {recurrente && <ModificationRecurrenteFiche {...recurrente} enterpriseId={enterpriseId} employeeId={employeeId} onClose={() => setRecurrente(null)} onSaved={onChanged} />}
      {action && <ModificationPonctuelleFiche {...action} enterpriseId={enterpriseId} employeeId={employeeId} onClose={() => setAction(null)} onSaved={onChanged} />}
    </>}
  </section>
}
