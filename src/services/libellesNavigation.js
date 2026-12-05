// ═══════════════════════════════════════════════════════════════════════════
//  LES NOMS D'ONGLETS, PAR ENTREPRISE — un mot qu'on peut changer
//
//  Sa demande du 28/11 : « je veux la possibilité de pouvoir renommer le nom
//  d'un onglet dans le sidebar, par exemple renommer "employés" en
//  "collaborateurs" si un client veut le faire ».
//
//  CE QUE CE MODULE TIENT, ET QUE LA BARRE NE DOIT PAS RÉIMPLÉMENTER
//
//    · la CLÉ d'un onglet est son CHEMIN (`/employes`), pas son libellé.
//      On renomme un mot ; l'adresse ne bouge pas. Un signet, un lien déjà
//      envoyé et un retour de navigateur continuent de marcher ;
//    · un libellé absent = le nom d'origine du produit. On ne stocke pas de
//      « valeur par défaut » en base : un défaut figé en base serait un
//      défaut périmé au premier changement de vocabulaire du produit ;
//    · le nom d'origine est TOUJOURS lisible et proposé : renommer est un
//      acte, revenir en arrière doit être aussi simple que l'acte ;
//    · une écriture qui échoue ne laisse JAMAIS la barre croire au succès :
//      l'appelant relit, et le repli rend le nom d'origine.
//
//  ⚠️ LA BASE EST LA SOURCE DE VÉRITÉ, PAS LE STOCKAGE LOCAL.
//  Un libellé est une décision d'ENTREPRISE : il doit suivre d'un poste à
//  l'autre, d'un administrateur à l'autre. Le garder seulement dans le
//  navigateur donnerait deux barres différentes pour deux personnes de la
//  même entreprise — et le client croirait le renommage perdu.
// ═══════════════════════════════════════════════════════════════════════════

import { supabase } from '../lib/supabase'

/** La longueur admise, la même qu'en base (contrainte `encheck_libelles_nav_libelle`). */
export const LONGUEUR_MAX_LIBELLE = 24

/** Vrai si le libellé est vide une fois rogné : c'est un retour au nom d'origine. */
export function estEffacement(libelle) {
  return !String(libelle ?? '').trim()
}

/**
 * Nettoie un libellé saisi. Rend `null` s'il ne reste rien (effacement),
 * sinon le texte rogné.
 *
 * ⚠️ On n'écrit pas dans la base un texte qui sera refusé à l'arrivée par la
 * contrainte : une erreur SQL au visage de l'utilisateur est un mauvais
 * message. On mesure ici, on refuse ici, on explique ici.
 */
export function normaliserLibelle(libelle) {
  const texte = String(libelle ?? '').replace(/\s+/g, ' ').trim()
  if (!texte) return null
  return texte.slice(0, LONGUEUR_MAX_LIBELLE)
}

/** Le motif de refus, en français, ou `''` si tout va bien. */
export function motifRefus(libelle) {
  const brut = String(libelle ?? '').trim()
  if (!brut) return ''
  if (brut.length > LONGUEUR_MAX_LIBELLE) {
    return `Le nom dépasse ${LONGUEUR_MAX_LIBELLE} caractères : il serait tronqué dans la barre.`
  }
  return ''
}

/**
 * Les noms personnalisés d'une entreprise : `{ '/employes': 'Collaborateurs' }`.
 * Rend toujours un objet — `{}` quand rien n'est renommé, jamais `null`, pour
 * que la barre n'ait qu'un seul cas à traiter.
 */
export async function chargerLibellesNavigation(entrepriseId) {
  if (!entrepriseId) return {}
  try {
    const { data, error } = await supabase.rpc('encheck_libelles_navigation_lire', {
      p_entreprise: entrepriseId,
    })
    if (error) return {}
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
    //  On ne fait pas confiance au contenu : un libellé vide ou d'un autre
    //  type retomberait sur un onglet sans nom.
    const propre = {}
    for (const [cle, valeur] of Object.entries(data)) {
      if (typeof valeur === 'string' && valeur.trim()) propre[cle] = valeur.trim()
    }
    return propre
  } catch {
    //  Une lecture ratée ne doit pas empêcher d'afficher la barre : les noms
    //  d'origine sont un repli parfaitement utilisable.
    return {}
  }
}

/**
 * Applique les noms personnalisés aux rubriques de `sectionsNavAdmin`.
 *
 * Ne modifie ni l'ordre, ni les chemins, ni les icônes, ni la visibilité :
 * SEUL le mot change. C'est ce qui garantit qu'un renommage ne peut pas
 * casser la navigation — il ne touche à rien d'autre.
 */
export function appliquerLibelles(sections = [], libelles = {}) {
  if (!libelles || !Object.keys(libelles).length) return sections
  return (sections || []).map((section) => ({
    ...section,
    items: (section.items || []).map((item) => {
      const remplace = item?.path ? libelles[item.path] : null
      if (!remplace) return item
      return {
        ...item,
        /*  Le nom d'origine reste ACCROCHÉ à l'entrée renommée : c'est lui
            que l'écran de réglages propose pour revenir en arrière, et lui
            que l'infobulle montre si le mot personnalisé est tronqué. */
        libelleOrigine: item.libelleOrigine || item.label,
        label: remplace,
      }
    }),
  }))
}

/**
 * Toutes les entrées renommables, à plat : `[{ cle, label, origine }]`.
 * Sert à l'écran de réglages — une seule source, donc une seule liste.
 * Les entrées sans chemin (une action, un séparateur) ne se renomment pas :
 * ce ne sont pas des onglets.
 */
export function entreesRenommables(sections = []) {
  const vues = new Set()
  const liste = []
  for (const section of sections || []) {
    for (const item of section.items || []) {
      if (!item?.path || item.show === false) continue
      if (vues.has(item.path)) continue
      vues.add(item.path)
      liste.push({
        cle: item.path,
        label: item.label,
        origine: item.libelleOrigine || item.label,
        rubrique: section.label,
      })
    }
  }
  return liste
}

/**
 * Les mêmes entrées, GROUPÉES sous leur rubrique.
 *
 * ⚠️ Pourquoi grouper plutôt que répéter la rubrique sur chaque ligne :
 * la rubrique « Rapports » contient un onglet qui s'appelle AUSSI
 * « Rapports ». En liste plate, les deux se ressemblent, et on ne sait plus
 * laquelle est renommable — c'est exactement ce qu'un test a révélé. En
 * groupant, le nom de rubrique devient un TITRE (du contexte), et les lignes
 * en dessous sont les seules cibles possibles.
 *
 * Et une rubrique sans onglet renommable n'apparaît pas du tout : une
 * section vide dans un écran de réglages est un bruit.
 */
export function groupesRenommables(sections = []) {
  const groupes = []
  for (const section of sections || []) {
    const onglets = []
    const vus = new Set()
    for (const item of section.items || []) {
      if (!item?.path || item.show === false || vus.has(item.path)) continue
      vus.add(item.path)
      onglets.push({
        cle: item.path,
        label: item.label,
        origine: item.libelleOrigine || item.label,
      })
    }
    if (onglets.length) groupes.push({ id: section.id, rubrique: section.label, onglets })
  }
  return groupes
}

/**
 * Renomme (ou efface, si le libellé est vide) un onglet d'une entreprise.
 *
 * Rend `{ ok, libelle, origine }`. Une écriture refusée LÈVE : l'appelant
 * doit pouvoir dire à l'écran que rien n'a changé, plutôt que d'afficher un
 * succès que la base n'a pas enregistré.
 */
export async function renommerOnglet(entrepriseId, cle, libelle) {
  if (!entrepriseId) throw new Error('Aucune entreprise sélectionnée.')
  if (!cle) throw new Error('Aucun onglet sélectionné.')

  const refus = motifRefus(libelle)
  if (refus) throw new Error(refus)

  const texte = normaliserLibelle(libelle)

  const { data, error } = await supabase.rpc('encheck_libelle_navigation_ecrire', {
    p_entreprise: entrepriseId,
    p_cle: cle,
    p_libelle: texte,
  })
  if (error) throw new Error(traduireErreur(error))
  return {
    ok: Boolean(data?.ok),
    libelle: texte || '',
    //  `origine` = vrai quand on est revenu au nom du produit.
    origine: texte === null,
  }
}

/**
 * Les messages de la base, en français. Le SQL parle juste, mais il parle
 * avec des mots de SQL ; l'écran doit parler à un administrateur.
 */
function traduireErreur(error) {
  const brut = String(error?.message || '')
  if (/trop long/i.test(brut)) return `Le nom dépasse ${LONGUEUR_MAX_LIBELLE} caractères.`
  if (/acces refuse/i.test(brut)) return 'Vous n’avez pas accès à cette entreprise.'
  if (/Cle de navigation invalide/i.test(brut)) {
    return 'Cet onglet ne peut pas être renommé : son adresse est inconnue.'
  }
  if (/Session administrateur requise/i.test(brut)) {
    return 'Votre session a expiré : reconnectez-vous pour renommer.'
  }
  return 'Le nom n’a pas pu être enregistré. Réessayez.'
}
