// Arithmétique de deux montants saisis volontairement : aucune règle de paie.
// Entiers de centièmes pour éviter les erreurs d'arrondi en virgule flottante.
function centiemes(valeur) {
  if (typeof valeur !== 'string') return null
  const texte = valeur.trim().replace(',', '.')
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(texte)) return null
  const [entier, fraction = ''] = texte.split('.')
  return Number(entier) * 100 + Number(fraction.padEnd(2, '0'))
}

export function comparerHypothesesConvention({ actuel, hypothese } = {}) {
  const avant = centiemes(actuel)
  const apres = centiemes(hypothese)
  if (avant === null || apres === null) return { ok: false, erreur: 'Saisissez deux montants positifs ou nuls, avec au plus deux décimales et neuf chiffres avant la virgule.' }
  return { ok: true, avant, apres, ecart: apres - avant, sansEffetPaie: true }
}

export function afficherMontantHypothese(montant) {
  const signe = montant < 0 ? '−' : ''
  const valeur = Math.abs(montant)
  return `${signe}${Math.floor(valeur / 100).toLocaleString('fr-FR')},${String(valeur % 100).padStart(2, '0')}`
}
