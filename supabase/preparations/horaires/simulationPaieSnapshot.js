// Adaptateur privé de recette : ne fait aucun appel distant et ne produit pas
// de bulletin. La source SQL reste privée ; ses sources financières sont
// partielles et non validées. Ne pas utiliser pour calculer une paie réelle.
import { chargerTransitionsGrille } from './semainesVersions.js'
import { simulerTempsPaieDepuisPhotographie } from './tempsPaieDepuisPhotographie.js'
import { fenetrePointagesTransition } from '../../../src/components/planning/preparation/pointagesTransition.js'
import { lireSeuilsSnapshot } from './seuilsSnapshot.js'
import { observerConfigurationPaysSnapshot } from './configurationPaysSnapshot.js'

export async function simulerPaieDepuisSnapshot({ snapshot, enterpriseId, employeeIds, debut, fin, seuils, referenceNow }) {
  const fenetre = fenetrePointagesTransition(debut, fin)
  if (seuils !== undefined) throw new Error('Seuils externes interdits')
  if (snapshot?.ok !== true || snapshot.usage !== 'simulation_hors_paie' || snapshot.sources_financieres !== 'partielles_non_validees' ||
      snapshot.du !== debut || snapshot.au !== fin || snapshot.photographie?.enterprise_id !== enterpriseId ||
      snapshot.photographie?.usage !== 'prototype_interne_non_payable' || !Array.isArray(employeeIds) || employeeIds.length < 1 ||
      employeeIds.length > 100 || employeeIds.some(id => typeof id !== 'string' || !id.trim()) || new Set(employeeIds).size !== employeeIds.length ||
      !Array.isArray(snapshot.photographie.badges) || !Array.isArray(snapshot.photographie.pauses)) throw new Error('Snapshot de simulation indisponible')
  const seuilsObserves = lireSeuilsSnapshot(snapshot.seuils_pointage, enterpriseId)
  const paysObserve = observerConfigurationPaysSnapshot(snapshot.configuration_pays, fin)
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
      periode: periodes[employeeId], seuils: seuilsObserves.valeurs, referenceNow,
    }) }
  })
  return { etat: 'calcule_experimental', usage: 'simulation_hors_paie', personnes: simulations,
    seuils: { etat: seuilsObserves.etat, sources: seuilsObserves.sources }, configuration_pays: paysObserve,
    avertissement: 'Droits réels, seuils datés, fériés, taux, majorations et montant payable non établis.' }
}
