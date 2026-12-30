import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Clock3, Wallet, Landmark, Info } from 'lucide-react'
import './FichePrimesRetenues.css'

const champs = ['transport_allowance', 'housing_allowance', 'fixed_bonus', 'fixed_deduction', 'contract_hours_per_month', 'contract_days_per_month', 'min_guaranteed_hours', 'overtime_eligible', 'payment_method', 'payment_frequency', 'preferred_payment_day', 'bank_name', 'bank_account', 'iban', 'bic_swift', 'mobile_money_provider', 'mobile_money_number']
const champsCopiables = ['transport_allowance', 'housing_allowance', 'fixed_bonus', 'fixed_deduction', 'contract_hours_per_month', 'contract_days_per_month', 'min_guaranteed_hours', 'overtime_eligible']
const numeriques = new Set(['transport_allowance', 'housing_allowance', 'fixed_bonus', 'fixed_deduction', 'contract_hours_per_month', 'contract_days_per_month', 'min_guaranteed_hours', 'preferred_payment_day'])
const libelles = {
  transport_allowance: 'Prime transport historique', housing_allowance: 'Prime logement historique', fixed_bonus: 'Prime fixe historique', fixed_deduction: 'Retenue fixe historique',
  contract_hours_per_month: 'Heures contractuelles par mois', contract_days_per_month: 'Jours contractuels par mois', min_guaranteed_hours: 'Minimum garanti en heures',
  payment_frequency: 'Fréquence de paiement', preferred_payment_day: 'Jour de paiement', bank_name: 'Banque', bank_account: 'Numéro de compte', iban: 'IBAN', bic_swift: 'BIC / SWIFT', mobile_money_provider: 'Opérateur Mobile Money', mobile_money_number: 'Numéro Mobile Money',
}
function valeurEditee(profil) { return Object.fromEntries(champs.map(k => [k, profil[k] ?? (k === 'overtime_eligible' ? false : '')])) }

const ReglagesPaieFiche = forwardRef(function ReglagesPaieFiche({ enterpriseId, employeeId, modeSalaire, frequenceHistorique, jourHistorique, modifiable, verrouille = false, onSaved }, ref) {
  const [version, setVersion] = useState(0)
  const [lecture, setLecture] = useState({ cle: '', statut: 'chargement' })
  const [form, setForm] = useState({})
  const [enCours, setEnCours] = useState(false)
  const [message, setMessage] = useState('')
  const [modifies, setModifies] = useState([])
  const [copie, setCopie] = useState({ ouvert: false, statut: '', profils: [], source: '' })
  const requeteCopie = useRef(0)
  useEffect(() => { setCopie({ ouvert: false, statut: '', profils: [], source: '' }); return () => { requeteCopie.current += 1 } }, [enterpriseId, employeeId])
  const cle = `${enterpriseId}:${employeeId}:${version}`
  useEffect(() => {
    let actif = true
    supabase.from('employee_payroll_profiles').select(`id, is_active, ${champs.join(', ')}`).eq('enterprise_id', enterpriseId).eq('employee_id', employeeId).maybeSingle()
      .then(({ data, error }) => {
        if (!actif) return
        if (error) { setLecture({ cle, statut: 'erreur' }); return }
        setLecture({ cle, statut: data ? (data.is_active === true ? 'ok' : 'inactif') : 'absent', profil: data })
        setForm(valeurEditee(data || {})); setModifies([])
      }, () => { if (actif) setLecture({ cle, statut: 'erreur' }) })
    return () => { actif = false }
  }, [enterpriseId, employeeId, cle])
  const statut = lecture.cle === cle ? lecture.statut : 'chargement'
  const changer = (nom, valeur) => { setForm(f => ({ ...f, [nom]: valeur })); setModifies(m => m.includes(nom) ? m : [...m, nom]); setMessage('') }
  const ouvrirCopie = async () => {
    const requete = ++requeteCopie.current
    setCopie({ ouvert: true, statut: 'chargement', profils: [], source: '' })
    try {
      const { data, error } = await supabase.from('employee_payroll_profiles')
        .select(`employee_id, ${champsCopiables.join(', ')}, employees (first_name, last_name, matricule, is_active)`)
        .eq('enterprise_id', enterpriseId).eq('is_active', true)
      if (error || !Array.isArray(data)) throw error || new Error('Lecture impossible')
      if (requete !== requeteCopie.current) return
      setCopie({ ouvert: true, statut: 'ok', profils: data.filter(p => p.employee_id !== employeeId && p.employees?.is_active === true), source: '' })
    } catch {
      if (requete !== requeteCopie.current) return
      setCopie({ ouvert: true, statut: 'erreur', profils: [], source: '' })
    }
  }
  const appliquerCopie = () => {
    const source = copie.profils.find(p => p.employee_id === copie.source)
    if (!source) return
    // La rémunération, les coordonnées et les règles individuelles ne sont
    // jamais copiées. Une éligibilité inconnue ne devient pas un oui/non.
    const champsLus = champsCopiables.filter(k => Object.hasOwn(source, k) && (k !== 'overtime_eligible' || typeof source[k] === 'boolean'))
    setForm(avant => ({ ...avant, ...Object.fromEntries(champsLus.map(k => [k, source[k] ?? ''])) }))
    setModifies(avant => [...new Set([...avant, ...champsLus])])
    setCopie({ ouvert: false, statut: '', profils: [], source: '' })
    setMessage('Réglages copiés dans le formulaire : vérifiez-les puis enregistrez. La rémunération, les paiements et les règles individuelles restent inchangés.')
  }
  const preparer = () => {
    if (!modifies.length) return { changements: {} }
    if (!modifiable || !['ok', 'absent'].includes(statut)) return { erreur: 'Les réglages de paie ne sont pas disponibles. Relisez-les avant d’enregistrer.' }
    const changements = {}
    for (const nom of modifies) {
      const brut = form[nom]
      const valeur = nom === 'overtime_eligible' ? Boolean(brut) : brut === '' ? null : numeriques.has(nom) ? Number(brut) : brut
      if (numeriques.has(nom) && valeur !== null && (!Number.isFinite(valeur) || valeur < 0 || (nom === 'preferred_payment_day' && (!Number.isInteger(valeur) || valeur < 1 || valeur > 31)))) return { erreur: 'Vérifiez les montants, durées et le jour de paiement.' }
      const avant = lecture.profil?.[nom] ?? null
      if (numeriques.has(nom) && avant !== null && Number(avant) === valeur) continue
      if (valeur !== avant) changements[nom] = valeur
    }
    return { changements }
  }
  const valider = () => {
    const resultat = preparer()
    if (resultat.erreur) { setMessage(resultat.erreur); return false }
    return true
  }
  const sauvegarder = async () => {
    const { changements, erreur } = preparer()
    if (erreur || enCours) { if (erreur) setMessage(erreur); return false }
    if (!Object.keys(changements).length) return true
    setEnCours(true); setMessage('')
    try {
      if (statut === 'absent') {
        // Lire la fiche enregistrée, jamais le brouillon ou un taux converti.
        const personne = await supabase.from('employees').select('id, salary_type, salaire_base, hourly_rate, daily_rate').eq('id', employeeId).eq('enterprise_id', enterpriseId).maybeSingle()
        if (personne.error || !personne.data) throw new Error('lecture')
        const employe = personne.data
        const source = { monthly: 'salaire_base', hourly: 'hourly_rate', daily: 'daily_rate' }[employe.salary_type]
        if (!source || employe[source] == null || !Number.isFinite(Number(employe[source])) || Number(employe[source]) <= 0) { setMessage('Enregistrez d’abord le mode et le montant de rémunération dans la fiche.'); return false }
        const payload = { enterprise_id: enterpriseId, employee_id: employeeId, is_active: true, salary_type: employe.salary_type, base_salary: employe.salaire_base, hourly_rate: employe.hourly_rate, daily_rate: employe.daily_rate, overtime_eligible: null, payment_frequency: null, preferred_payment_day: null, ...changements }
        const { data, error } = await supabase.from('employee_payroll_profiles').insert(payload).select('id').maybeSingle()
        if (error || !data) throw error || new Error('création non confirmée')
      } else {
        let requete = supabase.from('employee_payroll_profiles').update(changements).eq('id', lecture.profil.id).eq('enterprise_id', enterpriseId).eq('employee_id', employeeId).eq('is_active', true)
        // Ne jamais écraser une modification concurrente des champs édités.
        for (const nom of Object.keys(changements)) {
          const avant = lecture.profil[nom]
          requete = avant == null ? requete.is(nom, null) : requete.eq(nom, avant)
        }
        const { data, error } = await requete.select('id').maybeSingle()
        if (error) throw error
        if (!data) { setMessage('Le profil a changé ou n’est plus accessible. Relisez avant de modifier.'); return false }
      }
      setMessage('Réglages enregistrés. Aucun paiement n’a été effectué.')
      setVersion(n => n + 1)
      try { await onSaved?.() } catch { setMessage('Réglages enregistrés, mais l’actualisation a échoué. Relisez la paie.') }
      return true
    } catch { setMessage('Enregistrement non confirmé. Relisez les réglages avant de réessayer.'); return false }
    finally { setEnCours(false) }
  }
  useImperativeHandle(ref, () => ({ valider, sauvegarder }))
  const champ = nom => <label key={nom}>{libelles[nom]}<input type={numeriques.has(nom) ? 'number' : 'text'} min={numeriques.has(nom) ? '0' : undefined} max={nom === 'preferred_payment_day' ? '31' : undefined} step={nom === 'preferred_payment_day' ? '1' : 'any'} value={form[nom] ?? ''} disabled={!modifiable || enCours || verrouille} onChange={e => changer(nom, e.target.value)} /></label>
  return <section className="fiche-profil-paie" aria-label="Réglages de paie">
    {statut === 'chargement' && <p role="status">Lecture des réglages…</p>}
    {statut === 'erreur' && <p role="alert">Lecture impossible. <button type="button" onClick={() => setVersion(n => n + 1)}>Réessayer</button></p>}
    {statut === 'inactif' && <p className="fiche-profil-note" role="status">Un profil de paie inactif existe déjà pour cette personne. Vérifiez-le dans Paie avant de créer ou réactiver des réglages ; aucune donnée n’a été modifiée.</p>}
    {['ok', 'absent'].includes(statut) && <>
      {statut === 'absent' && <p className="fiche-profil-note"><Info size={17} /> Les réglages seront enregistrés pour cette personne avec la rémunération déjà sauvegardée dans sa fiche.</p>}
      {modifiable && <section className="fiche-profil-carte">
        <button type="button" className="ch-btn-contour" disabled={enCours || verrouille} onClick={ouvrirCopie}>Copier des réglages d’un autre salarié</button>
        {copie.ouvert && <div>
          <p>Copie les montants historiques et les réglages de temps uniquement. Les champs copiés remplacent le brouillon ; vérifiez-les avant d’enregistrer.</p>
          {copie.statut === 'chargement' && <p role="status">Lecture des profils…</p>}
          {copie.statut === 'erreur' && <p role="alert">Impossible de lire les profils. Fermez puis réessayez.</p>}
          {copie.statut === 'ok' && <><label>Salarié source<select disabled={enCours || verrouille} value={copie.source} onChange={e => setCopie(v => ({ ...v, source: e.target.value }))}><option value="">Choisir un salarié</option>{copie.profils.map(p => <option key={p.employee_id} value={p.employee_id}>{p.employees.first_name} {p.employees.last_name} {p.employees.matricule ? `· ${p.employees.matricule}` : ''}</option>)}</select></label>{copie.profils.length === 0 && <p>Aucun autre profil actif accessible.</p>}<button type="button" disabled={!copie.source || enCours || verrouille} onClick={appliquerCopie}>Copier dans le formulaire</button></>}
          <button type="button" onClick={() => { requeteCopie.current += 1; setCopie({ ouvert: false, statut: '', profils: [], source: '' }) }}>Annuler</button>
        </div>}
      </section>}
      <section className="fiche-profil-carte">
        <h3><Clock3 size={19} /> Temps et heures supplémentaires</h3>
        <p>Ces réglages complètent la rémunération indiquée ci-dessus.</p>
        <div className="fiche-profil-grille">
          {modeSalaire === 'hourly' && ['contract_hours_per_month', 'min_guaranteed_hours'].map(champ)}
          {modeSalaire === 'daily' && champ('contract_days_per_month')}
        </div>
        <label className="fiche-profil-interrupteur"><span><strong>Éligibilité aux heures supplémentaires</strong><small>Si des heures supplémentaires sont constatées alors que ce réglage est désactivé, la paie demande une vérification.</small></span><input type="checkbox" role="switch" checked={Boolean(form.overtime_eligible)} disabled={!modifiable || enCours || verrouille} onChange={e => changer('overtime_eligible', e.target.checked)} /><span className="fiche-profil-curseur" aria-hidden="true" /></label>
        {lecture.profil?.overtime_eligible == null && !modifies.includes('overtime_eligible') && <small>Choix non renseigné : vérifiez avant la paie. {modifiable && <button type="button" onClick={() => changer('overtime_eligible', false)}>Indiquer non éligible</button>}</small>}
      </section>
      <section className="fiche-profil-carte">
        <h3><Wallet size={19} /> Paiement</h3><p>Choisissez comment régler cette personne.</p>
        {frequenceHistorique && frequenceHistorique !== (lecture.profil?.payment_frequency || '') && <p role="status" className="fiche-profil-note">Ancienne fréquence de la fiche : {({ monthly: 'mensuelle', biweekly: 'bimensuelle', weekly: 'hebdomadaire' })[frequenceHistorique] || frequenceHistorique}. Vérifiez la fréquence utilisée par Paie ; aucune copie automatique n’a été faite.</p>}
        {jourHistorique && Number(jourHistorique) !== Number(lecture.profil?.preferred_payment_day) && <p role="status" className="fiche-profil-note">Ancien jour de paiement de la fiche : {jourHistorique}. Vérifiez le jour utilisé par Paie ; il n’a pas été modifié automatiquement.</p>}
        <div className="fiche-profil-grille">
          <label>Mode de paiement<select value={form.payment_method || ''} disabled={!modifiable || enCours || verrouille} onChange={e => changer('payment_method', e.target.value)}><option value="">À renseigner</option><option value="virement_bancaire">Virement bancaire</option><option value="mobile_money">Mobile Money</option><option value="especes">Espèces</option><option value="cheque">Chèque</option></select></label>
          <label>Fréquence de paiement<select value={form.payment_frequency || ''} disabled={!modifiable || enCours || verrouille} onChange={e => changer('payment_frequency', e.target.value)}><option value="">À renseigner</option><option value="monthly">Mensuelle</option><option value="biweekly">Bimensuelle — sens à préciser</option><option value="weekly">Hebdomadaire</option></select></label>
          {champ('preferred_payment_day')}
          {form.payment_method === 'virement_bancaire' && ['bank_name', 'bank_account', 'iban', 'bic_swift'].map(champ)}
          {form.payment_method === 'mobile_money' && ['mobile_money_provider', 'mobile_money_number'].map(champ)}
        </div><small>La fréquence indique le rythme prévu du règlement, distinct du salaire mensuel, horaire ou journalier. « Bimensuelle » est une ancienne valeur ambiguë : précisez le rythme convenu hors de cette fiche. Aucun paiement n’est effectué ici.</small>
      </section>
      <details className="fiche-profil-carte fiche-profil-historique"><summary><Landmark size={18} /> Montants historiques du profil</summary>
        <p>Ces montants s’ajoutent aux primes et retenues enregistrées séparément. Vérifiez les doublons avant modification.</p>
        <div className="fiche-profil-grille">{['transport_allowance', 'housing_allowance', 'fixed_bonus', 'fixed_deduction'].map(champ)}</div>
      </details>
      <div className="fiche-profil-actions"><small>Les bulletins déjà enregistrés restent inchangés.</small></div>
    </>}
    {message && <p className="fiche-profil-note" role="status">{message}</p>}
  </section>
})

export default ReglagesPaieFiche
