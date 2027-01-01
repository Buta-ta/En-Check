// Brouillon de travail, pas formulaire CNSS ni déclaration transmise.
export const CHAMPS_COMPLEMENTAIRES_CNSS = Object.freeze([
  { cle: 'chantier', libelle: 'Chantier ou succursale d’attache' },
  { cle: 'effectif', libelle: 'Effectif approximatif de l’établissement au moment des faits' },
  { cle: 'nomJeuneFille', libelle: 'Nom de jeune fille, si applicable' },
  { cle: 'paysOrigine', libelle: 'Pays d’origine' },
  { cle: 'sexe', libelle: 'Sexe, selon la déclaration' },
  { cle: 'ancienneteProfession', libelle: 'Ancienneté dans la profession' },
  { cle: 'qualification', libelle: 'Qualification professionnelle' },
  { cle: 'horaires', libelle: 'Horaires de travail et temps écoulé depuis la prise du travail' },
  { cle: 'lieuAccident', libelle: 'Lieu précis de l’accident' },
  { cle: 'travailEffectue', libelle: 'Nature du travail au moment des faits' },
  { cle: 'lesions', libelle: 'Nature des lésions' },
  { cle: 'siegeLesions', libelle: 'Siège des lésions et côté' },
  { cle: 'elementMateriel', libelle: 'Élément matériel' },
  { cle: 'autresVictimes', libelle: 'Autres victimes' },
  { cle: 'transportHospitalisation', libelle: 'Lieu de transport et hospitalisation éventuelle' },
  { cle: 'suiteProbable', libelle: 'Suite probable et date de l’arrêt si connue' },
  { cle: 'rapportPolice', libelle: 'Rapport de police ou gendarmerie et auteur' },
  { cle: 'tiers', libelle: 'Tiers éventuel : nom, adresse et assurance' },
  { cle: 'salaires', libelle: 'Salaires de référence, périodes, versements, primes et avantages' },
  { cle: 'maintienSalaire', libelle: 'Maintien éventuel du salaire' },
  { cle: 'signataire', libelle: 'Nom, qualité du signataire et lieu de signature' },
])

function valeur(v) {
  return typeof v === 'string' && v.trim() ? v.trim() : 'Non renseigné / à vérifier'
}
function fiche(champ) {
  if (champ?.statut === 'a_confirmer') return `${valeur(champ.valeur)} [fiche actuelle — à confirmer]`
  if (champ?.statut === 'conflit') return 'Valeurs en conflit — à vérifier'
  if (champ?.statut === 'indisponible') return 'Lecture indisponible'
  return 'Non renseigné dans la fiche'
}

export function texteBrouillonAccidentCnss({ identites, accident, complements = {} } = {}) {
  const e = identites?.employeur || {}
  const s = identites?.victime || {}
  const a = accident || {}
  const lignes = [
    'BROUILLON DE PRÉPARATION — DÉCLARATION D’ACCIDENT CNSS BÉNIN',
    'Document de travail non officiel. Ce brouillon ne transmet aucune déclaration.',
    'Relire les informations et compléter le formulaire officiel CNSS séparément.',
    'Les informations des fiches sont actuelles et doivent être confirmées pour la date de l’accident.',
    '', 'EMPLOYEUR ET VICTIME',
    `Employeur : ${fiche(e.nom)}`,
    `Adresse postale employeur : ${fiche(e.adressePostale)}`,
    `Téléphone employeur : ${fiche(e.telephone)}`,
    `Numéro CNSS employeur : ${fiche(e.numeroCnss)}`,
    `Nom : ${fiche(s.nom)}`,
    `Prénoms : ${fiche(s.prenoms)}`,
    `Date de naissance : ${fiche(s.naissance)}`,
    `Adresse postale salarié : ${fiche(s.adressePostale)}`,
    `Date d’embauche : ${fiche(s.embauche)}`,
    `Poste, profession à confirmer : ${fiche(s.profession)}`,
    '', 'FAITS RENSEIGNÉS DANS LA SAISIE EN COURS',
    `Date et heure de l’accident : ${valeur(a.survenu_le)}`,
    `Date et heure d’information de l’employeur : ${valeur(a.informe_le)}`,
    `Nature de l’accident : ${valeur(a.nature)}`,
    `Circonstances : ${valeur(a.circonstances)}`,
    `Gravité enregistrée : ${valeur(a.gravite)}`,
    `Début de l’arrêt renseigné : ${valeur(a.debut_arret)}`,
    `Fin de l’arrêt renseigné : ${valeur(a.fin_arret)}`,
    `Témoins : ${valeur(a.temoins)}`,
    '', 'COMPLÉMENTS À RELIRE',
    ...CHAMPS_COMPLEMENTAIRES_CNSS.map(champ => `${champ.libelle} : ${valeur(complements[champ.cle])}`),
    '', 'Le contenu ne prouve ni une déclaration ni son enregistrement auprès de la CNSS.',
  ]
  return lignes.join('\n')
}
