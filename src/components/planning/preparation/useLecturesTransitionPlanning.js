// Lecture montée uniquement dans le mode de recette interne de Planning.
// Elle ne crée ni n'active de bascule et ne livre jamais de grille de secours.
import { useCallback, useEffect, useState } from 'react'
import { chargerTransitionsGrille } from '../../../../supabase/preparations/horaires/semainesVersions'

export function grouperPersonnesTransition(personnes) {
  if (!Array.isArray(personnes)) throw new Error('Planning indisponible')
  const parEntreprise = new Map(), ids = new Set()
  for (const p of personnes) {
    if (typeof p?.id !== 'string' || !p.id.trim() || typeof p.enterprise_id !== 'string' || !p.enterprise_id.trim() || ids.has(p.id)) throw new Error('Planning indisponible')
    ids.add(p.id)
    if (!parEntreprise.has(p.enterprise_id)) parEntreprise.set(p.enterprise_id, [])
    parEntreprise.get(p.enterprise_id).push(p.id)
  }
  return [...parEntreprise].sort(([a], [b]) => a.localeCompare(b)).flatMap(([enterpriseId, list]) => {
    list.sort()
    const groupes = []
    for (let i = 0; i < list.length; i += 100) groupes.push({ enterpriseId, employeeIds: list.slice(i, i + 100) })
    return groupes
  })
}

function periodeValide(debut, fin) {
  const date = d => {
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return NaN
    const ms = Date.parse(`${d}T00:00:00Z`)
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === d ? ms : NaN
  }
  const a = date(debut), b = date(fin)
  return Number.isFinite(a) && Number.isFinite(b) && b >= a && b - a <= 61 * 86400000
}

export function useLecturesTransitionPlanning({ client, personnes, debut, fin, actif = false }) {
  const [lecture, setLecture] = useState(null)
  const [revision, setRevision] = useState(0)
  const actualiser = useCallback(() => setRevision(r => r + 1), [])
  const [perimetre, setPerimetre] = useState(null)
  let cle = null, invalide = false
  if (actif) {
    try {
      if (!periodeValide(debut, fin)) throw new Error('Période indisponible')
      cle = JSON.stringify({ groupes: grouperPersonnesTransition(personnes), debut, fin, revision })
    } catch { invalide = true }
  }
  // Ne pas réafficher un résultat mis en cache lors d'un trajet A → B → A
  // ou après fermeture/réouverture : des décisions ont pu changer entre-temps.
  if (!perimetre || perimetre.cle !== cle || perimetre.client !== client || perimetre.actif !== actif || perimetre.invalide !== invalide) {
    setPerimetre({ cle, client, actif, invalide })
    if (lecture !== null) setLecture(null)
  }
  useEffect(() => {
    if (!actif || invalide || !cle || !client) return undefined
    let courant = true
    const { groupes, debut: debutLecture, fin: finLecture } = JSON.parse(cle)
    Promise.all(groupes.map(groupe => chargerTransitionsGrille(client, { ...groupe, debut: debutLecture, fin: finLecture }))).then(resultats => {
      if (!courant) return
      const personnesLues = Object.assign(Object.create(null), ...resultats)
      setLecture({ cle, client, etat: 'disponible', personnes: personnesLues })
    }).catch(() => { if (courant) setLecture({ cle, client, etat: 'erreur', personnes: null }) })
    return () => { courant = false }
  }, [actif, cle, invalide, client])
  if (!actif) return { etat: 'desactive', personnes: null, actualiser }
  if (invalide || !client) return { etat: 'erreur', personnes: null, actualiser }
  if (!lecture || lecture.cle !== cle || lecture.client !== client) return { etat: 'chargement', personnes: null, actualiser }
  return { etat: lecture.etat, personnes: lecture.personnes, actualiser }
}
