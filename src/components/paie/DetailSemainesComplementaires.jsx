// src/components/paie/DetailSemainesComplementaires.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 194 — L'ÉCRAN QUI MONTRE COMMENT LES HEURES COMPLÉMENTAIRES SONT PAYÉES
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ À QUOI ÇA SERT.
//
//    L'aperçu de paie affichait « Heures complémentaires — 9 200 F ». Un montant
//    qu'on ne peut pas refaire à la main est un montant auquel on ne peut pas
//    croire. La question que le salarié pose est toujours la même : « 9 200 F,
//    d'où ? ».
//
//    Cet encart répond en montrant les COMPOSANTS : combien d'heures à quel
//    taux, sous quel article, depuis quand. Le total se recompose sous les yeux
//    — 4 h × 1 100 = 4 400, 4 h × 1 200 = 4 800, et 4 400 + 4 800 = 9 200.
//
// ⚠️ CE QUE L'ENCART NE DOIT JAMAIS FAIRE : CONTREDIRE LE BULLETIN.
//
//    Tout est lu dans `heures_complementaires` du bulletin, la même donnée qui
//    produit la ligne de gain. On n'additionne rien, on ne recomplète rien,
//    on ne recalcule aucun montant : on déplie ce qui est déjà là.
//
//    Le total affiché est celui du bulletin, pas la somme d'un recalcul. S'ils
//    divergeaient un jour, l'écart se verrait — et le bulletin ferait foi.
//
// ⚠️ ET QUAND LE BULLETIN REFUSE, L'ENCART LE DIT AUSSI.
//
//    Des heures qui existent mais ne peuvent pas être payées (aucun taux
//    connu, taux horaire inconnu, convention inapplicable) ne doivent pas
//    disparaître en silence : elles sont dues, et l'absence de ligne sur le
//    bulletin doit avoir une explication visible.

const fmt = (v) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return '—'
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} F`
}

const fmtHeures = (v) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return '—'
  const h = Math.floor(Math.abs(n))
  const m = Math.round((Math.abs(n) - h) * 60)
  const signe = n < 0 ? '−' : ''
  return m === 0 ? `${signe}${h} h` : `${signe}${h} h ${String(m).padStart(2, '0')}`
}

const dateLisible = (v) => {
  if (!v) return null
  const s = String(v).slice(0, 10)
  const [a, m, j] = s.split('-')
  if (!a || !m || !j) return null
  return `${j}/${m}/${a}`
}

export default function DetailSemainesComplementaires({ heuresComplementaires = null, style = null }) {
  const hc = heuresComplementaires
  //  ⚠️ Pas d'heures complémentaires : on ne rend RIEN. Un cadre vide sur
  //     chaque bulletin apprendrait à ne plus le lire (même règle que le
  //     rappel de clôture).
  if (!hc) return null

  const tranches = Array.isArray(hc.tranches) ? hc.tranches : []
  const nonVersees = Array.isArray(hc.semaines_non_versees) ? hc.semaines_non_versees : []
  const heuresNonVersees = Number(hc.heures_non_versees) || 0

  if (tranches.length === 0 && nonVersees.length === 0) return null

  return (
    <div style={style?.encart ?? S.encart}>
      <p style={style?.titre ?? S.titre}>
        Heures complémentaires — comment elles sont payées
      </p>

      {tranches.map((t, i) => {
        const depuis = dateLisible(t.date_effet)
        return (
          <div key={i} style={S.tranche}>
            <div style={S.trancheLigne}>
              <span style={S.trancheHeures}>{fmtHeures(t.heures)}</span>
              <span style={S.trancheFois}>×</span>
              <span style={S.trancheTaux}>{fmt(t.taux)}/h</span>
              <span style={S.trancheEgal}>=</span>
              <span style={S.trancheMontant}>{fmt(t.montant)}</span>
            </div>
            <p style={S.trancheNote}>
              {/*  ⚠️ L'ARTICLE EST LA RAISON DU TAUX. Sans lui, le taux est un
                   chiffre sorti de nulle part ; avec lui, il est vérifiable. */}
              {t.article ? `${t.article}` : 'Taux conventionnel'}
              {depuis ? ` · en vigueur depuis le ${depuis}` : ''}
              {t.reference ? ` · ${t.reference}` : ''}
            </p>
            {Array.isArray(t.semaines) && t.semaines.length > 0 && (
              <p style={S.trancheNote}>
                {t.semaines.length === 1
                  ? `Semaine du ${dateLisible(t.semaines[0]) ?? t.semaines[0]}`
                  : `Semaines du ${t.semaines.map((s) => dateLisible(s) ?? s).join(', du ')}`}
              </p>
            )}
          </div>
        )
      })}

      {tranches.length > 1 && (
        <div style={S.totalLigne}>
          <span style={S.totalLabel}>Total {fmtHeures(hc.heures)}</span>
          <span style={S.totalMontant}>{fmt(hc.montant ?? hc.montant_total)}</span>
        </div>
      )}

      {nonVersees.length > 0 && (
        <div style={S.refus}>
          {/*  ⚠️ ON DIT LES HEURES DUE MAIS NON PAYÉES, ET POURQUOI. Les taire
               reviendrait à les faire disparaître du salaire sans trace. */}
          <p style={S.refusTitre}>
            {fmtHeures(heuresNonVersees)} non versées — le taux n’est pas établi
          </p>
          {nonVersees.map((s, i) => (
            <p key={i} style={S.refusLigne}>
              {dateLisible(s.date ?? s.lundi) ?? s.date ?? s.lundi}
              {' · '}
              {fmtHeures(s.heures)}
              {s.motif ? ` · ${s.motif}` : ''}
            </p>
          ))}
          <p style={S.refusNote}>
            Ces heures sont dues. Le produit ne leur invente pas de taux : il faut
            renseigner la convention ou le taux horaire.
          </p>
        </div>
      )}
    </div>
  )
}

const S = {
  encart: {
    marginTop: 10,
    padding: '10px 12px',
    background: '#F8FAFC',
    border: '1px solid #E2E8F0',
    borderRadius: 8,
  },
  titre: {
    margin: '0 0 8px',
    fontSize: 11,
    fontWeight: 700,
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  tranche: {
    padding: '6px 0',
    borderTop: '1px solid #EDF2F7',
  },
  trancheLigne: {
    display: 'flex',
    alignItems: 'baseline',
    gap: 6,
    fontSize: 12,
    color: '#1E293B',
  },
  trancheHeures: { fontWeight: 700 },
  trancheFois: { color: '#94A3B8' },
  trancheTaux: { fontVariantNumeric: 'tabular-nums' },
  trancheEgal: { color: '#94A3B8' },
  trancheMontant: { fontWeight: 700, fontVariantNumeric: 'tabular-nums', marginLeft: 'auto' },
  trancheNote: { margin: '2px 0 0', fontSize: 10.5, color: '#64748B', lineHeight: 1.4 },
  totalLigne: {
    display: 'flex',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 8,
    borderTop: '1px solid #CBD5E1',
    fontSize: 12,
    fontWeight: 700,
    color: '#0F172A',
  },
  totalLabel: {},
  totalMontant: { fontVariantNumeric: 'tabular-nums' },
  refus: {
    marginTop: 8,
    padding: '8px 10px',
    background: '#FFF7ED',
    border: '1px solid #FED7AA',
    borderRadius: 6,
  },
  refusTitre: { margin: 0, fontSize: 11.5, fontWeight: 700, color: '#9A3412' },
  refusLigne: { margin: '3px 0 0', fontSize: 10.5, color: '#7C2D12' },
  refusNote: { margin: '6px 0 0', fontSize: 10.5, color: '#9A3412', lineHeight: 1.4 },
}
