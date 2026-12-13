/**
 * LES SOURCES LÉGALES — accès par pays, et le droit de citer
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CE FICHIER REMPLACE `sourcesLegalesBenin.js` (round 153).
 *
 *   L'ancien nom portait encore le pays, alors que son contenu — les niveaux
 *   de preuve, les portées d'autorité, le refus de citer — est vrai partout.
 *   Le contenu national vit dans `src/data/pays/<code>.js`.
 *
 *   ⚠️ JE N'AI PAS RENOMMÉ L'ANCIEN FICHIER : je l'ai SUPPRIMÉ et recréé sous
 *   son nouveau nom. Un pays dans un nom de fichier partagé, c'est le même
 *   défaut que les constantes béninoises dans le moteur, un cran plus haut.
 *
 * ⚠️ LA RÈGLE QUI N'A PAS BOUGÉ, ET QUI NE BOUGERA PAS
 *
 *   Une règle ne peut être CITÉE que si son texte a été LU. Ce module l'a
 *   appris à ses dépens : deux erreurs successives (un barème ivoirien présenté
 *   comme béninois au round 150, un article 167 congolais-RDC présenté comme le
 *   registre béninois au round 152) n'étaient pas des fautes de raisonnement.
 *   C'étaient des citations de textes jamais lus.
 */

import {
  PREUVE, NATURE, AUTORITE, NIVEAU_REGLE, CONDUITE,
  sourceFondeRegle, PREUVES_UTILISABLES,
} from './socleJuridique'

import { fichePays, codesPays, sourcesDeLObligation } from '../data/pays'

// Le vocabulaire vient du socle. On le réexporte : un seul point d'import
// pour les écrans, et une seule définition.
export { PREUVE, NATURE, AUTORITE, NIVEAU_REGLE, CONDUITE, PREUVES_UTILISABLES }

/** Les sources d'un pays. Sans pays, aucune source — jamais celles d'un autre. */
export function sourcesDuPays(code) {
  return fichePays(code)?.sources || []
}

/**
 * La source, par pays et par clé. Ne lève jamais.
 *
 * ⚠️ Une clé cherchée dans le mauvais pays rend `null`, pas la source d'un
 *    autre. C'est le garde-fou contre la contamination entre pays — celle qui
 *    a produit le « article 167 » congolais attribué au Bénin.
 */
export function source(cle, code) {
  return sourcesDuPays(code).find(s => s.cle === cle) || null
}

/**
 * Peut-on CITER ce texte à l'utilisateur ?
 *
 * ⚠️ La réponse est NON tant que le texte n'a pas été lu. C'est le verrou.
 */
export function citationAutorisee(cle, code) {
  const s = source(cle, code)
  if (!s) {
    return {
      ok: false,
      motif: `Aucun texte enregistré sous « ${cle} » pour « ${code || 'pays non précisé'} ».`,
    }
  }
  const verdict = sourceFondeRegle(s)
  if (verdict.ok) return { ok: true, source: s }
  return { ok: false, source: s, motif: verdict.motif }
}

/**
 * Tout ce qui ne peut PAS être cité aujourd'hui, pour un pays.
 *
 * ⚠️ C'est la liste que le produit doit afficher quand il refuse d'appliquer
 *    une règle : un refus sans explication ressemble à un bug.
 */
export function sourcesNonCitees(code) {
  return sourcesDuPays(code)
    .filter(s => !sourceFondeRegle(s).ok)
    .map(s => ({ cle: s.cle, reference: s.reference, preuve: s.preuve, url: s.url }))
}

/**
 * L'autorité d'une source, prête à afficher.
 *
 * ⚠️ C'est la demande du round 152 : « savoir faire la différence et dire la
 *    différence quand il s'agit d'une convention collective ».
 */
export function autoriteDe(cle, code) {
  const s = source(cle, code)
  if (!s) return null
  return { ...AUTORITE[s.nature], nature: s.nature, reference: s.reference, url: s.url }
}

/**
 * Le tableau de bord d'un pays, en une fonction.
 *
 * ⚠️ Il est ici — et pas dans le moteur — parce qu'il ne sert qu'à AFFICHER :
 *    quelles sources existent, lesquelles sont citables, lesquelles ne le sont
 *    pas. Le moteur, lui, ne s'intéresse qu'aux obligations.
 */
export function etatSources(code) {
  const fiche = fichePays(code)
  if (!fiche) {
    return { pays: code, existe: false, sources: [], message: `Aucune fiche pour « ${code} ».` }
  }
  const detail = (fiche.sources || []).map(s => ({
    cle: s.cle,
    nature: s.nature,
    autorite: AUTORITE[s.nature]?.libelle || s.nature,
    reference: s.reference,
    preuve: s.preuve,
    citable: PREUVES_UTILISABLES.includes(s.preuve),
    url: s.url,
    ne_dit_pas: s.ne_dit_pas || [],
  }))

  return {
    pays: fiche.pays,
    nom: fiche.nom,
    existe: true,
    sources: detail,
    totaux: {
      total: detail.length,
      citables: detail.filter(d => d.citable).length,
      non_citees: detail.filter(d => !d.citable).length,
    },
    message:
      detail.filter(d => d.citable).length === 0
        ? `Aucun texte de « ${fiche.nom} » n'a été lu : rien ne peut être cité.`
        : `${detail.filter(d => d.citable).length} texte(s) citable(s) sur ${detail.length}.`,
  }
}

/** Les pays qui ont au moins une source citable. */
export function paysAvecTexteLu() {
  return codesPays().filter(code =>
    sourcesDuPays(code).some(s => PREUVES_UTILISABLES.includes(s.preuve)))
}

export { sourcesDeLObligation }
