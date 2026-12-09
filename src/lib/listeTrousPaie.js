/**
 * LES TROIS TROUS DE PAIE — et le chemin pour les combler
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE MODULE EXISTE
 * -------------------------
 * Le plan de fermeture des trous (`docs/PLAN-FERMETURE-TROUS-PAIE-BENIN.md`)
 * a rangé les trous en trois familles. Deux d'entre eux sont de type B :
 * **la valeur dépend de l'entreprise, pas de la loi**. Personne en dehors
 * d'elle ne peut la fournir :
 *
 *   1. le **numéro CNPS** du salarié — sur sa carte ou la notification
 *      d'affiliation ;
 *   2. le **type de contrat** — sur le contrat signé ;
 *   3. le **taux de risques professionnels** — sur la notification
 *      d'affiliation CNSS de l'employeur.
 *
 * ⚠️ CE QUE CE MODULE NE FAIT PAS
 *
 *    Il n'écrit RIEN. Pas une ligne, pas une valeur par défaut. C'est
 *    l'entreprise qui remplit. Le produit, lui, doit rendre la saisie
 *    POSSIBLE : un trou qu'on signale sans dire où le combler n'aide personne.
 *
 *    C'est la correction demandée le 07/12 : « c'est l'entreprise de
 *    remplir, pas toi ». D'où un module qui ne contient que du TEXTE et des
 *    CHEMINS — donc testable sans base, sans réseau, sans écrire.
 *
 * ⚠️ CE QU'IL NE FAUT PAS CONFONDRE
 *
 *    - Le taux de risques n'est PAS un choix (CNSS l'attribue selon
 *      l'activité, entre 1 % et 4 %). On ne le range donc jamais parmi les
 *      réglages que l'entreprise « décide ».
 *    - `0` n'est pas un taux renseigné : une entreprise paie toujours au
 *      moins 1 %, et la base elle-même interdit 0 hors NULL
 *      (`payroll_settings_risques_chk`).
 *    - Un salarié sans identifiant ne devient pas un lien : fabriquer
 *      `/employes/undefined` serait une fausse piste.
 */

import { MESSAGE_RISQUES_MANQUANT } from './simulateurPaie'

/**
 * La route de la fiche d'un salarié (`Employee360`, définie dans `App.jsx`).
 *
 * ⚠️ `?completer=1` n'est pas décoratif : la page 360 LIT la fiche, elle ne
 *    l'édite pas. Sans ce paramètre, « Compléter » déposerait l'utilisateur
 *    devant une fiche en lecture et il devrait retrouver lui-même le bouton
 *    « Modifier » — c'est-à-dire refaire le chemin qu'on lui promet.
 */
export const ROUTE_FICHE_SALARIE = (id) => `/employes/${id}?completer=1`

/** L'écran et l'onglet du taux de risques (volet Fiscalité → Simulation). */
export const ROUTE_TAUX_RISQUES = '/paie?onglet=simulation'

/**
 * Les trois messages. Chacun nomme le DOCUMENT d'où vient la valeur : c'est
 * la seule information qui permette à l'entreprise de la trouver.
 */
export const MESSAGE_SANS_CNPS =
  'Numéro CNPS manquant : il figure sur la carte de sécurité sociale du '
  + 'salarié ou sur la notification d’affiliation de l’employeur.'

export const MESSAGE_SANS_CONTRAT =
  'Type de contrat manquant : il figure sur le contrat signé (CDI, CDD, '
  + 'stage, intérim, apprentissage).'

// ⚠️ Une seule source pour ce texte : celle que le simulateur affiche déjà.
//    Deux copies d'un même avertissement finissent toujours par diverger, et
//    c'est la plus ancienne que l'utilisateur lit encore.
export const MESSAGE_SANS_TAUX_RISQUES = MESSAGE_RISQUES_MANQUANT
/** Le nom attendu par le plan de fermeture des trous (même texte). */
export const MESSAGE_TAUX_RISQUES_MANQUANT = MESSAGE_RISQUES_MANQUANT

/** Les champs, nommés exactement comme dans la fiche salarié. */
export const CHAMP_CNPS = 'N° CNPS / Sécurité sociale'
export const CHAMP_CONTRAT = 'Type de contrat'

const vide = (v) => v === null || v === undefined || String(v).trim() === ''

/** Le nom affiché d'un salarié : « NOM Prénom », jamais « undefined ». */
function nommer(salarie) {
  const complet = `${salarie?.last_name || ''} ${salarie?.first_name || ''}`.trim()
  return complet || salarie?.matricule || 'Salarié sans nom'
}

function trou(cle, salarie, champ, message, gravite = 'a_saisir') {
  const id = salarie?.id ? String(salarie.id) : null
  return {
    cle,
    gravite,
    // Ce que l'écran affiche pour désigner la personne (ou l'entreprise).
    salarie: salarie ? (salarie.matricule || nommer(salarie)) : null,
    salarieId: id,
    // Le nom lisible reste disponible même quand le matricule sert d'étiquette.
    nom: salarie ? nommer(salarie) : null,
    // Où saisir, en clair (le libellé du champ).
    ou: champ,
    // Où saisir, en machine (route de l'application).
    chemin: id ? ROUTE_FICHE_SALARIE(id) : null,
    message,
  }
}

/**
 * Les réglages, ramenés à la seule question qui compte : le taux est-il
 * renseigné ? `PayrollService` fusionne les défauts de l'application avec la
 * ligne `payroll_settings` ; ce module-ci n'a pas à connaître cette
 * fusion — il ne pose qu'une question, et une seule.
 */
export const reglagesPourTrous = (reglages) => ({
  taux_risques_professionnels: reglages?.taux_risques_professionnels ?? null,
})

/**
 * Les trous portés par les FICHES SALARIÉS.
 *
 * @param {Array<object>} salaries  Lignes `employees` (au moins id, nom,
 *   matricule, cnps_number, contract_type).
 * @returns {Array<object>} un trou par couple (salarié, champ vide).
 */
export function trousDesSalaries(salaries = []) {
  const trous = []
  for (const s of salaries || []) {
    if (!s) continue
    if (vide(s.cnps_number)) {
      trous.push(trou('sans_cnps', s, CHAMP_CNPS, MESSAGE_SANS_CNPS))
    }
    if (vide(s.contract_type)) {
      trous.push(trou('sans_contrat', s, CHAMP_CONTRAT, MESSAGE_SANS_CONTRAT))
    }
  }
  return trous
}

/**
 * Les trous portés par l'ENTREPRISE — aujourd'hui le seul taux de risques.
 *
 * ⚠️ Un seul trou, quel que soit l'effectif : le taux est attaché au numéro
 *    employeur, pas aux personnes. Le compter par salarié donnerait un
 *    chiffre alarmant et faux.
 *
 * @param {object|null} reglages  La ligne `payroll_settings` (ou `null`).
 */
export function trousDeLEntreprise(reglages) {
  const brut = reglages?.taux_risques_professionnels
  const renseigne = brut !== null && brut !== undefined && Number(brut) > 0
  if (renseigne) return []
  return [{
    cle: 'sans_taux_risques',
    gravite: 'a_saisir',
    salarie: null,
    salarieId: undefined,
    nom: null,
    ou: 'Taux de risques professionnels',
    chemin: ROUTE_TAUX_RISQUES,
    message: MESSAGE_SANS_TAUX_RISQUES,
  }]
}

/**
 * Le résumé chiffré.
 * `salariesConcernes` compte des PERSONNES, pas des trous : un salarié qui
 * n'a ni numéro ni contrat reste une personne.
 */
export function resumeDesTrous(trous = []) {
  const r = {
    sans_cnps: 0,
    sans_contrat: 0,
    sans_taux_risques: 0,
    total: 0,
    salariesConcernes: 0,
  }
  const personnes = new Set()
  for (const t of trous || []) {
    if (!t) continue
    if (t.cle in r) r[t.cle] += 1
    r.total += 1
    if (t.salarieId) personnes.add(t.salarieId)
  }
  r.salariesConcernes = personnes.size
  return r
}

/** La phrase chiffrée, pour un bandeau. */
export function phraseDeTrous(resume) {
  const r = resume || resumeDesTrous([])
  if (!r.total) return 'Rien à signaler : les trois données de paie sont renseignées.'
  const morceaux = []
  if (r.sans_cnps) morceaux.push(`${r.sans_cnps} salarié(s) sans numéro CNPS`)
  if (r.sans_contrat) morceaux.push(`${r.sans_contrat} salarié(s) sans contrat`)
  if (r.sans_taux_risques) morceaux.push('le taux de risques professionnels de l’entreprise')
  return `${morceaux.join(' · ')}.`
}

export default {
  trousDesSalaries,
  trousDeLEntreprise,
  resumeDesTrous,
  phraseDeTrous,
}
