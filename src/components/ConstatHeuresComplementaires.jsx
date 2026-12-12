// src/components/ConstatHeuresComplementaires.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 190 — CE QUE LE CONTRAT CHANGE AU CONSTAT DES HEURES SUP
// ═══════════════════════════════════════════════════════════════════════════
//
// 🔴 ROUND 193 — CET ENCADRÉ DISAIT LE CONTRAIRE DU BULLETIN.
//    Il affirmait en dur : « le produit les compte et ne les valorise pas »,
//    et « il ne calcule aucun montant pour ces heures ». C'était vrai au
//    round 190. Depuis le 192, un taux saisi et fondé EST payé sur le
//    bulletin. Sur le même écran, l'encadré disait « non valorisées » et la
//    paie versait 8 250 F.
//
//    ⚠️ CE QUE L'ENCADRÉ DIT MAINTENANT, ET À QUELLE CONDITION :
//      · aucun taux saisi      → « rien n'est fixé, ces heures ne sont pas
//                                 valorisées » (le cas d'origine, intact) ;
//      · taux saisi, fondé     → « un taux de X % s'applique, il sera payé »,
//                                 avec sa source et son article ;
//      · taux saisi, non fondé → « un taux est enregistré mais sa source ne le
//                                 fonde pas : il n'est pas payé », et pourquoi.
//    ⚠️ ET IL NE CALCULE TOUJOURS AUCUN MONTANT. Le franc vit dans la paie ;
//       cet encadré ne fait que dire ce qui va se passer et sur quoi.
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

import EnSavoirPlusDoc from './EnSavoirPlusDoc'
import { AIDE } from '../data/aide'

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

      {/*  📚 Le régime (temps partiel ≠ seuil de 40 h) reste ICI : c'est lui qui
          explique pourquoi cette section existe. Ce qui part à la documentation,
          c'est le pourquoi du pourquoi — plafond, mur, avenant. */}
      <EnSavoirPlusDoc
        entree={AIDE.CONTRAT_TEMPS_PARTIEL}
        quand="temps_partiel"
        titre="Pourquoi un temps partiel n’a pas le seuil de 40 h"
        className="ot-aide"
      />

      {/*  ⚠️ LE VERDICT SUR LE TAUX — court, et il reste à l'écran.
          Il porte le chiffre quand il y en a un : c'est la phrase qu'on vient
          lire. Sa justification est dans la note, pas sous les yeux. */}
      <p className="ot-aide">
        {constat.tauxComplementairesConnu ? (
          <>
            Un taux de majoration de{' '}
            <strong>{constat.taux?.valeur}&nbsp;%</strong> s’applique
            {constat.taux?.article ? ` (${constat.taux.article})` : ''} : ces
            heures sont <strong>comptées et payées</strong> sur le bulletin.{' '}
            <EnSavoirPlusDoc
              entree={AIDE.HEURES_COMPLEMENTAIRES_TAUX}
              quand="taux_saisi"
              titre="Ce que ce taux engage"
              documentation
            />
          </>
        ) : (
          <>
            Aucun taux de majoration n’est fixé : ces heures sont{' '}
            <strong>comptées et non valorisées</strong>. Leur taux relève de
            votre convention collective de branche, et d’aucun texte national.{' '}
          </>
        )}
      </p>

      {/*  ⚠️ UN TAUX ENREGISTRÉ MAIS NON FONDÉ SE DIT, ET SE DISTINGUE DU CAS
          « RIEN N'EST FIXÉ ». Les deux empêchent le paiement, mais l'un
          demande une saisie et l'autre une relecture du texte. Les confondre
          ferait chercher au mauvais endroit. */}
      {constat.refusTaux?.saisi && (
        <p className="ot-aide">
          <strong>Un taux est enregistré, mais il n’est pas payé.</strong>{' '}
          {constat.refusTaux.motif}
        </p>
      )}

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

      {/*  ⚠️ LA SOURCE RESTE NOMMÉE À L'ÉCRAN, MÊME EN UNE LIGNE.
          C'est elle qui distingue un constat d'une opinion. Ce qui part à la
          documentation, c'est la MÉCANIQUE du calcul (base horaire, arrondis),
          pas la référence du texte. */}
      <p className="ot-aide">
        Source : {constat.source}.{' '}
        {constat.tauxComplementairesConnu ? (
          <>
            Le montant est calculé par la paie, au taux de{' '}
            {constat.taux?.valeur}&nbsp;%
            {constat.taux?.reference ? ` (${constat.taux.reference})` : ''}, sur
            la base du taux horaire du salarié.
          </>
        ) : (
          <>Cet encadré ne calcule <strong>aucun montant</strong>.</>
        )}
      </p>

      <EnSavoirPlusDoc
        entree={AIDE.HEURES_COMPLEMENTAIRES_TAUX}
        quand={constat.tauxComplementairesConnu ? 'taux_saisi' : 'taux_absent'}
        titre="Ce que cela ne dit pas"
        className="ot-aide"
      />

      {/*  ⚖️ ROUND 193 (R7) — L'ÂGE DE LA PREUVE DU TAUX.
          ⚠️ Un taux fondé reste dû, même vieux : le droit ne périme pas en
             douze mois. Mais un encadré qui annonce « 10 % sera payé » doit
             pouvoir dire depuis quand personne n'a relu le texte qui le fixe.
          ⚠️ La fraîcheur n'est affichée QUE si elle a quelque chose à dire :
             `frais` ne produit pas de phrase, et une absence de taux non plus. */}
      {constat.tauxComplementairesConnu
        && constat.taux?.fraicheur
        && constat.taux.fraicheur.ton !== 'frais' && (
        <p className="ot-aide">
          <strong>Âge de la preuve :</strong> ce taux repose sur un texte{' '}
          {constat.taux.fraicheur.texte}. La règle s’applique — elle mérite une
          relecture.
        </p>
      )}
    </section>
  )
}
