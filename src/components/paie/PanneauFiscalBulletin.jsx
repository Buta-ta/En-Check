// src/components/paie/PanneauFiscalBulletin.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 187 — LE PANNEAU FISCAL DU BULLETIN, SORTI DE LA PAGE
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ POURQUOI CET EXTRACTION, ET PAS UN DÉCOUPAGE DE CONFORT.
//
//    `src/pages/FichesPaie.jsx` est gardée sous 2 000 lignes par
//    `rapportsDureePaie.test.jsx`. Le round 187 y ajoutait deux blocs (l'état
//    de clôture et l'explication du rappel) ; la garde est passée au rouge,
//    et c'est elle qui a raison : au-delà, la logique doit sortir.
//
//    Le panneau fiscal est le morceau le plus autonome de la vue détail : il
//    ne lit que `row`, et la palette. Il sort donc — sans changer un pixel.
//
// ⚠️ CE QU'IL AFFICHE, ET POURQUOI C'EST SENSIBLE.
//    · le bandeau « barème à vérifier » quand l'impôt est provisoire ;
//    · l'avertissement de calcul fiscal, s'il y en a un ;
//    · le détail des cotisations et de l'impôt (`BlocFiscalBulletin`).
//    Un bulletin qui perd cet avertissement a l'air juste.

import { Shield, AlertTriangle } from 'lucide-react'
import { palettePaie } from '../../styles/paieTheme'
import { BlocFiscalBulletin } from '../BlocFiscalBulletin'

const P = palettePaie(false)

export default function PanneauFiscalBulletin({ row, S, P: palette = null }) {
  //  ⚠️ La palette peut être passée par la page (mode sombre) ; sinon on prend
  //     la palette claire. Un panneau fiscal en clair sur un fond sombre reste
  //     lisible — un panneau fiscal ABSENT, non.
  const couleurs = palette || P

  //  ⚠️ Pas de fiscalité calculée : rien à montrer. On ne rend pas un cadre
  //     vide qui laisserait croire que l'impôt est nul.
  if (!row?.taxation) return null

  const avertissementBrut = row.avertissement || row.taxation?.avertissement
  const avertissement = avertissementBrut?.includes('Les règles d’impôt du pays')
    ? 'Contrôle fiscal requis : vérifiez les règles applicables avant toute remise. Le montant net reste provisoire.'
    : avertissementBrut
  const impotAverifier = row.impot_a_verifier || row.taxation?.impot_a_verifier

  return (
    <div style={S.taxBlock}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Shield size={15} color={couleurs.violet} />
        <span style={{ color: couleurs.violetClair, fontSize: 13, fontWeight: 700 }}>
          Fiscalité &amp; Cotisations
        </span>
        {impotAverifier && (
          <span
            data-testid="badge-bareme-a-verifier"
            style={{
              marginLeft: 'auto',
              padding: '3px 8px',
              borderRadius: 6,
              background: couleurs.ambre12,
              border: `1px solid ${couleurs.ambre14}`,
              color: couleurs.ambre,
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            ⚠️ Simulation provisoire — Barème à vérifier
          </span>
        )}
      </div>

      {avertissement && (
        <div
          data-testid="avertissement-fiscal"
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            padding: '10px 12px',
            marginBottom: 10,
            borderRadius: 10,
            background: couleurs.ambre2,
            border: `1px solid ${couleurs.ambre13}`,
            color: couleurs.ambreClair,
            fontSize: 12,
            lineHeight: 1.45,
          }}
        >
          <AlertTriangle size={15} color={couleurs.ambre} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{avertissement}</span>
        </div>
      )}

      <BlocFiscalBulletin row={row} S={S} />
    </div>
  )
}
