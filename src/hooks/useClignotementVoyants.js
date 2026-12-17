import { useCallback, useState, useSyncExternalStore } from 'react'

const PREFIXE = 'voyants_clignotement_'
const EVENEMENT = 'encheck-voyants-preference'
const MODES = ['cadre', 'personnage', 'fixe']
function lire(id) {
  if (!id) return 'cadre'
  try {
    const valeur = localStorage.getItem(PREFIXE + id)
    return valeur === 'personnage' ? 'personnage' : valeur === 'false' ? 'fixe' : 'cadre'
  } catch { return 'cadre' }
}

// Same personal key as before: true/false stay compatible; personnage is the
// third exclusive value. One atomic write, never two independent switches.
export default function useClignotementVoyants(id) {
  const [echec, setEchec] = useState(null)
  const subscribe = useCallback(listener => {
    const actualiser = event => {
      if (event.type !== 'storage' || event.key === null || event.key === PREFIXE + id) listener()
    }
    window.addEventListener('storage', actualiser)
    window.addEventListener(EVENEMENT, actualiser)
    return () => {
      window.removeEventListener('storage', actualiser)
      window.removeEventListener(EVENEMENT, actualiser)
    }
  }, [id])
  const snapshot = useCallback(() => lire(id), [id])
  const mode = useSyncExternalStore(subscribe, snapshot, () => 'cadre')
  const modifierMode = useCallback(valeur => {
    if (!id || !MODES.includes(valeur)) { setEchec({ id }); return }
    try {
      localStorage.setItem(PREFIXE + id, valeur === 'cadre' ? 'true' : valeur === 'fixe' ? 'false' : 'personnage')
      setEchec(null)
      window.dispatchEvent(new Event(EVENEMENT))
    } catch { setEchec({ id }) }
  }, [id])
  const modifier = useCallback(valeur => modifierMode(valeur ? 'cadre' : 'fixe'), [modifierMode])
  return { mode, actif: mode === 'cadre', modifierMode, modifier, erreur: echec !== null && echec.id === id }
}
