// Raccordement de recette, pas une autorisation de mise en production. Les
// fenêtres débordent l'écran pour ne pas couper une garde à minuit ou en fin
// de mois. Toute lecture ou source incertaine est une erreur, jamais une
// journée vide. Les RPC préparatoires ne sont pas déployées.
import { resoudrePointagesJournee } from '../../../services/hoursCalculator'
import { getPartsLocaux, isValidTimezone } from '../../../utils/timezoneUtils'
import { optionsPointagesTransition } from './optionsPointagesTransition'
import { grouperPersonnesTransition } from './useLecturesTransitionPlanning'
import { chargerTransitionsGrille } from '../../../../supabase/preparations/horaires/semainesVersions'

const JOUR_MS = 86400000
function dateValide(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Période de pointages indisponible')
  const n = Date.parse(`${date}T00:00:00Z`)
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== date) throw new Error('Période de pointages indisponible')
  return n
}
const decaler = (n, jours) => new Date(n + jours * JOUR_MS).toISOString().slice(0, 10)

export function fenetrePointagesTransition(debut, fin) {
  const a = dateValide(debut), b = dateValide(fin)
  if (b < a) throw new Error('Période de pointages indisponible')
  // Sept jours = limite maximale acceptée par la RPC de session ; la marge
  // supplémentaire couvre les décalages de fuseau et la veille des entrées.
  const resultat = { debutBadges: decaler(a, -9), finBadgesExclusive: decaler(b, 10), debutLectures: decaler(a, -11), finLectures: decaler(b, 11) }
  if ((dateValide(resultat.finLectures) - dateValide(resultat.debutLectures)) / JOUR_MS > 61) throw new Error('Période de pointages indisponible')
  return resultat
}

// Pagination explicite : le plafond PostgREST ne doit pas faire apparaître un
// résultat tronqué comme une journée complète. La pagination n'est cependant
// pas une photographie transactionnelle lors d'écritures concurrentes.
export async function chargerBadgesTransition(client, { employeeIds, debut, fin, colonnes }) {
  if (!Array.isArray(employeeIds)) throw new Error('Pointages indisponibles')
  const ids = new Set(employeeIds)
  if (!client || ids.size !== employeeIds.length || employeeIds.some(id => typeof id !== 'string' || !id.trim()) || typeof colonnes !== 'string' || !colonnes) throw new Error('Pointages indisponibles')
  const fenetre = fenetrePointagesTransition(debut, fin)
  const badges = [], vus = new Set()
  for (let i = 0; i < employeeIds.length; i += 100) {
    const groupe = employeeIds.slice(i, i + 100)
    let fini = false
    for (let page = 0; page < 200; page++) {
      let resultat
      try {
        resultat = await client.from('attendances').select(colonnes).in('employee_id', groupe)
          .gte('check_time', `${fenetre.debutBadges}T00:00:00Z`).lt('check_time', `${fenetre.finBadgesExclusive}T00:00:00Z`)
          .order('check_time', { ascending: true }).order('id', { ascending: true }).range(page * 500, page * 500 + 499)
      } catch { throw new Error('Pointages indisponibles') }
      if (resultat?.error || !Array.isArray(resultat?.data) || resultat.data.length > 500) throw new Error('Pointages indisponibles')
      for (const badge of resultat.data) {
        if (!groupe.includes(badge?.employee_id) || !badge.id || vus.has(badge.id)) throw new Error('Pointages indisponibles')
        vus.add(badge.id); badges.push(badge)
      }
      if (resultat.data.length < 500) { fini = true; break }
    }
    if (!fini) throw new Error('Pointages indisponibles')
  }
  return badges
}

export async function chargerLecturesPointagesTransition(client, { personnes, debut, fin }) {
  const fenetre = fenetrePointagesTransition(debut, fin)
  const groupes = grouperPersonnesTransition(personnes)
  const reponses = await Promise.all(groupes.map(groupe => chargerTransitionsGrille(client, {
    ...groupe, debut: fenetre.debutLectures, fin: fenetre.finLectures,
  })))
  return Object.assign(Object.create(null), ...reponses)
}

export function calculerPointagesTransition({ raw, date, periode, fuseau, options }) {
  if (!Array.isArray(raw) || periode?.etat !== 'disponible' || !periode.jours || !periode.jours[date]) throw new Error('Pointages indisponibles')
  const jour = periode.jours[date]
  // À la coupure, les deux moteurs ne doivent pas attribuer les mêmes badges
  // indépendamment. Des dates de lecture mixtes sans badges traversant la
  // coupure restent permises ; des événements mixtes sont refusés.
  if (!['ancien', 'versionne'].includes(jour.systeme) || !isValidTimezone(fuseau)) throw new Error('Pointages indisponibles')
  for (const badge of raw) {
    if (!badge?.check_time || !Number.isFinite(new Date(badge.check_time).getTime())) throw new Error('Pointages indisponibles')
    const civil = getPartsLocaux(badge.check_time, fuseau).jourISO
    if (periode.jours[civil]?.systeme !== jour.systeme) throw new Error('Pointages indisponibles à la coupure')
  }
  const opts = optionsPointagesTransition({ actif: true, lecture: jour, periode, fuseau, options })
  return resoudrePointagesJournee(raw, date, opts)
}
