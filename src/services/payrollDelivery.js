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

/** verifierAvantRemise succeeds with void, and rejects by throwing — never a result object.
 * Les vérifications précèdent les écritures, mais la libération des anciens
 * bulletins et l'insertion sont deux requêtes distinctes : elles ne forment
 * pas une transaction atomique. Le prototype privé de remplacement n'est pas
 * raccordé ; ne pas utiliser ce chemin pour une entreprise basculée. */
export async function publishPayrollBatch(rows, buildPayload, {
  automatic = false, taxOverride = null, isCurrent = () => true, rectifier = true,
} = {}) {
  if (!rows.length) throw new PayrollDeliveryBlocked('Aucune fiche calculée à envoyer.')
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
    const key = `${payload.enterprise_id}:${payload.employee_id}:${payload.period_start}:${payload.period_end}`
    if (identities.has(key)) throw new PayrollDeliveryBlocked('Le lot contient deux fiches pour le même salarié et la même période. Recalculez avant envoi.')
    identities.add(key)
    if (taxUnverified) payload.details = { ...payload.details, impot_a_verifier: true, tax_delivery_override: {
      acknowledged: true, confirmed_by: taxOverride.confirmedBy, confirmed_at: new Date().toISOString(),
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

  const occupations = []
  for (const [enterpriseId, lot] of parEntreprise) {
    const employes = [...new Set(lot.map(p => p.employee_id))]
    const periodes = [...new Set(lot.map(p => p.period_start))]
    const { data, error } = await supabase
      .from('employee_payslips')
      .select('id, employee_id, period_start, period_end, slip_number, sent_at')
      .eq('enterprise_id', enterpriseId)
      .eq('est_vivant', true)
      .in('employee_id', employes)
      .in('period_start', periodes)
    //  ⚠️ On ne devine PAS « personne n'occupe la place » quand la lecture
    //     échoue. C'est le seul endroit où une erreur silencieuse effacerait
    //     un bulletin remis.
    if (error) throw new PayrollDeliveryBlocked(
      `Impossible de vérifier les bulletins déjà remis (${error.message}). Aucun envoi n'a été effectué, aucune fiche n'a été écrasée.`,
    )
    occupations.push(...(data || []))
  }

  const occupantDe = new Map()
  for (const o of occupations) occupantDe.set(`${o.employee_id}:${o.period_start}`, o)

  //  ⚠️ SI L'ON NE DOIT PAS RECTIFIER, ON REFUSE AVANT D'ÉCRIRE.
  //     Un « renvoi » silencieux d'un bulletin déjà remis doit être une
  //     décision, pas un effet de bord.
  if (!rectifier) {
    const deja = payloads.find(p => occupantDe.has(`${p.employee_id}:${p.period_start}`))
    if (deja) {
      const o = occupantDe.get(`${deja.employee_id}:${deja.period_start}`)
      throw new PayrollPeriodOccupied(
        `Un bulletin a déjà été remis pour cette période${o?.slip_number ? ` (${o.slip_number})` : ''}. `
        + 'Le remplacer crée une rectification : l’original est conservé. Confirmez la rectification pour continuer.',
      )
    }
  }

  // ── ① LIBÉRER LA PLACE, SANS EFFACER ───────────────────────────────────
  if (occupantDe.size > 0) {
    const aLiberer = [...occupantDe.values()].map(o => o.id)
    const { error: liberationError } = await supabase
      .from('employee_payslips')
      .update({ est_vivant: false })
      .in('id', aLiberer)
    if (liberationError) throw new PayrollDeliveryBlocked(
      `Impossible de libérer la période des bulletins à rectifier (${liberationError.message}). Aucun envoi n'a été effectué.`,
    )
  }

  // ── ② INSÉRER LE NOUVEAU, À CÔTÉ DE L'ORIGINAL ─────────────────────────
  const aEnvoyer = payloads.map(p => {
    const o = occupantDe.get(`${p.employee_id}:${p.period_start}`)
    if (!o) return p
    return {
      ...p,
      //  Le nouveau document DIT qu'il corrige. Sans ces deux champs, la
      //  base refuserait (déclencheur) et la chaîne de preuve serait rompue.
      is_rectification: true,
      original_payslip_id: o.id,
      rectification_reason: p.rectification_reason
        || 'Recalcul du bulletin avec les règles du pays de l’entreprise.',
    }
  })

  //  L'upsert est groupé, mais une erreur ici ne restaure PAS les lignes
  //  libérées par l'UPDATE précédent : les deux appels ne sont pas atomiques.
  //  Il faut une transaction serveur avant d'autoriser la bascule.
  const { error } = await supabase.from('employee_payslips').upsert(aEnvoyer, {
    onConflict: 'enterprise_id,employee_id,period_start,period_end,est_vivant',
  })
  if (error) throw error
  return aEnvoyer.map(payload => payload.employee_id)
}
