// Prototype isolé : aucune planification, aucun accès réseau ni base de données.
// Les contrôles de sécurité réels doivent être appliqués côté serveur et en SQL.
const DEMARCHES = new Set(['cnss', 'inspection', 'les_deux'])
const CANAUX = new Set(['email', 'push'])

/** Valide uniquement la forme métier ; l'identité et les droits sont dérivés côté serveur. */
export function validerRappel({ accidentId, demarche, date, canaux }, maintenant = Date.now()) {
  if (typeof accidentId !== 'string' || !accidentId.trim()) return { ok: false, raison: 'accident_requis' }
  if (!DEMARCHES.has(demarche)) return { ok: false, raison: 'demarche_invalide' }
  // Exiger un fuseau explicite : ne jamais supposer celui du serveur.
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(date)) return { ok: false, raison: 'date_invalide' }
  const [annee, mois, jour] = date.slice(0, 10).split('-').map(Number)
  const calendrier = new Date(0)
  calendrier.setUTCFullYear(annee, mois - 1, jour)
  if (calendrier.getUTCFullYear() !== annee || calendrier.getUTCMonth() !== mois - 1 || calendrier.getUTCDate() !== jour) return { ok: false, raison: 'date_invalide' }
  const instant = Date.parse(date)
  if (!Number.isFinite(instant) || !Number.isFinite(maintenant) || instant <= maintenant) return { ok: false, raison: 'date_invalide' }
  if (!Array.isArray(canaux) || canaux.length === 0 || canaux.some(c => !CANAUX.has(c)) || new Set(canaux).size !== canaux.length) return { ok: false, raison: 'canaux_invalides' }
  return { ok: true, dateUtc: new Date(instant).toISOString() }
}

/** Une notification générique : ne jamais inclure identité ou faits médicaux. */
export function contenuRappel(demarche) {
  const destinataires = { cnss: 'CNSS', inspection: 'inspection du travail', les_deux: 'CNSS et inspection du travail' }
  if (!Object.hasOwn(destinataires, demarche)) throw new Error('Démarche invalide')
  return {
    titre: 'Rappel de démarche',
    detail: `Pensez à votre démarche auprès de la ${destinataires[demarche]}. Consultez En-Check.`,
  }
}

/** Contrôle complémentaire avant envoi ; ne remplace pas une requête autorisée. */
export function autoriserLivraison({ createurId, destinataireId, entrepriseId, entrepriseRappelId, adminActif, lienActif, canalChoisi }) {
  return typeof createurId === 'string' && createurId.length > 0 && createurId === destinataireId
    && typeof entrepriseId === 'string' && entrepriseId.length > 0 && entrepriseId === entrepriseRappelId
    && adminActif === true && lienActif === true && canalChoisi === true
}
