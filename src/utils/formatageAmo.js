/**
 * Formatage de la couverture AMO — hors du composant.
 *
 * ⚠️ POURQUOI CE FICHIER EXISTE
 *    `montantLisible` vivait dans `EmployeeAmo.jsx`. Le lint
 *    `react-refresh/only-export-components` le refuse — et il a raison : un
 *    fichier de composant qui exporte aussi des fonctions casse le
 *    rafraîchissement à chaud, donc le travail de celui qui met au point
 *    l'écran.
 *
 * ⚠️ CE QU'IL NE FAIT PAS : il n'invente aucun montant. Une valeur absente
 *    donne un tiret, jamais « 0 F » — qui dirait « vous n'avez rien à payer »
 *    alors qu'on ne sait pas.
 */

/** Un montant en francs, ou un tiret. Jamais « NaN », jamais « null ». */
export function montantLisible(valeur) {
  if (valeur === null || valeur === undefined) return '—'
  const n = Number(valeur)
  if (!Number.isFinite(n)) return '—'
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} F`
}

/** Un pourcentage, ou un tiret. */
export function pourcentageLisible(valeur) {
  if (valeur === null || valeur === undefined) return '—'
  const n = Number(valeur)
  if (!Number.isFinite(n)) return '—'
  return `${n} %`
}
