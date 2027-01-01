// Ouvre la fiche d'un employé depuis n'importe quel nom, sans quitter la page.
// Charge la ligne complète (les listes n'en portent qu'une partie), puis affiche
// FicheEmployeModal. À poser au niveau du composant, puis rendre `modale` dans le JSX.
import { useCallback, useState } from 'react'
import FicheEmployeModal from '../components/FicheEmployeModal'
import { chargerEmployeComplet } from '../services/employeComplet'

export default function useFicheEmploye({ canEdit = true, onSaved } = {}) {
  const [fiche, setFiche] = useState(null)

  const ouvrir = useCallback(async (employe) => {
    try {
      const complet = await chargerEmployeComplet(employe?.id)
      if (complet) setFiche({ employee: complet })
    } catch (erreur) {
      console.error('[fiche employé] ouverture impossible', erreur)
    }
  }, [])

  const modale = fiche ? (
    <FicheEmployeModal
      employee={fiche.employee}
      canEdit={canEdit}
      onClose={() => setFiche(null)}
      onSaved={onSaved}
    />
  ) : null

  return { ouvrir, modale }
}
