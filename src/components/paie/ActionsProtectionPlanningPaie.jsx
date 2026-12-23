import { useEffect, useState } from 'react'
import { CheckCircle2, Shield, X } from 'lucide-react'
import toast from 'react-hot-toast'
import PlanningProtectionBadge from '../PlanningProtectionBadge'
import { etablirBulletinPaie, verrouillerPeriodePaieEmploye } from '../../services/ecritureProtectionPlanning'
import { protectionPeriodePaie } from '../../services/protectionPeriodePaie'

export default function ActionsProtectionPlanningPaie({
  client,
  employee,
  enterpriseId,
  periodStart,
  periodEnd,
  protectionsPaie,
  row,
  previewRows,
  requestId,
  buildPayslipData,
  formatAmount,
  S,
  P,
}) {
  const [protectionAction, setProtectionAction] = useState(null)
  const [protectionMotif, setProtectionMotif] = useState('')
  const [protectionActionLoading, setProtectionActionLoading] = useState(false)
  const [etablissementCible, setEtablissementCible] = useState(null)
  const [confirmationEtablissement, setConfirmationEtablissement] = useState(false)
  const [etablissementLoading, setEtablissementLoading] = useState(false)
  const [historiqueResolue, setHistoriqueResolue] = useState(false)
  const protection = protectionPeriodePaie(protectionsPaie, employee?.id, periodStart, periodEnd)
  const fiscalAControler = Boolean(row?.impot_a_verifier || row?.taxation?.impot_a_verifier)
  useEffect(() => {
    let actif = true
    let sequence = 0
    const verifier = async () => {
      const appel = ++sequence
      setHistoriqueResolue(false)
      if (protection.etat !== 'historique_a_verifier' || !enterpriseId || !employee?.id || !periodStart || !periodEnd) return
      try {
        const { data, error } = await client.rpc('encheck_paie_conflit_etablissement_possible_v1', {
          p_enterprise: enterpriseId, p_employee: employee.id, p_debut: periodStart, p_fin: periodEnd,
        })
        if (actif && appel === sequence && !error && data?.enterprise_id === enterpriseId && data?.employee_id === employee.id &&
            data?.debut === periodStart && data?.fin === periodEnd && data?.possible === true) setHistoriqueResolue(true)
      } catch { /* Une lecture indisponible maintient le blocage. */ }
    }
    verifier()
    window.addEventListener('encheck:planning-protection-change', verifier)
    return () => { actif = false; window.removeEventListener('encheck:planning-protection-change', verifier) }
  }, [client, enterpriseId, employee?.id, periodStart, periodEnd, protection.etat])
  const peutEtablir = ['libre', 'confirmee'].includes(protection.etat) ||
    (protection.etat === 'historique_a_verifier' && historiqueResolue) ||
    (protection.etat === 'verrouillee' && protection.verrouPeriodeExacte)

  const actualiserProtections = () => {
    window.dispatchEvent(new Event('encheck:planning-protection-change'))
  }

  const demanderVerrouPeriode = verrouiller => {
    const employeeId = employee?.id
    if (!employeeId || protection.etat === 'indisponible') {
      toast.error('La protection de cette période est indisponible. Aucune commande n’a été ouverte.')
      return
    }
    if (verrouiller && !['libre', 'confirmee'].includes(protection.etat)) {
      toast.error('Cette période est déjà protégée ou doit être vérifiée avant toute commande.')
      return
    }
    if (!verrouiller && (!protection.verrouPeriodeExacte || protection.etat !== 'verrouillee')) {
      toast.error('Aucun verrou Paie modifiable correspondant exactement à cette période n’a été vérifié.')
      return
    }
    setProtectionAction({
      employeeId,
      employeeName: `${employee.first_name || ''} ${employee.last_name || ''}`.trim(),
      verrouiller,
      enterpriseId,
      periodStart,
      periodEnd,
    })
    setProtectionMotif('')
  }

  const confirmerVerrouPeriode = async () => {
    if (!protectionAction || !protectionMotif.trim() || protectionActionLoading) return
    if (protectionAction.enterpriseId !== enterpriseId || protectionAction.periodStart !== periodStart || protectionAction.periodEnd !== periodEnd) {
      toast.error('La période a changé. Fermez la fenêtre et relisez les protections avant de réessayer.')
      setProtectionAction(null)
      setProtectionMotif('')
      return
    }
    setProtectionActionLoading(true)
    try {
      const resultat = await verrouillerPeriodePaieEmploye(client, {
        enterpriseId,
        employeeId: protectionAction.employeeId,
        debut: periodStart,
        fin: periodEnd,
        motif: protectionMotif.trim(),
        verrouiller: protectionAction.verrouiller,
      })
      if (!resultat.ok) throw new Error(resultat.message)
      toast.success(protectionAction.verrouiller
        ? 'Période verrouillée pour la paie.'
        : 'Période déverrouillée avec motif et trace serveur.')
      setProtectionAction(null)
      setProtectionMotif('')
      actualiserProtections()
    } catch (error) {
      toast.error(error.message || 'Commande de protection indisponible.')
    } finally {
      setProtectionActionLoading(false)
    }
  }

  const demanderEtablissement = () => {
    const verrouPaieExact = protection.verrouPeriodeExacte
    if (protection.etat === 'indisponible' || protection.etat === 'etablie' ||
        (protection.etat === 'historique_a_verifier' && !historiqueResolue) ||
        (protection.etat === 'verrouillee' && !verrouPaieExact)) {
      toast.error('Protection active ou historique à vérifier : l’établissement direct est bloqué.')
      return
    }
    if (fiscalAControler) {
      toast.error('Règles fiscales à vérifier : finalisez le contrôle fiscal avant l’établissement durable.')
      return
    }
    if (!previewRows?.includes(row) || !enterpriseId || !periodStart || !periodEnd) {
      toast.error('Cet aperçu n’est plus celui de la période sélectionnée. Recalculez avant de confirmer.')
      return
    }
    setEtablissementCible({ row, request: requestId, enterpriseId, periodStart, periodEnd })
    setConfirmationEtablissement(false)
  }

  const confirmerEtablissement = async () => {
    const cible = etablissementCible
    if (!cible || !confirmationEtablissement || etablissementLoading) return
    if (cible.request !== requestId || cible.enterpriseId !== enterpriseId ||
        cible.periodStart !== periodStart || cible.periodEnd !== periodEnd || !previewRows?.includes(cible.row)) {
      toast.error('L’aperçu a changé. Fermez cette fenêtre et recalculez avant tout établissement.')
      setEtablissementCible(null)
      setConfirmationEtablissement(false)
      return
    }
    setEtablissementLoading(true)
    try {
      const resultat = await etablirBulletinPaie(client, buildPayslipData(cible.row), confirmationEtablissement)
      if (!resultat.ok) throw new Error(resultat.message)
      toast.success(`Bulletin établi durablement pour ${cible.row.employee.first_name} ${cible.row.employee.last_name}. Il n’a pas été envoyé ni payé.`)
      setEtablissementCible(null)
      setConfirmationEtablissement(false)
      actualiserProtections()
    } catch (error) {
      toast.error(error.message || 'Établissement du bulletin indisponible.')
    } finally {
      setEtablissementLoading(false)
    }
  }

  return <>
    <PlanningProtectionBadge protection={protection} />
    {((protection.verrouPeriodeExacte && protection.etat === 'verrouillee') ||
      ['libre', 'confirmee'].includes(protection.etat)) && (
      <button type="button" className="pw-settings-button" disabled={protectionActionLoading}
        onClick={() => demanderVerrouPeriode(!protection.verrouPeriodeExacte)}
        title={protection.verrouPeriodeExacte
          ? 'Déverrouiller cette période avec un motif obligatoire'
          : 'Geler les écritures ordinaires pour cette période'}>
        <Shield size={14} />
        <span>{protectionActionLoading ? 'Patientez…' : protection.verrouPeriodeExacte ? 'Déverrouiller' : 'Verrouiller pour paie'}</span>
      </button>
    )}
    <button type="button" className="pw-settings-button pw-settings-button-primary"
      disabled={!peutEtablir || fiscalAControler || etablissementLoading}
      onClick={demanderEtablissement}
      title={fiscalAControler
        ? 'Contrôle fiscal requis avant établissement'
        : !peutEtablir ? 'Protection ou historique empêchant l’établissement' : 'Ouvrir la confirmation explicite de l’aperçu'}>
      <CheckCircle2 size={14} />
      <span>{etablissementLoading ? 'Établissement…' : 'Établir durablement'}</span>
    </button>

    {protectionAction && (
      <div style={S.modalOverlay} role="dialog" aria-modal="true" aria-labelledby="protection-paie-titre"
        onClick={() => { if (!protectionActionLoading) { setProtectionAction(null); setProtectionMotif('') } }}>
        <div style={{ ...S.modalContent, maxWidth: 560 }} onClick={event => event.stopPropagation()}>
          <div style={S.modalHeader}>
            <div><h3 id="protection-paie-titre" style={S.modalTitle}>{protectionAction.verrouiller ? 'Verrouiller pour la paie' : 'Déverrouiller la période Paie'}</h3>
              <p style={S.modalSub}>{protectionAction.employeeName} · {protectionAction.periodStart} → {protectionAction.periodEnd}</p></div>
            <button type="button" style={S.modalCloseBtn} aria-label="Fermer" disabled={protectionActionLoading}
              onClick={() => { setProtectionAction(null); setProtectionMotif('') }}><X size={18} /></button>
          </div>
          <div style={{ padding: 20 }}>
            <p style={{ color: P.texteDoux, fontSize: 13, lineHeight: 1.55 }}>
              {protectionAction.verrouiller
                ? 'Cette commande bloque les corrections ordinaires de pointages et de planning pour toute la période. Elle n’établit ni n’envoie le bulletin.'
                : 'Le déverrouillage est tracé côté serveur. Il ne supprime pas un bulletin établi ou un historique de paie.'}
            </p>
            <label htmlFor="motif-verrou-paie" style={{ display: 'block', color: P.texte, fontSize: 12, fontWeight: 700, marginTop: 14 }}>
              Motif obligatoire
              <textarea id="motif-verrou-paie" value={protectionMotif} maxLength={1000} rows={4}
                onChange={event => setProtectionMotif(event.target.value)} disabled={protectionActionLoading}
                style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 7, padding: 10, borderRadius: 8, border: `1px solid ${P.voile6}`, background: P.voile1, color: P.texte, font: 'inherit', resize: 'vertical' }} />
            </label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '14px 20px', borderTop: `1px solid ${P.voile5}` }}>
            <button type="button" onClick={() => { setProtectionAction(null); setProtectionMotif('') }} style={S.modalCancelBtn} disabled={protectionActionLoading}>Annuler</button>
            <button type="button" onClick={confirmerVerrouPeriode} style={S.primaryBtn} disabled={!protectionMotif.trim() || protectionActionLoading}>
              {protectionActionLoading ? 'Enregistrement…' : protectionAction.verrouiller ? 'Confirmer le verrouillage' : 'Confirmer le déverrouillage'}
            </button>
          </div>
        </div>
      </div>
    )}

    {etablissementCible && (
      <div style={S.modalOverlay} role="dialog" aria-modal="true" aria-labelledby="etablissement-paie-titre"
        onClick={() => { if (!etablissementLoading) { setEtablissementCible(null); setConfirmationEtablissement(false) } }}>
        <div style={{ ...S.modalContent, maxWidth: 620 }} onClick={event => event.stopPropagation()}>
          <div style={S.modalHeader}>
            <div><h3 id="etablissement-paie-titre" style={S.modalTitle}>Confirmer l’établissement durable</h3>
              <p style={S.modalSub}>{etablissementCible.row.employee.first_name} {etablissementCible.row.employee.last_name} · {etablissementCible.periodStart} → {etablissementCible.periodEnd}</p></div>
            <button type="button" style={S.modalCloseBtn} aria-label="Fermer" disabled={etablissementLoading}
              onClick={() => { setEtablissementCible(null); setConfirmationEtablissement(false) }}><X size={18} /></button>
          </div>
          <div style={{ padding: 20 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
              <div style={S.taxMini}><span style={S.taxMiniLabel}>Brut aperçu</span><span style={S.taxMiniValue}>{formatAmount(etablissementCible.row.grossSalary)}</span></div>
              <div style={S.taxMini}><span style={S.taxMiniLabel}>Net aperçu</span><span style={S.taxMiniValue}>{formatAmount(etablissementCible.row.netSalary)}</span></div>
              <div style={S.taxMini}><span style={S.taxMiniLabel}>Coût employeur</span><span style={S.taxMiniValue}>{formatAmount(etablissementCible.row.employerCost)}</span></div>
            </div>
            <p style={{ color: P.texteDoux, fontSize: 13, lineHeight: 1.55, marginTop: 14 }}>
              La confirmation enregistre une photographie immuable et protège la période. Elle ne recalcule pas un bulletin, ne l’envoie pas au salarié et n’effectue aucun paiement.
            </p>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, marginTop: 14, color: P.texte, fontSize: 12, lineHeight: 1.5 }}>
              <input type="checkbox" checked={confirmationEtablissement} onChange={event => setConfirmationEtablissement(event.target.checked)} disabled={etablissementLoading} />
              <span>J’ai relu l’aperçu de cette période et je confirme explicitement son établissement durable.</span>
            </label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '14px 20px', borderTop: `1px solid ${P.voile5}` }}>
            <button type="button" onClick={() => { setEtablissementCible(null); setConfirmationEtablissement(false) }} style={S.modalCancelBtn} disabled={etablissementLoading}>Annuler</button>
            <button type="button" onClick={confirmerEtablissement} style={S.primaryBtn} disabled={!confirmationEtablissement || etablissementLoading}>
              {etablissementLoading ? 'Établissement…' : 'Confirmer l’établissement durable'}
            </button>
          </div>
        </div>
      </div>
    )}
  </>
}
