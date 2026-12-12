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

// Le titre nomme l'objet, même quand aucune règle n'est choisie.
// La règle applicable et l'état figurent dans le corps de la carte.
export const ETIQUETTE_INDISPONIBLE = 'Heures supplémentaires'

/** Résumé métier ; les autres semaines restent dans le détail replié. */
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
    // La semaine contenant aujourd'hui passe avant les semaines futures ou
    // anciennes. Sans date de référence, ne pas inventer une semaine en cours.
    const aujourdHui = plafond.aujourd_hui || null
    const contientAujourdHui = (s) =>
      Boolean(aujourdHui) && s.debut && s.fin && s.debut <= aujourdHui && aujourdHui <= s.fin

    const aVenir = nonEvalues.filter((s) => s.a_venir === true)
    const commencees = nonEvalues.filter((s) => s.a_venir !== true)
    const semainesEnCours = commencees.filter((s) => Number(s.joursEchues) < 7 && contientAujourdHui(s))
    const partielles = commencees.filter((s) => !semainesEnCours.includes(s))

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

    /*  ── L'ÉCHÉANCE ────────────────────────────────────────────────────────
     *  « Rien à vérifier » sans date oblige à revenir voir. On donne la
     *  première date où quelque chose sera jugeable.
     *
     *  ⚠️ SEULEMENT DANS LE FUTUR. Une semaine passée mal couverte a une fin
     *  antérieure à aujourd'hui : annoncer son lendemain comme « prochain
     *  verdict » donnerait une date déjà écoulée — le genre de détail qui
     *  détruit la confiance dans tout le reste du message.
     */
    const aCloturer = [...aVenir, ...semainesEnCours]
      .filter((s) => s.fin && (!aujourdHui || String(s.fin) >= aujourdHui))
      .map((s) => [String(s.fin), String(s.debut || '')])
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    const jourVerdict = aCloturer.length > 0 ? jourCourt(jourSuivant(aCloturer[0][0])) : null

    let resume
    let periode = null
    let seuil = null
    if (semainesEnCours.length === 1) {
      const semaine = semainesEnCours[0]
      periode = `Cette semaine${nommer(semaine) ? ` — ${nommer(semaine)}` : ''}`
      seuil = semaine.seuil_applique ?? plafond.seuil ?? null
      resume = 'Vérification en fin de semaine.'
    } else if (semainesEnCours.length > 1) {
      resume = 'Semaines en cours : vérification en fin de semaine.'
    } else if (partielles.length > 0) {
      resume = `${pluriel(partielles.length, 'semaine')} incomplète${accord(partielles.length)} : vérification impossible sur cette période.`
    } else if (aVenir.length > 0) {
      resume = 'Aucune semaine en cours sur cette période : rien à vérifier pour l’instant.'
    } else {
      resume = RAISONS_INDISPONIBLE.semaine_a_venir
    }

    // Les autres périodes et l'échéance sont réservées au repli.
    const phrases = []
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
    if (nomsAVenir.length > 0) {
      const sujet = nomsAVenir.length === 1
        ? `La semaine ${nomsAVenir[0]}`
        : `Les semaines ${joindre(nomsAVenir)}`
      phrases.push(`${sujet} ${nomsAVenir.length === 1 ? 'n’a' : 'n’ont'} pas encore commencé : `
        + `il n’y a rien à vérifier de ce côté-là.`)
    }
    const detail = phrases.join(' ')

    //  ⚠️ PAS DE DOUBLE POINT. `jourCourt` rend déjà « 21 déc. » ; ajouter une
    //  phrase derrière produisait « du 14 déc. au 20 déc.. ».
    const prochaine = aCloturer.length > 0
      ? `Prochain verdict : le ${jourVerdict}`
        + ` (semaine du ${jourCourt(aCloturer[0][1])} au ${jourCourt(aCloturer[0][0])})`
      : null

    //  `raison` est conservé comme ALIAS du détail : `HeuresSupplementaires`
    //  et les tests lisent encore `raison`, et une rupture silencieuse de ce
    //  champ ferait disparaître le texte d'un écran voisin.
    return { etiquette: ETIQUETTE_INDISPONIBLE, resume, periode, seuil, detail, prochaine, raison: detail }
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
