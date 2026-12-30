/**
 * Préparation en lecture seule : jamais de pointage créé, jamais de franc
 * calculé. Les semaines, leur base et le barème doivent provenir du moteur de
 * décompte existant ; cette fonction ne prouve ni droits ni disponibilité de
 * ces données et ne raccorde pas les corrections à la paie.
 */
const minute = n => Number.isSafeInteger(n) && n >= 0
const semaine = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s && new Date(`${s}T00:00:00Z`).getUTCDay() === 1
const extraireMinutes = valeur => {
  if (typeof valeur !== 'number' || !Number.isFinite(valeur) || valeur < 0) return null
  const m = Math.round(valeur * 60)
  return Number.isSafeInteger(m) ? m : null
}

/**
 * Chaque ligne est une correction explicite d'un palier et d'une semaine.
 * La base doit correspondre au dernier calcul lu ; une absence de semaine ou
 * de taux n'est pas assimilée à zéro. Les autres catégories (nuit, dimanche,
 * férié, heures complémentaires) ne sont pas traitées ici.
 */
export function preparerVentilationHeures({ remunerationLegale, lignes }) {
  const bareme = remunerationLegale?.bareme
  if (remunerationLegale?.payable !== true || bareme?.source !== 'pays' || !Array.isArray(remunerationLegale?.parSemaine) || !Array.isArray(remunerationLegale?.lignes)) throw new Error('Décompte légal de référence indisponible.')
  if (!Array.isArray(lignes) || !lignes.length) throw new Error('Précisez les semaines et paliers à corriger.')
  const taux = [bareme.tauxPalier1, bareme.tauxPalier2]
  if (taux.some(n => typeof n !== 'number' || !Number.isFinite(n) || n < 0)) throw new Error('Taux de majoration non disponible.')
  const capacite = (bareme.palier1Jusqua - bareme.seuilHebdo) * 60
  if (!Number.isSafeInteger(capacite) || capacite <= 0) throw new Error('Bornes du premier palier indisponibles.')
  const semaines = new Map()
  for (const s of remunerationLegale.parSemaine) {
    if (!semaine(s?.lundi) || semaines.has(s.lundi)) throw new Error('Semaines de référence incohérentes.')
    const p1 = extraireMinutes(s.palier1), p2 = extraireMinutes(s.palier2)
    if (p1 === null || p2 === null || p1 > capacite) throw new Error('Paliers de référence incohérents.')
    semaines.set(s.lundi, { palier1: p1, palier2: p2 })
  }
  const vus = new Set()
  const apercu = lignes.map(l => {
    if (!semaine(l?.lundi) || !semaines.has(l.lundi) || !['palier1', 'palier2'].includes(l.palier) || !['remplacement', 'ajustement'].includes(l.action)) throw new Error('Semaine, palier ou traitement invalide.')
    const cle = `${l.lundi}:${l.palier}`
    if (vus.has(cle)) throw new Error('Un palier ne peut être corrigé deux fois dans la même semaine.')
    vus.add(cle)
    if (typeof l.motif !== 'string' || !l.motif.trim() || l.motif.trim().length > 500) throw new Error('Un motif de correction est requis.')
    const base = semaines.get(l.lundi)[l.palier]
    if (!minute(l.base) || l.base !== base) throw new Error('Le décompte de référence a changé : relisez avant confirmation.')
    if (!Number.isSafeInteger(l.minutes) || (l.action === 'remplacement' && l.minutes < 0)) throw new Error('Quantité en minutes invalide.')
    const apres = l.action === 'remplacement' ? l.minutes : base + l.minutes
    if (!minute(apres) || (l.palier === 'palier1' && apres > capacite)) throw new Error('Le résultat du palier est invalide.')
    return { lundi: l.lundi, palier: l.palier, action: l.action, avant: base, fourni: l.minutes, apres, unite: 'minute', taux: taux[l.palier === 'palier1' ? 0 : 1], motif: l.motif.trim() }
  })
  return { apercu, sourceTaux: bareme.source, article: bareme.article || null }
}
