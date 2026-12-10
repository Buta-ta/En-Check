// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
/**
 * ⚠️ LE FAUX CLIENT DOIT SAVOIR LIRE, DEPUIS LE 10/12/2026.
 * `publishPayrollBatch` ne se contente plus d'écrire : il DEMANDE d'abord
 * quels bulletins vivants occupent déjà leur période, pour ne pas écraser un
 * bulletin remis. Un faux client qui ne saurait qu'écrire ne testerait plus
 * le vrai chemin — il testerait un chemin qui n'existe pas.
 */
const mock = vi.hoisted(() => ({
  upsert: vi.fn(),
  select: vi.fn(),
  update: vi.fn(),
  from: vi.fn(),
  //  Ce que la lecture rend : aucun occupant par défaut.
  occupants: { value: [] },
  liberation: { value: { error: null } },
  lecture: { value: { data: null, error: null } },
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (...args) => {
      mock.from(...args)
      return {
        upsert: mock.upsert,
        update: (patch) => {
          mock.update(patch)
          return { in: () => Promise.resolve(mock.liberation.value) }
        },
        select: () => {
          mock.select()
          //  Chaîne PostgREST : .eq().eq().in().in() → thenable.
          const chaine = {
            eq: () => chaine,
            in: () => chaine,
            then: (resolve) => Promise.resolve({
              data: mock.lecture.value.error ? null : mock.occupants.value,
              error: mock.lecture.value.error,
            }).then(resolve),
          }
          return chaine
        },
      }
    },
  },
}))
import { publishPayrollBatch, PayrollDeliveryBlocked, PayrollIncoherent } from '../payrollDelivery'
import TaxationService from '../taxationService'
import PaieDeliveryControl from '../../components/PaieDeliveryControl'
import PaieTaxOverrideDialog from '../../components/PaieTaxOverrideDialog'
const row = (id, patch = {}) => ({ employee: { id }, grossSalary: 100000, netSalary: 90000, impot_a_verifier: false, profile: { salary_type: 'monthly', base_salary: 100000 }, ...patch })
const payload = row => ({ enterprise_id: 'a', employee_id: row.employee.id, period_start: '2026-10-01', period_end: '2026-10-31', currency: 'XOF', status: 'sent' })
let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.from.mockClear()
  mock.select.mockClear()
  mock.update.mockClear()
  mock.upsert.mockReset().mockResolvedValue({ error: null })
  mock.occupants.value = []
  mock.liberation.value = { error: null }
  mock.lecture.value = { data: null, error: null }
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })
it('respecte le vrai contrat void du garde fiscal et envoie un bulletin vérifié', async () => {
  expect(TaxationService.verifierAvantRemise(row('e'))).toBeUndefined()
  await expect(publishPayrollBatch([row('e')], payload)).resolves.toEqual(['e'])
  expect(mock.upsert).toHaveBeenCalledWith([payload(row('e'))], { onConflict: 'enterprise_id,employee_id,period_start,period_end,est_vivant' })
  //  ⚠️ La lecture précède l'écriture : sans elle, on ne saurait pas si un
  //     bulletin remis occupe déjà la période.
  expect(mock.select).toHaveBeenCalledBefore(mock.upsert)
})
it('intercepte le refus fiscal dans une erreur métier explicite, avant toute écriture', async () => {
  await expect(publishPayrollBatch([row('e', { impot_a_verifier: true })], payload)).rejects.toThrow(PayrollDeliveryBlocked)
  expect(mock.upsert).not.toHaveBeenCalled()
})
it('un seul bulletin non vérifié bloque tout le lot, manuel ou automatique', async () => {
  for (const automatic of [false, true]) {
    await expect(publishPayrollBatch([row('e'), row('f', { impot_a_verifier: true })], payload, { automatic })).rejects.toThrow('Aucun envoi de ce lot')
  }
  expect(mock.from).not.toHaveBeenCalled()
})
it('préserve aussi un drapeau fiscal imbriqué', async () => {
  await expect(publishPayrollBatch([row('e', { taxation: { impot_a_verifier: true } })], payload)).rejects.toThrow(PayrollDeliveryBlocked)
  expect(mock.upsert).not.toHaveBeenCalled()
})
it('valide toutes les fiches avant un unique upsert groupé', async () => {
  await expect(publishPayrollBatch([row('e'), row('f')], payload, { automatic: true })).resolves.toEqual(['e','f'])
  expect(mock.upsert).toHaveBeenCalledOnce(); expect(mock.upsert.mock.calls[0][0]).toHaveLength(2)
  //  Un seul lot, une seule écriture — la vérification d'occupation ne doit
  //  pas multiplier les appels d'écriture.
  expect(mock.update).not.toHaveBeenCalled()
})
it('refuse devise absente, montant inconnu, identité absente et doublons', async () => {
  await expect(publishPayrollBatch([row('e')], r => ({ ...payload(r), currency: null }))).rejects.toThrow(PayrollDeliveryBlocked)
  await expect(publishPayrollBatch([row('e', { netSalary: null })], payload)).rejects.toThrow(PayrollDeliveryBlocked)
  await expect(publishPayrollBatch([row('')], payload)).rejects.toThrow(PayrollDeliveryBlocked)
  await expect(publishPayrollBatch([row('e'), row('e')], payload)).rejects.toThrow(PayrollDeliveryBlocked)
  expect(mock.upsert).not.toHaveBeenCalled()
})
it('bloque l’auto-envoi des profils invalides même après « générer quand même »', async () => {
  await expect(publishPayrollBatch([row('e', { profile: { salary_type: 'hourly', hourly_rate: 0 } })], payload, { automatic: true })).rejects.toThrow('base salariale valide')
  expect(mock.upsert).not.toHaveBeenCalled()
})
it('contexte périmé et lot vide : aucune requête', async () => {
  await expect(publishPayrollBatch([row('e')], payload, { isCurrent: () => false })).rejects.toThrow('contexte')
  await expect(publishPayrollBatch([], payload)).rejects.toThrow('Aucune fiche')
  await expect(publishPayrollBatch([row('e', { periodStart: '2026-09-01' })], payload)).rejects.toThrow('période du bulletin')
  expect(mock.upsert).not.toHaveBeenCalled()
})
it('remonte les erreurs réseau/RLS et permet de réessayer sans conserver de faux succès', async () => {
  mock.upsert.mockResolvedValueOnce({ error: new Error('RLS') })
  await expect(publishPayrollBatch([row('e')], payload)).rejects.toThrow('RLS')
  await expect(publishPayrollBatch([row('e')], payload)).resolves.toEqual(['e'])
})
it('le switch expose son état, son effet et le blocage dans un message accessible', async () => {
  const change = vi.fn()
  await act(async () => root.render(<PaieDeliveryControl enabled={false} onChange={change} busy={false} notice={{ error: true, text: 'Envoi bloqué' }}/>))
  const control = host.querySelector('[role="switch"]'); expect(control.checked).toBe(false)
  await act(async () => control.click()); expect(change).toHaveBeenCalledWith(true)
  expect(host.querySelector('[role="alert"]').textContent).toBe('Envoi bloqué')
  await act(async () => root.render(<PaieDeliveryControl enabled onChange={change} busy/>))
  expect(host.querySelector('input').disabled).toBe(true); expect(host.textContent).toContain('met aussi à jour')
})
it('le bouton porte son nom court : « Envoyer auto les fiches de paie »', async () => {
  await act(async () => root.render(<PaieDeliveryControl enabled onChange={() => {}} busy={false} notice={null}/>))
  const control = host.querySelector('[role="switch"]')
  //  le libellé visible et le nom accessible disent la même chose
  expect(host.querySelector('.pw-delivery-switch strong').textContent).toBe('Envoyer auto les fiches de paie')
  expect(control.getAttribute('aria-label')).toBe('Envoyer auto les fiches de paie')
  //  et l'ancienne formule ne traîne plus
  expect(host.textContent).not.toContain('Envoyer automatiquement')
})
it('câblage : désactivé par défaut, périmètre limité, snapshots et verrouillage des formulaires', () => {
  const source = readFileSync('src/pages/FichesPaie.jsx', 'utf8')
  expect(source).toContain('const [autoSendAfterCalculation, setAutoSendAfterCalculation] = useState(false)')
  expect(source).toContain('setAutoSendAfterCalculation(false); setDeliveryNotice(null) }, [enterpriseId, periodStart, periodEnd]')
  expect(source).toContain('await deliverRows(rows, { automatic: true, request, payrollSettings: persistedSettings')
  expect(source).toContain('if (calculationLock.current || deliveryLock.current) return')
  expect(source).toContain('<fieldset disabled={loadingPreview || sendingSlips}')
  expect(source).not.toContain('.remissable')
})

const override = { acknowledged: true, confirmedBy: 'admin-1' }
it('autorisation explicite : lot unique, fiscalité inchangée, trace uniquement sur les fiches concernées', async () => {
  const unverified = row('e', { impot_a_verifier: true, taxation: { impot_a_verifier: true } })
  const snapshot = structuredClone(unverified)
  await publishPayrollBatch([unverified, row('f')], r => ({ ...payload(r), details: { taxation: r.taxation, keep: 'snapshot' } }), { taxOverride: override })
  expect(mock.upsert).toHaveBeenCalledOnce()
  const [first, second] = mock.upsert.mock.calls[0][0]
  expect(first.details).toMatchObject({ impot_a_verifier: true, keep: 'snapshot', taxation: { impot_a_verifier: true }, tax_delivery_override: { acknowledged: true, confirmed_by: 'admin-1' } })
  expect(Number.isFinite(Date.parse(first.details.tax_delivery_override.confirmed_at))).toBe(true)
  expect(second.details.tax_delivery_override).toBeUndefined()
  expect(unverified).toEqual(snapshot)
})
it('refuse toute autorisation incomplète et interdit son emploi en automatique', async () => {
  for (const taxOverride of [null, {}, { acknowledged: true }, { confirmedBy: 'a' }, { ...override, acknowledged: false }, { ...override, confirmedBy: ' ' }, { ...override, confirmedBy: 123 }]) {
    await expect(publishPayrollBatch([row('e', { impot_a_verifier: true })], payload, { taxOverride })).rejects.toThrow('règles d’impôt')
  }
  await expect(publishPayrollBatch([row('e', { impot_a_verifier: true })], payload, { automatic: true, taxOverride: override })).rejects.toThrow('règles d’impôt')
  expect(mock.upsert).not.toHaveBeenCalled()
})
it('une dérogation fiscale ne contourne ni montants, ni devise, ni doublons, ni contexte', async () => {
  const r = row('e', { impot_a_verifier: true })
  const options = { taxOverride: override }
  await expect(publishPayrollBatch([{ ...r, grossSalary: NaN }], payload, options)).rejects.toThrow('brut ou un net')
  await expect(publishPayrollBatch([r], r => ({ ...payload(r), currency: '' }), options)).rejects.toThrow('devise')
  await expect(publishPayrollBatch([r, r], payload, options)).rejects.toThrow('deux fiches')
  await expect(publishPayrollBatch([r], payload, { ...options, isCurrent: () => false })).rejects.toThrow('contexte')
  expect(mock.upsert).not.toHaveBeenCalled()
})
it('la confirmation ne persiste pas pour les prochains envois', async () => {
  const rows = [row('e', { taxation: { impot_a_verifier: true } })]
  await publishPayrollBatch(rows, payload, { taxOverride: override })
  await expect(publishPayrollBatch(rows, payload)).rejects.toThrow('règles d’impôt')
  expect(mock.upsert).toHaveBeenCalledOnce()
})
it('la dérogation ne masque pas un refus RLS', async () => {
  mock.upsert.mockResolvedValueOnce({ error: new Error('RLS') })
  await expect(publishPayrollBatch([row('e', { impot_a_verifier: true })], payload, { taxOverride: override })).rejects.toThrow('RLS')
})
it('aide fermée par défaut et action exceptionnelle disponible sans masquer le statut', async () => {
  const onOverride = vi.fn()
  await act(async () => root.render(<PaieDeliveryControl enabled onChange={() => {}} onOverride={onOverride} notice={{ error: true, taxReview: true, text: 'Fiscalité à vérifier' }}/>))
  expect(host.querySelector('details').open).toBe(false)
  expect(host.querySelector('[role="switch"]').checked).toBe(true)
  expect(host.querySelector('.pw-delivery-switch').textContent).toContain('Activé')
  await act(async () => host.querySelector('button').click())
  expect(onOverride).toHaveBeenCalledOnce()
})
it('dialogue : aucune confirmation sans reconnaissance explicite, fermeture par Échap', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  const onConfirm = vi.fn(), onCancel = vi.fn()
  await act(async () => root.render(<PaieTaxOverrideDialog rows={[row('e')]} periodStart="2026-10-01" periodEnd="2026-10-31" onConfirm={onConfirm} onCancel={onCancel}/>))
  const buttons = host.querySelectorAll('button')
  expect(buttons[1].disabled).toBe(true)
  await act(async () => buttons[1].click())
  expect(onConfirm).not.toHaveBeenCalled()
  await act(async () => host.querySelector('input').click())
  expect(buttons[1].disabled).toBe(false)
  await act(async () => buttons[1].click())
  expect(onConfirm).toHaveBeenCalledOnce()
  await act(async () => host.querySelector('dialog').dispatchEvent(new Event('cancel', { bubbles: true, cancelable: true })))
  expect(onCancel).toHaveBeenCalledOnce()
})
it('le contexte annule la confirmation et seul le clic confirmé fournit la dérogation', () => {
  const source = readFileSync('src/pages/FichesPaie.jsx', 'utf8')
  expect(source).toContain('setPreviewRows([]); setTaxConfirmation(null)')
  expect(source).toContain("if (activeTab !== 'preview') setTaxConfirmation(null)")
  expect(source).toContain('request === generationRequest.current')
  expect(source).toContain('taxOverride: { acknowledged: true, confirmedBy: admin?.id }')
  expect(source).toContain('!options.automatic && !options.taxOverride')
})

// ═══════════════════════════════════════════════════════════════════════════
// REMPLACER N'EST PAS ÉCRASER — le cœur de la rectification
//
// Mesure du 10/12/2026 : renvoyer un bulletin recalculé écrasait en place
// `FP-202604-0001`, sa date d'envoi du 15/04/2026 et le PDF déjà remis.
// Ces tests verrouillent le chemin qui remplace la destruction.
// ═══════════════════════════════════════════════════════════════════════════

it('un bulletin déjà remis : il est LIBÉRÉ, pas effacé, et le nouveau le désigne', async () => {
  mock.occupants.value = [{
    id: 'payslip-original', employee_id: 'e', period_start: '2026-10-01',
    period_end: '2026-10-31', slip_number: 'FP-202604-0001', sent_at: '2026-04-15T14:55:41Z',
  }]

  await expect(publishPayrollBatch([row('e')], payload)).resolves.toEqual(['e'])

  //  ① La place est libérée — par un UPDATE, JAMAIS par une suppression.
  expect(mock.update).toHaveBeenCalledWith({ est_vivant: false })
  //  ② Le nouveau s'insère à côté, et se déclare comme une rectification.
  const [envoyes] = mock.upsert.mock.calls[0]
  expect(envoyes[0].is_rectification).toBe(true)
  expect(envoyes[0].original_payslip_id).toBe('payslip-original')
  expect(envoyes[0].rectification_reason).toMatch(/règles du pays/)
})

it('aucun occupant : on n’écrit pas est_vivant = false pour rien', async () => {
  mock.occupants.value = []
  await publishPayrollBatch([row('e')], payload)
  expect(mock.update).not.toHaveBeenCalled()
  const [envoyes] = mock.upsert.mock.calls[0]
  expect(envoyes[0].is_rectification).toBeUndefined()
})

it('une lecture qui échoue ne devient JAMAIS « personne n’occupe la place »', async () => {
  //  ⚠️ C'est le seul endroit où une erreur silencieuse effacerait un
  //     bulletin remis. Un « data: null » mal interprété suffirait.
  mock.lecture.value = { data: null, error: { message: 'timeout réseau' } }
  await expect(publishPayrollBatch([row('e')], payload)).rejects.toThrow(/timeout réseau/)
  expect(mock.upsert).not.toHaveBeenCalled()
  expect(mock.update).not.toHaveBeenCalled()
})

it('une libération qui échoue arrête tout avant l’insertion', async () => {
  mock.occupants.value = [{ id: 'payslip-original', employee_id: 'e', period_start: '2026-10-01' }]
  mock.liberation.value = { error: { message: 'RLS refuse' } }
  await expect(publishPayrollBatch([row('e')], payload)).rejects.toThrow(/RLS refuse/)
  //  ⚠️ Surtout pas d'insertion : on aurait deux bulletins vivants sur la
  //     même période, et l'index unique les refuserait APRÈS coup.
  expect(mock.upsert).not.toHaveBeenCalled()
})

it('rectifier: false refuse AVANT d’écrire, avec le numéro du bulletin en cause', async () => {
  mock.occupants.value = [{
    id: 'payslip-original', employee_id: 'e', period_start: '2026-10-01', slip_number: 'FP-202604-0001',
  }]
  await expect(
    publishPayrollBatch([row('e')], payload, { rectifier: false }),
  ).rejects.toThrow(/FP-202604-0001/)
  expect(mock.upsert).not.toHaveBeenCalled()
  expect(mock.update).not.toHaveBeenCalled()
})


// ═══════════════════════════════════════════════════════════════════════════
// 🔎 LE BULLETIN SE CONTREDIT — le cas d'avril, rejoué à l'envoi
// ═══════════════════════════════════════════════════════════════════════════
//  Ces tests portent sur les VRAIES valeurs d'avril 2026 : règles du Cameroun
//  (`CMR`) sur une entreprise déclarée au Bénin (`BJ`), 16 806 F retenus au
//  lieu de 26 660 F. Le contrôle doit refuser — et AVANT toute écriture.

const avrilEnCmr = (patch = {}) => row('e', {
  paysEntreprise: 'BJ',
  details: { taxation: { config: { countryCode: 'CMR', taxBrackets: [{ tax_rate: 50, bracket_order: 2 }] } } },
  ...patch,
})

it('refuse un bulletin calculé avec le barème d’un AUTRE pays que l’entreprise', async () => {
  await expect(publishPayrollBatch([avrilEnCmr()], payload)).rejects.toThrow(PayrollIncoherent)
  expect(mock.upsert).not.toHaveBeenCalled()
  expect(mock.update).not.toHaveBeenCalled()
})

it('nomme la fiche refusée — on ne cherche pas « laquelle » à la main', async () => {
  const b = avrilEnCmr({ employee: { id: 'e', last_name: 'BIYOKILA' } })
  await expect(publishPayrollBatch([b], payload)).rejects.toThrow(/BIYOKILA/)
})

it('⚠️ CE REFUS NE SE DÉROGE PAS — aucune confirmation ne rend un barème camerounais béninois', async () => {
  //  Un doute fiscal se lève par une signature. Une CONTRADICTION, non.
  await expect(
    publishPayrollBatch([avrilEnCmr()], payload, {
      taxOverride: { acknowledged: true, confirmedBy: 'admin-1' },
    }),
  ).rejects.toThrow(PayrollIncoherent)
  expect(mock.upsert).not.toHaveBeenCalled()
})

it('le même bulletin calculé au BÉNIN passe — le contrôle ne bloque pas tout', async () => {
  const benin = row('e', {
    paysEntreprise: 'BJ',
    details: { taxation: { config: { countryCode: 'BEN', taxBrackets: [1, 2, 3, 4, 5] } } },
  })
  await expect(publishPayrollBatch([benin], payload)).resolves.toBeDefined()
})

it('ne confond pas le code court et le code long : BJ et BEN sont le même pays', async () => {
  const b = row('e', {
    paysEntreprise: 'ben',
    details: { taxation: { config: { countryCode: 'BJ', taxBrackets: [1, 2, 3, 4, 5] } } },
  })
  await expect(publishPayrollBatch([b], payload)).resolves.toBeDefined()
})
