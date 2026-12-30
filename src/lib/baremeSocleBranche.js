// src/lib/baremeSocleBranche.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE BARÈME QUI LIT LE SOCLE, ET SE RABAT QUAND IL NE PEUT PAS
// ═══════════════════════════════════════════════════════════════════════════
//
// CE QUI EST BRANCHÉ ICI, ET COMMENT
//   `baremeHebdomadaire(reglesPays(...))` construit le barème à partir des
//   règles de la fiche pays. `baremeAvecSocle` fait la même chose, mais pour
//   chaque clé il confronte la fiche au socle et applique `valeurQuiSApplique`.
//
//   Conséquence concrète : quand un super-administrateur enregistre une
//   nouvelle majoration dans le socle, le calcul suivant l'applique — sans
//   redéploiement. C'est la demande du fondateur, mot pour mot.
//
// ⚠️ CE QUI N'EST PAS BRANCHÉ, ET QUI RESTE VRAI
//   Le socle ne peut porter que des règles `legale` (sa RPC de lecture filtre
//   `nature_regle = 'legale'`, et la RLS interdit la lecture à un compte
//   d'entreprise). Une règle `entreprise` — le taux des heures complémentaires,
//   par exemple — n'a NI colonne pour désigner son entreprise, NI droit de
//   lecture pour son propriétaire. Elle reste donc dans les tables historiques,
//   et ce module ne prétend pas l'y chercher.
//
// ⚠️ LE REPLI N'EST PAS UNE PANNE SILENCIEUSE.
//   Si la lecture du socle échoue, le barème de la fiche pays s'applique —
//   la paie ne s'arrête pas sur un temps réseau. Mais le résultat porte
//   `lectureSocle: 'erreur'` et une phrase. Un calcul qui aurait continué sans
//   le dire aurait présenté une panne comme un accord.
// ═══════════════════════════════════════════════════════════════════════════

import { baremeHebdomadaire } from './decompteHebdomadaire'
import { valeurQuiSApplique, ETATS } from './valeurQuiSApplique'
//  ⚖️ ROUND 192 (R7) — L'ÂGE DE LA PREUVE ACCOMPAGNE LE CALCUL.
//  ⚠️ Sans lui, un barème fondé sur un texte lu il y a deux ans se présente
//     exactement comme un barème vérifié hier. Le chiffre est le même ; ce
//     qu'on en sait ne l'est pas.
import { fraicheurDesSources } from './fraicheurDeLaPreuve'
import { evaluerLiensSourcesRegle } from './liensSourcesRegle'

/** Les clés du barème hebdomadaire, et le domaine du socle qui les porte. */
export const CLES_BAREME = Object.freeze([
  { cle: 'duree_hebdomadaire', domaine: 'temps_travail' },
  { cle: 'majoration_41_48', domaine: 'heures_supplementaires' },
  { cle: 'majoration_au_dela_48', domaine: 'heures_supplementaires' },
])

/**
 * Le barème hebdomadaire, fiche pays + socle.
 *
 * @param {object} options
 * @param {string} options.pays                 code pays (« BJ »)
 * @param {Array}  options.reglesPays           `reglesPays(pays, DOMAINE_HS)`
 * @param {Map|object} [options.socleParCle]    `{ 'majoration_41_48': ligne }`
 * @param {'ok'|'erreur'} [options.lectureSocle]
 * @param {string} [options.motifLecture]       pourquoi la lecture a échoué
 */
export function baremeAvecSocle({
  pays = null,
  reglesPays = [],
  socleParCle = {},
  liensSourcesParCle = {},
  lectureSocle = 'ok',
  motifLecture = null,
} = {}) {
  const lireSocle = (cle) => {
    if (lectureSocle === 'erreur') return null
    const m = socleParCle instanceof Map ? socleParCle.get(cle) : socleParCle?.[cle]
    return m || null
  }

  const regleCode = (cle) => (reglesPays || []).find((r) => r && r.cle === cle) || null

  const comparaisons = []
  const reglesAppliquees = []

  for (const { cle, domaine } of CLES_BAREME) {
    const duCode = regleCode(cle)
    const duSocle = lireSocle(cle)
    const liens = liensSourcesParCle instanceof Map
      ? liensSourcesParCle.get(cle)
      : liensSourcesParCle?.[cle]
    const liensDecision = evaluerLiensSourcesRegle(liens, { countryCode: pays })
    const sourceAutorisee = liensDecision.ok
      ? (liens || []).find((l) => l.sourceId === liensDecision.foundationId)?.source
      : null

    const decision = valeurQuiSApplique({
      duCode: duCode
        ? { valeur: duCode.valeur, unite: duCode.unite, article: duCode.article, cle }
        : null,
      duSocle: duSocle ? { ...duSocle, cle } : null,
      sourceSocle: sourceAutorisee || null,
      lectureSocle,
    })

    comparaisons.push({
      cle,
      domaine,
      ...decision,
      liensSources: liensDecision,
    })

    //  ⚠️ ON NE POUSSE LA RÈGLE QUE SI ELLE A UNE VALEUR. Une entrée à
    //     `valeur: null` ferait croire à `baremeHebdomadaire` que la clé existe
    //     et vaut zéro : il calculerait un barème à 0 %.
    if (decision.valeur !== null && decision.valeur !== undefined) {
      reglesAppliquees.push({
        cle,
        valeur: decision.valeur,
        unite: decision.unite || duSocle?.unite || duCode?.unite || null,
        article: decision.article || null,
        //  Le barème veut aussi le seuil de bascule du palier 1 : il vient de
        //  la règle de la fiche quand elle le porte (48 h au Bénin).
        ...(duCode?.seuilPalier ? { seuilPalier: duCode.seuilPalier } : {}),
      })
    }
  }

  const bareme = baremeHebdomadaire(reglesAppliquees)

  /*  ⚖️ ROUND 192 (R7) — QUELLES SOURCES ONT VRAIMENT SERVI.
      ⚠️ On ne prend QUE les comparaisons dont la valeur retenue vient du socle :
         une règle de la fiche pays n'a pas de date de lecture, et l'inclure
         rendrait toute fraîcheur « inconnue » — donc inutile.
      ⚠️ Une clé du socle qui a été ÉCARTÉE (source non lue, abrogée) ne
         compte pas non plus : elle n'a pas fondé le chiffre affiché. */
  const sourcesRetenues = comparaisons
    .filter((c) => c.origine === 'socle')
    .map((c) => {
      const ruleLinks = liensSourcesParCle instanceof Map
        ? liensSourcesParCle.get(c.cle)
        : liensSourcesParCle?.[c.cle]
      const s = (ruleLinks || []).find((l) => l.sourceId === c.liensSources?.foundationId)?.source
      return { dateLecture: s?.lu_le || null, reference: s?.reference || null }
    })
  const fraicheur = fraicheurDesSources(sourcesRetenues)

  return {
    ...bareme,
    //  ⚠️ `source` RESTE CE QUE LE BARÈME SAIT DIRE : « pays ». Le socle est
    //     une autre provenance, il a son propre champ — les confondre ferait
    //     dire à un écran que le chiffre vient de la fiche alors qu'il vient
    //     de la base, ou l'inverse.
    origineSocle: comparaisons.filter((c) => c.origine === 'socle').length,
    lectureSocle,
    comparaisons,
    desaccords: comparaisons.filter((c) => c.desaccord === true),
    nonLus: comparaisons.filter((c) => c.etat === ETATS.NON_LU),
    /** Vrai si un calcul DOIT signaler que la base n'a pas pu être lue. */
    socleIllisible: lectureSocle === 'erreur',
    /*  ⚖️ ROUND 192 (R7) — L'ÂGE DES PREUVES QUI ONT FONDU CE BARÈME.
        ⚠️ `ton: 'aucune'` quand aucune règle du socle n'a servi : ce n'est pas
           « frais », c'est « il n'y a rien à dater ». Le confondre avec le
           frais ferait afficher un barème de fiche pays comme vérifié en base. */
    fraicheur,
    fraicheurTexte: fraicheur.phrase,
    phrase: phraseDuBareme({ comparaisons, lectureSocle, motifLecture }),
  }
}

function phraseDuBareme({ comparaisons, lectureSocle, motifLecture }) {
  if (lectureSocle === 'erreur') {
    return (
      'Le barème vient de la fiche pays. Le socle n’a pas pu être lu'
      + (motifLecture ? ` (${motifLecture})` : '')
      + ' : le produit ne peut pas dire si les deux concordent.'
    )
  }

  const desaccords = comparaisons.filter((c) => c.desaccord === true)
  if (desaccords.length > 0) {
    return (
      `${desaccords.length} valeur(s) divergent entre la fiche pays et le socle : `
      + 'c’est le socle qui s’applique (il est fondé). Vérifiez que c’est voulu.'
    )
  }

  const duSocle = comparaisons.filter((c) => c.origine === 'socle').length
  if (duSocle === 0) {
    return 'Le barème vient de la fiche pays : le socle ne reprend pas ces clés.'
  }

  return (
    `Le barème vient de la fiche pays pour l’essentiel, et du socle pour `
    + `${duSocle} clé(s) qu’il confirme ou porte seul.`
  )
}
