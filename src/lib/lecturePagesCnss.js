// Les lectures paginées évitent la limite de lignes par requête courante. Elles
// ne constituent pas une transaction : RLS ou des modifications entre pages
// peuvent toujours masquer des données.
export async function lirePagesCnss(construireRequete, taille = 500) {
  if (!Number.isInteger(taille) || taille < 1) throw new Error('Taille de page invalide.')
  const lignes = []
  let precedent = null
  for (;;) {
    let requete = construireRequete().order('id', { ascending: true }).limit(taille)
    if (precedent !== null) requete = requete.gt('id', precedent)
    const { data, error } = await requete
    if (error) throw error
    if (!Array.isArray(data)) throw new Error('Lecture paginée indisponible.')
    for (const ligne of data) {
      if (typeof ligne?.id !== 'string' || !ligne.id || (precedent !== null && ligne.id <= precedent)) {
        throw new Error('Ordre ou identifiant de lecture incohérent.')
      }
      precedent = ligne.id
      lignes.push(ligne)
    }
    // Un serveur peut appliquer un plafond inférieur à la taille demandée.
    // Seule une page vide termine la lecture, pas une page courte.
    if (data.length === 0) return lignes
  }
}
