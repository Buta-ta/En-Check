import { useEffect, useState } from 'react'

const CLE = 'encheck.absences.kpi-visible'

// Préférence de présentation de ce navigateur, indépendante des données métier.
export default function useAbsencesKpiVisibility() {
  const [visibles, setVisibles] = useState(() => {
    try {
      return window.localStorage.getItem(CLE) !== 'false'
    } catch {
      return true
    }
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(CLE, String(visibles))
    } catch {
      // Stockage bloqué/quota atteint : le toggle fonctionne encore en mémoire.
    }
  }, [visibles])

  return [visibles, setVisibles]
}
