// src/lib/constatSocleBranche.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE SOCLE EST-IL BRANCHÉ ? LA RÉPONSE, CALCULÉE
// ═══════════════════════════════════════════════════════════════════════════
//
// Le fondateur a demandé deux fois que le socle juridique soit branché aux
// calculs. Avant de l'annoncer « fait », il faut pouvoir RÉPONDRE à la
// question par un chiffre, pas par une intention.
//
// ⚠️ CE QUE J'AI TROUVÉ EN LISANT LA MIGRATION R1, ET QUI CHANGE LA RÉPONSE
//
//   `encheck_socle_regles` déclare TROIS natures :
//     · `legale`      — la loi (super-admin seul) ;
//     · `entreprise`  — un réglage du client ;
//     · `nominative`  — une décision pour une personne.
//
//   Mais la table ne porte AUCUNE colonne où loger l'entreprise ou l'employé
//   concerné : ni `entreprise_id`, ni `employee_id`. Une règle `entreprise`
//   ne peut donc PAS désigner l'entreprise à laquelle elle s'applique.
//
//   Pire, et c'est le vrai obstacle : la RLS de lecture est
//   `using (public.encheck_est_super_admin())`. Un administrateur d'entreprise
//   ne peut pas lire le socle, même pour les règles qui le concernent.
//
//   CONSÉQUENCE : le socle n'est pas seulement « pas branché ». Il est
//   INCAPABLE de porter des règles d'entreprise en l'état. Le brancher tel
//   quel reviendrait à faire lire au calcul de paie des règles qu'un client
//   n'a pas le droit de voir — et donc à obtenir silencieusement `aucune`.
//
// ⚠️ CE MODULE NE BRANCHE RIEN. Il établit la liste de ce qui peut l'être,
//   domaine par domaine, avec la preuve de chaque décision. Un branchement
//   annoncé sans cette liste est une promesse, pas un état.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Les domaines du calcul, et ce qu'il faudrait pour les brancher.
 *
 * ⚠️ LA COLONNE `blocage` EST LE CŒUR DE CE TABLEAU, PAS UN DÉTAIL.
 *    Un domaine « branché » sans source lue serait un calcul qui prétend
 *    appliquer une règle qu'il n'a jamais lue — c'est exactement ce que R1 a
 *    été écrit pour empêcher.
 */
export const DOMAINES_BRANCHABLES = Object.freeze([
  {
    domaine: 'majorations_heures_sup',
    libelle: 'Majoration des heures supplémentaires',
    litAujourdhui: 'fiche pays du code (bj.js) → planchersDuPays',
    //  Le calcul de paie lit déjà `planchersDuPays`, qui lit la fiche pays.
    //  Le socle pourrait le remplacer : les valeurs sont les mêmes, datées.
    blocage: null,
    peutBrancher: true,
    pourquoi:
      'Les valeurs existent dans la fiche pays ET dans le socle, avec la même '
      + 'unité. Le calcul lit déjà un plancher légal : la source peut changer '
      + 'sans changer la forme du calcul.',
  },
  {
    domaine: 'duree_hebdomadaire',
    libelle: 'Durée légale hebdomadaire',
    litAujourdhui: 'reglePays(code, temps_travail, duree_hebdomadaire)',
    blocage: null,
    peutBrancher: true,
    pourquoi:
      'Une valeur simple, datée, lue au même endroit par le décompte et par le '
      + 'contrôle du temps partiel.',
  },
  {
    domaine: 'plafond_journalier',
    libelle: 'Plafond journalier',
    litAujourdhui: 'resoudrePlafondJournalier → fiche pays',
    blocage: null,
    peutBrancher: true,
    pourquoi:
      'Le plafond est déjà résolu par une fonction dédiée ; elle peut lire le '
      + 'socle au lieu de la fiche sans changer sa signature.',
  },
  {
    domaine: 'taux_heures_complementaires',
    libelle: 'Taux de majoration des heures complémentaires',
    litAujourdhui: 'RIEN — le produit ne valorise pas ces heures',
    //  ⚠️ Ce n'est pas un blocage technique : la loi ne fixe pas ce taux.
    //     Il relève de la convention de branche, puis de l'entreprise.
    blocage: 'aucun texte national ne fixe ce taux — c\u2019est une règle d\u2019entreprise',
    peutBrancher: false,
    pourquoi:
      'Une règle « entreprise » a besoin d’une colonne `entreprise_id` que le '
      + 'socle n’a pas, et d’une lecture que la RLS actuelle interdit à un '
      + 'administrateur d’entreprise.',
  },
  {
    domaine: 'regle_entreprise_quelconque',
    libelle: 'Toute règle de nature « entreprise »',
    litAujourdhui: 'tables historiques (overtime_settings, regles_temps_travail)',
    blocage: 'ni `entreprise_id` dans la table, ni lecture client dans la RLS',
    peutBrancher: false,
    pourquoi:
      'La nature existe dans le vocabulaire, pas dans le schéma. Écrire une '
      + 'règle `entreprise` aujourd’hui créerait une ligne que personne ne '
      + 'peut relier à une entreprise.',
  },
])

/**
 * Le verdict, à partir de ce que la base répond réellement.
 *
 * @param {object} options
 * @param {Array}  [options.regles]      les lignes du socle pour ce pays
 * @param {boolean} [options.lectureAutorisee]
 *        `true` si l'appelant a pu lire le socle (super-admin). `false` ne
 *        veut pas dire « aucune règle » : ça veut dire « on ne peut pas
 *        savoir », et ce sont deux choses différentes.
 */
export function constatSocle({ regles = [], lectureAutorisee = false } = {}) {
  //  ⚠️ SANS LECTURE, ON NE CONCLUT RIEN. Un tableau vide par défaut ferait
  //     dire « aucune règle enregistrée » à qui n'a simplement pas le droit de
  //     regarder — c'est le mensonge par défaut que ce dépôt combat partout.
  if (!lectureAutorisee) {
    return {
      etat: 'illisible',
      total: null,
      parDomaine: [],
      branchable: [],
      nonBranchable: [],
      phrase:
        'Le socle n’a pas pu être lu avec ce compte : on ne peut pas dire s’il '
        + 'est branché. Ce n’est pas la même chose que « aucune règle ».',
    }
  }

  const parDomaineSocle = new Map()
  for (const r of regles || []) {
    const d = r?.domaine
    if (!d) continue
    if (!parDomaineSocle.has(d)) parDomaineSocle.set(d, [])
    parDomaineSocle.get(d).push(r)
  }

  const parDomaine = DOMAINES_BRANCHABLES.map((d) => {
    const lignes = parDomaineSocle.get(d.domaine) || []
    return {
      ...d,
      reglesEnBase: lignes.length,
      //  ⚠️ UN DOMAINE EST « BRANCHÉ » SEULEMENT SI LE CALCUL LE LIT VRAIMENT.
      //     Aucun calcul ne lit encore `encheck_socle_regles` : tous sont donc
      //     « non branchés », même ceux qui POURRAIENT l'être.
      branche: false,
    }
  })

  const branchable = parDomaine.filter((d) => d.peutBrancher)
  const nonBranchable = parDomaine.filter((d) => !d.peutBrancher)

  return {
    etat: 'lisible',
    total: (regles || []).length,
    parDomaine,
    branchable,
    nonBranchable,
    branches: 0,
    phrase:
      `${(regles || []).length} règle(s) lue(s) dans le socle, `
      + `0 lue(s) par un calcul : le socle est enregistré, pas branché. `
      + `${branchable.length} domaine(s) pourraient l’être sans changer la base ; `
      + `${nonBranchable.length} ne le peuvent pas en l’état.`,
  }
}
