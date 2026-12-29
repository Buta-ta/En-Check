// Dismissal is a presentation choice, never a notification read acknowledgement.
// Persist for this tab's lifetime so the same message stays hidden after route
// changes, component remounts, or reloads. Account and enterprise stay isolated.
const STORAGE_KEY = 'encheck:messager-fiches-masquees:v1'
const consultees = new Set()
let charge = false

function charger() {
  if (charge) return
  charge = true
  try {
    const memorisees = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]')
    if (Array.isArray(memorisees)) {
      for (const cle of memorisees.slice(-256)) if (typeof cle === 'string') consultees.add(cle)
    }
  } catch { /* stockage indisponible : la mémoire de l'onglet reste valable */ }
}

function sauvegarder() {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...consultees])) }
  catch { /* stockage indisponible : garder au moins la session mémoire */ }
}

export function cleFicheMessager(cleSignal, cible) {
  if (!cleSignal || !cible?.key) return null
  try {
    const [compte, entreprise] = JSON.parse(cleSignal)
    return JSON.stringify([compte, entreprise, cible.key])
  } catch { return JSON.stringify([cleSignal, cible.key]) }
}

export function ficheMessagerConsultee(cle) {
  charger()
  return !!cle && consultees.has(cle)
}

export function masquerFicheMessager(cle) {
  if (!cle) return
  charger()
  consultees.add(cle)
  while (consultees.size > 256) consultees.delete(consultees.values().next().value)
  sauvegarder()
}
