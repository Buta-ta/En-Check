import { paletteCourriel as p } from './jetons-courriel.js'

export function echapperCourriel(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

// Tableaux et styles inline : dégradation lisible si le client ne charge pas les styles.
export function feuilleCourriel({ etiquette, titre, contenu }) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:${p.sable};color:${p.encre};font-family:'IBM Plex Sans',Arial,sans-serif">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:${p.surface};border:2px solid ${p.encre};box-shadow:3px 3px 0 ${p.encre}">
<tr><td style="padding:24px 24px 0"><p style="margin:0;font-size:14px;line-height:20px;font-weight:700;letter-spacing:1px">EN-CHECK <span style="font-weight:400;color:${p.douce}"> / ${echapperCourriel(etiquette)}</span></p>
<h1 style="display:inline-block;margin:16px 0 0;padding:0 0 8px;border-bottom:4px double ${p.encre};font-size:20px;line-height:28px">${echapperCourriel(titre)}</h1></td></tr>
<tr><td style="padding:24px;font-size:14px;line-height:22px">${contenu}</td></tr>
<tr><td style="padding:16px 24px;border-top:2px solid ${p.encre};font-size:11px;line-height:17px;color:${p.douce}">Message automatique · En-Check</td></tr>
</table></td></tr></table></body></html>`
}

export function courrielConfirmation(lien) {
  const url = echapperCourriel(lien)
  return feuilleCourriel({ etiquette: 'ADRESSE PERSONNELLE', titre: 'Confirmez votre adresse', contenu: `
<p style="margin:0 0 16px">Bonjour,</p>
<p style="margin:0 0 16px">Pour recevoir le résumé quotidien, confirmez votre adresse personnelle. Connectez-vous d’abord à votre compte employé, puis ouvrez le lien dans le même navigateur.</p>
<p style="margin:0 0 20px"><a href="${url}" style="display:inline-block;padding:12px 16px;background:${p.encre};border:2px solid ${p.encre};color:${p.surface};font-size:14px;font-weight:700;text-decoration:none">CONFIRMER MON ADRESSE</a></p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:${p.surface2};border-left:4px double ${p.encre}"><tr><td style="padding:12px 16px;font-size:14px;line-height:22px"><strong>À savoir</strong><br>Ce lien expire dans 30 minutes et ne peut servir qu’une fois. Si vous n’avez pas demandé cette vérification, ignorez ce message.</td></tr></table>` })
}

export function courrielResume(jour, resume) {
  const lignes = [
    ['Pointages', `${resume.pointages}`],
    ['Congés', `${resume.conges} demande(s), ${resume.congesTraites} décision(s)`],
    ['Horaires', `${resume.horaires} demande(s), ${resume.horairesTraites} décision(s)`],
    ['Corrections de pointage', `${resume.corrections} demande(s), ${resume.correctionsTraitees} décision(s)`],
  ]
  const aucuneActivite = ['pointages', 'conges', 'congesTraites', 'horaires', 'horairesTraites', 'corrections', 'correctionsTraitees'].every((cle) => resume[cle] === 0)
  const rows = lignes.map(([titre, valeur]) => `<tr><td style="padding:12px 8px;border-bottom:1px solid ${p.encre};font-weight:700">${echapperCourriel(titre)}</td><td style="padding:12px 8px;border-bottom:1px solid ${p.encre}">${echapperCourriel(valeur)}</td></tr>`).join('')
  return feuilleCourriel({ etiquette: 'ACTIVITÉ QUOTIDIENNE', titre: `Résumé du ${jour}`, contenu: `<p style="margin:0 0 16px">Activité de 18 h la veille à 18 h aujourd’hui, à l’heure de votre entreprise.</p>${aucuneActivite ? '<p>Aucune activité enregistrée sur cette période.</p>' : ''}<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-top:2px solid ${p.encre};font-size:14px;line-height:22px">${rows}</table><p style="margin:16px 0 0">Consultez En-Check pour les détails.</p>` })
}
