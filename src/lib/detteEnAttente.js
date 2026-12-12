// src/lib/detteEnAttente.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔴 ROUND 198 — LA DETTE MUETTE, ET CE QU'ELLE COÛTE
// ═══════════════════════════════════════════════════════════════════════════
//
// LE DÉFAUT, ET IL A ÉTÉ TROUVÉ EN LISANT, PAS EN IMAGINANT.
//
//   Avant ce round, quand aucun taux d'heures complémentaires n'était fixé :
//
//     · `ligneBulletinHeuresComplementaires` rendait `null` → le bulletin du
//       salarié ne portait AUCUNE trace des heures travaillées ;
//     · `etatDeCloture` ne regardait que les semaines à cheval → un bulletin
//       pouvait afficher « aucune semaine ne déborde : ce bulletin est
//       définitif » alors que des heures étaient dues et non payées.
//
//   Le salarié ne voyait rien. L'inspection ne voyait rien. La dette existait
//   quand même — et le seul document qui aurait dû la prouver disait le
//   contraire.
//
//   ⚠️ C'est plus grave que d'inventer un taux. Un taux inventé laisse une
//      trace qu'on peut contester en la relisant. Une dette muette ne laisse
//      rien : la contester demanderait de prouver qu'elle a existé.
//
// ───────────────────────────────────────────────────────────────────────────
// CE QUE CE MODULE NE FAIT PAS
// ───────────────────────────────────────────────────────────────────────────
//
//   ⚠️ Il ne fixe AUCUN taux, et il ne calcule AUCUN montant. Une dette en
//      attente n'a pas de montant par définition — c'est ce qui la distingue
//      d'une ligne payée. Il lui donne des HEURES, un LIBELLÉ et un MOTIF.
//
//   ⚠️ Il ne remplace pas `ligneBulletinHeuresComplementaires`. Il ne prend
//      le relais QUE dans le cas où celle-ci refuse de produire une ligne.
//      Une heure payée reste une heure payée : on n'ajoute jamais une ligne
//      en attente à côté d'une ligne versée pour les mêmes heures.
//
// ───────────────────────────────────────────────────────────────────────────
// POURQUOI PAS UNE LIGNE À ZÉRO FRANC
// ───────────────────────────────────────────────────────────────────────────
//
//   « Heures complémentaires — 0 F » se lit « on a regardé et conclu zéro ».
//   C'est faux deux fois : on n'a pas conclu, et zéro n'est pas le montant.
//
//   La ligne en attente porte donc :
//     · des HEURES (7 h) — la seule chose qui soit certaine ;
//     · le mot « à déterminer » — la seule chose qui soit vraie du montant ;
//     · un code dédié (`heures_complementaires_en_attente`) — pour qu'un
//       contrôleur ne la confonde jamais avec une ligne payée à taux nul.
// ═══════════════════════════════════════════════════════════════════════════

import { RAISONS_HC } from './valorisationHeuresComplementaires'

/** Le code de la ligne. ⚠️ Il ne doit JAMAIS être celui d'une ligne payée. */
export const CODE_LIGNE_ATTENTE = 'heures_complementaires_en_attente'

/** Les seules raisons qui laissent une dette ouverte. */
const RAISONS_OUVERTES = Object.freeze([
  RAISONS_HC.AUCUN_TAUX,
  RAISONS_HC.TAUX_A_VERIFIER,
  RAISONS_HC.TAUX_HORAIRE_INCONNU,
])

/**
 * Ces heures sont-elles dues mais non chiffrées ?
 *
 * @param {object|null} valorisation  le retour de `valoriserHeuresComplementaires`
 *        ou de `valoriserSemaineParSemaine`
 * @returns {boolean}
 */
export function detteEnAttente(valorisation) {
  if (!valorisation) return false
  //  ⚠️ Un montant versé, même partiel, ne crée pas de dette sur les heures
  //     qu'il couvre. `heuresNonVersees` porte exactement celles qui restent.
  const heuresOuvertes = Number(valorisation.heuresNonVersees ?? 0)
  if (heuresOuvertes > 0) return true
  if (valorisation.payable === true) return false
  return Number(valorisation.heures ?? 0) > 0
}

/**
 * Les heures qui restent à valoriser, quel que soit le chemin de calcul.
 *
 * ⚠️ DEUX FORMES, ET C'EST LA BASE QUI LES IMPOSE : le calcul par semaine
 *    expose `heuresNonVersees`, le calcul global expose `heures` avec
 *    `payable: false`. Fondre les deux sans le dire ferait compter deux fois
 *    les heures d'un calcul partiel.
 */
export function heuresEnAttente(valorisation) {
  if (!valorisation) return 0
  const ouvertes = Number(valorisation.heuresNonVersees ?? 0)
  if (ouvertes > 0) return arrondi(ouvertes)
  if (valorisation.payable === true) return 0
  const total = Number(valorisation.heures ?? 0)
  return Number.isFinite(total) && total > 0 ? arrondi(total) : 0
}

const arrondi = (v) => Math.round(Number(v) * 100) / 100

/**
 * Le motif lisible : pourquoi ces heures ne sont pas payées, maintenant.
 *
 * ⚠️ ON NE DIT PAS « ERREUR » NI « EN PAUSE ». On dit lequel des trois cas
 *    c'est, parce qu'ils ne se réparent pas au même endroit : pas de taux →
 *    l'employeur doit en fixer un ; taux douteux → il faut relire le texte ;
 *    taux horaire inconnu → c'est la fiche du salarié qui est incomplète.
 */
export function motifDeLAttente(valorisation) {
  const raison = valorisation?.raison
  if (raison === RAISONS_HC.TAUX_A_VERIFIER) {
    return 'Le taux enregistré ne peut pas être appliqué en l’état : le texte qui '
      + 'le fonde doit être relu. Ces heures restent dues.'
  }
  if (raison === RAISONS_HC.TAUX_HORAIRE_INCONNU) {
    return 'Le taux horaire du salarié n’est pas renseigné : le montant ne peut pas '
      + 'être calculé. Ces heures restent dues.'
  }
  if (raison === RAISONS_HC.AUCUN_TAUX) {
    return 'Aucun taux de majoration n’est fixé pour ces heures. La loi béninoise '
      + 'renvoie ce taux à un arrêté et, à défaut, à la convention de branche ou à '
      + 'une décision de l’employeur : aucune n’est enregistrée. Ces heures restent dues.'
  }
  return 'Ces heures ne sont pas encore valorisées : leur montant reste à établir. '
    + 'Elles restent dues.'
}

/**
 * La ligne « en attente » du bulletin du salarié.
 *
 * @param {object} options
 * @param {object|null} options.valorisation
 * @param {string} [options.devise]
 * @returns {object|null} une ligne de bulletin, ou null s'il n'y a pas de dette
 */
export function ligneAttenteHeuresComplementaires({ valorisation = null, devise = 'XOF' } = {}) {
  const heures = heuresEnAttente(valorisation)
  if (!(heures > 0)) return null

  return {
    code: CODE_LIGNE_ATTENTE,
    /*  ⚠️ LE LIBELLÉ DIT TROIS CHOSES : le nombre d'heures, que le montant
        reste à fixer, et que la ligne n'est pas une retenue. Un bulletin se
        lit vite ; la première ligne doit suffire. */
    label:
      `Heures complémentaires en attente de taux — ${heures} h — montant à déterminer`,
    /*  ⚠️ ZÉRO, ET SURTOUT PAS `null`. Un `null` dans un total de paie se
        propage en NaN et fait tomber tout le bulletin : le salarié ne serait
        alors payé de rien, pour une ligne qui devait seulement signaler. */
    amount: 0,
    hours: heures,
    rate: null,
    /*  ⚠️ `pending: true` EST LE DRAPEAU QUE LISENT LA CLÔTURE ET LES ÉCRANS.
        Il dit « cette ligne existe, elle ne paie rien, et le bulletin ne peut
        pas se dire définitif tant qu'elle est là ». */
    pending: true,
    devise,
    motif: motifDeLAttente(valorisation),
    source: 'encheck',
    source_taux: null,
  }
}

/**
 * Ce que la paie peut ajouter au bulletin : la ligne, et le drapeau qui
 * empêche la clôture de se dire définitive.
 *
 * @returns {{lignes: Array, aUneDette: boolean, heuresEnAttente: number}}
 */
export function lignesAttenteHeuresComplementaires({ valorisation = null, devise = 'XOF' } = {}) {
  const ligne = ligneAttenteHeuresComplementaires({ valorisation, devise })
  return {
    lignes: ligne ? [ligne] : [],
    aUneDette: Boolean(ligne),
    heuresEnAttente: ligne ? ligne.hours : 0,
  }
}

export default {
  CODE_LIGNE_ATTENTE,
  detteEnAttente,
  heuresEnAttente,
  motifDeLAttente,
  ligneAttenteHeuresComplementaires,
  lignesAttenteHeuresComplementaires,
}
