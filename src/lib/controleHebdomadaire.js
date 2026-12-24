const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/
const TOLERANCE_HEURES = 0.011

function dateISOValide(value) {
  if (typeof value !== 'string' || !DATE_ISO.test(value)) return false
  const [annee, mois, jour] = value.split('-').map(Number)
  const date = new Date(Date.UTC(annee, mois - 1, jour))
  return date.getUTCFullYear() === annee
    && date.getUTCMonth() === mois - 1
    && date.getUTCDate() === jour
}

function cleEstUneSemaineComplete(debut, fin) {
  if (!dateISOValide(debut) || !dateISOValide(fin)) return false
  const lundi = new Date(`${debut}T00:00:00.000Z`)
  const dimanche = new Date(`${fin}T00:00:00.000Z`)
  return lundi.getUTCDay() === 1
    && dimanche.getUTCDay() === 0
    && (dimanche.getTime() - lundi.getTime()) === 6 * 24 * 60 * 60 * 1000
}

function nombrePositif(value) {
  if (value === null || value === undefined || value === '') return null
  const nombre = Number(value)
  return Number.isFinite(nombre) && nombre > 0 ? nombre : null
}

function nonVerifie(raison, details = raison, extra = {}) {
  return {
    etat: 'non_verifie',
    libelle: 'Non vérifié',
    resume: raison,
    details,
    heures: null,
    seuil: null,
    depassement: null,
    source: null,
    ...extra,
  }
}

/**
 * Vérifie si le résultat hebdomadaire affiché peut réellement recevoir un
 * verdict. La fonction est volontairement stricte : une valeur manquante,
 * une règle non datée ou un indicateur contradictoire ne devient jamais
 * « aucun dépassement ».
 *
 * Le verdict porte sur les heures enregistrées comparées au seuil d'alerte
 * appliqué à cette semaine — pas sur l'exhaustivité des badgeages ni sur la
 * conformité juridique.
 */
export function evaluerControleSemaine({ semaine, plafond } = {}) {
  if (!semaine) {
    return nonVerifie(
      'Le calcul de cette semaine n’est pas disponible.',
      'Aucune donnée hebdomadaire n’a été transmise pour cette période.',
    )
  }

  const debut = semaine.debut
  const fin = semaine.fin
  if (!cleEstUneSemaineComplete(debut, fin)) {
    return nonVerifie(
      'Les dates de cette période ne permettent pas de confirmer une semaine complète.',
      'Les bornes transmises ne correspondent pas à une semaine complète du lundi au dimanche.',
    )
  }

  const aujourdHui = dateISOValide(plafond?.aujourd_hui) ? plafond.aujourd_hui : null
  const semaineAVenir = aujourdHui
    ? debut > aujourdHui
    : semaine.a_venir === true

  if (semaineAVenir) {
    return {
      etat: 'a_venir',
      libelle: 'À venir',
      resume: 'Cette semaine n’a pas encore commencé : il n’y a rien à vérifier pour l’instant.',
      details: 'Le contrôle ne peut être effectué qu’après l’enregistrement des heures de la semaine.',
      heures: null,
      seuil: null,
      depassement: null,
      source: null,
    }
  }

  if (aujourdHui && fin >= aujourdHui && semaine.a_venir === true) {
    return nonVerifie(
      'Les dates et l’état de cette semaine ne concordent pas : aucun verdict n’est prononcé.',
      'La période est marquée « à venir » alors que sa date de début est déjà atteinte.',
    )
  }

  if (semaine.regle_resolue !== true) {
    const motif = String(semaine.motif || '')
    const raison = /non confirm[ée]/i.test(motif)
      ? 'Le seuil historique de cette semaine n’est pas confirmé : aucun verdict n’est prononcé.'
      : /r[eè]gle n.a pu être r[eé]solue|sans règle résolue/i.test(motif)
        ? 'La règle applicable à cette semaine n’a pas pu être résolue : aucun verdict n’est prononcé.'
        : 'La règle applicable à cette semaine n’est pas confirmée : aucun verdict n’est prononcé.'
    return nonVerifie(raison, motif || raison)
  }

  const lundiRegle = semaine.lundi_regle || debut
  if (lundiRegle !== debut) {
    return nonVerifie(
      'La règle n’est pas rattachée au lundi de cette semaine : aucun verdict n’est prononcé.',
      'Une semaine est évaluée avec la règle en vigueur à son propre lundi. La date de règle reçue ne correspond pas au début de la période affichée.',
    )
  }

  const resolutions = Array.isArray(plafond?.seuils_par_semaine)
    ? plafond.seuils_par_semaine.filter((resolution) => resolution?.lundi_regle === lundiRegle)
    : null

  if (!resolutions) {
    return nonVerifie(
      'La résolution datée du seuil n’est pas disponible pour cette semaine.',
      'Le calcul doit confirmer quelle règle s’appliquait au lundi de cette semaine avant de prononcer un résultat.',
    )
  }
  if (resolutions.length !== 1 || resolutions[0]?.resolu !== true) {
    return nonVerifie(
      'La règle applicable à cette semaine n’est pas confirmée : aucun verdict n’est prononcé.',
      'La résolution hebdomadaire doit être présente une seule fois et être marquée comme résolue.',
    )
  }

  const resolution = resolutions[0]
  const seuil = nombrePositif(semaine.seuil_applique)
  const seuilResolue = nombrePositif(resolution.seuil)
  if (seuil === null || seuilResolue === null) {
    return nonVerifie(
      'Aucun seuil d’alerte applicable n’est confirmé pour cette semaine.',
      'Une valeur proposée ou globale ne suffit pas : le seuil doit être effectivement appliqué et résolu pour cette semaine.',
    )
  }
  if (Math.abs(seuil - seuilResolue) > TOLERANCE_HEURES
    || (semaine.seuil_source && resolution.source && semaine.seuil_source !== resolution.source)) {
    return nonVerifie(
      'Les données du seuil ne concordent pas : aucun verdict n’est prononcé.',
      'Le seuil appliqué à la semaine doit correspondre à la résolution datée de sa règle.',
    )
  }

  const heures = semaine.heures === null || semaine.heures === undefined || semaine.heures === ''
    ? NaN
    : Number(semaine.heures)
  if (!Number.isFinite(heures) || heures < 0 || typeof semaine.depasse !== 'boolean') {
    return nonVerifie(
      'Les heures ou le résultat de cette semaine ne sont pas suffisamment renseignés.',
      'Il faut un total d’heures et un résultat calculé pour confirmer le contrôle.',
    )
  }

  const depasse = heures > seuil
  const depassement = depasse ? Math.round((heures - seuil) * 100) / 100 : 0
  const depassementEnregistre = semaine.depassement_heures === null
    || semaine.depassement_heures === undefined
    || semaine.depassement_heures === ''
    ? NaN
    : Number(semaine.depassement_heures)
  if (semaine.depasse !== depasse
    || !Number.isFinite(depassementEnregistre)
    || Math.abs(depassementEnregistre - depassement) > TOLERANCE_HEURES) {
    return nonVerifie(
      'Les heures, le seuil et le résultat calculé ne concordent pas : aucun verdict n’est présenté.',
      'Le résultat reçu a été comparé de nouveau aux heures enregistrées et au seuil daté. Les indicateurs ne correspondent pas ; cette semaine reste non vérifiée.',
    )
  }

  const joursEchues = Number(semaine.joursEchues)
  const joursDansLaPeriode = Number(semaine.joursDansLaPeriode)
  const joursComplets = Number.isInteger(joursEchues)
    && Number.isInteger(joursDansLaPeriode)
    && joursEchues === 7
    && joursDansLaPeriode === 7
    && semaine.partielle === false
    && semaine.a_venir === false
  const semaineTerminee = Boolean(aujourdHui && fin < aujourdHui)
  const complet = joursComplets && semaineTerminee
  const donneesMesurees = { heures, seuil, depassement, source: semaine.seuil_source || resolution.source || null }

  if (depasse && complet) {
    return {
      etat: 'verifie_depassement',
      libelle: 'Vérifié',
      resume: `${heures} h enregistrées : dépassement de ${depassement} h du seuil d’alerte.`,
      details: 'La semaine est terminée et la règle datée, les heures et le résultat concordent. Ce constat porte sur les pointages enregistrés ; il ne prouve ni leur exhaustivité ni une conformité juridique.',
      ...donneesMesurees,
    }
  }

  if (depasse) {
    return {
      etat: 'depassement_en_cours',
      libelle: 'Dépassement constaté',
      resume: `${heures} h enregistrées : le seuil est déjà dépassé de ${depassement} h. La semaine n’est pas terminée.`,
      details: 'Un dépassement du seuil est déjà constaté sur les heures enregistrées. La semaine reste en cours ; ce constat ne prouve ni l’exhaustivité des badgeages ni une conformité juridique.',
      ...donneesMesurees,
    }
  }

  if (complet) {
    return {
      etat: 'verifie_sans_depassement',
      libelle: 'Vérifié',
      resume: `${heures} h enregistrées : aucun dépassement du seuil d’alerte n’a été constaté.`,
      details: 'La semaine est terminée et la règle datée, les heures et le résultat concordent. Ce constat porte sur les pointages enregistrés ; il ne prouve ni leur exhaustivité ni une conformité juridique.',
      ...donneesMesurees,
    }
  }

  const estEnCours = Boolean(aujourdHui && debut <= aujourdHui && aujourdHui <= fin)
  if (estEnCours) {
    return {
      etat: 'non_verifie',
      libelle: 'Non vérifié',
      resume: 'Vérification en fin de semaine.',
      details: `${heures} h sont enregistrées pour une semaine encore en cours. L’absence de dépassement à ce stade n’est pas un verdict final.`,
      ...donneesMesurees,
    }
  }

  const compteJours = Number.isInteger(joursEchues) ? ` (${joursEchues}/7 jours échus)` : ''
  return {
    etat: 'non_verifie',
    libelle: 'Non vérifié',
    resume: `Cette semaine n’est couverte que partiellement${compteJours} : aucun verdict n’est prononcé.`,
    details: 'La période est passée ou sa date de référence est indisponible, et les sept jours ne sont pas tous confirmés comme échus et couverts. Le calcul ne peut pas conclure à l’absence de dépassement.',
    ...donneesMesurees,
  }
}
