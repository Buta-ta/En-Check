// src/lib/echeancesContrat.js
// ═══════════════════════════════════════════════════════════════════════════
// ⏰ ROUGE 6 — LES ÉCHÉANCES QUI PASSENT SANS BRUIT
// ═══════════════════════════════════════════════════════════════════════════
//
// POURQUOI CE MODULE
//   Un CDD qui arrive à son terme est une décision à PRENDRE : renouveler,
//   requalifier en CDI, ou laisser finir. Un essai qui finit est une décision
//   à PRENDRE aussi : confirmer, ou rompre avant qu'il ne soit trop tard.
//   Aucune des deux n'apparaissait nulle part. `echeanceCDD` existait depuis
//   R1 et aucune page ne l'appelait.
//
// ⚠️ CE MODULE CALCULE DES JOURS, PAS DES SANCTIONS.
//    Il ne dit jamais « vous êtes en faute ». Il dit « le terme tombe dans
//    N jours » — c'est le fait, et c'est ce qui permet de décider.
//
// ⚠️ UNE ÉCHÉANCE INCONNUE N'EST PAS UNE ÉCHÉANCE LOINTAINE.
//    Un CDD sans date de fin ne rend PAS « rien à signaler » : il rend un
//    défaut de donnée. Confondre les deux, c'est laisser un CDD sans terme
//    dormir indéfiniment — et `controlerContrat` le signale déjà comme un
//    manque (art. 12 : un CDD suppose un terme).
// ═══════════════════════════════════════════════════════════════════════════

import { echeanceCDD } from './contratTravail'

/** Les types qui, par nature, portent un terme. */
const TYPES_A_TERME = new Set(['CDD', 'Stage', 'Interim', 'Intérim'])

/** À partir de combien de jours on considère l'échéance comme proche. */
export const SEUIL_PROCHE_JOURS = 30

/**
 * Toutes les échéances d'un contrat, chacune avec son état.
 *
 * @param {object} options
 * @param {string} [options.contract_type]
 * @param {string} [options.contract_end_date]
 * @param {number} [options.essai_jours]
 * @param {string} [options.hire_date]          début de l'essai
 * @param {string} [options.aujourdhui]         injectable pour les tests
 * @returns {{echeances: Array, aSignaler: boolean}}
 */
export function echeancesDuContrat({
  contract_type = null,
  contract_end_date = null,
  essai_jours = null,
  hire_date = null,
  aujourdhui = null,
} = {}) {
  const echeances = []
  const type = contract_type ? String(contract_type) : null

  //  ── 1. Le terme du contrat ─────────────────────────────────────────────
  if (type && TYPES_A_TERME.has(type)) {
    if (!contract_end_date) {
      /*  ⚠️ LE DÉFAUT DE DONNÉE, ET PAS LE SILENCE.
          Un CDD sans terme est irrégulier (loi 2017-05, art. 12) et
          introuvable pour une alerte : il n'a pas d'échéance à surveiller.
          On le dit comme une échéance « inconnue », pas comme une absence. */
      echeances.push({
        genre: 'terme',
        libelle: 'Fin de contrat',
        etat: 'inconnue',
        joursRestants: null,
        jour: null,
        texte:
          `Ce ${type} n’a pas de date de fin enregistrée : il ne peut pas être `
          + 'surveillé. Un contrat à terme doit en porter une (loi 2017-05, '
          + 'art. 12).',
        article: 'loi 2017-05, art. 12',
      })
    } else {
      const e = echeanceCDD({ contract_end_date, aujourdhui })
      if (e) echeances.push(echeanceVersLigne(e, `Fin du ${type}`))
    }
  }

  //  ── 2. La fin de l'essai ───────────────────────────────────────────────
  const jours = Number(essai_jours)
  if (Number.isFinite(jours) && jours > 0) {
    if (!hire_date) {
      echeances.push({
        genre: 'essai',
        libelle: 'Fin d’essai',
        etat: 'inconnue',
        joursRestants: null,
        jour: null,
        texte:
          `${jours} jours d’essai sont enregistrés, mais la date d’embauche `
          + 'manque : la fin de l’essai ne peut pas être calculée.',
        article: null,
      })
    } else {
      const fin = ajouterJours(hire_date, jours)
      if (!fin) {
        echeances.push({
          genre: 'essai',
          libelle: 'Fin d’essai',
          etat: 'inconnue',
          joursRestants: null,
          jour: null,
          texte: 'La date d’embauche n’est pas lisible : l’essai n’a pas de fin calculable.',
          article: null,
        })
      } else {
        const reste = joursEntre(aujourdhui || aujourdhuiLocal(), fin)
        echeances.push({
          genre: 'essai',
          libelle: 'Fin d’essai',
          etat: etatDepuisJours(reste),
          joursRestants: reste,
          jour: fin,
          texte: phraseEssai(reste, fin),
          //  ⚠️ La CCT dit la DURÉE de l'essai, pas la conséquence de sa fin.
          //     Citer l'article 9 ici ferait croire qu'il régit la confirmation.
          article: 'CCT 2005, art. 9 (durée)',
        })
      }
    }
  }

  return {
    echeances,
    aSignaler: echeances.length > 0,
  }
}

/* ─── Les outils ─────────────────────────────────────────────────────────── */

const aujourdhuiLocal = () => new Date().toISOString().slice(0, 10)

function echeanceVersLigne(e, libelle) {
  const etat = etatDepuisJours(e.joursRestants)
  return {
    genre: 'terme',
    libelle,
    etat,
    joursRestants: e.joursRestants,
    jour: e.terme,
    texte: e.echu
      ? `Le terme du ${e.terme} est passé depuis ${Math.abs(e.joursRestants)} jour${Math.abs(e.joursRestants) > 1 ? 's' : ''}.`
      : e.proche
        ? `Le terme tombe dans ${e.joursRestants} jour${e.joursRestants > 1 ? 's' : ''}.`
        : `Le terme est fixé au ${e.terme} — ${e.joursRestants} jours.`,
    article: 'loi 2017-05, art. 12',
  }
}

function phraseEssai(reste, fin) {
  if (reste < 0) {
    return `L’essai s’est achevé le ${fin}, il y a ${Math.abs(reste)} jour${Math.abs(reste) > 1 ? 's' : ''}.`
  }
  if (reste <= SEUIL_PROCHE_JOURS) {
    return `L’essai prend fin dans ${reste} jour${reste > 1 ? 's' : ''} (${fin}) : c’est le moment de décider.`
  }
  return `L’essai prend fin le ${fin} — ${reste} jours.`
}

/**
 * 🔴 TROIS ÉTATS, ET LE TROISIÈME COMPTE AUTANT QUE LES DEUX AUTRES.
 *
 *   « passée »   → l'échéance a eu lieu ; il y a peut-être une décision
 *                  qui n'a pas été prise, ou une donnée qui n'a pas été
 *                  mise à jour.
 *   « proche »   → 30 jours ou moins ; c'est maintenant qu'on décide.
 *   « a_venir »  → rien à faire aujourd'hui, mais on sait quand.
 *
 *   Une échéance sans jour (`null`) ne doit JAMAIS tomber dans « a_venir » :
 *   « loin » et « inconnu » ne se ressemblent que de loin.
 */
function etatDepuisJours(reste) {
  if (!Number.isFinite(reste)) return 'inconnue'
  if (reste < 0) return 'passee'
  if (reste <= SEUIL_PROCHE_JOURS) return 'proche'
  return 'a_venir'
}

function ajouterJours(dateStr, jours) {
  const d = new Date(`${String(dateStr).slice(0, 10)}T12:00:00Z`)
  if (!Number.isFinite(d.getTime())) return null
  d.setUTCDate(d.getUTCDate() + jours)
  return d.toISOString().slice(0, 10)
}

function joursEntre(depuis, jusqu) {
  const a = new Date(`${String(depuis).slice(0, 10)}T12:00:00Z`)
  const b = new Date(`${String(jusqu).slice(0, 10)}T12:00:00Z`)
  if (!Number.isFinite(a.getTime()) || !Number.isFinite(b.getTime())) return null
  return Math.round((b.getTime() - a.getTime()) / 86400000)
}
