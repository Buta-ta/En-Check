// ═══════════════════════════════════════════════════════════
// 🟢 L'ÉTAT DES BORNES — la pastille de l'en-tête de Configuration pointeuse.
// Une petite borne dont l'écran et les voyants changent avec l'état.
// Maquettes retenues : mockups/entete-pointeuse-pastille-*.png.
// Un machine est « en ligne » si elle s'est manifestée il y a moins de dix
// minutes (règle du serveur, reprise telle quelle par la page).
// ═══════════════════════════════════════════════════════════

export function calculerEtatBornes(enLigne, total) {
  if (!total) return { etat: 'aucune', texte: 'Aucune borne', voyants: [false, false] }
  if (!enLigne) return { etat: 'hors-ligne', texte: 'Hors ligne', voyants: [false, false] }
  if (enLigne < total) {
    return { etat: 'partielle', texte: `${enLigne} / ${total} en ligne`, voyants: [true, false] }
  }
  return { etat: 'en-ligne', texte: `${enLigne} / ${total} en ligne`, voyants: [true, true] }
}

export default function EtatBornes({ enLigne, total }) {
  const { etat, texte, voyants } = calculerEtatBornes(enLigne, total)
  return (
    <span className="cp-etat" data-etat={etat} title="Machines vues il y a moins de dix minutes" role="status">
      <span className="cp-etat-icone" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="4" y="3" width="16" height="13" rx="2" />
          <path d="M8 21h8" />
          {etat === 'en-ligne' && <path d="M8.5 9.5l2.3 2.3 4.7-4.7" />}
          {etat === 'partielle' && <path d="M12 6.5v4M12 13.2v.1" />}
          {(etat === 'hors-ligne' || etat === 'aucune') && <path d="M7 6l10 7M17 6L7 13" />}
        </svg>
        <span className="cp-etat-voyants">
          {voyants.map((allume, index) => (
            <i key={index} className="cp-etat-voyant" data-allume={allume ? 'oui' : 'non'} />
          ))}
        </span>
      </span>
      <span className="cp-etat-texte">{texte}</span>
    </span>
  )
}
