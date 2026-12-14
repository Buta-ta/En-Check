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
  return <EmployesLoadingScreen
    carteGeographique
    darkMode={darkMode}
    onSkip={onSkip}
    onIntroDone={onIntroDone}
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
    decorationScene={<AnimationCalendrierPartage />}
    calques={[]}
  />
}
