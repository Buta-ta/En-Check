import './AnimationCalendrierRelais.css'

// Décor uniquement : la demande reste une demande. Aucun signe de validation,
// aucun lien avec l'état d'une absence réelle ou le pourcentage de chargement.
export default function AnimationCalendrierRelais({ image }) {
  return (
    <div className="abs-relais-animation" aria-hidden="true">
      {/* Même image, recadrée sur la fiche : pas de texte ni de carte inventés.
          Un très léger mouvement la repose sur son emplacement d'origine. */}
      <img src={image} alt="" className="abs-relais-fiche" decoding="async" draggable={false} />
      <span className="abs-relais-jour abs-relais-jour--premier" />
      <span className="abs-relais-jour abs-relais-jour--second" />
    </div>
  )
}
