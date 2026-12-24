// ═══════════════════════════════════════════════════════════════════════════
// 👁️ QUELLE LIGNE LE SALARIÉ DOIT VOIR POUR UNE PÉRIODE
//
// Depuis la migration `rectification_bulletins`, un bulletin corrigé existe
// **à côté** de son original : l'original garde `est_vivant = true`, la
// rectification porte `est_vivant = false` pour ne pas prétendre occuper la
// période. C'est juste en base, et c'est illisible à l'écran.
//
// MESURE DU 10/12/2026 : sans filtre, la fiche de BIYOKILA affichait DEUX
// bulletins d'avril — 241 985 F sans prise en charge, et 241 985 F avec
// 9 854 F. Deux nets identiques, deux histoires différentes. Un salarié en
// conclut soit à un doublon, soit à une erreur dans son dû.
//
// ⚠️ LA RÈGLE RETENUE : LA DERNIÈRE CORRECTION GAGNE, ET ELLE SEULE.
//    On montre le document qui fait foi, pas l'historique. L'historique est
//    conservé en base (et dans `employee_payslips_archive`) — c'est lui qui
//    répond à un contrôle, mais il n'a rien à faire sur une fiche de paie.
// ═══════════════════════════════════════════════════════════════════════════

/** Défense en profondeur : une rectification établie n'est pas encore remise.
 * La RLS reste la frontière d'accès ; ce filtre évite aussi un remplacement
 * accidentel de l'original ou une notification en cas de flux mal filtré.
 */
export function bulletinRectificatifNonRemis(ligne) {
  return ligne?.is_rectification === true && ligne?.status === 'established'
}

/** La clé d'une période : deux mois différents ne se remplacent pas. */
const clePeriode = (l) => `${l.period_start}|${l.period_end}`

/**
 * @param {Array} lignes  les bulletins tels que rendus par la base
 * @returns {Array} un seul bulletin par période, du plus récent au plus ancien
 */
export function bulletinsAVoir(lignes) {
  if (!Array.isArray(lignes)) return []

  const parPeriode = new Map()
  for (const ligne of lignes) {
    if (!ligne || bulletinRectificatifNonRemis(ligne)) continue
    const cle = clePeriode(ligne)
    const actuel = parPeriode.get(cle)

    if (!actuel) { parPeriode.set(cle, ligne); continue }

    //  ⚠️ UNE RECTIFICATION ÉCRASE SON ORIGINAL, JAMAIS L'INVERSE.
    //     L'ordre d'arrivée ne doit pas décider : si la base rend l'original
    //     en second (ce qu'elle fait, trié par période), on garderait la
    //     mauvaise ligne une fois sur deux.
    const nouveauEstRectif = ligne.is_rectification === true
    const actuelEstRectif = actuel.is_rectification === true
    if (nouveauEstRectif && !actuelEstRectif) { parPeriode.set(cle, ligne); continue }
    if (!nouveauEstRectif && actuelEstRectif) continue

    //  Deux lignes du même type : on garde la plus récente, pour que la
    //  dernière correction écrite soit celle qu'on lit.
    const nouvelle = String(ligne.created_at || '')
    const ancienne = String(actuel.created_at || '')
    if (nouvelle > ancienne) parPeriode.set(cle, ligne)
  }

  return [...parPeriode.values()]
    .sort((a, b) => String(b.period_start).localeCompare(String(a.period_start)))
}

/**
 * Le bulletin d'origine d'une rectification, s'il est dans le lot.
 * Rend `null` si la ligne n'est pas une rectification, ou si l'original
 * n'a pas été chargé — jamais une ligne inventée.
 */
export function originalDe(rectification, lignes = []) {
  if (!rectification?.original_payslip_id) return null
  return (lignes || []).find(l => l.id === rectification.original_payslip_id) || null
}
