import './NomEmployeFiche.css'
// Le nom d'un employé qui ouvre sa fiche sans quitter la page.
// Le clic ne doit pas plier/déplier le <summary> qui le contient.
export default function NomEmployeFiche({ employee, surOuvrir, className = '', children }) {
  const libelle = children ?? `${employee?.first_name || ''} ${employee?.last_name || ''}`.trim()
  if (typeof surOuvrir !== 'function') return <span className={className}>{libelle}</span>
  return (
    <button
      type="button"
      className={`nom-employe-fiche ${className}`.trim()}
      title="Ouvrir la fiche de l’employé"
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        surOuvrir(employee)
      }}
    >
      {libelle}
    </button>
  )
}
