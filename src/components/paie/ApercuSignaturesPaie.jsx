export default function ApercuSignaturesPaie({ settings, S, P }) {
  return <>
    {(settings.signatory1_signature || settings.signatory2_signature || settings.company_stamp) && (
      <div style={S.signaturePreviewBlock}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 20, flexWrap: 'wrap' }}>
          {settings.signatory1_signature && (
            <div style={{ textAlign: 'center', flex: 1, minWidth: 100 }}>
              <img src={settings.signatory1_signature} alt="Sig1" style={{ maxWidth: 120, maxHeight: 50, objectFit: 'contain' }} />
              {settings.signatory1_name && <p style={{ color: P.texteDoux2, fontSize: 10, fontWeight: 600, margin: '4px 0 0 0', borderTop: `1px solid ${P.voile6}`, paddingTop: 4 }}>{settings.signatory1_name}</p>}
              {settings.signatory1_title && <p style={{ color: P.texteFaint, fontSize: 9, margin: '2px 0 0 0' }}>{settings.signatory1_title}</p>}
            </div>
          )}
          {settings.company_stamp && (
            <div style={{ textAlign: 'center', flex: '0 0 auto' }}>
              <img src={settings.company_stamp} alt="Cachet" style={{ maxWidth: 80, maxHeight: 80, objectFit: 'contain', opacity: 0.8 }} />
            </div>
          )}
          {settings.signatory2_signature && (
            <div style={{ textAlign: 'center', flex: 1, minWidth: 100 }}>
              <img src={settings.signatory2_signature} alt="Sig2" style={{ maxWidth: 120, maxHeight: 50, objectFit: 'contain' }} />
              {settings.signatory2_name && <p style={{ color: P.texteDoux2, fontSize: 10, fontWeight: 600, margin: '4px 0 0 0', borderTop: `1px solid ${P.voile6}`, paddingTop: 4 }}>{settings.signatory2_name}</p>}
              {settings.signatory2_title && <p style={{ color: P.texteFaint, fontSize: 9, margin: '2px 0 0 0' }}>{settings.signatory2_title}</p>}
            </div>
          )}
        </div>
      </div>
    )}
    {settings.legal_mention && (
      <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, background: P.voile1, border: `1px solid ${P.voile3}` }}>
        <p style={{ color: P.texteFaint, fontSize: 9, margin: 0, fontStyle: 'italic', lineHeight: 1.4 }}>{settings.legal_mention}</p>
      </div>
    )}
  </>
}
