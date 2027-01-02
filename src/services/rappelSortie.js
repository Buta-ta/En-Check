// Rappel à l'administrateur quand une sortie estimée n'est toujours pas enregistrée.
//
// Le rappel part à l'administrateur seul (push et e-mail), jamais au salarié.
// L'administrateur contacte le salarié puis saisit l'heure confirmée par le flux
// de correction existant. Ce module ne décide que du moment et du contenu.

import { formaterHeureMinutes } from './estimationSortie'

export const DELAI_RAPPEL_MINUTES = 20
const ROLES_DESTINATAIRES = Object.freeze(['admin', 'super_admin'])

/** Initiales pour le repli quand la photo manque : « Aïcha Kone » → « AK ». */
export function initiales(prenom, nom) {
  const a = String(prenom || '').trim().charAt(0)
  const b = String(nom || '').trim().charAt(0)
  return `${a}${b}`.toUpperCase() || '?'
}

/**
 * Le rappel est dû si : la proposition existe, aucune sortie réelle n'est enregistrée,
 * l'heure de fin de plage + délai est passée, et il n'a pas déjà été envoyé ce jour-là.
 */
export function rappelDu({ proposition, sortieReelle = false, maintenantMinutes, dejaEnvoye = false, delaiMinutes = DELAI_RAPPEL_MINUTES }) {
  if (!proposition || proposition.kind !== 'proposition') return false
  if (sortieReelle || dejaEnvoye) return false
  return maintenantMinutes >= proposition.plage.fin + delaiMinutes
}

/** Seuls les administrateurs reçoivent le rappel. */
export function choisirDestinataires(admins = []) {
  return admins.filter(a => ROLES_DESTINATAIRES.includes(a?.role))
}

function echapper(texte) {
  return String(texte ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

/**
 * Contenu du push et de l'e-mail. Le nom et l'URL de photo sont des données utilisateur :
 * le HTML est échappé, et l'URL de photo n'est retenue que si elle est en https.
 */
export function composerRappel({ prenom, nom, photoUrl = null, proposition, dateLibelle, lienPointage }) {
  const personne = `${prenom || ''} ${(nom || '').charAt(0)}.`.trim()
  const debut = formaterHeureMinutes(proposition.plage.debut)
  const fin = formaterHeureMinutes(proposition.plage.fin)
  const corps = `${personne} n’a pas de sortie enregistrée depuis ${fin}. Plage estimée : ${debut} à ${fin}.`
  const sujet = `Sortie à confirmer : ${personne}`
  const photo = typeof photoUrl === 'string' && /^https:\/\//.test(photoUrl) ? photoUrl : null
  const avatar = photo ? { type: 'photo', src: photo } : { type: 'initiales', texte: initiales(prenom, nom) }
  const lien = typeof lienPointage === 'string' && /^https:\/\//.test(lienPointage) ? lienPointage : null

  return {
    push: { titre: 'Sortie à confirmer', corps, avatar, lien },
    email: {
      sujet,
      texteBrut: `${corps}\nDate : ${dateLibelle || ''}\nConfirmez l’heure auprès du salarié, puis saisissez-la dans En-Check.${lien ? `\n${lien}` : ''}\nMessage réservé à l’administrateur.`,
      html: `<p>${echapper(corps)}</p><p>Date : ${echapper(dateLibelle || '')}</p><p>Confirmez l’heure auprès du salarié, puis saisissez-la dans En-Check.</p>${lien ? `<p><a href="${echapper(lien)}">Voir la journée</a></p>` : ''}<p><small>Message réservé à l’administrateur.</small></p>`,
    },
  }
}
