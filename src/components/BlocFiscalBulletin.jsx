// ═══════════════════════════════════════════════════════════
// 🧾 BLOC FISCAL DU BULLETIN — et le poste qui manquait
//
// POURQUOI CE COMPOSANT EXISTE
// ---------------------------
// Le bloc fiscal du bulletin vivait dans `FichesPaie.jsx`, qui a dépassé
// les 2 000 lignes en recevant le poste « risques professionnels ». Un test
// de poids (`rapportsDureePaie.test.jsx`) interdit ce dépassement -- et il
// a raison : au-delà, la logique doit sortir de la page.
//
// CE QUE CE COMPOSANT AJOUTE AU RENDU EXISTANT
// -------------------------------------------
// Un poste de plus : les risques professionnels. Avant, le bulletin
// n'affichait qu'un total agrégé « Cotis. patronales » et l'absence du
// taux de risques était INVISIBLE. Or ce taux est attribué par la CNSS
// selon l'activité : sur EN-NOUS il manque, et l'écart atteint 220 434 F/an.
//
// ⚠️ LE POSTE EST « non renseigné », JAMAIS 0.
//    Afficher 0 F laisserait croire que l'entreprise ne paie rien, alors
//    qu'elle paie un taux qu'on ignore. C'est la distinction que tout ce
//    chantier défend.
// ═══════════════════════════════════════════════════════════

import { palettePaie } from '../styles/paieTheme'

/** Formate un montant. Tolère null/undefined sans afficher « NaN ». */
function fmt(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—'
  return new Intl.NumberFormat('fr-FR').format(Math.round(Number(n)))
}

/**
 * @param {object}  row      Ligne de bulletin (issue de buildPayrollSlip)
 * @param {object}  S        Styles de la page hôte
 */
export function BlocFiscalBulletin({ row, S }) {
  const P = palettePaie
  const tauxManquant = row?.taux_risques_renseigne === false

  return (
    <>
      <div style={S.taxGrid}>
        <div style={S.taxMini}>
          <span style={S.taxMiniLabel}>Revenu imposable</span>
          <span style={S.taxMiniValue}>{fmt(row.taxation.taxableIncome || 0)}</span>
        </div>
        <div style={S.taxMini}>
          <span style={S.taxMiniLabel}>Net imposable</span>
          <span style={S.taxMiniValue}>
            {fmt((row.grossSalary || 0) - (row.taxation?.contributions?.totalEmployee || 0))}
          </span>
        </div>
        <div style={S.taxMini}>
          <span style={S.taxMiniLabel}>Impôt IRPP</span>
          <span style={{ ...S.taxMiniValue, color: P.rouge }}>{fmt(row.taxation.tax?.totalTax || 0)}</span>
        </div>
        <div style={S.taxMini}>
          <span style={S.taxMiniLabel}>Taux effectif</span>
          <span style={S.taxMiniValue}>{row.taxation.tax?.effectiveRate || 0}%</span>
        </div>
        <div style={S.taxMini}>
          <span style={S.taxMiniLabel}>Cotis. salariales</span>
          <span style={S.taxMiniValue}>{fmt(row.taxation.contributions?.totalEmployee || 0)}</span>
        </div>
        <div style={S.taxMini}>
          <span style={S.taxMiniLabel}>Cotis. patronales</span>
          <span style={S.taxMiniValue}>{fmt(row.taxation.contributions?.totalEmployer || 0)}</span>
        </div>
        {/* ── LE POSTE QUI MANQUAIT ───────────────────────────────────── */}
        <div style={S.taxMini}>
          <span style={S.taxMiniLabel}>Risques professionnels</span>
          <span style={{ ...S.taxMiniValue, color: tauxManquant ? P.rouge : undefined }}>
            {tauxManquant ? 'non renseigné' : fmt(row.ventilation?.risques || 0)}
          </span>
        </div>
      </div>

      {tauxManquant && (
        <div
          style={{
            marginTop: 8,
            padding: 10,
            borderRadius: 10,
            background: P.rouge11,
            border: `1px solid ${P.rouge3}`,
            color: P.rouge,
            fontSize: 12,
          }}
        >
          ⚠️ Taux de risques professionnels non renseigné : le coût employeur de ce
          bulletin est sous-estimé. Le taux figure sur la notification d'affiliation
          CNSS (1 à 4 %).
        </div>
      )}
    </>
  )
}

export default BlocFiscalBulletin
