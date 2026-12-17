// UI dismissal only: bounded memory for this tab, never a notification read flag.
// Ignore the page/domain so following a message to another page does not show
// the same note again there. Account and enterprise remain isolated.
const consultees = new Set()
export function cleFicheMessager(cleSignal, cible) {
  if (!cleSignal || !cible?.key) return null
  try {
    const [compte, entreprise] = JSON.parse(cleSignal)
    return JSON.stringify([compte, entreprise, cible.key])
  } catch { return JSON.stringify([cleSignal, cible.key]) }
}
export const ficheMessagerConsultee = cle => !!cle && consultees.has(cle)
export function masquerFicheMessager(cle) {
  if (!cle) return
  consultees.add(cle)
  if (consultees.size > 256) consultees.delete(consultees.values().next().value)
}
