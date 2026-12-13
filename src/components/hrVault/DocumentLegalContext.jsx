import EnSavoirPlus from '../EnSavoirPlus'

function libelleIndisponibilite(contexte) {
  switch (contexte?.etat) {
    case 'pays_manquant': return 'Le pays de l’entreprise n’est pas renseigné.'
    case 'pays_non_couvert': return 'Cette règle n’est pas encore disponible pour ce pays.'
    case 'hors_perimetre': return 'Cette règle n’est pas encore disponible pour ce type de document.'
    case 'preuve_insuffisante': return 'La source de cette règle doit encore être vérifiée.'
    default: return 'Aucune règle ne peut être affichée pour le moment.'
  }
}

export default function CarteContexteJuridique({ contexte }) {
  if (!contexte || contexte.etat === 'non_qualifie') return null
  if (contexte.etat !== 'regle_disponible') {
    return (
      <aside className="ehr-legal-note ehr-legal-note--pending" aria-label="Information sur les règles applicables">
        <div className="ehr-legal-note-head">
          <strong>Pas de règle à afficher pour ce document</strong>
          <span>{libelleIndisponibilite(contexte)}</span>
        </div>
        <EnSavoirPlus titre="En savoir plus" className="ehr-legal-more">
          <p>{contexte.message}</p>
          <p>Le type est choisi par l’administration. Le fichier et sa signature ne sont pas vérifiés.</p>
        </EnSavoirPlus>
      </aside>
    )
  }
  return (
    <aside className="ehr-legal-note" aria-label="Repère juridique contextuel">
      <div className="ehr-legal-note-head">
        <strong>À savoir · Bénin · {contexte.libelleType || 'document'}</strong>
        <span>Information générale</span>
      </div>
      <p className="ehr-legal-summary">Au Bénin, un contrat à durée déterminée doit être écrit.</p>
      <p className="ehr-legal-qualification">Cette information ne vérifie ni le contenu du document ni sa signature.</p>
      <div className="ehr-legal-source">
        <span>{contexte.statutPreuve}</span>
        <a href={contexte.source.url} target="_blank" rel="noreferrer">Consulter la loi ↗</a>
      </div>
      <EnSavoirPlus titre="Détail et précautions" className="ehr-legal-more">
        <p>{contexte.regle.texte}</p>
        <p>Référence : {contexte.regle.article}. La source a été consultée.</p>
        <p>{contexte.action}</p>
        <p>{contexte.avertissement} Le type de document a été choisi par l’administration; le fichier n’est pas vérifié.</p>
      </EnSavoirPlus>
    </aside>
  )
}

