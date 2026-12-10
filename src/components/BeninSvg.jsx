// ═══════════════════════════════════════════════════════════
// 🇧🇯 DRAPEAU DU BÉNIN — bandeau motif de la page Pauses
//
// Vert à la hampe, jaune en haut et rouge en bas, étoile jaune
// au centre. Vrai SVG, pas d'émoji.
// ═══════════════════════════════════════════════════════════

export function BeninSvg({ hauteur = 10, className = '' }) {
  return (
    <svg
      className={className}
      width="100%"
      height={hauteur}
      aria-hidden="true"
      data-testid="benin-flag"
      style={{ display: 'block' }}
    >
      {/* Bande verte verticale à la hampe (1/3 de la largeur) */}
      <rect x="0" y="0" width="33.33%" height="100%" fill="#008751" />
      {/* Bande jaune en haut (2/3 restants) */}
      <rect x="33.33%" y="0" width="66.67%" height="50%" fill="#FCD116" />
      {/* Bande rouge en bas (2/3 restants) */}
      <rect x="33.33%" y="50%" width="66.67%" height="50%" fill="#ED1C24" />
      {/* Étoile jaune au centre du drapeau */}
      <polygon
        points="50,42 52,48 59,48 53,52 55,59 50,55 45,59 47,52 41,48 48,48"
        fill="#FCD116"
      />
    </svg>
  )
}

export default BeninSvg
