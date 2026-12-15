import { useCallback, useEffect, useState } from 'react'

const PREFIXE = 'voyants_clignotement_'
const EVENEMENT = 'encheck-voyants-preference'

function lire(id) {
  if (!id) return true
  try { return localStorage.getItem(PREFIXE + id) !== 'false' } catch { return true }
}

// Préférence propre au compte et à ce navigateur ; jamais dans les données entreprise.
export default function useClignotementVoyants(id) {
  const [actif, setActif] = useState(() => lire(id))
  const [erreur, setErreur] = useState(false)
  useEffect(() => {
    const actualiser = () => setActif(lire(id))
    actualiser()
    window.addEventListener('storage', actualiser)
    window.addEventListener(EVENEMENT, actualiser)
    return () => {
      window.removeEventListener('storage', actualiser)
      window.removeEventListener(EVENEMENT, actualiser)
    }
  }, [id])
  const modifier = useCallback((valeur) => {
    if (!id) { setErreur(true); return }
    try {
      localStorage.setItem(PREFIXE + id, String(valeur))
      setErreur(false)
      setActif(valeur)
      window.dispatchEvent(new Event(EVENEMENT))
    } catch { setErreur(true) }
  }, [id])
  return { actif, modifier, erreur }
}
