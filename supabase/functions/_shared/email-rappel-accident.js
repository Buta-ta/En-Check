// Modèle HTML d'e-mail : seules les données validées ci-dessous sont insérées.
const ORGANISMES = { cnss: 'CNSS', inspection: 'inspection du travail', les_deux: 'CNSS et inspection du travail' }
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

export function composerEmailRappel({ demarche, echeance, appUrl }) {
  if (!Object.hasOwn(ORGANISMES, demarche) || typeof echeance !== 'string' || !/(Z|[+-]\d\d:\d\d)$/.test(echeance)) return null
  const date = new Date(echeance)
  if (!Number.isFinite(date.getTime())) return null
  let lien
  try { const u = new URL(appUrl); if (u.protocol !== 'https:') return null; lien = `${u.origin}/accidents-travail` } catch { return null }
  const quand = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Porto-Novo', dateStyle: 'long', timeStyle: 'short' }).format(date)
  const organisme = ORGANISMES[demarche]
  const texte = `En-Check — Rappel personnel\n\nPensez à votre démarche auprès de la ${organisme}.\nDate du rappel : ${quand} (heure du Bénin).\nAucun dépôt n’a été effectué automatiquement.\n\nOuvrir En-Check : ${lien}\n\nConsultez vos réglages de notifications dans En-Check.`
  const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:24px 12px;background:#efe7db;color:#2d1b12;font-family:Arial,sans-serif">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:580px;margin:0 auto;background:#faf4ea;border:3px solid #2d1b12"><tr><td style="padding:28px 22px">
<p style="text-align:center;margin:0 0 20px;font-size:24px;font-weight:800;color:#2d1b12">En-Check</p>
<p style="text-align:center;margin:0 0 12px;color:#9a4b30;font-size:12px;font-weight:bold;letter-spacing:2px">RAPPEL PERSONNEL</p>
<h1 style="text-align:center;margin:0 0 14px;font-size:30px;line-height:1.15;color:#2d1b12">Pensez à votre démarche</h1>
<p style="text-align:center;font-size:16px;line-height:1.5;color:#8f482f">Votre rappel concerne la ${escape(organisme)}.</p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:3px double #2d1b12;background:#fff9ef"><tr><td style="padding:20px">
<p style="margin:0 0 12px;font-size:14px;color:#71452f">Date du rappel · heure du Bénin</p><p style="margin:0 0 18px;font-size:20px;font-weight:bold">${escape(quand)}</p>
<p style="margin:0;padding:14px 0;border-top:1px solid #a57960;font-size:16px;font-weight:bold">${escape(organisme)}</p>
<p style="margin:0;padding-top:14px;border-top:1px solid #a57960;font-size:14px;line-height:1.5">Aucun dépôt n’a été effectué automatiquement.</p>
</td></tr></table>
<p style="text-align:center;margin:22px 0"><a href="${escape(lien)}" style="display:block;background:#a85f40;border:3px double #2d1b12;padding:14px;color:#fff9ef;text-decoration:none;font-size:18px;font-weight:bold">Ouvrir En-Check</a></p>
<p style="text-align:center;margin:20px 0 0;font-size:12px;line-height:1.5;color:#71452f">Consultez vos réglages de notifications dans En-Check.</p>
</td></tr></table></body></html>`
  return { sujet: '[En-Check] Rappel personnel', html, texte }
}
