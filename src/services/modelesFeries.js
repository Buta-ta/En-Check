import { fichePays, codesPays } from '../data/pays'
import { normaliserPays } from './paysCodes'

// ═══════════════════════════════════════════════════════════
// 📅 LES MODÈLES DE JOURS FÉRIÉS, PAYS PAR PAYS
//
// Un modèle sert à ne pas retaper douze fêtes à la main quand on
// ouvre un pays. Il ne DEVINE rien — c'est la doctrine de la
// maison, et elle compte double ici : une date fériée fausse
// fabrique une absence, un retard ou une heure sup qui n'existent
// pas.
//
// Quatre natures, quatre traitements :
//
//   fixe     même jour, même mois, chaque année
//            → enregistré comme récurrent
//   regle    calculable par une règle de calendrier
//            (2e vendredi de janvier, et la veille)
//            → calculé pour l'année demandée
//   mobile   accroché à Pâques (lundi de Pâques, Ascension,
//            Pentecôte) → calculé par le comput ecclésiastique
//   lunaire  Korité, Tabaski, Maouloud : la date est annoncée
//            chaque année après observation de la lune
//            → JAMAIS calculé ; date publiée pour une année précise, sinon à confirmer
//
// Bénin : loi 90-019 du 27 juillet 1990 et loi
// 2024-32 pour la fête des religions traditionnelles (deuxième
// vendredi de janvier, et le jeudi qui précède).
// ═══════════════════════════════════════════════════════════

const JOUR = 24 * 60 * 60 * 1000

/** Pâques, comput grégorien (Meeus / Jones / Butcher). */
export function paques(annee) {
  const a = annee % 19
  const b = Math.floor(annee / 100)
  const c = annee % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mois = Math.floor((h + l - 7 * m + 114) / 31)
  const jour = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(Date.UTC(annee, mois - 1, jour))
}

const iso = (date) => date.toISOString().slice(0, 10)
const decaler = (date, jours) => new Date(date.getTime() + jours * JOUR)

export { deuxiemeVendrediDeJanvier } from '../data/pays/calendriers/bj'

export const MODELES_FERIES = Object.freeze(Object.fromEntries(
  codesPays().map(code => [code, fichePays(code)?.joursFeries]).filter(([, modele]) => modele),
))

/** Le modèle d'un pays, ou null s'il n'y en a pas. */
export function modeleFeries(code) {
  if (!code) return null
  return MODELES_FERIES[normaliserPays(code)] || null
}

/** Les pays qui ont un modèle — pour les proposer dans la page. */
export function paysAvecModele() {
  return Object.values(MODELES_FERIES)
}

/**
 * Les fêtes que le modèle sait dater pour une année donnée.
 *
 * @returns {Array<{ nom, date, recurrent, nature, note }>}
 */
export function feriesDuModele(modele, annee) {
  if (!modele) return []

  const fermes = modele.fixes.map(({ nom, jourMois }) => ({
    nom,
    date: `${annee}-${jourMois}`,
    recurrent: true,
    nature: 'fixe',
    note: `Chaque année le ${jourMois.slice(3)}/${jourMois.slice(0, 2)}`,
  }))

  const parRegle = modele.regles
    .map(({ nom, note, calculer }) => {
      const date = calculer(annee)
      return date ? { nom, date: iso(date), recurrent: false, nature: 'regle', note } : null
    })
    .filter(Boolean)

  const pasques = paques(annee)
  const mobiles = modele.mobiles.map(({ nom, decalage }) => ({
    nom,
    date: iso(decaler(pasques, decalage)),
    recurrent: false,
    nature: 'mobile',
    note: 'Date liée à Pâques',
  }))

  const annonces = (modele.lunaires || []).flatMap(({ nom, note, annonces }) => {
    const annonce = annonces?.[annee]
    if (!annonce) return []
    return [{
      nom, date: annonce.date, recurrent: false, nature: 'lunaire',
      note: `${note} — date annoncée pour ${annee}`,
      source: annonce.source, preuve: annonce.preuve,
    }]
  })

  return [...fermes, ...parRegle, ...mobiles, ...annonces].sort((a, b) => a.date.localeCompare(b.date))
}

/**
 * Ce qu'il reste à créer : on ne redouble jamais une fête déjà là.
 *
 * Une fête fixe est « déjà là » si une récurrente porte le même jour et
 * le même mois, ou si une fête tombe pile à cette date. Une fête calculée
 * n'est « déjà là » que si la date exacte existe.
 */
export function feriesAAjouter(modele, annee, existants = []) {
  const valides = (existants || []).filter(Boolean)

  const dejaDate = (date) => valides.some(h => String(h.date || '').slice(0, 10) === date)
  const dejaRecurrent = (jourMois) =>
    valides.some(h => h.is_recurring && String(h.date || '').slice(5, 10) === jourMois)

  const proposes = feriesDuModele(modele, annee)

  const aCreer = []
  const dejaPresents = []

  for (const ferie of proposes) {
    const present = ferie.recurrent
      ? dejaRecurrent(ferie.date.slice(5)) || dejaDate(ferie.date)
      : dejaDate(ferie.date)

    if (present) dejaPresents.push(ferie)
    else aCreer.push(ferie)
  }

  return {
    aCreer,
    dejaPresents,
    nonCalculables: (modele?.lunaires || []).filter(f => !f.annonces?.[annee]),
    annee,
  }
}

export default MODELES_FERIES
