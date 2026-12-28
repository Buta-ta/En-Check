// ═══════════════════════════════════════════════════════════
// 🪟 LES MODALES DE PRIMES ET RETENUES
//
// Cinq formulaires qui n'avaient rien à faire dans un fichier de
// 2 300 lignes : prime récurrente, retenue récurrente, prêt,
// prime ponctuelle, retenue ponctuelle.
// ═══════════════════════════════════════════════════════════

import PaieDrawer from './PaieDrawer'
import { useState, useEffect } from 'react'
import {
  RefreshCw, Save, X,
} from 'lucide-react'
import { useTheme } from '../contexts/ThemeContext'
import { palettePaie } from '../styles/paieTheme'
import { stylesBulletins } from '../styles/paieThemeBulletins'
import { MOYENS_PAIEMENT } from '../services/paiementBulletins'

// ═══════════════════════════════════════════════════════════
// MODALES PRIMES & RETENUES (identiques à l'original)
// ═══════════════════════════════════════════════════════════

export function AllowanceModal({ allowance, employeeId, employees, allowanceTypes, currency, onSave, onClose, saving, isBenin = false }) {
  const { darkMode } = useTheme()
  const S = stylesBulletins(darkMode)
  const [form, setForm] = useState(allowance || { employee_id: employeeId || '', allowance_type_id: '', custom_name: '', calculation_type: 'fixed', amount: '', percentage: '', is_taxable: true, is_subject_to_contributions: true, start_date: new Date().toISOString().split('T')[0], end_date: '', notes: '' })
  const envoyer = () => {
    if (!isBenin) return onSave(Object.fromEntries(Object.entries(form).filter(([cle]) => cle !== 'cnss_rubrique')))
    return onSave({ ...form, cnss_rubrique: form.cnss_rubrique || null,
      ...(allowance?.id ? { cnss_rubrique_initiale: allowance.cnss_rubrique } : {}) })
  }
  const selectedType = allowanceTypes.find(t => t.id === form.allowance_type_id)
  useEffect(() => { if (selectedType) setForm(prev => ({ ...prev, custom_name: selectedType.name, calculation_type: selectedType.calculation_type || 'fixed', is_taxable: selectedType.is_taxable, is_subject_to_contributions: selectedType.is_subject_to_contributions })) }, [form.allowance_type_id])
  return (<PaieDrawer title="Prime récurrente" onClose={onClose} busy={saving} help="Une prime récurrente est reprise sur les périodes couvertes par ses dates." example="Une prime transport fixe de 15 000 chaque mois."><div style={S.modalContent} onClick={e => e.stopPropagation()}><div style={S.modalHeader}><h3 style={S.modalTitle}>{allowance ? 'Modifier la prime' : 'Nouvelle prime récurrente'}</h3><button aria-label="Fermer le tiroir" disabled={saving} onClick={onClose} style={S.modalCloseBtn}><X size={18} /></button></div><div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '65vh', overflowY: 'auto' }}><div style={S.formGroup}><label style={S.labelSmall}>Employé *</label><select value={form.employee_id} onChange={e => setForm(p => ({ ...p, employee_id: e.target.value }))} style={S.select}><option value="">Sélectionner</option>{employees.map(emp => <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name} ({emp.matricule})</option>)}</select></div><div style={S.formGroup}><label style={S.labelSmall}>Type de prime</label><select value={form.allowance_type_id} onChange={e => setForm(p => ({ ...p, allowance_type_id: e.target.value }))} style={S.select}><option value="">Personnalisée</option>{allowanceTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div><div style={S.formGroup}><label style={S.labelSmall}>Nom *</label><input value={form.custom_name} onChange={e => setForm(p => ({ ...p, custom_name: e.target.value }))} style={S.input} placeholder="Ex: Prime d'ancienneté" /></div><div style={S.formGroup}><label style={S.labelSmall}>Mode de calcul</label><select value={form.calculation_type} onChange={e => setForm(p => ({ ...p, calculation_type: e.target.value }))} style={S.select}><option value="fixed">Montant fixe</option><option value="percentage">% du salaire de base</option></select></div>{form.calculation_type === 'fixed' && <div style={S.formGroup}><label style={S.labelSmall}>Montant ({currency}) *</label><input type="number" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} style={S.input} /></div>}{form.calculation_type === 'percentage' && <div style={S.formGroup}><label style={S.labelSmall}>Pourcentage (%) *</label><input type="number" step="0.1" value={form.percentage} onChange={e => setForm(p => ({ ...p, percentage: e.target.value }))} style={S.input} /></div>}<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}><div style={S.formGroup}><label style={S.labelSmall}>Date début *</label><input type="date" value={form.start_date} onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))} style={S.input} /></div><div style={S.formGroup}><label style={S.labelSmall}>Date fin</label><input type="date" value={form.end_date || ''} onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))} style={S.input} /></div></div>{isBenin && <div style={S.formGroup}><label htmlFor="prime-recurrente-cnss" style={S.labelSmall}>Classement pour la liste CNSS Bénin</label><select id="prime-recurrente-cnss" value={form.cnss_rubrique || ''} onChange={e => setForm(p => ({ ...p, cnss_rubrique: e.target.value }))} style={S.select}><option value="">À qualifier plus tard</option><option value="brut">Salaire brut</option><option value="retraite">Indemnité de départ à la retraite</option><option value="licenciement">Indemnité de licenciement</option><option value="autres">Autres primes et indemnités</option></select><small>Le classement concerne les prochains calculs et les éventuels recalculs, sans modifier les bulletins déjà enregistrés. Un rappel nécessite une période : utilisez une prime ponctuelle.</small></div>}<label style={S.toggleItem}><input type="checkbox" checked={form.is_taxable} onChange={e => setForm(p => ({ ...p, is_taxable: e.target.checked }))} style={S.checkbox} /><div><span style={S.toggleLabel}>Imposable</span></div></label><label style={S.toggleItem}><input type="checkbox" checked={form.is_subject_to_contributions} onChange={e => setForm(p => ({ ...p, is_subject_to_contributions: e.target.checked }))} style={S.checkbox} /><div><span style={S.toggleLabel}>Soumise aux cotisations</span></div></label></div><div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '16px 20px', borderTop: '1px solid rgba(255,255,255,0.06)' }}><button onClick={onClose} style={S.modalCancelBtn}>Annuler</button><button onClick={envoyer} style={S.primaryBtn} disabled={saving || !form.employee_id || !form.custom_name}>{saving ? <RefreshCw size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> : <Save size={16} />}<span>Enregistrer</span></button></div></div></PaieDrawer>)
}

export function DeductionModal({ deduction, employeeId, employees, deductionTypes, currency, onSave, onClose, saving }) {
  const { darkMode } = useTheme()
  const S = stylesBulletins(darkMode)
  const P = palettePaie(darkMode)
  const [form, setForm] = useState(deduction || { employee_id: employeeId || '', deduction_type_id: '', code: '', name: '', calculation_type: 'fixed', monthly_amount: '', max_percentage_of_net: '', start_date: new Date().toISOString().split('T')[0], end_date: '', notes: '', status: 'active' })
  return (<PaieDrawer title="Retenue récurrente" onClose={onClose} busy={saving} help="Une retenue réduit le montant versé selon le calendrier défini." example="Une retenue de 5 000 par mois pendant trois mois."><div style={S.modalContent} onClick={e => e.stopPropagation()}><div style={S.modalHeader}><h3 style={S.modalTitle}>{deduction ? 'Modifier la retenue' : 'Nouvelle retenue récurrente'}</h3><button aria-label="Fermer le tiroir" disabled={saving} onClick={onClose} style={S.modalCloseBtn}><X size={18} /></button></div><div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '65vh', overflowY: 'auto' }}><div style={S.formGroup}><label style={S.labelSmall}>Employé *</label><select value={form.employee_id} onChange={e => setForm(p => ({ ...p, employee_id: e.target.value }))} style={S.select}><option value="">Sélectionner</option>{employees.map(emp => <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name} ({emp.matricule})</option>)}</select></div><div style={S.formGroup}><label style={S.labelSmall}>Type</label><select value={form.deduction_type_id} onChange={e => { const type = deductionTypes.find(t => t.id === e.target.value); setForm(p => ({ ...p, deduction_type_id: e.target.value, name: type?.name || p.name, code: type?.code || p.code })) }} style={S.select}><option value="">Personnalisée</option>{deductionTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div><div style={S.formGroup}><label style={S.labelSmall}>Nom *</label><input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} style={S.input} /></div><div style={S.formGroup}><label style={S.labelSmall}>Montant mensuel ({currency}) *</label><input type="number" value={form.monthly_amount} onChange={e => setForm(p => ({ ...p, monthly_amount: e.target.value }))} style={S.input} /></div><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}><div style={S.formGroup}><label style={S.labelSmall}>Date début *</label><input type="date" value={form.start_date} onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))} style={S.input} /></div><div style={S.formGroup}><label style={S.labelSmall}>Date fin</label><input type="date" value={form.end_date} onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))} style={S.input} /></div></div></div><div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '16px 20px', borderTop: `1px solid ${P.voile5}` }}><button onClick={onClose} style={S.modalCancelBtn}>Annuler</button><button onClick={() => onSave({ ...form, code: form.code || `deduction_${Date.now()}` })} style={S.primaryBtn} disabled={saving || !form.employee_id || !form.name}>{saving ? <RefreshCw size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> : <Save size={16} />}<span>Enregistrer</span></button></div></div></PaieDrawer>)
}

export function LoanModal({ employeeId, employees, currency, onSave, onClose, saving }) {
  const { darkMode } = useTheme()
  const S = stylesBulletins(darkMode)
  const P = palettePaie(darkMode)
  const [form, setForm] = useState(() => ({ employee_id: employeeId || '', code: '', name: 'Prêt entreprise', calculation_type: 'remaining', monthly_amount: '', total_amount: '', remaining_balance: '', interest_rate: '', start_date: new Date().toISOString().split('T')[0], status: 'active', notes: '' }))
  const monthsToRepay = form.monthly_amount && form.total_amount ? Math.ceil(parseFloat(form.total_amount) / parseFloat(form.monthly_amount)) : null
  return (<PaieDrawer title="Prêt ou avance" onClose={onClose} busy={saving} help="Le calcul ne change pas le solde. La retenue est enregistrée à l’établissement ; le paiement est suivi séparément." example="Une avance de 60 000 remboursée à 20 000 par mois représente trois échéances, hors intérêts."><div style={S.modalContent} onClick={e => e.stopPropagation()}><div style={S.modalHeader}><h3 style={S.modalTitle}>Nouveau prêt / Avance</h3><button aria-label="Fermer le tiroir" disabled={saving} onClick={onClose} style={S.modalCloseBtn}><X size={18} /></button></div><div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '65vh', overflowY: 'auto' }}><div style={S.formGroup}><label style={S.labelSmall}>Employé *</label><select value={form.employee_id} onChange={e => setForm(p => ({ ...p, employee_id: e.target.value }))} style={S.select}><option value="">Sélectionner</option>{employees.map(emp => <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name} ({emp.matricule})</option>)}</select></div><div style={S.formGroup}><label style={S.labelSmall}>Libellé *</label><select value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} style={S.select}><option value="Prêt entreprise">Prêt entreprise</option><option value="Avance sur salaire">Avance sur salaire</option><option value="Prêt équipement">Prêt équipement</option></select></div><div style={S.formGroup}><label style={S.labelSmall}>Montant total ({currency}) *</label><input type="number" value={form.total_amount} onChange={e => setForm(p => ({ ...p, total_amount: e.target.value, remaining_balance: e.target.value }))} style={S.input} /></div><div style={S.formGroup}><label style={S.labelSmall}>Remboursement mensuel ({currency}) *</label><input type="number" value={form.monthly_amount} onChange={e => setForm(p => ({ ...p, monthly_amount: e.target.value }))} style={S.input} /></div>{monthsToRepay && <div style={{ padding: '12px 14px', background: P.indigo1, border: `1px solid ${P.indigo4}`, borderRadius: 12 }}><p style={{ color: P.indigoClair, fontSize: 13, fontWeight: 700, margin: '0 0 4px 0' }}>Simulation</p><p style={{ color: P.texteDoux2, fontSize: 12, margin: 0 }}>{monthsToRepay} mois</p></div>}<div style={S.formGroup}><label style={S.labelSmall}>Date début *</label><input type="date" value={form.start_date} onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))} style={S.input} /></div></div><div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '16px 20px', borderTop: `1px solid ${P.voile5}` }}><button onClick={onClose} style={S.modalCancelBtn}>Annuler</button><button onClick={() => onSave({ ...form, code: form.code || `loan_${Date.now()}` })} style={S.primaryBtn} disabled={saving || !form.employee_id || !form.total_amount || !form.monthly_amount}>{saving ? <RefreshCw size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> : <Save size={16} />}<span>Créer le prêt</span></button></div></div></PaieDrawer>)
}

export function BonusModal({ employees, allowanceTypes, defaultEmployeeId, currency, onSave, onClose, saving, isBenin = false }) {
  const { darkMode } = useTheme()
  const S = stylesBulletins(darkMode)
  const P = palettePaie(darkMode)
  const [form, setForm] = useState(() => ({ employee_id: defaultEmployeeId || '', allowance_type_id: '', code: '', name: '', amount: '', is_taxable: true, is_subject_to_contributions: true, reason: '' }))
  const [rubrique, setRubrique] = useState('')
  const [periodes, setPeriodes] = useState([{ debut: '', fin: '' }])
  const rappelInvalide = rubrique === 'rappel' && periodes.some(p => !p.debut || !p.fin || p.debut > p.fin)
  const envoyer = () => {
    const donnees = { ...form, code: form.code || `bonus_${Date.now()}` }
    onSave(isBenin ? { ...donnees, cnss_rubrique: rubrique || null,
    cnss_periodes_rappel: rubrique === 'rappel' ? periodes : null } : donnees)
  }
  const changerPeriode = (i, cle, valeur) => setPeriodes(p => p.map((v, n) => n === i ? { ...v, [cle]: valeur } : v))
  return <PaieDrawer title="Prime ponctuelle" onClose={onClose} busy={saving} help="Cette prime concerne la période sélectionnée, pas tous les mois." example="Une prime exceptionnelle de 25 000 sur la paie de ce mois.">
    <div style={S.modalContent} onClick={e => e.stopPropagation()}>
      <div style={S.modalHeader}><h3 style={S.modalTitle}>Nouvelle prime ponctuelle</h3><button aria-label="Fermer le tiroir" disabled={saving} onClick={onClose} style={S.modalCloseBtn}><X size={18} /></button></div>
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '65vh', overflowY: 'auto' }}>
        <div style={S.formGroup}><label htmlFor="bonus-salarie" style={S.labelSmall}>Employé *</label><select id="bonus-salarie" value={form.employee_id} onChange={e => setForm(p => ({ ...p, employee_id: e.target.value }))} style={S.select}><option value="">Sélectionner</option>{employees.map(emp => <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name} ({emp.matricule})</option>)}</select></div>
        <div style={S.formGroup}><label htmlFor="bonus-type" style={S.labelSmall}>Type</label><select id="bonus-type" value={form.allowance_type_id} onChange={e => { const type = allowanceTypes.find(t => t.id === e.target.value); setForm(p => ({ ...p, allowance_type_id: e.target.value, name: type?.name || p.name, code: type?.code || `bonus_${Date.now()}`, is_taxable: type?.is_taxable ?? p.is_taxable })) }} style={S.select}><option value="">Personnalisée</option>{allowanceTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        <div style={S.formGroup}><label htmlFor="bonus-nom" style={S.labelSmall}>Libellé *</label><input id="bonus-nom" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} style={S.input} /></div>
        <div style={S.formGroup}><label htmlFor="bonus-montant" style={S.labelSmall}>Montant ({currency}) *</label><input id="bonus-montant" type="number" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} style={S.input} /></div>
        <div style={S.formGroup}><label htmlFor="bonus-motif" style={S.labelSmall}>Motif</label><input id="bonus-motif" value={form.reason} onChange={e => setForm(p => ({ ...p, reason: e.target.value }))} style={S.input} /></div>
        {isBenin && <div style={S.formGroup}>
          <label htmlFor="bonus-rubrique-cnss" style={S.labelSmall}>Classement pour la liste CNSS Bénin</label>
          <select id="bonus-rubrique-cnss" value={rubrique} onChange={e => setRubrique(e.target.value)} style={S.select}>
            <option value="">À qualifier plus tard</option><option value="brut">Salaire brut</option><option value="rappel">Rappel de salaire</option><option value="retraite">Indemnité de départ à la retraite</option><option value="licenciement">Indemnité de licenciement</option><option value="autres">Autres primes et indemnités</option>
          </select><small>Ce classement ne modifie ni le montant ni le calcul des cotisations.</small>
          {rubrique === 'rappel' && <div>
            {periodes.map((p, i) => <div key={i}>
              <label htmlFor={`rappel-debut-${i}`}>Début de la période {i + 1}</label><input id={`rappel-debut-${i}`} type="date" value={p.debut} onChange={e => changerPeriode(i, 'debut', e.target.value)} style={S.input} />
              <label htmlFor={`rappel-fin-${i}`}>Fin de la période {i + 1}</label><input id={`rappel-fin-${i}`} type="date" value={p.fin} onChange={e => changerPeriode(i, 'fin', e.target.value)} style={S.input} />
              {periodes.length > 1 && <button type="button" onClick={() => setPeriodes(v => v.filter((_, n) => n !== i))} style={S.modalCancelBtn}>Retirer cette période</button>}
            </div>)}
            <button type="button" onClick={() => setPeriodes(v => [...v, { debut: '', fin: '' }])} style={S.modalCancelBtn}>Ajouter une période</button>
            {rappelInvalide && <small role="status">Renseignez des dates de rappel valides.</small>}
          </div>}
        </div>}
        <label style={S.toggleItem}><input type="checkbox" checked={form.is_taxable} onChange={e => setForm(p => ({ ...p, is_taxable: e.target.checked }))} style={S.checkbox} /><div><span style={S.toggleLabel}>Imposable</span></div></label>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '16px 20px', borderTop: `1px solid ${P.voile5}` }}><button onClick={onClose} style={S.modalCancelBtn}>Annuler</button><button onClick={envoyer} style={S.primaryBtn} disabled={saving || !form.employee_id || !form.name || !form.amount || (isBenin && rappelInvalide)}>{saving ? <RefreshCw size={16} /> : <Save size={16} />}<span>Ajouter</span></button></div>
    </div>
  </PaieDrawer>
}

export function PeriodDeductionModal({ employees, deductionTypes, defaultEmployeeId, currency, onSave, onClose, saving }) {
  const { darkMode } = useTheme()
  const S = stylesBulletins(darkMode)
  const P = palettePaie(darkMode)
  const [form, setForm] = useState(() => ({ employee_id: defaultEmployeeId || '', deduction_type_id: '', code: '', name: '', amount: '', reason: '' }))
  return (<PaieDrawer title="Retenue ponctuelle" onClose={onClose} busy={saving} help="Cette retenue concerne uniquement la période sélectionnée." example="Une avance déjà versée de 10 000 à déduire de cette paie."><div style={S.modalContent} onClick={e => e.stopPropagation()}><div style={S.modalHeader}><h3 style={S.modalTitle}>Nouvelle retenue ponctuelle</h3><button aria-label="Fermer le tiroir" disabled={saving} onClick={onClose} style={S.modalCloseBtn}><X size={18} /></button></div><div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}><div style={S.formGroup}><label style={S.labelSmall}>Employé *</label><select value={form.employee_id} onChange={e => setForm(p => ({ ...p, employee_id: e.target.value }))} style={S.select}><option value="">Sélectionner</option>{employees.map(emp => <option key={emp.id} value={emp.id}>{emp.first_name} {emp.last_name} ({emp.matricule})</option>)}</select></div><div style={S.formGroup}><label style={S.labelSmall}>Type</label><select value={form.deduction_type_id} onChange={e => { const type = deductionTypes.find(t => t.id === e.target.value); setForm(p => ({ ...p, deduction_type_id: e.target.value, name: type?.name || p.name, code: type?.code || `ded_${Date.now()}` })) }} style={S.select}><option value="">Personnalisée</option>{deductionTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div><div style={S.formGroup}><label style={S.labelSmall}>Libellé *</label><input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} style={S.input} /></div><div style={S.formGroup}><label style={S.labelSmall}>Montant ({currency}) *</label><input type="number" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} style={S.input} /></div><div style={S.formGroup}><label style={S.labelSmall}>Motif</label><input value={form.reason} onChange={e => setForm(p => ({ ...p, reason: e.target.value }))} style={S.input} /></div></div><div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '16px 20px', borderTop: `1px solid ${P.voile5}` }}><button onClick={onClose} style={S.modalCancelBtn}>Annuler</button><button onClick={() => onSave({ ...form, code: form.code || `deduction_${Date.now()}` })} style={S.primaryBtn} disabled={saving || !form.employee_id || !form.name || !form.amount}>{saving ? <RefreshCw size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> : <Save size={16} />}<span>Ajouter</span></button></div></div></PaieDrawer>)
}

// ═══════════════════════════════════════════════════════════
// 💳 LE PAIEMENT D'UN BULLETIN
//
// Un bulletin publié n'est pas un bulletin payé. Ce tiroir ne
// transfère rien : il enregistre QUAND, COMMENT et SOUS QUELLE
// RÉFÉRENCE l'argent est parti — ce que le rapport et la page
// Pointages ont besoin de lire.
// ═══════════════════════════════════════════════════════════

export function PaiementModal({
  employe,
  periode = {},
  net = null,
  currency = '',
  paiement = null,
  onSave,
  onRetirer,
  onClose,
  saving = false,
}) {
  const { darkMode } = useTheme()
  const S = stylesBulletins(darkMode)
  const P = palettePaie(darkMode)

  const [form, setForm] = useState({
    date: paiement?.payeLe ? String(paiement.payeLe).slice(0, 10) : new Date().toISOString().slice(0, 10),
    methode: paiement?.moyen || 'especes',
    reference: paiement?.reference || '',
  })

  const nom = `${employe?.first_name || ''} ${employe?.last_name || ''}`.trim() || 'Employé'
  const montant = net != null
    ? `${Math.round(net).toLocaleString('fr-FR')} ${currency || ''}`.trim()
    : null

  return (
    <PaieDrawer
      title={paiement ? 'Paiement enregistré' : 'Marquer comme payé'}
      onClose={onClose}
      busy={saving}
      help="Le paiement se marque ici quand l'argent est réellement parti. Il n'est pas déclenché par cet écran."
      example="Un virement du 30 septembre par Mobile Money, référence « MM-1029 »."
    >
      <div style={S.modalContent} onClick={e => e.stopPropagation()}>
        <div style={S.modalHeader}>
          <h3 style={S.modalTitle}>{paiement ? 'Paiement enregistré' : 'Marquer comme payé'}</h3>
          <button aria-label="Fermer le tiroir" disabled={saving} onClick={onClose} style={S.modalCloseBtn}><X size={18} /></button>
        </div>

        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ padding: '12px 14px', background: P.vert1, border: `1px solid ${P.vert2}`, borderRadius: 12 }}>
            <p style={{ color: P.vert, fontSize: 13, fontWeight: 700, margin: '0 0 4px 0' }}>{nom}</p>
            <p style={{ color: P.texteDoux2, fontSize: 12, margin: 0 }}>
              {periode.debut && periode.fin ? `Période ${periode.debut} → ${periode.fin}` : 'Période non définie'}
              {montant ? ` · ${montant}` : ''}
            </p>
          </div>

          <div style={S.formGroup}>
            <label style={S.labelSmall}>Date du paiement *</label>
            <input
              type="date"
              value={form.date}
              max={new Date().toISOString().slice(0, 10)}
              onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
              style={S.input}
            />
          </div>

          <div style={S.formGroup}>
            <label style={S.labelSmall}>Moyen de paiement *</label>
            <select
              value={form.methode}
              onChange={e => setForm(p => ({ ...p, methode: e.target.value }))}
              style={S.select}
            >
              {MOYENS_PAIEMENT.map(m => (
                <option key={m.cle} value={m.cle}>{m.label}</option>
              ))}
            </select>
          </div>

          <div style={S.formGroup}>
            <label style={S.labelSmall}>Référence</label>
            <input
              value={form.reference}
              onChange={e => setForm(p => ({ ...p, reference: e.target.value }))}
              style={S.input}
              placeholder="N° de transaction, de chèque, de bordereau…"
            />
          </div>

          <p style={{ color: P.texteDoux2, fontSize: 11.5, margin: 0, lineHeight: 1.5 }}>
            Cette marque n'envoie aucun argent : elle indique que le versement a eu lieu.
            Le rapport de présence la reprend telle quelle.
          </p>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '16px 20px', borderTop: `1px solid ${P.voile5}`, flexWrap: 'wrap' }}>
          {paiement && onRetirer && (
            <button
              type="button"
              onClick={onRetirer}
              disabled={saving}
              style={{ ...S.modalCancelBtn, marginRight: 'auto', color: P.rouge, borderColor: P.rouge3 }}
            >
              Retirer la marque
            </button>
          )}
          <button onClick={onClose} style={S.modalCancelBtn} disabled={saving}>Annuler</button>
          <button
            onClick={() => onSave(form)}
            style={S.primaryBtn}
            disabled={saving || !form.date || !form.methode}
          >
            {saving ? <RefreshCw size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> : <Save size={16} />}
            <span>{paiement ? 'Mettre à jour' : 'Marquer payé'}</span>
          </button>
        </div>
      </div>
    </PaieDrawer>
  )
}
