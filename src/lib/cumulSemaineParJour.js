// src/lib/cumulSemaineParJour.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ « CE JOUR-LÀ, DANS SA SEMAINE »
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE DÉFAUT QUE CE MODULE FERME.
//
//    L'écran des heures supplémentaires listait des journées : « 10/12 = 8 h 53
//    d'heures sup ». La paie, elle, décompte à la semaine (art. 147) et payait
//    2 h 27 pour la semaine entière. Deux chiffres, un seul bulletin : celui qui
//    lit l'écran croit devoir 8 h 53, et il a tort.
//
//    On ne remplace PAS le détail par un total : un écran qui n'afficherait que
//    « 2 h 27 » rendrait invisible la journée de 16 h 53, c'est-à-dire l'infraction
//    que l'article 146 demande justement de voir. Le détail reste, et chaque
//    journée porte désormais le cumul de SA semaine.
//
// ⚠️ LA RÈGLE, EN UNE PHRASE : une journée se juge à la semaine, et la semaine
//    commence le lundi — le même découpage que `controlerSemaines` et que la
//    paie, parce que deux découpages différents rendraient deux totaux.
//
// ⚠️ CE MODULE NE CALCULE AUCUNE HEURE SUPPLÉMENTAIRE. Il range et il cumule.
//    Le calcul du dépassement reste dans `decompteHebdomadaire` (paliers) et dans
//    `overtimeSettings.weekly_threshold` (seuil de l'entreprise, quand la paie
//    est autorisée). Ici, on ne fait que répondre à « quelle semaine ? » et
//    « combien cette semaine-là a-t-elle porté ? ».
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Le lundi de la semaine qui contient `dateStr`, au format `AAAA-MM-JJ`.
 *
 * ⚠️ On travaille en UTC de bout en bout. `new Date('2026-12-07')` est interprété
 *    comme minuit UTC ; le passer en heure locale décalerait d'un jour pour tout
 *    fuseau à l'ouest de Greenwich, et la semaine changerait de lundi à dimanche
 *    selon l'ordinateur qui l'affiche. Une paie ne dépend pas du fuseau du poste.
 *
 * @param {string} dateStr  `AAAA-MM-JJ`
 * @returns {string|null}   le lundi, ou `null` si la date est illisible
 */
export function lundiDeLaSemaine(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return null
  const jour = dateStr.slice(0, 10)
  const date = new Date(`${jour}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return null
  //  getUTCDay() : 0 = dimanche, 1 = lundi … 6 = samedi.
  //  Le décalage d'un dimanche est de 6 jours, pas de -1 : on reste dans la
  //  semaine qui PRÉCÈDE, ce que fait la loi (la semaine court du lundi au
  //  dimanche, un dimanche ferme la semaine).
  const decalage = date.getUTCDay() === 0 ? 6 : date.getUTCDay() - 1
  date.setUTCDate(date.getUTCDate() - decalage)
  return date.toISOString().slice(0, 10)
}

/**
 * Le dimanche de la semaine qui commence au `lundi`.
 *
 * ⚠️ Le total affiché est celui de la semaine ENTIÈRE, pas celui des seuls jours
 *    chargés à l'écran. C'est une différence qui compte : quand la paie est
 *    ouverte sur la fin du mois, l'écran ne charge que le 28–31 ; la semaine,
 *    elle, court jusqu'au dimanche. Un total tronqué à la période affichée serait
 *    faux, et faux dans le sens qui rassure — il montrerait moins d'heures.
 *
 * @param {string} lundi  `AAAA-MM-JJ`
 * @returns {string|null}
 */
export function dimancheDeLaSemaine(lundi) {
  const debut = lundiDeLaSemaine(lundi)
  if (!debut) return null
  const date = new Date(`${debut}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 6)
  return date.toISOString().slice(0, 10)
}

/**
 * Le cumul hebdomadaire de chaque journée pointée.
 *
 * @param {Array<{dateStr: string, totalSecondes?: number, totalSeconds?: number}>} jours
 * @returns {{ parJour: Map<string, object>, semaines: Array<object> }}
 *
 *   `parJour` — pour chaque `dateStr` fourni :
 *     - `lundi`            la semaine à laquelle la journée appartient ;
 *     - `debut` / `fin`    les bornes de cette semaine (lundi → dimanche) ;
 *     - `cumulSemaine`     secondes de la semaine ENTIÈRE, telle que chargée ;
 *     - `partiel`          `true` si la semaine déborde des jours fournis ;
 *     - `joursFournis`     combien de jours de cette semaine on a sous la main.
 *
 *   `semaines` — une entrée par semaine, dans l'ordre chronologique, avec son
 *     total. C'est ce qu'un écran affiche en tête de groupe.
 */
export function cumulSemaineParJour(jours = []) {
  const parLundi = new Map()
  const liste = Array.isArray(jours) ? jours : []

  for (const j of liste) {
    const lundi = lundiDeLaSemaine(j?.dateStr)
    if (!lundi) continue
    //  ⚠️ `totalSeconds` et `totalSecondes` coexistent dans le produit (la paie
    //     utilise l'un, l'écran l'autre). Les lire tous les deux ici évite une
    //     semaine à zéro pour un seul `s` de différence — c'est exactement le
    //     genre de faute que le round 184 a payé.
    const secondes = Math.max(
      0,
      Number(j.totalSecondes ?? j.totalSeconds ?? j.totalWorkedSeconds) || 0,
    )
    const semaine = parLundi.get(lundi) || { lundi, secondes: 0, jours: new Set() }
    semaine.secondes += secondes
    semaine.jours.add(String(j.dateStr).slice(0, 10))
    parLundi.set(lundi, semaine)
  }

  const parJour = new Map()
  const semaines = []

  for (const lundi of [...parLundi.keys()].sort()) {
    const s = parLundi.get(lundi)
    const debut = lundi
    const fin = dimancheDeLaSemaine(lundi)
    //  Une semaine complète compte 7 jours. En dessous, c'est que la période
    //  affichée s'arrête avant le dimanche : le cumul ne porte alors que sur ce
    //  qui est chargé, et l'écran DOIT le dire.
    const nombreJoursSemaine = s.jours.size
    const partiel = nombreJoursSemaine < 7

    semaines.push({
      lundi,
      debut,
      fin,
      secondes: s.secondes,
      joursFournis: nombreJoursSemaine,
      partiel,
    })

    for (const jour of s.jours) {
      parJour.set(jour, {
        lundi,
        debut,
        fin,
        cumulSemaine: s.secondes,
        partiel,
        joursFournis: nombreJoursSemaine,
      })
    }
  }

  return { parJour, semaines }
}
