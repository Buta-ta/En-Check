// Sommes décimales exactes avant conversion en nombres XLSX/JSON. Les valeurs
// qui ne peuvent pas être reproduites exactement par le nombre retourné sont
// refusées : on ne doit ni arrondir silencieusement ni changer la paie.
function decimal(v) {
  if (typeof v !== 'number' && typeof v !== 'string') return null
  if (typeof v === 'number' && !Number.isFinite(v)) return null
  const texte = String(v).trim()
  const m = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(texte)
  if (!m || (typeof v === 'string' && m[4] !== undefined)) return null
  const exposant = Number(m[4] || 0)
  // Évite des allocations disproportionnées pour une entrée malformée.
  if (!Number.isSafeInteger(exposant) || Math.abs(exposant) > 308 || texte.length > 400) return null
  let entier = BigInt(`${m[1] === '-' ? '-' : ''}${m[2]}${m[3] || ''}`)
  let echelle = (m[3] || '').length - exposant
  if (echelle < 0) { entier *= 10n ** BigInt(-echelle); echelle = 0 }
  while (echelle > 0 && entier % 10n === 0n) { entier /= 10n; echelle-- }
  return { entier, echelle }
}

function additionner(a, b) {
  const echelle = Math.max(a.echelle, b.echelle)
  const entier = a.entier * 10n ** BigInt(echelle - a.echelle) + b.entier * 10n ** BigInt(echelle - b.echelle)
  return { entier, echelle }
}

function egaux(a, b) {
  const echelle = Math.max(a.echelle, b.echelle)
  return a.entier * 10n ** BigInt(echelle - a.echelle) === b.entier * 10n ** BigInt(echelle - b.echelle)
}

function nombreExact(d) {
  const negatif = d.entier < 0n
  const chiffres = (negatif ? -d.entier : d.entier).toString().padStart(d.echelle + 1, '0')
  const texte = d.echelle ? `${chiffres.slice(0, -d.echelle)}.${chiffres.slice(-d.echelle)}` : chiffres
  const n = Number(`${negatif ? '-' : ''}${texte}`)
  if (!Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER) return null
  const retour = decimal(n)
  return retour && egaux(d, retour) ? n : null
}

/** Nombre utilisable dans le fichier, ou null si la somme ne se représente pas fidèlement. */
export function sommeDecimaleCnss(valeurs) {
  if (!Array.isArray(valeurs)) return null
  let somme = { entier: 0n, echelle: 0 }
  for (const v of valeurs) {
    const d = decimal(v)
    if (!d) return null
    somme = additionner(somme, d)
  }
  return nombreExact(somme)
}

/** Égalité décimale sans tolérance ni conversion intermédiaire en flottant. */
export function montantsEgauxCnss(a, b) {
  const x = decimal(a), y = decimal(b)
  return Boolean(x && y && egaux(x, y))
}
