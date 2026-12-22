// La lecture d'une table n'atteste ni l'exhaustivité des pointages ni la
// fiabilité des heures. Cette trace ne valide aucun montant de paie.
export function qualiteSourcesCnss({ pointages, profilObserve, diagnosticPointages } = {}) {
  const lecture = ['reussie', 'echec'].includes(pointages) ? pointages : 'inconnue'
  return {
    version: 1,
    lecture_pointages: lecture,
    completude_pointages: 'non_verifiee',
    heures_fiables: false,
    jours_fiables: false,
    origine_profil: profilObserve === true ? 'profil_lu' : 'non_etablie',
    profil_effectif_periode: 'non_verifie',
    ...(diagnosticPointages ? { diagnostic_pointages: diagnosticPointages } : {}),
  }
}

export function etatLecturePointages(reponse) {
  if (!reponse || reponse.error || !Array.isArray(reponse.data)) return 'echec'
  return 'reussie'
}
