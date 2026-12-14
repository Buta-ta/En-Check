// Fondements légaux lus : lois 90-019 (art. 1–2) et 2024-32 (art. 2–4).
// Dates lunaires publiées, jamais extrapolées : voir docs/JOURS-FERIES-MODELE-BENIN.md.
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
    source: 'Loi 90-019 du 27 juillet 1990 (art. 1–2) et loi 2024-32 du 2 septembre 2024 (art. 2–4)',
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
    // Dates annuelles annoncées : aucune récurrence ni calcul lunaire.
    lunaires: [
      {
        nom: 'Korité', note: 'Fin du Ramadan',
        annonces: {
          2026: {
            date: '2026-03-20',
            source: 'https://beninnews.bj/2026/03/18/ramadan-benin-20-mars-2026-ferie-chome-paye/',
            preuve: 'RESUME_SEULEMENT', // Article lu ; scan du communiqué non transcrit.
          },
        },
      },
      {
        nom: 'Tabaski', note: 'Fête du sacrifice',
        annonces: {
          2026: {
            date: '2026-05-27',
            source: 'https://lematinal.bj/wp-content/uploads/2026/05/Communique-portant-fete-de-la-Tabaski.pdf',
            preuve: 'LU', // Communiqué n° 008 du 22 mai 2026, copie presse lue.
          },
        },
      },
      {
        nom: 'Maouloud', note: 'Anniversaire du Prophète',
        annonces: {
          2026: {
            date: '2026-08-25',
            source: 'https://www.travail.gouv.bj/open-pdf/communiques/la-journee-du-mardi-25-aout-2026-declaree-feriee-chomee-et-payee-2608245528-259.pdf',
            preuve: 'RESUME_SEULEMENT', // Texte officiel indexé, recoupé presse ; PDF non rendu.
          },
        },
      },
    ],
}
