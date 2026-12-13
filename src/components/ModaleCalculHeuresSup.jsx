// ═══════════════════════════════════════════════════════════════════════════
//  ⏱️ LA MODALE DU CALCUL — « Comment sont calculées les heures sup. ? »
//
//  ⚠️ CE QUI CHANGE, ET CE QUI NE CHANGE PAS (13/12/2026).
//
//     Le `<details>` repliait la carte sur place : le titre restait au milieu
//     de l'écran, entre deux autres cartes, et son contenu poussait tout vers
//     le bas quand on l'ouvrait. Le responsable a demandé une MODALE, ouverte
//     par un bouton qui porte son icône.
//
//     Rien n'est supprimé : les trois étapes, l'exemple chiffré, les règles du
//     pays et les deux questions y sont, mot pour mot. Seul l'emballage change
//     — et c'est justement l'intérêt : la page ne bouge plus d'un pixel quand
//     on ouvre l'explication.
//
//  ⚠️ LE BOUTON PORTE SON ICÔNE, ET SON NOM EST ÉCRIT.
//     Une icône seule serait un contrôle sans nom pour qui ne la reconnaît
//     pas ; le titre seul serait un titre. Les deux ensemble disent ce qui va
//     s'ouvrir.
// ═══════════════════════════════════════════════════════════════════════════

import { ArrowRight, FileClock } from 'lucide-react'
import FenetreModale from './FenetreModale'
import './ModaleCalcul.css'

/**
 * Le bouton qui ouvre la modale. Il vit dans la rangée des outils, à côté de
 * celui du décompte hebdomadaire.
 */
export function BoutonCalcul({ onClick }) {
  return (
    <button type="button" className="mc-bouton" onClick={onClick} aria-haspopup="dialog">
      <span className="mc-bouton-icone" aria-hidden="true">
        <FileClock size={20} />
      </span>
      <span className="mc-bouton-corps">
        <span className="mc-bouton-titre">Comment sont calculées les heures sup. ?</span>
        <span className="mc-bouton-aide">Les trois étapes, et un exemple chiffré</span>
      </span>
      <ArrowRight size={16} aria-hidden="true" className="mc-bouton-fleche" />
    </button>
  )
}

/** Le contenu — le même texte que la carte repliée, sans rien de retiré. */
export default function ModaleCalculHeuresSup({ bareme = null, pays = null, surFermer }) {
  const aUnBaremePays = bareme && bareme.source === 'pays'

  return (
    <FenetreModale
      eyebrow={pays ? `Heures supplémentaires · ${pays}` : 'Heures supplémentaires'}
      titre="Comment sont calculées les heures sup. ?"
      labelledBy="mc-titre"
      surFermer={surFermer}
      taille="large"
      pied={
        <button type="button" className="mc-fermer-pied" onClick={surFermer}>
          J’ai compris
        </button>
      }
    >
      <h3 className="mc-sous-titre">Les trois étapes</h3>
      <ol className="mc-etapes">
        <li>Temps travaillé</li>
        <li>Seuil du planning</li>
        <li>Dépassement</li>
      </ol>

      <div className="mc-exemple">
        <span>Exemple illustratif · pas les règles de votre entreprise</span>
        <p>
          <strong>9 h</strong> travaillées <b>−</b> <strong>8 h</strong> prévues{' '}
          <ArrowRight size={16} aria-label="donne" />{' '}
          <strong>1 h supplémentaire</strong>
        </p>
      </div>

      {aUnBaremePays && (
        <section className="mc-bareme">
          <h3 className="mc-sous-titre">
            Règles du pays ({pays}){bareme.article ? ` — ${bareme.article}` : ''}
          </h3>
          <ul>
            <li>
              Durée légale : <strong>{bareme.seuilHebdo} h</strong> par semaine
            </li>
            <li>
              De la {bareme.seuilHebdo + 1}e à la {bareme.palier1Jusqua}e heure :{' '}
              <strong>{bareme.tauxPalier1} %</strong>
            </li>
            <li>
              Au-delà de la {bareme.palier1Jusqua}e heure :{' '}
              <strong>{bareme.tauxPalier2} %</strong>
            </li>
          </ul>
        </section>
      )}

      {bareme && !aUnBaremePays && (
        <p className="mc-aplat">
          <strong>Aucun barème pour ce pays</strong> — les taux affichés ailleurs
          sont les valeurs par défaut du produit, pas un taux légal.
        </p>
      )}

      {/*  ⚠️ LES DEUX QUESTIONS SONT OUVERTES ICI, PAS REPLIÉES.
          Dans la page, un `<details>` dans un `<details>` faisait deux clics
          pour lire trois lignes. Dans une modale qu'on a déjà ouverte
          exprès, replier encore serait une politesse mal placée. */}
      <section className="mc-question">
        <h3 className="mc-sous-titre">Comment s’appliquent les majorations ?</h3>
        <p>
          Les premières heures supplémentaires et celles au-delà du palier
          peuvent avoir des taux différents. Consultez les règles de
          l’entreprise et le détail de chaque jour pour voir les taux appliqués.
        </p>
      </section>

      <section className="mc-question">
        <h3 className="mc-sous-titre">Et les dimanches et jours fériés ?</h3>
        <p>
          Ces journées peuvent avoir des taux et seuils spécifiques. Le planning
          et les options de l’entreprise déterminent le calcul. Les heures
          affichées ne confirment pas un paiement.
        </p>
      </section>
    </FenetreModale>
  )
}
