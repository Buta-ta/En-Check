// Adaptateur SERVEUR uniquement. Le client doit être créé avec un rôle de
// service et ne doit jamais être accessible au navigateur. Un jeton de bail
// et une révision sont fournis par la file SQL, pas par une requête utilisateur.
// La confirmation SQL doit vérifier atomiquement la révision APRES les pages.
import { normaliserPays } from '../services/paysCodes'
import { resoudreFeries, fusionnerFeries } from './resoudreFeries'
import { SEUILS_PAR_DEFAUT, filtrerPointagesPayables } from './seuilsPointagePurs'
import { isValidTimezone, jourLocal } from '../utils/timezoneUtils'

const TAILLE_PAGE = 500
const MAX_LIGNES = 50000
const MAX_PAGES = 500
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Le serveur PostgREST peut imposer une limite inférieure à 500 lignes. Une
// page courte n'est donc PAS une preuve de fin : chaque SELECT demande un
// compte exact et la pagination continue jusqu'à ce que ce compte soit atteint.
// La révision vérifiée à la confirmation détecte les modifications des sources
// entre pages. Une page vide prématurée ou une limite atteinte reste une panne.
export async function toutesLesPages(construire) {
  const lignes = []
  let attendu = null
  let precedent = null
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error, count } = await construire().order('id', { ascending: true }).range(lignes.length, lignes.length + TAILLE_PAGE - 1)
    if (error || !Array.isArray(data) || !Number.isSafeInteger(count) || count < 0) throw new Error('Sources indisponibles')
    if (attendu === null) attendu = count
    if (count !== attendu) throw new Error('Sources modifiées pendant la lecture')
    if (attendu > MAX_LIGNES) throw new Error('Limite de sources atteinte')
    if (data.length > TAILLE_PAGE || lignes.length + data.length > attendu || (data.length === 0 && lignes.length < attendu)) throw new Error('Pagination incomplète')
    for (const ligne of data) {
      if (typeof ligne?.id !== 'string' || !ligne.id || (precedent !== null && ligne.id <= precedent)) throw new Error('Pagination incohérente')
      precedent = ligne.id
    }
    lignes.push(...data)
    if (lignes.length === attendu) return lignes
  }
  throw new Error('Limite de pagination atteinte')
}

const lire = async (q) => {
  const { data, error } = await q
  if (error || !Array.isArray(data)) throw new Error('Sources indisponibles')
  return data
}
const nombrePositif = (x, defaut) => Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : defaut
const periodeValide = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || '') && Number(s.slice(0, 4)) >= 100

export function creerAdaptateurNotificationsHeures(client) {
  return {
    async chargerInstantane(travail) {
      if (!UUID.test(travail?.entrepriseId || '') || !UUID.test(travail?.bail || '') || !periodeValide(travail?.periode)
        || !Number.isSafeInteger(Number(travail.revision)) || Number(travail.revision) < 1) throw new Error('Travail invalide')
      const ent = travail.entrepriseId
      const annee = Number(travail.periode.slice(0, 4))
      const mois = Number(travail.periode.slice(5, 7))
      const debut = `${travail.periode}-01`
      const lendemain = new Date(Date.UTC(annee, mois, 1)).toISOString().slice(0, 10)
      const fin = new Date(Date.UTC(annee, mois, 0)).toISOString().slice(0, 10)
      const entreprises = await lire(client.from('enterprises').select('id,country_code,is_active,timezone').eq('id', ent).limit(2))
      if (entreprises.length !== 1 || entreprises[0].id !== ent || entreprises[0].is_active !== true) throw new Error('Entreprise indisponible')
      const entreprise = entreprises[0]
      const pays = normaliserPays(entreprise.country_code)
      if (!/^[A-Z]{2}$/.test(pays || '')) throw new Error('Pays indisponible')
      if (!isValidTimezone(entreprise.timezone)) throw new Error('Fuseau indisponible')
      const parEnt = (table, cols = '*') => () => client.from(table).select(cols, { count: 'exact' }).eq('enterprise_id', ent)
      const [salaries, profils, parametres, seuilsBruts, feriesPropres, feriesGlobaux, surcharges, tauxBruts] = await Promise.all([
        toutesLesPages(() => client.from('employees').select('id,enterprise_id,is_active', { count: 'exact' }).eq('enterprise_id', ent).eq('is_active', true)),
        // Comme la paie : un profil désactivé ne démontre pas un contrat valide.
        toutesLesPages(() => client.from('employee_payroll_profiles').select('*', { count: 'exact' }).eq('enterprise_id', ent).eq('is_active', true)),
        toutesLesPages(parEnt('payroll_settings')),
        toutesLesPages(() => client.from('encheck_reglages_pointage').select('id,enterprise_id,cle,valeur', { count: 'exact' }).or(`enterprise_id.eq.${ent},enterprise_id.is.null`)),
        toutesLesPages(parEnt('public_holidays')),
        toutesLesPages(() => client.from('public_holidays').select('*', { count: 'exact' }).is('enterprise_id', null).eq('country_code', pays)),
        toutesLesPages(parEnt('enterprise_holiday_overrides')),
        toutesLesPages(parEnt('encheck_taux_heures_complementaires')),
      ])
      if (parametres.length > 1) throw new Error('Paramètres ambigus')
      // Exactement le défaut du bulletin lorsqu'aucun réglage n'existe.
      const settings = { include_overtime_in_payroll: true, hourly_divisor: 173.33, ...(parametres[0] || {}) }
      const getSeuil = (cle, defaut) => {
        const lignes = seuilsBruts.filter((s) => s.cle === cle)
        const locale = lignes.filter((s) => s.enterprise_id === ent)
        const globale = lignes.filter((s) => s.enterprise_id === null)
        if (locale.length > 1 || globale.length > 1 || lignes.length !== locale.length + globale.length) throw new Error('Seuil ambigu')
        return nombrePositif((locale[0] || globale[0])?.valeur, defaut)
      }
      const seuils = { appariementHeures: Math.max(
        getSeuil('oubli_sortie_heures', SEUILS_PAR_DEFAUT.oubliSortieHeures),
        getSeuil('appariement_heures', SEUILS_PAR_DEFAUT.appariementHeures),
      ) }
      // La paie courante rattache les journées à la date UTC sérialisée. Tant
      // qu'elle n'est pas alignée sur le fuseau métier et les sessions qui
      // franchissent une période, ne JAMAIS déclarer un vide fiable dans ces
      // situations. Une fenêtre >= seuil lit aussi les badges limitrophes.
      if (seuils.appariementHeures > 168) throw new Error('Seuil hors limite de contrôle')
      const debutMs = Date.parse(`${debut}T00:00:00Z`)
      const finMs = Date.parse(`${lendemain}T00:00:00Z`)
      const marge = Math.ceil(seuils.appariementHeures * 3600000) + 86400000
      const [fenetre, pointagesSansDate] = await Promise.all([
        toutesLesPages(() => client.from('attendances').select('id,employee_id,enterprise_id,check_type,check_time,is_auto_closed,anomalie,estimation_validee_le,estimation_remplacee_le', { count: 'exact' }).eq('enterprise_id', ent).gte('check_time', new Date(debutMs - marge).toISOString()).lt('check_time', new Date(finMs + marge).toISOString())),
        toutesLesPages(() => client.from('attendances').select('id,enterprise_id', { count: 'exact' }).eq('enterprise_id', ent).is('check_time', null)),
      ])
      if (pointagesSansDate.length) throw new Error('Pointages sans date')
      for (const p of fenetre) {
        if (p.enterprise_id !== ent || !p.employee_id || !['in','out'].includes(p.check_type)
          || typeof p.check_time !== 'string' || !Number.isFinite(Date.parse(p.check_time))) throw new Error('Pointages invalides')
        const ms = Date.parse(p.check_time)
        const jourUTC = new Date(ms).toISOString().slice(0, 10)
        const local = jourLocal(p.check_time, entreprise.timezone)
        if (local !== jourUTC && ((ms >= debutMs && ms < finMs) || (local >= debut && local < lendemain))) throw new Error('Date locale différente de la paie')
      }
      const parSalarie = new Map()
      for (const p of filtrerPointagesPayables(fenetre).sort((a,b) => Date.parse(a.check_time) - Date.parse(b.check_time))) {
        if (p.check_type === 'in') parSalarie.set(p.employee_id, p)
        else {
          const debutSession = parSalarie.get(p.employee_id)
          parSalarie.delete(p.employee_id)
          if (!debutSession) continue
          const a = Date.parse(debutSession.check_time), b = Date.parse(p.check_time)
          if (b - a <= seuils.appariementHeures * 3600000 && ((a < debutMs && b >= debutMs) || (a < finMs && b >= finMs))) throw new Error('Session sur deux périodes')
        }
      }
      const pointages = fenetre.filter((p) => { const ms = Date.parse(p.check_time); return ms >= debutMs && ms < finMs })
      if (feriesPropres.some((f) => f.enterprise_id !== ent) || feriesGlobaux.some((f) => f.enterprise_id !== null || normaliserPays(f.country_code) !== pays)
        || surcharges.some((o) => o.enterprise_id !== ent)) throw new Error('Fériés hors périmètre')
      if (new Set(surcharges.map((o) => o.holiday_id)).size !== surcharges.length) throw new Error('Surcharges de férié ambiguës')
      const feries = fusionnerFeries(
        resoudreFeries(feriesGlobaux, annee, new Map(surcharges.map((o) => [o.holiday_id, o]))),
        resoudreFeries(feriesPropres, annee, new Map()),
      ).filter((h) => h.date >= debut && h.date <= fin)
      if (tauxBruts.some((t) => t.enterprise_id !== ent)) throw new Error('Taux hors périmètre')
      const historique = [...tauxBruts].sort((a, b) => String(a.date_effet).localeCompare(String(b.date_effet)) || String(a.maj_le).localeCompare(String(b.maj_le)) || String(a.id).localeCompare(String(b.id)))
      const taux = historique.filter((t) => typeof t.date_effet === 'string' && t.date_effet <= fin).at(-1) || null
      if (profils.some((p) => p.enterprise_id !== ent) || pointages.some((p) => p.enterprise_id !== ent)) throw new Error('Données hors périmètre')
      const profilsParPersonne = new Map()
      for (const p of profils) {
        if (profilsParPersonne.has(p.employee_id)) throw new Error('Profils ambigus')
        profilsParPersonne.set(p.employee_id, p)
      }
      const pointsParPersonne = new Map()
      for (const p of pointages) {
        if (!p.employee_id) throw new Error('Pointage sans salarié')
        if (!pointsParPersonne.has(p.employee_id)) pointsParPersonne.set(p.employee_id, [])
        pointsParPersonne.get(p.employee_id).push(p)
      }
      return {
        version: String(travail.revision), entreprise, debut, fin, settings, seuils, feries, historique, taux,
        salaries: salaries.map((employe) => ({ employe, profil: profilsParPersonne.get(employe.id) || null, pointages: pointsParPersonne.get(employe.id) || [] })),
      }
    },
    async confirmer(travail, resultat) {
      if (resultat.version !== String(travail.revision)) return false
      const { data, error } = await client.rpc('encheck_heures_file_confirmer', {
        p_entreprise: travail.entrepriseId, p_periode: `${travail.periode}-01`, p_revision: travail.revision,
        p_jeton: travail.bail, p_heures: resultat.heures,
      })
      if (error) throw new Error('Confirmation indisponible')
      return data === true
    },
    async signalerEchec(travail) {
      const { error } = await client.rpc('encheck_heures_file_echouer', {
        p_entreprise: travail.entrepriseId, p_periode: `${travail.periode}-01`, p_revision: travail.revision, p_jeton: travail.bail,
      })
      if (error) throw new Error('Échec non enregistré')
    },
  }
}
