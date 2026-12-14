import { useCallback, useEffect, useRef, useState } from 'react'
import EmployesLoadingScreen from './EmployesLoadingScreen'
import AnimationCalendrierPartage from './loading/AnimationCalendrierPartage'

// Une seule lecture agrégée fournit le registre. Pas de minuterie pour inventer
// l'avancement : ces quatre éléments ne sont terminés qu'à réception du résultat.
const ETAPES = [
  { id: 1, court: 'Entreprise et pays', detail: 'Lecture du pays, des jours fériés et des réglages de l’entreprise…', pct: 8 },
  { id: 2, court: 'Fêtes du pays', detail: 'Lecture des fêtes du pays…', pct: 40 },
  { id: 3, court: 'Jours propres', detail: 'Lecture des jours créés par l’entreprise…', pct: 70 },
  { id: 4, court: 'Réglages d’application', detail: 'Préparation du registre annuel…', pct: 95 },
]

export default function JoursFeriesLoading({
  darkMode = false, onSkip, onIntroDone, dataReady = false, nomEntreprise = '',
}) {
  const [scene, setScene] = useState('pending')
  const introDoneRef = useRef(onIntroDone)
  useEffect(() => { introDoneRef.current = onIntroDone }, [onIntroDone])
  const sceneReady = useCallback(() => setScene('ready'), [])
  const sceneUnavailable = useCallback(() => setScene('unavailable'), [])

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (reduced?.matches || scene === 'unavailable') {
      introDoneRef.current?.()
      return undefined
    }
    // 4,8 s de cycle + 2 s de décalage du dernier collègue : laisser voir
    // toute la scène. Le temps de téléchargement/décodage ne compte pas.
    // Un média bloqué ne doit toutefois pas retenir indéfiniment la page.
    const timer = window.setTimeout(() => introDoneRef.current?.(), scene === 'ready' ? 7000 : 12000)
    const onReduced = event => {
      if (event.matches) {
        window.clearTimeout(timer)
        introDoneRef.current?.()
      }
    }
    reduced?.addEventListener?.('change', onReduced)
    return () => {
      window.clearTimeout(timer)
      reduced?.removeEventListener?.('change', onReduced)
    }
  }, [scene])

  return <EmployesLoadingScreen
    carteGeographique
    darkMode={darkMode}
    onSkip={onSkip}
    // La sortie est pilotée ci-dessus, pas par les 2600 ms de la carte.
    dataReady={dataReady}
    etape={dataReady ? 4 : 1}
    etapes={ETAPES}
    nomEntreprise={nomEntreprise}
    marque={nomEntreprise ? `EN-CHECK · ${nomEntreprise}` : 'EN-CHECK · JOURS FÉRIÉS'}
    titre="Chargement des jours fériés de l’entreprise…"
    titrePret="Le calendrier de l’entreprise est prêt"
    statutPret="Les fêtes du pays et les jours propres à l’entreprise sont disponibles."
    legende="Chargement des jours fériés"
    imageScene="/images/feries-loading-calendrier-partage.webp"
    classeScene="feries-partage-scene"
    decorationScene={<AnimationCalendrierPartage onReady={sceneReady} onUnavailable={sceneUnavailable} />}
    calques={[]}
  />
}
