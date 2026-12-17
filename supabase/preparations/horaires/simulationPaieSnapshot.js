// Adaptateur privé de recette : ne fait aucun appel distant et ne produit pas
// de bulletin. La source SQL reste privée, et ses sources financières sont
// explicitement absentes. N'accepte jamais un snapshot partiel ou étranger.
import { chargerTransitionsGrille } from './semainesVersions.js'
import { simulerTempsPaieDepuisPhotographie } from './tempsPaieDepuisPhotographie.js'
import { fenetrePointagesTransition } from '../../../src/components/planning/preparation/pointagesTransition.js'

export async function simulerPaieDepuisSnapshot({ snapshot, enterpriseId, employeeIds, debut, fin, seuils, referenceNow }) {
  const fenetre = fenetrePointagesTransition(debut, fin)
  if (snapshot?.ok !== true || snapshot.usage !== 'simulation_hors_paie' || snapshot.sources_financieres !== 'non_incluses' ||
      snapshot.du !== debut || snapshot.au !== fin || snapshot.photographie?.enterprise_id !== enterpriseId ||
      snapshot.photographie?.usage !== 'prototype_interne_non_payable' || !Array.isArray(employeeIds) || employeeIds.length < 1 ||
      employeeIds.length > 100 || employeeIds.some(id => typeof id !== 'string' || !id.trim()) || new Set(employeeIds).size !== employeeIds.length ||
      !Array.isArray(snapshot.photographie.badges) || !Array.isArray(snapshot.photographie.pauses)) throw new Error('Snapshot de simulation indisponible')
  const ids = new Set(employeeIds)
  for (const type of ['badges', 'pauses']) {
    const vus = new Set()
    for (const row of snapshot.photographie[type]) {
      if (!row?.id || vus.has(row.id) || row.enterprise_id !== enterpriseId || !ids.has(row.employee_id)) throw new Error('Snapshot de simulation incohérent')
      vus.add(row.id)
    }
  }
  // Réutilise le décodeur de grille existant : il vérifie ordre, identité,
  // jours manquants, état ancien/inconnu et forme des révisions.
  const fauxClient = { rpc: async () => ({ data: { personnes: snapshot.personnes }, error: null }) }
  const periodes = await chargerTransitionsGrille(fauxClient, { enterpriseId, employeeIds, debut: fenetre.debutLectures, fin: fenetre.finLectures })
  const simulations = employeeIds.map(employeeId => {
    const photographie = {
      ...snapshot.photographie,
      badges: snapshot.photographie.badges.filter(row => row.employee_id === employeeId),
      pauses: snapshot.photographie.pauses.filter(row => row.employee_id === employeeId),
    }
    return { employee_id: employeeId, ...simulerTempsPaieDepuisPhotographie({
      photographie, enterpriseId, employeeId, debut, fin, fuseau: snapshot.fuseau,
      periode: periodes[employeeId], seuils, referenceNow,
    }) }
  })
  return { etat: 'calcule_experimental', usage: 'simulation_hors_paie', personnes: simulations,
    avertissement: 'Droits réels, seuils datés, fériés, taux, majorations et montant payable non établis.' }
}
