import { sourcesConventions, versionsConventions, reperesConventions } from './referentielConventions'

// Simulation documentaire isolée : aucun accès réseau, stockage ou calcul de paie.
// Les résultats sont des pistes de vérification, jamais une décision juridique.

const SOURCE_GENERALE = 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/'
const SOURCE_ABSU = 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/accord-d-etablissement-applicable-entre-l-agence-b-ninoise-du-service-universel-des-communications-electroniques-et-de-la-poste-absu-cep-et-les-travailleurs-de-l-absu-cep---2014/'

function dateValide(valeur) {
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return false
  const date = new Date(`${valeur}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === valeur
}

/**
 * Contrôle de couverture d'une période entière ; fin null = inconnue, pas infinie.
 * Les bornes sont inclusives. Une date invalide ou une période incohérente
 * ne permet aucune conclusion et ne donne jamais le statut « couverte ».
 */
export function controlePeriodeConvention({ debut, fin, effet, finEffet } = {}) {
  if (![debut, fin, effet].every(dateValide) || (finEffet != null && !dateValide(finEffet))) {
    return { etat: 'a_verifier', motif: 'Date manquante ou invalide.' }
  }
  if (debut > fin || (finEffet != null && effet > finEffet)) {
    return { etat: 'a_verifier', motif: 'Période incohérente.' }
  }
  if (fin < effet || (finEffet != null && debut > finEffet)) {
    return { etat: 'hors_periode_documentee', motif: 'Période hors des bornes indiquées.' }
  }
  if (debut < effet || (finEffet != null && fin > finEffet)) {
    return { etat: 'periode_mixte', motif: 'La période chevauche une borne indiquée ; examen nécessaire.' }
  }
  if (finEffet == null) {
    return { etat: 'a_verifier', motif: 'Fin de validité inconnue : la couverture complète ne peut pas être établie.' }
  }
  return { etat: 'dans_bornes_indiquees', motif: 'Dans les bornes indiquées ; cela ne prouve pas l’applicabilité.' }
}

/**
 * Deux scénarios fictifs explicites, sans montants ni détermination automatique
 * d'applicabilité. Les paramètres ne sont jamais mutés ni conservés.
 */
export function simulerDossierConvention({ scenario, debut, fin } = {}) {
  if (!['en_nous_sans_convention_propre', 'absu_historique'].includes(scenario)) {
    return { ok: false, erreur: 'Choisir un scénario fictif connu.', sansEffetPaie: true }
  }
  if (!dateValide(debut) || !dateValide(fin) || debut > fin) {
    return { ok: false, erreur: 'Renseigner une période valide et ordonnée.', sansEffetPaie: true }
  }
  if (scenario === 'en_nous_sans_convention_propre') {
    return {
      ok: true, scenario, periode: { debut, fin }, sansEffetPaie: true,
      contexte: 'EN NOUS est fictive ; aucune convention propre déclarée ne prouve l’absence d’autres textes.',
      pistes: [{ titre: 'Convention générale du travail 2005', source: SOURCE_GENERALE, etat: 'a_verifier' }],
      limites: ['Champ, version et avenants à vérifier.', 'Aucun minimum ni montant de paie calculé.'],
    }
  }
  return {
    ok: true, scenario, periode: { debut, fin }, sansEffetPaie: true,
    contexte: 'Exemple historique fictif ABSU-CEP, non attribué à EN NOUS.',
    controlePeriode: controlePeriodeConvention({ debut, fin, effet: '2015-01-01', finEffet: null }),
    pistes: [{ titre: 'Accord ABSU-CEP — transcription historique', source: SOURCE_ABSU, etat: 'a_verifier' }],
    limites: [
      'Prise d’effet du 1er janvier 2015 selon la transcription ; devenir et modifications non établis.',
      'La grille historique et ses anomalies apparentes ne permettent aucun calcul automatique.',
    ],
  }
}

/**
 * État documentaire d'un repère choisi explicitement, sans application ni
 * calcul. Une version absente, un contexte absent ou une fin inconnue ne
 * devient jamais une présomption de couverture juridique.
 */
export function simulerRepereConvention({ versionId, contexte, debut, fin } = {}) {
  // Référentiel statique préparatoire, pas la base ni un profil d'entreprise.
  const version = versionsConventions.find((item) => item.id === versionId)
  if (!version || !['heures_supplementaires', 'classification', 'minima', 'primes', 'conges', 'autre'].includes(contexte)) {
    return { ok: false, erreur: 'Version ou contexte non disponible dans cet inventaire.', sansEffetPaie: true }
  }
  if (!dateValide(debut) || !dateValide(fin) || debut > fin) {
    return { ok: false, erreur: 'Renseigner une période valide et ordonnée.', sansEffetPaie: true }
  }
  const source = sourcesConventions.find((item) => item.id === version.sourceId)
  const reperes = reperesConventions.filter((item) => item.versionId === version.id && item.contexte === contexte)
  const periode = controlePeriodeConvention({ debut, fin, effet: version.debut, finEffet: version.fin })
  return {
    ok: true, sansEffetPaie: true, version: version.titre, contexte, periode,
    source: source ? { titre: source.titre, url: source.url, nature: source.nature, limites: source.limites, referenceComplementaire: source.referenceComplementaire || null } : null,
    reperes: reperes.map(({ articles, etat, note }) => ({ articles, etat, note })),
    avertissement: 'Inventaire incomplet : ni applicabilité, ni conformité, ni montant ne sont établis.',
  }
}

/** Lecture documentaire d'un profil déclaré, sans établir son applicabilité. */
export function examinerProfilConvention({ profile, countryCode, contexte, debut, fin } = {}) {
  if (!profile) return { ok: false, erreur: 'Aucun profil chargé : enregistrez un profil avant cet examen.', sansEffetPaie: true }
  if (!countryCode || profile.country_code !== countryCode) return { ok: false, erreur: 'Le pays du profil ne correspond pas au pays actuel : vérifiez le profil.', sansEffetPaie: true }
  if (!dateValide(debut) || !dateValide(fin) || debut > fin) return { ok: false, erreur: 'Renseigner une période valide et ordonnée.', sansEffetPaie: true }
  if (!['heures_supplementaires', 'classification', 'minima', 'primes', 'conges', 'autre'].includes(contexte)) return { ok: false, erreur: 'Choisissez un contexte à examiner.', sansEffetPaie: true }
  const versionId = profile.profile_type === 'catalogue' ? profile.catalogue_key : profile.profile_type === 'personnalise' ? profile.model_key : null
  const version = versionsConventions.find((item) => item.id === versionId && item.pays === countryCode)
  const repere = version ? simulerRepereConvention({ versionId, contexte, debut, fin }) : null
  return {
    ok: true, sansEffetPaie: true, nom: profile.convention_name, type: profile.profile_type,
    periode: { debut, fin }, repere,
    modele: profile.profile_type === 'personnalise' && Boolean(version),
    limite: version ? 'Référence documentaire déclarée ; son champ, sa version et son applicabilité restent à vérifier.' : 'Aucune référence exploitable dans cet inventaire pour ce profil ; cela ne prouve pas l’absence de disposition.',
  }
}
