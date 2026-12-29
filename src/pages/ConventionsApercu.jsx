import { useState } from 'react'
import { Link } from 'react-router-dom'
import './ConventionsApercu.css'

const SOURCE = 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/'

// Aperçu fictif indépendant des données et de la paie ; pas de sauvegarde.
export default function ConventionsApercu() {
  const [detail, setDetail] = useState(false)
  return (
    <main className="conventions-apercu">
      <div className="conventions-conteneur">
        <header className="conventions-entete">
          <p className="conventions-marque">ENCHECK</p>
          <div>
            <p className="conventions-surtexte">Aperçu fictif · aucune donnée réelle</p>
            <h1>{detail ? 'Vérifier une convention' : 'Conventions collectives'}</h1>
            <p className="conventions-pays">EN NOUS <span role="img" aria-label="Drapeau du Bénin">🇧🇯</span> Bénin</p>
          </div>
          <span className="conventions-badge">À vérifier</span>
        </header>
        <p className="conventions-note" role="status">Aperçu de travail : aucune donnée n’est enregistrée et la paie ne change pas.</p>
        {detail ? (
          <>
            <section className="conventions-carte conventions-lavande" aria-labelledby="source-titre">
              <h2 id="source-titre">Convention générale du travail</h2>
              <p>Bénin · 2005 <span className="conventions-badge">À vérifier</span></p>
              <p>Ce texte peut concerner votre entreprise. Vérifiez son champ et sa version.</p>
              <a href={SOURCE} target="_blank" rel="noopener noreferrer">Consulter la transcription <span className="conventions-petit">(nouvel onglet)</span></a>
            </section>
            <section className="conventions-carte conventions-vert">
              <h2>Votre document</h2>
              <p>Ajout de document pas encore disponible.</p>
            </section>
            <p className="conventions-note">Une source consultée ne confirme pas à elle seule son application.</p>
            <button type="button" className="conventions-bouton secondaire" onClick={() => setDetail(false)}>Retour au dossier</button>
          </>
        ) : (
          <>
            <div className="conventions-grille">
              <section className="conventions-carte conventions-vert">
                <h2>Convention de l’entreprise</h2>
                <p className="conventions-fort">Aucune convention propre déclarée dans cet exemple.</p>
                <p>D’autres textes peuvent s’appliquer.</p>
                <p className="conventions-petit">Ajout de document pas encore disponible.</p>
              </section>
              <section className="conventions-carte conventions-lavande">
                <h2>Textes à examiner</h2>
                <h3>Convention générale · 2005</h3>
                <span className="conventions-badge">À vérifier</span>{' '}
                <button type="button" className="conventions-lien" onClick={() => setDetail(true)}>Voir la source</button>
                <h3>Convention de branche</h3>
                <p>Non renseignée dans cet exemple</p>
              </section>
            </div>
            <section className="conventions-carte conventions-lavande">
              <h2>Simulation historique</h2>
              <p><strong>ABSU-CEP · 2015</strong> — Exemple fictif, sans effet sur la paie.</p>
              <p className="conventions-petit">Parcours de simulation à valider avant sa réalisation.</p>
            </section>
            <p className="conventions-note">Informations indicatives : vérifiez les textes applicables.</p>
          </>
        )}
        <Link className="conventions-lien" to="/dashboard">Retour à l’accueil</Link>
      </div>
    </main>
  )
}
