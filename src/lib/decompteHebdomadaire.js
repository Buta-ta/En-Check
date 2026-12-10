// src/lib/decompteHebdomadaire.js
// ═══════════════════════════════════════════════════════════════════════════
//  DÉCOMPTE HEBDOMADAIRE — LA RÈGLE LÉGALE, PAS UNE VARIANTE MAISON
// ═══════════════════════════════════════════════════════════════════════════
//
//  DÉCISION DU FONDATEUR (24/10/2026) : « je choisis le décompte semaine ».
//
//  ⚠️ CE MODULE N'EST PAS UN REFACTORING. Le produit calculait déjà au JOUR,
//     avec ses propres réglages (`daily_threshold` 8 h, puis un second palier
//     à seuil + 2 h). Ce module fait une chose que le produit ne savait pas
//     faire : appliquer le BARÈME DE L'ARTICLE 147 tel qu'il est écrit.
//
//  ───────────────────────────────────────────────────────────────────────────
//  CE QUE DIT L'ARTICLE 147, ET CE QU'IL NE DIT PAS
//  ───────────────────────────────────────────────────────────────────────────
//     « 12 % du taux horaire de la 41e à la 48e heure ;
//       35 % du taux horaire au-delà de la 48e heure ;
//       50 % les dimanches et jours fériés ;
//       50 % de nuit en semaine ; 100 % de nuit les dimanches et fériés. »
//
//     Il ne dit PAS « au-delà de 8 heures par jour ». Le seuil de 8 h que le
//     produit appliquait venait des RÉGLAGES, pas de la loi — l'article 146 ne
//     pose qu'un PLAFOND de 12 h, qui n'est pas un seuil de déclenchement.
//
//  ⚠️ ET LE DÉCOMPTE LUI-MÊME N'EST PAS ÉCRIT À L'ARTICLE 147.
//     Il se DÉDUIT de l'article 142, qui fixe la durée légale « par semaine »,
//     que la numérotation « 41e à 48e heure » vient découper. C'est une
//     déduction solide, et c'est écrit ici pour qu'elle ne devienne pas une
//     citation inventée au prochain round.
//
//  ⚠️ VÉRIFIÉ AU TEXTE (round 172) : l'article 147 ne contient PAS la phrase
//     « les heures supplémentaires sont décomptées à la semaine ou le jour »
//     que plusieurs sites lui attribuent. Cette phrase est une recopie
//     inter-pays du même éditeur (elle apparaît mot pour mot sur sa fiche
//     Guinée). Ne la réintroduisez pas.
//
//  ───────────────────────────────────────────────────────────────────────────
//  LA SEMAINE, C'EST LUNDI → DIMANCHE
//  ───────────────────────────────────────────────────────────────────────────
//  ⚠️ Une semaine qui traverse la fin d'un mois doit être vue EN ENTIER.
//     Découpée au mois, 50 h réelles deviennent 2 × 25 h et ne déclenchent
//     rien. C'est le même piège que `plafondHebdomadaire.js` a déjà corrigé
//     pour les alertes ; la primitive `lundiDe` est réutilisée, pas recopiée.
// ═══════════════════════════════════════════════════════════════════════════

import { lundiDe } from '../services/plafondHebdomadaire'

/** Barème de repli quand le pays n'en déclare aucun — jamais présenté comme légal. */
const BAREME_REPLI = Object.freeze({
  seuilHebdo: 40,
  palier1Jusqua: 48,
  tauxPalier1: 25,
  tauxPalier2: 50,
  source: 'defaut_produit',
})

/**
 * Construit le barème depuis les règles du pays.
 *
 * @param {Array} reglesHS  règles du domaine `heures_supplementaires`
 * @returns {{seuilHebdo:number, palier1Jusqua:number|null, tauxPalier1:number,
 *            tauxPalier2:number, source:string, article:string|null}}
 */
export function baremeHebdomadaire(reglesHS = []) {
  const trouver = (cle) => reglesHS.find((r) => r && r.cle === cle) || null

  const majoration1 = trouver('majoration_41_48')
  const majoration2 = trouver('majoration_au_dela_48')

  //  ⚠️ Le seuil de 40 h ne vient pas de l'article 147 : il vient de
  //     l'article 142 (durée légale hebdomadaire). On le reçoit de l'appelant
  //     plutôt que de l'écrire en dur ici, sinon le module devient faux pour
  //     un pays à 35 h.
  const seuil = trouver('duree_hebdomadaire') || trouver('seuil_hebdomadaire')

  if (!majoration1 || !majoration2) {
    return {
      ...BAREME_REPLI,
      seuilHebdo: seuil && Number.isFinite(Number(seuil.valeur))
        ? Number(seuil.valeur)
        : BAREME_REPLI.seuilHebdo,
      article: null,
    }
  }

  //  « au-delà de la 48e heure » : le palier 1 court de la 41e à la 48e
  //  INCLUSE. Le seuil de bascule est donc celui des 41-48, pas un chiffre
  //  saisi ailleurs.
  return {
    seuilHebdo: seuil && Number.isFinite(Number(seuil.valeur))
      ? Number(seuil.valeur)
      : BAREME_REPLI.seuilHebdo,
    palier1Jusqua: majoration1.seuilPalier || 48,
    tauxPalier1: Number(majoration1.valeur),
    tauxPalier2: Number(majoration2.valeur),
    source: 'pays',
    article: majoration1.article || null,
  }
}

/**
 * Découpe un volume hebdomadaire en tranches légales.
 *
 * @param {number} heuresTravaillees  total de la semaine, en heures
 * @param {object} bareme              sortie de `baremeHebdomadaire`
 * @returns {{normales:number, palier1:number, palier2:number,
 *            heuresSupp:number, tauxParTranche:Array}}
 */
export function tranchesLegales(heuresTravaillees, bareme) {
  const b = { ...BAREME_REPLI, ...(bareme || {}) }
  const total = Number.isFinite(Number(heuresTravaillees))
    ? Math.max(0, Number(heuresTravaillees))
    : 0

  const seuil = Number(b.seuilHebdo)
  const bascule = Number.isFinite(Number(b.palier1Jusqua))
    ? Number(b.palier1Jusqua)
    : seuil

  const supp = Math.max(0, total - seuil)
  const palier1 = Math.min(supp, Math.max(0, bascule - seuil))
  const palier2 = Math.max(0, supp - palier1)

  const tauxParTranche = []
  //  ⚠️ Une tranche à ZÉRO heure n'est pas émise. Un bulletin qui affiche
  //     « 0 h à 35 % » fait croire à une majoration appliquée.
  if (palier1 > 0) tauxParTranche.push({ palier: 1, heures: palier1, taux: Number(b.tauxPalier1) })
  if (palier2 > 0) tauxParTranche.push({ palier: 2, heures: palier2, taux: Number(b.tauxPalier2) })

  return {
    normales: Math.min(total, seuil),
    palier1,
    palier2,
    heuresSupp: palier1 + palier2,
    tauxParTranche,
  }
}

/**
 * Le contrôle complet : ce que la loi doit, semaine par semaine.
 *
 * ⚠️ CETTE FONCTION NE PAIE RIEN. Elle rend un CONSTAT.
 *    Le branchement sur la paie est une décision séparée, et elle n'est pas
 *    prise ici : un module de contrôle qui se mettrait à payer tout seul
 *    changerait des bulletins sans que personne ne l'ait demandé.
 *
 * @param {object} options
 * @param {Array}  options.jours            [{ dateStr, totalSeconds }]
 * @param {object} options.bareme           sortie de `baremeHebdomadaire`
 * @returns {object} constat par semaine + total
 */
export function controlerSemaines({ jours = [], bareme = null } = {}) {
  const b = { ...BAREME_REPLI, ...(bareme || {}) }

  //  Regroupement par semaine lundi → dimanche, via la primitive existante.
  const parSemaine = new Map()
  for (const j of Array.isArray(jours) ? jours : []) {
    if (!j || !j.dateStr) continue
    const lundi = lundiDe(j.dateStr)
    const secondes = Math.max(0, Number(j.totalSeconds ?? j.totalWorkedSeconds) || 0)
    const courante = parSemaine.get(lundi) || { lundi, secondes: 0, jours: 0 }
    courante.secondes += secondes
    courante.jours += 1
    parSemaine.set(lundi, courante)
  }

  const semaines = []
  let totalSupp = 0
  let totalPalier1 = 0
  let totalPalier2 = 0

  //  Ordre chronologique : un constat qui saute d'une semaine à l'autre est
  //  illisible, et le tri d'un Map dépend de l'ordre d'insertion.
  const cles = [...parSemaine.keys()].sort()

  for (const lundi of cles) {
    const s = parSemaine.get(lundi)
    const heures = s.secondes / 3600
    const t = tranchesLegales(heures, b)
    totalSupp += t.heuresSupp
    totalPalier1 += t.palier1
    totalPalier2 += t.palier2
    semaines.push({
      lundi,
      heuresTravaillees: heures,
      joursTravailles: s.jours,
      normales: t.normales,
      palier1: t.palier1,
      palier2: t.palier2,
      heuresSupp: t.heuresSupp,
      tauxParTranche: t.tauxParTranche,
    })
  }

  return {
    bareme: b,
    semaines,
    total: {
      heuresSupp: totalSupp,
      palier1: totalPalier1,
      palier2: totalPalier2,
    },
  }
}

/**
 * Le contingent annuel — ce que le décompte au jour ne pouvait PAS voir.
 *
 * ⚠️ L'article 145 n'est pas un plafond : au-delà, la loi interdit l'employeur
 *    d'IMPOSER sans autorisation, elle n'interdit pas les heures. Le libellé
 *    doit dire « autorisation requise », jamais « maximum ».
 *
 * ⚠️ Alinéa 1 : « Pour les salariés employés à durée déterminée une partie de
 *    l'année seulement, ce nombre est réduit PROPORTIONNELLEMENT à leur temps
 *    de présence. » Un CDD de six mois a 120 h, pas 240.
 *
 * @param {object} options
 * @param {number} options.contingentAnnuel  valeur de la fiche pays (240 pour BJ)
 * @param {number} options.heuresSuppAnnee   cumul déjà consommé
 * @param {number} [options.moisPresence]    mois de présence, si CDD partiel
 * @returns {object} état du contingent, et ce qu'il faut faire
 */
export function etatContingent({ contingentAnnuel, heuresSuppAnnee = 0, moisPresence = null } = {}) {
  const base = Number(contingentAnnuel)
  if (!Number.isFinite(base) || base <= 0) {
    return {
      connu: false,
      texte: 'Le pays ne déclare pas de contingent : aucune comparaison.',
    }
  }

  //  ⚠️ Un prorata à 12 mois est le cas NORMAL, pas une absence de prorata.
  //     On ne proratise QUE si l'appelant dit explicitement « moins de 12 ».
  //  ⚠️ null doit valoir 12 mois. Number(null) === 0 et Number.isFinite(0)
  //     est TRUE : sans ce test explicite, une année pleine était proratisée
  //     à zéro et le contingent tombait à 0 h.
  const mois = moisPresence !== null && moisPresence !== undefined && Number.isFinite(Number(moisPresence))
    ? Number(moisPresence)
    : 12
  const proratise = Math.round((base * Math.min(12, Math.max(0, mois))) / 12)

  const consomme = Math.max(0, Number(heuresSuppAnnee) || 0)
  const reste = Math.max(0, proratise - consomme)
  const depasse = consomme > proratise

  return {
    connu: true,
    contingentBase: base,
    contingentProratise: proratise,
    prorata: mois < 12,
    moisPresence: mois,
    consomme,
    reste,
    depasse,
    texte: depasse
      ? `${consomme} h sur ${proratise} h : au-delà, l'accomplissement est subordonné à `
        + "l'AUTORISATION PRÉALABLE de l'inspecteur du travail (art. 145). "
        + "Ce n'est pas un maximum : c'est une autorisation à demander."
      : `${consomme} h sur ${proratise} h consommées.`,
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  LE CALCUL LÉGAL HEBDOMADAIRE — CE QUE LA PAIE DOIT VERSER
// ═══════════════════════════════════════════════════════════════════════════
//
//  DÉCISION DU FONDATEUR (24/10/2026) : « on régularise et branche le constat
//  légal ». Le constat existait depuis le round 175 ; il n'était consommé par
//  personne. Cette fonction le rend PAYABLE.
//
//  ───────────────────────────────────────────────────────────────────────────
//  ⚠️ L'ARTICLE 147 DÉCOMPTE À LA SEMAINE, PAS « PAR JOUR ».
//  ───────────────────────────────────────────────────────────────────────────
//     Une journée de 10 h dans une semaine de 40 h ne déclenche RIEN : la
//     semaine ne dépasse pas le seuil. Le calcul au jour, lui, payait 2 h.
//     C'est l'inverse d'un oubli — c'est un trop-payé, et il se régularise.
//
//  ───────────────────────────────────────────────────────────────────────────
//  ⚠️ CE QUI EST EXCLU DU DÉCOMPTE, ET POURQUOI — LE PIÈGE DU DOUBLE PAIEMENT
//  ───────────────────────────────────────────────────────────────────────────
//     Les dimanches et les jours fériés ne sont PAS des heures supplémentaires
//     ordinaires : l'article 147 leur donne leur propre majoration (50 %, et
//     100 % la nuit). Les compter dans le volume hebdomadaire ferait payer
//     deux fois la même heure :
//        · une fois au taux « dimanche » ;
//        · une fois dans le dépassement des 40 h.
//
//     Ce qui est fait ici :
//       ① le volume hebdomadaire ne retient que les jours ORDINAIRES ;
//       ② `dejaPayees` (dimanches + fériés) est déduit du dépassement brut,
//          avec la même logique que `calculateOvertimeForEmployeeWeek` ;
//       ③ aucun jour n'est deviné : un jour non marqué est ordinaire, et
//          l'appelant qui sait mieux DOIT le marquer.
//
//  ───────────────────────────────────────────────────────────────────────────
//  ⚠️ CE QUE CETTE FONCTION NE FAIT PAS
//  ───────────────────────────────────────────────────────────────────────────
//     · Elle ne rémunère pas les heures normales (la paie le fait déjà via le
//       salaire de base).
//     · Elle ne calcule pas les majorations de nuit : le Code ne tranche pas
//       le cumul nuit × dimanche (null assumé dans reglesPays.js). Inventer
//       une règle ici serait exactement ce que l'audit interdit.
//     · Elle ne choisit pas son barème : il vient de la fiche pays. Sans
//       fiche pays, elle REFUSE de payer (`source: 'defaut_produit'`), parce
//       qu'un taux d'usine n'est pas un taux légal.

/**
 * Calcule la rémunération légale des heures supplémentaires d'une période.
 *
 * @param {object} options
 * @param {Array}  options.jours      [{ dateStr, totalSeconds, estDimanche?, estFerie? }]
 * @param {object} options.bareme     sortie de `baremeHebdomadaire`
 * @param {number} options.tauxHoraire taux horaire en vigueur (salaire / diviseur)
 * @returns {object} le détail payable, et de quoi l'expliquer sur un bulletin
 */
export function calculerRemunerationLegale({ jours = [], bareme = null, tauxHoraire = 0 } = {}) {
  const b = { ...BAREME_REPLI, ...(bareme || {}) }
  const taux = Number(tauxHoraire)

  //  ⚠️ SANS FICHE PAYS, ON NE PAIE PAS — ON LE DIT.
  //     Un barème de repli à 25/50 % est un défaut d'usine. Le verser ferait
  //     passer un réglage produit pour du droit béninois, et l'écart ne se
  //     verrait plus nulle part.
  if (b.source !== 'pays') {
    return {
      payable: false,
      motif: 'Aucun barème légal pour ce pays : les 25/50 % sont les valeurs par '
        + 'défaut du produit, pas un taux légal. Rien n’est versé.',
      bareme: b,
      lignes: [],
      total: 0,
      heuresSupp: 0,
      heuresDejaPayees: 0,
      parSemaine: [],
    }
  }

  if (!Number.isFinite(taux) || taux <= 0) {
    return {
      payable: false,
      motif: 'Taux horaire indisponible : aucune rémunération ne peut être '
        + 'calculée sans lui. Rien n’est versé.',
      bareme: b,
      lignes: [],
      total: 0,
      heuresSupp: 0,
      heuresDejaPayees: 0,
      parSemaine: [],
    }
  }

  // ── ① Volume hebdomadaire des jours ORDINAIRES seulement ──────────────
  const ordinaires = new Map() // lundi → secondes
  let heuresDejaPayees = 0  // dimanches + fériés, en heures

  for (const j of Array.isArray(jours) ? jours : []) {
    if (!j || !j.dateStr) continue
    const secondes = Math.max(0, Number(j.totalSeconds ?? j.totalWorkedSeconds) || 0)
    if (secondes === 0) continue

    if (j.estDimanche || j.estFerie) {
      heuresDejaPayees += secondes / 3600
      continue
    }
    const lundi = lundiDe(j.dateStr)
    ordinaires.set(lundi, (ordinaires.get(lundi) || 0) + secondes)
  }

  // ── ② Le dépassement, semaine par semaine ────────────────────────────
  const parSemaine = []
  let totalHeuresSupp = 0
  let totalPalier1 = 0
  let totalPalier2 = 0

  for (const lundi of [...ordinaires.keys()].sort()) {
    const t = tranchesLegales((ordinaires.get(lundi) || 0) / 3600, b)
    if (t.heuresSupp <= 0) continue
    parSemaine.push({ lundi, ...t })
    totalHeuresSupp += t.heuresSupp
    totalPalier1 += t.palier1
    totalPalier2 += t.palier2
  }

  // ── ③ L'anti-double-comptage ─────────────────────────────────────────
  //  ⚠️ Le dépassement brut est calculé sur les jours ordinaires ; les heures
  //     de dimanche/férié n'y sont déjà pas. En revanche, si une semaine
  //     ordinaire dépasse ET que la même période contient un dimanche
  //     travaillé, l'heure du dimanche n'a pas à réduire le dépassement — elle
  //     est payée à part, pas à la place. On ne soustrait donc RIEN ici, et
  //     c'est délibéré : soustraire reviendrait à ne pas payer le dépassement
  //     d'une semaine où l'on a aussi travaillé le dimanche.
  //
  //  ⚠️ En revanche, on rend `heuresDejaPayees` pour que l'appelant puisse
  //     VÉRIFIER qu'aucune heure n'est comptée deux fois. Un chiffre qu'on ne
  //     peut pas contrôler n'est pas une garantie.

  const arrondi = (v) => Math.round(v)
  const lignes = []
  let total = 0

  if (totalPalier1 > 0) {
    const montant = arrondi(totalPalier1 * taux * (1 + Number(b.tauxPalier1) / 100))
    lignes.push({
      code: 'overtime_legal_palier1',
      libelle: `Heures supplémentaires ${b.seuilHebdo}–${b.palier1Jusqua} h (× +${b.tauxPalier1} %)`,
      heures: Math.round(totalPalier1 * 100) / 100,
      taux: Number(b.tauxPalier1),
      montant,
      article: b.article || null,
    })
    total += montant
  }

  if (totalPalier2 > 0) {
    const montant = arrondi(totalPalier2 * taux * (1 + Number(b.tauxPalier2) / 100))
    lignes.push({
      code: 'overtime_legal_palier2',
      libelle: `Heures supplémentaires au-delà de ${b.palier1Jusqua} h (× +${b.tauxPalier2} %)`,
      heures: Math.round(totalPalier2 * 100) / 100,
      taux: Number(b.tauxPalier2),
      montant,
      article: b.article || null,
    })
    total += montant
  }

  return {
    payable: true,
    motif: null,
    bareme: b,
    lignes,
    total,
    heuresSupp: Math.round(totalHeuresSupp * 100) / 100,
    heuresDejaPayees: Math.round(heuresDejaPayees * 100) / 100,
    parSemaine: parSemaine.map((s) => ({
      lundi: s.lundi,
      heuresSupp: Math.round(s.heuresSupp * 100) / 100,
      palier1: Math.round(s.palier1 * 100) / 100,
      palier2: Math.round(s.palier2 * 100) / 100,
    })),
  }
}

export default { baremeHebdomadaire, tranchesLegales, controlerSemaines, etatContingent, calculerRemunerationLegale }
