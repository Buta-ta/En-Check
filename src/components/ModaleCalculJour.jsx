// ═══════════════════════════════════════════════════════════════════════════
//  ⏱️ LA MODALE DE L'HORLOGE — le calcul d'UNE journée
//  ⚖️ LA MODALE DE LA BALANCE — la règle qui la met hors cadre
//
//  ⚠️ DEUX SIGNES, DEUX PANNEAUX — ET PAS LE MÊME.
//
//     La première version de ce fichier ouvrait le calcul, quel que soit le
//     signe cliqué. C'était faux : un bouton qui annonce « la règle de droit
//     appliquée au 10/12 » et qui ouvre une explication de calcul sans un seul
//     texte de loi promet autre chose que ce qu'il donne. Les deux signes
//     partagent donc la même fenêtre, mais pas le même contenu :
//
//       ⏱️ `vue="calcul"` — d'où viennent les quatre chiffres. Aucune source :
//          le repli « seuil de l'entreprise à défaut de planning » est une
//          décision du PRODUIT, pas une mécanique prévue par la loi, et citer
//          des textes ici ferait croire le contraire.
//
//       ⚖️ `vue="droit"` — ce que la loi dit de cette journée-là, avec les
//          textes du domaine `temps_travail`, parce que c'est LUI qui porte le
//          plafond journalier (art. 146). Le domaine `heures_supplementaires`
//          porte les majorations, pas le plafond : le citer ici serait à côté.
// ═══════════════════════════════════════════════════════════════════════════

import PanneauDroit from './PanneauDroit'
import { hhmm, jourCourt } from './LigneJourHeuresSup'

/**  ⚠️ L'article 146 s'ouvre par « sauf dérogations fixées par arrêté du
 *  ministre chargé du Travail ». Aucun arrêté dérogeant au plafond de 12 h
 *  n'a été lu : le produit n'en présume aucune, et il le dit plutôt que de
 *  présenter le plafond comme infranchissable. */
const DEROGATION_NON_LUE = {
  cle: 'derogations',
  libelle: 'Dérogations',
  motif:
    'L’article 146 s’ouvre par « sauf dérogations fixées par arrêté du '
    + 'ministre chargé du Travail ». Ces arrêtés ne sont pas lus ici : le '
    + 'plafond de 12 h est donc celui du code, sans qu’aucune dérogation ait '
    + 'été vérifiée.',
}

export default function ModaleCalculJour({ jour, pays, vue = 'calcul', surFermer }) {
  const o = jour?.overtime || {}
  const r = o.resolution
  const depasse = o.depassementPlafond

  /*  ⚖️ LA BRANCHE DU DROIT. Elle n'existe que s'il y a un dépassement : la
      balance ne s'affiche que dans ce cas (voir `LigneJourHeuresSup`), et on
      ne veut pas d'un panneau de droit vide si le champ manquait. */
  if (vue === 'droit' && depasse) {
    return (
      <PanneauDroit
        titre={`La règle du ${jourCourt(jour?.dateStr)}`}
        pays={pays}
        domaine="temps_travail"
        article={depasse.article || 'art. 146'}
        verdict="Journée hors cadre légal"
        ton="alerte"
        explication={
          depasse.texte
          || `Cette journée dure ${depasse.depassementHeures} h de plus que le `
            + `plafond de ${depasse.plafondHeures} h.`
        }
        consequence={
          'La récupération ne rattrape pas ce dépassement : l’article 148 '
          + 'prévoit que les heures récupérées ne peuvent justifier un '
          + 'dépassement des durées maximales de l’article 146.'
        }
        neDitPas={[DEROGATION_NON_LUE]}
        surFermer={surFermer}
      />
    )
  }

  /*  ⚠️ LE CALCUL SE LIT DANS L'ORDRE OÙ IL SE FAIT : ce qui a été travaillé,
      ce à quoi on le compare, ce qui dépasse, et à quel taux. Une explication
      qui commence par le taux oblige à remonter dans le texte pour retrouver
      le chiffre dont on parle. */
  const explication = [
    `Cette journée compte ${hhmm(jour?.totalSecondes)} travaillées, comparées au seuil de ${hhmm(o.contractualSeconds)}.`,
    Number(o.overtimeSeconds) > 0
      ? `Le dépassement donne ${hhmm(o.overtimeSeconds)} à ${o.rateApplied ?? 0} %, dont ${hhmm(o.overtimeMajorSeconds)} passent au palier de ${o.rateMajorApplied ?? 0} %.`
      : 'La journée reste sous le seuil : elle ne produit aucune heure supplémentaire.',
    depasse
      ? `Elle dépasse aussi le plafond de ${depasse.plafondHeures} h (${depasse.article || 'plafond légal'}) : c’est une journée hors cadre légal, pas une majoration de plus à payer.`
      : null,
  ].filter(Boolean).join(' ')

  return (
    <PanneauDroit
      titre={`Le calcul du ${jourCourt(jour?.dateStr)}`}
      pays={pays}
      article="comment ce jour est calculé"
      verdict={depasse ? 'Journée hors cadre légal' : 'Le calcul'}
      ton={depasse ? 'alerte' : 'inconnu'}
      explication={explication}
      consequence={
        r
          ? `Seuil retenu : ${r.seuilAppliqueHeures} h — ${r.motif}`
          : null
      }
      neDitPas={
        r?.champs?.length
          ? [{
              cle: 'corriger',
              libelle: 'À corriger',
              motif:
                'Le calcul ne peut pas suivre le planning individuel tant que '
                + `ces champs ne sont pas renseignés : ${r.champs.join(', ')}.`,
            }]
          : []
      }
      sansSources
      surFermer={surFermer}
    />
  )
}
