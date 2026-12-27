// La rémunération provient de la fiche ; les autres réglages du profil restent
// distincts. Ne jamais transformer une base mensuelle en taux horaire/journalier.
export function profilAvecRemunerationFiche(employee, profile) {
  const champs = { monthly: ['salaire_base', 'base_salary', 'Salaire de base mensuel'], hourly: ['hourly_rate', 'hourly_rate', 'Taux horaire'], daily: ['daily_rate', 'daily_rate', 'Taux journalier'] }
  const mode = employee?.salary_type
  if (!Object.hasOwn(champs, mode)) throw new Error('Choisissez le mode de rémunération dans la fiche salarié.')
  const [source, destination, libelle] = champs[mode]
  const valeur = employee[source]
  if (valeur == null || valeur === '' || !Number.isFinite(Number(valeur)) || Number(valeur) <= 0) {
    throw new Error(`${libelle} à renseigner dans la fiche salarié.`)
  }
  return {
    ...profile,
    employee_id: employee.id,
    salary_type: mode,
    // Les autres montants saisis sur la fiche restent disponibles, sans repli
    // sur l'ancien profil ni conversion automatique.
    base_salary: employee.salaire_base == null ? null : Number(employee.salaire_base),
    hourly_rate: employee.hourly_rate == null ? null : Number(employee.hourly_rate),
    daily_rate: employee.daily_rate == null ? null : Number(employee.daily_rate),
    [destination]: Number(valeur),
  }
}
