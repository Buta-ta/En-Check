/**
 * Inventaire documentaire préparatoire, non branché à la paie.
 * Une transcription lue n'est ni une règle juridiquement validée, ni une
 * décision d'applicabilité. Les fins inconnues restent inconnues.
 */
export const sourcesConventions = Object.freeze([
  { id: 'bj-cct-2005-transcription', pays: 'BJ', nature: 'transcription', titre: 'Convention collective générale du travail, 2005', url: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/', preuve: 'lecture_partielle', limites: 'Copie signée, modifications et applicabilité à vérifier.', referenceComplementaire: { titre: 'Notice NATLEX · CCT 2005', url: 'https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=73371', limites: 'Notice bibliographique distincte, pas copie signée ni preuve de la version applicable.' } },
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

// Correspondances documentaires volontairement étroites : un mot proche ou une
// entreprise du même grand secteur ne suffit pas à établir une correspondance.
export function suggestionsConventions(pays, secteur) {
  if (pays !== 'BJ') return []
  const resultat = [{ titre: 'Convention collective générale du travail · 2005', motif: 'Repère général pour le Bénin ; son champ et son actualité restent à vérifier pour votre entreprise.', url: sourcesConventions[0].url, limites: sourcesConventions[0].limites }]
  const valeur = (secteur || '').trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ')
  if (['presse', 'presse ecrite', 'entreprise de presse'].includes(valeur)) resultat.push({ titre: 'Convention du personnel de la presse · 2008', motif: 'Le secteur déclaré évoque la presse, visée par le texte transcrit ; l’activité réelle et les personnes concernées restent à vérifier.', url: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/la-convention-collective-applicable-au-personnel-de-la-presse-en-republique-du-benin/', limites: 'Transcription historique ; copie signée et version ultérieure signalée en 2017 non vérifiées.' })
  if (['manutention portuaire', 'acconage'].includes(valeur)) resultat.push({ titre: 'Convention de la manutention portuaire · date non établie', motif: 'Le secteur déclaré évoque les activités d’acconage et de manutention mentionnées dans le texte.', url: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/convention-collective-nationale-manutention-portuaire/', limites: 'Transcription avec dates et signatures laissées en blanc ; statut, entrée en vigueur et annexes à vérifier.' })
  if (['banque', 'banques', 'etablissement financier', 'etablissements financiers'].includes(valeur)) resultat.push({ titre: 'Banques et établissements financiers · piste de recherche', motif: 'Le secteur déclaré correspond au domaine évoqué dans cette information de presse.', url: 'https://lepatriotebenin.com/index.php/2026/09/03/nouvelle-convention-collective-des-banques-au-benin-la-date-dentree-en-vigueur-divise/', lien: 'Lire l’article de presse ↗', limites: 'Article de presse, pas le texte signé : date d’effet contestée, version, champ et extension à vérifier. Aucun droit ni taux ne peut en être déduit.' })
  if (['assurance', 'assurances', 'compagnie d assurance', 'compagnie d’assurances'].includes(valeur)) resultat.push({ titre: 'Assurances · projet signalé en 2024', motif: 'Le secteur déclaré correspond au marché des assurances évoqué par l’association professionnelle.', url: 'https://asabenin.org/2024/11/20/une-etape-cle-pour-la-validation-de-la-convention-collective-du-travail/', lien: 'Lire l’annonce professionnelle ↗', limites: 'Annonce d’un projet, pas une convention signée : signatures, visa, évolution et champ à vérifier. Ne prouve ni son application ni l’absence de texte ultérieur.' })
  return resultat
}
