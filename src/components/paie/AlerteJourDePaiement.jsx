// src/components/paie/AlerteJourDePaiement.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 187 — LE JOUR DE PAIEMENT, CONFRONTÉ À L'ARTICLE 222
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUI EXISTAIT, ET CE QUI MANQUAIT.
//
//    `preferred_payment_day` vit en base depuis le début, avec 28 pour défaut :
//    `payrollService.js` le lit, l'écran le saisit, personne ne l'interprète.
//    Une entreprise qui choisit « le 15 » paie donc sept jours après le délai
//    de l'article 222 — « au plus tard huit jours après la fin du mois de
//    travail » — et AUCUN écran ne le lui dit.
//
// ⚠️ POURQUOI CE N'EST PAS UNE ERREUR BLOQUANTE.
//
//    Le champ est un JOUR DU MOIS, sans dire de quel mois. « Le 28 » est
//    parfaitement légal si l'entreprise l'applique au mois travaillé, et
//    illégal si elle l'applique au mois suivant. Le produit n'a pas à trancher
//    à sa place : il montre les deux lectures et laisse la responsabilité où
//    elle est — chez l'employeur, qui a un comptable et un contrat.
//
// ⚠️ POURQUOI L'ALERTE DISPARAÎT SOUS LE 9.
//
//    Sous le 9, les deux lectures respectent les huit jours. Un avertissement
//    permanent sur un cas légal apprend à ignorer les avertissements — c'est
//    exactement le défaut corrigé au round 185 sur les seuils au jour.

import { diagnosticJourDePaiement } from '../../lib/rappelCloturePaie'

export default function AlerteJourDePaiement({ jourDuMois, mois = null, style = null }) {
  const diag = diagnosticJourDePaiement({ jourDuMois, mois })

  //  ⚠️ Pas de diagnostic (champ vide, jour 0) ou pas d'alerte : on ne rend
  //     RIEN. Pas de cadre vide, pas de « tout va bien » : le silence est la
  //     réponse quand il n'y a rien à dire.
  if (!diag || diag.alerte === null) return null

  const grave = diag.alerte === 'hors_delai'

  return (
    <p
      data-testid="alerte-jour-de-paiement"
      data-niveau={diag.alerte}
      data-article={diag.article}
      style={{
        margin: '6px 0 0',
        fontSize: '12px',
        lineHeight: 1.5,
        color: grave ? '#b91c1c' : '#92400e',
        background: grave ? '#fef2f2' : '#fffbeb',
        border: `1px solid ${grave ? '#fecaca' : '#fde68a'}`,
        borderRadius: '6px',
        padding: '8px 10px',
        ...(style || {}),
      }}
    >
      <strong>
        {grave
          ? '⚠️ Jour de paiement hors délai légal'
          : '⚠️ Jour de paiement à vérifier'}
      </strong>
      <br />
      {diag.explication}
      {diag.jourAjuste && (
        <>
          <br />
          <span data-testid="jour-ajuste">
            Le {diag.jourDuMois} n’existe pas ce mois-ci : la paie tombe le{' '}
            {diag.payeLeDansLeMois}.
          </span>
        </>
      )}
    </p>
  )
}
