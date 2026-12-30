import { useState } from 'react'
import { Link } from 'react-router-dom'
import ReferentielConventionLecture from '../components/ReferentielConventionLecture'
import { simulerDossierConvention } from '../lib/conventionsSimulation'
import './ConventionsApercu.css'

const SOURCE = 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/'

// Aperçu fictif indépendant des données et de la paie ; pas de sauvegarde.
export default function ConventionsApercu() {
  const [vue, setVue] = useState('dossier')
  const [debut, setDebut] = useState('2015-01-01')
  const [fin, setFin] = useState('2015-01-31')
  const [resultat, setResultat] = useState(null)
  const retour = () => { setVue('dossier'); setResultat(null) }
  return (
    <main className="conventions-apercu">
      <div className="conventions-conteneur">
        <header className="conventions-entete">
          <p className="conventions-marque">ENCHECK</p>
          <div>
            <p className="conventions-surtexte">{import.meta.env.VITE_CONVENTIONS_REFERENTIEL === 'true' ? 'Aperçu fictif · référentiel interne distinct' : 'Aperçu fictif · aucune donnée réelle'}</p>
            <h1>{vue === 'detail' ? 'Vérifier une convention' : vue === 'simulation' ? 'Simulation historique' : 'Conventions collectives'}</h1>
            <p className="conventions-pays">EN NOUS <span role="img" aria-label="Drapeau du Bénin">🇧🇯</span> Bénin</p>
          </div>
          <span className="conventions-badge">À vérifier</span>
        </header>
        <p className="conventions-note" role="status">Aperçu de travail : aucune donnée n’est enregistrée et la paie ne change pas.</p>
        {vue === 'simulation' ? (
          <>
            <section className="conventions-carte conventions-lavande">
              <h2>Accord ABSU-CEP · 2015</h2>
              <span className="conventions-badge">À vérifier</span>
              <p>Exemple historique fictif, non attribué à EN NOUS. Aucun salaire ni bulletin n’est modifié.</p>
              <form onSubmit={(event) => { event.preventDefault(); setResultat(simulerDossierConvention({ scenario: 'absu_historique', debut, fin })) }}>
                <div className="conventions-dates">
                  <label>Du <input type="date" value={debut} onChange={(event) => { setDebut(event.target.value); setResultat(null) }} /></label>
                  <label>Au <input type="date" value={fin} onChange={(event) => { setFin(event.target.value); setResultat(null) }} /></label>
                </div>
                <button type="submit" className="conventions-bouton">Examiner la période</button>
              </form>
            </section>
            {resultat && <section className="conventions-carte conventions-vert" aria-live="polite">
              <h2>Résultat documentaire</h2>
              {resultat.ok ? <>
                <strong>{resultat.controlePeriode.etat === 'hors_periode_documentee' ? 'Hors des bornes indiquées' : resultat.controlePeriode.etat === 'periode_mixte' ? 'Période à examiner' : 'À vérifier'}</strong>
                <p>{resultat.controlePeriode.motif}</p>
                {resultat.limites.map((limite) => <p key={limite}>{limite}</p>)}
                <a href={resultat.pistes[0].source} target="_blank" rel="noopener noreferrer">Voir la transcription historique <span className="conventions-petit">(nouvel onglet)</span></a>
              </> : <p role="alert">{resultat.erreur}</p>}
            </section>}
            <button type="button" className="conventions-bouton" onClick={retour}>Retour au dossier</button>
          </>
        ) : vue === 'detail' ? (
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
            <button type="button" className="conventions-bouton secondaire" onClick={retour}>Retour au dossier</button>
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
                <button type="button" className="conventions-lien" onClick={() => setVue('detail')}>Voir la source</button>
                <h3>Convention de branche</h3>
                <p>Non renseignée dans cet exemple</p>
              </section>
            </div>
            <section className="conventions-carte conventions-lavande">
              <h2>Simulation historique</h2>
              <p><strong>ABSU-CEP · 2015</strong> — Exemple fictif, sans effet sur la paie.</p>
              <button type="button" className="conventions-bouton" onClick={() => setVue('simulation')}>Ouvrir la simulation</button>
            </section>
            <p className="conventions-note">Informations indicatives : vérifiez les textes applicables.</p>
            {import.meta.env.VITE_CONVENTIONS_REFERENTIEL === 'true' && <ReferentielConventionLecture />}
          </>
        )}
        <Link className="conventions-lien" to="/dashboard">Retour à l’accueil</Link>
      </div>
    </main>
  )
}
