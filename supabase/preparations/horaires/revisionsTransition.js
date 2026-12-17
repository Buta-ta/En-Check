// Contrôles préparatoires uniquement : aucune RPC n'est ouverte par ce module.
// Un résultat concordant ne prouve ni l'appariement ni la fraîcheur après le
// second instantané. Le client réel doit encore garantir le périmètre, la
// monotonie de la génération et la synchronisation de tous les appareils.

import { revisionValide } from './revisionUtils.js'
import { jourEntreeTransition } from './jourTravailTransition.js'
export { revisionValide } from './revisionUtils.js'

function memeRevision(a, b) {
  return !!a && !!b && a.type === b.type && a.id === b.id
}

function dateValide(jour) {
  if (typeof jour !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(jour)) return false
  const t = Date.parse(`${jour}T00:00:00Z`)
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === jour
}

function identifiant(v) { return typeof v === 'string' && v.trim().length > 0 }

function lectureValide(x) {
  const h = x?.lecture?.horaire, p = x?.lecture?.parametres
  return identifiant(x?.enterpriseId) && identifiant(x?.employeeId) && dateValide(x?.jour) &&
    x?.lecture !== null && typeof x?.lecture === 'object' && !Array.isArray(x.lecture) &&
    x.lecture.systeme === 'versionne' && ['connu', 'repos'].includes(h?.etat) &&
    p?.etat === 'connu' && revisionValide(h.revision, h.source) && revisionValide(p.revision, p.source)
}

// Deux instantanés de la file pris autour des lectures et de la RPC. La
// génération est fournie par le gestionnaire réel de file ; elle doit changer
// à chaque mutation, même si la file redevient vide avant la deuxième lecture.
function fileValide(x) {
  return x?.enLigne === true && x.etat === 'synchronise' && x.enAttente === 0 &&
    identifiant(x.instance) && Number.isSafeInteger(x.generation) && x.generation >= 0
}

/**
 * Compare deux lectures de planning et une réponse de pause de session.
 * Les lectures doivent provenir du même salarié / entreprise autorisés et la
 * réponse de pause doit porter le périmètre renvoyé par la RPC de session.
 * Le client doit garantir l'origine de la réponse : cette comparaison ne la
 * rend pas authentique. Toute donnée manquante est inconnue ; aucun retour à
 * l'horaire courant ni à la date civile.
 * « revisions_concordantes » concerne seulement les révisions au moment des
 * lectures, jamais une validation de session ni une preuve d'absence de course.
 */
export function verifierConcordanceSession(donnees) {
  const { avant, apres, pause, fileAvant, fileApres } = donnees && typeof donnees === 'object' ? donnees : {}
  if (!fileValide(fileAvant) || !fileValide(fileApres) ||
      fileAvant.instance !== fileApres.instance || fileAvant.generation !== fileApres.generation) {
    return { etat: 'inconnu', raison: 'synchronisation' }
  }
  if (!lectureValide(avant) || !lectureValide(apres)) return { etat: 'inconnu', raison: 'lecture_non_verifiee' }
  if (avant.enterpriseId !== apres.enterpriseId || avant.employeeId !== apres.employeeId || avant.jour !== apres.jour) {
    return { etat: 'inconnu', raison: 'perimetre_ou_jour' }
  }
  if (!pause || pause.ok !== true || pause.systeme !== 'versionne' || pause.jour !== avant.jour ||
      !['prevue', 'sans_pause', 'repos'].includes(pause.etat) || pause.trouvee !== (pause.etat === 'prevue')) {
    return { etat: 'inconnu', raison: 'pause_indisponible' }
  }
  // Ces identifiants doivent être renvoyés par la RPC après contrôle du
  // jeton et du périmètre, jamais ajoutés par l'appelant à une réponse nue.
  if (pause.enterprise_id !== avant.enterpriseId || pause.employee_id !== avant.employeeId) {
    return { etat: 'inconnu', raison: 'perimetre_pause' }
  }
  // Recalculer le jour de l'entrée réelle à partir de chaque lecture bornée,
  // et non d'une date civile ou d'un jour fourni seulement par l'appelant.
  // La période doit inclure la veille ET le jour civil de l'entrée.
  if (!identifiant(avant.fuseau) || avant.fuseau !== apres.fuseau || !pause.entree) {
    return { etat: 'inconnu', raison: 'jour_non_verifie' }
  }
  const jourAvant = jourEntreeTransition({ instant: pause.entree, fuseau: avant.fuseau, lecture: avant.periode })
  const jourApres = jourEntreeTransition({ instant: pause.entree, fuseau: apres.fuseau, lecture: apres.periode })
  if (jourAvant.etat !== 'connu' || jourApres.etat !== 'connu' ||
      jourAvant.jour !== avant.jour || jourApres.jour !== avant.jour || jourAvant.jour !== pause.jour) {
    return { etat: 'inconnu', raison: 'jour_non_verifie' }
  }
  const joursParametres = Object.keys(jourAvant.revisionsParametres)
  if (joursParametres.length !== 2 || Object.keys(jourApres.revisionsParametres).length !== 2 ||
      joursParametres.some(j => !memeRevision(jourAvant.revisionsParametres[j], jourApres.revisionsParametres[j])) ||
      !memeRevision(jourAvant.revisionHoraire, avant.lecture.horaire.revision) ||
      !memeRevision(jourApres.revisionHoraire, apres.lecture.horaire.revision) ||
      !memeRevision(jourAvant.revisionsParametres[avant.jour], avant.lecture.parametres.revision) ||
      !memeRevision(jourApres.revisionsParametres[apres.jour], apres.lecture.parametres.revision)) {
    return { etat: 'inconnu', raison: 'revision_differente' }
  }
  if (!memeRevision(avant.lecture.horaire.revision, apres.lecture.horaire.revision) ||
      !memeRevision(avant.lecture.parametres.revision, apres.lecture.parametres.revision) ||
      !memeRevision(avant.lecture.horaire.revision, pause.revision_horaire) ||
      !memeRevision(avant.lecture.parametres.revision, pause.revision_parametres)) {
    return { etat: 'inconnu', raison: 'revision_differente' }
  }
  // Ce résultat n'embarque pas la pause : l'appelant doit conserver et valider
  // sa réponse selon le contrat métier avant toute utilisation.
  return { etat: 'revisions_concordantes', session: 'non_verifiee' }
}
