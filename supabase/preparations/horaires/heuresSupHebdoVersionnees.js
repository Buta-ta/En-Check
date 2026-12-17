// Simulation privée : ne branche ni écran ni bulletin de paie.
// Utilise le découpage hebdomadaire existant, jamais le moteur hybride journalier.
import { calculerRemunerationLegale } from '../../../src/lib/decompteHebdomadaire.js'
import { preparerSemaineHeuresSup } from './heuresSupTransition.js'

const revisionOk = r => r && ['semaine', 'modele', 'exception'].includes(r.type) && typeof r.id === 'string' && /^[1-9]\d*$/.test(r.id)
const memeRevision = (a, b) => revisionOk(a) && revisionOk(b) && a.type === b.type && a.id === b.id

export function simulerHeuresSupHebdoVersionnees({ contexte, revisionsApres, jours, feries, bareme }) {
  const preparation = preparerSemaineHeuresSup({ contexte, jours, feries })
  if (preparation.etat !== 'complet') return preparation
  const champs = ['seuilHebdo', 'palier1Jusqua', 'tauxPalier1', 'tauxPalier2']
  if (bareme?.source !== 'pays' || champs.some(c => typeof bareme[c] !== 'number' || !Number.isFinite(bareme[c])) ||
      bareme.seuilHebdo <= 0 || bareme.palier1Jusqua <= bareme.seuilHebdo || bareme.tauxPalier1 < 0 || bareme.tauxPalier2 < 0) {
    throw new Error('Barème hebdomadaire indisponible')
  }
  for (let i = 0; i < preparation.jours.length; i++) {
    const jour = preparation.jours[i]
    const avant = contexte.revisionsParJour?.[jour.dateStr], apres = revisionsApres?.[jour.dateStr]
    if (avant?.systeme !== 'versionne' || apres?.systeme !== 'versionne' ||
        !memeRevision(avant.horaire, apres.horaire) || !memeRevision(avant.parametres, apres.parametres)) {
      throw new Error('Révisions horaires non concordantes')
    }
    // Le moteur de rémunération exclut les dimanches du dépassement ordinaire.
    // En l'absence d'une politique de cumul validée, ne pas calculer ce cas.
    if (i === 6 && jour.totalWorkedSeconds > 0) return { etat: 'incompatible', raison: 'dimanche_travaille', jour: jour.dateStr }
  }
  const resultat = calculerRemunerationLegale({
    jours: preparation.jours.map(j => ({ dateStr: j.dateStr, totalSeconds: j.totalWorkedSeconds, estDimanche: false, estFerie: false })),
    bareme,
    tauxHoraire: 1,
  })
  if (!resultat.payable) throw new Error('Calcul hebdomadaire indisponible')
  return {
    etat: 'calcule_experimental', usage: 'simulation_hors_paie',
    revisions: 'concordantes_non_atomiques',
    avertissement: 'Simulation : ni l’absence de course, ni la durée travaillée, ni la validité du barème ne sont prouvées.',
    heuresSupp: resultat.heuresSupp,
    parSemaine: resultat.parSemaine,
    tranches: resultat.lignes.map(({ code, heures, taux }) => ({ code, heures, taux })),
  }
}
