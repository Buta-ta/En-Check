/**
 * TRADUIRE UNE BASE ITS EN CHARGES RÉELLEMENT DÉDUCTIBLES
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * LE PROBLÈME, MESURÉ LE 09/12/2026
 * --------------------------------
 * Le simulateur écrit la base de l'ITS avec des codes fixes :
 *
 *     brut_cnss      → ['CNSS_SAL']
 *     brut_cnss_amo  → ['CNSS_SAL', 'AMO_SAL']
 *
 * Or `CNSS_SAL` n'existe dans aucune table de la base. Les codes réels sont
 * `CNSS` (Bénin), `cnps_employee` (Congo), `css_employee` (Sénégal)…
 *
 * Le moteur de paie réelle (`TaxationService.calculateTaxableIncome`) déduit
 * une charge en comparant STRICTEMENT le code :
 *
 *     const contrib = employeeContribs.find(c => c.code === chargeCode)
 *
 * Avec `CNSS_SAL`, il ne trouvait rien. Il ne déduisait rien. Et il ne le
 * disait pas : le salarié payait l'impôt sur une base trop haute.
 *
 * CE QUE CE MODULE FAIT — ET NE FAIT PAS
 * --------------------------------------
 * Il traduit un NOM DE BASE (« brut_cnss ») en MOTIFS de codes, puis les
 * motifs en CODES RÉELS, lus dans les cotisations de l'entreprise.
 *
 * ⚠️ Il ne décide RIEN de fiscal. La décision D1 — « la base de l'ITS se
 *    calcule sur le brut fiscal » — reste la recommandation, et c'est elle
 *    que la configuration du pays applique (`charges_deductibles: []` pour
 *    le Bénin). Ce module sert à ce que, le jour où une entreprise choisit
 *    « brut − CNSS » dans le simulateur, ce choix veuille dire quelque
 *    chose.
 *
 * ⚠️ Pourquoi des MOTIFS et pas des codes en dur : une entreprise béninoise,
 *    congolaise ou sénégalaise n'écrit pas sa CNSS salariale pareil, et une
 *    même entreprise peut changer de code. Le motif suit la réalité ; une
 *    liste en dur la fige et se désynchronise en silence — c'est exactement
 *    ce qui vient d'arriver.
 */

/**
 * Les motifs. Chacun est une fonction reconnaissant un code de cotisation.
 * ⚠️ L'ordre compte : `AMO` est testé APRÈS `CNSS`, sinon `AMO_CNSS` serait
 *    compté deux fois. Aucun motif ne doit être assez large pour attraper
 *    une prestation familiale ou un accident du travail.
 */
export const MOTIFS_CHARGE = Object.freeze({
  /** CNSS / CNPS / CSS — la sécurité sociale salariale, quel que soit son nom. */
  cnss: (code) => /^(CNSS|CNPS|CSS)([_-]|$)/i.test(String(code || '')),
  /** AMO (Bénin) et CAMU (Cameroun) — l'assurance maladie. */
  amo: (code) => /^(AMO|CAMU)([_-]|$)/i.test(String(code || '')),
})

/** Le libellé lisible d'un motif — pour l'écran, jamais pour le calcul. */
export const LIBELLE_MOTIF = Object.freeze({
  cnss: 'Sécurité sociale (part salariale)',
  amo: 'Assurance maladie (part salariale)',
})

/**
 * Une base ITS → les motifs qu'elle déduit.
 *
 * @param {'brut'|'brut_cnss'|'brut_cnss_amo'} base
 * @returns {Array<Function>} les motifs (vide pour « brut »)
 */
export function baseItsVersCharges(base) {
  if (base === 'brut_cnss') return [MOTIFS_CHARGE.cnss]
  if (base === 'brut_cnss_amo') return [MOTIFS_CHARGE.cnss, MOTIFS_CHARGE.amo]
  //  'brut', une valeur inconnue, null, undefined : on ne déduit rien. Un
  //  défaut silencieux ici changerait l'impôt de tout le monde.
  return []
}

/** Ce code de cotisation tombe-t-il sous ce motif ? */
export function estDeductible(code, motif) {
  return typeof motif === 'function' ? motif(code) : false
}

/**
 * Les codes RÉELS à déduire, parmi ceux de l'entreprise.
 *
 * @param {Array<string>} codesDisponibles  les `contribution_code` de l'entreprise
 * @param {Array<Function>} motifs          le résultat de `baseItsVersCharges`
 * @returns {Array<string>} les codes à écrire dans `charges_deductibles`
 */
export function codesDeductiblesPour(codesDisponibles, motifs = []) {
  const codes = Array.isArray(codesDisponibles) ? codesDisponibles : []
  const retenus = codes.filter((code) => motifs.some((motif) => estDeductible(code, motif)))
  //  Dédoublonner : une entreprise peut avoir deux lignes qui s'appellent
  //  pareil après normalisation. On garde l'ordre de la base.
  return [...new Set(retenus)]
}

/**
 * Le pont complet : une base choisie + les cotisations de l'entreprise →
 * des `charges_deductibles` utilisables par le moteur de paie.
 *
 * Cas fréquent et important : l'entreprise n'a AUCUNE cotisation qui
 * ressemble à la CNSS (configuration vide, ou pays sans sécurité sociale
 * déclarée). Alors la liste est vide — et c'est juste : il n'y a rien à
 * déduire. L'écran doit le dire plutôt que de laisser croire à une déduction.
 */
export function chargesPourBaseIts(base, codesDisponibles) {
  return codesDeductiblesPour(codesDisponibles, baseItsVersCharges(base))
}

export default { baseItsVersCharges, codesDeductiblesPour, chargesPourBaseIts, estDeductible, MOTIFS_CHARGE }
