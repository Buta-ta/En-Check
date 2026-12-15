// Une seule scène validée : dépointage avant la pause et collègues en attente.
// La carte et le fond géographique animé sont empruntés à Employés.
import { useEffect, useState } from 'react'
import EmployesLoadingScreen from './EmployesLoadingScreen'
import './loading/PausesDepointageScene.css'
import { DUREE_MIN_CHARGEMENT_MS } from '../hooks/useLoadingMinimum'

//  Les quatre étapes suivent l'ordre réel de `loadData` sur la page Pauses :
//  les collaborateurs d'abord (ce sont eux qu'on nomme dans la table), puis
//  les pauses réellement pointées, puis les présumées qu'il faudra statuer,
//  enfin les décisions déjà prises.
export const ETAPES_CHARGEMENT_PAUSES = [
  {
    id: 1,
    court: 'Collaborateurs',
    detail: 'Lecture des collaborateurs et de leurs services…',
    pct: 25,
  },
  {
    id: 2,
    court: 'Pauses pointées',
    detail: 'Relevé des pauses réellement dépointées sur la borne…',
    pct: 52,
  },
  {
    id: 3,
    court: 'Présumées',
    detail: 'Séparation des pauses présumées et calcul des durées…',
    pct: 78,
  },
  {
    id: 4,
    court: 'Décisions',
    detail: 'Reprise du journal des décisions et de la corbeille…',
    pct: 95,
  },
]

export default function PausesLoadingScreen({
  darkMode = false,
  onSkip,
  nomEntreprise = '',
  dataReady = false,
}) {
  const [etape, setEtape] = useState(1)

  //  Le rythme est décoratif : le plancher de `useLoadingMinimum` tient
  //  l'écran ouvert, et la page s'affiche dès que les données sont là. Le
  //  compteur, lui, ne promet jamais un pourcentage mesuré.
  useEffect(() => {
    const total = ETAPES_CHARGEMENT_PAUSES.length
    const pas = Math.max(DUREE_MIN_CHARGEMENT_MS, 1200) / total
    const minuterie = window.setInterval(() => {
      setEtape((prev) => (prev >= total ? prev : prev + 1))
    }, pas)
    return () => window.clearInterval(minuterie)
  }, [])

  return (
    <EmployesLoadingScreen
      carteGeographique
      darkMode={darkMode}
      onSkip={onSkip}
      dataReady={dataReady}
      etape={etape}
      nomEntreprise={nomEntreprise}
      etapes={ETAPES_CHARGEMENT_PAUSES}
      marque="EN-CHECK · PAUSES DE LA PÉRIODE"
      titre="Chargement de l’espace Pauses…"
      titrePret="L’espace Pauses est prêt"
      statutPret="Pauses pointées, présumées et décisions sont à jour."
      legende="Chargement des pauses"
      imageScene="/images/pauses-loading-equipe.webp"
      classeScene="pauses-depointage-scene"
      calques={[]}
    />
  )
}
