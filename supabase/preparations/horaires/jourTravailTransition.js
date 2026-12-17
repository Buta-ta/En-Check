// Préparation du jour d'une ENTRÉE uniquement. Ne détermine ni l'existence
// d'une session ni l'appariement entrée/sortie, et n'active aucun parcours.
import { getPartsLocaux, isValidTimezone } from '../../../src/utils/timezoneUtils.js'
import { analyserParametresPointage } from './parametresCalcul.js'
import { revisionValide } from './revisionUtils.js'

export function jourEntreeTransition(donnees) {
  const { instant, fuseau, lecture } = donnees && typeof donnees === 'object' ? donnees : {}
  if (!isValidTimezone(fuseau)) return { etat: 'inconnu', raison: 'fuseau' }
  // Une chaîne sans décalage dépendrait du fuseau du navigateur : refuser.
  if (!(instant instanceof Date) && (typeof instant !== 'string' || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(instant))) {
    return { etat: 'inconnu', raison: 'instant' }
  }
  const date = instant instanceof Date ? instant : new Date(instant)
  if (!Number.isFinite(date.getTime())) return { etat: 'inconnu', raison: 'instant' }
  const local = getPartsLocaux(date, fuseau)
  const civil = local.jourISO
  const veilleDate = new Date(`${civil}T00:00:00Z`)
  if (!civil || !Number.isFinite(veilleDate.getTime())) return { etat: 'inconnu', raison: 'instant' }
  veilleDate.setUTCDate(veilleDate.getUTCDate() - 1)
  const veille = veilleDate.toISOString().slice(0, 10)
  const avant = lecture?.jours?.[veille], apres = lecture?.jours?.[civil]
  if (lecture?.etat !== 'disponible' || avant?.systeme !== 'versionne' || apres?.systeme !== 'versionne') {
    return { etat: 'inconnu', raison: 'source_transition' }
  }
  const p1 = avant.parametres, p2 = apres.parametres
  if (p1?.etat !== 'connu' || p2?.etat !== 'connu') return { etat: 'inconnu', raison: 'parametres' }
  if (!revisionValide(p1.revision, p1.source) || !revisionValide(p2.revision, p2.source)) {
    return { etat: 'inconnu', raison: 'revision' }
  }
  let analyse
  try {
    analyse = analyserParametresPointage({ etat: 'disponible', parametresParJour: { [veille]: p1, [civil]: p2 } }, { debut: veille, fin: civil })
  } catch { return { etat: 'inconnu', raison: 'parametres' } }
  if (analyse.etat !== 'disponible') return { etat: 'inconnu', raison: analyse.raison || 'parametres' }
  const jour = local.heures * 60 + local.minutes < analyse.basculeMinutes ? veille : civil
  const horaire = lecture.jours[jour].horaire
  if (!['connu', 'repos'].includes(horaire?.etat)) return { etat: 'inconnu', raison: 'horaire' }
  if (!revisionValide(horaire.revision, horaire.source)) return { etat: 'inconnu', raison: 'revision' }
  return { etat: 'connu', jour, basculeMinutes: analyse.basculeMinutes,
    revisionHoraire: { ...horaire.revision },
    revisionsParametres: { [veille]: { ...p1.revision }, [civil]: { ...p2.revision } } }
}
