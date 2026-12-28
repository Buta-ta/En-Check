export function comparerSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let difference = 0
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return difference === 0
}

// Dès qu'un destinataire a pu recevoir le message mais que le résultat n'est
// pas complet, on bloque la relance automatique pour éviter un doublon.
export function classerLivraison({ httpStatus, acceptes = 0, echecs = 0 }) {
  if (Number(acceptes) > 0) {
    return Number(echecs) > 0
      ? { outcome: 'uncertain', error: 'partial_acceptance' }
      : { outcome: 'accepted', error: null }
  }
  if (httpStatus === 408 || httpStatus >= 500) {
    return { outcome: 'uncertain', error: `http_${httpStatus}` }
  }
  return { outcome: 'failed', error: `http_${httpStatus}` }
}
