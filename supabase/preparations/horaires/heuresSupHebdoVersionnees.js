// Simulation privée : ne branche ni écran ni bulletin de paie.
// Réutilise le découpage hebdomadaire existant, jamais le moteur hybride.
import { calculerRemunerationLegale } from '../../../src/lib/decompteHebdomadaire.js'
import { __internal } from '../../../src/services/hoursCalculator.js'
import { semaineVide, validerSemaine } from '../../../src/components/planning/preparation/semaine.js'

const revisionOk = r => r && ['semaine', 'modele', 'exception'].includes(r.type) && typeof r.id === 'string' && /^[1-9]\d*$/.test(r.id)
const memeRevision = (a, b) => revisionOk(a) && revisionOk(b) && a.type === b.type && a.id === b.id

/** Vérifie sept jours et les plans datés sans utiliser le seuil journalier. */
function verifierSemaine({ contexte, jours, feries }) {
  if (contexte?.etat !== 'complet' || !contexte.plansParJour || !Array.isArray(jours) || jours.length !== 7 || !(feries instanceof Set)) {
    throw new Error('Semaine indisponible')
  }
  const lundi = jours[0]?.dateStr
  if (typeof lundi !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(lundi)) throw new Error('Semaine indisponible')
  const debut = Date.parse(`${lundi}T00:00:00Z`)
  if (!Number.isFinite(debut) || new Date(debut).toISOString().slice(0, 10) !== lundi || new Date(debut).getUTCDay() !== 1) {
    throw new Error('Semaine indisponible')
  }
  let total = 0
  return jours.map((jour, i) => {
    const date = new Date(debut + i * 86400000).toISOString().slice(0, 10)
    if (jour?.dateStr !== date || !Number.isSafeInteger(jour.totalWorkedSeconds) || jour.totalWorkedSeconds < 0 ||
        !Object.hasOwn(contexte.plansParJour, date)) throw new Error('Semaine indisponible')
    total += jour.totalWorkedSeconds
    if (!Number.isSafeInteger(total)) throw new Error('Semaine indisponible')
    const plan = contexte.plansParJour[date]
    if (!plan || !Array.isArray(plan.work_days) || typeof plan.has_break !== 'boolean') throw new Error('Planning indisponible')
    if (plan.work_days.length === 0) {
      if (plan.start_time != null || plan.end_time != null || plan.has_break || plan.break_start != null || plan.break_end != null) throw new Error('Planning indisponible')
    } else {
      if (plan.work_days.length !== 1 || plan.work_days[0] !== i + 1) throw new Error('Planning indisponible')
      const semaine = semaineVide()
      semaine[i] = { jour: i + 1, actif: true, debut: plan.start_time, fin: plan.end_time, pause: plan.has_break, pauseDebut: plan.break_start, pauseFin: plan.break_end }
      const attendu = __internal.computeExpectedForDay(date, plan)
      if (validerSemaine(semaine).length || (!plan.has_break && (plan.break_start != null || plan.break_end != null)) ||
          !Number.isSafeInteger(attendu) || attendu <= 0) throw new Error('Planning indisponible')
    }
    return { dateStr: date, totalSeconds: jour.totalWorkedSeconds, estDimanche: i === 6, estFerie: feries.has(date) }
  })
}

export function simulerHeuresSupHebdoVersionnees({ contexte, revisionsApres, jours, feries, bareme }) {
  const semaine = verifierSemaine({ contexte, jours, feries })
  const champs = ['seuilHebdo', 'palier1Jusqua', 'tauxPalier1', 'tauxPalier2']
  if (bareme?.source !== 'pays' || champs.some(c => typeof bareme[c] !== 'number' || !Number.isFinite(bareme[c])) ||
      bareme.seuilHebdo <= 0 || bareme.palier1Jusqua <= bareme.seuilHebdo || bareme.tauxPalier1 < 0 || bareme.tauxPalier2 < 0) {
    throw new Error('Barème hebdomadaire indisponible')
  }
  for (const jour of semaine) {
    const avant = contexte.revisionsParJour?.[jour.dateStr], apres = revisionsApres?.[jour.dateStr]
    if (avant?.systeme !== 'versionne' || apres?.systeme !== 'versionne' ||
        !memeRevision(avant.horaire, apres.horaire) || !memeRevision(avant.parametres, apres.parametres)) {
      throw new Error('Révisions horaires non concordantes')
    }
  }
  // Politique du moteur légal existant : les jours fériés et dimanches sont
  // exclus du dépassement ordinaire et doivent être valorisés séparément.
  // Ce résultat ne prouve PAS qu'ils ont été payés et ne calcule pas leur taux.
  const resultat = calculerRemunerationLegale({ jours: semaine, bareme, tauxHoraire: 1 })
  if (!resultat.payable) throw new Error('Calcul hebdomadaire indisponible')
  return {
    etat: 'calcule_experimental', usage: 'simulation_hors_paie',
    revisions: 'concordantes_non_atomiques',
    avertissement: 'Simulation : ni l’absence de course, ni la durée travaillée, ni la validité du barème ne sont prouvées. Les jours spéciaux sont classés selon le jour métier, pas selon les heures civiles : les majorations spéciales et de nuit ne sont pas calculées.',
    classification: 'jour_metier_non_decoupe_aux_frontieres_civiles',
    heuresSupp: resultat.heuresSupp,
    secondesHorsDecompteOrdinaire: semaine.filter(j => j.estDimanche || j.estFerie).reduce((s, j) => s + j.totalSeconds, 0),
    joursSpeciaux: semaine.filter(j => (j.estDimanche || j.estFerie) && j.totalSeconds > 0),
    parSemaine: resultat.parSemaine,
    tranches: resultat.lignes.map(({ code, heures, taux }) => ({ code, heures, taux })),
  }
}
