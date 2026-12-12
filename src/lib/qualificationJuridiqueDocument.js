import { fichePays, sourcePays } from '../data/pays'
import { reglesPays } from './conformiteTempsTravail'
import { DOMAINE_CONTRAT } from './contratTravail'
import { PREUVE, sourceFondeRegle } from './socleJuridique'

export const TYPES_DOCUMENTS_JURIDIQUES = Object.freeze([
  { value: 'cdd', label: 'Contrat à durée déterminée (CDD)' },
  { value: 'cdi', label: 'Contrat à durée indéterminée (CDI)' },
  { value: 'temps_partiel', label: 'Contrat à temps partiel' },
  { value: 'clause_essai', label: 'Clause de période d’essai' },
  { value: 'autre', label: 'Autre document contractuel' },
])

const libelleType = (type) => TYPES_DOCUMENTS_JURIDIQUES.find((item) => item.value === type)?.label || null

/**
 * Résout le seul repère juridique activé dans cette première tranche.
 * La qualification vient d'une saisie administrative explicite, jamais du
 * nom du fichier ni de la famille documentaire du coffre.
 */
export function contexteJuridiqueDocument({ codePays, typeDocument } = {}) {
  if (!typeDocument) {
    return {
      etat: 'non_qualifie',
      message: 'La nature juridique du document n’a pas été déclarée. Aucune règle n’est associée automatiquement.',
    }
  }

  if (typeDocument !== 'cdd') {
    return {
      etat: 'hors_perimetre',
      typeDocument,
      libelleType: libelleType(typeDocument),
      message: 'Aucun guide contextuel vérifié n’est encore disponible pour ce type. Cela ne signifie pas qu’aucune règle ne s’applique.',
    }
  }

  const pays = String(codePays || '').trim().toUpperCase()
  if (!pays) {
    return {
      etat: 'pays_manquant',
      typeDocument,
      libelleType: libelleType(typeDocument),
      message: 'Pays de l’entreprise non renseigné : le produit ne peut pas choisir la règle applicable.',
    }
  }

  if (pays !== 'BJ') {
    return {
      etat: 'pays_non_couvert',
      typeDocument,
      libelleType: libelleType(typeDocument),
      message: `Aucun guide CDD vérifié n’est activé pour le pays ${pays}. Aucune règle béninoise n’est appliquée.`,
    }
  }

  const fiche = fichePays(pays)
  const obligation = fiche?.obligations?.find((item) => item.domaine === DOMAINE_CONTRAT)
  const regle = reglesPays(pays, DOMAINE_CONTRAT).find((item) => item.cle === 'cdd_terme')
  const source = sourcePays(pays, 'loi_2017_05')
  const preuve = sourceFondeRegle(source)

  if (!obligation || !regle || !source || source.preuve !== PREUVE.LU || !preuve.ok) {
    return {
      etat: 'preuve_insuffisante',
      typeDocument,
      libelleType: libelleType(typeDocument),
      message: preuve.motif || 'La règle ou sa source n’est pas suffisamment établie pour être affichée.',
    }
  }

  return {
    etat: 'regle_disponible',
    typeDocument,
    libelleType: libelleType(typeDocument),
    pays,
    regle,
    source,
    statutPreuve: source.preuve,
    avertissement: 'Ce repère ne vérifie ni le contenu du fichier, ni le contrat individuel, ni la validité de sa signature.',
    action: 'En attendant la validation juridique et technique du parcours de signature électronique pour ce cas, suivez le circuit papier prévu par votre organisation.',
  }
}
