import './PlanningVisibilityControls.css'

/** Ces commandes restent hors des panneaux qu'elles masquent. */
export default function PlanningVisibilityControls({ modelesMasques, filtresMasques, onModelesChange, onFiltresChange }) {
  return (
    <div className="sk-visibility-controls" role="group" aria-label="Visibilité des sections du planning">
      {[
        { id: 'sk-planning-modeles', label: 'Masquer les modèles', checked: modelesMasques, onChange: onModelesChange },
        { id: 'sk-planning-filtres', label: 'Masquer les filtres', checked: filtresMasques, onChange: onFiltresChange },
      ].map(({ id, label, checked, onChange }) => (
        <label className="sk-visibility-choice" key={id}>
          <input type="checkbox" role="switch" aria-label={label} aria-controls={id} checked={checked} onChange={event => onChange(event.target.checked)} />
          <span className="sk-visibility-track" aria-hidden="true" />
          <span>{label}</span>
          <span className="sk-visibility-state">{checked ? 'Activé' : 'Désactivé'}</span>
        </label>
      ))}
    </div>
  )
}
