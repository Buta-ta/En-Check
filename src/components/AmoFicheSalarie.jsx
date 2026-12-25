import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { enregistrerAmo } from '../services/simulateurPaieService'
import { partager } from '../utils/couvertureAmoEmployeur'
import DrapeauPays from './paie/DrapeauPays'
import './AmoFiche.css'

const vide = { organisme: '', police_reference: '', date_effet: '', part_employeur_pct: '80', nb_ayants_droit: '0', prime_annuelle: '' }
export default function AmoFicheSalarie({ employeeId, canEdit }) {
  const [form, setForm] = useState(vide)
  const [lecture, setLecture] = useState(true)
  const [existe, setExiste] = useState(false)
  const [erreur, setErreur] = useState('')
  const [erreurLecture, setErreurLecture] = useState(false)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [historique, setHistorique] = useState([])
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let actif = true
    setLecture(true); setErreur(''); setErreurLecture(false); setForm(vide); setExiste(false)
    setHistorique([])
    Promise.all([
      supabase.from('employee_amo').select('organisme, police_reference, date_effet, part_employeur_pct, nb_ayants_droit, prime_annuelle').eq('employee_id', employeeId).maybeSingle(),
      supabase.from('employee_amo_versions').select('*').eq('employee_id', employeeId).order('cree_le', { ascending: false }).order('id', { ascending: false }),
    ]).then(([fiche, versions]) => {
      if (!actif) return
      if (fiche.error) throw fiche.error
      if (versions.error) throw versions.error
      setHistorique(versions.data || [])
      setExiste(Boolean(fiche.data))
      if (fiche.data) setForm(Object.fromEntries(Object.keys(vide).map(k => [k, fiche.data[k] == null ? '' : String(fiche.data[k])])))
    }).catch(e => { if (actif) { setErreurLecture(true); setErreur(`Lecture impossible : ${e.message}`) } })
      .finally(() => { if (actif) setLecture(false) })
    return () => { actif = false }
  }, [employeeId, revision])
  const part = form.prime_annuelle !== '' ? partager(Number(form.prime_annuelle), Number(form.part_employeur_pct)) : null
  const fields = [
    ['organisme', 'Assureur', 'text', 'Ex. : NSIA'],
    ['police_reference', 'Référence de police', 'text', 'Ex. : POL-2025-001'],
    ['date_effet', 'Date d’effet', 'date', 'Ex. : 15/01/2025'],
    ['part_employeur_pct', 'Part employeur (%)', 'number', 'Ex. : 80'],
    ['nb_ayants_droit', 'Ayants droit', 'number', 'Ex. : 2'],
    ['prime_annuelle', 'Prime annuelle réelle (FCFA)', 'number', 'Ex. : 16000'],
  ]
  async function enregistrer() {
    setSaving(true); setErreur(''); setMessage('')
    try {
      if (!form.date_effet) throw new Error('La date d’effet est obligatoire pour enregistrer une version.')
      const n = Number(form.nb_ayants_droit)
      if (!Number.isInteger(n) || n < 0 || n > 4) throw new Error('Le nombre d’ayants droit doit être un entier entre 0 et 4.')
      await enregistrerAmo(employeeId, form)
      setExiste(true); setMessage('Version enregistrée. Les bulletins déjà établis restent inchangés.'); setRevision(n => n + 1)
    } catch (e) { setErreur(e.message) } finally { setSaving(false) }
  }
  const moisActuel = new Date().toISOString().slice(0, 7)
  const courante = historique.filter(v => (v.date_effet || v.observe_le || '').slice(0, 7) <= moisActuel)
    .sort((a, b) => (b.date_effet || b.observe_le).slice(0, 7).localeCompare((a.date_effet || a.observe_le).slice(0, 7)) || Number(b.id) - Number(a.id))[0]
  return <section className="amo-fiche" aria-label="Couverture AMO du salarié">
    <div className="amo-fiche-drapeau"><DrapeauPays code="BJ" largeur={30} /><span>BÉNIN · FICHE PAYS</span></div><div className="amo-fiche-contenu">
      <h3>Assurance maladie · AMO</h3>
      <p>Les données enregistrées sont utilisées par la paie et l’état AMO. Une couverture non renseignée n’est pas une preuve d’absence de couverture.</p>
      <p className="amo-fiche-alerte">Chaque modification crée une version datée. Les changements antérieurs à la mise en place de l’historique ne peuvent pas être reconstitués automatiquement.</p>
      {lecture ? <p role="status">Lecture de la couverture…</p> : <>
        {!existe && !erreur && <p>Aucune couverture enregistrée.</p>}
        <h4>Couverture applicable ce mois</h4>
        {courante ? <p>{courante.organisme || 'Assureur non renseigné'} · police {courante.police_reference || 'non renseignée'} · prime {courante.prime_annuelle == null ? 'inconnue' : `${Number(courante.prime_annuelle).toLocaleString('fr-FR')} F / an`} · effet {courante.date_effet || 'non daté (observation initiale)'}</p> : <p>Couverture applicable non établie pour ce mois.</p>}
        <h4>Dernière saisie / nouvelle version</h4>
        <div className="amo-fiche-grille">{fields.map(([key, label, type, exemple]) => <label key={key}><span>{label}</span><input type={type} value={form[key]} placeholder={type === 'date' ? undefined : exemple} aria-describedby={`amo-exemple-${key}`} disabled={!canEdit || saving || erreurLecture} min={type === 'number' ? 0 : undefined} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} onChange={e => setForm(v => ({ ...v, [key]: e.target.value }))} /><small id={`amo-exemple-${key}`}>{exemple}</small></label>)}</div>
        <p>{part ? `Part salarié indicative : ${part.part_salariale.toLocaleString('fr-FR')} F / mois · part employeur : ${part.part_employeur.toLocaleString('fr-FR')} F / mois.` : 'Prime réelle non renseignée : aucun montant n’est supposé.'}</p>
        {canEdit && <button type="button" className="amo-fiche-enregistrer" disabled={saving || erreurLecture} onClick={enregistrer}>{saving ? 'Enregistrement…' : 'Enregistrer la couverture'}</button>}
      </>}
      {!lecture && !erreurLecture && <div><h4>Historique des versions</h4>
        {historique.length ? <ol className="amo-fiche-historique">{historique.map(v => <li key={v.id}>{v.date_effet || 'Effet inconnu'} · {v.organisme || 'Assureur non renseigné'} · police {v.police_reference || 'non renseignée'} · {v.prime_annuelle == null ? 'prime inconnue' : `${Number(v.prime_annuelle).toLocaleString('fr-FR')} F / an`} · employeur {v.part_employeur_pct} % {v.observation_initiale && '· observation initiale, historique antérieur inconnu'}</li>)}</ol> : <p>Aucune version enregistrée ; cela ne prouve pas l’absence de couverture.</p>}
      </div>}
      {erreur && <p role="alert">{erreur}</p>}{message && <p role="status">{message}</p>}
    </div>
  </section>
}
