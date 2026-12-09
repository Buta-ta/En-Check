// ═══════════════════════════════════════════════════════════════════════════
// 🏢 LE GROUPE — lire, créer, rattacher
//
// Ce module ne fait que TRADUIRE les trois fonctions SQL en appels lisibles.
// La logique qui compte est en base, et elle y est pour une raison : les
// refus doivent tenir même si un client décide un jour d'appeler autrement.
//
//   · encheck_groupes_accessibles() → ce que je vois, et ce que je pourrai
//     consolider (administre_tout) ;
//   · encheck_groupe_creer()        → un groupe VIDE ;
//   · encheck_groupe_synthese()     → les chiffres par société ;
//   · encheck_groupe_rattacher()    → un lien, et ses refus.
//
// ⚠️ CE QUI N'EST PAS ICI, ET NE DOIT PAS Y VENIR
//   Aucune conversion de devise, aucun total « groupe » calculé côté client.
//   Si les sociétés n'ont pas la même devise, la base rend NULL et l'écran
//   affiche les totaux PAR DEVISE. Additionner deux monnaies différentes en
//   JavaScript donnerait un chiffre faux que personne ne pourrait vérifier.
// ═══════════════════════════════════════════════════════════════════════════

import { db } from '../lib/db'

function erreurGroupe(error) {
  //  ⚠️ Une fonction absente (migration non appliquée) doit se dire, pas se
  //     confondre avec « aucun groupe » : l'écran afficherait une page vide
  //     en laissant croire qu'il n'y a rien à voir.
  if (error?.code === 'PGRST202' || /does not exist/i.test(error?.message || '')) {
    return new Error(
      'Les fonctions de groupe ne sont pas installées sur cette base. '
      + 'Appliquez la migration « groupe_ecriture », puis rechargez.',
    )
  }
  return new Error(error?.message || 'Opération de groupe impossible')
}

/** Les groupes que l'appelant peut voir, avec leur droit de synthèse. */
export async function listerGroupes() {
  const { data, error } = await db().rpc('encheck_groupes_accessibles')
  if (error) throw erreurGroupe(error)
  return (data || []).map(g => ({
    id: g.groupe_id,
    nom: g.nom,
    deviseConsolidation: g.devise_consolidation,
    paysRattachement: g.pays_rattachement,
    societes: Number(g.societes || 0),
    //  ⚠️ `administreTout` décide si l'écran peut PROPOSER la synthèse.
    //     Le proposer sans ce droit produirait un refus après le clic.
    administreTout: Boolean(g.administre_tout),
    //  NULL = plusieurs devises : on ne consolide pas en un seul chiffre.
    deviseUnique: g.devise_unique || null,
  }))
}

/** Crée un groupe VIDE. Rend son identifiant. */
export async function creerGroupe(nom, { devise = null, pays = null } = {}) {
  const { data, error } = await db().rpc('encheck_groupe_creer', {
    p_nom: nom,
    p_devise: devise || null,
    p_pays: pays || null,
  })
  if (error) throw erreurGroupe(error)
  return data
}

/** Rattache (ou détache) UNE société. Rend le message de la base, en français. */
export async function rattacherSociete(groupeId, entrepriseId, rattacher = true) {
  const { data, error } = await db().rpc('encheck_groupe_rattacher', {
    p_groupe: groupeId,
    p_entreprise: entrepriseId,
    p_rattacher: rattacher,
  })
  if (error) throw erreurGroupe(error)
  return data
}

/** Les chiffres par société. La base REFUSE si l'on n'administre pas toutes
 *  les sociétés — une synthèse partielle aurait l'air complète. */
export async function syntheseGroupe(groupeId) {
  const { data, error } = await db().rpc('encheck_groupe_synthese', { p_groupe: groupeId })
  if (error) throw erreurGroupe(error)
  return (data || []).map(l => ({
    entrepriseId: l.entreprise_id,
    entreprise: l.entreprise,
    pays: l.pays,
    devise: l.devise,
    effectif: Number(l.effectif || 0),
    masseSalarialeBrute: Number(l.masse_salariale_brute || 0),
    cotisationsSalariales: Number(l.cotisations_salariales || 0),
    cotisationsPatronales: Number(l.cotisations_patronales || 0),
    coutEmployeur: Number(l.cout_employeur || 0),
  }))
}

/**
 * Les totaux du groupe, **par devise**, jamais mélangés.
 *
 * ⚠️ Rend toujours un tableau, même d'un seul élément. Un total unique
 *    n'existe que si toutes les sociétés partagent la devise ; sinon il y a
 *    un total par devise, et c'est la vérité.
 */
export function totauxParDevise(lignes = []) {
  const parDevise = new Map()
  for (const l of lignes) {
    const dev = l.devise || '—'
    const t = parDevise.get(dev) || {
      devise: dev,
      societes: 0,
      effectif: 0,
      masseSalarialeBrute: 0,
      cotisationsSalariales: 0,
      cotisationsPatronales: 0,
      coutEmployeur: 0,
    }
    t.societes += 1
    t.effectif += l.effectif || 0
    t.masseSalarialeBrute += l.masseSalarialeBrute || 0
    t.cotisationsSalariales += l.cotisationsSalariales || 0
    t.cotisationsPatronales += l.cotisationsPatronales || 0
    t.coutEmployeur += l.coutEmployeur || 0
    parDevise.set(dev, t)
  }
  return [...parDevise.values()].sort((a, b) => a.devise.localeCompare(b.devise))
}
