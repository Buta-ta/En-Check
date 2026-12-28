/**
 * MA COUVERTURE AMO — le service du portail employé
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Ce fichier ne lit AUCUNE table. Il appelle une seule fonction SQL,
 * `encheck_ma_couverture_amo()`, qui déduit l'employé de `auth.uid()`.
 *
 * POURQUOI CE N'EST PAS UNE REQUÊTE ORDINAIRE
 * -------------------------------------------
 * Le 24 octobre 2026, la table `employee_amo` a été inspectée : ses deux
 * politiques RLS s'appuient sur `admin_has_access_to_enterprise`. Autrement
 * dit, **seul un administrateur peut lire la couverture d'un salarié**.
 *
 * Or l'AMO est une assurance dont la part salariale est RETENUE SUR LE
 * SALAIRE. Prélever de l'argent à quelqu'un sans qu'il puisse vérifier ce
 * qu'il achète n'est pas acceptable — et c'est intenable en cas de
 * contestation.
 *
 * CE QUE CE SERVICE NE FAIT PAS, VOLONTAIREMENT
 * ---------------------------------------------
 * · Il n'envoie AUCUN identifiant d'employé. La fonction ne prend aucun
 *   paramètre : il n'y a pas d'identifiant à falsifier. Changer l'URL ou
 *   ajouter `?employee_id=` ne donne accès à rien.
 * · Il n'utilise PAS le client administrateur. Il faut la session employé
 *   (`supabaseEmployee`), sans quoi la fonction ne sait pas qui parle.
 * · Il ne calcule AUCUN montant. Les parts viennent déjà calculées de la
 *   base, avec la même règle que le moteur de paie — deux calculs d'une même
 *   retenue finiraient par diverger.
 *
 * ⚠️ TROIS ÉTATS, ET ILS NE SE CONFONDENT PAS
 *    'aucune_couverture'       → l'obligation n'est pas honorée
 *    'montant_non_renseigne'   → la couverture existe, le prix est inconnu
 *    'couvert'                 → les deux parts sont connues
 *    Et un quatrième, à part : pas de session → `null`.
 */

import { supabaseEmployee } from '../lib/supabase'

/** Les trois états, nommés une seule fois. */
export const STATUTS_AMO = Object.freeze({
  AUCUNE: 'aucune_couverture',
  NON_ETABLIE: 'couverture_non_etablie',
  MONTANT_INCONNU: 'montant_non_renseigne',
  COUVERT: 'couvert',
})

/** Libellés lisibles — l'écran n'en invente pas. */
export const LIBELLES_STATUT = Object.freeze({
  [STATUTS_AMO.AUCUNE]: 'Aucune couverture enregistrée',
  [STATUTS_AMO.NON_ETABLIE]: 'Couverture non établie pour ce mois',
  [STATUTS_AMO.MONTANT_INCONNU]: 'Montant non renseigné',
  [STATUTS_AMO.COUVERT]: 'Couvert',
})

/**
 * Lit la couverture AMO du salarié connecté.
 *
 * @returns {Promise<object|null>} L'objet renvoyé par la base, ou `null` s'il
 *   n'y a pas de session employé valide.
 * @throws {Error} si la lecture échoue — on ne renvoie JAMAIS un objet vide
 *   qui laisserait croire à une absence de couverture.
 */
export async function maCouvertureAmo() {
  const { data, error } = await supabaseEmployee.rpc('encheck_ma_couverture_amo')

  if (error) {
    throw new Error(`Couverture AMO illisible : ${error.message}`)
  }

  // La fonction renvoie `null` quand il n'y a pas de session employé.
  // Ce n'est PAS « pas de couverture » : on ne fabrique rien.
  if (data === null || data === undefined) return null

  return normaliserCouverture(data)
}

/**
 * Normalise la réponse de la base.
 *
 * ⚠️ Un statut inconnu n'est jamais présenté comme « couvert ». Un jour, la
 *    fonction SQL pourrait gagner un état de plus ; ce code doit alors le
 *    montrer tel quel plutôt que de le ranger dans une catégorie qui rassure.
 */
export function normaliserCouverture(brut) {
  const statut = brut?.statut ?? null
  const connu = Object.values(STATUTS_AMO).includes(statut)

  return {
    statut,
    statutConnu: connu,
    libelle: LIBELLES_STATUT[statut] || (statut ? `État inconnu : ${statut}` : 'État inconnu'),
    primeAnnuelle: nombreOuNull(brut?.prime_annuelle),
    partEmployeurPct: nombreOuNull(brut?.part_employeur_pct),
    partSalarialeMensuelle: nombreOuNull(brut?.part_salariale_mensuelle),
    partEmployeurMensuelle: nombreOuNull(brut?.part_employeur_mensuelle),
    nbAyantsDroit: nombreOuNull(brut?.nb_ayants_droit),
    organisme: brut?.organisme ?? null,
    dateEffet: brut?.date_effet ?? null,
    explication: brut?.explication ?? null,
    // ⭐ Le seul drapeau dont l'écran a besoin pour choisir sa couleur.
    estCouvert: statut === STATUTS_AMO.COUVERT,
    // ⚠️ L'obligation peut être violée même sans ligne en base.
    obligationNonHonoree: statut === STATUTS_AMO.AUCUNE,
    // ⚠️ Distinct du précédent : la couverture existe, le prix est inconnu.
    prixInconnu: statut === STATUTS_AMO.MONTANT_INCONNU,
    couvertureNonEtablie: statut === STATUTS_AMO.NON_ETABLIE,
  }
}

/** Un nombre, ou null. Jamais `NaN`, jamais `undefined`, jamais 0 par défaut. */
function nombreOuNull(valeur) {
  if (valeur === null || valeur === undefined || valeur === '') return null
  const n = Number(valeur)
  return Number.isFinite(n) ? n : null
}

export default maCouvertureAmo
