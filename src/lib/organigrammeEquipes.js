// Liens d'équipe dérivés des relations déjà présentes dans EnCheck.
// Une équipe n'est rattachée à une autre que si le responsable direct de son
// chef est lui-même chef d'une seule équipe active. Aucun parent n'est créé.
export function construireArbreEquipes(equipes = []) {
  const noeuds = (Array.isArray(equipes) ? equipes : []).map((equipe) => ({
    ...equipe,
    parentEquipeId: null,
    enfants: [],
    lienHierarchique: { type: 'sans-responsable-direct', equipesCandidates: [] },
  }))
  const parId = new Map(noeuds.map((equipe) => [equipe.id, equipe]))
  const parResponsable = new Map()

  noeuds.forEach((equipe) => {
    const responsableId = equipe.leader_employee_id || equipe.leader?.id
    if (!responsableId) return
    parResponsable.set(responsableId, [...(parResponsable.get(responsableId) || []), equipe])
  })

  // Chaque équipe a au plus un parent candidat. On garde d'abord ces liens
  // provisoires afin de détecter les boucles éventuelles des données anciennes.
  const parentsCandidats = new Map()
  noeuds.forEach((equipe) => {
    const responsableId = equipe.leader_employee_id || equipe.leader?.id
    if (!responsableId) {
      equipe.lienHierarchique = { type: 'sans-responsable', equipesCandidates: [] }
      return
    }

    const responsable = equipe.leader
    if (!responsable || responsable.id !== responsableId) {
      equipe.lienHierarchique = { type: 'responsable-indisponible', equipesCandidates: [] }
      return
    }

    const managerId = responsable.manager_employee_id || null
    if (!managerId) {
      equipe.lienHierarchique = { type: 'sans-responsable-direct', equipesCandidates: [] }
      return
    }

    const candidates = (parResponsable.get(managerId) || [])
      .filter((candidate) => candidate.id !== equipe.id)
    if (candidates.length === 1) {
      parentsCandidats.set(equipe.id, candidates[0].id)
      equipe.lienHierarchique = { type: 'liee', equipesCandidates: [] }
    } else if (candidates.length > 1) {
      equipe.lienHierarchique = {
        type: 'ambigue',
        equipesCandidates: candidates.map((candidate) => candidate.id),
      }
    } else {
      equipe.lienHierarchique = { type: 'sans-equipe-superieure', equipesCandidates: [] }
    }
  })

  // Les triggers EnCheck empêchent normalement ces boucles. Si de vieilles
  // données en contiennent une, on n'en choisit pas silencieusement un morceau.
  const etats = new Map()
  const pile = []
  const noeudsEnBoucle = new Set()
  const visiter = (id) => {
    const etat = etats.get(id) || 0
    if (etat === 2) return
    if (etat === 1) {
      const debut = pile.lastIndexOf(id)
      pile.slice(debut).forEach((identifiant) => noeudsEnBoucle.add(identifiant))
      return
    }

    etats.set(id, 1)
    pile.push(id)
    const parentId = parentsCandidats.get(id)
    if (parentId) visiter(parentId)
    pile.pop()
    etats.set(id, 2)
  }
  noeuds.forEach((equipe) => visiter(equipe.id))

  noeuds.forEach((equipe) => {
    if (noeudsEnBoucle.has(equipe.id)) {
      equipe.lienHierarchique = { type: 'boucle-ecartee', equipesCandidates: [] }
      return
    }

    const parentId = parentsCandidats.get(equipe.id)
    const parent = parentId ? parId.get(parentId) : null
    if (parent) {
      // Une équipe cyclique reste une racine lisible ; un enfant qui lui
      // rapporte directement peut encore y être rangé sans prolonger la boucle.
      equipe.parentEquipeId = parent.id
      parent.enfants.push(equipe)
    }
  })

  const trier = (liste) => {
    liste.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'))
    liste.forEach((equipe) => trier(equipe.enfants))
  }
  const racines = noeuds.filter((equipe) => !equipe.parentEquipeId)
  trier(racines)

  return {
    racines,
    total: noeuds.length,
    liens: noeuds.filter((equipe) => Boolean(equipe.parentEquipeId)).length,
    ambigues: noeuds.filter((equipe) => equipe.lienHierarchique.type === 'ambigue').length,
  }
}
