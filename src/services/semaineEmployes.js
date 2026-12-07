// ═══════════════════════════════════════════════════════════════════════════
// 🗓️ LA SEMAINE DE L'ÉQUIPE — quels jours sont travaillés, lesquels ne le sont
//    pas, et lesquels ont été oubliés
//
// Ce que ce fichier corrige, et pourquoi il existe :
//
// ⚠️ L'ÉCRAN APPELAIT « NON POINTÉ » UN JOUR QUI N'EST PAS TRAVAILLÉ.
//   Chez EN-NOUS, Hippo travaille lundi, mardi et mercredi ; Emma, le lundi.
//   Le jeudi et le vendredi, la grille affichait pourtant quatre « Non pointé »
//   en rouge — comme si l'équipe avait fauté. Un patron qui voit quatre
//   absences un jour de repos cesse de croire la grille entière.
//
// ⚠️ LA SEMAINE ÉTAIT CALCULÉE À L'HEURE DU NAVIGATEUR.
//   Les jours étaient ensuite comparés à des horodatages UTC. Sur un poste
//   réglé ailleurs qu'à Cotonou, un pointage du lundi 00 h 30 pouvait tomber
//   dans la semaine précédente. La semaine est celle de l'ENTREPRISE : c'est
//   son fuseau qui décide où commence le lundi.
//
// ⚠️ UN HORAIRE INCONNU N'EST PAS UN JOUR DE REPOS.
//   Sans horaire lisible, on ne sait pas si la personne devait travailler.
//   On l'écrit — « Horaire non renseigné » — au lieu de choisir à sa place.
//
// Ce module ne dessine rien et ne lit rien : il reçoit ce que l'écran sait
// déjà et rend un état par jour. C'est ce qui permet de le tester pour de vrai.
// ═══════════════════════════════════════════════════════════════════════════

/** Les sept jours, dans l'ordre de la semaine française. */
export const NOMS_JOURS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.']

const ISO_VALIDE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Le jour 'AAAA-MM-JJ' existe-t-il vraiment ?
 * ⚠️ `new Date('2026-02-31')` ne rend pas une erreur : JavaScript glisse au
 * 3 mars. On vérifie donc que la date relue est bien celle demandée.
 */
function jourValide(iso) {
  if (!ISO_VALIDE.test(String(iso || ''))) return false
  const date = new Date(`${iso}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return false
  return date.toISOString().slice(0, 10) === iso
}

/** Décale un jour de `n` jours, sans jamais passer par le fuseau du poste. */
export function ajouterJours(iso, n) {
  if (!jourValide(iso)) return null
  const date = new Date(`${iso}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + Number(n || 0))
  return date.toISOString().slice(0, 10)
}

/**
 * Numéro du jour dans la semaine : 1 = lundi … 7 = dimanche.
 * `null` si le jour est illisible — on ne devine pas.
 */
export function numeroJourSemaine(iso) {
  if (!jourValide(iso)) return null
  const numero = new Date(`${iso}T12:00:00Z`).getUTCDay()
  return numero === 0 ? 7 : numero
}

/**
 * Les sept jours de la semaine qui contient `aujourdhuiISO`.
 *
 * @param {string} aujourdhuiISO le jour de l'ENTREPRISE (pas celui du poste)
 * @param {number} [decalage] 0 = cette semaine, -1 = la précédente…
 * @returns {{iso:string, nom:string, num:number, futur:boolean, aujourdhui:boolean}[]}
 */
export function joursDeLaSemaine(aujourdhuiISO, decalage = 0) {
  const numero = numeroJourSemaine(aujourdhuiISO)
  if (numero === null) return []
  // Le lundi de la semaine, puis le décalage demandé.
  const lundi = ajouterJours(aujourdhuiISO, -(numero - 1) + Number(decalage || 0) * 7)
  if (!lundi) return []

  return Array.from({ length: 7 }, (_, index) => {
    const iso = ajouterJours(lundi, index)
    return {
      iso,
      nom: NOMS_JOURS[index],
      num: Number(iso.slice(8, 10)),
      futur: iso > aujourdhuiISO,
      aujourdhui: iso === aujourdhuiISO,
    }
  })
}

/**
 * L'ÉTAT D'UN JOUR POUR UNE PERSONNE.
 *
 * L'ordre des questions est la règle :
 *   1. une absence déclarée ?            → « Congé » (le motif s'il existe)
 *   2. un pointage ?                     → « Pointé » (ou « Retard de … »)
 *   3. un jour à venir ?                 → « À venir »
 *   4. l'horaire est-il inconnu ?        → « Horaire non renseigné »
 *   5. le jour est-il travaillé ?        → sinon « Jour non travaillé »
 *   6. sinon                             → « Non pointé »
 *
 *  ⚠️ LE CONGÉ PASSE AVANT « À VENIR », ET C'EST VOULU. Un congé posé pour
 *  jeudi est une information utile le mardi — c'est même là qu'elle sert le
 *  plus, puisqu'on organise le remplacement. Le repère `declare` dit à
 *  l'écran que ce congé n'est pas encore consommé : la case peut l'écrire en
 *  creux (hachures claires) sans le confondre avec un congé déjà pris.
 *
 * ⚠️ Le pointage passe AVANT le jour non travaillé : quelqu'un qui vient un
 * samedi a bien travaillé, même si son horaire ne le prévoyait pas. On le dit,
 * au lieu de l'effacer derrière un jour de repos.
 *
 * @param {object} p
 * @param {string} p.iso               le jour, 'AAAA-MM-JJ'
 * @param {boolean} p.futur            le jour n'est pas encore écoulé
 * @param {object|null} p.absence      l'absence déclarée qui couvre ce jour
 * @param {boolean} p.aPointe          au moins une arrivée pointée ce jour-là
 * @param {number|null} p.retardMinutes retard mesuré aujourd'hui, ou null
 * @param {number[]|null} p.joursTravailles jours de l'horaire (1…7), ou null
 * @returns {{etat:string, mot:string, minutes?:number, court?:string}}
 */
export function etatDUnJour({
  iso,
  futur = false,
  absence = null,
  aPointe = false,
  retardMinutes = null,
  joursTravailles = null,
}) {
  if (absence) {
    //  Le motif est écrit tel que saisi ; « Congé » seulement s'il manque.
    const motif = String(absence.reason || '').trim()
    return { etat: 'conge', mot: motif || 'Congé', declare: futur && !aPointe }
  }

  const numero = numeroJourSemaine(iso)
  const prevu = Array.isArray(joursTravailles)
    ? joursTravailles.map(Number).includes(numero)
    : null

  if (aPointe) {
    if (Number.isFinite(retardMinutes) && retardMinutes > 0) {
      const court = dureeCourte(retardMinutes)
      return { etat: 'retard', mot: `Retard de ${court}`, minutes: retardMinutes, court }
    }
    //  Un pointage hors des jours prévus n'est pas une faute : c'est un fait.
    if (prevu === false) return { etat: 'pointe', mot: 'Pointé — hors des jours prévus' }
    return { etat: 'pointe', mot: 'Pointé' }
  }

  if (futur) return { etat: 'avenir', mot: 'À venir — jour non encore écoulé' }
  if (prevu === null) return { etat: 'sans_horaire', mot: 'Horaire non renseigné' }
  if (!prevu) return { etat: 'repos', mot: 'Jour non travaillé' }
  return { etat: 'non_pointe', mot: 'Non pointé' }
}

/** « 42 min », « 1 h 05 » — la durée d'un retard, en clair. */
export function dureeCourte(minutes) {
  const total = Math.round(Number(minutes) || 0)
  if (total <= 0) return '0 min'
  if (total < 60) return `${total} min`
  const heures = Math.floor(total / 60)
  const reste = total % 60
  return reste === 0 ? `${heures} h` : `${heures} h ${String(reste).padStart(2, '0')}`
}

/**
 * Les sept jours d'une personne, à partir de son horaire et de ses pointages.
 *
 * @param {object} p
 * @param {object[]} p.jours            les sept jours (voir joursDeLaSemaine)
 * @param {Set<string>|null} p.pointages jours où la personne a pointé
 * @param {object[]} p.absences         les absences de la personne
 * @param {number[]|null} p.joursTravailles
 * @param {{retardMinutes?:number}|null} p.retardDuJourAujourdhui
 * @returns {{jours:object[], aUnHoraireInconnu:boolean}}
 */
export function semaineDUnePersonne({
  jours,
  pointages,
  absences = [],
  joursTravailles = null,
  retardDuJourAujourdhui = null,
}) {
  let aUnHoraireInconnu = false
  const liste = (jours || []).map((jour) => {
    const absence = (absences || []).find((a) => (
      String(a.start_date || '').slice(0, 10) <= jour.iso
      && String(a.end_date || '').slice(0, 10) >= jour.iso
    ))
    const aPointe = Boolean(pointages?.has?.(jour.iso))
    const retard = jour.aujourdhui && retardDuJourAujourdhui
      ? Number(retardDuJourAujourdhui.retardMinutes)
      : null
    const etat = etatDUnJour({
      iso: jour.iso,
      futur: jour.futur,
      absence,
      aPointe,
      retardMinutes: Number.isFinite(retard) ? retard : null,
      joursTravailles,
    })
    if (etat.etat === 'sans_horaire') aUnHoraireInconnu = true
    return etat
  })
  return { jours: liste, aUnHoraireInconnu }
}
