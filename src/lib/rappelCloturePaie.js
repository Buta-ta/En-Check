// src/lib/rappelCloturePaie.js
import { lundiDeLaSemaine, dimancheDeLaSemaine } from './cumulSemaineParJour'

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ LA SEMAINE À CHEVAL SUR DEUX MOIS — ce que la loi permet, et ce qu'elle
//    ne permet pas.
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE PROBLÈME, ET IL N'A PAS DE SOLUTION PARFAITE.
//
//    Trois textes béninois se contredisent dès qu'une semaine chevauche deux
//    mois :
//
//      art. 147 — les heures supplémentaires se comptent PAR SEMAINE
//                 (« de la 41e à la 48e heure ») ;
//      art. 222 — le salaire d'un mois est payé AU PLUS TARD huit jours après
//                 la fin de ce mois ;
//      art. 209 — le salaire est la contrepartie du travail fourni.
//
//    Le 30 juin au soir, la semaine qui a commencé le lundi 29 n'est pas finie.
//    On ne peut donc pas savoir si elle dépassera 40 h. Et on ne peut pas
//    attendre le 5 juillet pour payer juin : l'article 222 l'interdit.
//
//    Il faut choisir lequel des trois on assume de ne pas satisfaire au
//    cordeau. Ce module choisit, et DIT lequel.
//
// ⚠️ LA RÈGLE RETENUE — décision du fondateur, 11/12/2026.
//
//    · Juin paie les jours de juin, en PROVISOIRE, à la maille du jour.
//    · Juillet recalcule la semaine entière et verse la DIFFÉRENCE.
//    · Aucune semaine n'est jamais scindée dans un calcul : c'est toujours la
//      semaine entière qui est recalculée, jamais un morceau.
//    · Aucun jour n'est payé deux fois : le rappel est une SOUSTRACTION.
//
//    Ce n'est pas un texte de loi. C'est la seule combinaison qui respecte
//    l'article 222 sans payer deux fois, et elle doit être présentée comme une
//    interprétation — `INTERPRETATION` ci-dessous le dit en toutes lettres.
//
// ⚠️ CE QUE CE MODULE NE FAIT PAS.
//
//    Il ne calcule aucun franc, aucune majoration, aucun taux. Il répond à
//    trois questions : quels jours un bulletin peut-il payer, quelle différence
//    reste due, et cette clôture est-elle sûre ? Les taux restent dans
//    `decompteHebdomadaire` et `payrollService`.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Ce que la solution est, et ce qu'elle n'est pas.
 *
 * ⚠️ Ce libellé est affiché tel quel sur l'écran de clôture. Un rappel calculé
 *    par une règle maison ne doit jamais se présenter comme un texte légal :
 *    l'employeur qui le lit doit pouvoir dire « c'est une interprétation de
 *    mon logiciel », pas « c'est la loi ».
 */
export const INTERPRETATION =
  'Cette décomposition de la semaine à cheval sur deux mois est une '
  + 'interprétation, pas un texte. Les articles 147 (décompte hebdomadaire) et '
  + '222 (paiement dans les huit jours) ne peuvent pas être satisfaits tous les '
  + 'deux quand une semaine traverse deux mois. Le produit paie le mois en '
  + 'provisoire et solde la semaine entière le mois suivant.'

/**
 * Les bornes d'un mois de paie, au format `AAAA-MM-JJ`.
 *
 * @param {string} mois  `AAAA-MM`
 * @returns {{debut: string, fin: string}|null}
 */
export function bornesDuMois(mois) {
  if (typeof mois !== 'string' || !/^\d{4}-\d{2}$/.test(mois)) return null
  const [annee, m] = mois.split('-').map(Number)
  if (m < 1 || m > 12) return null
  const debut = `${mois}-01`
  //  ⚠️ `new Date(annee, m, 0)` donne le dernier jour du mois `m` (mois 1-indexé
  //     dans l'API Date). On le formate en UTC pour ne pas dépendre du fuseau.
  const fin = new Date(Date.UTC(annee, m, 0)).toISOString().slice(0, 10)
  return { debut, fin }
}

/**
 * Le mois suivant, en `AAAA-MM`.
 *
 * @param {string} mois  `AAAA-MM`
 * @returns {string|null}
 */
export function moisSuivant(mois) {
  const bornes = bornesDuMois(mois)
  if (!bornes) return null
  const [annee, m] = mois.split('-').map(Number)
  const date = new Date(Date.UTC(annee, m, 1))
  return date.toISOString().slice(0, 7)
}

/**
 * Le dernier jour légal de paiement d'un mois, d'après l'article 222.
 *
 * « Les paiements mensuels doivent être effectués au plus tard huit jours après
 * la fin du mois de travail qui donne droit au salaire. »
 *
 * ⚠️ Le délai est d'un article de loi, pas d'un réglage produit : il n'est donc
 *    jamais transmis par l'écran. Il vit ici, une seule fois.
 *
 * @param {string} mois  `AAAA-MM`
 * @returns {{mois: string, dernierJour: string, article: string}|null}
 */
export function dateLimiteDePaiement(mois) {
  const bornes = bornesDuMois(mois)
  if (!bornes) return null
  const fin = new Date(`${bornes.fin}T00:00:00Z`)
  fin.setUTCDate(fin.getUTCDate() + 8)
  return {
    mois,
    finDuMois: bornes.fin,
    dernierJour: fin.toISOString().slice(0, 10),
    article: 'art. 222',
  }
}

/**
 * Le jour de paiement choisi par l'entreprise viole-t-il l'article 222 ?
 *
 * ⚠️ DEUX FORMES DE PAIEMENT, ET LES DEUX SONT LÉGALES.
 *    Une entreprise qui paie « le 28 du mois travaillé » paie en avance sur la
 *    fin du mois : toujours conforme. Une entreprise qui paie « le 5 du mois
 *    suivant » paie dans le délai. C'est « le 15 du mois suivant » qui sort du
 *    cadre — et c'est pourtant ce que règle par défaut le produit quand
 *    `preferred_payment_day` est mal rempli.
 *
 * @param {object} options
 * @param {number} options.jourDuMois        jour choisi (1-31)
 * @param {boolean} [options.moisSuivant]    le jour est-il pris dans le mois SUIVANT ?
 * @param {string} [options.mois]            le mois de travail (`AAAA-MM`), défaut : courant
 * @returns {object|null}
 */
export function controlerJourDePaiement({ jourDuMois, moisSuivant: suivant = false, mois = null } = {}) {
  const jour = Number(jourDuMois)
  if (!Number.isFinite(jour) || jour < 1 || jour > 31) return null

  const moisTravail = mois || new Date().toISOString().slice(0, 7)
  const limite = dateLimiteDePaiement(moisTravail)
  if (!limite) return null

  const moisPaiement = suivant ? moisSuivant(moisTravail) : moisTravail
  const bornesPaiement = bornesDuMois(moisPaiement)
  if (!bornesPaiement) return null

  //  Un jour qui n'existe pas dans le mois (31 en février) retombe sur le
  //  dernier jour : c'est ce que fait une paie réelle, et le dire vaut mieux
  //  que de refuser la saisie.
  const dernierJourDuMois = Number(bornesPaiement.fin.slice(8, 10))
  const jourReel = Math.min(jour, dernierJourDuMois)
  const payeLe = `${moisPaiement}-${String(jourReel).padStart(2, '0')}`

  const conforme = payeLe <= limite.dernierJour
  return {
    moisTravail,
    moisPaiement,
    payeLe,
    limite: limite.dernierJour,
    conforme,
    article: 'art. 222',
    //  ⚠️ Un jour qui n'existe pas dans le mois est ramené au dernier : l'écran
    //     doit le savoir, sinon il affiche une date que le calendrier n'a pas.
    jourAjuste: jourReel !== jour,
    motif: conforme
      ? null
      : `Le ${jourReel} ${moisPaiement} tombe après le ${limite.dernierJour}, `
        + `dernier jour de paiement du salaire de ${moisTravail} (art. 222 : `
        + 'huit jours après la fin du mois travaillé).',
  }
}

/**
 * Ce que l'écran doit dire du jour de paiement choisi.
 *
 * ⚠️ POURQUOI CETTE FONCTION EXISTE EN PLUS DE `controlerJourDePaiement`.
 *
 *    `preferred_payment_day` est un JOUR DU MOIS, sans dire DE QUEL MOIS. Le
 *    produit le stocke depuis toujours (défaut 28) et ne l'a jamais interprété.
 *    Deux lectures sont possibles, et elles ne donnent pas le même verdict :
 *
 *      · « le 28 du mois travaillé »  → en avance, toujours conforme ;
 *      · « le 28 du mois suivant »    → vingt jours de retard, art. 222 violé.
 *
 *    Inventer la lecture serait fabriquer une règle que le texte ne porte pas.
 *    On rend donc LES DEUX, et on n'avertit que lorsque l'une des deux sort du
 *    délai — ce qui, en pratique, commence au 9.
 *
 * ⚠️ POURQUOI LE SEUIL EST « PLUS DE HUIT », ET PAS « PLUS DE 28 ».
 *    Jusqu'au 8, les deux lectures sont conformes : aucune question à poser.
 *    Au-delà, la réponse dépend de la lecture — et c'est exactement ce que le
 *    fondateur a demandé de signaler : « prévient quand le jour choisi PEUT
 *    dépasser le 8 du mois suivant ».
 *
 * @param {object} options
 * @param {number} options.jourDuMois  jour choisi (1-31)
 * @param {string} [options.mois]      mois de travail (`AAAA-MM`), défaut : courant
 * @returns {object|null}
 */
export function diagnosticJourDePaiement({ jourDuMois, mois = null } = {}) {
  const jour = Number(jourDuMois)
  if (!Number.isFinite(jour) || jour < 1 || jour > 31) return null

  const moisTravail = mois || new Date().toISOString().slice(0, 7)
  const limite = dateLimiteDePaiement(moisTravail)
  if (!limite) return null

  const dansLeMois = controlerJourDePaiement({ jourDuMois: jour, mois: moisTravail })
  const dansLeMoisSuivant = controlerJourDePaiement({
    jourDuMois: jour,
    moisSuivant: true,
    mois: moisTravail,
  })
  if (!dansLeMois || !dansLeMoisSuivant) return null

  const conformeAuMoinsUneFois = dansLeMois.conforme || dansLeMoisSuivant.conforme
  const conformeToujours = dansLeMois.conforme && dansLeMoisSuivant.conforme

  //  ⚠️ Trois degrés, jamais confondus :
  //     · `null`          — les deux lectures passent : rien à dire ;
  //     · `'ambigu'`      — une lecture passe, l'autre non : l'écran explique
  //                         laquelle, sans accuser l'entreprise ;
  //     · `'hors_delai'`  — aucune ne passe : là, il y a un vrai problème.
  const alerte = conformeToujours ? null : conformeAuMoinsUneFois ? 'ambigu' : 'hors_delai'

  return {
    jourDuMois: jour,
    moisTravail,
    limite: limite.dernierJour,
    article: 'art. 222',
    alerte,
    conformeDansLeMois: dansLeMois.conforme,
    conformeDansLeMoisSuivant: dansLeMoisSuivant.conforme,
    payeLeDansLeMois: dansLeMois.payeLe,
    payeLeDansLeMoisSuivant: dansLeMoisSuivant.payeLe,
    jourAjuste: dansLeMois.jourAjuste || dansLeMoisSuivant.jourAjuste,
    explication: conformeToujours
      ? `Le ${jour} reste dans le délai de l’article 222, que le jour désigne `
        + `le mois travaillé ou le mois suivant (dernier jour permis : ${limite.dernierJour}).`
      : conformeAuMoinsUneFois
        ? `Lu comme « le ${jour} du mois travaillé », ce jour est conforme `
          + `(${dansLeMois.payeLe}). Lu comme « le ${jour} du mois suivant », il `
          + `tombe le ${dansLeMoisSuivant.payeLe}, après le ${limite.dernierJour} `
          + 'fixé par l’article 222. Le produit ne peut pas trancher à votre '
          + 'place : précisez dans vos consignes de paie lequel des deux vous '
          + 'appliquez.'
        : `Aucune lecture ne respecte l’article 222 : le ${limite.dernierJour} `
          + `est le dernier jour permis pour le salaire de ${moisTravail}.`,
  }
}

/*  ═══════════════════════════════════════════════════════════════════════════
    🚧 LE CALCUL DE LA SEMAINE À CHEVAL, ET DU RAPPEL
    ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Découpe les jours d'un mois de paie en trois catégories.
 *
 * @param {object} options
 * @param {Array}  options.jours   `[{dateStr, totalSeconds}]` — les jours pointés
 * @param {string} options.mois    `AAAA-MM`
 * @param {Function} options.calculerSemaine
 *   reçoit `{jours, lundi}` et rend `{heuresSupp, palier1, palier2, …}` pour la
 *   semaine ENTIÈRE. Injecté pour que ce module ne dépende d'aucun barème.
 *
 * @returns {object}
 *   · `joursDuMois`      les jours à payer sur ce bulletin ;
 *   · `joursReportes`    les jours du mois qui appartiennent à une semaine à
 *                        cheval : ils SONT payés, mais leur dépassement ne
 *                        peut pas encore être connu ;
 *   · `semainesACheval`  une entrée par semaine concernée, avec ce qui a été
 *                        connu à la clôture.
 */
export function decouperLeMois({ jours = [], mois, calculerSemaine } = {}) {
  const bornes = bornesDuMois(mois)
  if (!bornes) return null

  const dansLeMois = (dateStr) => dateStr >= bornes.debut && dateStr <= bornes.fin

  //  ⚠️ On garde TOUS les jours chargés, pas seulement ceux du mois : c'est la
  //     semaine entière qu'il faut pour savoir si elle dépasse. Ne garder que
  //     le mois reviendrait à recalculer un morceau de semaine — exactement ce
  //     que le module refuse de faire.
  const parLundi = new Map()
  for (const j of Array.isArray(jours) ? jours : []) {
    const dateStr = typeof j?.dateStr === 'string' ? j.dateStr.slice(0, 10) : null
    if (!dateStr) continue
    const lundi = lundiDeLaSemaine(dateStr)
    if (!lundi) continue
    const liste = parLundi.get(lundi) || []
    liste.push({
      dateStr,
      totalSeconds: Math.max(0, Number(j.totalSecondes ?? j.totalSeconds) || 0),
      dansLeMois: dansLeMois(dateStr),
    })
    parLundi.set(lundi, liste)
  }

  const semainesACheval = []
  const joursDuMois = []
  const joursReportes = []

  for (const lundi of [...parLundi.keys()].sort()) {
    const liste = parLundi.get(lundi)
    const dimanche = dimancheDeLaSemaine(lundi)
    //  Une semaine est SUSPECTE quand elle commence avant la fin du mois et
    //  finit après : c'est la définition de la semaine à cheval.
    const aCheval = lundi < bornes.debut || dimanche > bornes.fin

    if (!aCheval) {
      for (const j of liste) if (j.dansLeMois) joursDuMois.push(j)
      continue
    }

    //  Ce qu'on peut calculer À LA CLÔTURE : seule la part déjà écoulée.
    //  ⚠️ `calculerSemaine` reçoit la semaine ENTIÈRE quand elle est connue, et
    //     la part connue sinon. C'est l'appelant qui décide quoi faire du
    //     résultat — ici on ne garde que la trace.
    const connusALaCloture = liste.filter((j) => j.dateStr <= bornes.fin)
    const semaineComplete = calculerSemaine
      ? calculerSemaine({ lundi, jours: liste })
      : null
    const semainePartielle = calculerSemaine
      ? calculerSemaine({ lundi, jours: connusALaCloture })
      : null

    semainesACheval.push({
      lundi,
      dimanche,
      joursDansLeMois: connusALaCloture.filter((j) => j.dansLeMois).map((j) => j.dateStr),
      joursHorsMois: liste.filter((j) => !j.dansLeMois).map((j) => j.dateStr),
      secondesConnuesALaCloture: connusALaCloture.reduce((a, j) => a + j.totalSeconds, 0),
      heuresSuppPartielle: semainePartielle?.heuresSupp ?? null,
      heuresSuppComplete: semaineComplete?.heuresSupp ?? null,
      calculable: Boolean(semaineComplete && connusALaCloture.length === liste.length),
    })

    for (const j of liste) {
      if (j.dansLeMois) {
        joursDuMois.push(j)
        //  ⚠️ Le jour est PAYÉ (art. 209 : le travail fourni se paie), mais son
        //     dépassement hebdomadaire n'est pas encore tranché. On le range à
        //     part pour que le bulletin puisse le dire.
        joursReportes.push({
          dateStr: j.dateStr,
          totalSeconds: j.totalSeconds,
          semaineDu: lundi,
        })
      }
    }
  }

  return {
    mois,
    debut: bornes.debut,
    fin: bornes.fin,
    joursDuMois,
    joursReportes,
    semainesACheval,
    //  ⚠️ Vrai seulement si AUCUNE semaine ne déborde. Un bulletin qui se dit
    //     « complet » alors qu'une semaine court encore, c'est le sous-paiement
    //     silencieux qu'on vient de corriger ailleurs.
    complet: semainesACheval.every((s) => s.calculable),
    interpretation: INTERPRETATION,
  }
}

/**
 * Le rappel à verser : ce que la semaine entière a produit, moins ce qui a déjà
 * été payé sur le bulletin précédent.
 *
 * @param {object} options
 * @param {object} options.semaine   une entrée de `semainesACheval`
 * @param {number} [options.dejaPaye] heures sup déjà payées sur cette semaine
 * @returns {object|null}
 */
export function calculerRappel({ semaine, dejaPaye = 0 } = {}) {
  if (!semaine) return null
  const complete = Number(semaine.heuresSuppComplete)
  if (!Number.isFinite(complete)) return null

  const paye = Math.max(0, Number(dejaPaye) || 0)
  const du = complete - paye
  //  ⚠️ Un rappel NÉGATIF n'est pas un rappel : c'est une retenue, et elle
  //     n'obéit pas au même régime (art. 216 et suivants). On la rend telle
  //     quelle avec un drapeau, mais on ne la fond jamais dans un rappel.
  return {
    semaineDu: semaine.lundi,
    semaineAu: semaine.dimanche,
    heuresSuppComplete: complete,
    dejaPaye: paye,
    difference: Math.round(du * 10000) / 10000,
    nature: du > 0 ? 'rappel' : du < 0 ? 'retenue' : 'solde',
    aVerser: du > 0,
    interpretation: INTERPRETATION,
  }
}

const arrondiHeures = (v) => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0
}

/**
 * L'état de clôture d'un bulletin — ce que l'écran doit dire avant d'émettre.
 *
 * ⚠️ TROIS ÉTATS, ET ILS NE SE CONFONDENT PAS :
 *    · `complet`   — aucune semaine ne déborde : le bulletin est définitif ;
 *    · `provisoire`— une ou plusieurs semaines débordent : elles seront soldées
 *                    au bulletin suivant, et le total peut donc encore bouger ;
 *    · `inconnu`   — le calcul n'a pas été possible (pas de barème, pas de
 *                    jours) : on ne prétend rien.
 *
 * ───────────────────────────────────────────────────────────────────────────
 * 🔴 ROUND 198 — UNE DETTE NON CHIFFRÉE INTERDIT LE MOT « DÉFINITIF »
 * ───────────────────────────────────────────────────────────────────────────
 *
 *   ⚠️ LE DÉFAUT, ET IL ÉTAIT SILENCIEUX. Cette fonction ne regardait QUE les
 *      semaines à cheval. Un bulletin dont toutes les semaines tenaient dans le
 *      mois était donc déclaré « complet » — même si des heures
 *      complémentaires avaient été travaillées, étaient dues, et n'étaient pas
 *      payées faute de taux. Le document disait « définitif » sur une dette
 *      qu'il ne comptait pas.
 *
 *   ⚠️ POURQUOI CE N'EST PAS UN DÉTAIL D'AFFICHAGE. « Complet » n'est pas une
 *      étiquette : c'est ce qui autorise à clôturer. Une paie close sur une
 *      dette non comptée ne se rouvre pas toute seule, et personne ne saura
 *      plus tard qu'il fallait la rouvrir.
 *
 *   ⚠️ ET LE DÉFAUT N'EST PAS « ON A OUBLIÉ DE PAYER ». Il est « on a dit que
 *      tout était réglé ». La ligne en attente (voir `detteEnAttente.js`) rend
 *      la dette visible ; cet état refuse de la déclarer soldée. Les deux vont
 *      ensemble : l'un sans l'autre laisserait le problème entier.
 *
 * @param {object} options
 * @param {object} options.decoupage  le retour de `decouperLeMois`
 * @param {object|null} [options.dette]  la valorisation des heures
 *        complémentaires, ou directement `{ heuresEnAttente, motif }`.
 *        Absent = aucune dette connue (comportement d'avant, intact).
 * @returns {{etat: string, motif: string, semainesEnAttente: Array,
 *            heuresEnAttente: number}}
 */
export function etatDeCloture({ decoupage, dette = null } = {}) {
  /*  ⚠️ LA DETTE EST LUE AVANT LE DÉCOUPAGE, ET ELLE PASSE DEVANT.
      Un bulletin qui ne peut pas établir son découpage ET qui porte une dette
      doit dire la dette : c'est la seule des deux qui a un montant d'heures
      et une réparation connue. */
  const heuresEnAttente = arrondiHeures(
    dette?.heuresEnAttente
    ?? (dette?.payable === false ? dette?.heures : 0)
    ?? 0,
  )

  if (!decoupage) {
    return {
      etat: 'inconnu',
      motif: 'Aucun découpage disponible : l’état de clôture ne peut pas être établi.'
        + (heuresEnAttente > 0
          ? ` ${heuresEnAttente} h d’heures complémentaires restent par ailleurs à valoriser.`
          : ''),
      semainesEnAttente: [],
      heuresEnAttente,
    }
  }

  //  ⚠️ Une semaine dont on n'a pas pu calculer le dépassement complet n'est
  //     PAS « à zéro » : c'est une inconnue, et elle bloque le « complet ».
  const enAttente = decoupage.semainesACheval.filter((s) => !s.calculable)

  if (enAttente.length === 0) {
    /*  🔴 ROUND 198 — LE REFUS QUI COMPTE.
        ⚠️ Aucune semaine ne déborde, MAIS une dette reste ouverte : le
           bulletin n'est pas un solde. On ne dit pas « presque complet » —
           on dit `provisoire`, le même mot que pour une semaine à cheval,
           parce que la conséquence est la même : la paie n'est pas close. */
    if (heuresEnAttente > 0) {
      return {
        etat: 'provisoire',
        motif:
          `${heuresEnAttente} h d’heures complémentaires restent à valoriser : `
          + 'ce bulletin n’est pas un solde. Ces heures sont dues et apparaissent '
          + 'sur le bulletin ; elles seront payées dès qu’un taux fondé sera établi.',
        semainesEnAttente: [],
        heuresEnAttente,
        /*  ⚠️ La cause est nommée : « provisoire » peut venir d'une semaine à
            cheval ou d'une dette non chiffrée, et ce ne sont pas les mêmes
            gens qui réparent. */
        causeProvisoire: 'heures_complementaires_non_valorisees',
        motifDette: dette?.motif || null,
      }
    }
    return {
      etat: 'complet',
      motif: 'Aucune semaine ne déborde du mois et aucune heure complémentaire '
        + 'ne reste à valoriser : ce bulletin est définitif.',
      semainesEnAttente: [],
      heuresEnAttente: 0,
    }
  }

  return {
    etat: 'provisoire',
    motif:
      `${enAttente.length} semaine${enAttente.length > 1 ? 's' : ''} `
      + `déborde${enAttente.length > 1 ? 'nt' : ''} du mois. `
      + 'Les jours travaillés sont payés sur ce bulletin ; le dépassement '
      + 'hebdomadaire sera soldé — ou repris — sur le bulletin suivant.',
    semainesEnAttente: enAttente,
    interpretation: INTERPRETATION,
  }
}
