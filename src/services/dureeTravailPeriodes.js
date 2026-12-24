// Calculs de période à partir de preuves de pointage explicites.
// Une paire entrée/sortie fermée est retenue; les sessions ouvertes et
// présumées ne sont jamais converties en durée travaillée.
const TYPE_ENTREE = new Set(['in', 'i', 'entree', 'entrée'])
const TYPE_SORTIE = new Set(['out', 'o', 'sortie'])

function dateDansFuseau(instant, fuseau) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: fuseau || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date(instant))
    const valeurs = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
    return `${valeurs.year}-${valeurs.month}-${valeurs.day}`
  } catch {
    return null
  }
}

function lundiDe(date) {
  const d = new Date(`${date}T00:00:00Z`)
  const jour = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - jour)
  return d.toISOString().slice(0, 10)
}

function secondesPaires(jours, fuseau) {
  const totaux = new Map()
  const incomplets = new Map()
  const lignes = [...(jours || [])]
    .filter((a) => a?.check_time && a?.employee_id)
    .sort((a, b) => new Date(a.check_time) - new Date(b.check_time))
  const entreeOuverte = new Map()
  for (const ligne of lignes) {
    const type = String(ligne.check_type || '').trim().toLowerCase()
    const date = dateDansFuseau(ligne.check_time, fuseau)
    if (!date) continue
    if (TYPE_ENTREE.has(type)) {
      if (entreeOuverte.has(ligne.employee_id)) {
        incomplets.set(ligne.employee_id, (incomplets.get(ligne.employee_id) || 0) + 1)
      }
      entreeOuverte.set(ligne.employee_id, ligne)
    } else if (TYPE_SORTIE.has(type)) {
      const entree = entreeOuverte.get(ligne.employee_id)
      if (!entree) continue
      entreeOuverte.delete(ligne.employee_id)
      const duree = (new Date(ligne.check_time) - new Date(entree.check_time)) / 1000
      const jourEntree = dateDansFuseau(entree.check_time, fuseau)
      // Les gardes qui chevauchent minuit sont laissées hors du calcul par jour
      // plutôt que d'attribuer toute leur durée à une date arbitraire.
      if (!(duree > 0 && duree <= 16 * 3600) || jourEntree !== date) {
        incomplets.set(ligne.employee_id, (incomplets.get(ligne.employee_id) || 0) + 1)
        continue
      }
      if (!totaux.has(ligne.employee_id)) totaux.set(ligne.employee_id, new Map())
      const parJour = totaux.get(ligne.employee_id)
      parJour.set(date, (parJour.get(date) || 0) + duree)
    }
  }
  for (const employeeId of entreeOuverte.keys()) {
    incomplets.set(employeeId, (incomplets.get(employeeId) || 0) + 1)
  }
  return { totaux, incomplets }
}

/**
 * Agrège une période déjà chargée et explicitement bornée.
 * `complet` doit seulement être vrai si la lecture backend est exhaustive.
 * Les pauses sont fournies en minutes réelles déductibles par employé/jour.
 */
export function agregerDureeTravailPeriodes({
  pointages = [], pausesMinutes = {}, fuseau = 'UTC', debut, fin,
  seuilHebdomadaireHeures = null, plafondHebdomadaireHeures = null,
  contingentAnnuelHeures = null, plafondJournalierHeures = null, complet = false,
} = {}) {
  const { totaux, incomplets } = secondesPaires(pointages, fuseau)
  const employes = new Set([...totaux.keys(), ...incomplets.keys()])
  const resultat = {}
  for (const employeeId of employes) {
    const parJour = totaux.get(employeeId) || new Map()
    const semaines = new Map()
    const jours = []
    let secondesAnnee = 0
    for (const [date, secondesBrutes] of parJour) {
      if (debut && date < debut || fin && date > fin) continue
      const deduction = Math.max(0, Number(pausesMinutes?.[employeeId]?.[date]) || 0) * 60
      const secondes = Math.max(0, secondesBrutes - deduction)
      jours.push({
        date,
        secondes,
        heures: secondes / 3600,
        depassementPlafondSecondes: Number.isFinite(Number(plafondJournalierHeures))
          ? Math.max(0, secondes - Number(plafondJournalierHeures) * 3600) : null,
        approchePlafond: Number.isFinite(Number(plafondJournalierHeures))
          && Number(plafondJournalierHeures) > 0
          && secondes >= Number(plafondJournalierHeures) * 0.9 * 3600
          && secondes <= Number(plafondJournalierHeures) * 3600,
      })
      const lundi = lundiDe(date)
      semaines.set(lundi, (semaines.get(lundi) || 0) + secondes)
      secondesAnnee += secondes
    }
    const lignesSemaine = [...semaines.entries()].map(([lundi, secondes]) => ({
      lundi, secondes, heures: secondes / 3600,
      depassementPlafondSecondes: Number.isFinite(Number(plafondHebdomadaireHeures))
        ? Math.max(0, secondes - Number(plafondHebdomadaireHeures) * 3600) : null,
      approchePlafond: Number.isFinite(Number(plafondHebdomadaireHeures))
        && Number(plafondHebdomadaireHeures) > 0
        && secondes >= Number(plafondHebdomadaireHeures) * 0.9 * 3600
        && secondes <= Number(plafondHebdomadaireHeures) * 3600,
      heuresSupplementairesEstimees: Number.isFinite(Number(seuilHebdomadaireHeures))
        ? Math.max(0, secondes / 3600 - Number(seuilHebdomadaireHeures)) : null,
    })).sort((a, b) => a.lundi.localeCompare(b.lundi))
    // Le contingent annuel additionne des heures supplémentaires décomptées
    // à la semaine. Les semaines de bord partielles ne sont pas imputées :
    // elles ne permettent pas de conclure au dépassement du seuil hebdomadaire.
    const hsAnnuel = lignesSemaine.reduce((s, semaine) => {
      const dimanche = new Date(`${semaine.lundi}T00:00:00Z`)
      dimanche.setUTCDate(dimanche.getUTCDate() + 6)
      const finSemaine = dimanche.toISOString().slice(0, 10)
      const semaineCompleteDansPeriode = (!debut || semaine.lundi >= debut) && (!fin || finSemaine <= fin)
      return s + (semaineCompleteDansPeriode ? (semaine.heuresSupplementairesEstimees || 0) : 0)
    }, 0)
    resultat[employeeId] = {
      complet: Boolean(complet),
      debut: debut || null,
      fin: fin || null,
      secondesAnnee,
      heuresAnnee: secondesAnnee / 3600,
      jours: jours.sort((a, b) => a.date.localeCompare(b.date)),
      semaines: lignesSemaine,
      pointagesIncomplets: incomplets.get(employeeId) || 0,
      heuresSupplementairesAnneeEstimees: Number.isFinite(Number(seuilHebdomadaireHeures)) ? hsAnnuel : null,
      seuilHebdomadaireHeures: Number.isFinite(Number(seuilHebdomadaireHeures)) ? Number(seuilHebdomadaireHeures) : null,
      plafondJournalierHeures: Number.isFinite(Number(plafondJournalierHeures)) ? Number(plafondJournalierHeures) : null,
      plafondHebdomadaireHeures: Number.isFinite(Number(plafondHebdomadaireHeures)) ? Number(plafondHebdomadaireHeures) : null,
      contingentAnnuelHeures: Number.isFinite(Number(contingentAnnuelHeures)) ? Number(contingentAnnuelHeures) : null,
      depassementContingentHeures: Number.isFinite(Number(contingentAnnuelHeures))
        ? Math.max(0, hsAnnuel - Number(contingentAnnuelHeures)) : null,
      // Seuil d'approche opérationnel (90 %), distinct du dépassement légal.
      // Reste une estimation tant que l'année et les sources ne sont pas closes.
      approcheContingent: Number.isFinite(Number(contingentAnnuelHeures))
        && Number(contingentAnnuelHeures) > 0
        && hsAnnuel >= Number(contingentAnnuelHeures) * 0.9
        && hsAnnuel <= Number(contingentAnnuelHeures),
    }
  }
  return resultat
}

export default agregerDureeTravailPeriodes
