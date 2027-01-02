// Prototype non déployé. Un seul destinataire, aucun journal partagé ni
// transport de secours : un résultat inconnu ne doit jamais être réexpédié.
import { composerEmailRappel } from '../../functions/_shared/email-rappel-accident.js'

const adresseValide = valeur => typeof valeur === 'string' && valeur.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valeur)

export async function envoyerEmailPrive({ email, demarche, echeance, appUrl, apiKey, mailFrom, mailFromName }, fetcher = fetch) {
  const modele = composerEmailRappel({ demarche, echeance, appUrl })
  if (!adresseValide(email) || !adresseValide(mailFrom) || !modele || typeof apiKey !== 'string' || !apiKey.trim()
      || typeof mailFromName !== 'string' || !mailFromName.trim() || /[\r\n]/.test(mailFromName)) {
    return { httpStatus: 400, acceptes: 0, echecs: 1 }
  }
  const response = await fetcher('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'api-key': apiKey },
    body: JSON.stringify({
      sender: { email: mailFrom, name: mailFromName },
      to: [{ email }], subject: modele.sujet, htmlContent: modele.html, textContent: modele.texte,
    }),
    signal: AbortSignal.timeout(15000),
  })
  // Aucun corps ni identifiant du fournisseur n'est journalisé par ce module.
  // 2xx sans preuve d'acceptation, 408, 429 et 5xx restent incertains.
  if (response.ok) {
    let data
    try { data = await response.json() } catch { return { httpStatus: response.status } }
    if (typeof data?.messageId !== 'string' || !data.messageId.trim()) return { httpStatus: response.status }
    return { httpStatus: response.status, acceptes: 1, echecs: 0 }
  }
  if (response.status === 408 || response.status === 429 || response.status >= 500) return { httpStatus: response.status }
  return { httpStatus: response.status, acceptes: 0, echecs: 1 }
}
