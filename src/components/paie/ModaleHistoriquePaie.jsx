import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, History, RefreshCw, X } from 'lucide-react'

export default function ModaleHistoriquePaie({ S, P, loadingHistory, historyPeriods, periodStart, periodEnd, fmt, onClose, onSelect }) {
  const dialog = useRef(null)
  useEffect(() => {
    const ancien = document.activeElement
    dialog.current?.focus()
    return () => ancien?.focus()
  }, [])
  return createPortal(
            <div style={S.modalOverlay} role="dialog" aria-modal="true" aria-label="Historique des périodes" ref={dialog} tabIndex={-1} onKeyDown={e => { if (e.key === 'Escape') onClose() }} onClick={() => onClose()}>
              <div style={{ ...S.modalContent, maxWidth: 600 }} onClick={e => e.stopPropagation()}>
                <div style={S.modalHeader}><div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><div style={{ width: 42, height: 42, borderRadius: 12, background: P.indigo3, border: `1px solid ${P.indigo9}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><History size={22} color={P.indigoClair} /></div><div><h3 style={S.modalTitle}>Historique des périodes</h3><p style={S.modalSub}>Les totaux sont séparés par devise (XOF ≠ XAF). Cliquez pour sélectionner une période.</p></div></div><button type="button" aria-label="Fermer l’historique" onClick={() => onClose()} style={S.modalCloseBtn}><X size={18} /></button></div>
                <div style={{ padding: 20, maxHeight: '60vh', overflowY: 'auto' }}>
                  {loadingHistory ? <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 40 }}><RefreshCw size={20} color={P.ambre} style={{ animation: 'spin 0.9s linear infinite' }} /><span style={{ color: P.texteDoux2 }}>Chargement...</span></div>
                    : historyPeriods.length === 0 ? <div style={S.emptyMini}><History size={20} color={P.texteFaint} /><span>Aucune fiche envoyée</span></div>
                      : <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {historyPeriods.map((period, i) => {
                          const isCurrentPeriod = period.period_start === periodStart && period.period_end === periodEnd
                          const periodLabel = new Date(period.period_start + 'T12:00:00Z').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
                          return (<button type="button" key={i} onClick={() => onSelect(period)} style={{ textAlign: 'left', width: '100%', font: 'inherit', padding: '14px 16px', borderRadius: 14, background: isCurrentPeriod ? P.indigo2 : P.voile2, border: isCurrentPeriod ? `1px solid ${P.indigo11}` : `1px solid ${P.voile5}`, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, transition: 'all 0.2s' }}>
                            <div style={{ flex: 1 }}><div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}><span style={{ color: P.texte, fontSize: 14, fontWeight: 700, textTransform: 'capitalize' }}>{periodLabel}</span>{isCurrentPeriod && <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: P.indigo5, color: P.indigoClair }}>Période actuelle</span>}</div><div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}><span style={{ color: P.texteDoux2, fontSize: 12 }}><span style={{ color: P.vert, fontWeight: 700 }}>{period.count}</span> fiche(s)</span><span style={{ color: P.texteDoux2, fontSize: 12 }}>Net: <span style={{ color: P.ambre, fontWeight: 700 }}>{period.currency ? `${fmt(period.totalNet, period.currency)} (${period.currency})` : 'Devise inconnue'}</span></span></div></div>
                            <ArrowRight size={16} color={P.texteFaint} />
                          </button>)
                        })}
                      </div>}
                </div>
                <div style={{ padding: '14px 20px', borderTop: `1px solid ${P.voile5}`, display: 'flex', justifyContent: 'flex-end' }}><button onClick={() => onClose()} style={S.modalCancelBtn}>Fermer</button></div>
              </div>
            </div>, document.body)
}
