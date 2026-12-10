import { useEffect, useMemo, useState } from 'react'
import OrganigrammeVue from './OrganigrammeVue'

const LISTE_VIDE = []

/** Une seule modale, dont le contenu bascule entre consultation et organisation. */
export default function OrganigrammeModal({
  enterpriseId,
  employes = LISTE_VIDE,
  initialEmployeeId = '',
  onClose,
  onEdit,
  onChanged,
}) {
  const [configurationInitiale, setConfigurationInitiale] = useState(null)
  const employees = useMemo(() => employes.filter((person) =>
    person.enterprise_id === enterpriseId && person.is_active !== false), [employes, enterpriseId])

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose?.()
    }
    // Capture avant la fiche située dessous : une touche Échap ne ferme qu’une couche.
    document.addEventListener('keydown', closeOnEscape, true)
    return () => document.removeEventListener('keydown', closeOnEscape, true)
  }, [onClose])

  const ouvrirConfiguration = (employeeId = '') => {
    setConfigurationInitiale(employeeId || initialEmployeeId || 'true')
  }

  return (
    <OrganigrammeVue
      modal
      enterpriseId={enterpriseId}
      employes={employees}
      initialEmployeeId={initialEmployeeId}
      configurationInitiale={configurationInitiale}
      onConfigure={ouvrirConfiguration}
      onCloseConfiguration={() => setConfigurationInitiale(null)}
      onChanged={onChanged}
      onEdit={onEdit}
      onClose={onClose}
    />
  )
}
