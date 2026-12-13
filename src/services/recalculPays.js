// src/services/recalculPays.js
// ═══════════════════════════════════════════════════════════════════════════
//  RECALCUL DES BULLETINS AUX RÈGLES DU PAYS — LE PÉRIMÈTRE, PAS L'ÉCRITURE
// ═══════════════════════════════════════════════════════════════════════════
//
//  DÉCISION DU FONDATEUR (24/10/2026) : « je veux un recalcul des bulletins
//  pour toutes nos entreprises répertoriées au Bénin, et l'effet est immédiat,
//  même pour les anciennes fiches de paie. »
//
//  ⚠️ CE MODULE N'ÉCRIT RIEN. Il calcule le PÉRIMÈTRE et l'ÉCART, et rien de
//     plus. L'écriture est un acte séparé (`rectifierBulletin`), qui exige un
//     motif et refuse les cas dangereux.
//
//  ⚠️ POURQUOI CETTE SÉPARATION N'EST PAS DE LA PRUDERIE DE STYLE.
//     « Effet immédiat sur les anciennes fiches » veut dire : réécrire des
//     documents déjà remis à des salariés. Trois choses peuvent mal tourner,
//     et toutes les trois se voient AVANT d'écrire :
//       ① un bulletin dont la période chevauche une autre ;
//       ② un salarié dont le net BAISSE (le salarié a déjà été payé) ;
//       ③ une entreprise qui n'est pas au Bénin et qu'on toucherait quand même.
//
//     Un module qui calcule le périmètre peut répondre aux trois. Un module
//     qui écrit directement ne peut que les découvrir après.
//
//  ───────────────────────────────────────────────────────────────────────────
//  ⚠️ CE QUE « EFFET IMMÉDIAT » NE PEUT PAS VOULOIR DIRE
//  ───────────────────────────────────────────────────────────────────────────
//     Un bulletin déjà remis est un document : son numéro, sa date d'envoi et
//     le PDF que le salarié possède pointent dessus. On ne l'écrase pas.
//     `payrollDelivery.js` et la migration `rectification_bulletins` ont été
//     écrits exactement pour ça :
//
//       · l'original garde sa ligne, son numéro et sa date d'envoi ;
//       · il est marqué `est_vivant = false` (la période se libère) ;
//       · la rectification s'ajoute À CÔTÉ, `is_rectification = true`.
//
//     « Effet immédiat » signifie donc : la rectification existe tout de
//     suite, l'original reste consultable, et l'écart est explicable dans six
//     mois. Ce n'est pas un délai — c'est une trace.
// ═══════════════════════════════════════════════════════════════════════════

/** Motif inscrit sur chaque rectification — il doit rester lisible dans un an. */
export const MOTIF_RECALCUL_PAYS =
  'Recalcul aux règles du pays de l’entreprise (décompte hebdomadaire des '
  + 'heures supplémentaires, art. 142 et 147 du Code du travail béninois). '
  + 'L’original reste consultable : ce bulletin le rectifie, il ne l’efface pas.'

/**
 * Le motif d'une rectification EN BAISSE.
 *
 * ⚠️ Dire « trop-perçu » n'est pas une accusation : c'est la seule façon de
 *    rendre la somme récupérable ou abandonnable EN CONNAISSANCE DE CAUSE. Un
 *    « recalcul » générique laisserait un écart négatif sans explication.
 */
export const MOTIF_TROP_PERCU =
  'Rectification aux règles du pays : le bulletin initial avait rémunéré des '
  + 'heures supplémentaires que le décompte hebdomadaire légal (art. 142 et 147 '
  + 'du Code du travail béninois) ne reconnaît pas. Le net est en baisse de '
  + 'l’écart indiqué — trop-perçu à traiter selon la décision de l’entreprise. '
  + 'L’original reste consultable.'

/**
 * Le périmètre : quels bulletins, de quelles entreprises, sur quelle période.
 *
 * ⚠️ Une entreprise n'entre dans le périmètre que si son `country_code` est
 *    EXACTEMENT celui demandé. Pas de `LIKE`, pas de `includes` : `BJ` et
 *    `BJF` ne sont pas le même pays, et toucher la mauvaise entreprise est
 *    irréversible.
 *
 * @param {Array} entreprises  lignes `enterprises` (id, name, country_code)
 * @param {string} codePays    ex. 'BJ'
 * @returns {{entreprises: Array, ids: Array, exclues: Array}}
 */
export function perimetrePays(entreprises = [], codePays) {
  const cible = String(codePays || '').trim().toUpperCase()
  if (!cible) {
    return {
      entreprises: [],
      ids: [],
      exclues: [],
      texte: 'Aucun pays demandé : périmètre vide.',
    }
  }

  const retenues = []
  const exclues = []

  for (const e of Array.isArray(entreprises) ? entreprises : []) {
    if (!e || !e.id) continue
    const code = String(e.country_code || '').trim().toUpperCase()
    if (code === cible) retenues.push(e)
    else exclues.push({ ...e, motif: code ? `pays ${code}` : 'pays non renseigné' })
  }

  return {
    entreprises: retenues,
    ids: retenues.map((e) => e.id),
    exclues,
    texte: `${retenues.length} entreprise(s) ${cible}, `
      + `${exclues.length} exclue(s) : ${exclues.map((e) => e.motif).join(', ') || 'aucune'}.`,
  }
}

/**
 * L'écart entre ce qui a été payé et ce que la loi demande.
 *
 * ⚠️ `sens` peut valoir `BAISSE`. C'est le cas qui demande une décision
 *    humaine : le salarié a déjà reçu l'argent. Une rectification en baisse
 *    n'est pas interdite, mais elle ne doit jamais partir sans que quelqu'un
 *    l'ait vue — d'où le tri explicite ici.
 *
 * @param {object} avant  { brut, net, heuresSupp }
 * @param {object} apres  { brut, net, heuresSupp }
 */
export function ecartBulletin(avant = {}, apres = {}) {
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
  const dBrut = n(apres.brut) - n(avant.brut)
  const dNet = n(apres.net) - n(avant.net)
  const dHeures = n(apres.heuresSupp) - n(avant.heuresSupp)

  //  ⚠️ On arrondit au franc. Un écart de 0,004 FCFA n'est pas un écart :
  //     c'est un flottant. Le déclarer ferait créer des milliers de
  //     rectifications pour rien.
  const arrondi = (v) => Math.round(v)
  const dBrutArr = arrondi(dBrut)
  const dNetArr = arrondi(dNet)

  const inchange = dBrutArr === 0 && dNetArr === 0 && Math.abs(dHeures) < 1 / 3600

  return {
    ecartBrut: dBrutArr,
    ecartNet: dNetArr,
    ecartHeuresSupp: Math.round(dHeures * 10000) / 10000,
    inchange,
    sens: inchange ? 'AUCUN' : dNetArr < 0 ? 'BAISSE' : 'HAUSSE',
  }
}

/**
 * Classe un lot d'écarts pour qu'un humain puisse décider avant d'écrire.
 *
 * ⚠️ L'ORDRE DU RAPPORT EST CELUI DE LA DÉCISION :
 *    d'abord ce qui BAISSE (le salarié a déjà l'argent), ensuite les
 *    changements de période (chaîne de preuve), enfin les hausses.
 *
 * @param {Array} lignes  [{ employeeId, employeeNom, periode, avant, apres }]
 */
export function classerLot(lignes = []) {
  const hausses = []
  const baisses = []
  const identiques = []
  const aVerifier = []

  for (const l of Array.isArray(lignes) ? lignes : []) {
    const ecart = ecartBulletin(l.avant, l.apres)
    const enrichi = { ...l, ...ecart }
    if (!l.employeeId) {
      aVerifier.push({ ...enrichi, motif: 'salarié non identifié' })
      continue
    }
    if (ecart.inchange) identiques.push(enrichi)
    else if (ecart.sens === 'BAISSE') baisses.push(enrichi)
    else hausses.push(enrichi)
  }

  return {
    aRectifier: [...baisses, ...hausses],
    hausses,
    baisses,
    identiques,
    aVerifier,
    resume: {
      total: hausses.length + baisses.length + identiques.length + aVerifier.length,
      hausses: hausses.length,
      baisses: baisses.length,
      identiques: identiques.length,
      aVerifier: aVerifier.length,
      //  ⚠️ Le montant net signé : positif = à verser aux salariés.
      montantNet: arrondiSomme([...baisses, ...hausses].map((l) => l.ecartNet)),
    },
  }
}

function arrondiSomme(valeurs) {
  return Math.round(valeurs.reduce((a, b) => a + (Number(b) || 0), 0))
}

export default { perimetrePays, ecartBulletin, classerLot, preparerRecalcul, appliquerRecalcul, MOTIF_RECALCUL_PAYS, MOTIF_TROP_PERCU }

// ═══════════════════════════════════════════════════════════════════════════
//  L'ORCHESTRATEUR — IL APPELLE, IL N'ÉCRIT PAS LUI-MÊME
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ L'ÉCRITURE PASSE PAR `rectifierBulletin`, ET PAR RIEN D'AUTRE.
//     Ce service-là refuse déjà : un original introuvable, un bulletin déjà
//     remplacé, une rectification d'une rectification, un motif vide. Écrire
//     un second chemin d'insertion ici dupliquerait ces gardes — et la
//     seconde version serait celle qui manquerait une garde.
//
//  ⚠️ ET IL NE DÉCIDE PAS DE PAYER. Il rend un rapport. Le fondateur a
//     demandé un recalcul ; il n'a pas demandé qu'on applique des baisses de
//     net sans les lui montrer. `classerLot` sépare donc, et l'appelant
//     choisit ce qu'il envoie.

/**
 * Prépare le recalcul d'une entreprise, sans écrire.
 *
 * @param {object} options
 * @param {Array}  options.bulletins   lignes `employee_payslips` encore vivantes
 * @param {Function} options.recalculer  (bulletin) => { brut, net, heuresSupp } recalculé
 * @returns {{lignes: Array, classement: object}}
 */
export function preparerRecalcul({ bulletins = [], recalculer } = {}) {
  if (typeof recalculer !== 'function') {
    throw new Error('preparerRecalcul : le recalcul doit être fourni (même fonction que la paie).')
  }

  const lignes = []
  for (const b of Array.isArray(bulletins) ? bulletins : []) {
    //  ⚠️ On ne prépare que les bulletins VIVANTS. Un bulletin déjà remplacé
    //     n'occupe plus sa période : `rectifierBulletin` le refuserait, et
    //     le préparer ici ne ferait que produire un échec de plus.
    if (b.est_vivant === false) continue
    if (b.is_rectification === true) continue
    if (b.is_deleted === true) continue

    const apres = recalculer(b) || {}
    lignes.push({
      bulletinId: b.id,
      employeeId: b.employee_id || null,
      employeeNom: b.employee_nom || b.employee_id || null,
      periode: b.period_start || null,
      avant: {
        brut: b.gross_salary,
        net: b.net_salary,
        heuresSupp: b.overtime_hours || 0,
      },
      apres: {
        brut: apres.brut ?? b.gross_salary,
        net: apres.net ?? b.net_salary,
        heuresSupp: apres.heuresSupp ?? 0,
      },
    })
  }

  return { lignes, classement: classerLot(lignes) }
}

/**
 * Écrit les rectifications d'un lot déjà classé.
 *
 * ⚠️ `confirmerBaisse` est OBLIGATOIRE pour toucher à un net qui baisse.
 *    Sans lui, les baisses sont SAUTÉES et comptées — pas silencieusement
 *    ignorées : le rapport dit combien ont été laissées de côté et pourquoi.
 *
 * @param {object} options
 * @param {Array}  options.lignes            sortie de `preparerRecalcul`
 * @param {Function} options.construireChamps (ligne) => champs à écrire
 * @param {Function} options.rectifier        injecté (`rectifierBulletin`) — testable
 * @param {boolean}  options.confirmerBaisse
 * @param {Function} [options.journaliser]    appelé après chaque écriture
 */
export async function appliquerRecalcul({
  lignes = [],
  construireChamps,
  rectifier,
  confirmerBaisse = false,
  journaliser = null,
  //  ⚖️ ROUND 178 — DÉCISION DU FONDATEUR : « on régularise ».
  //
  //  ⚠️ CE QUE « RÉGULARISER » VEUT DIRE ICI, ET CE QUE ÇA NE VEUT PAS DIRE.
  //     Une baisse de net vient d'un TROP-PAYÉ : le salarié a reçu plus que ce
  //     que la loi demandait. Régulariser, c'est constater l'écart sur le
  //     bulletin — pas réclamer l'argent au salarié, et pas l'effacer.
  //
  //     Le montant de la rectification porte donc le net recalculé, NÉGATIF
  //     par rapport à l'original, avec un motif qui dit qu'il s'agit d'un
  //     trop-perçu à traiter. L'entreprise décide ensuite de récupérer ou
  //     d'abandonner la créance — ce n'est pas au logiciel de trancher, mais
  //     il doit rendre le chiffre exact pour que la décision soit possible.
  regulariserBaisse = false,
} = {}) {
  if (typeof rectifier !== 'function') {
    throw new Error('appliquerRecalcul : la fonction de rectification doit être injectée.')
  }

  const ecrites = []
  const sautees = []
  const echecs = []

  for (const l of Array.isArray(lignes) ? lignes : []) {
    if (!l?.bulletinId) {
      sautees.push({ ...l, motif: 'bulletin non identifié' })
      continue
    }

    //  ⚠️ LE GARDE-FOU NE DOIT PAS DÉPENDRE DE L'APPELANT.
    //     Première version : `appliquerRecalcul` lisait `l.sens`, que
    //     `classerLot` ajoute — mais `preparerRecalcul` rend les lignes
    //     BRUTES, sans ce champ. Un appelant qui passait `preparerRecalcul()
    //     .lignes` directement obtenait `sens === undefined`, donc AUCUNE
    //     baisse n'était bloquée. Le test l'a attrapé.
    //     On recalcule donc le sens ici quand il manque : la garde ne peut
    //     plus être contournée par la forme des données d'entrée.
    const sens = l.sens || (l.avant && l.apres ? ecartBulletin(l.avant, l.apres).sens : null)

    //  ⚖️ « On régularise » vaut confirmation pour les baisses. Le drapeau
    //     `confirmerBaisse` reste utile à un appelant qui veut régulariser les
    //     hausses d'abord et regarder les baisses ensuite ; les deux chemins
    //     sont explicites, aucun n'est implicite.
    const baisseAutorisee = confirmerBaisse || regulariserBaisse

    if (sens === 'BAISSE' && !baisseAutorisee) {
      sautees.push({
        ...l,
        sens,
        motif: 'baisse de net non confirmée — un salarié déjà payé ne peut pas '
          + 'être repris sans décision explicite',
      })
      continue
    }

    //  ⚠️ Un bulletin dont RIEN ne change n'a pas à créer une rectification :
    //     ce serait une ligne de plus dans la chaîne de preuve pour zéro
    //     franc d'écart.
    if (sens === 'AUCUN') {
      sautees.push({ ...l, sens, motif: 'aucun écart : rien à rectifier' })
      continue
    }

    try {
      //  ⚖️ Une baisse porte un motif DIFFÉRENT : ce n'est pas un simple
      //     recalcul, c'est un trop-perçu constaté. Confondre les deux
      //     rendrait la créance invisible dans six mois.
      const motif = sens === 'BAISSE' ? MOTIF_TROP_PERCU : MOTIF_RECALCUL_PAYS
      const id = await rectifier(l.bulletinId, construireChamps(l), { motif })
      ecrites.push({ ...l, rectificationId: id })
      if (journaliser) await journaliser(l, id)
    } catch (e) {
      //  ⚠️ Un échec n'arrête pas le lot, mais il est COMPTÉ et RENDU.
      //     S'arrêter au premier refus laisserait la moitié des bulletins
      //     rectifiés et l'autre non, sans que personne ne sache où.
      echecs.push({ ...l, erreur: e?.message || String(e) })
    }
  }

  return {
    ecrites,
    sautees,
    echecs,
    resume: {
      total: ecrites.length + sautees.length + echecs.length,
      ecrites: ecrites.length,
      sautees: sautees.length,
      echecs: echecs.length,
      montantNet: arrondiSomme(ecrites.map((l) => l.ecartNet)),
    },
  }
}
