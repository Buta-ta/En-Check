import EmployesLoadingScreen from './EmployesLoadingScreen'

/* ═════════════════════════════════════════════════════════════════════════════════
   ÉCRAN DE CHARGEMENT — PAGE CONTRATS
   Même moteur, même arrière-plan, mêmes animations que la page Employés.
   Illustration réaliste (scène unique, pas de calques) : le chef d’entreprise
   et son collègue font signer des contrats à trois employés dans un bureau.
   Bandeau bogolan en haut de page.
   ═════════════════════════════════════════════════════════════════════════════════ */

// Durée plancher un peu plus longue que les employés (retard volontaire).
export const CONTRATS_INTRO_MS = 3400

export const ETAPES_CHARGEMENT_CONTRATS = [
  {
    id: 1,
    court: 'Contrats',
    detail: 'Lecture des contrats de l’entreprise…',
    pct: 25,
  },
  {
    id: 2,
    court: 'Statuts',
    detail: 'Vérification des CDI, CDD, stages et apprentissages…',
    pct: 50,
  },
  {
    id: 3,
    court: 'Légal Bénin',
    detail: 'Confrontation des fiches aux textes du pays…',
    pct: 80,
  },
  {
    id: 4,
    court: 'Prêt',
    detail: 'Les contrats sont affichés.',
    pct: 95,
  },
]

export default function ContratsLoadingScreen({
  darkMode = false,
  carteGeographique = false,
  onSkip,
  onIntroDone,
  dataReady = false,
  etape = 1,
  progression,
  nomEntreprise = '',
  dureeMin = CONTRATS_INTRO_MS,
  // La même scène sert aussi aux modales du contrat : les textes et étapes
  // sont réglables sans dupliquer le composant.
  etapes = ETAPES_CHARGEMENT_CONTRATS,
  titre,
  titrePret,
  statutPret,
  legende = 'Chargement des contrats…',
  marque,
}) {
  return (
    <EmployesLoadingScreen
      darkMode={darkMode}
      carteGeographique={carteGeographique}
      onSkip={onSkip}
      onIntroDone={onIntroDone}
      dataReady={dataReady}
      etape={etape}
      progression={progression}
      nomEntreprise={nomEntreprise}
      dureeMin={dureeMin}
      etapes={etapes}
      marque={marque}
      titre={titre}
      titrePret={titrePret}
      statutPret={statutPret}
      legende={legende}
      /* Scène unique : l’illustration réaliste validée (pas de calques). */
      imageScene="/images/contrats-loading-realiste.png"
      classeScene="contrats-loading-scene"
      decorationScene={null}
    />
  )
}
