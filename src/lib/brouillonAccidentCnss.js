// Brouillon de travail, pas formulaire CNSS ni déclaration transmise.
export const CHAMPS_COMPLEMENTAIRES_CNSS = Object.freeze([
  { cle: 'chantier', libelle: 'Chantier ou succursale', exemple: 'Site de Cotonou' },
  { cle: 'effectif', libelle: 'Effectif approximatif', exemple: '25' },
  { cle: 'nomJeuneFille', libelle: 'Nom de jeune fille', exemple: 'ADJOVI' },
  { cle: 'ancienneteProfession', libelle: 'Ancienneté dans la profession', exemple: '5 ans' },
  { cle: 'heuresEcoulees', libelle: 'Heures depuis la prise de travail', exemple: '2 h' },
  { cle: 'matinDebut', libelle: 'Matin · de', exemple: '8h' },
  { cle: 'matinFin', libelle: 'Matin · à', exemple: '12h' },
  { cle: 'apresMidiDebut', libelle: 'Après-midi · de', exemple: '14h' },
  { cle: 'apresMidiFin', libelle: 'Après-midi · à', exemple: '17h' },
  { cle: 'lieuAccident', libelle: 'Lieu de l’accident', exemple: 'Atelier, Cotonou' },
  { cle: 'travailEffectue', libelle: 'Travail effectué', exemple: 'Manutention' },
  { cle: 'lesions', libelle: 'Nature des lésions', exemple: 'Coupure' },
  { cle: 'siegeLesions', libelle: 'Siège et côté des lésions', exemple: 'Main droite' },
  { cle: 'elementMateriel', libelle: 'Élément matériel', exemple: 'Outil à main' },
  { cle: 'autresVictimes', libelle: 'Autres victimes', exemple: 'Non' },
  { cle: 'transport', libelle: 'Lieu de transport', exemple: 'Centre de santé' },
  { cle: 'hospitalisation', libelle: 'Hospitalisation', exemple: 'Non' },
  { cle: 'lieuHospitalisation', libelle: 'Lieu d’hospitalisation', exemple: 'Cotonou' },
  { cle: 'rapportPolice', libelle: 'Rapport de police ou gendarmerie', exemple: 'Non établi' },
  { cle: 'tiersNomAdresse', libelle: 'Tiers : nom et adresse', exemple: 'Nom, adresse' },
  { cle: 'tiersAssurance', libelle: 'Assurance du tiers', exemple: 'Nom de l’assurance' },
  { cle: 'maintienSalaire', libelle: 'Salaire maintenu', exemple: 'En totalité' },
  { cle: 'signataire', libelle: 'Nom et qualité du signataire', exemple: 'Nom, gérant' },
  { cle: 'lieuSignature', libelle: 'Lieu de signature', exemple: 'Cotonou' },
])

export const COLONNES_SALAIRES_CNSS = Object.freeze([
  ['echeance', 'Date de paie', 'JJ/MM/AAAA'], ['debut', 'Du', 'JJ/MM/AAAA'],
  ['fin', 'Au', 'JJ/MM/AAAA'], ['brut', 'Montant brut', '150000'],
  ['avantages', 'Avantages en nature', '10000'], ['frais', 'Frais professionnels', '5000'],
  ['versement', 'Date du versement différé', 'JJ/MM/AAAA'], ['differeDebut', 'Différé du', 'JJ/MM/AAAA'],
  ['differeFin', 'Différé au', 'JJ/MM/AAAA'], ['differeMontant', 'Montant différé', '20000'],
])

function valeur(v) {
  return typeof v === 'string' && v.trim() ? v.trim() : 'Non renseigné / à vérifier'
}
function fiche(champ) {
  if (champ?.statut === 'saisi') return `${valeur(champ.valeur)} [saisi pour cette déclaration]`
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
    'Relire les informations avant de générer le formulaire officiel.',
    'Les informations des fiches sont actuelles et doivent être confirmées pour la date de l’accident.',
    '', 'EMPLOYEUR ET VICTIME',
    `Employeur : ${fiche(e.nom)}`,
    `Profession employeur : ${fiche(e.profession)}`,
    `Adresse postale employeur : ${fiche(e.adressePostale)}`,
    `Téléphone employeur : ${fiche(e.telephone)}`,
    `Numéro CNSS employeur : ${fiche(e.numeroCnss)}`,
    `Nom : ${fiche(s.nom)}`,
    `Prénoms : ${fiche(s.prenoms)}`,
    `Numéro CNSS salarié : ${fiche(s.numeroCnss)}`,
    `Sexe : ${fiche(s.sexe)}`,
    `Pays d’origine : ${fiche(s.paysOrigine)}`,
    `Qualification : ${fiche(s.qualification)}`,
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
    `Suite probable : ${({ sans_arret: 'Sans arrêt', arret_plus_24h: 'Arrêt supérieur à 24 h', deces: 'Décès immédiat' })[complements.suiteProbable] || 'Non renseigné / à vérifier'}`,
    ...CHAMPS_COMPLEMENTAIRES_CNSS.map(champ => `${champ.libelle} : ${valeur(complements[champ.cle])}`),
    '', 'SALAIRES DE RÉFÉRENCE',
    ...[1, 2, 3, 4].flatMap(ligne => [
      `Paie ${ligne} :`,
      ...COLONNES_SALAIRES_CNSS.map(([cle, libelle]) => `${libelle} : ${valeur(complements[`salaire${ligne}_${cle}`])}`),
    ]),
    '', 'Le contenu ne prouve ni une déclaration ni son enregistrement auprès de la CNSS.',
  ]
  return lignes.join('\n')
}
