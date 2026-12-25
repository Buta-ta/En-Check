import * as XLSX from 'xlsx'

// Feuille destinée à l'employeur : la feuille de données existante reste
// inchangée. Aucun des deux formats ne garantit l'acceptation par la CNSS.
export function ajouterLectureListeCnss(classeur, photo, variante, partiel) {
  const lignes = photo.groupes[variante]
  const total = classeur.Sheets.Feuil2.E1.v
  const valeurs = [
    [partiel ? 'BROUILLON PARTIEL — LISTE NOMINATIVE CNSS' : 'LISTE NOMINATIVE CNSS'],
    [partiel ? 'Salariés sélectionnés uniquement : cette liste ne représente pas toute l’entreprise.' : 'Vérifier le périmètre et les montants avant utilisation.'],
    ['Aucun dépôt effectué. Format à vérifier auprès de la CNSS.'],
    ['Numéro CNSS employeur', 'Mois', 'Année', 'Nombre de salariés', 'Total des montants (XOF)'],
    [photo.numeroEmployeur, photo.periode.mois, photo.periode.annee, lignes.length, total],
    [],
    ['N°', 'Numéro CNSS', 'Nom', 'Prénoms', 'Date d’embauche', 'Date de départ', variante === 'mois' ? 'Jours travaillés' : 'Heures travaillées (heures décimales)', 'Salaire brut (XOF)', 'Rappel (XOF)', 'Période du rappel', 'Retraite (XOF)', 'Licenciement (XOF)', 'Autres gains (XOF)'],
    ...lignes.map((l, i) => [i + 1, l.numeroCnss, l.nom, l.prenoms, l.embauche, l.depart || '', l.quantite, l.brut, l.rappel, l.periodeRappel || '', l.retraite, l.licenciement, l.autres]),
  ]
  const feuille = XLSX.utils.aoa_to_sheet(valeurs)
  feuille['!cols'] = [8, 22, 20, 20, 18, 18, 25, 22, 20, 22, 20, 22, 22].map(wch => ({ wch }))
  XLSX.utils.book_append_sheet(classeur, feuille, 'Lecture')
  classeur.SheetNames.unshift(classeur.SheetNames.pop())
  return classeur
}
