// src/services/paysCodes.js
// ═══════════════════════════════════════════════════════════════════════════
// 🌍 LE CODE D'UN PAYS, DANS UNE SEULE LANGUE : DEUX LETTRES
//
// DÉCISION DU FONDATEUR (24/10/2026) : « le Bénin doit être en BJ et pas en
// BEN ». Le standard retenu est ISO 3166-1 alpha-2 — `BJ`, `SN`, `CI`.
//
// POURQUOI CE FICHIER EXISTE
// ────────────────────────────────────────────────────────────────────────────
// La base contenait deux nomenclatures en même temps :
//
//   `public_holidays` ............ BJ   (2 lettres)
//   `connection_logs` ............ BJ   (2 lettres)
//   `landing_page_visits` ........ BJ   (2 lettres)
//   `enterprises` ................ BEN  (3 lettres)  ← migré
//   `countries_payroll_config` ... BEN  (3 lettres)  ← migré
//
// Une entreprise enregistrée en `BEN` ne retrouvait donc pas ses jours fériés,
// rangés en `BJ`, et le modèle de fêtes (`modelesFeries`) ne répondait pas.
//
// ⚠️ CE FICHIER N'EST PAS UNE LISTE DE PAYS DU PRODUIT
//    La liste autoritaire des pays de la page paie est la table
//    `countries_payroll_config`, LUE EN BASE. Ce fichier ne fait que
//    TRADUIRE une écriture vers l'autre. Ajouter un pays ici ne l'active
//    nulle part : seule une ligne en base le fait.
//
// ⚠️ CE FICHIER NE PORTE AUCUNE VALEUR LÉGALE
//    Aucune durée, aucun taux, aucun plafond. Uniquement des noms de pays.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Traduction « trois lettres → deux lettres » pour les pays que le produit
 * connaît. Sert à relire d'anciennes données ou des copies d'export.
 * La clé est le code ISO alpha-3, la valeur le code ISO alpha-2.
 */
export const ALPHA3_VERS_ALPHA2 = Object.freeze({
  BEN: 'BJ', BFA: 'BF', CAF: 'CF', CIV: 'CI', CMR: 'CM', COD: 'CD',
  COG: 'CG', CPV: 'CV', FRA: 'FR', GAB: 'GA', GHA: 'GH', GIN: 'GN',
  GMB: 'GM', GNB: 'GW', GNQ: 'GQ', MLI: 'ML', NER: 'NE', NGA: 'NG',
  SEN: 'SN', SLE: 'SL', TCD: 'TD', TGO: 'TG',
  // Hors périmètre paie, mais déjà présent dans les jours fériés :
  BEL: 'BE', CHE: 'CH', MAR: 'MA', DZA: 'DZ', TUN: 'TN', MDG: 'MG',
  RWA: 'RW', BDI: 'BI', COM: 'KM', DJI: 'DJ', MRT: 'MR', USA: 'US',
})

/** Les noms en français, pour l'affichage. Aucune valeur juridique. */
export const NOMS_PAYS = Object.freeze({
  BJ: 'Bénin',
  BF: 'Burkina Faso',
  CF: 'République centrafricaine',
  CI: "Côte d'Ivoire",
  CM: 'Cameroun',
  CD: 'République démocratique du Congo',
  CG: 'Congo-Brazzaville',
  CV: 'Cap-Vert',
  FR: 'France',
  GA: 'Gabon',
  GH: 'Ghana',
  GN: 'Guinée',
  GM: 'Gambie',
  GW: 'Guinée-Bissau',
  GQ: 'Guinée équatoriale',
  ML: 'Mali',
  NE: 'Niger',
  NG: 'Nigéria',
  SN: 'Sénégal',
  SL: 'Sierra Leone',
  TD: 'Tchad',
  TG: 'Togo',
  BE: 'Belgique',
  CH: 'Suisse',
  MA: 'Maroc',
  DZ: 'Algérie',
  TN: 'Tunisie',
  MG: 'Madagascar',
  RW: 'Rwanda',
  BI: 'Burundi',
  KM: 'Comores',
  DJ: 'Djibouti',
  MR: 'Mauritanie',
  US: 'États-Unis',
  OTHER: 'Autre',
})

/**
 * Ramène un code pays à sa forme canonique : deux lettres, majuscules.
 *
 *   normaliserPays('BEN')  → 'BJ'
 *   normaliserPays('bj')   → 'BJ'
 *   normaliserPays(' BJ ') → 'BJ'
 *   normaliserPays('ZZ')   → 'ZZ'   (inconnu : rendu tel quel, jamais deviné)
 *   normaliserPays(null)   → null
 *
 * ⚠️ Un code inconnu n'est PAS remplacé par un défaut : on le rend tel quel,
 *    pour que l'appelant voie qu'il ne le connaît pas (`paysConnu`). Inventer
 *    un pays serait pire que de ne pas en avoir.
 */
export function normaliserPays(code) {
  if (code === null || code === undefined) return null
  const brut = String(code).trim().toUpperCase()
  if (!brut) return null
  if (brut === 'OTHER') return 'OTHER'
  if (ALPHA3_VERS_ALPHA2[brut]) return ALPHA3_VERS_ALPHA2[brut]
  return brut
}

/** Ce code (une fois normalisé) est-il un pays que le produit sait nommer ? */
export function paysConnu(code) {
  const normalise = normaliserPays(code)
  return Boolean(normalise && NOMS_PAYS[normalise])
}

/** Le nom français d'un pays, ou le code brut s'il est inconnu. Jamais vide. */
export function nomPays(code) {
  const normalise = normaliserPays(code)
  if (!normalise) return ''
  return NOMS_PAYS[normalise] || normalise
}

/**
 * Deux codes désignent-ils le même pays ? Sert aux comparaisons qui, avant,
 * échouaient silencieusement (`'BEN' !== 'BJ'`).
 */
export function memePays(a, b) {
  const na = normaliserPays(a)
  const nb = normaliserPays(b)
  return Boolean(na) && na === nb
}
