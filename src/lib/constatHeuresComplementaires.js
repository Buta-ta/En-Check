// src/lib/constatHeuresComplementaires.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 190 — CE QUE LE CONTRAT CHANGE AU CONSTAT DES HEURES SUP
// ═══════════════════════════════════════════════════════════════════════════
//
// POURQUOI CE MODULE EXISTE, ET POURQUOI IL NE VIT PAS DANS LA PAGE
// ───────────────────────────────────────────────────────────────────────────
// La page des heures supplémentaires reçoit des lignes DÉJÀ CALCULÉES, jour
// par jour, par le moteur. Elle n'a donc aucune semaine à reconstruire : elle
// a un total de secondes par salarié, et c'est tout.
//
// Une règle de droit ne s'écrit pas dans un écran. Ce module prend ces lignes,
// les regroupe par salarié, et rend un CONSTAT lisible : combien d'heures sont
// complémentaires, combien sont supplémentaires, et si l'employeur sort du
// cadre fixé par l'arrêté n° 469 du 31 décembre 2004.
//
// ⚠️ CE MODULE NE VALORISE RIEN. Aucun taux, aucun montant, aucun salaire.
//    Le taux de majoration des heures complémentaires n'est fixé par aucun
//    texte national béninois lu : il relève de la convention collective de
//    branche. Un module qui écrirait « letaux = 10 » inventerait une règle.
// ═══════════════════════════════════════════════════════════════════════════

import { controlerSemaines, baremeHebdomadaire } from './decompteHebdomadaire'
import { reglesPays, DOMAINE_HS } from './conformiteTempsTravail'
import { verifierTauxPayable } from './valorisationHeuresComplementaires'
import { fraicheurDUneSource } from './fraicheurDeLaPreuve'

/**
 * Le constat par salarié, à partir des lignes déjà calculées de l'écran.
 *
 * @param {object} options
 * @param {Array} options.lignes  lignes de l'écran : `{ employee, dateStr, totalSecondes }`
 * @param {Map}   options.paysParEntreprise  `enterpriseId → code pays`
 * @param {Map}   [options.heuresContractuellesParEmploye]
 *        `employeeId → heures par SEMAINE`. Absent = durée inconnue.
 * @returns {{parEmploye: Array, total: object, aQuelqueChose: boolean}}
 */
export function constatHeuresComplementaires({
  lignes = [],
  paysParEntreprise = new Map(),
  heuresContractuellesParEmploye = new Map(),
  /*  ⚖️ ROUND 193 — LE CONSTAT DOIT SAVOIR SI UN TAUX EXISTE.
      ⚠️ CE QU'IL DISAIT AVANT, ET QUI N'EST PLUS VRAI : « le produit ne calcule
         aucun montant pour ces heures ». Depuis le round 192, il en calcule un
         — quand un taux fondé existe. Laisser cette phrase ferait dire à un
         encadré le contraire du bulletin, sur le même écran.
      ⚠️ `null` = aucun taux fixé. Ce n'est PAS « taux de 0 % » : le premier
         veut dire « rien n'est décidé », le second « la convention ne majore
         rien ». Le libellé change entre les deux.
      ⚠️ Le constat ne calcule toujours AUCUN montant. Il dit seulement si un
         taux existe et de quand date sa source. Le franc vit dans la paie. */
  tauxHeuresComplementaires = null,
  dateReference = null,
} = {}) {
  //  ── 1. Regrouper les jours par salarié ─────────────────────────────────
  //  ⚠️ La clé est l'EMPLOYÉ, pas l'entreprise : deux salariés de la même
  //     entreprise peuvent avoir deux contrats différents, donc deux seuils.
  const parEmploye = new Map()
  for (const ligne of Array.isArray(lignes) ? lignes : []) {
    const id = ligne?.employee?.id
    if (!id) continue
    if (!parEmploye.has(id)) {
      parEmploye.set(id, {
        employee: ligne.employee,
        jours: [],
      })
    }
    //  ⚠️ DEUX NOMS POUR LA MÊME GRANDEUR, ET C'EST UN PIÈGE.
    //     L'écran nomme `totalSecondes` ; `controlerSemaines` lit
    //     `totalSeconds`. Passer le premier au second ne lève AUCUNE erreur :
    //     il lit `undefined`, met zéro, et rend un constat de zéro heure —
    //     parfaitement crédible. C'est ce que le banc a attrapé.
    parEmploye.get(id).jours.push({
      dateStr: ligne.dateStr,
      totalSeconds: Math.max(0, Number(ligne.totalSecondes) || 0),
    })
  }

  /*  ⚖️ ROUND 193 — LA MÊME FONCTION QUE LA PAIE JUGE LA MÊME PREUVE.
      ⚠️ Deux jugements écrits séparément finiraient par diverger : l'écran
         dirait « sera payé » et le bulletin ne paierait pas. On appelle donc
         `verifierTauxPayable`, celle qui garde le versement. */
  const recevabiliteTaux = verifierTauxPayable(tauxHeuresComplementaires)
  const tauxFixe = Boolean(tauxHeuresComplementaires)
    && tauxHeuresComplementaires.taux !== null
    && tauxHeuresComplementaires.taux !== undefined
    && tauxHeuresComplementaires.taux !== ''

  const lignesRendues = []
  const total = {
    heuresComplementaires: 0,
    depassementDixieme: 0,
    semainesHorsPlafond: 0,
    semainesAuMur: 0,
    salariesTempsPartiel: 0,
    salariesADureeInconnue: 0,
  }

  //  ── 2. Un constat par salarié ──────────────────────────────────────────
  for (const [id, { employee, jours }] of parEmploye) {
    const entId = employee?.enterprise_id
    const pays = paysParEntreprise.get(entId) || null
    const bareme = pays ? baremeHebdomadaire(reglesPays(pays, DOMAINE_HS)) : null
    const heuresContractuelles = heuresContractuellesParEmploye.get(id) ?? null

    const constat = controlerSemaines({ jours, bareme, heuresContractuelles })

    const heuresComplementaires = constat.total.heuresComplementaires || 0
    const depassementDixieme = constat.total.depassementDixieme || 0
    const aQuelqueChose = heuresComplementaires > 0 || depassementDixieme > 0

    if (constat.contrat.tempsPartiel) total.salariesTempsPartiel += 1
    if (!constat.contrat.connu) total.salariesADureeInconnue += 1

    //  ⚠️ On n'ajoute au total QUE ce qui existe : additionner les zéros de
    //     vingt salariés à temps plein ferait un total de zéros très
    //     crédible, et c'est exactement le genre de chiffre qu'on finit par
    //     lire comme une conformité.
    if (aQuelqueChose) {
      total.heuresComplementaires += heuresComplementaires
      total.depassementDixieme += depassementDixieme
      total.semainesHorsPlafond += constat.total.semainesHorsPlafond || 0
      total.semainesAuMur += constat.total.semainesAuMur || 0
    }

    lignesRendues.push({
      employeeId: id,
      nom: [employee?.first_name, employee?.last_name].filter(Boolean).join(' ') || '—',
      matricule: employee?.matricule || null,
      pays,
      heuresContractuelles,
      contratConnu: constat.contrat.connu,
      tempsPartiel: constat.contrat.tempsPartiel,
      heuresComplementaires: Math.round(heuresComplementaires * 100) / 100,
      depassementDixieme: Math.round(depassementDixieme * 100) / 100,
      semainesHorsPlafond: constat.total.semainesHorsPlafond || 0,
      semainesAuMur: constat.total.semainesAuMur || 0,
      /*  ⚖️ ROUND 193 — ce n'est plus « toujours false » : c'est le verdict
          du taux de l'entreprise, appliqué à cette ligne. Le taux n'est
          toujours PAS une donnée nationale — il vient d'une convention ou
          d'une décision motivée, et c'est justement pour ça qu'il est daté. */
      tauxConnu: recevabiliteTaux.ok,
      phrases: phrasesDuSalarie({
        nom: [employee?.first_name, employee?.last_name].filter(Boolean).join(' '),
        heuresComplementaires,
        depassementDixieme,
        tempsPartiel: constat.contrat.tempsPartiel,
        contratConnu: constat.contrat.connu,
        semainesAuMur: constat.total.semainesAuMur || 0,
      }),
    })
  }

  //  Le plus grave d'abord : un mur franchi passe avant un plafond dépassé.
  lignesRendues.sort(
    (a, b) =>
      (b.semainesAuMur - a.semainesAuMur)
      || (b.depassementDixieme - a.depassementDixieme)
      || (b.heuresComplementaires - a.heuresComplementaires),
  )

  return {
    parEmploye: lignesRendues,
    total: {
      ...total,
      heuresComplementaires: Math.round(total.heuresComplementaires * 100) / 100,
      depassementDixieme: Math.round(total.depassementDixieme * 100) / 100,
    },
    aQuelqueChose: lignesRendues.some((l) => l.heuresComplementaires > 0 || l.depassementDixieme > 0),
    /**
     * ⚠️ LE TAUX RESTE INCONNU, ET CE N'EST PAS UN DÉFAUT À CORRIGER ICI.
     *    L'écran doit l'écrire. Un « taux par défaut » deviendrait un montant
     *    payé, donc un contentieux.
     */
    /*  ⚖️ ROUND 193 — `tauxComplementairesConnu` DEVIENT UN FAIT, PLUS UNE CONSTANTE.
        ⚠️ Il valait `false` en dur. C'était vrai tant qu'aucun taux ne pouvait
           être saisi ; ce n'est plus le cas depuis le round 191, et il est
           maintenant payé depuis le round 192. Un `false` figé aurait fait
           dire « taux inconnu » à un écran dont le bulletin paie le taux.
        ⚠️ `true` veut dire « un taux existe ET sa preuve est recevable » — pas
           « un montant est calculé ici ». Le montant reste dans la paie. */
    tauxComplementairesConnu: recevabiliteTaux.ok,
    taux: tauxFixe
      ? {
        valeur: Number(tauxHeuresComplementaires.taux),
        nature: tauxHeuresComplementaires.nature || null,
        reference: tauxHeuresComplementaires.source_reference || null,
        article: tauxHeuresComplementaires.article_cite || null,
        dateEffet: String(tauxHeuresComplementaires.date_effet || '').slice(0, 10) || null,
        /*  ⚠️ L'ÂGE DE LA PREUVE, ICI AUSSI (R7). Un taux fondé sur une
               convention relue en 2019 se paie, mais l'écran qui l'annonce
               doit pouvoir dire depuis quand personne ne l'a rouverte. */
        fraicheur: fraicheurDUneSource({
          dateLecture: tauxHeuresComplementaires.source_lu_le || null,
          dateReference,
        }),
      }
      : null,
    /*  ⚠️ POURQUOI LE TAUX N'EST PAS VERSÉ, QUAND IL NE L'EST PAS.
           `null` quand tout va bien ; sinon la raison et le motif, en clair.
           Un encadré qui dirait seulement « pas de montant » sans dire lequel
           des deux cas s'applique ferait chercher au mauvais endroit. */
    refusTaux: recevabiliteTaux.ok
      ? null
      : {
        raison: recevabiliteTaux.raison,
        motif: recevabiliteTaux.motif,
        //  Un taux SAISI mais refusé se montre : l'écran doit pouvoir dire
        //  « la convention est enregistrée, mais son texte n'a pas été lu ».
        saisi: tauxFixe,
      },
    source: 'arrêté 469 du 31/12/2004, art. 5',
  }
}

/**
 * Les phrases que l'écran affiche. Séparées du calcul pour être testables
 * sans rendu, et pour qu'aucun écran ne réinvente un libellé différent.
 */
function phrasesDuSalarie({
  nom = '',
  heuresComplementaires = 0,
  depassementDixieme = 0,
  tempsPartiel = false,
  contratConnu = true,
  semainesAuMur = 0,
}) {
  const h = (n) => `${Math.round(n * 100) / 100} h`
  const phrases = []

  if (!contratConnu) {
    //  🔴 LE SILENCE EST LE PIRE DES ÉTATS. Un salarié sans durée contractuelle
    //     n'est pas « à temps plein » : il est inconnu, et le constat le dit.
    phrases.push({
      niveau: 'inconnu',
      texte:
        `${nom || 'Ce salarié'} n’a pas de durée contractuelle enregistrée : le `
        + 'constat applique la durée légale faute de mieux. Renseignez les '
        + 'heures prévues au contrat pour que ses heures complémentaires soient '
        + 'comptées.',
    })
    return phrases
  }

  if (!tempsPartiel) return phrases

  if (heuresComplementaires > 0) {
    phrases.push({
      niveau: 'a_calculer',
      texte:
        `${nom || 'Ce salarié'} est à temps partiel : ${h(heuresComplementaires)} `
        + 'de sa semaine sont des heures COMPLÉMENTAIRES — au-delà de son '
        + 'contrat, en deçà de la durée légale. Ce ne sont pas des heures '
        + 'supplémentaires, et le produit ne les valorise pas : aucun texte '
        + 'national béninois ne fixe leur taux de majoration, qui relève de la '
        + 'convention collective de votre branche.',
    })
  }

  if (depassementDixieme > 0) {
    phrases.push({
      niveau: 'depassement',
      texte:
        `${h(depassementDixieme)} d’heures complémentaires dépassent le dixième `
        + 'de la durée du contrat (arrêté n° 469 du 31/12/2004, art. 5). Le '
        + 'salarié peut refuser ces heures, et ce refus n’est pas une faute.',
    })
  }

  if (semainesAuMur > 0) {
    phrases.push({
      niveau: 'mur',
      texte:
        `Sur ${semainesAuMur} semaine${semainesAuMur > 1 ? 's' : ''}, les heures `
        + 'complémentaires atteignent ou franchissent la durée légale. Le même '
        + 'article interdit de la dépasser : c’est le contrat qu’il faut '
        + 'réviser par avenant, pas les heures qu’il faut payer autrement.',
    })
  }

  return phrases
}
