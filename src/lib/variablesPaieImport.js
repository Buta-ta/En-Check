/** Préparation pure d'un import : aucune écriture ni interprétation implicite en paie. */
export const normaliserEnteteVariable = valeur => String(valeur ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const matricules = new Set(['matricule', 'employee matricule'])
const informations = new Set(['nom', 'prenom', 'departement', 'poste', 'classification', 'categorie', 'cnps', 'mode', 'mode paiement', 'envoyee', 'paye le', 'moyen de paiement', 'reference'])
const interdites = /\b(salaire|brut|net|cout employeur|total gains|total retenues|cotis|impot|irpp|heure|jours|absence)\b/

/** Les propositions ne sont jamais des confirmations. Les colonnes inconnues restent à qualifier. */
export function proposerColonnesVariables(entetes) {
  return entetes.map((nom, index) => {
    const cle = normaliserEnteteVariable(nom)
    if (matricules.has(cle)) return { index, nom, nature: 'matricule' }
    if (informations.has(cle) || interdites.test(cle)) return { index, nom, nature: 'ignorer', protegee: true }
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

/**
 * Lignes sous forme de tableaux pour ne pas perdre les en-têtes en double.
 * Aucun résultat n'est enregistrable s'il subsiste une erreur ou une colonne à définir.
 */
export function analyserVariablesPaie({ entetes, lignes, colonnes, employees }) {
  const erreurs = []
  const correspondances = colonnes.filter(c => c.nature === 'matricule')
  if (correspondances.length !== 1) erreurs.push('Choisissez exactement une colonne matricule.')
  if (colonnes.some(c => c.nature === 'a_definir')) erreurs.push('Définissez ou ignorez toutes les colonnes.')
  const protections = proposerColonnesVariables(entetes)
  if (colonnes.some(c => protections[c.index]?.protegee && c.nature !== 'ignorer')) erreurs.push('Les informations et résultats de paie ne sont pas des variables importables.')
  if (colonnes.length !== entetes.length || new Set(colonnes.map(c => c.index)).size !== entetes.length || colonnes.some(c => !Number.isInteger(c.index) || c.index < 0 || c.index >= entetes.length || c.nom !== entetes[c.index] || !['matricule', 'ignorer', 'gain', 'retenue', 'a_definir'].includes(c.nature))) erreurs.push('Correspondances de colonnes incohérentes.')
  const variables = colonnes.filter(c => ['gain', 'retenue'].includes(c.nature))
  if (!variables.length) erreurs.push('Aucune variable à importer.')
  const noms = variables.map(c => normaliserEnteteVariable(c.nom))
  if (noms.some(n => !n) || new Set(noms).size !== noms.length) erreurs.push('Les noms des variables doivent être uniques et renseignés.')
  if (variables.some(c => String(c.nom).trim().length > 100 || Array.from(String(c.nom)).some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127))) erreurs.push('Chaque libellé doit contenir au plus 100 caractères, sans caractère de contrôle.')
  const indexEmployes = new Map()
  for (const employe of employees) {
    const matricule = String(employe.matricule ?? '').trim().toLowerCase()
    if (matricule) indexEmployes.set(matricule, [...(indexEmployes.get(matricule) || []), employe])
  }
  const vus = new Set()
  let ignores = 0
  const resultat = []
  lignes.forEach((ligne, index) => {
    if (ligne.every(v => v === '' || v === null || v === undefined)) { ignores++; return }
    const matricule = String(ligne[correspondances[0]?.index] ?? '').trim()
    const texteLigne = ligne.map(v => normaliserEnteteVariable(v))
    if (!matricule && texteLigne.some(v => v === 'totaux' || v === 'total general')) { ignores++; return }
    const personnes = indexEmployes.get(matricule.toLowerCase()) || []
    const problemes = []
    if (personnes.length !== 1) problemes.push(personnes.length ? 'Matricule ambigu' : 'Matricule introuvable')
    if (matricule && vus.has(matricule.toLowerCase())) problemes.push('Matricule répété dans le fichier')
    if (matricule) vus.add(matricule.toLowerCase())
    const elements = []
    for (const colonne of variables) {
      const montant = montantVariable(ligne[colonne.index])
      if (montant === null || montant === 0) continue
      if (!montantVariableValide(montant)) { problemes.push(`${colonne.nom} : montant positif ou nul, avec au plus deux décimales et inférieur à 1 000 milliards`); continue }
      elements.push({ nom: colonne.nom, nature: colonne.nature, montant })
    }
    resultat.push({ numero: index + 2, matricule, employee: personnes.length === 1 ? personnes[0] : null, elements, problemes })
  })
  if (resultat.some(l => l.problemes.length)) erreurs.push('Corrigez toutes les lignes en erreur avant de continuer.')
  if (!resultat.some(l => l.elements.length)) erreurs.push('Aucun montant non nul à importer.')
  if (resultat.reduce((n, l) => n + l.elements.length, 0) > 2000) erreurs.push('Un lot ne peut pas dépasser 2000 éléments.')
  return { entetes, lignes: resultat, ignores, erreurs, valide: erreurs.length === 0 }
}
