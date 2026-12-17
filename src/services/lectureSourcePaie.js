// Lecture paginée utilisée par la paie existante. Le compte concerne uniquement
// les lignes visibles : il ne prouve ni l'absence de masquage RLS, ni l'absence
// de courses entre pages. Un futur contrat transactionnel reste nécessaire.
const TAILLE_PAGE = 500
const MAX_PAGES = 200

export async function lireSourcePaie({ construireRequete, enterpriseId }) {
  if (typeof construireRequete !== 'function' || typeof enterpriseId !== 'string' || !enterpriseId.trim()) {
    throw new Error('Données de paie indisponibles')
  }
  const lignes = [], ids = new Set()
  let total = null
  for (let page = 0; page < MAX_PAGES; page++) {
    const resultat = await construireRequete().range(page * TAILLE_PAGE, (page + 1) * TAILLE_PAGE - 1)
    if (resultat?.error || !Array.isArray(resultat?.data) || resultat.data.length > TAILLE_PAGE ||
        !Number.isSafeInteger(resultat.count) || resultat.count < 0 ||
        resultat.count > MAX_PAGES * TAILLE_PAGE || (total !== null && resultat.count !== total)) {
      throw new Error('Données de paie indisponibles')
    }
    total = resultat.count
    for (const ligne of resultat.data) {
      if (typeof ligne?.id !== 'string' || !ligne.id || ids.has(ligne.id) || ligne.enterprise_id !== enterpriseId) {
        throw new Error('Données de paie incohérentes')
      }
      ids.add(ligne.id)
      lignes.push(ligne)
    }
    if (lignes.length > total || (resultat.data.length < TAILLE_PAGE && lignes.length !== total)) {
      throw new Error('Données de paie incomplètes')
    }
    if (lignes.length === total) return lignes
  }
  throw new Error('Données de paie incomplètes')
}
