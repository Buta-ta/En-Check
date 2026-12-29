/**
 * Préparation pure d'une correction de quantité : aucune écriture ni calcul
 * de rémunération. Le raccordement devra fournir une base lisible et vérifiée,
 * les droits, les verrouillages de période et la preuve des qualifications.
 */
import { preparerVentilationHeures } from './ventilationCorrectionHeures'

const actions = new Set(['remplacement', 'ajustement'])
// Une provenance issue de la lecture autorisée est photographiée, mais n'est
// jamais une preuve de droits : ces derniers sont contrôlés côté serveur.
const copierProvenance = p => {
  if (p == null) return null
  if (!p || typeof p !== 'object' || ['id', 'lotId', 'auteur', 'source'].some(k => typeof p[k] !== 'string' || !p[k].trim())) throw new Error('Provenance des corrections illisible.')
  return { id: p.id, lotId: p.lotId, auteur: p.auteur, source: p.source }
}

const enUnitesEntieres = (valeur, facteur) => {
  if (typeof valeur !== 'number' || !Number.isFinite(valeur)) return null
  const brut = valeur * facteur
  const entier = Math.round(brut)
  if (!Number.isSafeInteger(entier) || Math.abs(brut - entier) > 1e-8) return null
  return entier
}

/**
 * Retourne une prévisualisation, sans jamais déduire le traitement d'un signe.
 * Les absences sont exprimées en jours (centièmes au maximum), les heures en
 * minutes entières ; les minutes requièrent une qualification explicite.
 */
export function preparerCorrectionTemps({ type, action, quantite, base, qualification, motif }) {
  if (!['absence', 'heures_supplementaires'].includes(type) || !actions.has(action)) throw new Error('Type ou traitement de temps invalide.')
  if (typeof motif !== 'string' || !motif.trim() || motif.trim().length > 500) throw new Error('Un motif de correction est requis (500 caractères maximum).')
  if (type === 'heures_supplementaires' && (typeof qualification !== 'string' || !qualification.trim())) throw new Error('La qualification des heures est requise.')
  const facteur = type === 'absence' ? 100 : 1
  const avant = enUnitesEntieres(base, facteur)
  const fourni = enUnitesEntieres(quantite, facteur)
  if (avant === null || avant < 0) throw new Error('La quantité de référence est indisponible ou invalide.')
  if (fourni === null || (action === 'remplacement' && fourni < 0)) throw new Error('Quantité invalide pour ce traitement.')
  const apres = action === 'remplacement' ? fourni : avant + fourni
  if (!Number.isSafeInteger(apres) || apres < 0) throw new Error('La quantité résultante ne peut pas être négative.')
  return {
    type, action, unite: type === 'absence' ? 'jour' : 'minute',
    qualification: type === 'heures_supplementaires' ? qualification.trim() : null,
    avant: avant / facteur, fourni: fourni / facteur, apres: apres / facteur,
    motif: motif.trim(),
  }
}

/**
 * Candidat de raccordement : paliers ordinaires exclusivement, pour des
 * semaines entières contenues dans la période. Les semaines à cheval restent
 * refusées tant que leur rappel ne dispose pas d'un contrat historique sûr.
 */
export function appliquerCorrectionHeuresLegales(enCheckData, lignes, { periodStart, periodEnd } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(periodStart || '') || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd || '') || periodStart > periodEnd) throw new Error('Période de paie invalide.')
  const legal = enCheckData?.remunerationLegale
  const ventilation = preparerVentilationHeures({ remunerationLegale: legal, lignes })
  for (let i = 0; i < lignes.length; i++) {
    const historique = lignes[i]
    if (Object.hasOwn(historique, 'tauxHistorique') && (historique.tauxHistorique !== ventilation.apercu[i].taux || historique.sourceTauxHistorique !== ventilation.sourceTaux || historique.articleHistorique !== ventilation.article || !historique.baremeHistorique || ['seuilHebdo', 'palier1Jusqua', 'tauxPalier1', 'tauxPalier2'].some(k => historique.baremeHistorique[k] !== legal.bareme[k]))) throw new Error('Le barème historique des heures est différent ou indisponible.')
  }
  for (const ligne of ventilation.apercu) {
    const dimanche = new Date(`${ligne.lundi}T00:00:00Z`)
    dimanche.setUTCDate(dimanche.getUTCDate() + 6)
    if (ligne.lundi < periodStart || dimanche.toISOString().slice(0, 10) > periodEnd) throw new Error('Semaine à cheval : utilisez le parcours de contrôle historique.')
  }
  const minutes1 = enCheckData.totalOvertimeNormalMinutes
  const minutes2 = enCheckData.totalOvertimeMajorMinutes
  if (![minutes1, minutes2, enCheckData.totalOvertimeAllMinutes].every(Number.isSafeInteger) || minutes1 < 0 || minutes2 < 0 || enCheckData.totalOvertimeAllMinutes !== minutes1 + minutes2) throw new Error('Totaux des heures incohérents.')
  if (Math.round(legal.parSemaine.reduce((n, s) => n + s.palier1, 0) * 60) !== minutes1 || Math.round(legal.parSemaine.reduce((n, s) => n + s.palier2, 0) * 60) !== minutes2) throw new Error('Totaux hebdomadaires incohérents.')
  const semaines = legal.parSemaine.map(s => ({ ...s }))
  const changements = { palier1: 0, palier2: 0 }
  for (const v of ventilation.apercu) {
    const s = semaines.find(item => item.lundi === v.lundi)
    s[v.palier] = Math.round(v.apres / 60 * 100) / 100
    changements[v.palier] += v.apres - v.avant
  }
  const capacite = legal.bareme.palier1Jusqua - legal.bareme.seuilHebdo
  for (const s of semaines) {
    if (s.palier2 > 0 && s.palier1 < capacite) throw new Error('La ventilation hebdomadaire des paliers est incohérente.')
    if (ventilation.apercu.some(v => v.lundi === s.lundi)) s.heuresSupp = Math.round((s.palier1 + s.palier2) * 100) / 100
  }
  const resultat1 = minutes1 + changements.palier1, resultat2 = minutes2 + changements.palier2
  if (![resultat1, resultat2, resultat1 + resultat2].every(Number.isSafeInteger) || resultat1 < 0 || resultat2 < 0) throw new Error('Totaux corrigés invalides.')
  const existantes = legal.lignes.map(l => ({ ...l }))
  for (const palier of ['palier1', 'palier2']) {
    if (changements[palier] === 0) continue
    const code = `overtime_legal_${palier}`
    const correspondantes = existantes.filter(l => l.code === code)
    const taux = legal.bareme[palier === 'palier1' ? 'tauxPalier1' : 'tauxPalier2']
    if (correspondantes.length > 1 || (correspondantes.length === 1 && correspondantes[0].taux !== taux)) throw new Error('Ligne de palier incohérente.')
    const courant = correspondantes[0]
    const minutesAvant = palier === 'palier1' ? minutes1 : minutes2
    if ((!courant && minutesAvant !== 0) || (courant && (!Number.isFinite(courant.heures) || Math.abs(courant.heures - minutesAvant / 60) > 0.02))) throw new Error('Base du palier incohérente.')
    const heures = Math.round(((courant?.heures || 0) + changements[palier] / 60) * 100) / 100
    if (heures < 0) throw new Error('Heures corrigées invalides.')
    if (courant) Object.assign(courant, { heures, equivalentHeures: Math.round(heures * (1 + taux / 100) * 10000) / 10000, montant: 0 })
    else if (heures > 0) existantes.push({ code, libelle: `Heures supplémentaires ${palier} — correction de paie`, heures, taux, equivalentHeures: Math.round(heures * (1 + taux / 100) * 10000) / 10000, montant: 0, article: legal.bareme.article || null })
  }
  return { ...enCheckData, totalOvertimeNormalMinutes: resultat1, totalOvertimeMajorMinutes: resultat2, totalOvertimeAllMinutes: resultat1 + resultat2,
    remunerationLegale: { ...legal, lignes: existantes, parSemaine: semaines, heuresSupp: Math.round((resultat1 + resultat2) / 60 * 100) / 100 },
    heuresSupplementairesAvantCorrection: { minutes1, minutes2, parSemaine: legal.parSemaine }, correctionsTemps: ventilation.apercu.map((v, i) => ({ ...v, type: 'heures_supplementaires', sourceTaux: ventilation.sourceTaux, article: ventilation.article, bareme: Object.fromEntries(['seuilHebdo', 'palier1Jusqua', 'tauxPalier1', 'tauxPalier2'].map(k => [k, legal.bareme[k]])), provenance: copierProvenance(lignes[i].provenance) })) }
}

/** Application au calcul, sans muter les constats d'origine. */
/** Reconstitue la demande photographiée ; ne remplace jamais une photo absente
 * par des corrections courantes de la période. */
export function correctionsTempsHistoriques(original) {
  const photo = original?.details?.sources?.encheck?.correctionsTemps
  if (photo == null) return []
  if (!Array.isArray(photo) || !photo.length || photo.some(v => !v || typeof v !== 'object' || Array.isArray(v))) throw new Error('Photographie historique des corrections de temps illisible.')
  const absences = photo.filter(v => v.type === 'absence')
  const heures = photo.filter(v => v.type === 'heures_supplementaires')
  if (absences.length > 1 || absences.length + heures.length !== photo.length) throw new Error('Photographie historique des corrections de temps illisible.')
  const corrections = []
  if (absences.length) { const v = absences[0]; corrections.push({ type: v.type, action: v.action, base: v.avant, quantite: v.fourni, motif: v.motif, provenance: copierProvenance(v.provenance) }) }
  if (heures.length) corrections.push({ type: 'heures_supplementaires', lignes: heures.map(v => ({ lundi: v.lundi, palier: v.palier, action: v.action, base: v.avant, minutes: v.fourni, motif: v.motif, tauxHistorique: v.taux, sourceTauxHistorique: v.sourceTaux, articleHistorique: v.article, baremeHistorique: v.bareme, provenance: copierProvenance(v.provenance) })) })
  return corrections
}

export function appliquerCorrectionsTemps(enCheckData, corrections, { salaryType, deductAbsence, includeOvertime, periodStart, periodEnd } = {}) {
  if (!Array.isArray(corrections)) throw new Error('Corrections de temps illisibles.')
  if (corrections.length === 0) return enCheckData
  if (!enCheckData || typeof enCheckData !== 'object') throw new Error('Sources de temps indisponibles.')
  if (corrections.length > 1) {
    if (corrections.length !== 2 || new Set(corrections.map(c => c?.type)).size !== 2 || corrections.some(c => !['absence','heures_supplementaires'].includes(c?.type))) throw new Error('Corrections multiples ambiguës.')
    let courant = enCheckData
    const photo = []
    for (const correction of corrections) {
      courant = appliquerCorrectionsTemps(courant, [correction], { salaryType, deductAbsence, includeOvertime, periodStart, periodEnd })
      photo.push(...courant.correctionsTemps)
    }
    return { ...courant, correctionsTemps: photo }
  }
  const correction = corrections[0]
  if (correction?.type === 'heures_supplementaires') {
    if (salaryType !== 'monthly' || includeOvertime !== true) throw new Error('La correction des heures exige une paie mensuelle avec paiement des heures actif.')
    return appliquerCorrectionHeuresLegales(enCheckData, correction.lignes, { periodStart, periodEnd })
  }
  if (correction?.type !== 'absence') throw new Error('Type de correction non pris en charge.')
  if (salaryType !== 'monthly' || deductAbsence !== true) throw new Error('La correction d’absence exige une paie mensuelle avec déduction des absences active.')
  const base = enCheckData.absencesDays
  if (typeof base !== 'number' || !Number.isFinite(base) || correction.base !== base) throw new Error('La base des absences a changé ou est indisponible : relisez et confirmez.')
  const apercu = preparerCorrectionTemps({ ...correction, base })
  return { ...enCheckData, absencesDays: apercu.apres, absencesDaysAvantCorrection: base, correctionsTemps: [{ ...apercu, provenance: copierProvenance(correction.provenance) }] }
}
