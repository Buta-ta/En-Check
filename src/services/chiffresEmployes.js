// ═══════════════════════════════════════════════════════════════════════════
// 📊 LES CHIFFRES DE LA PAGE « EMPLOYÉS » — ce qu'ils veulent dire, et quand
//    ils ne veulent rien dire
//
// Sa demande du 5/12 : « je veux qu'on examine la praticabilité, la
// compréhension facile de la page, utilisation d'un jargon pro clair. il faut
// des chiffres qu'un utilisateur peut comprendre ».
//
// Ce module ne dessine rien : il CALCULE, et il décide quand un chiffre n'a
// pas de sens. C'est ce qui manquait, et c'est ce qui faisait mentir la page.
//
// ⚠️ LE DÉFAUT QUE CE FICHIER CORRIGE — LE PLUS GRAVE
//   Le retard était calculé sans jamais regarder si le JOUR est travaillé.
//   EN-NOUS : quatre personnes ont l'horaire 8 h–17 h du lundi au vendredi.
//   Un samedi, le code voyait « 8 h passées, aucun pointage » et comptait
//   QUATRE retards. Un patron qui vérifie une fois et voit quatre retards un
//   samedi cesse de croire tous les autres chiffres de la page.
//
// ⚠️ LE DEUXIÈME : la tolérance était écrite en dur (10 min) alors que chaque
//   horaire déclare la sienne (15 min chez EN-NOUS). Le code ignorait un
//   réglage saisi par l'utilisateur, et c'est la mauvaise valeur qui gagnait.
//
// ⚠️ LE TROISIÈME : la moyenne divisait par « les jours où quelqu'un a
//   pointé », groupés en UTC. Un pointage à 00 h 30 à Cotonou tombait la
//   veille, créait un jour de plus, et tirait la moyenne vers le bas — donc
//   gonflait l'écart affiché. La moyenne se calcule maintenant sur les jours
//   TRAVAILLÉS, au fuseau de l'entreprise, et l'écart se dit en PERSONNES.
// ═══════════════════════════════════════════════════════════════════════════

/** La tolérance quand un horaire n'en déclare aucune (comportement d'avant). */
export const TOLERANCE_PAR_DEFAUT = 10

/** Les jours « lundi → vendredi », en numérotation ISO (1 = lundi). */
const SEMAINE = [1, 2, 3, 4, 5]

/**
 * Les jours travaillés d'un employé, d'après son horaire.
 *
 * Rend `null` quand on ne peut pas savoir : sans horaire, ou avec un horaire
 * « personnalisé » dont les heures sont vides (le cas d'Hippo chez EN-NOUS).
 * `null` n'est pas « aucun jour » — c'est « inconnu », et l'appelant ne doit
 * pas compter de retard sur une inconnue.
 */
export function joursTravailles(horaire) {
  if (!horaire) return null
  if (horaire.use_custom_hours) {
    const jours = horaire.custom_work_days
    return Array.isArray(jours) && jours.length ? jours.map(Number) : null
  }
  const jours = horaire.work_schedules?.work_days
  return Array.isArray(jours) && jours.length ? jours.map(Number) : SEMAINE
}

/**
 * L'heure d'arrivée prévue, en minutes depuis minuit — ou `null`.
 * `null` = pas d'horaire connu, donc pas de retard à mesurer. On n'invente
 * pas un référent.
 */
export function heureDebutPrevue(horaire) {
  const brut = horaire?.use_custom_hours
    ? horaire.custom_start_time
    : horaire?.work_schedules?.start_time
  if (!brut || !/^\d{2}:\d{2}/.test(String(brut))) return null
  return Number(String(brut).slice(0, 2)) * 60 + Number(String(brut).slice(3, 5))
}

/** La tolérance déclarée par l'horaire, ou celle par défaut. */
export function toleranceDe(horaire) {
  const brut = horaire?.work_schedules?.late_tolerance_minutes
  //  ⚠️ `Number(null)` vaut 0 : sans ce garde-fou, un horaire qui ne déclare
  //  RIEN aurait une tolérance de zéro minute — plus sévère que le défaut.
  if (brut === null || brut === undefined || brut === '') return TOLERANCE_PAR_DEFAUT
  const declaree = Number(brut)
  return Number.isFinite(declaree) && declaree >= 0 ? declaree : TOLERANCE_PAR_DEFAUT
}

/**
 * Le retard d'un employé, en minutes — ou `null` s'il n'y en a pas, ou si on
 * ne peut pas le mesurer.
 *
 * `jourSemaine` : 1 = lundi … 7 = dimanche, au fuseau de l'ENTREPRISE.
 * `arriveeMinutes` : l'heure du premier pointage, ou `null` si la personne
 * n'a pas pointé. `maintenantMinutes` sert alors à compter le retard en cours.
 */
export function retardDuJour({
  horaire,
  jourSemaine,
  arriveeMinutes = null,
  maintenantMinutes = null,
}) {
  const debut = heureDebutPrevue(horaire)
  if (debut === null) return null

  //  ⚠️ CE JOUR N'EST PAS TRAVAILLÉ : il n'y a pas de retard à avoir.
  const jours = joursTravailles(horaire)
  if (!jours || !jours.includes(Number(jourSemaine))) return null

  const tolerance = toleranceDe(horaire)
  if (arriveeMinutes !== null && arriveeMinutes !== undefined) {
    const retard = Math.round(arriveeMinutes - debut)
    return retard >= tolerance ? retard : null
  }
  if (maintenantMinutes === null || maintenantMinutes === undefined) return null
  const retard = Math.round(maintenantMinutes - debut)
  return retard >= tolerance ? retard : null
}

/**
 * Le nombre de jours travaillés entre deux instants, au fuseau de l'entreprise.
 * Sert de dénominateur à la moyenne des présents : « un jour ordinaire » doit
 * se mesurer sur les jours où l'entreprise TRAVAILLE, pas sur un calendrier.
 */
export function joursTravaillesEntre({ du, au, jourSemaineDe, jours = SEMAINE }) {
  const total = []
  const curseur = new Date(du.getTime())
  while (curseur < au) {
    const numero = jourSemaineDe(curseur) // 1 = lundi … 7 = dimanche
    if (!jours || jours.includes(numero)) total.push(new Date(curseur.getTime()))
    curseur.setUTCDate(curseur.getUTCDate() + 1)
  }
  return total
}

/**
 * La moyenne des présents sur les jours travaillés.
 *
 * `presencesParJour` : `Map` de `AAAA-MM-JJ` (jour LOCAL) → nombre de
 * personnes distinctes ayant pointé une arrivée ce jour-là.
 *
 * Contrairement à l'ancien calcul, un jour travaillé SANS pointage compte
 * pour ZÉRO : c'est une information (« ce jour-là, personne »), pas un trou
 * à ignorer. Diviser par les seuls jours habités revient à effacer les
 * absences collectives — exactement ce qu'un patron veut voir.
 */
export function moyennePresents(presencesParJour, joursTravaillesListe) {
  const jours = (joursTravaillesListe || []).filter(Boolean)
  if (!jours.length) return null
  let somme = 0
  for (const jour of jours) somme += tailleDePresence(presencesParJour?.get?.(jour))
  return somme / jours.length
}

/**
 * COMBIEN DE PERSONNES DANS UNE CASE DE JOUR.
 *
 * ⚠️ LA FAUTE DU 6/12 — « NaN » affiché dans la carte Présents.
 * La page range, pour chaque jour, l'ENSEMBLE des personnes qui ont pointé
 * (`Set` : on ne compte pas deux fois la même). Cette fonction faisait
 * `Number(valeur)` : `Number(new Set(...))` vaut `NaN`, la moyenne devenait
 * `NaN`, et l'écran affichait « ↘ NaN », « NaN personne de moins »,
 * « NaN de moyenne ». Mes tests, eux, passaient un `Map` de NOMBRES : ils
 * validaient mon idée du format, pas celui de l'appelant. Un test qui
 * n'utilise pas la vraie forme des données ne prouve rien.
 *
 * On accepte donc les trois formes réelles, et une seule chose est
 * interdite : rendre `NaN`. Une valeur illisible vaut zéro — un jour qu'on
 * ne sait pas lire ne doit pas contaminer la moyenne de tous les autres.
 */
export function tailleDePresence(valeur) {
  if (valeur === null || valeur === undefined) return 0
  if (typeof valeur === 'number') return Number.isFinite(valeur) ? valeur : 0
  //  Un `Set` (le format réel) ou un tableau : le nombre d'éléments.
  if (typeof valeur?.size === 'number') return valeur.size
  if (Array.isArray(valeur)) return valeur.length
  const n = Number(valeur)
  return Number.isFinite(n) ? n : 0
}

/**
 * L'écart entre aujourd'hui et un jour ordinaire — en PERSONNES.
 *
 * ⚠️ On ne rend plus un pourcentage. « ↘ 15 % » sur une base de 1,18 personne
 * ne dit rien à personne : il faut calculer 0,18 personne de tête pour
 * comprendre. « 0,2 personne de moins qu'un jour ordinaire » se lit.
 * Le pourcentage reste disponible à part, pour qui le cherche.
 */
export function ecartEnPersonnes(presentsAujourdhui, moyenne) {
  //  ⚠️ `Number.isFinite` AVANT tout calcul : c'est ce garde-fou qui aurait
  //  empêché « NaN » d'atteindre l'écran, même si un appelant se trompait.
  //  Un chiffre qu'on ne sait pas calculer ne s'affiche pas.
  const presents = Number(presentsAujourdhui)
  const moy = Number(moyenne)
  if (!Number.isFinite(presents) || !Number.isFinite(moy) || moy <= 0) return null
  const brut = presents - moy
  return Math.round(brut * 10) / 10
}

/** Le pourcentage, gardé pour l'infobulle. `null` si la base est nulle. */
export function ecartEnPourcent(presentsAujourdhui, moyenne) {
  const presents = Number(presentsAujourdhui)
  const moy = Number(moyenne)
  if (!Number.isFinite(presents) || !Number.isFinite(moy) || moy <= 0) return null
  return Math.round(((presents - moy) / moy) * 100)
}

/**
 * « 4 personnes sur 6 » — un chiffre avec son total, jamais seul.
 * Un chiffre sans dénominateur n'est pas un chiffre : c'est une devinette.
 */
export function surTotal(valeur, total) {
  const v = Number(valeur)
  const t = Number(total)
  if (!Number.isFinite(v) || !Number.isFinite(t) || t <= 0) return null
  return `${v} personne${v > 1 ? 's' : ''} sur ${t}`
}

/**
 * La phrase qui explique un écart, en français courant.
 * `null` quand il n'y a rien à dire — on préfère le silence à un « 0 % ».
 */
export function phraseEcart(ecart) {
  //  Un `NaN` n'est pas un écart : c'est un calcul raté. On se taît.
  if (ecart === null || ecart === undefined || !Number.isFinite(Number(ecart))) return ''
  if (Math.abs(ecart) < 0.05) return 'autant qu’un jour ordinaire'
  //  ⚠️ La virgule décimale française : « 0,2 personne », jamais « 0.2 ».
  const n = Math.abs(ecart).toFixed(1).replace('.0', '').replace('.', ',')
  return ecart > 0
    ? `${n} personne${Math.abs(ecart) > 1 ? 's' : ''} de plus qu’un jour ordinaire`
    : `${n} personne${Math.abs(ecart) > 1 ? 's' : ''} de moins qu’un jour ordinaire`
}
