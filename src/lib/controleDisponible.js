// src/lib/controleDisponible.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧭 « CE CONTRÔLE N'A PAS ÉTÉ FAIT » — le dire, au lieu de laisser croire
//
// LE DÉFAUT QUE CE FICHIER CORRIGE (G7, constat V-B3)
//   Quand aucun seuil n'est configuré, les écrans d'alerte se taisent — et c'est
//   la bonne décision : une alerte est une affirmation, elle exige une règle
//   choisie (§5.3.1). Mais le silence, à côté d'un tableau rempli de chiffres,
//   se lit comme « tout va bien ». Un « 0 dépassement » silencieux fait croire à
//   une conformité qui n'a jamais été évaluée.
//
//   Le fondateur avait tranché dans les deux sens, et les deux sont vrais :
//     · pas d'alerte rouge sur une règle que personne n'a posée ;
//     · mais pas de blanc qui se lise comme une conformité.
//   D'où ce module : l'alerte reste MUETTE, et l'écran qui prétend mesurer dit
//   explicitement que ce contrôle-là n'a pas été fait, et pourquoi.
//
// CE QU'IL NE FAIT JAMAIS
//   · inventer un seuil (le défaut produit de 48 h n'est pas une règle) ;
//   · présenter « non évalué » comme « conforme » ;
//   · utiliser le mot « légal » : aucune source pays n'est vérifiée (D5).
//
// ⚠️ Fonctions PURES : la règle se vérifie sans base et sans écran.
// ═══════════════════════════════════════════════════════════════════════════

//  Nommer une semaine (« du 05/10 au 11/10 ») : sans cela, deux messages
//  portant sur deux semaines différentes semblent se contredire.
import { jourCourt, jourSuivant } from '../utils/jourCourt'

/** Les trois raisons d'un contrôle non fait, en français. */
export const RAISONS_INDISPONIBLE = {
  aucun_seuil: 'Aucun seuil hebdomadaire choisi par l’entreprise : ce contrôle n’est pas fait.',
  desactive: 'L’alerte hebdomadaire a été désactivée par une décision enregistrée.',
  case_decochee: 'L’alerte hebdomadaire n’est pas activée : personne n’a demandé à être prévenu.',
  non_calcule: 'Le calcul de la semaine n’est pas disponible pour cette période.',
  lecture_impossible: 'Le seuil n’a pas pu être lu : ce contrôle n’est pas fait.',
  regle_sans_verdict: 'Les semaines n’ont pas pu être rattachées à une règle : aucun verdict n’est prononcé.',
  semaine_en_cours: 'La semaine en cours n’est pas terminée : le contrôle se prononcera une fois tous ses jours échus.',
  semaine_a_venir: 'Cette semaine n’a pas encore commencé : il n’y a rien à contrôler.',
  semaine_partielle: 'La semaine n’est couverte que partiellement : « aucun dépassement » ne s’y prononce pas.',
}

/*  ═══════════════════════════════════════════════════════════════════════════
 *  « CONTRÔLE INDISPONIBLE » NE DIT PAS DE QUOI IL PARLE (constat 13/12/2026)
 *
 *  Retour du responsable : « Contrôle indisponible, je ne comprends même pas
 *  de quoi il s'agit. Le titre ne me parle pas. »
 *
 *  Il a raison, et c'est mesurable : un titre doit dire SUR QUOI porte
 *  l'information. « Contrôle » est un mot de l'intérieur ; un responsable
 *  n'a pas de « contrôle », il a des heures supplémentaires à surveiller.
 *  On nomme donc l'objet : le dépassement des heures de la semaine.
 *
 *  ⚠️ POURQUOI PAS « Contrôle non calculé ».
 *     Le contrôle n'est pas EN PANNE : il n'a pas encore de matière. Dire
 *     « non calculé » fait chercher une panne là où il faut seulement
 *     attendre. « Pas encore vérifié » dit l'attente sans accuser personne.
 *  ═══════════════════════════════════════════════════════════════════════════ */
export const ETIQUETTE_INDISPONIBLE = 'Dépassement pas encore vérifié'

/**
 * ⚠️ POURQUOI `ETIQUETTE_INDISPONIBLE` EST AUSSI COURTE.
 *
 *    Elle coiffe DEUX situations différentes, et les mots doivent donc
 *    rester justes dans les deux :
 *      · les semaines n'ont pas eu lieu → il n'y a rien à vérifier ;
 *      · le seuil n'est pas choisi  → il y a de la matière, mais pas de règle.
 *    Un titre plus précis (« X semaines à venir ») mentirait dans le second
 *    cas. C'est le DÉTAIL qui distingue ; le titre dit seulement l'état.
 */

/**
 *  LE CONSTAT COURT — une phrase, pour un responsable pressé.
 *
 *  ⚠️ UNE SEULE PHRASE, ET LE NOMBRE EN PREMIER.
 *    « 3 semaines pas encore commencées, 1 en cours » se lit d'un coup d'œil,
 *    là où la phrase d'origine demandait de compter trois dates avant de
 *    comprendre qu'il n'y avait rien à faire.
 */
export function resumeControleIndisponible(plafond) {
  const etat = pourquoiControleIndisponible(plafond)
  if (!etat) return null
  return { etiquette: etat.etiquette, resume: etat.resume, detail: etat.detail }
}

/**
 * Pourquoi le contrôle hebdomadaire n'a pas été fait, ou `null` s'il a été fait.
 *
 * @param {object|null} plafond  l'objet `plafond_hebdo` du moteur
 * @returns {{etiquette: string, raison: string}|null}
 */
export function pourquoiControleIndisponible(plafond) {
  //  ⚠️ LA CARTE PARLE DÉJÀ (constat : carte « Contrôle hebdomadaire » suivie
  //  de la ligne, décembre 2026).
  //
  //  `AlerteHebdoCard` nomme UNE PAR UNE les semaines sans verdict, avec leurs
  //  dates. Reprendre la parole ici pour dire la même chose en moins précis
  //  produit deux messages qui se répètent — et, quand les deux formulations
  //  diffèrent, deux messages qui semblent se contredire.
  //
  //  La règle est la même que celle de la carte : s'il existe au moins une
  //  semaine marquée `regle_resolue: false`, c'est ELLE qui l'explique. La
  //  ligne garde la parole pour tous les autres silences (aucun seuil choisi,
  //  alerte désactivée, semaine en cours, calcul absent).
  const sansVerdict = ((plafond && plafond.semaines) || []).filter(
    (s) => s && s.regle_resolue === false,
  )
  if (sansVerdict.length > 0) return null

  //  Évalué : il n'y a rien à dire de plus que le résultat lui-même.
  //  ⚠️ SAUF si la semaine n'a pas été vécue en entier. Une semaine en cours ou
  //  à venir n'est pas « sans dépassement » : elle n'a pas encore eu lieu. La
  //  dire conforme serait exactement la faute que ce module existe pour éviter.
  if (plafond && plafond.disponible === true) {
    const enCours = (plafond.semaines || []).filter(
      (s) => s && (s.a_venir === true || s.partielle === true),
    )
    if (enCours.length === 0) return null
    //  Une semaine partielle ET un dépassement prouvé : l'alerte parle de
    //  cette semaine-là, la ligne n'a pas à la contredire.
    if (enCours.every((s) => s.depasse === true)) return null

    //  ⚠️ PLUSIEURS SEMAINES, PLUSIEURS VÉRITÉS. Une carte peut signaler un
    //  dépassement sur une semaine pendant qu'une AUTRE semaine n'a pas encore
    //  commencé. Dire « cette semaine n'a pas commencé » sans nommer laquelle
    //  donne l'impression que le message contredit l'alerte, ou qu'il la
    //  relativise. On nomme donc la ou les semaines concernées.
    const nonEvalues = enCours.filter((s) => s.depasse !== true)

    //  ⚠️ DEUX SITUATIONS, DEUX PHRASES — les confondre fait douter de tout
    //  (constat du 10/12/2026, fiche de Hippo, décembre 2026).
    //
    //  La fiche affichait : « La semaine du 14 déc. au 20 déc. et du 21 déc. au
    //  27 déc. et du 28 déc. au 3 janv. n’a pas encore commencé », alors que
    //  nous étions le 10 décembre. Deux fautes dans une phrase :
    //
    //   1. trois semaines collées sous un « La semaine » au singulier : on ne
    //      sait plus combien il y en a, ni de laquelle on parle ;
    //   2. TOUTES n'étaient pas « à venir » : celle du 14 avait commencé le 7.
    //
    //  Et ces deux cas ne disent pas la même chose au lecteur :
    //   · pas commencée  → il n'y a rien à regarder ;
    //   · commencée, pas finie → il y a des heures, le verdict viendra.
    //  On les sépare, et on nomme chaque semaine pour ce qu'elle est.
    //  ⚠️ TROIS POPULATIONS, PAS DEUX. Une semaine peut être :
    //   · à venir                     → il n'y a rien à regarder ;
    //   · commencée, pas finie        → il y a des heures, le verdict viendra ;
    //   · PASSÉE mais mal couverte    → elle ne sera jamais complète.
    //  La troisième est celle qui piège : une semaine d'octobre vue le 20
    //  octobre n'est pas « en cours ». La dire telle quelle ferait attendre
    //  un verdict qui ne viendra jamais.
    const aujourdHui = plafond.aujourd_hui || null
    const contientAujourdHui = (s) =>
      Boolean(aujourdHui) && s.debut && s.fin && s.debut <= aujourdHui && aujourdHui <= s.fin

    const aVenir = nonEvalues.filter((s) => s.a_venir === true)
    const commencees = nonEvalues.filter((s) => s.a_venir !== true)
    const semainesEnCours = commencees.filter((s) => Number(s.joursEchues) < 7 && contientAujourdHui(s))
    const partielles = commencees.filter((s) => !semainesEnCours.includes(s))

    /*  ═══════════════════════════════════════════════════════════════════════
     *  DEUX TEXTES, DEUX USAGES (constat 13/12/2026)
     *
     *  Le message d'origine était UN SEUL paragraphe de six lignes, qui
     *  nommait chaque semaine. Un responsable qui ouvre cet écran entre deux
     *  rendez-vous n'y lisait rien : trois dates étalées, deux cas différents,
     *  et la seule information utile (« rien à faire pour l'instant »)
     *  arrivait en dernier.
     *
     *  On sépare donc :
     *    · `resume` — ce qu'il faut retenir, en une phrase, avec des NOMBRES.
     *      Il reste visible en permanence.
     *    · `detail` — les dates exactes, semaine par semaine. Il vit derrière
     *      « En savoir plus » : celui qui vérifie une paie y va, celui qui
     *      passe y va aussi en un clic, et personne ne subit le paragraphe.
     *
     *  ⚠️ LE RÉSUMÉ NE DOIT JAMAIS MENTIR PAR RACCOURCI. « 3 semaines » sans
     *  dire qu'une autre a commencé laisserait croire qu'aucun chiffre
     *  n'existe. On nomme les populations dès qu'elles coexistent.
     *  ═══════════════════════════════════════════════════════════════════════ */
    const nommer = (s) => (s.debut && s.fin ? `du ${jourCourt(s.debut)} au ${jourCourt(s.fin)}` : null)
    const periodes = (liste) => liste.map(nommer).filter(Boolean)
    const joindre = (morceaux) => (morceaux.length <= 1
      ? (morceaux[0] || '')
      : `${morceaux.slice(0, -1).join(', ')} et ${morceaux[morceaux.length - 1]}`)
    const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`
    const accord = (n) => (n > 1 ? 's' : '')

    const nomsAVenir = periodes(aVenir)
    const nomsEnCours = periodes(semainesEnCours)
    const nomsPartielles = periodes(partielles)

    //  ── Résumé : le nombre d'abord, le cas ensuite ───────────────────────
    //
    //  ⚠️ « RIEN À VÉRIFIER » N'EST VRAI QUE POUR UNE SEMAINE QUI N'A PAS EU
    //  LIEU. Une semaine commencée contient déjà des heures : dire « rien à
    //  vérifier » laisserait croire qu'elles sont propres. Pour celles-là, la
    //  seule information honnête est l'ÉCHÉANCE.
    const morceaux = []
    if (aVenir.length > 0) {
      morceaux.push(`${pluriel(aVenir.length, 'semaine')} pas encore commencée${accord(aVenir.length)}`)
    }
    if (semainesEnCours.length > 0) {
      morceaux.push(`${pluriel(semainesEnCours.length, 'semaine')} en cours`)
    }
    if (partielles.length > 0) {
      morceaux.push(`${pluriel(partielles.length, 'semaine')} incomplète${accord(partielles.length)}`)
    }
    /*  ⚠️ LE RÉSUMÉ N'EST PAS UNE RÉDUCTION DU DÉTAIL : C'EST UNE RÉPONSE.
     *
     *  La première version finissait par « le verdict de la semaine en cours
     *  viendra à la fin de la semaine ». Vrai, mais ce n'est pas la question
     *  qu'on se pose. La question, devant des heures supplémentaires, est
     *  UNIQUE : « est-ce que j'ai quelque chose à faire, moi, maintenant ? »
     *
     *  On répond donc par l'ACTION, pas par le mécanisme :
     *    · rien     → « rien à vérifier pour l’instant. »   (on peut passer)
     *    · en cours → « vérification en fin de semaine. »    (on attend)
     *    · incomplet→ « vérification impossible sur la période. » (on sait)
     *  La mécanique — dates, causes, échéance — vit dans le détail.
     */
    const action = semainesEnCours.length > 0
      ? 'vérification en fin de semaine.'
      : (partielles.length > 0
        ? 'vérification impossible sur cette période.'
        : 'rien à vérifier pour l’instant.')
    const resume = morceaux.length > 0
      ? `${morceaux.join(', ')} — ${action}`
      : RAISONS_INDISPONIBLE.semaine_a_venir

    //  ── Détail : les dates, semaine par semaine ───────────────────────────
    const phrases = []
    if (nomsAVenir.length > 0) {
      const sujet = nomsAVenir.length === 1
        ? `La semaine ${nomsAVenir[0]}`
        : `Les semaines ${joindre(nomsAVenir)}`
      phrases.push(`${sujet} ${nomsAVenir.length === 1 ? 'n’a' : 'n’ont'} pas encore commencé : il n’y a rien à vérifier de ce côté-là.`)
    }
    if (nomsEnCours.length > 0) {
      const une = nomsEnCours.length === 1
      phrases.push(`${une ? 'La semaine' : 'Les semaines'} ${joindre(nomsEnCours)} `
        + `${une ? 'n’est' : 'ne sont'} pas encore terminée${accord(nomsEnCours.length)} : `
        + `le verdict viendra à la fin de la semaine.`)
    }
    if (nomsPartielles.length > 0) {
      const une = nomsPartielles.length === 1
      phrases.push(`${une ? 'La semaine' : 'Les semaines'} ${joindre(nomsPartielles)} `
        + `${une ? 'n’est' : 'ne sont'} couverte${accord(nomsPartielles.length)} que partiellement : `
        + `« aucun dépassement » ne peut pas s’y prononcer.`)
    }
    const detail = phrases.join(' ')

    //  ── QUAND le verdict tombera (le manque le plus coûteux) ──────────────
    //  « Rien à vérifier » sans échéance oblige à revenir voir. On donne la
    //  première date où quelque chose sera jugeable.
    //
    //  ⚠️ SEULEMENT DANS LE FUTUR. Une semaine passée mal couverte a une fin
    //  antérieure à aujourd'hui : annoncer son lendemain comme « prochain
    //  verdict » donnerait une date déjà écoulée — le genre de détail qui
    //  détruit la confiance dans tout le reste du message.
    const aCloturer = [...aVenir, ...semainesEnCours]
      .filter((s) => s.fin && (!aujourdHui || String(s.fin) >= aujourdHui))
      .map((s) => [String(s.fin), String(s.debut || '')])
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    //  ⚠️ PAS DE DOUBLE POINT. `jourCourt` rend déjà « 21 déc. » ; ajouter une
    //  phrase derrière produisait « du 14 déc. au 20 déc.. » — le genre de
    //  détail qui fait douter du reste du message.
    const prochaine = aCloturer.length > 0
      ? `Prochain verdict : le ${jourCourt(jourSuivant(aCloturer[0][0]))}`
        + ` (semaine du ${jourCourt(aCloturer[0][1])} au ${jourCourt(aCloturer[0][0])})`
      : null

    //  `raison` est conservé comme ALIAS du détail : `HeuresSupplementaires`
    //  et les tests lisent encore `raison`, et une rupture silencieuse de ce
    //  champ ferait disparaître le texte d'un écran voisin.
    return { etiquette: ETIQUETTE_INDISPONIBLE, resume, detail, prochaine, raison: detail }

  }

  //  Aucun objet du tout : le calcul n'a pas été produit (période vide, panne).
  if (!plafond) {
    return {
      etiquette: ETIQUETTE_INDISPONIBLE,
      raison: RAISONS_INDISPONIBLE.non_calcule,
    }
  }

  //  Le moteur explique son silence ; on traduit son motif, on ne le réécrit pas.
  //
  //  ⚠️ L'ORDRE COMPTE (constat de vérification). `motif_silence` vient du
  //  chargeur SANS DATE : il décrit l'état « aujourd'hui » du réglage
  //  d'entreprise, pas la raison pour laquelle les semaines n'ont pas été
  //  jugées. Quand le moteur a une raison propre — « 5 semaine(s) sans règle
  //  résolue » —, c'est ELLE qui est vraie.
  //
  //  Cas réel : serveur sans les migrations, seuil d'entreprise à 45 h
  //  enregistré. L'ancien ordre affichait « Aucun seuil hebdomadaire choisi
  //  par l'entreprise » — faux, et il envoyait chercher un réglage qui existe.
  const motif = String(plafond.motif || plafond.motif_silence || '')
  if (/désactivée par une décision/i.test(motif)) {
    return { etiquette: ETIQUETTE_INDISPONIBLE, raison: RAISONS_INDISPONIBLE.desactive }
  }
  if (/case «|n’est pas cochée|n'est pas cochée/i.test(motif)) {
    return { etiquette: ETIQUETTE_INDISPONIBLE, raison: RAISONS_INDISPONIBLE.case_decochee }
  }
  if (/aucun seuil/i.test(motif)) {
    return { etiquette: ETIQUETTE_INDISPONIBLE, raison: RAISONS_INDISPONIBLE.aucun_seuil }
  }
  if (/lecture/i.test(motif)) {
    return { etiquette: ETIQUETTE_INDISPONIBLE, raison: RAISONS_INDISPONIBLE.lecture_impossible }
  }
  //  ⚠️ Le moteur n'a jugé AUCUNE semaine faute de règle résolue (migration
  //  absente, panne de la RPC datée). Le repli final répondait « aucun seuil
  //  choisi » — faux quand un seuil EST enregistré. On dit ce qui s'est
  //  réellement passé, sans accuser un réglage qui existe.
  if (/sans règle résolue|sans regle resolue/i.test(motif)) {
    return { etiquette: ETIQUETTE_INDISPONIBLE, raison: RAISONS_INDISPONIBLE.regle_sans_verdict }
  }

  //  Un silence non expliqué ne devient pas un silence rassurant — et il ne
  //  devient pas non plus une accusation précise. Avant, ce repli rendait
  //  « Aucun seuil hebdomadaire choisi par l'entreprise » alors qu'il n'en
  //  savait rien : un motif inconnu n'autorise pas à nommer une cause.
  return { etiquette: ETIQUETTE_INDISPONIBLE, raison: RAISONS_INDISPONIBLE.regle_sans_verdict }
}

/**
 * Ce que la semaine « prévue » et la semaine « pointée » sont — et ne sont pas.
 *
 * V-C2 : le planning prévu et les heures badgées sont deux sources distinctes.
 * On le dit à l'écran, parce qu'un écart entre deux colonnes voisines se lit
 * sinon comme une erreur de calcul, ou pire, comme un contrôle de conformité.
 */
export const SOURCES_TEMPS = {
  prevue: {
    etiquette: 'Prévu',
    precision: 'Horaires affectés au planning — ce qui était prévu, pas ce qui a été fait.',
  },
  pointee: {
    etiquette: 'Pointé',
    precision: 'Badgeages réels — ce qui a été fait, pas ce qui était prévu.',
  },
}

/**
 * Une ligne de légende qui nomme les deux sources.
 * Rendue telle quelle à l'écran, elle évite deux confusions d'un coup.
 */
export function legendeDesDeuxSources() {
  return `« ${SOURCES_TEMPS.prevue.etiquette} » : ${SOURCES_TEMPS.prevue.precision} « ${SOURCES_TEMPS.pointee.etiquette} » : ${SOURCES_TEMPS.pointee.precision}`
}
