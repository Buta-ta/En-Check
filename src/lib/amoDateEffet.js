/**
 * LA COUVERTURE AMO S'APPLIQUE-T-ELLE À CE MOIS DE PAIE ? (art. 10, décret 2025-672)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * `employee_amo.date_effet` était saisie, affichée… et ignorée. Le bulletin
 * réel retenait la part salariale dès qu'une ligne existait, même si la
 * police commençait en janvier 2027. Conséquence mesurée : une couverture
 * future aurait été retenue sur des bulletins ANTÉRIEURS à sa prise d'effet
 * — de l'argent prélevé pour une assurance qui n'existait pas encore.
 *
 * ⚠️ LA RÈGLE EST CELLE DU DÉPÔT, PAS UNE INVENTION
 *
 *    Les règles versionnées du dépôt (`encheck_regles_temps_travail`) sont
 *    filtrées par `date_effet <= p_date`. Le code porte même la trace du
 *    piège : passer `NULL` à cette comparaison rend TOUJOURS « aucune règle »,
 *    ce qui a déjà causé une faille (faille n°3, `hoursCalculator.js`).
 *    On applique donc la même règle qu'eux, avec la même protection :
 *
 *      date_effet ABSENTE        → la couverture s'applique (NULL = non datée,
 *                                  pas « jamais »). C'est le cas de tout
 *                                  l'existant : 16 salariés, 0 couverture.
 *      date_effet ≤ 1er du mois  → elle s'applique.
 *      date_effet > 1er du mois  → elle ne s'applique PAS encore, et on DIT
 *                                  à partir de quand.
 *
 * ⚠️ LA COMPARAISON SE FAIT SUR LE 1er DU MOIS, PAS SUR LE JOUR.
 *    Un bulletin ne paie pas « le 15 » : il couvre un mois. Comparer au
 *    1er est la seule borne qui ne dépende pas du jour d'édition du bulletin.
 *    Une police effective le 3 mars est donc considérée en vigueur pour
 *    mars : la retenue porte sur le mois entier, comme la cotisation.
 */

/** Le premier jour d'un mois de paie, au format AAAA-MM-JJ. */
export function premierJourDuMois(moisDePaie) {
  if (!moisDePaie) return null

  // 'AAAA-MM-JJ' → 'AAAA-MM-01' (le cas normal : `periodStart` de la paie)
  const texte = String(moisDePaie).trim()
  if (/^\d{4}-\d{2}/.test(texte)) return `${texte.slice(0, 7)}-01`

  // Un objet Date (chemin peu utilisé, mais on ne le laisse pas passer muet)
  if (moisDePaie instanceof Date && !Number.isNaN(moisDePaie.getTime())) {
    const a = moisDePaie.getUTCFullYear()
    const m = String(moisDePaie.getUTCMonth() + 1).padStart(2, '0')
    return `${a}-${m}-01`
  }
  return null
}

/**
 * La couverture s'applique-t-elle pour ce mois de paie ?
 *
 * @param {string|null} dateEffet  `employee_amo.date_effet` (AAAA-MM-JJ) ou null.
 * @param {string|Date|null} moisDePaie  Le début de la période de paie.
 * @returns {{appliquee:boolean, raison:string, date_effet:string|null,
 *            en_vigueur_le:string|null, mois_de_paie:string|null}}
 */
export function couvertureApplicable(dateEffet, moisDePaie) {
  const mois = premierJourDuMois(moisDePaie)
  const effet = dateEffet ? String(dateEffet).slice(0, 10) : null

  // ── Pas de date d'effet : la couverture s'applique. ─────────────────────
  //    ⚠️ C'est le cas par défaut de toutes les lignes existantes. La traiter
  //       comme « jamais applicable » aurait fait disparaître des retenues
  //       déjà en place — exactement la faille n°3 du dépôt, mais à l'envers.
  if (!effet) {
    return {
      appliquee: true,
      raison: 'couverture non datée : appliquée',
      date_effet: null,
      en_vigueur_le: null,
      mois_de_paie: mois,
    }
  }

  // ── Pas de mois de paie : on applique, et on le DIT. ────────────────────
  //    Un calcul sans période (appel direct, test, script) ne doit pas
  //    supprimer une retenue par accident. On ne bloque pas : on signale.
  if (!mois) {
    return {
      appliquee: true,
      raison: `mois de paie inconnu : couverture datée du ${effet} appliquée sans filtre`,
      date_effet: effet,
      en_vigueur_le: effet,
      mois_de_paie: null,
    }
  }

  // ── La comparaison se fait MOIS CONTRE MOIS, pas jour contre 1er.
  //
  //    ⚠️ C'EST LE DÉFAUT QUE LA MESURE A TROUVÉ. Comparer '2027-01-31' (la
  //       police) à '2027-01-01' (le 1er du mois payé) donne « pas encore en
  //       vigueur » — alors que la police prend effet DANS le mois payé. Un
  //       salarié couvert à partir du 31 janvier était traité comme non
  //       couvert pour tout janvier.
  //    On ramène donc la date d'effet à son mois, comme la paie. Les deux
  //    sont alors en AAAA-MM, et l'ordre lexicographique EST l'ordre
  //    chronologique : aucune conversion de fuseau, aucun décalage d'un jour.
  const effetMois = effet.slice(0, 7)
  const paieMois = mois.slice(0, 7)

  if (effetMois <= paieMois) {
    return {
      appliquee: true,
      raison: effetMois === paieMois
        ? `couverture en vigueur pendant le mois payé (effet le ${effet})`
        : `couverture en vigueur depuis le ${effet}`,
      date_effet: effet,
      en_vigueur_le: effet,
      mois_de_paie: mois,
    }
  }

  return {
    appliquee: false,
    raison: `couverture en vigueur seulement à partir de ${effetMois} : rien n'est retenu pour la paie de ${paieMois}`,
    date_effet: effet,
    en_vigueur_le: effet,
    mois_de_paie: mois,
  }
}
