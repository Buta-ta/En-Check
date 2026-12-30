// Arithmétique documentaire isolée : aucune qualification juridique ni paie.
export function totalHeuresDeclarees(valeurs) {
  if (!Array.isArray(valeurs) || valeurs.length !== 7) return { ok: false, erreur: 'Renseignez les sept journées de la semaine.' }
  const centiemes = []
  for (const valeur of valeurs) {
    if (typeof valeur !== 'string' || !/^(?:\d{1,2})(?:[.,]\d{1,2})?$/.test(valeur.trim())) {
      return { ok: false, erreur: 'Renseignez chaque journée en heures décimales, y compris 0 pour un jour sans travail.' }
    }
    const heures = Number(valeur.trim().replace(',', '.'))
    if (heures > 24) return { ok: false, erreur: 'Une journée ne peut pas dépasser 24 heures.' }
    centiemes.push(Math.round(heures * 100))
  }
  return { ok: true, total: centiemes.reduce((a, b) => a + b, 0) / 100 }
}

export const pointsSituation = Object.freeze([
  { cle: 'nuit', question: 'Travail de nuit dans la semaine ?' },
  { cle: 'dimanche', question: 'Travail le dimanche ?' },
  { cle: 'ferie', question: 'Travail un jour férié ?' },
  { cle: 'partiel', question: 'Contrat à temps partiel ?' },
  { cle: 'equivalence', question: 'Régime d’équivalence déclaré ?' },
])

const pistesParPoint = {
  nuit: 'Relever les horaires précis des périodes de nuit et vérifier la définition applicable.',
  dimanche: 'Relever les horaires du dimanche et les éléments relatifs au repos.',
  ferie: 'Identifier la date, les horaires et le jour férié concerné.',
  partiel: 'Consulter la durée et la répartition prévues au contrat ainsi que leurs éventuelles modifications.',
  equivalence: 'Vérifier le texte, le champ et les conditions du régime d’équivalence déclaré.',
}

// Pistes de collecte uniquement : une réponse positive ou inconnue ne prouve
// ni l'applicabilité d'un texte ni l'existence d'un droit ou d'une infraction.
export function pistesSituation(points) {
  return points.filter((point) => point.reponse !== 'non').map((point) => ({
    cle: point.cle,
    statut: point.reponse === 'oui' ? 'Déclaré : à documenter' : 'À préciser : réponse manquante',
    texte: point.reponse === 'oui' ? pistesParPoint[point.cle] : `Préciser : ${point.question}`,
  }))
}

// Ces réponses restent des faits déclarés ; ni leur absence ni « oui » ne
// déclenchent une règle. La semaine lundi–dimanche est un choix de saisie.
export function examinerSituationHeures({ debut, valeurs, reponses }) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(debut || '')
  if (!match) return { ok: false, erreur: 'Indiquez le lundi de la semaine examinée.' }
  const date = new Date(`${debut}T00:00:00Z`)
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== debut || date.getUTCDay() !== 1) {
    return { ok: false, erreur: 'Choisissez une date valide correspondant à un lundi.' }
  }
  const total = totalHeuresDeclarees(valeurs)
  if (!total.ok) return total
  const fin = new Date(date.valueOf() + 6 * 86400000).toISOString().slice(0, 10)
  const points = pointsSituation.map(({ cle, question }) => ({
    cle, question, reponse: ['oui', 'non'].includes(reponses?.[cle]) ? reponses[cle] : 'non_renseigne',
  }))
  return { ok: true, debut, fin, total: total.total, points }
}
