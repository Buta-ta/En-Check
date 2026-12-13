// ═══════════════════════════════════════════════════════════════════════════
// L'ARBRE, EN UN SEUL ENDROIT.
//
//   « L'arbre par les personnes. Le département comme cadre. »
//     1. un seul responsable par personne → `employees.manager_employee_id`
//     2. le département ne crée aucun trait : il fait les COLONNES
//     3. le responsable de département est un rôle, pas une case
//     4. le niveau, c'est la PROFONDEUR
//
// Pourquoi ce fichier existe : la vue et le panneau de rattachement doivent
// répondre la même chose à « qui est mon chef ? », « qui sont mes pairs ? » et
// « qui est sous moi ? ». Deux implémentations divergeraient au premier
// changement de règle — et l'écran montrerait une chose, le panneau une autre.
//
// ⚠️ Garde-fou des anciennes données : une boucle (`A → B → A`) reste possible
// en base malgré le trigger (données reprises, désactivation, course). Toute
// marche est donc bornée par un ensemble `seen`, comme dans la vue d'origine.
// ═══════════════════════════════════════════════════════════════════════════

export const nomComplet = (personne) =>
  [personne?.first_name, personne?.last_name].filter(Boolean).join(' ') || 'Sans nom'

export const initialesDe = (personne) =>
  `${personne?.first_name?.[0] || ''}${personne?.last_name?.[0] || ''}`.toUpperCase()

/**
 * Même règle que `public.encheck_department_key` en base : minuscules, accents
 * retirés, espaces réduits. La duplication est assumée — elle est testée des
 * deux côtés, et une divergence casserait l'affichage, pas la donnée.
 */
export const cleDepartement = (valeur) => String(valeur ?? '')
  .trim()
  .toLocaleLowerCase('fr')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\s+/g, ' ')

/**
 * Le tri d'un même niveau : d'abord l'ordre choisi à la main, puis le nom.
 * Une personne sans ordre passe après celles qui en ont un — sans quoi un
 * nouvel arrivant se glisserait devant un ordre déjà réglé.
 */
export function comparerPersonnes(a, b) {
  const ordreA = Number.isFinite(a?.org_sort_order) ? a.org_sort_order : Number.POSITIVE_INFINITY
  const ordreB = Number.isFinite(b?.org_sort_order) ? b.org_sort_order : Number.POSITIVE_INFINITY
  if (ordreA !== ordreB) return ordreA - ordreB
  return nomComplet(a).localeCompare(nomComplet(b), 'fr')
    || String(a?.id).localeCompare(String(b?.id))
}

/**
 * L'index de l'entreprise : par identifiant, par chef, et la liste ordonnée.
 * `managers` applique les modifications optimistes (le select vient de changer,
 * la base répond plus tard : le dessin ne doit pas clignoter).
 */
export function construireIndex(personnes = []) {
  const parId = new Map()
  personnes.forEach((personne) => parId.set(personne.id, personne))

  const parChef = new Map()
  personnes.forEach((personne) => {
    const chef = personne.manager_employee_id
    if (!chef || !parId.has(chef) || chef === personne.id) return
    parChef.set(chef, [...(parChef.get(chef) || []), personne])
  })
  parChef.forEach((liste, chef) => parChef.set(chef, liste.slice().sort(comparerPersonnes)))

  return { parId, parChef, personnes }
}

/** Le chef direct, ou `null` s'il est absent (ou soi-même : une boucle courte). */
export function chefDe(index, personne) {
  const chefId = personne?.manager_employee_id
  if (!chefId || chefId === personne?.id) return null
  return index.parId.get(chefId) || null
}

/**
 * La chaîne des responsables, du plus haut au plus proche. Sert au « chemin ».
 * Une personne dont le chef est introuvable est une racine : le dessin ne la
 * perd pas parce qu'une fiche a été supprimée entre deux rechargements.
 */
export function cheminHierarchique(index, personne) {
  const chaine = []
  const vus = new Set([personne?.id])
  let courant = chefDe(index, personne)
  while (courant && !vus.has(courant.id)) {
    vus.add(courant.id)
    chaine.unshift(courant)
    courant = chefDe(index, courant)
  }
  return chaine
}

/** 0 = racine. Le niveau n'est stocké nulle part : il se lit ici. */
export function profondeurDe(index, personne) {
  return cheminHierarchique(index, personne).length
}

/** Tous les subordonnés, à tous les étages — `descendantsDe`. */
export function descendantsDe(index, personne) {
  const resultat = []
  const vus = new Set([personne?.id])
  const file = [...(index.parChef.get(personne?.id) || [])]
  while (file.length) {
    const courant = file.shift()
    if (vus.has(courant.id)) continue
    vus.add(courant.id)
    resultat.push(courant)
    file.push(...(index.parChef.get(courant.id) || []))
  }
  return resultat
}

/**
 * « Mes pairs » = même chef. Deux racines sont donc pairs : elles partagent le
 * même chef absent. C'est la lecture qui rend service (« qui est mon égal ? »),
 * pas une égalité de numéro de niveau.
 */
export function pairsDe(index, personne) {
  const chefId = personne?.manager_employee_id || null
  if (chefId) {
    return (index.parChef.get(chefId) || []).filter((autre) => autre.id !== personne?.id)
  }
  return index.personnes.filter((autre) =>
    autre.id !== personne?.id && !chefDe(index, autre))
}

/**
 * Choisir X comme chef de Y crée-t-il une boucle ? On marche depuis X vers le
 * haut : si l'on croise Y, c'est que Y est déjà au-dessus de X.
 */
export function creeraitUneBoucle(index, personneId, chefId) {
  if (!chefId || chefId === personneId) return true
  const vus = new Set([personneId])
  let courant = index.parId.get(chefId)
  while (courant) {
    if (vus.has(courant.id)) return true
    vus.add(courant.id)
    courant = chefDe(index, courant)
  }
  return false
}

/**
 * L'arbre d'affichage — LE DÉPARTEMENT FAIT LA COLONNE.
 *
 *   Chaque personne est rangée dans SA colonne (son `department`), et à
 *   l'intérieur de la colonne, la hiérarchie se lit de haut en bas. Une
 *   personne dont le chef est dans un autre département est une ENTRÉE de sa
 *   colonne, et sa carte rappelle « rattaché à X ».
 *
 *   ⚠️ Pourquoi pas « une colonne par racine » (la première version) : dans une
 *   vraie entreprise, tout le monde pend au même directeur. Une seule racine
 *   donne une seule colonne, et le cadre ne sert plus à rien — constaté par le
 *   test du 12/12/2026, qui ne voyait qu'une colonne « Direction ».
 *
 *   `grouperParDepartement: false` rend un seul arbre, sans colonnes : c'est ce
 *   que le panneau de rattachement affiche pour montrer la chaîne réelle.
 */
export function construireArbre(personnes, { grouperParDepartement = true, index: indexFourni = null } = {}) {
  const index = indexFourni || construireIndex(personnes)
  const construireSection = (cle, titre, membres) => {
    const ids = new Set(membres.map((personne) => personne.id))
    const parChef = new Map()
    membres.forEach((personne) => {
      const chef = personne.manager_employee_id
      if (!chef || !ids.has(chef) || chef === personne.id) return
      parChef.set(chef, [...(parChef.get(chef) || []), personne])
    })
    parChef.forEach((liste, chef) => parChef.set(chef, liste.slice().sort(comparerPersonnes)))
    const entrees = membres
      .filter((personne) => !personne.manager_employee_id || !ids.has(personne.manager_employee_id) || personne.manager_employee_id === personne.id)
      .sort(comparerPersonnes)

    const vus = new Set()
    const noeud = (personne) => {
      vus.add(personne.id)
      const enfants = (parChef.get(personne.id) || []).filter((enfant) => !vus.has(enfant.id))
      //  ⚠️ On ne marque PAS les enfants ici : `noeud` est appelé depuis
      //  `map()` avant que chacun ne creuse sa branche. Les marquer d'avance
      //  les faisait disparaître — leur propre appel les trouvait « déjà vus ».
      //  Constaté par le test du 12/12 : les deux rattachés de la directrice
      //  n'apparaissaient nulle part.
      const construit = {
        personne,
        profondeur: profondeurDe(index, personne),
        //  Le chef existe, mais ailleurs : la carte le dit au lieu de laisser
        //  croire que la personne est à la racine de la maison.
        rattacheAilleurs: Boolean(personne.manager_employee_id) && !ids.has(personne.manager_employee_id),
        //  Le nombre de gens vraiment rattachés à cette personne, tous
        //  départements confondus : c'est lui qu'affiche la carte, sinon un
        //  chef dont l'équipe est ailleurs annoncerait « sans subordonné ».
        enfants: enfants.map(noeud),
      }
      construit.nbEnfants = (index.parChef.get(personne.id) || []).length
      return construit
    }
    const noeuds = entrees.map(noeud)
    //  Garde-fou : un cycle sans entrée ne doit pas disparaître de l'écran.
    //  ⚠️ On revérifie `vus` DANS la boucle. Un `filter` puis `forEach` fige la
    //  liste avant la descente : `A → B → A` produisait alors trois cartes,
    //  B ayant été poussée comme enfant de A PUIS comme entrée. Constaté par le
    //  test du 12/12/2026.
    membres
      .slice()
      .sort(comparerPersonnes)
      .forEach((personne) => {
        if (vus.has(personne.id)) return
        noeuds.push(noeud(personne))
      })
    return { cle, titre, noeuds }
  }

  if (!grouperParDepartement) {
    const section = construireSection('', '', personnes)
    return { index, arbre: section.noeuds, sections: [], sansDepartement: section }
  }

  const groupes = new Map()
  personnes.forEach((personne) => {
    const cle = cleDepartement(personne.department)
    if (!groupes.has(cle)) groupes.set(cle, { cle, titre: String(personne.department || '').trim(), membres: [] })
    groupes.get(cle).membres.push(personne)
  })

  const sections = []
  let sansDepartement = { cle: '', titre: '', noeuds: [] }
  ;[...groupes.values()]
    .sort((a, b) => {
      if (!a.titre) return 1
      if (!b.titre) return -1
      return a.titre.localeCompare(b.titre, 'fr')
    })
    .forEach((groupe) => {
      const section = construireSection(groupe.cle, groupe.titre, groupe.membres)
      if (!groupe.titre) { sansDepartement = section; return }
      if (section.noeuds.length) sections.push(section)
    })

  return { index, arbre: sections.flatMap((section) => section.noeuds), sections, sansDepartement }
}

/**
 * Le niveau tel qu'on le dit à l'écran. « Niveau 3 » ne veut rien dire pour un
 * gérant de pharmacie ; « Directeur », « Responsable », « Équipe » se lisent.
 * Au-delà de trois étages on reste sobre : la profondeur exacte a peu d'intérêt.
 */
export function libelleNiveau(profondeur) {
  if (profondeur <= 0) return 'Direction'
  if (profondeur === 1) return 'Responsable'
  if (profondeur === 2) return 'Chef d’équipe'
  return `Niveau ${profondeur + 1}`
}
