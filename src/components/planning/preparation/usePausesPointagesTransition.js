// Lecture réservée à la prévisualisation interne ; aucun repli silencieux.
import { useEffect, useState } from 'react'
import { chargerPausesPointagesTransition } from './pointagesTransition'
import { grouperPersonnesTransition } from './useLecturesTransitionPlanning'

export function usePausesPointagesTransition({ client, personnes, debut, fin, actif, generation }) {
  const [lecture, setLecture] = useState(null)
  const [perimetre, setPerimetre] = useState(null)
  let cle = null, invalide = false
  if (actif) {
    try { cle = JSON.stringify({ groupes: grouperPersonnesTransition(personnes), debut, fin }) }
    catch { invalide = true }
  }
  if (!perimetre || perimetre.cle !== cle || perimetre.client !== client || perimetre.generation !== generation || perimetre.invalide !== invalide) {
    setPerimetre({ cle, client, generation, invalide })
    if (lecture !== null) setLecture(null)
  }
  useEffect(() => {
    if (!actif || invalide || !cle || !client) return undefined
    let courant = true
    const { groupes, debut: d, fin: f } = JSON.parse(cle)
    const membres = groupes.flatMap(g => g.employeeIds.map(id => ({ id, enterprise_id: g.enterpriseId })))
    chargerPausesPointagesTransition(client, { personnes: membres, debut: d, fin: f }).then(pauses => {
      if (courant) setLecture({ cle, client, generation, etat: 'disponible', pauses })
    }).catch(() => { if (courant) setLecture({ cle, client, generation, etat: 'erreur', pauses: null }) })
    return () => { courant = false }
  }, [actif, cle, invalide, client, generation])
  if (!actif) return { etat: 'desactive', pauses: null }
  if (invalide || !client) return { etat: 'erreur', pauses: null }
  if (!lecture || lecture.cle !== cle || lecture.client !== client || lecture.generation !== generation) return { etat: 'chargement', pauses: null }
  return { etat: lecture.etat, pauses: lecture.pauses }
}
