// Préparation locale, sans requête ni écriture : le service appelant devra
// contrôler les droits, l'entreprise et le salarié avant de transmettre les
// données. Les fiches actuelles ne prouvent pas leur état à la date de l'accident.

function texte(valeur) {
  return typeof valeur === 'string' && valeur.trim() ? valeur.trim() : null
}

function candidat(valeur, source, statutLecture) {
  if (statutLecture !== 'ok') return { statut: 'indisponible', valeur: null, source: null }
  const v = texte(valeur)
  return v
    ? { statut: 'a_confirmer', valeur: v, source }
    : { statut: 'non_renseigne', valeur: null, source }
}

/**
 * Propositions de champs CNSS issues de fiches déjà autorisées et lues.
 * Aucune proposition ne constitue une vérification, une déclaration ou une
 * permission de lire les données ; aucun statut « prêt » n'est déduit ici.
 */
export function preparerIdentitesAccidentCnss({ entrepriseId, employeeId, entreprise, employee, lectureEntreprise, lectureEmployee } = {}) {
  const entrepriseValide = Boolean(entrepriseId && lectureEntreprise === 'ok' && entreprise?.id === entrepriseId)
  const employeeValide = Boolean(
    entrepriseValide && employeeId && lectureEmployee === 'ok'
    && employee?.id === employeeId && employee?.enterprise_id === entrepriseId,
  )
  const entStatut = entrepriseValide ? 'ok' : 'indisponible'
  const empStatut = employeeValide ? 'ok' : 'indisponible'
  const numeroFiche = entrepriseValide ? texte(entreprise.cnps_employeur) : null
  const numeroHistorique = entrepriseValide ? texte(entreprise.cnss_employer_number) : null
  const conflitNumero = numeroFiche && numeroHistorique && numeroFiche !== numeroHistorique

  return {
    employeur: {
      nom: candidat(entrepriseValide && entreprise.name, 'fiche employeur : nom', entStatut),
      profession: candidat(entrepriseValide && entreprise.sector, 'secteur · profession à vérifier', entStatut),
      adressePostale: candidat(entrepriseValide && entreprise.adresse_postale, 'fiche employeur : adresse postale', entStatut),
      telephone: candidat(entrepriseValide && entreprise.telephone, 'fiche employeur : téléphone', entStatut),
      numeroCnss: conflitNumero
        ? { statut: 'conflit', valeur: null, source: 'fiche employeur : numéros CNSS divergents' }
        : candidat(numeroFiche || numeroHistorique, 'fiche employeur : numéro CNSS', entStatut),
    },
    victime: {
      nom: candidat(employeeValide && employee.last_name, 'fiche salarié : nom', empStatut),
      prenoms: candidat(employeeValide && employee.first_name, 'fiche salarié : prénoms', empStatut),
      naissance: candidat(employeeValide && employee.date_of_birth, 'fiche salarié : date de naissance', empStatut),
      embauche: candidat(employeeValide && employee.hire_date, 'fiche salarié : date d’embauche', empStatut),
      numeroCnss: candidat(employeeValide && employee.cnps_number, 'fiche salarié : numéro social', empStatut),
      sexe: candidat(employeeValide && employee.gender, 'genre de la fiche · sexe à vérifier', empStatut),
      paysOrigine: candidat(employeeValide && employee.nationality, 'nationalité · origine à vérifier', empStatut),
      qualification: candidat(employeeValide && employee.classification, 'classification · qualification à vérifier', empStatut),
      profession: candidat(employeeValide && employee.position, 'fiche salarié : poste, profession à confirmer', empStatut),
      adressePostale: candidat(employeeValide && employee.adresse_postale, 'fiche salarié : adresse postale', empStatut),
    },
  }
}
