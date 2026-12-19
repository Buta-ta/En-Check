export function protectionPeriodePaie(protectionsPaie, employeeId, periodStart, periodEnd) {
  const personne = protectionsPaie?.parEmploye?.[employeeId]
  const jours = Object.values(personne?.jours || {})
  if (!['disponible', 'partiel'].includes(protectionsPaie?.statut) ||
      personne?.statut !== 'disponible' || !periodStart || !periodEnd || !jours.length) {
    return {
      etat: 'indisponible', niveau: 'gris', bloque: true,
      libelle: 'Protection indisponible', verrousPeriode: [], verrouPeriodeExacte: false,
    }
  }

  const verrous = new Map()
  jours.forEach(jour => (jour.verrousPeriode || []).forEach(verrou => {
    verrous.set(`${verrou.du}:${verrou.au}`, verrou)
  }))
  const verrousPeriode = [...verrous.values()]
  const verrouPeriodeExacte = verrousPeriode.some(verrou =>
    verrou.du === periodStart && verrou.au === periodEnd)
  const etats = jours.map(jour => jour.etat)
  const etat = etats.includes('etablie') ? 'etablie'
    : etats.includes('historique_a_verifier') ? 'historique_a_verifier'
      : (etats.includes('verrouillee') || verrouPeriodeExacte) ? 'verrouillee'
        : etats.includes('confirmee') ? 'confirmee' : 'libre'
  const libelles = {
    libre: '', confirmee: 'Planning confirmé', verrouillee: 'Verrouillée pour la paie',
    etablie: 'Paie établie', historique_a_verifier: 'Historique à vérifier',
    indisponible: 'Protection indisponible',
  }

  return {
    etat,
    libelle: libelles[etat],
    niveau: { libre: 'bleu', confirmee: 'bleu', verrouillee: 'vert', etablie: 'rouge', historique_a_verifier: 'gris' }[etat],
    bloque: !['libre', 'confirmee'].includes(etat),
    verrousPeriode,
    verrouPeriodeExacte,
  }
}
