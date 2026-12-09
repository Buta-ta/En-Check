/**
 * SOLDES DE CONGÉS — le calcul, sorti de la page de paie
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Cette fonction vivait DANS `FichesPaie.jsx`, au milieu du composant, alors
 * qu'elle ne lit aucun état de la page : elle reçoit la liste des salariés et
 * rend un dictionnaire. La seule chose qui la liait à l'écran était
 * `setLeaveBalances`, son écriture finale.
 *
 * Elle en sort pour deux raisons, dans cet ordre :
 *
 *   1. **La page dépassait sa limite.** `rapportsDureePaie` refuse
 *      `FichesPaie.jsx` au-delà de 2 000 lignes : « au-delà, la logique doit
 *      sortir dans un composant ». La limite n'est pas décorative — c'est
 *      elle qui a signalé, le 07/12, que trois écrans vivaient dans un seul
 *      fichier. On sort par le haut (ce qui est déjà pur), pas en tassant.
 *   2. **Elle est testable seule.** Un calcul de solde qui ne dépend que de
 *      l'identifiant du salarié et de l'année se vérifie sans monter React.
 *
 * @param {object} dependances
 * @param {(id: string, year: number) => Promise<{total_acquired?:number, total_taken?:number, balance?:number}>} dependances.lireSolde
 * @returns {(salaries: Array<{id: string}>, year: number) => Promise<object>}
 *   une fonction qui rend `{ [idSalarie]: { acquired, taken, remaining } }`.
 *   Un salarié dont la lecture échoue n'apparaît pas — il ne vaut pas zéro
 *   congé, il vaut « inconnu », et c'est l'appelant qui décide quoi en faire.
 */
export function fabriquerChargeurSoldes({ lireSolde }) {
  return async function chargerSoldes(salaries = [], year) {
    const balances = {}
    await Promise.all(
      (salaries || []).map(async (salarie) => {
        try {
          const balance = await lireSolde(salarie.id, year)
          balances[salarie.id] = {
            acquired: balance?.total_acquired || 0,
            taken: balance?.total_taken || 0,
            remaining: balance?.balance || 0,
          }
        } catch {
          // Un salarié illisible ne fait pas tomber les autres.
        }
      }),
    )
    return balances
  }
}

export default fabriquerChargeurSoldes
