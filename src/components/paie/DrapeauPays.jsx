// ═══════════════════════════════════════════════════════════
// 🏳️ LE DRAPEAU DU PAYS — dessiné, jamais téléchargé
//
// Il n'y a pas de bibliothèque de drapeaux dans ce dépôt, et une image
// distante serait une requête de plus pour 22 × 15 px. On connaît le Bénin
// — c'est le pays de la maison et celui de la charte — et l'on dessine ses
// trois bandes. Tout autre code retombe sur deux bandes de jetons : on ne
// prétend pas connaître un drapeau qu'on n'a pas dessiné, et l'on n'invente
// pas non plus un rond vide.
//
// ⚠️ Ce fichier existe à part pour deux raisons : il garde `PaieFiscalite.jsx`
// en « composants seulement » (règle du rechargement à chaud), et le drapeau
// se réutilisera sur les autres écrans qui montrent un pays fiscal.
// ═══════════════════════════════════════════════════════════

export default function DrapeauPays({ code = '', largeur = 22 }) {
  const benin = (code || '').toUpperCase() === 'BJ'
  const hauteur = Math.round((largeur * 15) / 22)

  return (
    <svg
      viewBox="0 0 24 16"
      width={largeur}
      height={hauteur}
      role="img"
      aria-label={`Drapeau : ${code || 'non défini'}`}
    >
      {benin ? (
        <>
          <rect width="8" height="16" fill="#009A44" />
          <rect x="8" width="16" height="8" fill="#FCD116" />
          <rect x="8" y="8" width="16" height="8" fill="#CE1126" />
        </>
      ) : (
        <>
          <rect width="24" height="16" fill="var(--charte-surface2)" />
          <rect y="5.3" width="24" height="5.3" fill="var(--charte-bordure)" />
        </>
      )}
    </svg>
  )
}
