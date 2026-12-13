// src/data/aide/ecrans.js
// ═══════════════════════════════════════════════════════════════════════════
// 🗺️ CE QUE CHAQUE ÉCRAN TRAITE — ET CE QUI N'EST PAS DE SON RESSORT
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE FICHIER EST UN TROISIÈME DOCUMENT, ET LE DISTINGUER EST LE SUJET.
//
//   · `/documentation`          → ce que le PRODUIT vérifie, et sur quoi.
//   · `identite/pages/*.md`     → quelles FORMES cette page a le droit d'emprunter
//                                 (motif, mesures, notation). Un contrat de charte.
//   · ce fichier                → ce que cet ÉCRAN traite, et ce qu'il laisse
//                                 aux autres. Le partage des responsabilités.
//
//   Les trois répondent à trois questions différentes, pour trois lecteurs
//   différents. Les fusionner aurait produit un document que personne ne lit :
//   un utilisateur n'a pas besoin de connaître la taille des rayons, et un
//   designer n'a pas besoin d'apprendre le droit du travail.
//
// ⚠️ ET LA FRONTIÈRE COMPTE PLUS QUE LE CONTENU.
//
//   Presque tous les défauts de ce dépôt venaient d'un écran qui faisait, un
//   peu, le travail d'un autre : la page qui recalculait un seuil, l'encadré
//   qui disait le contraire du bulletin, l'écran qui décidait d'un taux. Écrire
//   « cet écran ne fait pas X » est donc la partie utile de ce fichier — pas la
//   liste de ce qu'il fait.
//
// ⚠️ `routes` EST VÉRIFIÉ CONTRE `App.jsx` PAR UN TEST.
//   Une table de routes écrite à la main dérive au premier renommage. Le test
//   lit `App.jsx` et refuse une route qui n'y existe plus.
// ═══════════════════════════════════════════════════════════════════════════

/** Le vocabulaire du partage. Chaque valeur est un rôle, pas un écran. */
export const ROLES = Object.freeze({
  REGLE: 'règle',        // on y FIXE une valeur qui s'appliquera ailleurs
  CALCUL: 'calcul',      // on y PRODUIT un résultat à partir des règles
  CONSTAT: 'constat',    // on y MONTRE ce que les faits produisent
  PILOTAGE: 'pilotage',  // on y SUIT l'activité sans rien produire
  ADMINISTRATION: 'administration', // on y GÈRE des comptes et des accès
  REFERENCE: 'reference', // on y LIT une explication ou un texte
})

export const LIBELLE_ROLE = Object.freeze({
  [ROLES.REGLE]: 'Fixe une règle',
  [ROLES.CALCUL]: 'Produit un résultat',
  [ROLES.CONSTAT]: 'Montre un fait',
  [ROLES.PILOTAGE]: 'Suit l’activité',
  [ROLES.ADMINISTRATION]: 'Gère des accès',
  [ROLES.REFERENCE]: 'Explique',
})

/**
 * @typedef {object} Ecran
 * @property {string} route      doit exister dans `App.jsx` (testé)
 * @property {string} nom        ce que l'utilisateur voit dans le rail
 * @property {string} role       une valeur de `ROLES`
 * @property {string} traite     ce que l'écran FAIT, en une phrase
 * @property {string[]} laisse   ce qu'il ne fait pas, et qui le fait
 * @property {string[]} [aide]   les adresses d'aide (`AIDE.*.id`) qui le concernent
 */

/** Les écrans qui portent une responsabilité nommable. Pas les 73 routes. */
export const ECRANS = Object.freeze([
  {
    route: '/dashboard',
    nom: 'Vue d’ensemble',
    role: ROLES.PILOTAGE,
    traite: 'Montre l’état de l’entreprise sur une période : effectif, activité, alertes en cours.',
    laisse: [
      'elle ne corrige rien — chaque alerte renvoie à l’écran qui porte le fait',
      'elle ne calcule aucun montant de paie',
    ],
  },
  {
    route: '/employes',
    nom: 'Employés',
    role: ROLES.ADMINISTRATION,
    traite: 'Tient le dossier du salarié : identité, contrat saisi, rémunération de base.',
    laisse: [
      'elle ne vérifie pas la conformité du contrat — c’est « Contrat » qui confronte la saisie aux textes',
      'elle ne produit aucun bulletin',
    ],
    aide: ['contrat.verification'],
  },
  /*  ⚠️ LA PAGE `/contrat/:id` A ÉTÉ SUPPRIMÉE — ET CETTE TABLE NE L'A VU QU'EN CI (13/12/2026).
      Le constat de conformité ne se lit plus sur une route à lui : il vit dans
      le modal de contrat, ouvert depuis la liste `/contrats` (`ContratModal`,
      `verifierConformiteBenin`). La ligne « Contrat » a donc été retirée et son
      sujet rendu à `/contrats`, qui le porte réellement.
      ⚠️ On aurait pu réécrire la ligne avec une autre route : ç'aurait été une
      route inventée de plus. Une route qui n'existe pas ne s'ouvre pas.
      ⚠️ ET LA LIMITE DU MODAL SE DIT, PARCE QU'IL L'A DÉJÀ FRANCHIE : la
      vérification n'applique que la loi béninoise ; hors BJ, elle se tait et
      l'écrit. Ce n'est pas une règle du produit, c'est un texte pas encore lu. */
  {
    route: '/contrats',
    nom: 'Contrats',
    role: ROLES.CONSTAT,
    traite: 'Liste les échéances, et ouvre le contrat en modal — où la saisie est confrontée à la fiche pays.',
    laisse: [
      'il ne prolonge rien : une échéance se décide, elle ne s’exécute pas toute seule',
      'le constat de conformité n’applique que la loi béninoise : hors Bénin, il se tait et le dit au lieu de conclure',
      'il n’écrit rien depuis le constat : chaque correction renvoie à la fiche du salarié',
      'il ne génère aucun contrat type — un document qui n’est pas le vôtre est pire qu’aucun',
      'il ne lit pas le document signé : il ne vérifie que les données de la fiche',
    ],
    aide: ['contrat.verification', 'contrat.temps-partiel'],
  },
  {
    route: '/heures-supplementaires',
    nom: 'Heures supplémentaires',
    role: ROLES.REGLE,
    traite: 'Fixe les seuils, les plafonds et le taux des heures complémentaires, et constate ce que les pointages produisent.',
    laisse: [
      'elle ne paie rien : le franc vit dans la paie',
      'elle n’invente aucun taux : sans source lue, les heures sont comptées et non valorisées',
      'elle ne lit pas vos conventions collectives — c’est vous qui saisissez le taux et sa source',
    ],
    aide: [
      'heures-complementaires.taux',
      'heures-complementaires.seuil',
      'heures-supplementaires.plafond-journalier',
      'heures-supplementaires.decompte-semaine',
      'contrat.temps-partiel',
    ],
  },
  {
    route: '/paie',
    nom: 'Paie & fiscalité',
    role: ROLES.CALCUL,
    traite: 'Produit les bulletins sur une période, à partir des règles réglées ailleurs et des pointages.',
    laisse: [
      'elle ne règle aucun seuil ni aucun taux : elle les lit',
      'elle n’invente aucune règle — un taux non saisi produit une dette visible, pas un taux par défaut',
      'elle ne déclare pas un bulletin définitif tant qu’une dette de chiffrage le traverse',
    ],
    aide: ['heures-complementaires.taux', 'changement-fondement.acte'],
  },
  {
    route: '/mon-entreprise',
    nom: 'Mon entreprise',
    role: ROLES.REGLE,
    traite: 'Pose les règles propres à l’entreprise et montre leur origine et leur historique.',
    laisse: [
      'elle ne modifie pas la loi : le socle juridique est versionné côté éditeur',
      'elle ne renomme pas les rubriques du produit — seulement les onglets',
    ],
  },
  {
    route: '/rapports',
    nom: 'Rapports',
    role: ROLES.PILOTAGE,
    traite: 'Produit les états d’activité et de présence pour une période.',
    laisse: [
      'un rapport ne vaut pas preuve de conformité : il décrit ce qui a été relevé',
    ],
  },
  {
    route: '/documentation',
    nom: 'Documentation',
    role: ROLES.REFERENCE,
    traite: 'Explique ce que le produit fait aujourd’hui, ce qu’il ne fait pas, et sur quel texte il s’appuie.',
    laisse: [
      'elle ne remplace ni un texte de loi ni l’avis d’un conseil',
      'elle ne décrit aucune fonctionnalité prévue : une documentation qui promet est un mensonge daté',
    ],
  },
  {
    route: '/socle-juridique',
    nom: 'Socle juridique',
    role: ROLES.REFERENCE,
    traite: 'Tient la loi versionnée : chaque règle porte sa version, sa source et sa date de lecture.',
    laisse: [
      'il ne s’ouvre qu’à l’éditeur du produit : une écriture engage la conformité de tous les clients du pays',
    ],
  },
  {
    route: '/admins',
    nom: 'Administrateurs',
    role: ROLES.ADMINISTRATION,
    traite: 'Gère les comptes, les rôles et les accès aux entreprises.',
    laisse: [
      'il ne décide pas qui doit lire une notification — il rend seulement la lecture possible',
    ],
  },
])

/** Les écrans d'un rôle donné. */
export function ecransDuRole(role) {
  return ECRANS.filter((e) => e.role === role)
}

/** L'écran qui porte une route, ou `null` (une route peut ne pas être documentée). */
export function ecranDeLaRoute(route) {
  return ECRANS.find((e) => e.route === route) || null
}

/** Les adresses d'aide citées par un écran, sous forme de liens. */
export function aideDeLEcran(route) {
  const ecran = ecranDeLaRoute(route)
  return ecran?.aide || []
}

export default ECRANS
