import OrganigrammeVue from './OrganigrammeVue'

/** L'organigramme, dans une modale. Il ne fait que MONTRER (12/12/2026) :
 *  le rattachement se règle dans la fiche employé, par le bouton liaison.
 *  Il garde donc le nom du service et rien d'autre — plus de mode
 *  « Organiser », plus de colonne de formulaire. */
export default function OrganigrammeModal({
  enterpriseId,
  nomEntreprise = '',
  employes = [],
  initialEmployeeId = '',
  onClose,
  onEdit,
  onLiaison,
  onVoirFiche,
  onChanged,
}) {
  return (
    <OrganigrammeVue
      modal
      enterpriseId={enterpriseId}
      nomEntreprise={nomEntreprise}
      employes={employes}
      initialEmployeeId={initialEmployeeId}
      onEdit={onEdit}
      onLiaison={onLiaison}
      onVoirFiche={onVoirFiche}
      onChanged={onChanged}
      onClose={onClose}
    />
  )
}
