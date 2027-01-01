// Résolution de la case d'un employé sur un jour : ce que le calendrier affiche.
// Extraite de la page Planning sans changer sa logique. Les dépendances de la page
// (brouillons, exceptions datées, absences, jours fériés, lectures versionnées…)
// sont passées dans `ctx`, pour que la barre intelligente lise EXACTEMENT la même chose.
import { associerFerieAuPlanning } from '../../services/planningFeries'
import { horaireCellulePlanning, horaireCelluleTransition } from '../../lib/horaireCellulePlanning'

export const COULEUR_HORAIRE_CLE = "couleur-horaire"

export function resoudreCaseEmploye(emp, dayItem, ctx) {
  const {
    getHolidayMap, dayOverrides, employeeSchedules, exceptionsHoraires,
    semaineVersionneeInterne, lecturesTransition, isPlanningModuleEnabled,
    absences, motifDe, plannings,
  } = ctx;
    const { dateStr, dayNum } = dayItem;
    const ferie = getHolidayMap(emp.enterprise_id).get(dateStr) || null;
    const avecFerie = horaire => associerFerieAuPlanning(horaire, ferie);
    const empOverrides = dayOverrides[emp.id] || {};
    const periodeLue = semaineVersionneeInterne ? lecturesTransition.personnes?.[emp.id] : null;
    const lectureDate = periodeLue?.jours?.[dateStr];
    if (semaineVersionneeInterne && isPlanningModuleEnabled(emp) && (lecturesTransition.etat !== 'disponible' || !lectureDate)) {
      return avecFerie({ name: 'Planning indisponible', start_time: '—', end_time: 'À vérifier', has_break: false, variant: 'standard', isTransitionIndisponible: true });
    }
    const nouvelleSource = semaineVersionneeInterne && lectureDate?.systeme === 'versionne';
    // Une surcharge localStorage n'est pas une exception partagée. Elle ne
    // peut jamais masquer une décision du système versionné.
    const override = nouvelleSource ? null : (empOverrides[dateStr] ?? empOverrides[`day-${dayNum}`]);
    // Une surcharge qui ne porte qu'une couleur est une peinture locale, pas un
    // horaire : elle doit laisser le résolveur continuer vers l'exception ou la
    // semaine habituelle au lieu de masquer les heures de la case.
    const overrideHoraire = override && Object.keys(override).some((cle) => cle !== "color");

    // DEUX PORTÉES, DEUX ENDROITS, ET UN ORDRE. La ligne de base du collaborateur
    // porte la teinte de l'horaire entier (`custom_color`) et, à côté, la carte des
    // teintes choisies jour par jour (`custom_day_colors`). L'ordre de lecture EST
    // la correction : la case (brouillon local, puis base) avant la ligne (base,
    // puis brouillon local). Une teinte de ligne qui descendrait sur une case
    // ayant déjà choisi la sienne, c'est exactement le débordement reproché le
    // 22/11 — « chaque case doit avoir sa propre couleur qu'on choisit, et non
    // appliquer la couleur choisie à toutes les cases sur la même ligne ».
    const es = employeeSchedules.find(
      (row) => row.employee_id === emp.id && row.is_active !== false
    );
    const teinteDeLaCase =
      override?.color ||
      es?.custom_day_colors?.[dateStr] ||
      es?.custom_day_colors?.[`day-${dayNum}`];
    const teinte =
      teinteDeLaCase ||
      es?.custom_color ||
      empOverrides[COULEUR_HORAIRE_CLE]?.color ||
      undefined;

    // Les exceptions datées partagées priment sur les brouillons navigateur.
    // Une lecture incomplète ne retombe jamais sur l'affectation récurrente.
    let retraitDatee = false;
    if (!semaineVersionneeInterne && isPlanningModuleEnabled(emp)) {
      const personne = exceptionsHoraires.parEmploye?.[emp.id]
      if (exceptionsHoraires.statut !== 'disponible' || personne?.statut !== 'disponible') {
        return avecFerie({ name: 'Planning indisponible', start_time: '—', end_time: 'À vérifier', has_break: false, variant: 'standard', isScheduleUnavailable: true });
      }
      const jourDate = personne.jours?.[dateStr]
      if (!jourDate) return avecFerie({ name: 'Planning indisponible', start_time: '—', end_time: 'À vérifier', has_break: false, variant: 'standard', isScheduleUnavailable: true });
      if (jourDate.statut === 'present') {
        if (jourDate.etat === 'retire') retraitDatee = true;
        if (jourDate.etat === 'indefini') {
          // Seul un état entreprise explicitement résolu est une donnée exploitable.
          // Une source absente/inattendue reste indisponible par sécurité.
          if (jourDate.source !== 'entreprise') {
            return avecFerie({ name: 'Planning indisponible', start_time: '—', end_time: 'À vérifier', has_break: false, variant: 'standard', isScheduleUnavailable: true });
          }
          // L'exception partagée reste protégée du parcours historique de déplacement.
          return avecFerie({
            name: 'Horaire non défini pour cette date', start_time: '—', end_time: 'À définir',
            has_break: false, variant: 'standard', color: teinte, isScheduleUnavailable: false,
            isScheduleUndefined: true, isSharedException: true,
          });
        }
        if (jourDate.etat === 'repos') return avecFerie({
          isRest: true, isSharedException: true, name: 'Repos', label: 'Repos',
          subtitle: 'Jour de repos daté', start_time: 'Repos', end_time: 'Repos',
          has_break: false, variant: 'conge', color: teinte, versionDatee: true,
        });
        if (jourDate.etat === 'travail') {
          const debut = jourDate.debut, fin = jourDate.fin
          const nuit = debut >= '19:00' || fin <= '07:00'
          return avecFerie({
            start_time: debut, end_time: fin, has_break: jourDate.pause,
            break_start: jourDate.pause ? jourDate.pause_debut : null,
            break_end: jourDate.pause ? jourDate.pause_fin : null,
            variant: nuit ? 'nuit' : debut >= '13:00' ? 'garde' : 'standard',
            name: jourDate.source === 'entreprise' ? 'Version entreprise' : 'Horaire',
            source: jourDate.source, color: teinte, versionDatee: true, isSharedException: true,
          });
        }
      }
    }

    if (overrideHoraire && !retraitDatee) {
      // Case explicitement vidée par l'utilisateur : aucun horaire, mais le
      // repère du férié reste présent s'il s'agit d'une date du registre.
      if (override.isEmpty) return avecFerie(null);

      // Un repos / congé déposé reste distinct du férié éventuel de la date.
      if (override.isRest) {
        const nomModele = override.name || override.label || "Repos";
        return avecFerie({
          isRest: true,
          // Le nom du modele (ex. « maladie ») doit traverser la resolution,
          // sinon l'interface retombait sur le libelle generique « Repos ».
          name: nomModele,
          label: override.label || nomModele,
          subtitle:
            override.subtitle ||
            override.reason ||
            (override.kind === "leave" ? "Congé / Absence" : "Repos"),
          start_time: nomModele,
          end_time: override.reason || "Repos",
          has_break: false,
          variant: override.variant || "conge",
          // `teinte` conserve le choix de cette case en base (ou celui de la
          // ligne si elle n'a pas de choix propre), même sur un repos local.
          color: teinte,
          kind: override.kind || "rest",
        });
      }
      // Une case surchargée garde LA SIENNE. Elle ne prend la teinte de la ligne
      // que si elle n'en a jamais choisi — le marqueur férié reste indépendant.
      return avecFerie({
        ...override,
        color: teinte,
      });
    }

    // Absence / Congé couvrant ce jour ?
    const empAbs = absences.find(
      (a) =>
        a.employee_id === emp.id &&
        a.status !== "rejected" &&
        a.start_date <= dateStr &&
        a.end_date >= dateStr
    );
    if (empAbs) {
      const motifAbs = motifDe(empAbs);
      return avecFerie({
        // La ligne forte de la case : l'emoji du motif, comme dans le calendrier des absences
        name: `${motifAbs.emoji} ${motifAbs.label}`,
        start_time: "Congé",
        end_time: motifAbs.label || "Absence",
        has_break: false,
        variant: "conge",
        isAbsence: true,
        motifColor: motifAbs.color,
        label: `${motifAbs.emoji} ${motifAbs.label}`,
      });
    }

    // Le marqueur de retrait masque le brouillon et le récurrent, jamais le férié.
    if (retraitDatee) return avecFerie(null);

    // Option Planning non souscrite : aucune grille horaire, mais un férié reste
    // consultable dans la case et dans le calendrier mensuel.
    if (!isPlanningModuleEnabled(emp)) return avecFerie(null);

    // Une date versionnée ne consulte ni la surcharge locale ni la grille
    // courante, y compris en cas de repos ou de valeur inconnue.
    if (nouvelleSource) {
      const resultat = horaireCelluleTransition({ employee: emp, affectation: es, modeles: plannings, date: dateStr, teinte }, lectureDate);
      if (resultat.etat === 'horaire') return avecFerie(resultat.shift);
      if (resultat.etat === 'repos') return avecFerie({
        isRest: true, name: 'Repos', label: 'Repos', subtitle: 'Jour de repos',
        start_time: 'Repos', end_time: 'Repos', has_break: false,
        variant: 'conge', color: teinte, versionne: true,
      });
      return avecFerie({ name: 'Planning inconnu', start_time: '—', end_time: 'À vérifier', has_break: false, variant: 'standard', isTransitionIndisponible: true });
    }
    // L’horaire et le férié sont deux informations séparées : l’une n’empêche
    // plus l’édition ou le déplacement de l’autre.
    return avecFerie(horaireCellulePlanning({ employee: emp, affectation: es, modeles: plannings, date: dateStr, teinte }));
}
