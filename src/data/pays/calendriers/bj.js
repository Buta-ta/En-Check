// Calendrier existant déplacé sans ajout de règle juridique.
// Références héritées du modèle ; ne vaut pas validation indépendante du texte.
const JOUR = 24 * 60 * 60 * 1000
const decaler = (date, jours) => new Date(date.getTime() + jours * JOUR)

/** Le deuxième vendredi de janvier — la fête des religions traditionnelles. */
export function deuxiemeVendrediDeJanvier(annee) {
  let vus = 0
  for (let jour = 1; jour <= 14; jour += 1) {
    const date = new Date(Date.UTC(annee, 0, jour))
    if (date.getUTCDay() === 5) {
      vus += 1
      if (vus === 2) return date
    }
  }
  return null
}

export const CALENDRIER_BJ = {
    code: 'BJ',
    nom: 'Bénin',
    source: 'Loi 90-019 du 1er août 1990, modifiée par la loi 2024-32',
    fixes: [
      { nom: 'Fête du Nouvel An', jourMois: '01-01' },
      { nom: 'Fête du Travail', jourMois: '05-01' },
      { nom: 'Fête Nationale', jourMois: '08-01' },
      { nom: 'Assomption', jourMois: '08-15' },
      { nom: 'Toussaint', jourMois: '11-01' },
      { nom: 'Noël', jourMois: '12-25' },
    ],
    regles: [
      {
        nom: 'Fête annuelle des religions traditionnelles',
        note: 'Deuxième vendredi de janvier',
        calculer: (annee) => deuxiemeVendrediDeJanvier(annee),
      },
      {
        nom: 'Veille de la fête des religions traditionnelles',
        note: 'Le jeudi qui précède',
        calculer: (annee) => {
          const vendredi = deuxiemeVendrediDeJanvier(annee)
          return vendredi ? decaler(vendredi, -1) : null
        },
      },
    ],
    mobiles: [
      { nom: 'Lundi de Pâques', decalage: 1 },
      { nom: 'Ascension', decalage: 39 },
      { nom: 'Lundi de Pentecôte', decalage: 50 },
    ],
    //  nommées pour mémoire, jamais datées par nous
    lunaires: [
      { nom: 'Korité', note: 'Fin du Ramadan' },
      { nom: 'Tabaski', note: 'Fête du sacrifice' },
      { nom: 'Maouloud', note: 'Anniversaire du Prophète' },
    ],
}
