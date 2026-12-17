export function classesVoyant({ etat = 'neutre', clignote = true, mode = 'cadre' } = {}) {
  if (mode === 'personnage') return 'voyant-mode-personnage'
  return `voyant-cadre voyant-cadre--${etat}${clignote ? '' : ' voyant-cadre--fixe'}`
}
