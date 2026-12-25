import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarClock, Check, Info, Loader2, ShieldCheck, X } from 'lucide-react'
import toast from 'react-hot-toast'
import BeninSvg from './BeninSvg'
import { supabase } from '../lib/supabase'
import { listerDocumentsRh } from '../services/employeeHrDocuments'
import { dateAgeRetraite, dateAvantMois, prochainRappelRetraite } from '../services/retraiteCnss'
import { controlerPreparationPension, estimerIndemniteDepartRetraite } from '../services/retirementDecision'
import { classifierAlerteRetraite } from '../services/retirementAlerts'
import './RetraiteCnssSection.css'

const ECHEANCES = [1, 2, 3, 6, 9, 12, 18, 24]
const dateCourte = (value) => value ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`)) : '—'
const tableauMois = (value) => Array.isArray(value) ? [...new Set(value.map(Number))].filter(n => ECHEANCES.includes(n)).sort((a, b) => b - a) : []
const moisLibelle = (n) => `${n} mois avant`
const auditLabels = {
  statement_date: 'date du relevé', statement_document_id: 'pièce CNSS', insurance_months_reported: 'mois déclarés',
  insurance_months_source: 'source des mois', statement_verified_at: 'vérification du relevé', planned_cessation_date: 'cessation envisagée',
  cessation_confirmed_at: 'confirmation de cessation', cessation_document_id: 'pièce de cessation',
  indemnity_convention_name: 'convention', salary_reference_amount: 'salaire de référence', indemnity_percentage: 'taux conventionnel',
  indemnity_base_amount: 'base indemnitaire', cnss_confirmation_document_id: 'confirmation CNSS', regime: 'régime',
}
const changementsAudit = item => {
  if (item.operation === 'INSERT') return 'création du dossier'
  const before = item.before_state || {}
  const after = item.after_state || {}
  const keys = Object.keys(after).filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
  return keys.map(key => auditLabels[key] || key.replaceAll('_', ' ')).join(', ') || 'mise à jour sans changement de champ détecté'
}

function ModalReglage({ title, children, onClose, onSave, busy, error }) {
  return <div className="rtr-modal-fond" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
    <section className="rtr-modal" role="dialog" aria-modal="true" aria-label={title}>
      <header><h3>{title}</h3><button type="button" className="rtr-fermer" aria-label="Fermer" onClick={onClose}><X size={18} /></button></header>
      <div className="rtr-modal-corps">{children}{error && <p className="rtr-erreur" role="alert">{error}</p>}</div>
      <footer><button type="button" className="rtr-bouton rtr-bouton--secondaire" onClick={onClose} disabled={busy}>Annuler</button><button type="button" className="rtr-bouton" onClick={onSave} disabled={busy}>{busy ? <Loader2 size={15} className="rtr-tourne" /> : <Check size={15} />} Enregistrer</button></footer>
    </section>
  </div>
}

export default function RetraiteCnssSection({ employee, enterpriseId, countryCode, editable, dateOfBirth, persistedDateOfBirth, cnssNumber, onOpenDocuments }) {
  const [track, setTrack] = useState(null)
  const [settings, setSettings] = useState({ enabled: true, lead_months: [12, 6, 3], notify_employee: false })
  const [documents, setDocuments] = useState([])
  const [status, setStatus] = useState('loading')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({
    regime: 'cnss_general', insurance_months_reported: '', insurance_months_source: '', statement_date: '', statement_document_id: '', planned_cessation_date: '', birth_date_verified: false, statement_verified: false,
    cessation_confirmed: false, cessation_source: '', cessation_document_id: '',
    verified_seniority_start_date: '', seniority_verified: false,
    indemnity_convention_name: '', indemnity_convention_document_id: '', indemnity_convention_verified: false,
    salary_reference_amount: '', salary_reference_source: '', salary_reference_document_id: '', salary_reference_verified: false,
    indemnity_base_amount: '', indemnity_base_source: '', indemnity_base_document_id: '', indemnity_base_verified: false,
    indemnity_percentage: '', indemnity_percentage_source: '', indemnity_percentage_document_id: '', indemnity_percentage_verified: false,
    cnss_confirmation_document_id: '', cnss_confirmation_date: '', cnss_confirmation_verified: false,
  })
  const [birthVerifiedTouched, setBirthVerifiedTouched] = useState(false)
  const [audit, setAudit] = useState([])
  const [specificForm, setSpecificForm] = useState({ mode: 'inherit', lead_months: [12, 6, 3] })
  const rappelToastKey = useRef('')

  useEffect(() => {
    let alive = true
    if (!employee?.id || !enterpriseId) { setStatus('error'); setError('Enregistrez d’abord la fiche employé et son entreprise.'); return () => { alive = false } }
    setStatus('loading'); setError(''); setBirthVerifiedTouched(false)
    Promise.all([
      supabase.from('employee_retirement_tracking').select('*').eq('employee_id', employee.id).maybeSingle(),
      supabase.from('enterprise_retirement_settings').select('*').eq('enterprise_id', enterpriseId).maybeSingle(),
      listerDocumentsRh(employee.id),
      supabase.from('employee_retirement_tracking_audit').select('id,changed_by,changed_at,operation,before_state,after_state').eq('employee_id', employee.id).order('changed_at', { ascending: false }).limit(8),
    ]).then(([tracking, general, docs, history]) => {
      if (!alive) return
      if (tracking.error) throw tracking.error
      if (general.error) throw general.error
      const t = tracking.data || null
      const g = general.data || { enabled: true, lead_months: [12, 6, 3], notify_employee: false }
      setTrack(t); setSettings(g)
      setDocuments((docs || []).filter(d => !d.is_archived))
      setAudit(history?.error ? [] : history?.data || [])
      setForm({
        regime: t?.regime || 'cnss_general',
        insurance_months_reported: t?.insurance_months_reported ?? '',
        insurance_months_source: t?.insurance_months_source || '',
        statement_date: t?.statement_date || '',
        statement_document_id: t?.statement_document_id || '',
        planned_cessation_date: t?.planned_cessation_date || '',
        birth_date_verified: Boolean(t?.birth_date_verified_at),
        statement_verified: Boolean(t?.statement_verified_at
          && t?.statement_verified_months === t?.insurance_months_reported
          && t?.statement_verified_source === t?.insurance_months_source
          && t?.statement_verified_date === t?.statement_date
          && t?.statement_verified_document_id === t?.statement_document_id),
        cessation_confirmed: Boolean(t?.cessation_confirmed_at && t?.cessation_confirmed_date === t?.planned_cessation_date),
        cessation_source: t?.cessation_source || '', cessation_document_id: t?.cessation_document_id || '',
        verified_seniority_start_date: t?.verified_seniority_start_date || employee?.hire_date || '',
        seniority_verified: Boolean(t?.seniority_verified_at && t?.verified_seniority_start_date === employee?.hire_date),
        indemnity_convention_name: t?.indemnity_convention_name || employee?.convention_collective || employee?.enterprises?.convention_collective || '',
        indemnity_convention_document_id: t?.indemnity_convention_document_id || '',
        indemnity_convention_verified: Boolean(t?.indemnity_convention_verified_at && t?.indemnity_convention_document_id),
        salary_reference_amount: t?.salary_reference_amount ?? '', salary_reference_source: t?.salary_reference_source || '',
        salary_reference_document_id: t?.salary_reference_document_id || '', salary_reference_verified: Boolean(t?.salary_reference_verified_at && t?.salary_reference_document_id),
        indemnity_base_amount: t?.indemnity_base_amount ?? '', indemnity_base_source: t?.indemnity_base_source || '',
        indemnity_base_document_id: t?.indemnity_base_document_id || '', indemnity_base_verified: Boolean(t?.indemnity_base_verified_at && t?.indemnity_base_document_id),
        indemnity_percentage: t?.indemnity_percentage ?? '', indemnity_percentage_source: t?.indemnity_percentage_source || '',
        indemnity_percentage_document_id: t?.indemnity_percentage_document_id || '', indemnity_percentage_verified: Boolean(t?.indemnity_percentage_verified_at && t?.indemnity_percentage_document_id),
        cnss_confirmation_document_id: t?.cnss_confirmation_document_id || '', cnss_confirmation_date: t?.cnss_confirmation_date || '',
        cnss_confirmation_verified: Boolean(t?.cnss_confirmation_verified_at && t?.cnss_confirmation_document_id),
      })
      setStatus('ready')
    }).catch((e) => { if (alive) { setStatus('error'); setError(e?.message || 'Lecture du suivi retraite indisponible.') } })
    return () => { alive = false }
  }, [employee?.id, employee?.hire_date, employee?.convention_collective, employee?.enterprises?.convention_collective, enterpriseId])

  const birthDate = persistedDateOfBirth ?? employee?.date_of_birth ?? dateOfBirth ?? ''
  const birthDateUnsaved = Boolean(dateOfBirth && dateOfBirth !== (birthDate || ''))
  const birthVerifiedCurrent = Boolean(birthDate && track?.birth_date_verified_at && track?.verified_birth_date === birthDate)
  const ageDate = useMemo(() => countryCode === 'BJ' && birthVerifiedCurrent ? dateAgeRetraite(birthDate, 60) : null, [birthDate, countryCode, birthVerifiedCurrent])
  const specificEnabled = track?.reminder_enabled
  const activeReminder = specificEnabled == null ? settings.enabled !== false : specificEnabled === true
  const activeMonths = specificEnabled == null ? tableauMois(settings.lead_months).length ? tableauMois(settings.lead_months) : [12, 6, 3] : tableauMois(track?.reminder_lead_months).length ? tableauMois(track.reminder_lead_months) : []
  const activeMonthsKey = activeMonths.join(',')
  const classificationNaissance = useMemo(() => classifierAlerteRetraite(
    { ...employee, enterprise_id: enterpriseId, date_of_birth: birthDate, enterprises: { ...(employee?.enterprises || {}), country_code: countryCode } },
    track,
    new Map([[enterpriseId, settings]]),
  ), [employee, enterpriseId, birthDate, countryCode, track, settings])
  const prochainRappel = useMemo(() => activeReminder && ageDate
    ? prochainRappelRetraite({ dateNaissance: birthDate, leadMonths: activeMonthsKey.split(',').filter(Boolean).map(Number) })
    : null, [activeReminder, ageDate, birthDate, activeMonthsKey])
  const nextReminder = prochainRappel?.state === 'due' ? 'due' : prochainRappel?.reminderDate || null
  const rappelWindowStart = ageDate && activeMonths.length
    ? dateAvantMois(ageDate, Math.max(...activeMonths))
    : null
  const rappelActifMaintenant = Boolean(rappelWindowStart && rappelWindowStart <= new Date().toISOString().slice(0, 10) && new Date().toISOString().slice(0, 10) <= ageDate)

  useEffect(() => {
    if (status !== 'ready' || countryCode !== 'BJ' || !employee?.id) return
    const key = `${employee.id}:${birthDate || 'sans-date'}:${classificationNaissance?.type || 'aucun'}:${classificationNaissance?.message || ''}:${rappelActifMaintenant}:${activeReminder}`
    if (rappelToastKey.current === key) return
    rappelToastKey.current = key
    if (classificationNaissance && ['verify', 'year_only'].includes(classificationNaissance.type)) {
      toast(classificationNaissance.message, { icon: '🇧🇯', duration: 7000 })
    } else if (rappelActifMaintenant && activeReminder) {
      toast(classificationNaissance?.message || 'Rappel préparatoire retraite : la fenêtre de préparation est ouverte. Vérifiez le relevé auprès de la CNSS; ce rappel ne vaut pas décision d’admissibilité.', { icon: '🇧🇯', duration: 7000 })
    }
  }, [status, countryCode, employee?.id, birthDate, classificationNaissance, rappelActifMaintenant, activeReminder])

  const controlePension = useMemo(() => controlerPreparationPension({
    regime: track?.regime, birthDate, verifiedBirthDate: track?.verified_birth_date, birthVerifiedAt: track?.birth_date_verified_at,
    insuranceMonths: track?.insurance_months_reported, insuranceSource: track?.insurance_months_source,
    statementDate: track?.statement_date, statementDocumentId: track?.statement_document_id,
    statementVerifiedAt: track?.statement_verified_at, statementVerifiedMonths: track?.statement_verified_months,
    statementVerifiedSource: track?.statement_verified_source, statementVerifiedDate: track?.statement_verified_date,
    statementVerifiedDocumentId: track?.statement_verified_document_id,
    cessationDate: track?.planned_cessation_date, cessationConfirmedDate: track?.cessation_confirmed_date,
    cessationConfirmedAt: track?.cessation_confirmed_at, cessationSource: track?.cessation_source,
    cessationDocumentId: track?.cessation_document_id, cnssConfirmationDocumentId: track?.cnss_confirmation_document_id,
    cnssConfirmationVerifiedAt: track?.cnss_confirmation_verified_at,
  }), [track, birthDate])
  const estimationIndemnite = useMemo(() => estimerIndemniteDepartRetraite({
    conventionName: track?.indemnity_convention_name, conventionDocumentId: track?.indemnity_convention_document_id,
    conventionVerifiedAt: track?.indemnity_convention_verified_at,
    salaryReference: track?.salary_reference_amount, salarySource: track?.salary_reference_source,
    salaryDocumentId: track?.salary_reference_document_id, salaryVerifiedAt: track?.salary_reference_verified_at,
    seniorityStartDate: employee?.hire_date, verifiedSeniorityStartDate: track?.verified_seniority_start_date,
    seniorityVerifiedAt: track?.seniority_verified_at,
    indemnityBase: track?.indemnity_base_amount, indemnityBaseSource: track?.indemnity_base_source,
    indemnityBaseDocumentId: track?.indemnity_base_document_id, indemnityBaseVerifiedAt: track?.indemnity_base_verified_at,
    percentage: track?.indemnity_percentage, percentageSource: track?.indemnity_percentage_source,
    percentageDocumentId: track?.indemnity_percentage_document_id, percentageVerifiedAt: track?.indemnity_percentage_verified_at,
  }), [track, employee?.hire_date])

  const ouvrirRappelSpecifique = () => {
    const mode = track?.reminder_enabled == null ? 'inherit' : track.reminder_enabled ? 'on' : 'off'
    setSpecificForm({ mode, lead_months: tableauMois(track?.reminder_lead_months).length ? tableauMois(track.reminder_lead_months) : tableauMois(settings.lead_months).length ? tableauMois(settings.lead_months) : [12, 6, 3] })
    setError(''); setModal('specific')
  }

  const toggleMois = (setter, values, value) => setter(old => {
    const actuel = tableauMois(values)
    const next = actuel.includes(value) ? actuel.filter(v => v !== value) : [...actuel, value]
    return { ...old, lead_months: next.sort((a, b) => b - a) }
  })

  const save = async (kind) => {
    setSaving(true); setError('')
    const verifiedBirthNow = Boolean(form.birth_date_verified && (birthVerifiedTouched || track?.verified_birth_date === birthDate))
    const verifiedStatementNow = Boolean(form.statement_verified)
    const verificationMoment = new Date().toISOString()
    const evidencePayload = {
      cessation_confirmed_date: form.cessation_confirmed ? (form.planned_cessation_date || null) : null,
      cessation_confirmed_at: form.cessation_confirmed ? (track?.cessation_confirmed_date === form.planned_cessation_date ? track.cessation_confirmed_at : verificationMoment) : null,
      cessation_source: form.cessation_source.trim() || null, cessation_document_id: form.cessation_document_id || null,
      verified_seniority_start_date: form.seniority_verified ? (form.verified_seniority_start_date || null) : null,
      seniority_verified_at: form.seniority_verified ? (track?.verified_seniority_start_date === form.verified_seniority_start_date ? track.seniority_verified_at : verificationMoment) : null,
      indemnity_convention_name: form.indemnity_convention_name.trim() || null,
      indemnity_convention_document_id: form.indemnity_convention_document_id || null,
      indemnity_convention_verified_at: form.indemnity_convention_verified ? (track?.indemnity_convention_name === form.indemnity_convention_name && track?.indemnity_convention_document_id === form.indemnity_convention_document_id ? track.indemnity_convention_verified_at : verificationMoment) : null,
      salary_reference_amount: form.salary_reference_amount === '' ? null : Number(form.salary_reference_amount),
      salary_reference_source: form.salary_reference_source.trim() || null, salary_reference_document_id: form.salary_reference_document_id || null,
      salary_reference_verified_at: form.salary_reference_verified ? (track?.salary_reference_amount === Number(form.salary_reference_amount) && track?.salary_reference_document_id === form.salary_reference_document_id ? track.salary_reference_verified_at : verificationMoment) : null,
      indemnity_base_amount: form.indemnity_base_amount === '' ? null : Number(form.indemnity_base_amount),
      indemnity_base_source: form.indemnity_base_source.trim() || null, indemnity_base_document_id: form.indemnity_base_document_id || null,
      indemnity_base_verified_at: form.indemnity_base_verified ? (track?.indemnity_base_amount === Number(form.indemnity_base_amount) && track?.indemnity_base_document_id === form.indemnity_base_document_id ? track.indemnity_base_verified_at : verificationMoment) : null,
      indemnity_percentage: form.indemnity_percentage === '' ? null : Number(form.indemnity_percentage),
      indemnity_percentage_source: form.indemnity_percentage_source.trim() || null, indemnity_percentage_document_id: form.indemnity_percentage_document_id || null,
      indemnity_percentage_verified_at: form.indemnity_percentage_verified ? (track?.indemnity_percentage === Number(form.indemnity_percentage) && track?.indemnity_percentage_document_id === form.indemnity_percentage_document_id ? track.indemnity_percentage_verified_at : verificationMoment) : null,
      cnss_confirmation_document_id: form.cnss_confirmation_document_id || null, cnss_confirmation_date: form.cnss_confirmation_date || null,
      cnss_confirmation_verified_at: form.cnss_confirmation_verified ? (track?.cnss_confirmation_document_id === form.cnss_confirmation_document_id && track?.cnss_confirmation_date === form.cnss_confirmation_date ? track.cnss_confirmation_verified_at : verificationMoment) : null,
    }
    try {
      if (form.cessation_confirmed && (!form.planned_cessation_date || (!form.cessation_source.trim() && !form.cessation_document_id))) throw new Error('Pour confirmer la cessation, renseignez sa date et une source ou une pièce du coffre RH.')
      if (form.seniority_verified && (!form.verified_seniority_start_date || form.verified_seniority_start_date !== employee?.hire_date)) throw new Error('La date d’ancienneté vérifiée doit correspondre à la date d’embauche enregistrée dans la fiche.')
      if (form.indemnity_convention_verified && (!form.indemnity_convention_name.trim() || !form.indemnity_convention_document_id)) throw new Error('Joignez au coffre RH la convention collective effectivement applicable avant de la confirmer.')
      if (form.salary_reference_verified && (!(evidencePayload.salary_reference_amount > 0) || !evidencePayload.salary_reference_source || !evidencePayload.salary_reference_document_id)) throw new Error('Le salaire de référence doit être positif, sourcé et relié à une pièce du coffre RH.')
      if (form.indemnity_base_verified && (!(evidencePayload.indemnity_base_amount >= 0) || !evidencePayload.indemnity_base_source || !evidencePayload.indemnity_base_document_id)) throw new Error('La base de calcul doit être vérifiée et reliée à une pièce du coffre RH.')
      if (form.indemnity_percentage_verified && (!(evidencePayload.indemnity_percentage >= 0 && evidencePayload.indemnity_percentage <= 100) || !evidencePayload.indemnity_percentage_source || !evidencePayload.indemnity_percentage_document_id)) throw new Error('Le pourcentage conventionnel doit être compris entre 0 et 100 et relié à sa source.')
      if (form.cnss_confirmation_verified && (!form.cnss_confirmation_date || !form.cnss_confirmation_document_id)) throw new Error('La confirmation CNSS doit comporter une date et une pièce du coffre RH.')
      if (kind === 'specific') {
        const inherited = specificForm.mode === 'inherit'
        const payload = {
          employee_id: employee.id, enterprise_id: enterpriseId,
          ...evidencePayload,
          regime: form.regime,
          insurance_months_reported: form.insurance_months_reported === '' ? null : Number(form.insurance_months_reported),
          insurance_months_source: form.insurance_months_source || null,
          statement_date: form.statement_date || null,
          statement_document_id: form.statement_document_id || null,
          planned_cessation_date: form.planned_cessation_date || null,
          birth_date_verified_at: verifiedBirthNow ? (track?.verified_birth_date === birthDate ? track.birth_date_verified_at : verificationMoment) : null,
          verified_birth_date: verifiedBirthNow ? birthDate : null,
          statement_verified_at: verifiedStatementNow ? verificationMoment : null,
          statement_verified_months: verifiedStatementNow ? (form.insurance_months_reported === '' ? null : Number(form.insurance_months_reported)) : null,
          statement_verified_source: verifiedStatementNow ? (form.insurance_months_source || null) : null,
          statement_verified_date: verifiedStatementNow ? (form.statement_date || null) : null,
          statement_verified_document_id: verifiedStatementNow ? (form.statement_document_id || null) : null,
          reminder_enabled: inherited ? null : specificForm.mode === 'on',
          reminder_lead_months: inherited || specificForm.mode === 'off' ? null : tableauMois(specificForm.lead_months),
        }
        if (payload.insurance_months_reported != null && (!Number.isInteger(payload.insurance_months_reported) || payload.insurance_months_reported < 0 || payload.insurance_months_reported > 1200)) throw new Error('Le nombre de mois doit être compris entre 0 et 1 200.')
        if (payload.insurance_months_reported != null && !payload.insurance_months_source) throw new Error('Précisez la source du nombre de mois d’assurance.')
        if (payload.reminder_enabled && !payload.reminder_lead_months?.length) throw new Error('Choisissez au moins une échéance pour ce rappel spécifique.')
        const { data, error: e } = await supabase.from('employee_retirement_tracking').upsert(payload, { onConflict: 'employee_id' }).select('*').single()
        if (e) throw e
        setTrack(data); setModal(null)
      } else {
        const { data, error: e } = await supabase.from('employee_retirement_tracking').upsert({
          employee_id: employee.id, enterprise_id: enterpriseId,
          ...evidencePayload,
          regime: form.regime,
          insurance_months_reported: form.insurance_months_reported === '' ? null : Number(form.insurance_months_reported),
          insurance_months_source: form.insurance_months_source || null,
          statement_date: form.statement_date || null,
          statement_document_id: form.statement_document_id || null,
          planned_cessation_date: form.planned_cessation_date || null,
          birth_date_verified_at: verifiedBirthNow ? (track?.verified_birth_date === birthDate ? track.birth_date_verified_at : verificationMoment) : null,
          verified_birth_date: verifiedBirthNow ? birthDate : null,
          statement_verified_at: verifiedStatementNow ? verificationMoment : null,
          statement_verified_months: verifiedStatementNow ? (form.insurance_months_reported === '' ? null : Number(form.insurance_months_reported)) : null,
          statement_verified_source: verifiedStatementNow ? (form.insurance_months_source || null) : null,
          statement_verified_date: verifiedStatementNow ? (form.statement_date || null) : null,
          statement_verified_document_id: verifiedStatementNow ? (form.statement_document_id || null) : null,
        }, { onConflict: 'employee_id' }).select('*').single()
        if (e) throw e
        setTrack(data); setModal(null)
      }
    } catch (e) { setError(e?.message || 'Enregistrement impossible.') }
    finally { setSaving(false) }
  }

  const verifiedFieldsCount = [Boolean(birthDate && track?.birth_date_verified_at && track?.verified_birth_date === birthDate), Boolean(cnssNumber), track?.insurance_months_reported != null, Boolean(track?.statement_date && track?.statement_document_id), Boolean(track?.statement_verified_at && track?.statement_verified_months === track?.insurance_months_reported && track?.statement_verified_source === track?.insurance_months_source && track?.statement_verified_date === track?.statement_date && track?.statement_verified_document_id === track?.statement_document_id)].filter(Boolean).length
  if (countryCode !== 'BJ') return null

  return <section className="rtr-section" aria-labelledby="rtr-titre">
    <header className="rtr-entete">
      <div><span className="rtr-surtitre">DOSSIER INDIVIDUEL · {employee?.enterprises?.country_name || 'BÉNIN'}</span><h3 id="rtr-titre" className="rtr-titre"><span className="rtr-drapeau" role="img" aria-label="Drapeau du Bénin"><BeninSvg hauteur={16} /></span>Retraite & CNSS</h3><p>Suivi préparatoire, distinct des cotisations de paie. Aucun droit n’est déclaré acquis par En-Check.</p></div>
    </header>

    {status === 'loading' ? <p className="rtr-etat"><Loader2 className="rtr-tourne" size={16} /> Chargement du dossier retraite…</p> : null}
    {status === 'error' ? <p className="rtr-erreur" role="alert">{error}</p> : null}
    {status === 'ready' && <>
      <div className="rtr-alerte" role="status">
        <CalendarClock size={19} aria-hidden="true" />
        <div><strong>{birthDateUnsaved ? 'Date modifiée à enregistrer' : classificationNaissance?.type === 'confirmed' ? 'Rappel retraite préparatoire' : classificationNaissance?.type === 'verify' ? 'Vérification RH à faire' : classificationNaissance?.type === 'year_only' ? 'Date complète à vérifier' : classificationNaissance?.type === 'missing' ? 'Date de naissance à renseigner' : nextReminder === 'due' ? 'Échéance de retraite à préparer' : nextReminder ? `Rappel préparatoire programmé · ${dateCourte(nextReminder)}` : 'Rappel retraite non programmé'}</strong>
          <span>{birthDateUnsaved ? 'Enregistrez d’abord la modification de la date de naissance dans la fiche employé; aucune échéance précise ne sera calculée à partir d’une donnée non enregistrée.' : classificationNaissance?.message || (ageDate ? `Repère de préparation : 60 ans, le ${dateCourte(ageDate)}. Ce seuil ne confirme pas l’ouverture d’un droit.` : birthDate ? 'Date de naissance non vérifiée : complétez la vérification RH pour confirmer l’échéance.' : 'Date de naissance à renseigner.')}</span>
          <span>Vérifiez le relevé de carrière et les mois d’assurance directement auprès de la CNSS.</span>
        </div>
      </div>
      <div className="rtr-interconnexions"><span><b>{verifiedFieldsCount}/5</b> repères vérifiés</span><span>Date naissance : {birthDate || 'à renseigner'}{birthDateUnsaved ? ' · modification à enregistrer' : ''} · CNSS : {cnssNumber || 'à renseigner'}</span><span className="rtr-sources">Références à consulter : <a href="https://cnss.bj/branches-des-pensions/la-pension-de-vieillesse/" target="_blank" rel="noreferrer">pension de vieillesse CNSS</a> · <a href="https://cnss.bj/branches-des-pensions/lallocation-de-vieillesse/" target="_blank" rel="noreferrer">allocation de vieillesse CNSS</a></span></div>
      <div className="rtr-grille">
        <label className="rtr-champ"><span>Régime de retraite</span><select disabled={!editable} value={form.regime} onChange={e => setForm({ ...form, regime: e.target.value })}><option value="cnss_general">CNSS · régime général (à confirmer)</option><option value="autre">Autre régime</option><option value="a_confirmer">À confirmer</option></select></label>
        <label className="rtr-champ"><span>Mois d’assurance selon relevé</span><input type="number" min="0" max="1200" step="1" placeholder="Ex. 180 — relevé CNSS, pas calcul paie" disabled={!editable} value={form.insurance_months_reported} onChange={e => setForm({ ...form, insurance_months_reported: e.target.value, statement_verified: false })} /></label>
        <label className="rtr-champ"><span>Source du nombre de mois</span><select disabled={!editable} value={form.insurance_months_source} onChange={e => setForm({ ...form, insurance_months_source: e.target.value, statement_verified: false })}><option value="">À préciser</option><option value="cnss_statement">Relevé CNSS consulté</option><option value="employee_report">Déclaré par le salarié</option><option value="other">Autre justificatif</option></select></label>
        <label className="rtr-champ"><span>Date du relevé de carrière</span><input type="date" disabled={!editable} value={form.statement_date} onChange={e => setForm({ ...form, statement_date: e.target.value, statement_verified: false })} /></label>
        <label className="rtr-champ rtr-large"><span>Relevé lié au coffre RH</span><select disabled={!editable} value={form.statement_document_id} onChange={e => setForm({ ...form, statement_document_id: e.target.value, statement_verified: false })}><option value="">Aucun document lié</option>{documents.map(d => <option value={d.id} key={d.id}>{d.file_name} · {dateCourte(d.created_at?.slice(0, 10))}</option>)}</select>{onOpenDocuments && <button type="button" className="rtr-lien" onClick={onOpenDocuments}>Ouvrir le coffre RH pour ajouter le relevé</button>}</label>
        <label className="rtr-champ"><span>Date de cessation envisagée</span><input type="date" disabled={!editable} value={form.planned_cessation_date} onChange={e => setForm({ ...form, planned_cessation_date: e.target.value })} /></label>
      </div>
      <div className="rtr-confirmations"><label><input type="checkbox" disabled={!editable || !birthDate || birthDateUnsaved} checked={form.birth_date_verified && (birthVerifiedTouched || track?.verified_birth_date === birthDate)} onChange={e => { setBirthVerifiedTouched(true); setForm({ ...form, birth_date_verified: e.target.checked }) }} /> Date de naissance vérifiée sur justificatif</label><label><input type="checkbox" disabled={!editable || !form.statement_date || !form.statement_document_id || form.insurance_months_reported === ''} checked={form.statement_verified} onChange={e => setForm({ ...form, statement_verified: e.target.checked })} /> Relevé de carrière vérifié par un humain</label></div>
      <section className="rtr-preparation" aria-labelledby="rtr-preparation-titre">
        <h4 id="rtr-preparation-titre">Contrôle préparatoire CNSS · sans décision de droit</h4>
        <p>{controlePension.message}</p>
        <ul>{controlePension.checks.map(check => <li key={check.id} data-ok={check.ok}>{check.ok ? '✓' : '○'} {check.label}</li>)}</ul>
        <div className="rtr-grille rtr-grille--evidence">
          <label className="rtr-check-ligne"><input type="checkbox" disabled={!editable || !form.planned_cessation_date} checked={form.cessation_confirmed} onChange={e => setForm({ ...form, cessation_confirmed: e.target.checked })} /> Je confirme humainement la date de cessation saisie ci-dessus</label>
          <label className="rtr-champ"><span>Source / référence de cessation</span><input disabled={!editable} value={form.cessation_source} onChange={e => setForm({ ...form, cessation_source: e.target.value, cessation_confirmed: false })} placeholder="Ex. lettre de départ, décision RH" /></label>
          <label className="rtr-champ"><span>Pièce de cessation · coffre RH</span><select disabled={!editable} value={form.cessation_document_id} onChange={e => setForm({ ...form, cessation_document_id: e.target.value, cessation_confirmed: false })}><option value="">Aucune pièce liée</option>{documents.map(d => <option key={d.id} value={d.id}>{d.file_name}</option>)}</select></label>
          <label className="rtr-champ"><span>Confirmation officielle CNSS · document</span><select disabled={!editable} value={form.cnss_confirmation_document_id} onChange={e => setForm({ ...form, cnss_confirmation_document_id: e.target.value, cnss_confirmation_verified: false })}><option value="">Aucune confirmation liée</option>{documents.map(d => <option key={d.id} value={d.id}>{d.file_name}</option>)}</select></label>
          <label className="rtr-champ"><span>Date de confirmation CNSS</span><input type="date" disabled={!editable} value={form.cnss_confirmation_date} onChange={e => setForm({ ...form, cnss_confirmation_date: e.target.value, cnss_confirmation_verified: false })} /></label>
        </div>
        <label className="rtr-confirm-inline"><input type="checkbox" disabled={!editable || !form.cnss_confirmation_document_id || !form.cnss_confirmation_date} checked={form.cnss_confirmation_verified} onChange={e => setForm({ ...form, cnss_confirmation_verified: e.target.checked })} /> Confirmation officielle CNSS examinée par un humain (cela ne transforme pas En-Check en décisionnaire)</label>
      </section>

      <section className="rtr-preparation rtr-indemnite" aria-labelledby="rtr-indemnite-titre">
        <h4 id="rtr-indemnite-titre">Indemnité de départ à la retraite · distincte de la pension</h4>
        <p>Estimation uniquement à partir d’une convention réellement applicable et de données vérifiées. Le pourcentage doit être repris du barème conventionnel après contrôle de l’âge et de l’ancienneté; aucun taux n’est deviné.</p>
        <div className="rtr-grille rtr-grille--evidence">
          <label className="rtr-champ"><span>Convention applicable</span><input disabled={!editable} value={form.indemnity_convention_name} onChange={e => setForm({ ...form, indemnity_convention_name: e.target.value, indemnity_convention_verified: false })} placeholder="Convention de l’entreprise / salarié" /></label>
          <label className="rtr-champ"><span>Pièce de la convention · coffre RH</span><select disabled={!editable} value={form.indemnity_convention_document_id} onChange={e => setForm({ ...form, indemnity_convention_document_id: e.target.value, indemnity_convention_verified: false })}><option value="">Choisir le document probant</option>{documents.map(d => <option key={d.id} value={d.id}>{d.file_name}</option>)}</select></label>
          <label className="rtr-champ"><span>Date d’ancienneté (fiche employé)</span><input type="date" disabled={!editable} value={form.verified_seniority_start_date} onChange={e => setForm({ ...form, verified_seniority_start_date: e.target.value, seniority_verified: false })} /></label>
          <label className="rtr-champ"><span>Salaire global mensuel moyen · FCFA</span><input type="number" min="1" step="1" disabled={!editable} value={form.salary_reference_amount} onChange={e => setForm({ ...form, salary_reference_amount: e.target.value, salary_reference_verified: false })} placeholder="Ex. 300000 · à justifier" /></label>
          <label className="rtr-champ"><span>Source du salaire de référence</span><input disabled={!editable} value={form.salary_reference_source} onChange={e => setForm({ ...form, salary_reference_source: e.target.value, salary_reference_verified: false })} placeholder="Période et pièces utilisées" /></label>
          <label className="rtr-champ"><span>Justificatif salaire · coffre RH</span><select disabled={!editable} value={form.salary_reference_document_id} onChange={e => setForm({ ...form, salary_reference_document_id: e.target.value, salary_reference_verified: false })}><option value="">Choisir une pièce</option>{documents.map(d => <option key={d.id} value={d.id}>{d.file_name}</option>)}</select></label>
          <label className="rtr-champ"><span>Base d’indemnité de licenciement · FCFA</span><input type="number" min="0" step="1" disabled={!editable} value={form.indemnity_base_amount} onChange={e => setForm({ ...form, indemnity_base_amount: e.target.value, indemnity_base_verified: false })} placeholder="Base calculée et vérifiée" /></label>
          <label className="rtr-champ"><span>Source et calcul de la base</span><input disabled={!editable} value={form.indemnity_base_source} onChange={e => setForm({ ...form, indemnity_base_source: e.target.value, indemnity_base_verified: false })} placeholder="Barème, ancienneté, salaire" /></label>
          <label className="rtr-champ"><span>Pièce justifiant la base · coffre RH</span><select disabled={!editable} value={form.indemnity_base_document_id} onChange={e => setForm({ ...form, indemnity_base_document_id: e.target.value, indemnity_base_verified: false })}><option value="">Choisir une pièce</option>{documents.map(d => <option key={d.id} value={d.id}>{d.file_name}</option>)}</select></label>
          <label className="rtr-champ"><span>Pourcentage conventionnel vérifié (%)</span><input type="number" min="0" max="100" step="0.001" disabled={!editable} value={form.indemnity_percentage} onChange={e => setForm({ ...form, indemnity_percentage: e.target.value, indemnity_percentage_verified: false })} placeholder="Aucun taux par défaut" /></label>
          <label className="rtr-champ"><span>Article / tranche d’âge et d’ancienneté</span><input disabled={!editable} value={form.indemnity_percentage_source} onChange={e => setForm({ ...form, indemnity_percentage_source: e.target.value, indemnity_percentage_verified: false })} placeholder="Référence exacte du barème vérifié" /></label>
          <label className="rtr-champ"><span>Pièce du barème · coffre RH</span><select disabled={!editable} value={form.indemnity_percentage_document_id} onChange={e => setForm({ ...form, indemnity_percentage_document_id: e.target.value, indemnity_percentage_verified: false })}><option value="">Choisir une pièce</option>{documents.map(d => <option key={d.id} value={d.id}>{d.file_name}</option>)}</select></label>
        </div>
        <div className="rtr-confirmations">
          <label><input type="checkbox" disabled={!editable || !form.indemnity_convention_document_id} checked={form.indemnity_convention_verified} onChange={e => setForm({ ...form, indemnity_convention_verified: e.target.checked })} /> Convention applicable vérifiée</label>
          <label><input type="checkbox" disabled={!editable || !employee?.hire_date} checked={form.seniority_verified} onChange={e => setForm({ ...form, seniority_verified: e.target.checked })} /> Ancienneté comparée à la date d’embauche de la fiche</label>
          <label><input type="checkbox" disabled={!editable || !form.salary_reference_document_id} checked={form.salary_reference_verified} onChange={e => setForm({ ...form, salary_reference_verified: e.target.checked })} /> Salaire de référence vérifié</label>
          <label><input type="checkbox" disabled={!editable || !form.indemnity_base_document_id} checked={form.indemnity_base_verified} onChange={e => setForm({ ...form, indemnity_base_verified: e.target.checked })} /> Base d’indemnité vérifiée</label>
          <label><input type="checkbox" disabled={!editable || !form.indemnity_percentage_document_id} checked={form.indemnity_percentage_verified} onChange={e => setForm({ ...form, indemnity_percentage_verified: e.target.checked })} /> Pourcentage conventionnel vérifié après contrôle âge / ancienneté</label>
        </div>
        {estimationIndemnite.available ? <div className="rtr-estimation"><strong>Estimation indicative à vérifier : {new Intl.NumberFormat('fr-FR').format(estimationIndemnite.amount)} FCFA</strong><span>Formule appliquée : {estimationIndemnite.formula}. Plancher de trois mois selon le repère conventionnel fourni.</span><span>{estimationIndemnite.note}</span></div> : <div className="rtr-estimation rtr-estimation--attente"><strong>Pas de montant calculé</strong><span>{estimationIndemnite.note}</span><small>Éléments à documenter : {estimationIndemnite.missing.join(' · ') || 'aucune donnée vérifiée disponible'}.</small></div>}
      </section>

      {audit.length > 0 && <section className="rtr-historique" aria-label="Historique des vérifications retraite"><h4>Historique des vérifications et corrections</h4><ol>{audit.map(item => <li key={item.id}><time dateTime={item.changed_at}>{dateCourte(item.changed_at.slice(0, 10))} · {new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(item.changed_at))}</time><span>{changementsAudit(item)} · auteur admin enregistré{item.changed_by ? ` (${item.changed_by.slice(0, 8)}…)` : ''}</span></li>)}</ol></section>}
      <div className="rtr-bas"><p><Info size={14} /> Les bulletins et cotisations déclarées dans En-Check ne remplacent pas le relevé CNSS. Le calcul de droits et l’admissibilité doivent être confirmés par la Caisse.</p><div className="rtr-actions"><button type="button" className="rtr-bouton rtr-bouton--secondaire" onClick={ouvrirRappelSpecifique} disabled={!editable}>Rappel spécifique</button><button type="button" className="rtr-bouton" onClick={() => save('tracking')} disabled={!editable || saving}>{saving ? 'Enregistrement…' : 'Enregistrer le suivi'}</button></div></div>
    </>}

    {modal === 'specific' && <ModalReglage title={`Rappel retraite · ${employee?.first_name || ''} ${employee?.last_name || ''}`} onClose={() => setModal(null)} onSave={() => save('specific')} busy={saving} error={error}>
      <p className="rtr-description-modal">Ce réglage individuel remplace le réglage général uniquement pour cette personne.</p><label className="rtr-champ"><span>Règle de rappel</span><select value={specificForm.mode} onChange={e => setSpecificForm({ ...specificForm, mode: e.target.value })}><option value="inherit">Utiliser le réglage général</option><option value="on">Activer un rappel spécifique</option><option value="off">Désactiver pour cet employé</option></select></label>
      {specificForm.mode === 'on' && <fieldset className="rtr-echeances"><legend>Échéances spécifiques</legend>{ECHEANCES.map(n => <label key={n}><input type="checkbox" checked={specificForm.lead_months.includes(n)} onChange={() => toggleMois(setSpecificForm, specificForm.lead_months, n)} />{moisLibelle(n)}</label>)}</fieldset>}
      <p className="rtr-note">Destinataires : l’entreprise reçoit le rappel dans le dossier RH; l’affichage au salarié suit le réglage général de l’entreprise.</p>
    </ModalReglage>}
  </section>
}
