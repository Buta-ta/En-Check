// Fusion des sources d'entreprises utilisées pour construire la navigation.
// Les caches du profil peuvent être incomplets : une ligne fraîche, chargée
// depuis `enterprises`, doit gagner et conserver ses vrais booléens (y compris
// `false`) au lieu d'être remplacée par un objet ancien.
export function fusionnerEntreprisesNavigationAdmin(...sources) {
  const parId = new Map()

  sources.forEach((source) => {
    const liste = Array.isArray(source) ? source : source?.id ? [source] : []
    liste.forEach((entreprise) => {
      if (entreprise?.id) parId.set(entreprise.id, entreprise)
    })
  })

  return [...parId.values()]
}
