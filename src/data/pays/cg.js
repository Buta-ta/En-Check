/**
 * LE CONGO (Brazzaville) — sa fiche, à l'état de ce qu'on sait
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CETTE FICHE EST VOLONTAIREMENT PRESQUE VIDE. C'est son intérêt.
 *
 *   Elle démontre que l'architecture accepte un pays dont on ne connaît pas les
 *   textes — sans l'inventer, sans le confondre avec le Bénin, et sans que le
 *   produit prétende quoi que ce soit.
 *
 *   Aucun texte congolais n'a été lu. Donc :
 *     · toutes les sources sont `NON_LU` ou absentes ;
 *     · toutes les obligations sont `INCONNU` ;
 *     · aucune n'est opposable (voir `obligationOpposable`).
 *
 *   Et c'est CORRECT. L'état d'un pays non étudié est « on ne sait pas », pas
 *   « conforme » et pas « non conforme ».
 *
 * ⚠️ NE PAS CONFONDRE LE CONGO ET LA RDC
 *   · CG = Congo-Brazzaville, loi 45-75 du 15 mars 1975.
 *   · CD = Congo-Kinshasa (RDC), loi 015/2002.
 *   Le code RDC a un ARTICLE 167 = comité de sécurité et d'hygiène. C'est cette
 *   homonymie exacte qui a produit l'erreur du round 152, où un « article 167 »
 *   congolais a été présenté comme le registre du personnel béninois.
 *
 *   L'entreprise « Pharmacie Blanche Gomes » est en CG. Ses cotisations
 *   s'appellent PVID, PF, AT_MP, CAMU, FOND_CONS, ACPE. Aucune ne s'appelle
 *   CNSS. C'est la preuve concrète qu'un moule béninois ne lui irait pas.
 */

import {
  PREUVE, NATURE, ETAT_PAYS, FORME_DECLARATION, PERIODICITE,
  DECLENCHEUR, TYPES_CHAMP,
} from '../../lib/socleJuridique'

export const CG = Object.freeze({
  pays: 'CG',
  nom: 'Congo (Brazzaville)',
  /** ⚠️ L'entreprise Pharmacie Blanche Gomes est configurée en XAF : mesuré en base. */
  devise: 'XAF',
  langue: 'fr',
})

/**
 * Les sources congolaises.
 *
 * ⚠️ ELLES SONT TOUTES `NON_LU`. Ce n'est pas de la prudence excessive : c'est
 *    la vérité au 24/10/2026. La fiche existe pour que l'utilisateur VOIE ce
 *    qui manque — pas pour donner l'illusion d'une base établie.
 */
export const SOURCES_CG = Object.freeze([
  {
    cle: 'loi_45_75',
    nature: NATURE.LOI,
    reference: 'Loi n° 45-75 du 15 mars 1975 portant code du travail (Congo)',
    preuve: PREUVE.NON_LU,
    url: null,
    editeur: 'Référence non vérifiée — aucun texte congolais n\'a été ouvert',
    lu: 'Rien.',
    ne_dit_pas: [
      "Tout. Aucun article de ce code n'a été lu.",
      'Ne pas en déduire un article, une durée, ni un taux.',
    ],
  },
])

/**
 * Les obligations congolaises : toutes INCONNU, sauf une forme observée.
 *
 * ⚠️ LA SEULE CHOSE QU'ON SACHE VIENT DE LA CONFIGURATION DE L'ENTREPRISE,
 *    PAS DU DROIT. Elle est donc marquée `origine: 'configuration_entreprise'`
 *    et ne peut PAS fonder un contrôle. C'est une observation, pas une règle.
 */
export const OBLIGATIONS_CG = Object.freeze([
  // ── Le registre d'employeur ───────────────────────────────────────────────
  {
    cle: 'registre_employeur_cg',
    domaine: 'registre_employeur',
    libelle: "Registre d'employeur",
    etat: ETAT_PAYS.INCONNU,
    autorite: NATURE.LOI,
    sources: ['loi_45_75'],
    forme: null,
    delai: null,
    destinataires: [],
    avertissements: [
      "Aucun texte congolais n'a été lu : on ignore s'il existe un registre "
      + "d'employeur, combien il a de parties, et ce qu'il contient.",
      "Ne PAS reprendre les trois fascicules béninois : ils viennent de l'arrêté "
      + "470/MFPTRA du 31 décembre 2004, qui est un texte béninois.",
    ],
  },

  // ── La déclaration sociale ───────────────────────────────────────────────
  {
    cle: 'declaration_sociale_cg',
    domaine: 'declaration_sociale',
    libelle: 'Déclaration sociale périodique',
    etat: ETAT_PAYS.INCONNU,
    autorite: NATURE.LOI,
    sources: ['loi_45_75'],
    /**
     * ⚠️ LA FORME EST INCONNUE — et le socle DOIT accepter `null`.
     *    C'est précisément ce que l'architecture précédente refusait : elle
     *    supposait un fichier de 5 + 13 colonnes pour tout le monde.
     */
    forme: null,
    periodicite: PERIODICITE.MENSUEL,
    destinataires: [],
    delai: null,
    /**
     * ⚠️ Ces branches viennent de la CONFIGURATION de l'entreprise en base,
     *    pas d'un texte. Elles décrivent ce que l'entreprise paie aujourd'hui.
     *    Elles ne prouvent pas ce qu'elle DOIT payer.
     */
    branches_observees: {
      origine: 'configuration_entreprise',
      entreprise_mesuree: 'Pharmacie Blanche Gomes',
      releve_le: '2026-10-24',
      codes: ['PVID', 'PF', 'AT_MP', 'CAMU', 'FOND_CONS', 'ACPE'],
      avertissement:
        "Relevé dans `enterprise_payroll_contributions`, pas dans un texte. "
        + "Ces six codes disent ce que l'entreprise applique ; ils ne disent pas "
        + 'ce que le droit congolais impose. Aucun taux ne peut en être déduit.',
    },
    avertissements: [
      "On ignore la périodicité légale, le délai, et les destinataires.",
      "Aucun gabarit de déclaration ne doit être produit tant qu'un texte "
      + "congolais n'a pas été lu — produire un fichier au format béninois "
      + "serait une fausse déclaration.",
    ],
  },

  // ── L'accident du travail ────────────────────────────────────────────────
  {
    cle: 'accident_travail_cg',
    domaine: 'accident_travail',
    libelle: "Déclaration d'accident du travail",
    etat: ETAT_PAYS.INCONNU,
    autorite: NATURE.LOI,
    sources: ['loi_45_75'],
    forme: null,
    /**
     * ⚠️ PAS DE DÉLAI. Surtout pas « 48 heures » par imitation du Bénin.
     *    Un délai recopié d'un autre pays est pire qu'un délai absent : il a
     *    l'air d'une règle et n'en est pas une.
     */
    delai: null,
    destinataires: [],
    avertissements: [
      "Aucun délai n'est déclaré, et ce n'est pas un oubli : le délai béninois de "
      + "48 heures (loi 98-019, art. 57) n'a aucune raison de s'appliquer au Congo.",
    ],
  },

  // ── Les autres domaines : déclarés INCONNU, pas omis ─────────────────────
  //  ⚠️ `retenue_sur_salaire` ajouté au round 164 avec le domaine lui-même.
  //     Le Congo ne l'omet pas : il le déclare INCONNU, comme les autres. Un
  //     domaine absent de la fiche serait un défaut de fiche ; un domaine
  //     déclaré INCONNU est une information sur le droit congolais.
  ...['bulletin_paie', 'retenue_sur_salaire', 'rupture_contrat', 'representation_syndicale', 'jeunes_travailleurs', 'travail_nuit', 'femmes_enceintes', 'conges', 'heures_supplementaires', 'temps_travail', 'paiement_salaire', 'contrat_travail']
    .map(domaine => ({
      cle: `${domaine}_cg`,
      domaine,
      libelle: domaine.replace(/_/g, ' '),
      etat: ETAT_PAYS.INCONNU,
      autorite: NATURE.LOI,
      sources: ['loi_45_75'],
      forme: null,
      delai: null,
      destinataires: [],
      avertissements: [
        "Domaine déclaré INCONNU : il est LISTÉ pour que le manque soit visible, "
        + "et non omis pour que la fiche paraisse complète.",
      ],
    })),
])

export const FICHE_CG = Object.freeze({
  ...CG,
  obligations: OBLIGATIONS_CG,
  sources: SOURCES_CG,
})

/**
 * ⚠️ CE QUE LA FICHE CONGOLAISE PROUVE, ET RIEN DE PLUS
 *
 *   Elle ne dit pas que le Congo n'a pas de règles. Elle dit qu'En-Check ne les
 *   connaît pas. La différence est celle entre une ignorance déclarée et une
 *   affirmation fausse — et c'est toute la différence entre une base de données
 *   juridique et une collection de certitudes.
 */
export const AVERTISSEMENT_CG = Object.freeze({
  niveau: 'INCONNU',
  texte:
    'Aucun texte congolais n\'a été lu. Cette fiche ne permet aucun contrôle, '
    + 'aucun calcul, aucune déclaration. Elle sert à rendre le travail à faire visible.',
  champs_forme_manquants: [
    'le nom de l\'organisme social',
    'les colonnes de la déclaration périodique',
    'la forme et le délai de déclaration d\'un accident',
    'les branches et leurs taux',
  ],
})
