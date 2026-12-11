// Étapes affichées par la jauge de chargement de la fiche salarié.
// Gardées hors du composant pour rester une constante pure et testable.
export const ETAPES_CHARGEMENT_FICHE = [
  { id: 1, court: 'Identité', detail: 'Lecture du dossier du collaborateur…', requetes: ['fiche'], pct: 8 },
  { id: 2, court: 'Entreprise', detail: 'Repère de l’entreprise et des collègues…', requetes: ['entreprise', 'carrousel'], pct: 22 },
  {
    id: 3,
    court: 'Présence',
    detail: 'Pointages, absences, pauses, plannings et règles…',
    requetes: ['pointages', 'absences', 'pauses', 'horaires', 'plannings', 'feries', 'seuils'],
    pct: 60,
  },
  {
    id: 4,
    court: 'Paie et tâches',
    detail: 'Heures supplémentaires, bulletins et tâches…',
    requetes: ['heuresSup', 'bulletins', 'taches'],
    pct: 88,
  },
]
