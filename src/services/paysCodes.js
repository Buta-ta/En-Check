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
//   `country_currency_reference` . BEN  (3 lettres)  ← migré
//
// Une entreprise enregistrée en `BEN` ne retrouvait donc ni sa configuration
// fiscale (liste paie en 3 lettres), ni ses jours fériés (en 2 lettres).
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
  // Hors périmètre paie, mais déjà présents dans les jours fériés ou les devises :
  BEL: 'BE', CHE: 'CH', MAR: 'MA', DZA: 'DZ', TUN: 'TN', MDG: 'MG',
  RWA: 'RW', BDI: 'BI', COM: 'KM', DJI: 'DJ', MRT: 'MR', USA: 'US',
  CAN: 'CA',
})

/**
 * Les noms en français, avec le drapeau. Aucune valeur juridique.
 *
 * ⚠️ `drapeau` est construit par concaténation dans `drapeau()`, pas écrit
 *    ici en emoji : un emoji collé à la main dans un fichier source dépend du
 *    bon vouloir de l'éditeur. Deux lettres, deux points de code, rien d'autre.
 */
const NOM = {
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
  CA: 'Canada',
  US: 'États-Unis',
  OTHER: 'Autre',
}

/**
 * Le drapeau d'un pays, calculé depuis son code ISO.
 *
 * Un drapeau en emoji est la paire de « lettres régionales » du code :
 * `BJ` → 🇧🇯. C'est une convention Unicode, pas une table à maintenir — donc
 * un pays ajouté plus tard a son drapeau sans qu'on y pense.
 *
 * ⚠️ AUCUN DRAPEAU POUR UN PAYS INCONNU. La convention Unicode accepte
 *    n'importe quelle paire de lettres : `ZZ` produirait un « drapeau »
 *    parfaitement dessiné qui ne correspond à rien. C'est exactement le genre
 *    d'invention qu'on s'interdit — un écran doit afficher `ZZ` nu, pas un
 *    faux drapeau. On exige donc que le pays soit au catalogue.
 */
export function drapeau(code) {
  const normalise = normaliserPays(code)
  if (!normalise || normalise.length !== 2) return ''
  if (!Object.prototype.hasOwnProperty.call(NOM, normalise)) return ''
  const base = 0x1f1e6 // 🇦
  const lettres = [...normalise]
  if (lettres.some((l) => l < 'A' || l > 'Z')) return ''
  return String.fromCodePoint(
    base + (normalise.charCodeAt(0) - 65),
    base + (normalise.charCodeAt(1) - 65),
  )
}

/** Les noms en français, pour l'affichage. Aucune valeur juridique. */
export const NOMS_PAYS = Object.freeze(
  Object.fromEntries(Object.entries(NOM).map(([code, nom]) => [code, nom])),
)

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
 * Ce qu'il faut pour dessiner un pays : son code canonique, son nom et son
 * drapeau. C'est le remplaçant direct de `paysInfo()` de la page Jours fériés,
 * qui ne connaissait que 14 pays et affichait `CG` en brut pour le Congo.
 */
export function infoPays(code) {
  const normalise = normaliserPays(code)
  return {
    code: normalise,
    nom: nomPays(normalise),
    drapeau: drapeau(normalise),
  }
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
