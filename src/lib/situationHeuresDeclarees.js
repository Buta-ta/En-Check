// Arithmétique documentaire isolée : aucune qualification juridique ni paie.
export function totalHeuresDeclarees(valeurs) {
  if (!Array.isArray(valeurs) || valeurs.length !== 7) return { ok: false, erreur: 'Renseignez les sept journées de la semaine.' }
  const minutes = []
  for (const valeur of valeurs) {
    if (typeof valeur !== 'string' || !/^(?:\d{1,2})(?:[.,]\d{1,2})?$/.test(valeur.trim())) {
      return { ok: false, erreur: 'Renseignez chaque journée en heures décimales, y compris 0 pour un jour sans travail.' }
    }
    const heures = Number(valeur.trim().replace(',', '.'))
    if (heures > 24) return { ok: false, erreur: 'Une journée ne peut pas dépasser 24 heures.' }
    minutes.push(Math.round(heures * 100))
  }
  return { ok: true, total: minutes.reduce((a, b) => a + b, 0) / 100 }
}
