import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { choixPlanningPayload, enregistrerChoixPlanning } from './choixPlanningFiche'
import { ModaleHoraireCollaborateur, ModaleModelePlanning } from './ModalesPlanning'
import ModaleSemaineConnectee from './preparation/ModaleSemaineConnectee'
import ModaleSemaineBrouillon from './preparation/ModaleSemaineBrouillon'
import '../../pages/PlanningAfroTech.css'
import '../../pages/PlanningPostIt.css'

const jours = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'].map((nom, i) => ({ id: i + 1, nom, court: nom.slice(0, 3) }))
const couleurs = [
  { id: 'copper', label: 'Cuivre', value: '#B56235' }, { id: 'amber', label: 'Ambre', value: '#D97706' },
  { id: 'emerald', label: 'Émeraude', value: '#10B981' }, { id: 'indigo', label: 'Indigo', value: '#4F46E5' },
  { id: 'violet', label: 'Violet', value: '#7C3AED' }, { id: 'ocean', label: 'Océan', value: '#0E7490' },
  { id: 'rubis', label: 'Rubis', value: '#BE123C' }, { id: 'ardoise', label: 'Ardoise', value: '#475569' },
]
const temps = v => v?.slice(0, 5) || ''
const initialModele = enterpriseId => ({ enterprise_id: enterpriseId, name: '', start_time: '', end_time: '', break_start: '', break_end: '', has_break: false, work_days: [], late_tolerance_minutes: '', is_default: false })
function formDepuis(a, id) {
  return { employee_id: id || 'brouillon', mode: a ? (a.use_custom_hours ? 'personnel' : a.schedule_id ? 'modele' : 'general') : '',
    schedule_id: a?.schedule_id || '', use_custom_hours: Boolean(a?.use_custom_hours), custom_start_time: temps(a?.custom_start_time), custom_end_time: temps(a?.custom_end_time),
    custom_break_start: temps(a?.custom_break_start), custom_break_end: temps(a?.custom_break_end), custom_has_break: a?.custom_has_break ?? false,
    custom_work_days: a?.custom_work_days || [], custom_color: a?.custom_color || couleurs[0].value }
}
export default function PlanningDepuisFiche({ enterpriseId, employeeId, employeeName, darkMode, canEdit, brouillon, onDraft, onClose, semaineVersionneeInterne = false }) {
  const [etat, setEtat] = useState({ loading: true, error: false, models: [], assignment: null, can_create: false, can_update: false })
  const [form, setForm] = useState(null)
  const [modelForm, setModelForm] = useState(() => initialModele(enterpriseId))
  const [showModel, setShowModel] = useState(false)
  const [busy, setBusy] = useState(false)
  const racine = useRef(null)
  useEffect(() => {
    if (semaineVersionneeInterne && canEdit) return undefined
    let actif = true
    supabase.rpc('encheck_fiche_planning_catalogue', { p_enterprise: enterpriseId, p_employee: employeeId || null }).then(({ data, error }) => {
      if (!actif) return
      if (error || !data || !Array.isArray(data.models)) { setEtat(prev => ({ ...prev, loading: false, error: true })); return }
      setEtat({ ...data, loading: false, error: false })
      setForm(brouillon?.form || formDepuis(data.assignment, employeeId))
    }).catch(() => { if (actif) setEtat(prev => ({ ...prev, loading: false, error: true })) })
    return () => { actif = false }
  }, [enterpriseId, employeeId, brouillon, semaineVersionneeInterne, canEdit])
  useEffect(() => {
    const ancien = document.activeElement
    return () => ancien?.focus?.()
  }, [])
  useEffect(() => {
    if (etat.loading) return
    const boites = racine.current?.querySelectorAll('.sk-modal-box') || []
    const boite = boites[boites.length - 1]
    boite?.querySelector('button:not([disabled])')?.focus()
  }, [etat.loading, showModel])
  const close = () => { if (!busy) onClose() }
  const keyboard = e => {
    if (e.key === 'Escape') { e.stopPropagation(); if (showModel) setShowModel(false); else close() }
    if (e.key === 'Tab') {
      const boites = racine.current?.querySelectorAll('.sk-modal-box') || []
      const boite = boites[boites.length - 1]
      const elems = [...(boite?.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])') || [])].filter(el => el.getClientRects().length)
      if (elems.length && e.shiftKey && (document.activeElement === elems[0] || !boite.contains(document.activeElement))) { e.preventDefault(); elems.at(-1).focus() }
      else if (elems.length && !e.shiftKey && (document.activeElement === elems.at(-1) || !boite.contains(document.activeElement))) { e.preventDefault(); elems[0].focus() }
    }
  }
  const sauvegarder = async () => {
    if (semaineVersionneeInterne) { toast.error('Ce formulaire utilise les anciens horaires et ne peut pas être enregistré dans ce parcours de recette.'); return }
    if (busy) return
    const { erreurs, payload } = choixPlanningPayload(form, enterpriseId, employeeId, etat.models)
    if (erreurs.length) { toast.error(erreurs[0]); return }
    if (form.mode === 'general' && etat.models.filter(m => m.is_active === true && m.is_default === true && !m.valide_du && !m.valide_au).length !== 1) { toast.error('Le planning général est absent ou ambigu.'); return }
    if (!employeeId) { onDraft({ form, payload }); onClose(); return }
    setBusy(true)
    try { await enregistrerChoixPlanning(payload, employeeId); toast.success('Horaire habituel enregistré'); onClose() }
    catch { toast.error('Enregistrement impossible. Vérifiez vos droits et les horaires.') }
    finally { setBusy(false) }
  }
  const creerModele = async () => {
    if (semaineVersionneeInterne) { toast.error('Les anciens modèles ne peuvent pas être créés dans ce parcours de recette.'); return }
    if (busy) return
    const fake = { ...formDepuis(null, 'brouillon'), mode: 'personnel', custom_start_time: modelForm.start_time, custom_end_time: modelForm.end_time, custom_has_break: modelForm.has_break, custom_break_start: modelForm.break_start, custom_break_end: modelForm.break_end, custom_work_days: modelForm.work_days }
    const test = choixPlanningPayload(fake, enterpriseId, null, [])
    if (!modelForm.name.trim() || test.erreurs.length) { toast.error(!modelForm.name.trim() ? 'Indiquez le nom du modèle.' : test.erreurs[0]); return }
    setBusy(true)
    try {
      const { data, error } = await supabase.rpc('encheck_fiche_planning_modele_creer', { p_enterprise: enterpriseId, p_modele: modelForm })
      if (error || !data) throw error || new Error('Création impossible')
      const modele = { ...modelForm, id: data, enterprise_id: enterpriseId, is_active: true, is_default: false }
      setEtat(prev => ({ ...prev, models: [...prev.models, modele] }))
      setForm(prev => ({ ...prev, mode: 'modele', use_custom_hours: false, schedule_id: data }))
      setShowModel(false); toast.success('Modèle créé, sans modifier le planning général.')
    } catch { toast.error('Création impossible. Vérifiez vos droits et les horaires.') }
    finally { setBusy(false) }
  }
  if (semaineVersionneeInterne && canEdit) return <div data-theme={darkMode ? 'dark' : 'light'}>
    {employeeId ? <ModaleSemaineConnectee key={`${enterpriseId}:${employeeId}`} client={supabase} enterpriseId={enterpriseId} employeeId={employeeId} onClose={onClose} /> :
      <ModaleSemaineBrouillon key={enterpriseId} client={supabase} enterpriseId={enterpriseId} brouillon={brouillon} onDraft={onDraft} onClose={onClose} />}
  </div>
  const autorise = canEdit && (employeeId && etat.assignment ? etat.can_update : etat.can_create)
  return <div ref={racine} className="sk-plan-page--postit fiche-planning-partage" data-theme={darkMode ? 'dark' : 'light'} onKeyDownCapture={keyboard} onKeyDown={e => e.stopPropagation()}>
    {etat.loading || etat.error || !autorise ? <div className="sk-modal-backdrop"><section className="sk-modal-box" role="dialog" aria-modal="true" aria-label="Planning de la personne"><div className="sk-modal-head"><h2 className="sk-modal-title">Planning de la personne</h2><button type="button" className="sk-back-btn" onClick={close} aria-label="Fermer">×</button></div><div className="sk-modal-body"><p>{etat.loading ? 'Lecture du planning…' : etat.error ? 'Planning indisponible avec ce compte. Vérifiez l’activation et vos droits.' : 'Vous ne disposez pas du droit de modifier ces horaires.'}</p></div></section></div> : <>
      <ModaleHoraireCollaborateur fiche brouillon={!employeeId} showEmployeeScheduleModal setShowEmployeeScheduleModal={v => { if (!v) close() }} editingEmployeeSchedule={etat.assignment} cellEditContext={null} jourViseParLaCase={() => ''} employeeScheduleForm={form} setEmployeeScheduleForm={setForm}
        filteredEmployees={[{ id: employeeId || 'brouillon', first_name: employeeName || 'Nouvelle personne', last_name: '', matricule: '' }]} filteredPlannings={etat.models} formatTime={v => temps(v) || '--:--'} formatDuration={() => 'horaire entreprise'} joursSemaine={jours}
        toggleCustomJour={id => setForm(p => ({ ...p, custom_work_days: p.custom_work_days.includes(id) ? p.custom_work_days.filter(j => j !== id) : [...p.custom_work_days, id] }))}
        ENCHECK_COLOR_PALETTE={couleurs} TEINTE_PAR_DEFAUT={couleurs[0].value} handleRetirerTeinteDeLaCase={() => {}} handleSaveEmployeeSchedule={sauvegarder} ouvrirModele={etat.can_create ? () => { setModelForm(initialModele(enterpriseId)); setShowModel(true) } : null} />
      {showModel && <div className="fiche-planning-modele"><ModaleModelePlanning fiche showModal setShowModal={setShowModel} editingPlanning={null} formData={modelForm} setFormData={setModelForm} admin={null} entreprises={[]} joursSemaine={jours} toggleJour={id => setModelForm(p => ({ ...p, work_days: p.work_days.includes(id) ? p.work_days.filter(j => j !== id) : [...p.work_days, id] }))} confirmDelete={() => {}} handleSave={creerModele} /></div>}
    </>}
  </div>
}
