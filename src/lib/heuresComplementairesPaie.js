// Logique partagée avec la paie. Ces fonctions pures n'authentifient ni les
// données ni leur appelant : un service serveur doit charger et vérifier ses
// propres sources avant de s'en servir pour émettre une notification.
import { controlerSemaines } from './decompteHebdomadaire'
import { lundiDe } from '../services/plafondHebdomadaire'
import { verifierTauxPayable, valoriserHeuresComplementaires, valoriserSemaineParSemaine } from './valorisationHeuresComplementaires'

export function heuresComplementairesPourPaie({
  decompteHebdoLegal, joursPourLegal, baremePays, heuresContractuelles,
  tauxHeuresComplementaires,
}) {
  let heuresComplementaires = null
  if (decompteHebdoLegal) {
    const contrat = controlerSemaines({
      jours: joursPourLegal,
      bareme: baremePays,
      heuresContractuelles,
    })
    const hc = contrat.total.heuresComplementaires || 0
    heuresComplementaires = {
      ...contrat.contrat,
      heures: hc,
      semaines: contrat.semaines.map((s) => ({
        lundi: s.lundi,
        heuresTravaillees: Math.round(s.heuresTravaillees * 100) / 100,
        complementaires: s.contractuel?.complementaires ?? 0,
        depassementDixieme: s.contractuel?.depassementDixieme ?? 0,
        murAtteint: s.contractuel?.murAtteint === true,
      })),
      depassementDixieme: contrat.total.depassementDixieme || 0,
      semainesHorsPlafond: contrat.total.semainesHorsPlafond || 0,
      semainesAuMur: contrat.total.semainesAuMur || 0,
      /*  ⚠️ ICI, ON JUGE LA PREUVE — PAS LE MONTANT.
             `tauxHoraire` n'est pas connu dans cette fonction : elle ne
             reçoit pas le profil de paie. Appeler la valorisation complète
             avec un taux horaire nul rendrait `payable: false` pour la
             MAUVAISE raison — « taux horaire inconnu » au lieu de « tout va
             bien, le montant se calcule ailleurs ». Deux diagnostics
             différents, et c'est le mauvais qu'un écran aurait affiché.
             On demande donc seulement la recevabilité, et le montant en
             francs se calcule dans `buildPayrollSlip`, qui a le salaire. */
      recevable: verifierTauxPayable(tauxHeuresComplementaires),
      /*  ⚖️ ROUND 193 — LE DÉTAIL PAR SEMAINE, QUAND LE MOIS CHANGE DE TAUX.
          ⚠️ Il est calculé ICI mais valorisé PLUS LOIN, dans `buildPayrollSlip`,
             parce que le taux horaire n'existe pas dans cette fonction : elle
             ne reçoit pas le profil de paie. On prépare donc les heures et
             leurs semaines ; le franc se calcule là où le salaire vit. */
      /*  ⚠️ NOM DISTINCT DE `semaines` CI-DESSUS. La première liste porte le
          CONSTAT de chaque semaine (heures, plafond, mur) ; celle-ci ne
          porte que ce qui se paie. Deux formes différentes sous le même nom
          s'écraseraient — et la seconde, plus pauvre, ferait perdre le mur
          et le plafond que l'écran affiche. */
      /*  ⚖️ ROUND 194 — CHAQUE SEMAINE PORTE SES JOURNÉES.
          ⚠️ C'est ce détail qui permet de payer les heures complémentaires au
             taux du JOUR où elles sont faites, et non au taux du lundi. Une
             semaine qui traverse un avenant se règle alors correctement.
          ⚠️ On ne transmet QUE les semaines qui ont des heures
             complémentaires, et pour celles-là les journées qui en portent.
             Les autres n'ont rien à valoriser. */
      semainesPayables: contrat.semaines
        .filter((sq) => (sq.contractuel?.complementaires ?? 0) > 0)
        .map((sq) => ({
          lundi: sq.lundi,
          complementaires: sq.contractuel.complementaires,
          heuresContractuelles: contrat.contrat.heuresContractuelles ?? null,
          dureeLegale: contrat.bareme?.seuilHebdo ?? 40,
          jours: joursPourLegal
            .filter((j) => lundiDe(j.dateStr) === sq.lundi)
            .map((j) => ({ dateStr: j.dateStr, heures: j.totalSeconds / 3600 })),
        })),
    }
  }
  return heuresComplementaires
}

export function valorisationComplementairesPourPaie({ hc, historique, tauxHoraire, taux, devise }) {
  return hc && hc.heures > 0
    ? (Array.isArray(historique) && historique.length > 0
      ? valoriserSemaineParSemaine({
        semaines: hc.semainesPayables || [],
        tauxHoraire,
        historique,
        devise,
      })
      : {
        ...valoriserHeuresComplementaires({
          heures: hc.heures,
          tauxHoraire,
          taux: taux || null,
          devise,
        }),
        tranches: null,
        semainesNonVersees: [],
      })
    : null
}
