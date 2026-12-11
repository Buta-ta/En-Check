// src/components/ConstatHeuresComplementaires.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 190 — CE QUE LE CONTRAT CHANGE AU CONSTAT DES HEURES SUP
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CET ENCADRÉ N'EST PAS DE LA PAIE. Il nomme des heures que le produit
//    COMPTE et ne VALORISE pas : le taux des heures complémentaires n'est fixé
//    par aucun texte national béninois lu, il relève de la convention
//    collective de branche. L'écran doit donc dire « je ne sais pas », jamais
//    proposer un taux — un défaut deviendrait un montant payé, donc un
//    contentieux.
//
// ⚠️ ET IL RESTE MUET QUAND IL N'Y A RIEN À DIRE. Une carte vide qui dirait
//    « conforme » alors qu'aucune durée contractuelle n'est renseignée serait
//    le pire des silences : elle transformerait une ignorance en constat.
//
// ⚠️ POURQUOI UN COMPOSANT ET PAS UN BLOC DANS LA PAGE. La page des heures
//    supplémentaires enchaîne cinq lectures (admin, accès, réglages,
//    pointages, plannings) ; un test qui la monte mesure cette plomberie
//    autant que le droit. Ce composant reçoit un constat déjà calculé et rend
//    exactement ce qu'un humain lit — donc il se teste pour de vrai.
// ═══════════════════════════════════════════════════════════════════════════

export default function ConstatHeuresComplementaires({ constat }) {
  if (!constat?.aQuelqueChose) return null

  const total = constat.total || {}
  const semainesAuMur = total.semainesAuMur || 0
  const depassementDixieme = total.depassementDixieme || 0

  return (
    <section
      className="ot-rules-section"
      aria-labelledby="ot-complementaires-titre"
    >
      <h3 id="ot-complementaires-titre">
        Heures complémentaires (temps partiel)
      </h3>

      <p className="ot-aide">
        Un salarié à temps partiel ne relève pas du seuil de 40&nbsp;h de la
        même façon qu’un temps plein : les heures faites au-delà de SON contrat
        et en deçà de la durée légale sont des heures{' '}
        <strong>complémentaires</strong>, pas des heures supplémentaires
        (arrêté n°&nbsp;469 du 31/12/2004, art.&nbsp;5). Le produit les{' '}
        <strong>compte</strong> et ne les <strong>valorise pas</strong> : leur
        taux de majoration relève de votre convention collective de branche, et
        d’aucun texte national.
      </p>

      {semainesAuMur > 0 && (
        <p className="ot-aide">
          <strong>
            {semainesAuMur} semaine{semainesAuMur > 1 ? 's' : ''} au mur légal.
          </strong>{' '}
          Les heures complémentaires y atteignent la durée légale, ce que le
          même article interdit : c’est le contrat qu’il faut réviser par
          avenant.
        </p>
      )}

      {depassementDixieme > 0 && (
        <p className="ot-aide">
          <strong>
            {depassementDixieme}&nbsp;h au-delà du dixième.
          </strong>{' '}
          Le plafond est le dixième de la durée du contrat (2&nbsp;h pour
          20&nbsp;h/semaine). Au-delà, le salarié peut refuser ces heures sans
          que ce refus soit une faute.
        </p>
      )}

      <ul className="ot-aide">
        {(constat.parEmploye || [])
          .filter((l) => l.heuresComplementaires > 0 || l.depassementDixieme > 0)
          .slice(0, 8)
          .map((l) => (
            <li key={l.employeeId}>
              <strong>{l.nom}</strong>
              {l.heuresContractuelles
                ? ` — contrat ${l.heuresContractuelles} h/semaine : `
                : ' — durée contractuelle inconnue : '}
              {l.heuresComplementaires > 0
                ? `${l.heuresComplementaires} h complémentaires`
                : 'aucune heure complémentaire'}
              {l.depassementDixieme > 0
                ? `, dont ${l.depassementDixieme} h hors plafond`
                : ''}
            </li>
          ))}
      </ul>

      <p className="ot-aide">
        Source : {constat.source}. Le produit ne calcule{' '}
        <strong>aucun montant</strong> pour ces heures.
      </p>
    </section>
  )
}
