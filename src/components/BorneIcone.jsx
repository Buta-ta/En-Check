// ═══════════════════════════════════════════════════════════
// ⛩️ L'ICÔNE DE LA BORNE — la pièce carrée de l'en-tête de Configuration pointeuse.
// Une borne murale, son écran et ses ondes de lecture. Maquette retenue :
// mockups/entete-pointeuse-v2-A.png.
// ═══════════════════════════════════════════════════════════

export default function BorneIcone({ size = 52 }) {
  return (
    <span className="cp-borne-icone" aria-hidden="true" style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 48 48"
        width={size * 0.66}
        height={size * 0.66}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="15" y="7" width="18" height="34" rx="4" />
        <rect x="19" y="12" width="10" height="7" rx="1.5" />
        <circle cx="24" cy="31" r="2.2" fill="currentColor" stroke="none" />
        <path d="M9 19a14 14 0 0 0 0 10" />
        <path d="M39 19a14 14 0 0 1 0 10" />
      </svg>
    </span>
  )
}
