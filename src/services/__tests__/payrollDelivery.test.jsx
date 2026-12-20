// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
/**
 * ⚠️ LE FAUX CLIENT DOIT SAVOIR PRÉLIRE ET APPELER LA RPC.
 * `publishPayrollBatch` affiche les occupants connus puis délègue l'écriture
 * à une transaction serveur. Le faux client couvre ce chemin ainsi que le
 * retrait atomique, sans simuler d'UPDATE ou d'UPSERT client.
 */
const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  select: vi.fn(),
  from: vi.fn(),
  //  Ce que la lecture de précontrôle rend : aucun occupant par défaut.
  occupants: { value: [] },
  lecture: { value: { data: null, error: null } },
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (...args) => mock.rpc(...args),
    from: (...args) => {
      mock.from(...args)
      return {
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
import { nouvelleCleRemise, publishPayrollBatch, retirerBulletinRemis, PayrollDeliveryBlocked, PayrollIncoherent } from '../payrollDelivery'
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
  mock.rpc.mockReset().mockImplementation(async (nom, args) => ({
    data: nom === 'encheck_paie_remettre_lot_v1'
      ? args.p_lot.map(item => item.employee_id)
      : { retiree: true, deja_retiree: false, id: 'payslip-1' },
    error: null,
  }))
  mock.occupants.value = []
  mock.lecture.value = { data: null, error: null }
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })
it('respecte le vrai contrat void du garde fiscal et envoie un bulletin vérifié', async () => {
  expect(TaxationService.verifierAvantRemise(row('e'))).toBeUndefined()
  await expect(publishPayrollBatch([row('e')], payload)).resolves.toEqual(['e'])
  expect(mock.rpc).toHaveBeenCalledOnce()
  const [nom, args] = mock.rpc.mock.calls[0]
  expect(nom).toBe('encheck_paie_remettre_lot_v1')
  expect(args).toMatchObject({
    p_enterprise: 'a', p_rectifier: true,
    p_lot: [{ enterprise_id: 'a', employee_id: 'e', period_start: '2026-10-01', period_end: '2026-10-31', currency: 'XOF' }],
  })
  expect(args.p_request).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i)
  //  ⚠️ Le contrôle d'occupation reste une prélecture d'interface; l'écriture
  //     unique, atomique et autoritaire est la RPC transactionnelle.
  expect(mock.select).toHaveBeenCalledBefore(mock.rpc)
})
it('génère une clé v4 et conserve le request_id avec son horodatage de reprise', async () => {
  expect(nouvelleCleRemise()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  const requestId = '50000000-0000-4000-8000-000000000001'
  const sentAt = '2026-10-20T12:34:56.000Z'
  await publishPayrollBatch([row('e')], r => ({ ...payload(r), sent_at: sentAt }), {
    requestId, deliveryTimestamp: sentAt,
  })
  expect(mock.rpc.mock.calls[0][1]).toMatchObject({
    p_request: requestId, p_lot: [{ employee_id: 'e', sent_at: sentAt }],
  })
  await expect(publishPayrollBatch([row('e')], payload, { requestId: 'invalide' }))
    .rejects.toThrow('Clé de remise invalide')
})
it('retire par la RPC atomique et valide sa réponse idempotente', async () => {
  await expect(retirerBulletinRemis(null, {
    enterpriseId: 'a', employeeId: 'e', periodStart: '2026-10-01', periodEnd: '2026-10-31',
  })).resolves.toMatchObject({ retiree: true, deja_retiree: false })
  expect(mock.rpc).toHaveBeenCalledWith('encheck_paie_bulletin_retirer_v1', {
    p_enterprise: 'a', p_employee: 'e', p_debut: '2026-10-01', p_fin: '2026-10-31',
  })
})
it('refuse un retrait aux dates impossibles ou inversées avant toute RPC', async () => {
  for (const dates of [
    { periodStart: '2026-02-30', periodEnd: '2026-03-01' },
    { periodStart: '2026-11-01', periodEnd: '2026-10-31' },
  ]) {
    await expect(retirerBulletinRemis(null, { enterpriseId: 'a', employeeId: 'e', ...dates }))
      .rejects.toThrow('période de retrait invalide')
  }
  expect(mock.rpc).not.toHaveBeenCalled()
})
it('ne confirme jamais un retrait en erreur réseau, RLS ou réponse mal formée', async () => {
  mock.rpc.mockResolvedValueOnce({ data: null, error: { message: 'RLS' } })
  await expect(retirerBulletinRemis(null, {
    enterpriseId: 'a', employeeId: 'e', periodStart: '2026-10-01', periodEnd: '2026-10-31',
  })).rejects.toThrow('Retrait refusé')
  mock.rpc.mockResolvedValueOnce({ data: { retiree: true, deja_retiree: 'false' }, error: null })
  await expect(retirerBulletinRemis(null, {
    enterpriseId: 'a', employeeId: 'e', periodStart: '2026-10-01', periodEnd: '2026-10-31',
  })).rejects.toThrow('réponse de retrait est illisible')
  mock.rpc.mockRejectedValueOnce(new Error('timeout'))
  await expect(retirerBulletinRemis(null, {
    enterpriseId: 'a', employeeId: 'e', periodStart: '2026-10-01', periodEnd: '2026-10-31',
  })).rejects.toThrow('Retrait non confirmé')
})
it('intercepte le refus fiscal dans une erreur métier explicite, avant toute écriture', async () => {
  await expect(publishPayrollBatch([row('e', { impot_a_verifier: true })], payload)).rejects.toThrow(PayrollDeliveryBlocked)
  expect(mock.rpc).not.toHaveBeenCalled()
})
it('un seul bulletin non vérifié bloque tout le lot, manuel ou automatique', async () => {
  for (const automatic of [false, true]) {
    await expect(publishPayrollBatch([row('e'), row('f', { impot_a_verifier: true })], payload, { automatic })).rejects.toThrow('Aucun envoi de ce lot')
  }
  expect(mock.from).not.toHaveBeenCalled()
})
it('préserve aussi un drapeau fiscal imbriqué', async () => {
  await expect(publishPayrollBatch([row('e', { taxation: { impot_a_verifier: true } })], payload)).rejects.toThrow(PayrollDeliveryBlocked)
  expect(mock.rpc).not.toHaveBeenCalled()
})
it('valide tout le lot avant une unique RPC transactionnelle', async () => {
  await expect(publishPayrollBatch([row('e'), row('f')], payload, { automatic: true })).resolves.toEqual(['e','f'])
  expect(mock.rpc).toHaveBeenCalledOnce(); expect(mock.rpc.mock.calls[0][1].p_lot).toHaveLength(2)
  //  Un seul lot, une seule transaction serveur.
  expect(mock.rpc.mock.calls[0][0]).toBe('encheck_paie_remettre_lot_v1')
})
it('refuse devise absente, montant inconnu, identité absente et doublons', async () => {
  await expect(publishPayrollBatch([row('e')], r => ({ ...payload(r), currency: null }))).rejects.toThrow(PayrollDeliveryBlocked)
  await expect(publishPayrollBatch([row('e', { netSalary: null })], payload)).rejects.toThrow(PayrollDeliveryBlocked)
  await expect(publishPayrollBatch([row('')], payload)).rejects.toThrow(PayrollDeliveryBlocked)
  await expect(publishPayrollBatch([row('e'), row('e')], payload)).rejects.toThrow(PayrollDeliveryBlocked)
  expect(mock.rpc).not.toHaveBeenCalled()
})
it('bloque l’auto-envoi des profils invalides même après « générer quand même »', async () => {
  await expect(publishPayrollBatch([row('e', { profile: { salary_type: 'hourly', hourly_rate: 0 } })], payload, { automatic: true })).rejects.toThrow('base salariale valide')
  expect(mock.rpc).not.toHaveBeenCalled()
})
it('contexte périmé et lot vide : aucune requête', async () => {
  await expect(publishPayrollBatch([row('e')], payload, { isCurrent: () => false })).rejects.toThrow('contexte')
  await expect(publishPayrollBatch([], payload)).rejects.toThrow('Aucune fiche')
  await expect(publishPayrollBatch([row('e', { periodStart: '2026-09-01' })], payload)).rejects.toThrow('période du bulletin')
  expect(mock.rpc).not.toHaveBeenCalled()
})
it('remonte les erreurs réseau/RLS et permet de réessayer sans conserver de faux succès', async () => {
  mock.rpc.mockResolvedValueOnce({ data: null, error: new Error('RLS') })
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
  expect(mock.rpc).toHaveBeenCalledOnce()
  const [first, second] = mock.rpc.mock.calls[0][1].p_lot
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
  expect(mock.rpc).not.toHaveBeenCalled()
})
it('une dérogation fiscale ne contourne ni montants, ni devise, ni doublons, ni contexte', async () => {
  const r = row('e', { impot_a_verifier: true })
  const options = { taxOverride: override }
  await expect(publishPayrollBatch([{ ...r, grossSalary: NaN }], payload, options)).rejects.toThrow('brut ou un net')
  await expect(publishPayrollBatch([r], r => ({ ...payload(r), currency: '' }), options)).rejects.toThrow('devise')
  await expect(publishPayrollBatch([r, r], payload, options)).rejects.toThrow('plusieurs fiches')
  await expect(publishPayrollBatch([r], payload, { ...options, isCurrent: () => false })).rejects.toThrow('contexte')
  expect(mock.rpc).not.toHaveBeenCalled()
})
it('la confirmation ne persiste pas pour les prochains envois', async () => {
  const rows = [row('e', { taxation: { impot_a_verifier: true } })]
  await publishPayrollBatch(rows, payload, { taxOverride: override })
  await expect(publishPayrollBatch(rows, payload)).rejects.toThrow('règles d’impôt')
  expect(mock.rpc).toHaveBeenCalledOnce()
})
it('la dérogation ne masque pas un refus RLS', async () => {
  mock.rpc.mockResolvedValueOnce({ data: null, error: new Error('RLS') })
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

it('un bulletin déjà remis est signalé à la RPC : elle décide la rectification dans sa transaction', async () => {
  mock.occupants.value = [{
    id: 'payslip-original', employee_id: 'e', period_start: '2026-10-01',
    period_end: '2026-10-31', slip_number: 'FP-202604-0001', sent_at: '2026-04-15T14:55:41Z',
  }]

  await expect(publishPayrollBatch([row('e')], payload)).resolves.toEqual(['e'])

  expect(mock.rpc).toHaveBeenCalledOnce()
  const [nom, args] = mock.rpc.mock.calls[0]
  expect(nom).toBe('encheck_paie_remettre_lot_v1')
  expect(args.p_rectifier).toBe(true)
  // Le client ne choisit ni l'original ni le marqueur de rectification :
  // l'occupant est revalidé et lié par la transaction SQL.
  expect(args.p_lot[0]).not.toHaveProperty('is_rectification')
  expect(args.p_lot[0]).not.toHaveProperty('original_payslip_id')
  expect(args.p_lot[0]).toMatchObject({ employee_id: 'e', period_start: '2026-10-01' })
})

it('aucun occupant : le même point d’entrée atomique reçoit le lot normal', async () => {
  mock.occupants.value = []
  await publishPayrollBatch([row('e')], payload)
  expect(mock.rpc).toHaveBeenCalledOnce()
  expect(mock.rpc.mock.calls[0][1].p_lot[0].is_rectification).toBeUndefined()
})

it('une lecture qui échoue ne devient JAMAIS « personne n’occupe la place »', async () => {
  //  ⚠️ C'est le seul endroit où une erreur silencieuse effacerait un
  //     bulletin remis. Un « data: null » mal interprété suffirait.
  mock.lecture.value = { data: null, error: { message: 'timeout réseau' } }
  await expect(publishPayrollBatch([row('e')], payload)).rejects.toThrow(/timeout réseau/)
  expect(mock.rpc).not.toHaveBeenCalled()
})

it('une erreur de la transaction serveur remonte sans annoncer un succès', async () => {
  mock.occupants.value = [{ id: 'payslip-original', employee_id: 'e', period_start: '2026-10-01' }]
  mock.rpc.mockResolvedValueOnce({ data: null, error: { message: 'RLS refuse' } })
  await expect(publishPayrollBatch([row('e')], payload)).rejects.toThrow(/RLS refuse/)
  // La RPC unique garantit que libération et insertion sont annulées ensemble.
  expect(mock.rpc).toHaveBeenCalledOnce()
})

it('rectifier: false refuse AVANT d’écrire, avec le numéro du bulletin en cause', async () => {
  mock.occupants.value = [{
    id: 'payslip-original', employee_id: 'e', period_start: '2026-10-01',
    period_end: '2026-10-31', slip_number: 'FP-202604-0001',
  }]
  await expect(
    publishPayrollBatch([row('e')], payload, { rectifier: false }),
  ).rejects.toThrow(/FP-202604-0001/)
  expect(mock.rpc).not.toHaveBeenCalled()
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
  expect(mock.rpc).not.toHaveBeenCalled()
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
  expect(mock.rpc).not.toHaveBeenCalled()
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
