import { useEffect, useRef, useState } from 'react'
import EquipesVue from './equipes/EquipesVue'
import { supabase } from '../lib/supabase'
import { resumerHoraireHabituel } from '../lib/resumeHoraireFiche'
import '../pages/EquipesTaches.css'

// Les fenêtres d'équipe conservent leurs propres formulaires et services.
// Le chargement est borné à l'entreprise de la personne, même depuis Pointages.
function EquipesFiche({ enterpriseId }) {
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
  if (etat.loading) return <p>Chargement des personnes…</p>
  if (etat.error) return <p>Impossible de charger les personnes de cette entreprise.</p>
  return <EquipesVue enterpriseId={enterpriseId} employes={etat.employees} />
}

function PlanningFiche({ enterpriseId, employeeId }) {
  const [etat, setEtat] = useState({ loading: true, data: null, error: false })
  useEffect(() => {
    let actif = true
    supabase.rpc('encheck_fiche_horaire_lire', { p_enterprise: enterpriseId, p_employee: employeeId })
      .then(({ data, error }) => {
        if (actif) setEtat({ loading: false, data, error: Boolean(error || !data) })
      }).catch(() => { if (actif) setEtat({ loading: false, data: null, error: true }) })
    return () => { actif = false }
  }, [enterpriseId, employeeId])
  if (etat.loading) return <p>Lecture du planning…</p>
  if (etat.error) return <p>Planning indisponible avec ce compte.</p>
  if (etat.data.enabled === false) return <p>Planning non activé pour cette entreprise.</p>
  if (etat.data.enabled !== true || !Array.isArray(etat.data.models) || !Array.isArray(etat.data.assignments)) return <p>Les données du planning sont incomplètes. Réessayez plus tard.</p>
  const modeles = etat.data.models
  return <>
    <h3>Horaire habituel</h3>
    <p>{resumerHoraireHabituel(etat.data)}</p>
    <p>Cette lecture ne comprend pas les absences ni les adaptations d’une journée.</p>
    <h3>Modèles de l’entreprise</h3>
    {modeles.length ? <ul>{modeles.map(m => <li key={m.id}>{m.name} {m.is_default ? '· général' : ''}</li>)}</ul> : <p>Aucun modèle visible.</p>}
    <p>La modification et la création d’horaires ne sont pas encore disponibles dans cette fenêtre. Les écritures actuelles peuvent aussi changer des périodes antérieures ; aucun historique fiable n’est garanti.</p>
  </>
}

export default function FicheSousModale({ type, enterpriseId, employeeId, darkMode, onClose }) {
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
  return <div className="fiche-sous-voile" data-theme={darkMode ? 'dark' : 'light'} onKeyDownCapture={clavier} onKeyDown={e => e.stopPropagation()}>
    <section className="fiche-sous-feuille" role="dialog" aria-modal="true" aria-label={type === 'equipes' ? 'Gestion des équipes officielles' : 'Planning de la personne'} ref={panneau}>
      <header className="fiche-sous-entete"><h2>{type === 'equipes' ? 'Équipes officielles' : 'Planning de la personne'}</h2><button ref={fermer} type="button" onClick={onClose} aria-label="Fermer la fenêtre">×</button></header>
      <div className="fiche-sous-contenu">{type === 'equipes' ? <EquipesFiche enterpriseId={enterpriseId} /> : <PlanningFiche enterpriseId={enterpriseId} employeeId={employeeId} />}</div>
    </section>
  </div>
}
