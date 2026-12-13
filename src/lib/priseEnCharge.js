// ═══════════════════════════════════════════════════════════════════════════
// 🤝 L'ÉCART ASSUMÉ PAR L'EMPLOYEUR — le net ne bouge pas, l'arithmétique si
//
// DÉCISION DU FONDATEUR, 10/12/2026 : « on les assume ».
//
// ⚠️ CE QUE ÇA CHANGE DANS LES CHIFFRES, ET QUI EST FACILE À RATER.
//   Ma première version des rectifications baissait le net du salarié :
//       avril   : net 241 985 → 235 131  (−6 854)
//       octobre : net 272 529 → 262 616  (−9 913)
//   C'est une REPRISE SUR SALAIRE. Ce n'est pas ce qui a été décidé.
//
//   Sous « assumé » : le salarié garde son net, et l'impôt dû est plus élevé.
//   Donc brut − cotisations − retenues − impôt dû ≠ net. Il manque l'écart,
//   et c'est l'employeur qui le comble. On l'écrit au lieu de le cacher.
//
// ⚠️ POURQUOI CE FICHIER EXISTE PLUTÔT QU'UN CALCUL EN LIGNE.
//   L'arithmétique ci-dessous est la seule chose qui prouve qu'un bulletin
//   « assumé » est juste. La disperser dans un écran, c'est garantir qu'elle
//   sera recopiée de travers un jour. Ici elle est nommée, testée, et
//   réutilisable par l'export comptable ET par l'écran.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Le net qu'un bulletin doit porter quand l'employeur assume l'écart.
 *
 * ⚠️ ON NE RECALCULE PAS LE NET : ON LE REPREND DE L'ORIGINAL.
 *    Recalculer `brut − cotisations − impôt dû` donnerait précisément le net
 *    AMOINdri, c'est-à-dire la reprise sur salaire qu'on refuse. Le net versé
 *    est un FAIT (il a été payé) ; l'écart est une DÉCISION. On garde le
 *    fait, on inscrit la décision à côté.
 */
export function netAssume({ netVerse, impotDu, impotRetenu, cotisations, retenues = 0 }) {
  const ecart = Math.round((Number(impotDu) || 0) - (Number(impotRetenu) || 0))
  return {
    net: Math.round(Number(netVerse) || 0),
    //  ⚠️ L'écart ne peut pas être négatif : un impôt DÛ inférieur au retenu
    //     serait un trop-perçu, qui se traite autrement (remboursement ou
    //     imputation). Le confondre avec une prise en charge inverserait le
    //     sens de l'écriture.
    priseEnCharge: Math.max(0, ecart),
    tropPercu: Math.max(0, -ecart),
    //  Le contrôle qui doit tenir sur tout bulletin « assumé » :
    //  brut − cotisations − retenues − impôt dû + prise en charge = net.
    controle: Math.round(
      (Number(cotisations) || 0) + (Number(retenues) || 0) + (Number(impotDu) || 0) - Math.max(0, ecart),
    ),
  };
}

/**
 * Vérifie qu'un bulletin « assumé » est cohérent, et dit précisément ce qui
 * cloche. Rend `{ ok, ecart }` — jamais un booléen nu : qui lit doit savoir
 * de combien on s'écarte.
 */
export function verifierNetAssume(bulletin = {}) {
  const brut = Number(bulletin.gross_salary) || 0
  const cotisations = Number(bulletin.employee_contributions) || 0
  const impots = Number(bulletin.income_tax) || 0
  const retenues = Math.max(
    0,
    (Number(bulletin.total_deductions) || 0) - cotisations - impots,
  )
  const priseEnCharge = Number(bulletin.prise_en_charge_employeur) || 0
  const net = Number(bulletin.net_salary) || 0

  //  ⚠️ LA FORMULE INCLUT LA PRISE EN CHARGE. Sans elle, tout bulletin
  //     « assumé » sortirait faux — et on finirait par désactiver le
  //     contrôle au lieu de corriger le calcul.
  const attendu = Math.round(brut - cotisations - retenues - impots + priseEnCharge)
  const ecart = attendu - Math.round(net)

  return {
    ok: ecart === 0,
    ecart,
    attendu,
    net,
    message: ecart === 0
      ? 'Le net versé, l’impôt dû et la prise en charge s’accordent.'
      : `Le bulletin ne s’accorde pas : brut − cotisations − retenues − impôt + prise en charge = ${attendu}, `
        + `alors que le net porte ${Math.round(net)}. Écart de ${ecart}.`,
  }
}
