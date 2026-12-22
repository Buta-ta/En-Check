// Préparation isolée : les données qualifiées proviennent de la paie, jamais
// de suppositions à partir du profil actuel ou d'un zéro par défaut.
import * as XLSX from 'xlsx'
import { montantsEgauxCnss, sommeDecimaleCnss } from './decimalCnss'

const montant = v => typeof v === 'number' && Number.isFinite(v) && v >= 0
const texte = v => typeof v === 'string' && v.trim().length > 0
const dateValide = v => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v
}

const horodatageValide = v => typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v) &&
  dateValide(v.slice(0, 10)) && Number.isFinite(Date.parse(v))

/**
 * Les montants H/I/K/L/M sont explicitement ventilés, chacun connu y compris
 * les zéros ; totalPaie est le total rapprochable selon le contrat de paie.
 * heuresFiables certifie la provenance réelle, pas seulement une valeur numérique.
 */
export function preparerListesCnss({ numeroEmployeur, annee, mois, salaries = [] }) {
  const anomalies = []
  const groupes = { mois: [], heure: [] }
  if (!texte(numeroEmployeur)) anomalies.push('Numéro CNSS employeur manquant.')
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2100 || !Number.isInteger(mois) || mois < 1 || mois > 12) anomalies.push('Période invalide.')
  const ids = new Set()
  const numerosCnss = new Set()
  const periodeValide = Number.isInteger(annee) && annee >= 2000 && annee <= 2100 && Number.isInteger(mois) && mois >= 1 && mois <= 12
  const debut = periodeValide ? `${annee}-${String(mois).padStart(2, '0')}-01` : null
  const fin = periodeValide ? `${annee}-${String(mois).padStart(2, '0')}-${String(new Date(Date.UTC(annee, mois, 0)).getUTCDate()).padStart(2, '0')}` : null
  for (const s of salaries) {
    const nom = [s.nom, s.prenoms].filter(Boolean).join(' ') || s.id || 'Salarié'
    const err = message => anomalies.push(`${nom} : ${message}`)
    const avant = anomalies.length
    if (!texte(s.id) || ids.has(s.id)) err('identité manquante ou salarié en double.')
    ids.add(s.id)
    if (!texte(s.numeroCnss) || !texte(s.nom) || !texte(s.prenoms)) err('identité ou numéro CNSS manquant.')
    if (texte(s.numeroCnss)) {
      const numero = s.numeroCnss.trim()
      if (numerosCnss.has(numero)) err('numéro CNSS attribué à plusieurs salariés.')
      numerosCnss.add(numero)
    }
    if (!dateValide(s.embauche) || (s.depart && (!dateValide(s.depart) || s.depart < s.embauche))) err('date d’embauche ou de départ invalide.')
    else if (periodeValide && (s.embauche > fin || (s.depart && s.depart < debut))) err('dates d’emploi hors de la période déclarée.')
    const variante = s.type === 'monthly' ? 'mois' : ['hourly', 'daily'].includes(s.type) ? 'heure' : null
    if (!variante) err('type de rémunération historique inconnu.')
    const q = variante === 'mois' ? s.jours : s.heures
    // Zéro et valeurs supérieures à 30 exigent une confirmation explicite ;
    // ne pas imposer silencieusement un plafond CNSS non établi.
    if (variante === 'mois' && (!montant(q) || ((q === 0 || q > 30) && s.joursFiables !== true))) err('jours travaillés manquants ou à confirmer.')
    if (variante === 'heure' && (!montant(q) || s.heuresFiables !== true)) err('heures réellement travaillées non fiables ou manquantes.')
    const v = s.ventilation || {}
    if (!['brut', 'rappel', 'retraite', 'licenciement', 'autres'].every(k => montant(v[k])) || !montant(s.totalPaie)) {
      err('ventilation ou total de paie incomplet.')
    } else {
      const total = sommeDecimaleCnss([v.brut, v.rappel, v.retraite, v.licenciement, v.autres])
      if (total === null || !montantsEgauxCnss(total, s.totalPaie)) err('ventilation différente du total de paie.')
      if (v.rappel > 0 && !texte(v.periodeRappel)) err('période de rappel manquante.')
    }
    if (anomalies.length !== avant) continue
    groupes[variante].push({ id: s.id, numeroCnss: s.numeroCnss, nom: s.nom, prenoms: s.prenoms,
      embauche: s.embauche, depart: s.depart || null, quantite: q,
      brut: v.brut, rappel: v.rappel, periodeRappel: v.periodeRappel || '',
      retraite: v.retraite, licenciement: v.licenciement, autres: v.autres })
  }
  return { version: 1, numeroEmployeur, annee, mois, groupes, anomalies, complet: anomalies.length === 0 }
}

/** Génère un classeur seulement depuis une préparation complète. */
export function classeurCnss(preparation, variante) {
  if (!preparation?.complet || preparation.anomalies?.length || !['mois', 'heure'].includes(variante)) throw new Error('Déclaration incomplète ou variante inconnue.')
  const lignes = preparation.groupes[variante]
  if (!lignes?.length) throw new Error('Aucun salarié dans cette variante.')
  const total = sommeDecimaleCnss(lignes.flatMap(l => [l.brut, l.rappel, l.retraite, l.licenciement, l.autres]))
  if (total === null) throw new Error('Total CNSS trop précis ou hors limites.')
  const date = v => v ? new Date(`${v}T00:00:00Z`) : null
  const valeurs = [[preparation.numeroEmployeur, preparation.mois, preparation.annee, lignes.length, total],
    ...lignes.map((l, i) => [i + 1, l.numeroCnss, l.nom, l.prenoms, date(l.embauche), date(l.depart), l.quantite,
      l.brut, l.rappel, l.periodeRappel || '', l.retraite, l.licenciement, l.autres])]
  const feuille = XLSX.utils.aoa_to_sheet(valeurs, { cellDates: true })
  for (let i = 2; i <= lignes.length + 1; i++) for (const col of ['E', 'F']) if (feuille[`${col}${i}`]) feuille[`${col}${i}`].z = 'dd/mm/yyyy'
  const livre = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(livre, feuille, 'Feuil2')
  return livre
}


/**
 * Photographie métier autonome, sans stockage ni autorisation implicite.
 * L'appelant doit avoir chargé TOUT le périmètre autorisé et qualifié les
 * données ; les contrôles ici ne prouvent ni cette exhaustivité ni un dépôt.
 */
export function figerPhotographieCnss({ enterpriseId, numeroEmployeur, annee, mois, salaries }) {
  if (!texte(enterpriseId) || !Array.isArray(salaries) || !salaries.length) throw new Error('Entreprise ou périmètre de paie manquant.')
  const preparation = preparerListesCnss({ numeroEmployeur, annee, mois, salaries })
  if (!preparation.complet) throw new Error('Préparation incomplète : aucune photographie établie.')
  const debut = `${annee}-${String(mois).padStart(2, '0')}-01`
  const fin = `${annee}-${String(mois).padStart(2, '0')}-${String(new Date(Date.UTC(annee, mois, 0)).getUTCDate()).padStart(2, '0')}`
  const ids = new Set()
  const bulletins = salaries.map(s => {
    const b = s.bulletin
    if (!b || !texte(b.id) || ids.has(b.id) || b.enterpriseId !== enterpriseId || b.employeeId !== s.id ||
        b.periodStart !== debut || b.periodEnd !== fin || b.estVivant !== true || b.isDeleted !== false ||
        !horodatageValide(b.sentAt) || !Number.isInteger(b.version) || b.version < 1) {
      throw new Error('Bulletin absent, ambigu, non remis ou hors périmètre : photographie refusée.')
    }
    ids.add(b.id)
    return { id: b.id, employeeId: b.employeeId, version: b.version, periodStart: b.periodStart, periodEnd: b.periodEnd, sentAt: b.sentAt }
  })
  // Retenir les seuls champs nécessaires, jamais le bulletin complet qui peut
  // contenir des coordonnées bancaires et d'autres données sans rapport.
  return structuredClone({ schemaVersion: 1, nature: 'liste_cnss_benin', enterpriseId,
    periode: { annee, mois, debut, fin }, numeroEmployeur, groupes: preparation.groupes, bulletins })
}

/**
 * Construit un fichier depuis une photographie déjà établie, jamais depuis
 * les fiches actuelles. Ce contrôle de forme ne prouve pas que la photographie
 * a été créée par un serveur de confiance ni qu'elle couvre tous les salariés.
 */
export function classeurDepuisPhotographieCnss(photo, variante) {
  if (!photo || photo.schemaVersion !== 1 || photo.nature !== 'liste_cnss_benin' ||
      !texte(photo.enterpriseId) || !photo.periode || !Array.isArray(photo.groupes?.mois) ||
      !Array.isArray(photo.groupes?.heure) || !Array.isArray(photo.bulletins)) {
    throw new Error('Photographie CNSS invalide.')
  }
  const { annee, mois, debut, fin } = photo.periode
  if (!Number.isInteger(annee) || !Number.isInteger(mois) || mois < 1 || mois > 12 ||
      debut !== `${annee}-${String(mois).padStart(2, '0')}-01` ||
      fin !== `${annee}-${String(mois).padStart(2, '0')}-${String(new Date(Date.UTC(annee, mois, 0)).getUTCDate()).padStart(2, '0')}`) {
    throw new Error('Période de photographie invalide.')
  }
  const salaries = []
  for (const type of ['mois', 'heure']) for (const l of photo.groupes[type]) {
    const totalPaie = sommeDecimaleCnss(['brut', 'rappel', 'retraite', 'licenciement', 'autres'].map(k => montant(l?.[k]) ? l[k] : NaN))
    salaries.push({ id: l?.id, type: type === 'mois' ? 'monthly' : 'hourly', numeroCnss: l?.numeroCnss,
      nom: l?.nom, prenoms: l?.prenoms, embauche: l?.embauche, depart: l?.depart,
      jours: type === 'mois' ? l?.quantite : null, heures: type === 'heure' ? l?.quantite : null,
      heuresFiables: type === 'heure', joursFiables: type === 'mois', totalPaie, ventilation: l })
  }
  if (!salaries.length || photo.bulletins.length < salaries.length) throw new Error('Périmètre de photographie invalide.')
  const ids = new Set(salaries.map(s => s.id))
  const refSalaries = new Map()
  const refBulletins = new Set()
  for (const b of photo.bulletins) {
    if (!texte(b?.id) || !ids.has(b.employeeId) || refBulletins.has(b.id) ||
        !dateValide(b.periodStart) || !dateValide(b.periodEnd) || b.periodStart < debut || b.periodEnd > fin || b.periodStart > b.periodEnd ||
        !horodatageValide(b.sentAt) || !Number.isInteger(b.version) || b.version < 1) {
      throw new Error('Références de bulletins de photographie invalides.')
    }
    refBulletins.add(b.id)
    const groupe = refSalaries.get(b.employeeId) || []
    groupe.push(b); refSalaries.set(b.employeeId, groupe)
  }
  if (refSalaries.size !== ids.size) throw new Error('Références de salariés incomplètes.')
  for (const groupe of refSalaries.values()) {
    groupe.sort((a, b) => a.periodStart.localeCompare(b.periodStart))
    if ((groupe.length === 1 && (groupe[0].periodStart !== debut || groupe[0].periodEnd !== fin)) ||
        groupe.some((b, i) => i > 0 && b.periodStart <= groupe[i - 1].periodEnd)) throw new Error('Périodes des bulletins ambiguës.')
  }
  const preparation = preparerListesCnss({ numeroEmployeur: photo.numeroEmployeur, annee, mois, salaries })
  return classeurCnss(preparation, variante)
}
