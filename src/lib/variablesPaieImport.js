/** Préparation pure d'un import : aucune écriture ni interprétation implicite en paie. */
export const normaliserEnteteVariable = valeur => String(valeur ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const matricules = new Set(['matricule', 'employee matricule'])
const informations = new Set(['nom', 'prenom', 'departement', 'poste', 'classification', 'categorie', 'cnps', 'mode', 'mode paiement', 'envoyee', 'paye le', 'moyen de paiement', 'reference'])
// Les quantités ne sont pas des montants : couvrir singulier et pluriel,
// y compris les libellés usuels, avant toute proposition gain/retenue.
const interdites = /\b(salaires?|brut|net|cout employeur|total gains|total retenues|cotis|cotisations?|impots?|irpp|heures?|jours?|absences?)\b/

/** Les propositions ne sont jamais des confirmations. Les colonnes inconnues restent à qualifier. */
export function natureTempsVariable(nom) {
  const cle = normaliserEnteteVariable(nom)
  if (cle === 'absences j' || cle === 'absence j') return 'absence'
  if (cle === 'heures sup min' || cle === 'heure sup min') return 'heures_supplementaires'
  return null
}

export function proposerColonnesVariables(entetes) {
  return entetes.map((nom, index) => {
    const cle = normaliserEnteteVariable(nom)
    if (matricules.has(cle)) return { index, nom, nature: 'matricule' }
    if (informations.has(cle) || interdites.test(cle)) {
      const comparable = Object.hasOwn(champsComparables, cle) || Object.hasOwn(champsBulletin, cle)
      return { index, nom, nature: comparable ? 'comparer' : 'ignorer', protegee: true, comparable, comparaisonSource: Object.hasOwn(champsBulletin, cle) ? 'bulletin' : 'fiche' }
    }
    if (/\b(prime|commission|bonus)\b/.test(cle)) return { index, nom, nature: 'gain' }
    if (/\b(avance|acompte|retenue)\b/.test(cle)) return { index, nom, nature: 'retenue' }
    return { index, nom, nature: 'a_definir' }
  })
}

/** Accepte des nombres français et anglais non ambigus, jamais d'arrondi implicite. */
export function montantVariable(valeur) {
  if (valeur === null || valeur === undefined || String(valeur).trim() === '') return null
  if (typeof valeur === 'number') return Number.isFinite(valeur) ? valeur : NaN
  const s = String(valeur).trim().replace(/[\s\u00a0\u202f]/g, '')
  if (!/^-?\d+(?:[.,]\d+)?$/.test(s)) return NaN
  // Examiner le texte avant Number : un très grand nombre peut perdre ses
  // décimales excédentaires dès la conversion en flottant JavaScript.
  const decimales = s.split(/[.,]/)[1] || ''
  if (/[1-9]/.test(decimales.slice(2))) return NaN
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) ? n : NaN
}

/** Correspond au format numérique (14,2) des éléments ponctuels en base. */
export const montantVariableValide = montant => Number.isFinite(montant) && montant >= 0 && montant <= 999999999999.99 && Math.round(montant * 100) / 100 === montant

// Comparaison en lecture seule : seuls les champs déjà chargés et accessibles
// sont utilisés. Une propriété absente n'est jamais interprétée comme vide.
const champsComparables = {
  nom: 'last_name', prenom: 'first_name', poste: 'position', cnps: 'cnps_number',
  'salaire de base': 'salaire_base',
}
// Les totaux proviennent d'un bulletin établi lisible de la période exacte,
// jamais d'une estimation ou d'un bulletin d'une autre période.
const champsBulletin = {
  'jours travailles': ['worked_days', 1], 'heures sup min': ['overtime_hours', 60],
  'absences j': ['absence_days', 1], 'total gains': ['total_earnings', 1],
  'salaire brut': ['gross_salary', 1], 'total retenues': ['total_deductions', 1],
  'net a payer': ['net_salary', 1], 'cotis salariales': ['employee_contributions', 1],
  'cotis patronales': ['employer_contributions', 1], 'impot irpp': ['income_tax', 1],
}
const estComparable = nom => Object.hasOwn(champsComparables, normaliserEnteteVariable(nom)) || Object.hasOwn(champsBulletin, normaliserEnteteVariable(nom))

const normaliserTexteComparaison = valeur => String(valeur ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export function comparerInformationsSalarie(entetes, ligne, employe, colonnes = proposerColonnesVariables(entetes)) {
  if (!employe) return []
  return entetes.flatMap((entete, index) => {
    const champ = champsComparables[normaliserEnteteVariable(entete)]
    if (!champ || !colonnes.some(c => c.index === index && c.nature === 'comparer')) return []
    const fichier = ligne[index]
    if (fichier === null || fichier === undefined || String(fichier).trim() === '') return []
    if (!Object.hasOwn(employe, champ) || employe[champ] === undefined) return [{ entete, statut: 'indisponible' }]
    // L'export de masse utilise le tarif du profil (mensuel, horaire ou
    // journalier), qui peut différer de la fiche. Sans mode explicite et
    // comparable, ne pas présenter deux valeurs de nature différente.
    if (champ === 'salaire_base') {
      const modeIndex = entetes.findIndex(e => normaliserEnteteVariable(e) === 'mode')
      if (modeIndex < 0 || normaliserEnteteVariable(ligne[modeIndex]) !== 'mensuel' || employe.salary_type !== 'monthly') return [{ entete, statut: 'indisponible' }]
    }
    const actuel = employe[champ]
    if (actuel === null || String(actuel).trim() === '') return [{ entete, statut: 'absent', fichier: String(fichier) }]
    let identique
    if (champ === 'salaire_base') {
      const montantFichier = montantVariable(fichier)
      const montantActuel = montantVariable(actuel)
      if (!Number.isFinite(montantFichier) || !Number.isFinite(montantActuel)) return [{ entete, statut: 'indisponible' }]
      identique = montantFichier === montantActuel
    } else {
      const texteFichier = normaliserTexteComparaison(fichier)
      const texteActuel = normaliserTexteComparaison(actuel)
      if (!texteFichier || !texteActuel) return [{ entete, statut: 'indisponible' }]
      identique = texteFichier === texteActuel
    }
    return [{ entete, statut: identique ? 'identique' : 'different', fichier: String(fichier), actuel: String(actuel) }]
  })
}

export function comparerTotauxBulletin(entetes, ligne, employe, colonnes, bulletins = []) {
  if (!employe) return []
  const correspondants = bulletins.filter(b => b.employee_id === employe.id)
  const bulletin = correspondants.length === 1 ? correspondants[0] : null
  return entetes.flatMap((entete, index) => {
    const definition = champsBulletin[normaliserEnteteVariable(entete)]
    if (!definition || !colonnes.some(c => c.index === index && c.nature === 'comparer')) return []
    const fichier = ligne[index]
    if (fichier === null || fichier === undefined || String(fichier).trim() === '') return []
    const valeurFichier = montantVariable(fichier)
    const source = bulletin?.[definition[0]]
    if (!bulletin || source === null || source === undefined || String(source).trim() === '' || !Number.isFinite(valeurFichier) || !Number.isFinite(Number(source))) return [{ entete, statut: 'indisponible', source: 'bulletin' }]
    const actuel = Number(source) * definition[1]
    const identique = Math.abs(valeurFichier - actuel) < 1e-7
    return [{ entete, statut: identique ? 'identique' : 'different', fichier: String(fichier), actuel: String(Math.round(actuel * 1000000) / 1000000), source: 'bulletin' }]
  })
}

/**
 * Lignes sous forme de tableaux pour ne pas perdre les en-têtes en double.
 * Aucun résultat n'est enregistrable s'il subsiste une erreur ou une colonne à définir.
 */
export function analyserVariablesPaie({ entetes, lignes, colonnes, employees, correspondancesManuelles = {}, bulletins = [] }) {
  const erreurs = []
  const correspondances = colonnes.filter(c => c.nature === 'matricule')
  if (correspondances.length !== 1) erreurs.push('Choisissez exactement une colonne matricule.')
  if (colonnes.some(c => c.nature === 'a_definir')) erreurs.push('Définissez ou ignorez toutes les colonnes.')
  const protections = proposerColonnesVariables(entetes)
  if (colonnes.some(c => protections[c.index]?.protegee && c.nature !== 'ignorer' && !(c.nature === 'comparer' && estComparable(c.nom)) && !(['remplacement', 'ajustement'].includes(c.nature) && natureTempsVariable(c.nom)))) erreurs.push('Les informations et résultats de paie ne sont pas des variables importables.')
  if (colonnes.length !== entetes.length || new Set(colonnes.map(c => c.index)).size !== entetes.length || colonnes.some(c => !Number.isInteger(c.index) || c.index < 0 || c.index >= entetes.length || c.nom !== entetes[c.index] || !['matricule', 'ignorer', 'comparer', 'gain', 'retenue', 'a_definir', 'remplacement', 'ajustement'].includes(c.nature) || (c.nature === 'comparer' && !estComparable(c.nom)))) erreurs.push('Correspondances de colonnes incohérentes.')
  const variables = colonnes.filter(c => ['gain', 'retenue'].includes(c.nature))
  if (colonnes.some(c => ['remplacement', 'ajustement'].includes(c.nature) && !natureTempsVariable(c.nom))) erreurs.push('Cette colonne ne possède pas une unité de temps reconnue.')
  const temps = colonnes.filter(c => ['remplacement', 'ajustement'].includes(c.nature) && natureTempsVariable(c.nom))
  if (temps.length && variables.length) erreurs.push('Enregistrez les corrections de temps et les montants dans des lots séparés.')
  if (!variables.length && !temps.length) erreurs.push('Aucune variable à importer.')
  const noms = variables.map(c => normaliserEnteteVariable(c.nom))
  if (noms.some(n => !n) || new Set(noms).size !== noms.length) erreurs.push('Les noms des variables doivent être uniques et renseignés.')
  if (variables.some(c => String(c.nom).trim().length > 100 || Array.from(String(c.nom)).some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127))) erreurs.push('Chaque libellé doit contenir au plus 100 caractères, sans caractère de contrôle.')
  const indexEmployes = new Map()
  for (const employe of employees) {
    const matricule = String(employe.matricule ?? '').trim().toLowerCase()
    if (matricule) indexEmployes.set(matricule, [...(indexEmployes.get(matricule) || []), employe])
  }
  const vus = new Set()
  const salariesVus = new Set()
  let ignores = 0
  const resultat = []
  lignes.forEach((ligne, index) => {
    if (ligne.every(v => v === '' || v === null || v === undefined)) { ignores++; return }
    const matricule = String(ligne[correspondances[0]?.index] ?? '').trim()
    const texteLigne = ligne.map(v => normaliserEnteteVariable(v))
    if (!matricule && texteLigne.some(v => v === 'totaux' || v === 'total general')) { ignores++; return }
    const personnes = indexEmployes.get(matricule.toLowerCase()) || []
    const problemes = []
    const selection = correspondancesManuelles[index + 2]
    const candidatsManuels = selection ? employees.filter(e => e.id === selection) : []
    const employee = selection ? (candidatsManuels.length === 1 ? candidatsManuels[0] : null) : (personnes.length === 1 ? personnes[0] : null)
    if (selection && !employee) problemes.push('Salarié choisi indisponible')
    else if (!employee) problemes.push(personnes.length ? 'Matricule ambigu' : 'Matricule introuvable')
    if (matricule && vus.has(matricule.toLowerCase())) problemes.push('Matricule répété dans le fichier')
    if (matricule) vus.add(matricule.toLowerCase())
    if (employee && salariesVus.has(employee.id)) problemes.push('Salarié déjà associé à une autre ligne')
    if (employee) salariesVus.add(employee.id)
    const elements = []
    for (const colonne of variables) {
      const montant = montantVariable(ligne[colonne.index])
      if (montant === null || montant === 0) continue
      if (!montantVariableValide(montant)) { problemes.push(`${colonne.nom} : montant positif ou nul, avec au plus deux décimales et inférieur à 1 000 milliards`); continue }
      elements.push({ nom: colonne.nom, nature: colonne.nature, montant })
    }
    const quantitesTemps = []
    for (const colonne of temps) {
      const quantite = montantVariable(ligne[colonne.index])
      if (quantite === null) continue
      if (!Number.isFinite(quantite)) { problemes.push(`${colonne.nom} : quantité invalide`); continue }
      quantitesTemps.push({ index: colonne.index, type: natureTempsVariable(colonne.nom), action: colonne.nature, quantite })
    }
    const comparaisons = [...comparerInformationsSalarie(entetes, ligne, employee, colonnes), ...comparerTotauxBulletin(entetes, ligne, employee, colonnes, bulletins)]
    resultat.push({ numero: index + 2, matricule, employee, associationManuelle: Boolean(selection), elements, quantitesTemps, problemes, comparaisons })
  })
  if (resultat.some(l => l.problemes.length)) erreurs.push('Corrigez toutes les lignes en erreur avant de continuer.')
  if (!resultat.some(l => l.elements.length || l.quantitesTemps.length)) erreurs.push('Aucun montant non nul ou quantité à importer.')
  if (resultat.reduce((n, l) => n + l.elements.length + l.quantitesTemps.length, 0) > 2000) erreurs.push('Un lot ne peut pas dépasser 2000 éléments.')
  return { entetes, lignes: resultat, ignores, erreurs, valide: erreurs.length === 0 }
}
