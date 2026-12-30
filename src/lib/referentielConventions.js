/**
 * Inventaire documentaire préparatoire, non branché à la paie.
 * Une transcription lue n'est ni une règle juridiquement validée, ni une
 * décision d'applicabilité. Les fins inconnues restent inconnues.
 */
export const sourcesConventions = Object.freeze([
  { id: 'bj-cct-2005-transcription', pays: 'BJ', nature: 'transcription', titre: 'Convention collective générale du travail, 2005', url: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/', preuve: 'lecture_partielle', limites: 'Copie signée, modifications et applicabilité à vérifier.' },
  { id: 'bj-absu-2014-transcription', pays: 'BJ', nature: 'transcription', titre: 'Accord d’établissement ABSU-CEP, 2014', url: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/accord-d-etablissement-applicable-entre-l-agence-b-ninoise-du-service-universel-des-communications-electroniques-et-de-la-poste-absu-cep-et-les-travailleurs-de-l-absu-cep---2014/', preuve: 'lecture_partielle', limites: 'Accord historique propre à cet établissement ; copie signée et devenir non vérifiés.' },
])

export const versionsConventions = Object.freeze([
  { id: 'bj-cct-2005', pays: 'BJ', titre: 'Convention collective générale du travail', version: 'Texte transcrit du 30 décembre 2005', sourceId: 'bj-cct-2005-transcription', debut: '2005-12-30', fin: null, finStatut: 'inconnue', champ: 'Champ et applicabilité à vérifier pour chaque entreprise.' },
  { id: 'bj-absu-2014', pays: 'BJ', titre: 'Accord d’établissement ABSU-CEP', version: 'Texte transcrit du 17 décembre 2014', sourceId: 'bj-absu-2014-transcription', debut: '2015-01-01', fin: null, finStatut: 'inconnue', champ: 'Établissement ABSU-CEP ; devenir et modifications non établis.' },
])

// Repères documentaires uniquement : aucune valeur exploitable en calcul.
export const reperesConventions = Object.freeze([
  { id: 'cct-hs', versionId: 'bj-cct-2005', contexte: 'heures_supplementaires', articles: '66', etat: 'a_verifier', note: 'Décompte hebdomadaire, majorations et diviseur transcrits ; articulation légale et cas à vérifier.' },
  { id: 'cct-classification', versionId: 'bj-cct-2005', contexte: 'classification', articles: '60, 63, 83', etat: 'a_verifier', note: 'Classification et annexes de branche ; aucune grille actuelle certifiée.' },
  { id: 'cct-primes', versionId: 'bj-cct-2005', contexte: 'primes', articles: '65, 68', etat: 'a_verifier', note: 'Ancienneté et renvois aux annexes ; conditions et assiettes à vérifier.' },
  { id: 'absu-classification', versionId: 'bj-absu-2014', contexte: 'classification', articles: '5–7, 49–50 et annexes', etat: 'a_verifier', note: 'Grille historique propre à l’établissement ; ne pas extrapoler.' },
  { id: 'absu-primes', versionId: 'bj-absu-2014', contexte: 'primes', articles: '27–34', etat: 'a_verifier', note: 'Clauses et non-cumuls à examiner dans leur contexte.' },
])
