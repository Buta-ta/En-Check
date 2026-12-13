// src/services/vocabulaireEmploye.js
// ═══════════════════════════════════════════════════════════════════════════
// 🗣️ « EMPLOYÉ » OU LE MOT QUE LE CLIENT A CHOISI
//
// Sa demande du 15/12 : « si je change le nom de l'onglet dans la sidebar,
// par exemple "employés" en "collaborateurs", ça doit aussi remplacer partout
// là où il y a le mot "employé" dans la page employés ».
//
// PÉRIMÈTRE CHOISI (décision du 15/12, option B)
//   · la page Employés ;
//   · la fiche employé (création, modification) ;
//   · la modale d'accès au portail, ouverte depuis cette page.
//   Les autres pages (Absences, Rapports, Fiches de paie…) gardent le mot du
//   produit : elles seront étendues, ou pas, sur décision — jamais par
//   accident.
//   Les documents légaux (bulletins, contrats) sont EXCLUS : le vocabulaire
//   d'un bulletin ne s'improvise pas.
//
// ═══ CE FICHIER NE CONTIENT AUCUNE PHRASE ═══
//   Il ne contient que des MOTS et des ACCORDS. Les phrases vivent dans les
//   pages, écrites une fois, sans dépendre du genre du mot choisi.
//
// ═══ POURQUOI LES PHRASES SONT REFORMULÉES ═══
//   « un employé » est masculin, « une employée » féminin — mais le client
//   peut taper « Équipe » (féminin) ou « Collaborateurs » (masculin pluriel).
//   Une substitution de mot ne sait pas accorder le reste de la phrase :
//   elle produirait « Nouvel équipe » ou « une collaborateur ».
//
//   Les phrases concernées sont donc réécrites pour ne PAS dépendre du genre :
//     « Nouvel employé »            → « Ajouter une personne »
//     « Employé modifié ! »         → « Fiche mise à jour »
//     « Aucun employé pour l'instant » → « Personne pour l'instant »
//     « 12 employés »               → « 12 personnes »
//
//   « Personne » est féminin, mais « personne » ne change jamais : il n'a pas
//   d'accord à faire. Et il est vrai quel que soit le mot que le client a
//   choisi. C'est ce qui rend le renommage sûr.
//
// ⚠️ CE MODULE EST PUR : aucun appel réseau, aucune base. Il se teste seul.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Le nom d'origine du produit pour cette notion.
 * C'est lui qu'on rétablit quand le client vide le champ de renommage.
 */
export const MOT_ORIGINE = 'Employés'

/**
 * Les accords du mot choisi.
 *
 * ⚠️ Le client tape UNE chaîne (« Collaborateurs »), pas un couple
 * singulier/pluriel : il ne connaît pas notre grammaire, et lui demander deux
 * champs pour renommer un onglet serait une complication qu'il n'a pas
 * demandée. On se contente donc de sa chaîne, telle quelle, pour les deux
 * formes. C'est justement pourquoi aucune phrase ne dépend d'un pluriel
 * fabriqué : voir `libellesEmploye`.
 *
 * `singulier` et `pluriel` servent UNIQUEMENT là où le mot est employé seul,
 * comme un titre. Jamais au milieu d'une phrase dont l'accord dépendrait de
 * son genre : voir l'avertissement en tête de fichier.
 *
 * @param {string|null} mot  le mot saisi, ou `null` = mot du produit
 */
export function accords(mot) {
  const saisi = String(mot ?? '').trim()
  if (!saisi) return { singulier: 'employé', pluriel: 'employés' }
  //  Un mot invariable (« Équipe ») est rendu tel quel : on n'invente pas
  //  « Équipes » dans le dos de celui qui l'a écrit.
  return { singulier: saisi, pluriel: saisi }
}

/**
 * Le mot tel qu'il s'écrit pour `n` éléments.
 *
 * ⚠️ `n` peut être absent (on ne connaît pas encore le nombre) : on rend alors
 * le PLURIEL, parce que c'est la forme qui sert dans « Tous les … » et dans
 * les titres de liste. Rendre le singulier par défaut donnerait « Tous les
 * employé » pendant le chargement.
 */
export function motAuPluriel(mot, n) {
  const { singulier, pluriel } = accords(mot)
  if (n === undefined || n === null) return pluriel
  return Number(n) > 1 ? pluriel : singulier
}

/**
 * Les libellés de la page, calculés une seule fois.
 *
 * Les pages ne composent JAMAIS leurs phrases à partir de plusieurs morceaux :
 * elles lisent une clé ici. Une phrase recollée à la main finirait par
 * s'accorder avec le mauvais mot.
 *
 * @param {string|null} mot  le mot saisi, ou `null` = mot du produit
 * @param {number} [n] nombre d'éléments, quand il est connu
 */
export function libellesEmploye(mot, n) {
  const { singulier, pluriel } = accords(mot)
  return {
    //  Le titre de la page : c'est le mot RENOMMÉ, à la lettre.
    titre: pluriel,
    //  Le titre dans un fil d'ariane ou une phrase courte.
    notion: singulier,
    //  « 12 employés » → « 12 personnes ». Voir l'avertissement en tête :
    //  « personne » ne s'accorde pas, donc le renommage ne peut pas le casser.
    compte: `${Number(n) || 0} personne${Number(n) > 1 ? 's' : ''}`,
    //  « Tous les employés » → « Toute l'équipe »... non : « Toutes les
    //  fiches ». Le mot choisi n'entre pas dans une phrase dont l'article
    //  dépendrait de son genre.
    toutesLesFiches: 'Toutes les fiches',
    //  « Nouvel employé » → « Ajouter une personne ».
    ajouter: 'Ajouter une personne',
    //  « Rechercher un employé ».
    rechercher: 'Rechercher une personne',
    //  « Aucun employé pour l'instant ».
    aucune: 'Personne pour l’instant',
    //  Le mot seul, pour les endroits où il n'y a rien d'autre à dire
    //  (titre d'une section, en-tête d'un export).
    singulier,
    pluriel,
  }
}

/** Titre commun de la page individuelle et de son modal d’édition.
 * Le nom configuré reste intact : aucun singulier ni accord n’est inventé. */
export function titreFicheEmploye(mot) {
  return `Fiche ${accords(mot).singulier}`
}
