/**
 * LA DÉCLARATION SOCIALE — ce que le pays déclare, dit sans le trahir
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CE FICHIER A CHANGÉ DE NATURE AU ROUND 153.
 *
 *   Il s'appelait `declarationNominativeCnss.js` et portait, écrits dans le
 *   code : les 5 colonnes d'en-tête, les 13 colonnes par travailleur, les taux
 *   béninois, la fourchette 16,4 – 19,4 %, et le mot « CNSS ».
 *
 *   C'était un moule béninois pour un produit multi-pays. Le Congo — dont les
 *   cotisations s'appellent PVID, PF, AT_MP — n'aurait rien pu en faire.
 *
 *   Il ne contient plus AUCUNE de ces valeurs. Elles vivent dans
 *   `src/data/pays/bj.js`, où le Bénin les déclare. Ce fichier ne fait plus
 *   qu'appliquer les trois règles communes, qui, elles, sont valables partout.
 *
 * ⚠️ LE TEXTE QUI REND CELA POSSIBLE — article 28 de la loi 98-019 :
 *
 *   « Cette déclaration est établie sur un imprimé spécial délivré par la
 *     Caisse **ou sur des documents produits par le cotisant** et comportant
 *     les informations exigées par la Caisse. »
 *
 *   La loi autorise l'employeur à produire son document. C'est la seconde
 *   branche qu'En-Check outille.
 */

import { fichePays, obligationPays, sourcesDeLObligation } from '../data/pays'
import { construireDeclaration, ecartBranches } from './moteurObligations'

/** Le domaine qui porte la déclaration périodique dans une fiche pays. */
export const DOMAINE_DECLARATION = 'declaration_sociale'

/**
 * Le gabarit d'une déclaration, pour un pays donné.
 *
 * ⚠️ Rend toujours un objet. Un pays sans fiche, sans obligation ou sans forme
 *    produit un refus MOTIVÉ — jamais une exception, jamais un format supposé.
 */
export function gabaritPourPays(code) {
  const fiche = fichePays(code)
  if (!fiche) {
    return {
      ok: false,
      motif:
        `Aucune fiche pour « ${code} ». On ignore même quelles déclarations ce pays `
        + 'exige : aucun gabarit ne peut être produit.',
    }
  }
  const obligation = obligationPays(code, DOMAINE_DECLARATION)
  if (!obligation) {
    return {
      ok: false,
      motif: `Le pays « ${code} » ne déclare aucune obligation de type « ${DOMAINE_DECLARATION} ».`,
    }
  }
  const { resolues } = sourcesDeLObligation(code, obligation)
  return construireDeclaration(fiche, obligation, {}, resolues)
}

/**
 * Construit la déclaration d'une période, pour un pays.
 *
 * @param {string} code  le code pays
 * @param {object} donnees  { employeur, periode, salaries, bulletins, cotisations, variante }
 */
export function construireDeclarationPays(code, donnees = {}) {
  const fiche = fichePays(code)
  if (!fiche) {
    return { ok: false, motif: `Aucune fiche pour « ${code} ».` }
  }
  const obligation = obligationPays(code, DOMAINE_DECLARATION)
  if (!obligation) {
    return { ok: false, motif: `Le pays « ${code} » ne déclare pas de déclaration périodique.` }
  }
  const { resolues } = sourcesDeLObligation(code, obligation)
  return construireDeclaration(fiche, obligation, donnees, resolues)
}

/** La déclaration en CSV — les colonnes viennent de la fiche. */
export { declarationVersCsv, motifExport } from './moteurObligations'

/**
 * L'écart de taux, calculé depuis les branches du pays.
 *
 * ⚠️ Aucune fourchette en dur. Un pays sans branches rend un « je ne sais pas »,
 *    pas un zéro.
 */
export function ecartTauxPays(code, cotisations = []) {
  const obligation = obligationPays(code, DOMAINE_DECLARATION)
  return ecartBranches(obligation, cotisations)
}

/**
 * Ce qu'il faut montrer à l'utilisateur pour qu'il sache ce qu'il regarde.
 *
 * ⚠️ Deux niveaux, jamais confondus — c'est la demande du round 152 :
 *      · la LOI qui impose la déclaration ;
 *      · la PRATIQUE de l'organisme qui fixe le format.
 *    Un utilisateur a le droit de savoir laquelle des deux il regarde.
 */
export function referencesDeclaration(code) {
  const fiche = fichePays(code)
  if (!fiche) return []
  const obligation = obligationPays(code, DOMAINE_DECLARATION)
  if (!obligation) return []

  const { resolues } = sourcesDeLObligation(code, obligation)
  return resolues.map(s => ({
    niveau: s.nature,
    reference: s.reference,
    texte: s.lu || '',
    url: s.url,
    lu: s.preuve === 'LU' || s.preuve === 'LU_PARTIELLEMENT',
    preuve: s.preuve,
  }))
}

/**
 * Les variantes déclarées par le pays, avec leur libellé.
 *
 * ⚠️ Bénin : « au mois » (jours) et « à l'heure » (heures). Le moteur ne les
 *    connaît pas ; il les reçoit. Un pays sans variante en rend zéro.
 */
export function variantesDeclaration(code) {
  const fiche = fichePays(code)
  const obligation = obligationPays(code, DOMAINE_DECLARATION)
  return (obligation?.forme?.variantes || []).map(v => ({
    cle: v.cle,
    libelle: v.libelle,
    unite: v.unite,
    pays: fiche?.pays || null,
  }))
}

/**
 * Le nombre de colonnes, tel que le pays le déclare.
 *
 * ⚠️ Cette fonction existe pour qu'aucun écran n'écrive « 13 » en dur. Elle
 *    répond « je ne sais pas » pour un pays qui n'a pas déclaré de forme.
 */
export function dimensionsDeclarationPays(code) {
  const fiche = fichePays(code)
  const obligation = obligationPays(code, DOMAINE_DECLARATION)
  if (!fiche || !obligation) return { ok: false, motif: 'Pays ou domaine non déclaré.' }
  const { resolues } = sourcesDeLObligation(code, obligation)

  // On réutilise le contrôle du moteur : une forme non prouvée n'est pas un gabarit.
  const g = construireDeclaration(fiche, obligation, {}, resolues)
  if (!g.ok) return { ok: false, motif: g.motif, a_faire: g.a_faire }
  return {
    ok: true,
    entete: g.colonnes.entete.length,
    lignes: g.colonnes.lignes.length,
    variantes: (obligation.forme.variantes || []).length,
  }
}
