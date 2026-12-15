export function classesVoyant({ etat = 'neutre', clignote = true } = {}) {
  return `voyant-cadre voyant-cadre--${etat}${clignote ? '' : ' voyant-cadre--fixe'}`
}
