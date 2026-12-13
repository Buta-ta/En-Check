/**
 * L'ÉLIGIBILITÉ D'UN SALARIÉ À UNE RÈGLE DU PAYS — et ce qu'on refuse de deviner
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ LE PROBLÈME, POSÉ PAR LE FONDATEUR
 *
 *   « Sur la grossesse, ça nous oblige à affirmer côté employé le genre de
 *     l'employé aussi. »
 *
 *   Il a raison, et c'est plus grave qu'une case à remplir. Le code du travail
 *   béninois interdit à l'employeur de prendre en compte « le sexe » — SAUF pour
 *   les textes QUI PROTÈGENT LES FEMMES (art. 4). Le congé de maternité, la
 *   protection contre le licenciement et l'allaitement (art. 170 à 173) sont
 *   exactement dans cette exception.
 *
 *   Donc : sans le genre, ces règles ne s'appliquent à personne. Avec un genre
 *   DEVINÉ, elles s'appliquent au hasard. Et un congé de maternité accordé à un
 *   homme n'est pas une générosité, c'est une erreur de droit.
 *
 * ⚠️ ET LA DISTINCTION QUI GOUVERNE TOUT CE FICHIER
 *
 *   LE GENRE se demande et se stocke : ce n'est pas une donnée de santé, c'est
 *   une donnée d'état civil, et le code en a besoin.
 *
 *   LA GROSSESSE ne se demande PAS. Aucun texte lu n'oblige la salariée à
 *   déclarer sa grossesse à son employeur : l'article 171 protège même celle
 *   dont l'employeur ignore l'état, en lui donnant quinze jours pour justifier
 *   après un licenciement. Exiger la donnée, ce serait créer une obligation que
 *   la loi ne crée pas — et, pour une donnée de santé, c'est un choix qui
 *   n'appartient pas au produit.
 *
 * ⚠️ CE QUE CE MODULE NE FAIT PAS
 *
 *   Il ne complète JAMAIS une donnée manquante par une valeur par défaut. Pas
 *   de « femme par défaut », pas de « homme par défaut ». Il rend `null`, et il
 *   dit ce que cela empêche.
 */

import { obligationPays } from '../data/pays'

/** Pourquoi une règle ne peut pas être appliquée à ce salarié. */
export const MOTIF_NON_APPLICABLE = Object.freeze({
  /** Une condition d'application n'est pas renseignée : on ne sait pas. */
  DONNEE_MANQUANTE: 'DONNEE_MANQUANTE',
  /** La condition est renseignée et elle exclut le salarié. */
  EXCLU_PAR_LA_CONDITION: 'EXCLU_PAR_LA_CONDITION',
  /** Le pays ne déclare pas cette obligation. */
  PAYS_SANS_REGLE: 'PAYS_SANS_REGLE',
  /** Le pays déclare l'obligation sans dire à qui elle s'applique. */
  CONDITION_NON_DECLAREE: 'CONDITION_NON_DECLAREE',
})

/**
 * Les valeurs de genre que le produit sait lire, et leurs ALIAS.
 *
 * ⚠️ CE N'EST PAS UNE DEVINETTE, C'EST UNE TABLE FERMÉE — et la nuance est
 *    tout. Le formulaire de la fiche enregistre `M` ou `F`, mais cinq ans de
 *    données importées écrivent aussi « Femme » et « Homme ». Refuser ces deux
 *    mots rendrait la moitié du parc inutilisable ; les accepter au cas par cas
 *    par `includes()` transformerait « Femelle » en salariée et « Mineur » en
 *    salarié. Une liste explicite, courte et relue fait les deux.
 *
 *    Ce qui n'est PAS dans la liste reste INCONNU. Le produit ne le convertit
 *    pas, il le signale : une donnée d'état civil se corrige à la source.
 */
const ALIAS_GENRE = Object.freeze({
  F: ['F', 'FEMME', 'FEMININ', 'FÉMININ'],
  M: ['M', 'HOMME', 'MASCULIN'],
})

const GENRES_CONNUS = Object.freeze(Object.keys(ALIAS_GENRE))

/** Normalise ce qui est en base. Ne devine rien hors de la table fermée. */
export function genreLisible(valeur) {
  if (valeur === null || valeur === undefined) return null
  const v = String(valeur).trim().toUpperCase()
  if (v === '') return null
  for (const code of GENRES_CONNUS) {
    if (ALIAS_GENRE[code].includes(v)) return code
  }
  //  ⚠️ Hors table : rendu tel quel, JAMAIS converti. « F. », « Femelle »,
  //     « Mineur » ne sont pas des genres lisibles, et une conversion
  //     approximative sur une donnée d'état civil se retrouve dans un acte.
  return { inconnu: String(valeur).trim() }
}

/**
 * Les conditions d'application déclarées par le PAYS pour une obligation.
 *
 * ⚠️ Un pays qui ne déclare rien n'est pas un pays sans condition : c'est un
 *    pays dont on ne sait pas à qui la règle s'applique. La distinction est
 *    rendue, elle n'est pas effacée.
 */
export function conditionsDeLObligation(code, domaine) {
  const obligation = obligationPays(code, domaine)
  if (!obligation) {
    return { declarees: false, conditions: [], motif: MOTIF_NON_APPLICABLE.PAYS_SANS_REGLE }
  }
  const conditions = obligation.condition_application
  if (!Array.isArray(conditions) || conditions.length === 0) {
    return {
      declarees: false,
      conditions: [],
      motif: MOTIF_NON_APPLICABLE.CONDITION_NON_DECLAREE,
      libelle: obligation.libelle,
    }
  }
  return { declarees: true, conditions, motif: null, libelle: obligation.libelle }
}

/**
 * Ce salarié peut-il relever de cette obligation du pays ?
 *
 * @param {string} code            le pays de l'ENTREPRISE
 * @param {string} domaine         l'obligation visée
 * @param {object} salarie         { gender, ... } — tel que lu en base
 * @returns {{ applicable: boolean|null, motif: string|null, texte: string,
 *             conditions: object[], manquantes: object[] }}
 *
 * ⚠️ `applicable` vaut `null` quand on ne sait pas — PAS `false`. « Je ne sais
 *    pas » et « non » ne s'affichent pas de la même façon : le premier est une
 *    invitation à renseigner, le second est une décision.
 */
export function eligibilite(code, domaine, salarie = {}) {
  const { declarees, conditions, motif, libelle } = conditionsDeLObligation(code, domaine)

  if (motif === MOTIF_NON_APPLICABLE.PAYS_SANS_REGLE) {
    return {
      applicable: null,
      motif,
      conditions: [],
      manquantes: [],
      texte:
        `Le pays « ${code} » ne déclare pas l'obligation « ${domaine} ». `
        + "Ce n'est pas une exclusion : c'est une absence de règle.",
    }
  }

  if (!declarees) {
    return {
      applicable: null,
      motif,
      conditions: [],
      manquantes: [],
      texte:
        `« ${libelle} » ne dit pas À QUI elle s'applique. Le produit ne peut `
        + 'donc pas décider si ce salarié est concerné — et il ne le suppose pas.',
    }
  }

  const manquantes = []
  const excluantes = []

  for (const c of conditions) {
    //  ⚠️ Seules les conditions dont la valeur est un GENRE sont évaluées ici.
    //     Une condition de grossesse n'est PAS évaluée : elle n'est pas
    //     obligatoire, et le produit refuse de la réclamer.
    if (c.cle !== 'genre') continue

    const lu = genreLisible(salarie.gender)

    if (lu === null) {
      manquantes.push({
        ...c,
        texte:
          `Le genre du salarié n'est pas renseigné. « ${libelle} » en dépend `
          + `(${c.article}), et le produit ne le suppose pas : `
          + '« femme par défaut » appliquerait un congé de maternité au hasard.',
      })
      continue
    }

    if (lu && lu.inconnu !== undefined) {
      manquantes.push({
        ...c,
        texte:
          `Le genre enregistré (« ${lu.inconnu} ») n'est ni « F » ni « M ». `
          + "Le produit ne le convertit pas : une valeur d'état civil se "
          + 'corrige à la source, elle ne se devine pas ici.',
      })
      continue
    }

    //  La règle de maternité du Bénin ne vise QUE les salariées. Ce n'est pas
    //  une préférence : c'est le texte (art. 170 à 173), et l'article 4 le
    //  permet expressément pour les textes protégeant les femmes.
    if (lu !== 'F') {
      excluantes.push({
        ...c,
        texte:
          `Le salarié est enregistré « ${lu} ». Les articles 170 à 173 ne `
          + 'visent que la salariée enceinte : le congé de maternité ne lui est '
          + 'pas applicable, et le produit ne le lui accorde pas « par '
          + 'générosité ».',
      })
    }
  }

  if (manquantes.length > 0) {
    return {
      applicable: null,
      motif: MOTIF_NON_APPLICABLE.DONNEE_MANQUANTE,
      conditions,
      manquantes,
      texte:
        `« ${libelle} » ne peut pas être appliquée : ${manquantes.length} `
        + 'condition(s) d’application non renseignée(s).',
    }
  }

  if (excluantes.length > 0) {
    return {
      applicable: false,
      motif: MOTIF_NON_APPLICABLE.EXCLU_PAR_LA_CONDITION,
      conditions,
      manquantes: [],
      texte:
        `« ${libelle} » ne s'applique pas à ce salarié : `
        + excluantes.map(e => e.texte).join(' '),
    }
  }

  return {
    applicable: true,
    motif: null,
    conditions,
    manquantes: [],
    texte: `« ${libelle} » s'applique à ce salarié.`,
  }
}

/**
 * L'état du GENRE dans une entreprise — ce qui bloque, et combien.
 *
 * ⚠️ C'est la mesure que le fondateur demandait sans la nommer : « ça nous
 *    oblige à affirmer le genre côté employé ». Voici combien de salariés sont
 *    dans l'impossibilité, et pourquoi ce n'est pas un détail.
 */
export function etatDuGenre(code, salaries = [], domaine) {
  const lignes = salaries.map((s) => {
    const lu = genreLisible(s.gender)
    const nom = [s.last_name, s.first_name].filter(Boolean).join(' ') || s.id || '—'
    if (lu === null) {
      return {
        salarie: nom,
        id: s.id,
        genre: null,
        etat: 'ABSENT',
        texte:
          'Genre non renseigné : les règles de maternité ne peuvent pas être '
          + 'appliquées, ni écartées.',
      }
    }
    if (lu && lu.inconnu !== undefined) {
      return {
        salarie: nom,
        id: s.id,
        genre: null,
        brute: lu.inconnu,
        etat: 'INCONNU',
        texte:
          `Genre enregistré « ${lu.inconnu} » : valeur non reconnue, à corriger `
          + "à la source. Le produit ne la convertit pas.",
      }
    }
    return {
      salarie: nom,
      id: s.id,
      genre: lu,
      etat: 'RENSEIGNE',
      texte: lu === 'F'
        ? 'Salariée : les règles de maternité peuvent s’appliquer.'
        : 'Salarié : les règles de maternité ne s’appliquent pas.',
    }
  })

  const absents = lignes.filter(l => l.etat === 'ABSENT')
  const inconnus = lignes.filter(l => l.etat === 'INCONNU')
  const nonResolus = absents.length + inconnus.length
  //  ⚠️ Le domaine est un PARAMÈTRE OBLIGATOIRE, et sans valeur par défaut.
  //     Un défaut aurait l'air d'un service ; c'est un piège. Ce module n'a pas
  //     à savoir que la maternité est aujourd'hui la seule obligation qui
  //     dépende du genre — le jour où une autre en dépendra, le défaut serait
  //     resté sur la mauvaise. L'appelant nomme l'obligation qu'il mesure.
  if (!domaine) {
    throw new Error(
      'etatDuGenre : le domaine est obligatoire. Il n’y a pas de défaut — '
      + 'mesurer le genre « en général » n’a pas de sens : on le mesure pour '
      + 'une obligation précise.',
    )
  }
  const obligation = obligationPays(code, domaine)

  return {
    pays: code,
    salarie_obligation: Boolean(obligation),
    total: lignes.length,
    renseignes: lignes.filter(l => l.etat === 'RENSEIGNE').length,
    absents,
    inconnus,
    non_resolus: nonResolus,
    lignes,
    /**
     * ⚠️ `complet` n'est pas `conforme`. Une entreprise dont tous les salariés
     *    sont renseignés n'est pas « en règle » : elle est CAPABLE d'appliquer
     *    la règle. La conformité, elle, se juge sur le congé réellement pris.
     */
    complet: nonResolus === 0,
    verdict: nonResolus === 0
      ? `Les ${lignes.length} salarié(s) ont un genre lisible : les règles de `
        + 'maternité peuvent être appliquées ou écartées, sans supposition.'
      : `${nonResolus} salarié(s) sur ${lignes.length} sans genre lisible : `
        + "les règles de maternité ne peuvent être ni appliquées, ni écartées "
        + 'pour eux. Ce n’est pas une conformité manquante, c’est une donnée '
        + 'manquante.',
  }
}

/**
 * Le texte à montrer quand un formulaire refuse d'enregistrer SANS le genre.
 *
 * ⚠️ POURQUOI CETTE FONCTION EXISTE, ALORS QUE L'ÉCRAN AVAIT DÉJÀ UN MESSAGE.
 *
 *    Le message de l'écran citait « art. 170 à 173 » — les articles du code
 *    BÉNINOIS. Il était juste pour une entreprise béninoise et faux pour
 *    toutes les autres : pour une entreprise congolaise, il cite des articles
 *    qui ne la régissent pas ; pour un pays qui ne protège pas la maternité,
 *    il affirme une obligation inexistante.
 *
 *    Ici, le texte vient de la fiche. Il se dégrade proprement :
 *      · le pays déclare la condition  → ses articles, son motif ;
 *      · le pays ne la déclare pas     → on le dit, on ne cite rien ;
 *      · le pays est inconnu           → on demande la donnée sans invoquer
 *                                        une loi qu'on n'a pas lue.
 *
 * @param {string|null} code  pays de l'ENTREPRISE (pas du salarié)
 * @param {string} domaine    obligation visée — OBLIGATOIRE, comme partout
 *   dans ce module. Un défaut « maternité » aurait l'air d'un service : le
 *   jour où une autre obligation dépendra du genre, il serait resté sur la
 *   mauvaise, et personne ne l'aurait vu.
 * @returns {string} un message affichable tel quel
 */
export function texteGenreObligatoire(code, domaine) {
  if (!domaine) {
    throw new Error(
      'texteGenreObligatoire : le domaine est obligatoire. Il n’y a pas de '
      + 'défaut — on n’invoque pas une loi sans dire laquelle.',
    )
  }
  const repli =
    'Le genre est obligatoire : sans lui, le produit ne peut ni appliquer ni '
    + 'écarter les règles qui protègent la maternité — et il refuse de le '
    + 'supposer.'

  if (!code) return repli

  const conditions = conditionsDeLObligation(code, domaine)

  if (conditions.motif === MOTIF_NON_APPLICABLE.PAYS_SANS_REGLE) {
    return (
      `Le pays « ${code} » ne déclare aucune obligation « ${domaine} » dans sa `
      + "fiche : le produit n'invoque donc aucune loi pour exiger ce champ. "
      + 'Le genre reste demandé pour l’état civil du salarié.'
    )
  }

  if (!conditions.declarees) {
    return repli
  }

  const genre = conditions.conditions.find((c) => c && c.cle === 'genre')
  if (!genre) return repli

  //  ⚠️ Pas de « (art. 4) » recollé à la fin : le motif béninois cite déjà
  //     ses articles dans sa phrase. Une parenthèse ajoutée ferait doublon.
  const motif = genre.motif || genre.sans_donnee || repli
  return `Le genre est obligatoire : ${motif}`
}
