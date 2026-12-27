import './TachesEquipesLoadingScenes.css'

/** Illustration décorative du chargement des tâches : le papier se pose sur la table. */
export function SceneChargementTaches() {
  return (
    <div className="tqv2-scene-papier" aria-hidden="true">
      <span className="tqv2-scene-papier-ombre" />
      <span className="tqv2-scene-papier-pile">
        <span className="tqv2-scene-feuille tqv2-scene-feuille--fond" />
        <span className="tqv2-scene-feuille tqv2-scene-feuille--milieu" />
        <span className="tqv2-scene-feuille tqv2-scene-feuille--dessus" />
      </span>
      <span className="tqv2-scene-table" />
    </div>
  )
}

/** Illustration décorative du chargement des équipes : les membres se rassemblent. */
export function SceneChargementEquipes() {
  return (
    <div className="eqv2-scene-equipe" aria-hidden="true">
      <span className="eqv2-scene-equipe-cadre">
        <span className="eqv2-scene-equipe-titre">ÉQUIPE</span>
        <span className="eqv2-scene-equipe-lien" />
        <span className="eqv2-scene-equipe-membres">
          <span className="eqv2-scene-membre eqv2-scene-membre--un"><i /></span>
          <span className="eqv2-scene-membre eqv2-scene-membre--deux"><i /></span>
          <span className="eqv2-scene-membre eqv2-scene-membre--trois"><i /></span>
        </span>
        <span className="eqv2-scene-equipe-chef">Chef</span>
        <span className="eqv2-scene-equipe-jauge"><i /></span>
      </span>
    </div>
  )
}
