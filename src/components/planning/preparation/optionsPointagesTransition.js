// Garde de la prévisualisation interne de Planning uniquement. L'appariement
// historique de Pointages n'est pas encore aligné avec la journée versionnée.
// Ne pas fabriquer une sortie à partir de l'ancien planning pour une journée
// nouvelle (ou dont la source est encore inconnue). Les badges réels restent
// visibles et la session sans sortie reste à vérifier.
export function optionsPointagesTransition({ actif, lecture, options }) {
  if (!actif || lecture?.systeme === 'ancien') return options
  return {
    ...options,
    enableAutoClose: false,
    employeeSchedule: null,
    defaultSchedule: null,
    plan: null,
  }
}
