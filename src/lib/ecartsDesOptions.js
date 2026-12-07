/**
 * L'ÉCART DE CHAQUE OPTION — et pas seulement du choix actif
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * LE DÉFAUT TROUVÉ LE 24 OCTOBRE 2026, SUR L'ÉCRAN RÉEL
 * -----------------------------------------------------
 * L'utilisateur a ouvert le simulateur à 250 000 F et a lu, sous chacune des
 * trois règles :
 *
 *     « Aucune différence à ce salaire. »
 *
 * C'était vrai pour deux règles sur trois, et FAUX pour la troisième : passer
 * le VPS de 4 % à 2 % change 5 000 F de coût employeur. Le calcul était juste
 * (`mesurerEcart` renvoie bien −5 000) — c'est l'APPEL qui était faux.
 *
 * Le composant mesurait l'écart du choix ACTIF contre la recommandation. Comme
 * le choix actif EST la recommandation par défaut, l'écart valait toujours 0 :
 * trois fois « aucune différence », quelle que soit l'option cochée. Un écran
 * qui affirme « rien ne change » sous chaque option est pire qu'un écran qui
 * n'affiche rien : il décourage de choisir.
 *
 * CE QUE CE MODULE FAIT
 * ---------------------
 * Il mesure l'écart de CHAQUE VARIANTE, par rapport au choix actif. L'écran
 * peut alors écrire, sous chaque bouton radio :
 *     « 5 tranches (CGI art. 125)  — référence »
 *     « 6 tranches (40 %)          — +24 000 F de coût employeur »
 *
 * ⚠️ LA VARIANTE ACTIVE DOIT AFFICHER « référence », PAS « 0 F ».
 *    « 0 F » se lit « cette option ne change rien », alors que la vérité est
 *    « c'est mon point de comparaison ». La nuance décide de la confiance
 *    qu'on peut avoir dans l'écran.
 */

import { calculerBulletin, VARIANTES_BENIN } from './simulateurPaie'

/** Les clés des règles choisissables. */
export const REGLES = Object.freeze(['its_tranches', 'its_base', 'vps_taux'])

/**
 * L'écart de chaque variante d'une règle, par rapport au choix actif.
 *
 * @param {object} params   Paramètres de calcul (brut, mois, config, …)
 * @param {object} choix    Choix actif, tel que manipulé par l'écran
 * @param {string} cle      La règle concernée
 * @returns {Array<{valeur:string, libelle:string, etat:string, source:string,
 *                  actif:boolean, ecartIts:number|null, ecartNet:number|null,
 *                  ecartCout:number|null, indisponible:boolean, texte:string}>}
 */
export function ecartsDesVariantes(params, choix, cle) {
  const variantes = VARIANTES_BENIN[cle] || []
  const actifValeur = String(choix?.[cle]?.valeur)

  // Le bulletin de référence : celui du choix ACTIF, pas celui de la
  // recommandation. C'est la différence qui a causé le défaut.
  const reference = calculerBulletin({ ...params, choix })
  const referenceIndisponible = reference?.bloque === true

  return variantes.map(v => {
    const estActive = String(v.valeur) === actifValeur

    // La base n'a pas pu être calculée : on ne compare rien, et on le dit.
    if (referenceIndisponible) {
      return {
        valeur: v.valeur,
        libelle: v.libelle,
        etat: v.etat,
        source: v.source,
        actif: estActive,
        ecartIts: null, ecartNet: null, ecartCout: null,
        indisponible: true,
        texte: 'Écart non mesurable : le bulletin de référence est incomplet.',
      }
    }

    // La variante active est la RÉFÉRENCE, pas un écart nul.
    if (estActive) {
      return {
        valeur: v.valeur,
        libelle: v.libelle,
        etat: v.etat,
        source: v.source,
        actif: true,
        ecartIts: null, ecartNet: null, ecartCout: null,
        indisponible: false,
        texte: 'référence',
      }
    }

    const variante = calculerBulletin({
      ...params,
      choix: { ...choix, [cle]: { ...choix?.[cle], valeur: v.valeur, etat: v.etat, source: v.source, choisi: true } },
    })

    if (variante?.bloque) {
      return {
        valeur: v.valeur,
        libelle: v.libelle,
        etat: v.etat,
        source: v.source,
        actif: false,
        ecartIts: null, ecartNet: null, ecartCout: null,
        indisponible: true,
        texte: 'Écart non mesurable : cette variante ne peut pas être calculée.',
      }
    }

    // ── L'écart affiché dépend de la NATURE de la règle :
    //    · VPS → cotisation patronale : c'est le COÛT employeur qui bouge ;
    //    · ITS (tranches, base) → l'impôt du salarié : c'est l'ITS et le NET.
    const ecartIts = Math.round(variante.impot - reference.impot)
    const ecartCout = Math.round(variante.coutEmployeur - reference.coutEmployeur)
    const ecartNet = Math.round(variante.net - reference.net)
    const principal = cle === 'vps_taux' ? ecartCout : ecartIts

    return {
      valeur: v.valeur,
      libelle: v.libelle,
      etat: v.etat,
      source: v.source,
      actif: false,
      ecartIts,
      ecartNet,
      ecartCout,
      indisponible: false,
      texte: texteEcart(principal, cle),
    }
  })
}

/**
 * Traduit un écart en une phrase.
 *
 * ⚠️ « Aucune différence » n'est écrit QUE si l'écart est réellement nul —
 *    et il est alors accompagné de la raison quand on la connaît.
 */
export function texteEcart(ecart, cle) {
  if (ecart === null || ecart === undefined || !Number.isFinite(Number(ecart))) {
    return 'Écart non mesurable.'
  }
  const n = Math.round(Number(ecart))
  if (n === 0) {
    return cle === 'vps_taux'
      ? 'Aucune différence de coût employeur à ce salaire.'
      : 'Aucune différence d’impôt à ce salaire.'
  }
  const signe = n > 0 ? '+' : '−'
  const montant = Math.abs(n).toLocaleString('fr-FR')
  return cle === 'vps_taux'
    ? `Coût employeur ${signe}${montant} F`
    : `Impôt ${signe}${montant} F`
}

/**
 * Une phrase de synthèse pour la carte entière.
 *
 * ⚠️ Elle doit dire ce que l'ensemble des règles peut changer, pas seulement
 *    la règle affichée : c'est ce qui décide l'utilisateur à choisir.
 */
export function resumeEcarts(tousLesEcarts) {
  const montants = []
  for (const cle of Object.keys(tousLesEcarts || {})) {
    for (const v of tousLesEcarts[cle] || []) {
      if (v.actif || v.indisponible) continue
      const principal = cle === 'vps_taux' ? v.ecartCout : v.ecartIts
      if (principal) montants.push(Math.abs(principal))
    }
  }
  if (montants.length === 0) {
    return 'Aucune des variantes proposées ne change la paie à ce salaire.'
  }
  const max = Math.max(...montants)
  return `Le choix peut changer la paie de jusqu’à ${max.toLocaleString('fr-FR')} F à ce salaire.`
}
