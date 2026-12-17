// Décode uniquement les seuils observés dans le snapshot privé. Ils ne sont
// PAS historisés : utiliser ce résultat pour un bulletin resterait interdit.
// Ni valeur codée en dur, ni correction silencieuse, ni repli en cas d'erreur.
const CLES = {
  appariement_heures: 'appariementHeures',
  garde_max_heures: 'gardeMaxHeures',
  oubli_sortie_heures: 'oubliSortieHeures',
  seuil_rebond_secondes: 'seuilRebondSecondes',
}

export function lireSeuilsSnapshot(observation, enterpriseId) {
  if (typeof enterpriseId !== 'string' || !enterpriseId || observation?.etat !== 'configuration_actuelle_non_historisee' ||
      !Array.isArray(observation.lignes) || observation.lignes.length > 8) throw new Error('Seuils indisponibles')
  const lignes = Object.create(null)
  for (const ligne of observation.lignes) {
    if (!ligne || !Object.hasOwn(CLES, ligne.cle) || !(ligne.enterprise_id === null || ligne.enterprise_id === enterpriseId) ||
        !(ligne.maj_le === null || (typeof ligne.maj_le === 'string' && Number.isFinite(Date.parse(ligne.maj_le))))) throw new Error('Seuils indisponibles')
    const niveau = ligne.enterprise_id === null ? 'global' : 'entreprise'
    lignes[ligne.cle] ??= Object.create(null)
    if (Object.hasOwn(lignes[ligne.cle], niveau)) throw new Error('Seuils ambigus')
    lignes[ligne.cle][niveau] = ligne.valeur
  }
  const valeurs = {}, sources = {}
  for (const [cle, nom] of Object.entries(CLES)) {
    const lot = lignes[cle]
    if (!lot) throw new Error('Seuils incomplets')
    const niveau = Object.hasOwn(lot, 'entreprise') ? 'entreprise' : 'global'
    if (!Object.hasOwn(lot, niveau) || typeof lot[niveau] !== 'number' || !Number.isFinite(lot[niveau]) || lot[niveau] < 0) throw new Error('Seuils invalides')
    valeurs[nom] = lot[niveau]; sources[nom] = niveau
  }
  if (valeurs.oubliSortieHeures <= 0 || valeurs.appariementHeures < valeurs.oubliSortieHeures ||
      valeurs.gardeMaxHeures < valeurs.appariementHeures || valeurs.appariementHeures > 168 || valeurs.gardeMaxHeures > 168 ||
      valeurs.seuilRebondSecondes > 604800) throw new Error('Seuils incohérents')
  return { etat: 'configuration_actuelle_non_historisee', valeurs, sources }
}
