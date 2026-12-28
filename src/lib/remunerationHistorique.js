// Un bulletin établi garde la rémunération qui a servi à l'époque. On ne
// reconstitue jamais un taux passé depuis la fiche actuelle ni depuis zéro.
const CHAMPS = Object.freeze({ monthly: 'base_salary', hourly: 'hourly_rate', daily: 'daily_rate' })

export function profilAvecRemunerationHistorique(employee, profile, bulletin) {
  if (!bulletin || bulletin.employee_id !== employee?.id) throw new Error('Bulletin original indisponible ou associé à un autre salarié.')
  const historique = bulletin.details?.profile
  const mode = historique?.salary_type
  if (!Object.hasOwn(CHAMPS, mode)) throw new Error('Mode de rémunération historique manquant : vérifiez le bulletin original.')
  const cle = CHAMPS[mode]
  const valeur = historique[cle]
  if (typeof valeur !== 'number' || !Number.isFinite(valeur) || valeur <= 0) {
    throw new Error('Rémunération historique manquante ou invalide : vérifiez le bulletin original.')
  }
  return {
    ...profile,
    employee_id: employee.id,
    // Ne pas appliquer le choix actuel à une rectification d'un ancien bulletin.
    // Les anciens bulletins sans ce champ conservent le comportement historique.
    overtime_eligible: historique.overtime_eligible ?? null,
    ...Object.fromEntries(['transport_allowance', 'housing_allowance', 'fixed_bonus', 'fixed_deduction']
      .filter(champ => Object.hasOwn(historique, champ)).map(champ => [champ, historique[champ]])),
    salary_type: mode,
    base_salary: historique.base_salary ?? null,
    hourly_rate: historique.hourly_rate ?? null,
    daily_rate: historique.daily_rate ?? null,
    [cle]: valeur,
  }
}
