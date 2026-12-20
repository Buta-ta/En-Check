import TaxationService from './taxationService'
import { supabase } from '../lib/supabase'
import { diagnostiquerBulletin, ALERTES } from '../lib/integriteBulletin'

export class PayrollDeliveryBlocked extends Error {
  constructor(message) { super(message); this.name = 'PayrollDeliveryBlocked' }
}

// Only this refusal can be acknowledged; structural checks and RLS cannot.
export class PayrollTaxReviewRequired extends PayrollDeliveryBlocked {
  constructor(message) { super(message); this.name = 'PayrollTaxReviewRequired' }
}

/**
 * ⚠️ LE BULLETIN SE CONTREDIT LUI-MÊME — et ce refus-là ne se lève pas.
 *
 * MESURE DU 24/10/2026 : les bulletins d'avril d'EN-NOUS portaient
 * `details.taxation.config.countryCode = 'CMR'` — les règles du CAMEROUN —
 * sur une entreprise déclarée au Bénin. Impôt retenu 16 806 F au lieu de
 * 26 660 F. Rien ne comparait ces deux faits, donc rien ne le disait.
 *
 * ⚠️ POURQUOI CE REFUS N'EST PAS DÉROGEABLE, contrairement au doute fiscal.
 *    `PayrollTaxReviewRequired` se lève par une confirmation humaine : c'est
 *    un DOUTE, et quelqu'un peut l'assumer. Ici il n'y a pas de doute : le
 *    document dit deux choses incompatibles. Aucune signature ne rend un
 *    barème camerounais béninois. Le seul chemin est de corriger la cause et
 *    de recalculer.
 */
export class PayrollIncoherent extends PayrollDeliveryBlocked {
  constructor(message) { super(message); this.name = 'PayrollIncoherent' }
}

/**
 * ⚠️ REMPLACER N'EST PAS ÉCRASER — mesuré le 10/12/2026.
 *
 * `publishPayrollBatch` faisait un `upsert` sur (entreprise, salarié, période).
 * Renvoyer un bulletin recalculé ÉCRASAIT donc l'original EN PLACE : son
 * numéro (`FP-202604-0001`), sa date d'envoi du 15/04/2026 et le PDF déjà
 * remis au salarié pointaient vers un document qui n'existait plus.
 *
 * Depuis la migration `rectification_bulletins`, un bulletin qui occupe sa
 * période porte `est_vivant = true`. Le remplacer proprement, c'est :
 *
 *   ① constater qu'un bulletin vivant occupe déjà la place ;
 *   ② le LIBÉRER (`est_vivant = false`) — sa ligne, son numéro et sa date
 *      d'envoi survivent, et la base en garde une copie dans
 *      `employee_payslips_archive` ;
 *   ③ insérer le nouveau À CÔTÉ, avec `is_rectification = true` et
 *      `original_payslip_id` renseigné.
 *
 * ⚠️ ET SI L'ON NE SAIT PAS SI LA PLACE EST OCCUPÉE, ON N'ÉCRIT PAS.
 *    Une lecture qui échoue n'est pas « aucune ligne ». On refuse le lot
 *    entier plutôt que d'écraser à l'aveugle : le pire scénario est un
 *    bulletin remis qui disparaît sans trace, et c'est exactement ce que ce
 *    code existe pour empêcher.
 */
export class PayrollPeriodOccupied extends PayrollDeliveryBlocked {
  constructor(message) { super(message); this.name = 'PayrollPeriodOccupied' }
}

const UUID_CANONIQUE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function nouvelleCleRemise() {
  const cryptoApi = globalThis.crypto
  if (typeof cryptoApi?.getRandomValues !== 'function') {
    throw new PayrollDeliveryBlocked('Le navigateur ne peut pas sécuriser la clé de remise. Rechargez la page avant de réessayer.')
  }
  const octets = cryptoApi.getRandomValues(new Uint8Array(16))
  octets[6] = (octets[6] & 0x0f) | 0x40
  octets[8] = (octets[8] & 0x3f) | 0x80
  const hex = [...octets].map(v => v.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** verifierAvantRemise succeeds with void, and rejects by throwing — never a result object.
 * La lecture client n'est qu'un précontrôle d'interface. La RPC serveur verrouille,
 * revalide les occupants, libère les originaux et insère le lot dans une transaction.
 * Une clé stable permet de rejouer sans créer une seconde rectification après un
 * délai réseau; le serveur refuse la même clé si le contenu du lot a changé. */
export async function publishPayrollBatch(rows, buildPayload, {
  automatic = false, taxOverride = null, isCurrent = () => true, rectifier = true,
  requestId = null, deliveryTimestamp = null,
} = {}) {
  if (!rows.length) throw new PayrollDeliveryBlocked('Aucune fiche calculée à envoyer.')
  const requestKey = requestId ?? nouvelleCleRemise()
  if (typeof requestKey !== 'string' || !UUID_CANONIQUE.test(requestKey)) {
    throw new PayrollDeliveryBlocked('Clé de remise invalide. Recalculez les fiches avant de réessayer.')
  }
  const horodatageRemise = typeof deliveryTimestamp === 'string' && Number.isFinite(Date.parse(deliveryTimestamp))
    ? new Date(deliveryTimestamp).toISOString()
    : new Date().toISOString()
  const identities = new Set()
  const payloads = rows.map((row, index) => {
    if (!row?.employee?.id) throw new PayrollDeliveryBlocked('Une fiche ne possède pas de salarié identifié. Recalculez les bulletins.')
    const taxUnverified = !!(row.impot_a_verifier || row.taxation?.impot_a_verifier)

    // ── LE BULLETIN SE CONTREDIT-IL ? ───────────────────────────────────
    //  Placé AVANT le doute fiscal : un bulletin incohérent ne doit pas
    //  pouvoir être « dérogé » par la confirmation qui lève un doute. On ne
    //  signe pas au-dessus d'une contradiction.
    //
    //  ⚠️ ON NOMME LA FICHE. Le 9/12, un refus portait sur une fiche sur
    //     huit sans dire laquelle : on cherchait à la main.
    const integrite = diagnostiquerBulletin(
      { ...row, details: row.details || { taxation: row.taxation } },
      { paysEntreprise: row.paysEntreprise ?? row.enterprise?.country_code ?? null },
    )
    if (integrite.bloquant) {
      const nom = row.employee?.last_name || row.employee?.name || `fiche ${index + 1}`
      const alertes = integrite.alertes.filter(a => a.code === ALERTES.PAYS_INCOHERENT || a.code === ALERTES.AUCUN_BAREME)
      throw new PayrollIncoherent(
        `Bulletin refusé pour « ${nom} » : ${alertes.map(a => a.message).join(' ')} `
        + 'Aucun envoi de ce lot n’a été effectué.',
      )
    }

    try {
      TaxationService.verifierAvantRemise({ ...row, impot_a_verifier: row.impot_a_verifier || row.taxation?.impot_a_verifier })
    } catch (error) {
      if (!taxUnverified) throw error
      if (automatic || taxOverride?.acknowledged !== true || typeof taxOverride?.confirmedBy !== 'string' || !taxOverride.confirmedBy.trim()) throw new PayrollTaxReviewRequired('Les règles d’impôt de ce pays sont encore à vérifier. Faites contrôler le barème et les règles dans Fiscalité à partir d’un bulletin de référence, puis recalculez les fiches. Aucun envoi de ce lot n’a été effectué.')
    }
    if (automatic) {
      const field = { monthly: 'base_salary', hourly: 'hourly_rate', daily: 'daily_rate' }[row.profile?.salary_type]
      if (!field || !Number.isFinite(Number(row.profile[field])) || !(Number(row.profile[field]) > 0)) throw new PayrollDeliveryBlocked('Envoi automatique bloqué : au moins un salarié n’a pas de base salariale valide. Complétez les profils, puis recalculez. Aucun envoi de ce lot n’a été effectué.')
    }
    if ([row.grossSalary, row.netSalary].some(value => value == null || String(value).trim() === '' || !Number.isFinite(Number(value)))) {
      throw new PayrollDeliveryBlocked('Une fiche contient un brut ou un net inconnu. Vérifiez le calcul avant envoi.')
    }
    const payload = buildPayload(row)
    if (!payload.currency || !payload.enterprise_id || !payload.period_start || !payload.period_end || payload.period_start > payload.period_end) {
      throw new PayrollDeliveryBlocked('Pays, devise ou période manquants : vérifiez les paramètres de l’entreprise puis recalculez.')
    }
    if ((row.periodStart && row.periodStart !== payload.period_start) || (row.periodEnd && row.periodEnd !== payload.period_end)) {
      throw new PayrollDeliveryBlocked('La période du bulletin ne correspond plus à la période sélectionnée. Recalculez avant envoi.')
    }
    const key = `${payload.enterprise_id}:${payload.employee_id}`
    if (identities.has(key)) throw new PayrollDeliveryBlocked('Le lot contient plusieurs fiches pour le même salarié. Recalculez avant envoi.')
    identities.add(key)
    if (taxUnverified) payload.details = { ...payload.details, impot_a_verifier: true, tax_delivery_override: {
      acknowledged: true, confirmed_by: taxOverride.confirmedBy, confirmed_at: horodatageRemise,
      warning: 'Envoi exceptionnel malgré des règles fiscales non vérifiées. Cette confirmation ne valide pas le calcul fiscal.',
    } }
    return payload
  })
  if (!isCurrent()) throw new PayrollDeliveryBlocked('Le contexte de calcul a changé. Recalculez avant envoi.')

  // ── QUI OCCUPE DÉJÀ SA PÉRIODE ? ────────────────────────────────────────
  //  Une seule lecture pour tout le lot : on demande les bulletins vivants
  //  des couples (salarié, période) concernés, société par société.
  const parEntreprise = new Map()
  for (const p of payloads) {
    const liste = parEntreprise.get(p.enterprise_id) || []
    liste.push(p)
    parEntreprise.set(p.enterprise_id, liste)
  }

  if (parEntreprise.size !== 1) {
    throw new PayrollDeliveryBlocked('Chaque remise doit concerner une seule entreprise. Aucun bulletin n’a été envoyé.')
  }

  const occupations = []
  for (const [enterpriseId, lot] of parEntreprise) {
    const employes = [...new Set(lot.map(p => p.employee_id))]
    const periodesDebut = [...new Set(lot.map(p => p.period_start))]
    const periodesFin = [...new Set(lot.map(p => p.period_end))]
    const { data, error } = await supabase
      .from('employee_payslips')
      .select('id, employee_id, period_start, period_end, slip_number, sent_at')
      .eq('enterprise_id', enterpriseId)
      .eq('est_vivant', true)
      .in('employee_id', employes)
      .in('period_start', periodesDebut)
      .in('period_end', periodesFin)
    //  ⚠️ On ne devine PAS « personne n'occupe la place » quand la lecture
    //     échoue. C'est le seul endroit où une erreur silencieuse effacerait
    //     un bulletin remis.
    if (error) throw new PayrollDeliveryBlocked(
      `Impossible de vérifier les bulletins déjà remis (${error.message}). Aucun envoi n'a été effectué, aucune fiche n'a été écrasée.`,
    )
    occupations.push(...(data || []))
  }

  const cleOccupant = value => `${value.employee_id}:${value.period_start}:${value.period_end}`
  const occupantDe = new Map()
  for (const o of occupations) occupantDe.set(cleOccupant(o), o)

  //  ⚠️ SI L'ON NE DOIT PAS RECTIFIER, ON REFUSE AVANT D'ÉCRIRE.
  //     Un « renvoi » silencieux d'un bulletin déjà remis doit être une
  //     décision, pas un effet de bord.
  if (!rectifier) {
    const deja = payloads.find(p => occupantDe.has(cleOccupant(p)))
    if (deja) {
      const o = occupantDe.get(cleOccupant(deja))
      throw new PayrollPeriodOccupied(
        `Un bulletin a déjà été remis pour cette période${o?.slip_number ? ` (${o.slip_number})` : ''}. `
        + 'Le remplacer crée une rectification : l’original est conservé. Confirmez la rectification pour continuer.',
      )
    }
  }

  // ── CONSTRUIRE LE LOT PUIS DÉLÉGUER L'ACTE ATOMIQUE AU SERVEUR ─────────
  // La RPC seule décide des colonnes de workflow et de l'original d'une rectification.
  const aEnvoyer = payloads.map(payload => Object.fromEntries(
    Object.entries(payload).filter(([column]) => !COLONNES_WORKFLOW.has(column)),
  ))
  if (!isCurrent()) throw new PayrollDeliveryBlocked('Le contexte de calcul a changé. Recalculez avant envoi.')
  const enterpriseId = aEnvoyer[0]?.enterprise_id
  const { data, error } = await supabase.rpc('encheck_paie_remettre_lot_v1', {
    p_enterprise: enterpriseId,
    p_request: requestKey,
    p_lot: aEnvoyer,
    p_rectifier: rectifier,
  })
  if (error) throw new PayrollDeliveryBlocked(
    `Remise atomique refusée (${error.message}). Consultez l’historique avant de réessayer.`,
  )
  const idsRetournes = Array.isArray(data) ? data : []
  const attendus = new Set(aEnvoyer.map(p => p.employee_id))
  if (idsRetournes.length !== attendus.size || idsRetournes.some(id => !attendus.has(id))) {
    throw new PayrollDeliveryBlocked('La réponse de remise est incomplète. Vérifiez l’historique avant de réessayer.')
  }
  return aEnvoyer.map(p => p.employee_id)
}

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/
const COLONNES_WORKFLOW = new Set([
  'is_deleted', 'deleted_at', 'deleted_by', 'status', 'is_rectification', 'original_payslip_id',
])

export async function retirerBulletinRemis(client, { enterpriseId, employeeId, periodStart, periodEnd }) {
  const dateValide = date => {
    if (typeof date !== 'string' || !DATE_ISO.test(date)) return false
    const parsed = new Date(`${date}T00:00:00Z`)
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
  }
  if (!enterpriseId || !employeeId || !dateValide(periodStart) || !dateValide(periodEnd) || periodStart > periodEnd) {
    throw new PayrollDeliveryBlocked('Entreprise, salarié ou période de retrait invalide.')
  }
  let resultat
  try {
    resultat = await (client || supabase).rpc('encheck_paie_bulletin_retirer_v1', {
      p_enterprise: enterpriseId,
      p_employee: employeeId,
      p_debut: periodStart,
      p_fin: periodEnd,
    })
  } catch {
    throw new PayrollDeliveryBlocked('Retrait non confirmé. Consultez l’historique avant de réessayer.')
  }
  if (!resultat || resultat.error) {
    throw new PayrollDeliveryBlocked('Retrait refusé. Vérifiez les droits et consultez l’historique avant de réessayer.')
  }
  if (resultat.data?.retiree !== true || typeof resultat.data.deja_retiree !== 'boolean') {
    throw new PayrollDeliveryBlocked('La réponse de retrait est illisible. Vérifiez l’historique avant de réessayer.')
  }
  return resultat.data
}
