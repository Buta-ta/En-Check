import { Clock, FileClock, ArrowRight } from 'lucide-react'

/**
 * ⚖️ ROUND 176 — LE GUIDE DIT ENFIN DE QUEL PAYS IL PARLE.
 *
 * ⚠️ AVANT : ce panneau expliquait « seuil du planning, dépassement » sans
 *    jamais nommer une règle de pays. Une entreprise béninoise n'y trouvait
 *    ni les 40 h de l'article 142, ni les paliers 12 % / 35 % de l'article
 *    147 — c'est-à-dire aucune des deux règles qui décident de sa paie.
 *
 * ⚠️ `bareme` vient de `baremeHebdomadaire(reglesPays(pays))`. Quand il vaut
 *    `source: 'defaut_produit'`, le panneau le DIT : afficher 25 % / 50 %
 *    sans cette mention reviendrait à faire passer un défaut d'usine pour
 *    un taux légal.
 */
/*  ⏱️ LE GUIDE NE S'OUVRE PLUS TOUT SEUL (13/12/2026).
    Il occupait un panneau entier au-dessus des chiffres, avec ses deux
    questions dépliées dessous. Il se replie maintenant derrière son titre :
    le titre reste (on sait qu'il existe, et on le cherche), le contenu
    attend qu'on le demande. Rien n'est supprimé. */
export function OvertimeCalculationGuide({ bareme = null, pays = null }) {
  const aUnBaremePays = bareme && bareme.source === 'pays'
  return (
    <details className="ot-panel ot-calculation-guide">
      <summary className="ot-guide-heading">
        <span className="ot-coin">
          <FileClock size={22} />
        </span>
        <h2>Comment sont calculées les heures sup. ?</h2>
      </summary>
      <div className="ot-guide-corps">
      <ol className="ot-calculation-steps">
        <li>Temps travaillé</li>
        <li>Seuil du planning</li>
        <li>Dépassement</li>
      </ol>
      <div className="ot-example">
        <span>Exemple illustratif · pas les règles de votre entreprise</span>
        <p>
          <strong>9 h</strong> travaillées <b>−</b> <strong>8 h</strong> prévues{' '}
          <ArrowRight size={16} aria-label="donne" />{' '}
          <strong>1 h supplémentaire</strong>
        </p>
      </div>
      {aUnBaremePays && (
        <div className="ot-bareme-pays">
          <p>
            <strong>Règles du pays ({pays})</strong>
            {bareme.article ? ` — ${bareme.article}` : ''}
          </p>
          <ul>
            <li>
              Durée légale : <strong>{bareme.seuilHebdo} h</strong> par semaine
            </li>
            <li>
              De la {bareme.seuilHebdo + 1}
              <sup>e</sup> à la {bareme.palier1Jusqua}
              <sup>e</sup> heure : <strong>{bareme.tauxPalier1} %</strong>
            </li>
            <li>
              Au-delà de la {bareme.palier1Jusqua}
              <sup>e</sup> heure : <strong>{bareme.tauxPalier2} %</strong>
            </li>
          </ul>
        </div>
      )}
      {bareme && !aUnBaremePays && (
        <div className="ot-bareme-pays ot-bareme-repli">
          <p>
            <strong>Aucun barème pour ce pays</strong> — les taux affichés
            ailleurs sont les valeurs par défaut du produit, pas un taux légal.
          </p>
        </div>
      )}
      <details>
        <summary>Comment s’appliquent les majorations ?</summary>
        <p>
          Les premières heures supplémentaires et celles au-delà du palier
          peuvent avoir des taux différents. Consultez les règles de
          l’entreprise et le détail de chaque jour pour voir les taux appliqués.
        </p>
      </details>
      <details>
        <summary>Et les dimanches et jours fériés ?</summary>
        <p>
          Ces journées peuvent avoir des taux et seuils spécifiques. Le planning
          et les options de l’entreprise déterminent le calcul. Les heures
          affichées ne confirment pas un paiement.
        </p>
      </details>
      </div>
    </details>
  )
}

export function OvertimeLoadingScreen({ checkingAccess = false }) {
  return (
    <section className="ot-loading" role="status" aria-live="polite">
      <div className="ot-bandeau-bogolan" aria-hidden="true" />
      <div className="ot-loading-scene" aria-hidden="true">
        <div className="ot-loading-paper">
          <FileClock size={38} />
          <i />
          <i />
          <i />
        </div>
        <div className="ot-loading-clock">
          <Clock size={60} />
        </div>
        <div className="ot-loading-timeline">
          <span className="ot-loading-normal" />
          <span className="ot-loading-extra" />
          <i className="ot-loading-marker" />
        </div>
        <div className="ot-loading-legend">
          <span>Temps prévu</span>
          <span>Dépassement</span>
        </div>
      </div>
      <h2>
        {checkingAccess
          ? 'Vérification de l’accès…'
          : 'Calcul des heures supplémentaires…'}
      </h2>
      <p>
        {checkingAccess
          ? 'Vérification des droits de votre entreprise.'
          : 'Lecture des pointages et application des règles du planning.'}
      </p>
      <div className="ot-bandeau-bogolan ot-bandeau-bogolan--bottom" aria-hidden="true" />
    </section>
  )
}
