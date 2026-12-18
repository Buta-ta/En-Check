// SPECIFICATION EXECUTABLE ISOLÉE : jamais une autorisation de production.
// Les entrées doivent provenir de preuves serveur fiables ; aucun appel réseau,
// aucune écriture et aucune dépendance de l'application à ce module.
const refus = code => ({ autorise: false, code })
const dateIso = s => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T00:00:00.000Z`)
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === s ? d.valueOf() : null
}

/**
 * Règles métier exprimées en jours calendaires dans le fuseau de l'entreprise.
 * aujourdhui est déjà déterminé côté serveur dans ce fuseau, jamais par le client.
 * configurationAbsenteConfirmee = true uniquement après lecture fiable sans ligne.
 * cloture vaut 'ouverte', 'protegee', ou 'inconnue', pour le salarié et la date.
 */
export function evaluerCorrectionReference({ date, aujourdhui, role, accesPlanning, perimetre, delai, configurationAbsenteConfirmee = false, cloture, motif, confirmation } = {}) {
  const cible = dateIso(date), maintenant = dateIso(aujourdhui)
  if (cible === null || maintenant === null) return refus('DATE_INCONNUE')
  if (!['admin', 'manager'].includes(role) || accesPlanning !== true || perimetre !== true) return refus('ACCES_REFUSE')
  const limite = configurationAbsenteConfirmee === true && delai === null ? 7 : delai
  if (![7, 30].includes(limite) || typeof configurationAbsenteConfirmee !== 'boolean') return refus('CONFIGURATION_INCONNUE')
  if (!['ouverte', 'protegee'].includes(cloture)) return refus('CLOTURE_INCONNUE')
  const anciennete = (maintenant - cible) / 86400000
  if (anciennete > limite) return refus('HORS_LIMITE')
  if (anciennete > 0 && (typeof motif !== 'string' || motif.trim().length === 0)) return refus('MOTIF_REQUIS')
  if (cloture === 'protegee') {
    if (role !== 'admin') return refus('ADMIN_REQUIS')
    if (typeof motif !== 'string' || motif.trim().length === 0) return refus('MOTIF_REQUIS')
    if (confirmation !== true) return refus('CONFIRMATION_REQUISE')
  }
  return { autorise: true, code: 'AUTORISE', auditObligatoire: true, avertirBulletin: cloture === 'protegee' }
}
