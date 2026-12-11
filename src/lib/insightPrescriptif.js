// src/lib/insightPrescriptif.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧭 ROUND 194 — L'INSIGHT DU TABLEAU DE BORD PASSE DU DESCRIPTIF AU PRESCRIPTIF (R7)
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUI CHANGE, ET POURQUOI ÇA CHANGE LA PERCEPTION DU PRODUIT.
//
//    AVANT : « Le pic d'arrivées se situe vers 8 h : 62 % des pointages tombent
//    le matin. »
//
//    C'est vrai, c'est calculé, et ça ne sert à rien. L'utilisateur referme
//    l'écran en sachant quelque chose qu'il savait déjà (ses équipes arrivent
//    le matin) et sans rien avoir à faire. Un insight qui ne change aucune
//    action est une décoration.
//
//    APRÈS : trois lignes qui pointent chacune vers quelque chose à faire,
//    dans l'ordre de ce qui brûle :
//
//      « 3 salariés sans badge aujourd'hui »
//      « 1 borne hors service depuis 26 h »
//      « échéance de paie dans 6 jours »
//
// ⚠️ LA RÈGLE DE VÉRITÉ, QUI PRIME SUR TOUT LE RESTE.
//
//    On n'affiche QUE ce qu'on sait. Une ligne dont la donnée manque ne devient
//    ni un zéro rassurant (« 0 salarié sans badge » alors qu'on n'a pas lu les
//    pointages) ni une ligne inventée. Elle DISPARAÎT de la liste, et l'écart
//    entre « lignes prévues » et « lignes affichées » reste visible dans le
//    retour (`renseignees`, `manquantes`).
//
//    ⚠️ C'est le défaut le plus facile à commettre ici : afficher « 0 » quand
//       la donnée est absente. Un zéro se lit comme une bonne nouvelle, et il
//       serait faux.
//
// ⚠️ ET L'ORDRE N'EST PAS COSMÉTIQUE. Il est celui de l'irréversibilité :
//    1. le salarié qui n'a pas badgé (le fait est en train de se perdre) ;
//    2. le matériel muet (le fait suivant se perdra aussi) ;
//    3. l'échéance (elle a une date, elle peut attendre un jour de plus) ;
//    4. les heures à valider (elles attendent la clôture).
//    Inverser l'ordre ferait lire l'urgent après l'accessoire.
// ═══════════════════════════════════════════════════════════════════════════

/*  ⚠️ `Number(null) === 0` et `Number(undefined) === NaN`. Sans ce garde-fou,
    une donnée ABSENTE (`null`) devient un zéro : l'écran afficherait « 0 salarié
    sans badge » alors que personne n'a lu les pointages — un zéro rassurant et
    faux. C'est le défaut exact que `Number('') === 0` a déjà causé ailleurs
    dans ce produit. On refuse explicitement `null` et `undefined` avant de
    convertir ; une chaîne vide n'est pas un nombre non plus. */
const nombre = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Construit les lignes prescriptives du tableau de bord.
 *
 * @param {object} signaux  ce qu'on sait, avec `null` quand on ne sait pas
 * @param {object} options
 * @param {Array}  [options.priorites]  ordre imposé (pour tester l'inversion)
 * @returns {{ lignes: Array<{code, texte, route, gravite}>, renseignees: number,
 *            manquantes: string[], complet: boolean }}
 */
export function insightPrescriptif(signaux = {}, options = {}) {
  const {
    salariesSansBadge = null,
    bornesMuettes = null,
    joursAvantEcheance = null,
    heuresAValider = null,
  } = signaux || {}

  const lignes = []

  const sansBadge = nombre(salariesSansBadge)
  if (sansBadge !== null && sansBadge > 0) {
    lignes.push({
      code: 'sans_badge',
      gravite: 'critique',
      texte: `${sansBadge} salarié${sansBadge > 1 ? 's' : ''} sans badge aujourd’hui`,
      route: '/presence',
    })
  }

  const muettes = nombre(bornesMuettes)
  if (muettes !== null && muettes > 0) {
    lignes.push({
      code: 'borne_muette',
      gravite: 'critique',
      texte: `${muettes} borne${muettes > 1 ? 's' : ''} hors service`,
      route: '/pointage-bornes',
    })
  }

  const jours = nombre(joursAvantEcheance)
  //  ⚠️ On ne parle de l'échéance que si elle APPROCHE. « Échéance dans 27
  //     jours » n'est pas une prescription, c'est du bruit quotidien qui
  //     apprend à ignorer la ligne.
  if (jours !== null && jours >= 0 && jours <= 10) {
    lignes.push({
      code: 'echeance_paie',
      gravite: jours <= 3 ? 'critique' : 'avertissement',
      texte: jours === 0
        ? 'Échéance de paie aujourd’hui'
        : `Échéance de paie dans ${jours} jour${jours > 1 ? 's' : ''}`,
      route: '/paie',
    })
  }

  const aValider = nombre(heuresAValider)
  if (aValider !== null && aValider > 0) {
    lignes.push({
      code: 'heures_a_valider',
      gravite: 'avertissement',
      texte: `${aValider} h de pointage à valider avant la clôture`,
      route: '/heures-supplementaires',
    })
  }

  /*  ⚠️ Ce qui manque est DIT, pas comblé. L'appelant peut voir que la liste
      est incomplète et savoir ce qui n'a pas été lu. */
  const manquantes = []
  if (nombre(salariesSansBadge) === null) manquantes.push('salaries_sans_badge')
  if (nombre(bornesMuettes) === null) manquantes.push('bornes_muettes')
  if (nombre(joursAvantEcheance) === null) manquantes.push('jours_avant_echeance')
  if (nombre(heuresAValider) === null) manquantes.push('heures_a_valider')

  const ordre = Array.isArray(options.priorites) && options.priorites.length > 0
    ? options.priorites
    : ['sans_badge', 'borne_muette', 'echeance_paie', 'heures_a_valider']

  lignes.sort((a, b) => ordre.indexOf(a.code) - ordre.indexOf(b.code))

  return {
    lignes,
    renseignees: lignes.length,
    manquantes,
    complet: manquantes.length === 0,
  }
}

/**
 * Le repli descriptif, quand AUCUNE ligne prescriptive n'est disponible.
 *
 * ⚠️ On ne l'invente pas : c'est l'insight existant, gardé tel quel. Le
 *    supprimer laisserait un vide sur le tableau de bord le jour où les
 *    données prescriptives manquent — et un vide se lit comme une panne.
 */
export function insightDeRepli(texteDescriptif) {
  if (!texteDescriptif) return null
  return { texte: texteDescriptif, prescriptif: false }
}

export default { insightPrescriptif, insightDeRepli }
