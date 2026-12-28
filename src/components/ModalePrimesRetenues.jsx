import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import PayrollService from '../services/payrollService'
import PaieDrawer from './PaieDrawer'
import { AllowanceModal, DeductionModal, LoanModal, BonusModal, PeriodDeductionModal } from './BulletinModales'
import './ModalePrimesRetenues.css'

// Les formulaires et leurs tables restent ceux de Paie. Le sélecteur conserve
// la période et la personne lorsque l'on revient d'un formulaire.
export default function ModalePrimesRetenues({ enterpriseId, employees, initialEmployeeId = '', initialPeriodStart = '', initialPeriodEnd = '', periodLocked = false, adminId = null, onSaved, onClose }) {
  const [employeeId, setEmployeeId] = useState(initialEmployeeId)
  const [debut, setDebut] = useState(initialPeriodStart)
  const [fin, setFin] = useState(initialPeriodEnd)
  const [vue, setVue] = useState('choix')
  const [saving, setSaving] = useState(false)
  const verrou = useRef(false)
  const [sources, setSources] = useState({ loading: true, error: false, primes: [], retenues: [], entreprise: null })

  useEffect(() => {
    let actif = true
    async function charger() {
      try {
        const [entreprise, primes, retenues] = await Promise.all([
          supabase.from('enterprises').select('id, country_code, currency').eq('id', enterpriseId).single(),
          supabase.from('allowance_types').select('*').eq('enterprise_id', enterpriseId).eq('is_active', true).order('display_order'),
          supabase.from('deduction_types').select('*').eq('enterprise_id', enterpriseId).eq('is_active', true).order('display_order'),
        ])
        if (entreprise.error || !entreprise.data || primes.error || retenues.error) throw new Error('Lecture refusée')
        if (actif) setSources({ loading: false, error: false, entreprise: entreprise.data, primes: primes.data || [], retenues: retenues.data || [] })
      } catch {
        if (actif) setSources({ loading: false, error: true, entreprise: null, primes: [], retenues: [] })
      }
    }
    charger()
    return () => { actif = false }
  }, [enterpriseId])

  const periodeValide = Boolean(debut && fin && debut <= fin)
  const personneValide = employees.some(e => e.id === employeeId)
  const enregistrer = async donnees => {
    if (verrou.current || !personneValide || !enterpriseId || (['ponctuelle', 'retenuePonctuelle'].includes(vue) && !periodeValide)) return
    verrou.current = true
    setSaving(true)
    let acteur = adminId
    if (!acteur) {
      try { acteur = JSON.parse(localStorage.getItem('admin') || 'null')?.id || null } catch { /* La base vérifie les droits. */ }
    }
    const payload = { ...donnees, employee_id: employeeId, enterprise_id: enterpriseId, created_by: acteur }
    const methodes = {
      recurrente: () => PayrollService.saveEmployeeAllowance(payload),
      retenueRecurrente: () => PayrollService.saveEmployeeDeduction(payload),
      pret: () => PayrollService.saveEmployeeDeduction(payload),
      ponctuelle: () => PayrollService.savePayrollBonus({ ...payload, period_start: debut, period_end: fin }),
      retenuePonctuelle: () => PayrollService.savePayrollDeduction({ ...payload, period_start: debut, period_end: fin }),
    }
    try {
      if (!methodes[vue] || !await methodes[vue]()) throw new Error('Enregistrement non confirmé')
      if (vue === 'retenueRecurrente' || vue === 'pret') {
        try { await PayrollService.logAuditAction({ enterpriseId, action: vue === 'pret' ? 'loan_created' : 'deduction_added', entityType: 'deduction', employeeId, metadata: { name: payload.name, amount: payload.monthly_amount }, performedBy: acteur }) } catch { console.warn('Journal de paie indisponible') }
      }
      toast.success('Enregistrement effectué')
      setVue('choix')
      try { await onSaved?.({ vue, employeeId, periodStart: debut, periodEnd: fin }) } catch { toast.error('Enregistré, mais la liste n’a pas pu être actualisée.') }
    } catch {
      toast.error('Enregistrement non confirmé. Vérifiez les informations et vos droits avant de réessayer.')
    } finally { verrou.current = false; setSaving(false) }
  }
  const commun = { employees: employees.filter(e => e.id === employeeId), currency: sources.entreprise?.currency || 'devise de l’entreprise', onSave: enregistrer, onClose: () => setVue('choix'), saving }
  if (vue === 'recurrente') return <AllowanceModal {...commun} allowance={null} employeeId={employeeId} allowanceTypes={sources.primes} isBenin={sources.entreprise?.country_code === 'BJ'} />
  if (vue === 'retenueRecurrente') return <DeductionModal {...commun} deduction={null} employeeId={employeeId} deductionTypes={sources.retenues} />
  if (vue === 'pret') return <LoanModal {...commun} employeeId={employeeId} />
  if (vue === 'ponctuelle') return <BonusModal {...commun} defaultEmployeeId={employeeId} allowanceTypes={sources.primes} isBenin={sources.entreprise?.country_code === 'BJ'} />
  if (vue === 'retenuePonctuelle') return <PeriodDeductionModal {...commun} defaultEmployeeId={employeeId} deductionTypes={sources.retenues} />

  return <PaieDrawer title="Primes et retenues" onClose={onClose} help="Choisissez le salarié puis le type d’élément à enregistrer. Les éléments récurrents ont leurs propres dates de validité." scrollContent>
    <div className="pr-choix">
      {sources.loading && <p role="status">Chargement des informations…</p>}
      {sources.error && <p role="alert">Impossible de lire les informations de paie. Fermez et réessayez.</p>}
      {!sources.loading && !sources.error && <>
        <label htmlFor="pr-salarie">Salarié</label>
        <select id="pr-salarie" value={employeeId} onChange={e => setEmployeeId(e.target.value)}>
          <option value="">Choisir un salarié</option>
          {employees.map(e => <option key={e.id} value={e.id}>{e.first_name} {e.last_name}{e.matricule ? ` · ${e.matricule}` : ''}</option>)}
        </select>
        <div className="pr-periode">
          <label>Début de la période ponctuelle<input type="date" value={debut} disabled={periodLocked} onChange={e => setDebut(e.target.value)} /></label>
          <label>Fin de la période ponctuelle<input type="date" value={fin} disabled={periodLocked} onChange={e => setFin(e.target.value)} /></label>
        </div>
        {!periodeValide && <small>Choisissez une période valide pour une prime ou une retenue ponctuelle.</small>}
        <div className="pr-actions">
          <button type="button" disabled={!personneValide || !periodeValide} onClick={() => setVue('ponctuelle')}><strong>Prime ponctuelle</strong><span>Pour la période choisie</span></button>
          <button type="button" disabled={!personneValide} onClick={() => setVue('recurrente')}><strong>Prime récurrente</strong><span>Selon ses dates de validité</span></button>
          <button type="button" disabled={!personneValide || !periodeValide} onClick={() => setVue('retenuePonctuelle')}><strong>Retenue ponctuelle</strong><span>Pour la période choisie</span></button>
          <button type="button" disabled={!personneValide} onClick={() => setVue('retenueRecurrente')}><strong>Retenue récurrente</strong><span>Selon ses dates de validité</span></button>
          <button type="button" disabled={!personneValide} onClick={() => setVue('pret')}><strong>Prêt ou avance</strong><span>Montant et échéances</span></button>
        </div>
        <p>La couverture AMO est gérée séparément dans la fiche salarié : ne l’ajoutez pas une seconde fois ici.</p>
      </>}
    </div>
  </PaieDrawer>
}
