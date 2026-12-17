// Lecture groupée des cases partagées. Elle ne pilote aucune activation :
// l'appelant doit fournir uniquement les entreprises où l'option est active.
import { useCallback, useEffect, useState } from 'react'
import { lireCasesPlanning } from '../../services/planningCases'

export function grouperPersonnesCases(personnes) {
  if (!Array.isArray(personnes)) throw new Error('Planning indisponible')
  const entreprises = new Map(), ids = new Set()
  for (const personne of personnes) {
    if (typeof personne?.id !== 'string' || !personne.id.trim() || typeof personne.enterprise_id !== 'string' || !personne.enterprise_id.trim() || ids.has(personne.id)) throw new Error('Planning indisponible')
    ids.add(personne.id)
    if (!entreprises.has(personne.enterprise_id)) entreprises.set(personne.enterprise_id, [])
    entreprises.get(personne.enterprise_id).push(personne.id)
  }
  return [...entreprises].sort(([a], [b]) => a.localeCompare(b)).flatMap(([enterpriseId, idsEntreprise]) => {
    idsEntreprise.sort()
    const groupes = []
    for (let i = 0; i < idsEntreprise.length; i += 500) groupes.push({ enterpriseId, employeeIds: idsEntreprise.slice(i, i + 500) })
    return groupes
  })
}

export async function chargerCasesGrille(client, { groupes, debut, fin }) {
  const lectures = await Promise.all(groupes.map(groupe => lireCasesPlanning(client, { ...groupe, debut, fin })))
  const entreprises = Object.create(null)
  for (let i = 0; i < groupes.length; i++) {
    const { enterpriseId } = groupes[i]
    const generales = lectures[i].filter(l => l.employee_id === null)
    let entreprise = entreprises[enterpriseId]
    if (!entreprise) {
      entreprise = entreprises[enterpriseId] = { generales, personnelles: Object.create(null) }
    } else if (JSON.stringify(entreprise.generales) !== JSON.stringify(generales)) {
      // Des lectures de lots ne décrivant pas le même général ne doivent pas
      // être assemblées comme si elles provenaient d'un instant cohérent.
      throw new Error('Planning indisponible')
    }
    for (const ligne of lectures[i]) {
      if (ligne.employee_id === null) continue
      if (!entreprise.personnelles[ligne.employee_id]) entreprise.personnelles[ligne.employee_id] = Object.create(null)
      entreprise.personnelles[ligne.employee_id][ligne.jour] = ligne
    }
  }
  for (const entreprise of Object.values(entreprises)) {
    entreprise.generales = Object.fromEntries(entreprise.generales.map(l => [l.jour, l]))
  }
  return entreprises
}

export function useCasesPlanning({ client, personnes, debut, fin, actif = false }) {
  const [resultat, setResultat] = useState(null)
  const [perimetre, setPerimetre] = useState(null)
  const [revision, setRevision] = useState(0)
  const actualiser = useCallback(() => setRevision(n => n + 1), [])
  let cle = null, invalide = false
  if (actif) {
    try {
      const date = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && Number.isFinite(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d
      if (!client || !date(debut) || !date(fin) || fin < debut || Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${debut}T00:00:00Z`) > 62 * 86400000) throw new Error('Planning indisponible')
      cle = JSON.stringify({ groupes: grouperPersonnesCases(personnes), debut, fin, revision })
    } catch { invalide = true }
  }
  // Invalider aussi lors d'un trajet A → B → A, sans réafficher l'ancien A.
  if (!perimetre || perimetre.cle !== cle || perimetre.client !== client || perimetre.actif !== actif || perimetre.invalide !== invalide) {
    setPerimetre({ cle, client, actif, invalide })
    if (resultat !== null) setResultat(null)
  }
  // Rendre indisponible immédiatement au changement de périmètre, y compris
  // avant que l'effet ait démarré. Jamais les cases d'une autre entreprise.
  useEffect(() => {
    if (!actif || invalide || !cle) return undefined
    let courant = true
    chargerCasesGrille(client, JSON.parse(cle)).then(entreprises => {
      if (courant) setResultat({ cle, client, entreprises, etat: 'disponible' })
    }).catch(() => { if (courant) setResultat({ cle, client, entreprises: null, etat: 'erreur' }) })
    return () => { courant = false }
  }, [actif, invalide, cle, client])
  if (!actif) return { etat: 'desactive', entreprises: null, actualiser }
  if (invalide) return { etat: 'erreur', entreprises: null, actualiser }
  if (!resultat || resultat.cle !== cle || resultat.client !== client) return { etat: 'chargement', entreprises: null, actualiser }
  return { etat: resultat.etat, entreprises: resultat.entreprises, actualiser }
}
