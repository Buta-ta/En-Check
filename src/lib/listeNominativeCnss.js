import { classeurDepuisPhotographieCnss } from './preparationCnssBenin'

// Contrôles de forme du descriptif public CNSS Bénin (listes mensuelle et
// horaire). Ils ne prouvent ni l'exhaustivité des données, ni une acceptation.
export function anomaliesListeNominativeCnss(photo, variante) {
  if (!['mois', 'heure'].includes(variante) || !Array.isArray(photo?.groupes?.[variante]) || !photo.groupes[variante].length) return ['Aucune ligne disponible pour cette liste.']
  const anomalies = []
  for (const ligne of photo.groupes[variante]) {
    const nom = [ligne.prenoms, ligne.nom].filter(Boolean).join(' ') || 'Salarié'
    const numero = typeof ligne.numeroCnss === 'string' ? ligne.numeroCnss.trim() : ''
    // Excel ne conserve que 15 chiffres significatifs pour une cellule numérique.
    if (!/^\d{1,15}$/.test(numero)) anomalies.push(`${nom} : numéro d’assurance numérique de 15 chiffres maximum requis pour ce format Excel.`)
    if (variante === 'mois' && (typeof ligne.quantite !== 'number' || !Number.isFinite(ligne.quantite) || ligne.quantite < 1 || ligne.quantite > 30)) anomalies.push(`${nom} : le nombre de jours doit être compris entre 1 et 30 pour la liste mensuelle CNSS.`)
  }
  return anomalies
}

export function classeurListeNominativeCnss(photo, variante) {
  const erreurs = anomaliesListeNominativeCnss(photo, variante)
  if (erreurs.length) throw new Error(erreurs.join(' '))
  // Cette fonction reconstruit et contrôle déjà période, références, dates,
  // montants, totaux et ventilation avant toute création de feuille.
  const classeur = classeurDepuisPhotographieCnss(photo, variante)
  const feuille = classeur.Sheets.Feuil2
  photo.groupes[variante].forEach((ligne, index) => {
    const numero = ligne.numeroCnss.trim()
    // La CNSS décrit la colonne B comme numérique ; l'affichage conserve les
    // zéros initiaux, tandis que la valeur numérique est celle du modèle.
    const cellule = feuille[`B${index + 2}`]
    cellule.t = 'n'; cellule.v = Number(numero)
    if (numero.startsWith('0')) cellule.z = '0'.repeat(numero.length)
  })
  return classeur
}
