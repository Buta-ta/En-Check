import { useEffect, useRef, useState } from 'react'
import EquipesVue from './equipes/EquipesVue'
import { supabase } from '../lib/supabase'
import PlanningDepuisFiche from './planning/PlanningDepuisFiche'
import { getTeams } from '../services/teamService'
import FeatureService, { FEATURES } from '../services/featureService'
import '../pages/EquipesTaches.css'

// Les fenêtres d'équipe conservent leurs propres formulaires et services.
// Le chargement est borné à l'entreprise de la personne, même depuis Pointages.
function EquipesFiche({ enterpriseId, employeeId, equipeDraft, onEquipeDraft }) {
  const [revisionEquipes, setRevisionEquipes] = useState(0)
  const [teams, setTeams] = useState({ loading: !employeeId, data: [], error: false })
  const [etat, setEtat] = useState({ loading: true, employees: [], error: false })
  useEffect(() => {
    let actif = true
    supabase.from('employees').select('id, enterprise_id, first_name, last_name, photo_url, position, department, is_active')
      .eq('enterprise_id', enterpriseId).eq('is_active', true).order('first_name')
      .then(({ data, error }) => {
        if (actif) setEtat({ loading: false, employees: data || [], error: Boolean(error) })
      }).catch(() => { if (actif) setEtat({ loading: false, employees: [], error: true }) })
    return () => { actif = false }
  }, [enterpriseId])
  useEffect(() => {
    if (employeeId) return undefined
    let actif = true
    const charger = async () => {
      try {
        let admin = {}
        try { admin = JSON.parse(localStorage.getItem('admin') || '{}') } catch { /* session absente */ }
        if (admin.role !== 'super_admin' && !await FeatureService.hasFeature(enterpriseId, FEATURES.GESTION_EQUIPES)) throw new Error('Option indisponible')
        const { data, error } = await getTeams(enterpriseId)
        if (error || !Array.isArray(data)) throw error || new Error('Liste indisponible')
        if (actif) setTeams({ loading: false, data, error: false })
      } catch { if (actif) setTeams({ loading: false, data: [], error: true }) }
    }
    charger()
    return () => { actif = false }
  }, [enterpriseId, employeeId, revisionEquipes])
  if (etat.loading) return <p>Chargement des personnes…</p>
  if (etat.error) return <p>Impossible de charger les personnes de cette entreprise.</p>
  return <>
    {!employeeId && <section className="fiche-equipes-brouillon"><h3>Équipes de la nouvelle personne</h3><p>Choisissez les équipes à attribuer à l’enregistrement de la fiche.</p>
      {teams.loading ? <p>Chargement des équipes…</p> : teams.error ? <p>Liste des équipes indisponible.</p> : !teams.data.length ? <p>Aucune équipe disponible. Créez une équipe ci-dessous.</p> : teams.data.map(e => <label key={e.id}><input type="checkbox" checked={equipeDraft?.enterpriseId === enterpriseId && equipeDraft.ids.includes(e.id)} onChange={event => { const ids = equipeDraft?.enterpriseId === enterpriseId ? equipeDraft.ids : []; onEquipeDraft({ enterpriseId, ids: event.target.checked ? [...ids, e.id] : ids.filter(id => id !== e.id) }) }} /> {e.name}</label>)}
    </section>}
    <EquipesVue enterpriseId={enterpriseId} employes={etat.employees} onTeamsChanged={() => setRevisionEquipes(n => n + 1)} />
  </>
}

export default function FicheSousModale({ type, enterpriseId, employeeId, employeeName, darkMode, canEdit, onClose, brouillonPlanning, onDraftPlanning, equipeDraft, onEquipeDraft, semaineVersionneeInterne = false }) {
  const panneau = useRef(null)
  const fermer = useRef(null)
  useEffect(() => {
    const ancienFocus = document.activeElement
    fermer.current?.focus()
    return () => ancienFocus?.focus?.()
  }, [])
  const clavier = e => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      // Les modales de la vue Équipes sont imbriquées : fermer d'abord la
      // plus haute, sans perdre le travail dans la fiche ni la vue des équipes.
      const sousFenetre = panneau.current?.querySelector('.eqm-voile')
      if (sousFenetre) {
        const bouton = sousFenetre.querySelector('button[aria-label="Fermer"]') || [...sousFenetre.querySelectorAll('button')].find(b => /^(Annuler|Fermer)$/.test(b.textContent.trim()))
        bouton?.click()
      } else onClose()
    }
    if (e.key === 'Tab') {
      const zone = panneau.current?.querySelector('.eqm-voile') || panneau.current
      const elements = [...(zone?.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])') || [])].filter(el => el.getClientRects().length)
      if (!elements.length) return
      const premier = elements[0], dernier = elements[elements.length - 1]
      if (e.shiftKey && (document.activeElement === premier || !zone.contains(document.activeElement))) { e.preventDefault(); dernier.focus() }
      else if (!e.shiftKey && (document.activeElement === dernier || !zone.contains(document.activeElement))) { e.preventDefault(); premier.focus() }
    }
  }
  if (type === 'planning') return <PlanningDepuisFiche enterpriseId={enterpriseId} employeeId={employeeId} employeeName={employeeName} darkMode={darkMode} canEdit={canEdit} brouillon={brouillonPlanning} onDraft={onDraftPlanning} onClose={onClose} semaineVersionneeInterne={semaineVersionneeInterne} />
  return <div className="fiche-sous-voile" data-theme={darkMode ? 'dark' : 'light'} onKeyDownCapture={clavier} onKeyDown={e => e.stopPropagation()}>
    <section className="fiche-sous-feuille" role="dialog" aria-modal="true" aria-label={type === 'equipes' ? 'Gestion des équipes officielles' : 'Planning de la personne'} ref={panneau}>
      <header className="fiche-sous-entete"><h2>{type === 'equipes' ? 'Équipes officielles' : 'Planning de la personne'}</h2><button ref={fermer} type="button" onClick={onClose} aria-label="Fermer la fenêtre">×</button></header>
      <div className="fiche-sous-contenu"><EquipesFiche enterpriseId={enterpriseId} employeeId={employeeId} equipeDraft={equipeDraft} onEquipeDraft={onEquipeDraft} /></div>
    </section>
  </div>
}
