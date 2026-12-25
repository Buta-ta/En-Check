import { useMemo, useState } from 'react'
import { diagnostiquerCnssBenin } from '../lib/diagnosticCnssBenin'
import { controlePreparationCnss } from '../lib/controlePreparationCnss'
import { gainsConfirmesCnss } from '../lib/validationCnssLecture'
import BrouillonListesCnss from './BrouillonListesCnss'
import { analyserPerimetreCnss } from '../lib/perimetreCnss'
import PreparationMultiMoisCnss from './PreparationMultiMoisCnss'

const nom = s => [s.first_name, s.last_name].filter(Boolean).join(' ') || 'Nom non renseigné'

// Le périmètre est explicite : les contrôles et le classeur utilisent la même
// sélection, sans prétendre qu'elle représente toute l'entreprise.
export default function ParcoursDeclarationCnss({ donnees, validations, regroupements, peutModifier, ouvrirValidation, ouvrirFicheEmployeur, ouvrirVerification, salarieInitial = null, ouvrirMois = null }) {
  const [perimetre, setPerimetre] = useState(salarieInitial ? 'un' : 'tous')
  const [ids, setIds] = useState(salarieInitial ? [salarieInitial] : [])
  const [recherche, setRecherche] = useState('')
  const [mode, setMode] = useState(null)
  const [etape, setEtape] = useState('choix')
  const { entrepriseId, periode, employeur } = donnees
  const salaries = useMemo(() => perimetre === 'tous' ? donnees.salaries : donnees.salaries.filter(s => ids.includes(s.id)), [donnees.salaries, perimetre, ids])
  const bulletins = useMemo(() => perimetre === 'tous' ? donnees.bulletins : donnees.bulletins.filter(b => salaries.some(s => s.id === b.employee_id)), [donnees.bulletins, salaries, perimetre])
  const diagnostic = useMemo(() => diagnostiquerCnssBenin({ enterpriseId: entrepriseId, debut: periode.debut, fin: periode.fin, salaries, bulletins, validations, regroupements }), [entrepriseId, periode, salaries, bulletins, validations, regroupements])
  const controle = useMemo(() => controlePreparationCnss({ diagnostic, salaries, bulletins, numeroEmployeur: employeur.cnss_employer_number, annee: periode.annee, mois: periode.mois }), [diagnostic, salaries, bulletins, employeur, periode])
  const filtres = donnees.salaries.filter(s => `${nom(s)} ${s.matricule || ''}`.toLocaleLowerCase('fr').includes(recherche.trim().toLocaleLowerCase('fr')))
  const selectionManuelle = perimetre !== 'tous'
  const { exclus, partiel: selectionIncomplete } = analyserPerimetreCnss({ salaries: donnees.salaries, bulletins: donnees.bulletins, selection: salaries, debut: periode.debut, fin: periode.fin })
  const partiel = selectionManuelle && selectionIncomplete
  const changement = value => { setPerimetre(value); setIds([]); setMode(null) }
  const ajoute = id => { setMode(null); setIds(current => perimetre === 'un' ? [id] : current.includes(id) ? current.filter(x => x !== id) : [...current, id]) }
  const action = (s, nature) => ouvrirValidation(s, nature, mode || 'detaille')
  const lignes = new Map(diagnostic.lignes.map(l => [l.employeeId, l]))

  return <div className="decl-parcours-cnss">
    <p className="decl-periode-cnss">{new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${periode.debut}T00:00:00Z`))}{employeur.nom ? ` · ${employeur.nom}` : ''}</p>
    <div className="decl-etapes-cnss"><span aria-current={etape === 'choix' ? 'step' : undefined}>1. Salariés</span><span aria-current={etape === 'mode' ? 'step' : undefined}>2. Méthode</span><span aria-current={etape === 'verification' ? 'step' : undefined}>3. Vérifications</span></div>
    {etape === 'choix' && <>
    <h3>Pour qui préparez-vous la liste nominative ?</h3>
    <div className="decl-choix-perimetre" role="radiogroup" aria-label="Salariés à inclure">
      {[['tous', 'Tous les salariés'], ['un', 'Un seul salarié'], ['plusieurs', 'Plusieurs salariés']].map(([valeur, label]) => <label key={valeur}><input type="radio" name="decl-perimetre" checked={perimetre === valeur} onChange={() => changement(valeur)} /> {label}</label>)}
    </div>
    {selectionManuelle && <div className="decl-selection-cnss">
      <label>Rechercher un salarié <input type="search" value={recherche} onChange={e => setRecherche(e.target.value)} placeholder="Nom ou matricule" /></label>
      <div className="decl-selection-liste">{filtres.map(s => <label key={s.id}><input type={perimetre === 'un' ? 'radio' : 'checkbox'} name={perimetre === 'un' ? 'decl-salarie-unique' : undefined} checked={ids.includes(s.id)} onChange={() => ajoute(s.id)} /> <span><strong>{nom(s)}</strong><small>{s.matricule || 'Matricule non renseigné'}</small></span></label>)}{!filtres.length && <p>Aucun salarié trouvé.</p>}</div>
      <p>{exclus.length ? `Salariés potentiellement concernés non sélectionnés : ${exclus.map(nom).join(', ')}.` : 'Aucun autre salarié potentiellement concerné dans les données visibles.'} Le périmètre reste à vérifier.</p>
    </div>}
    {!salaries.length && <p>Sélectionnez au moins un salarié pour continuer.</p>}
    <button type="button" className="decl-btn decl-btn-primaire" disabled={!salaries.length} onClick={() => setEtape('mode')}>Continuer pour ce mois</button>
    {peutModifier && <PreparationMultiMoisCnss key={JSON.stringify([entrepriseId, periode.debut, employeur.cnss_employer_number, perimetre, ids])} donnees={donnees} selectionIds={selectionManuelle ? ids : null} ouvrirMois={ouvrirMois} />}
    </>}
    {etape === 'mode' && <>
      <h3>Comment voulez-vous préparer les informations ?</h3>
      <div className="decl-modes-cnss">
        <button type="button" aria-pressed={mode === 'assiste'} onClick={() => { setMode('assiste'); setEtape('verification') }}><strong>✦ Préparation assistée</strong><span>En-Check reprend les informations fiables et ne vous présente que les points à vérifier.</span></button>
        <button type="button" aria-pressed={mode === 'detaille'} onClick={() => { setMode('detaille'); setEtape('verification') }}><strong>Vérification détaillée</strong><span>Examinez les informations et leur historique.</span></button>
      </div>
      <button type="button" className="decl-btn" onClick={() => setEtape('choix')}>← Retour</button>
    </>}
      {etape === 'verification' && mode && <div className={`decl-verification-cnss decl-mode-${mode}`}>
        <button type="button" className="decl-btn" onClick={() => setEtape('mode')}>← Changer de méthode</button>
        <h3>{mode === 'assiste' ? 'Préparation assistée' : 'Vérification détaillée'}</h3>
        <p>Vérifiez les informations et leur source. Les validations ne modifient pas les bulletins.</p>
        {salaries.map(s => {
          const ligne = lignes.get(s.id)
          const bulletin = bulletins.find(b => b.id === ligne?.bulletinId)
          const messages = diagnostic.anomaliesParSalarie?.[s.id] || []
          const classement = bulletin && gainsConfirmesCnss({ bulletin, validations, enterpriseId: entrepriseId, employeeId: s.id, debut: periode.debut, fin: periode.fin })
          const gains = classement?.etat === 'confirme' ? classement.gains : bulletin?.details?.earnings
          const evenements = Array.isArray(validations) ? validations.filter(v => v.employee_id === s.id) : null
          const natureRectif = messages.some(m => m.startsWith('rectification présente'))
          const actions = [
            ...(natureRectif ? [['rectification', 'Bulletin rectifié', false]] : []),
            ['profil', 'Type de paie', Boolean(ligne?.profilHistoriqueVerifie) && !messages.some(m => m.startsWith('type de paie confirmé différent'))],
            [ligne?.type === 'hourly' || ligne?.type === 'daily' ? 'heures' : 'jours', ligne?.type === 'hourly' || ligne?.type === 'daily' ? 'Heures déclarables' : 'Jours déclarables', Boolean(ligne?.quantiteConfirmee)],
            ['gains', 'Classement des gains', Boolean(ligne?.ventilation)],
          ]
          return <article className="decl-salarie-cnss" key={s.id}>
            <div className="decl-cartes-identite-cnss"><div className="decl-identite-cnss"><strong>{nom(s)}</strong><span>{s.matricule || 'Matricule non renseigné'}</span></div>
            <div className="decl-bulletin-cnss"><strong>Bulletin utilisé</strong><span>{bulletin ? `${bulletin.slip_number || bulletin.id}${bulletin.is_rectification ? ' · Rectification confirmée' : ''}` : 'À déterminer'}</span>{bulletin?.is_rectification && <small>Remplace {bulletins.find(b => b.id === bulletin.original_payslip_id)?.slip_number || 'le bulletin d’origine'}</small>}</div></div>
            {mode === 'assiste' && actions.every(a => a[2]) && <p>Les informations principales sont prêtes pour votre contrôle.</p>}
            {mode === 'assiste' && messages.filter(m => m.startsWith('jours du bulletin (') || m.startsWith('heures du bulletin (')).map(m => <p className="decl-etat-attention" key={m}>{m}</p>)}
            <div className="decl-cartes-verification">{(mode === 'assiste' ? actions.filter(a => !a[2]).slice(0, 1) : actions).map(([nature, titre, ok]) => <div key={nature}><div><strong>{titre}</strong><span className={ok ? 'decl-etat-ok' : 'decl-etat-attention'}>{ok ? 'Vérifié pour contrôle' : 'À vérifier'}</span></div>{peutModifier && <button type="button" className="decl-btn" onClick={() => action(s, nature)}>{ok ? 'Voir' : 'Vérifier'}</button>}</div>)}</div>
            {mode === 'detaille' && Array.isArray(gains) && <div className="decl-apercu-gains-cnss">{gains.map((g, i) => <div key={i}><strong>{g?.label || g?.code || `Gain ${i + 1}`}</strong><span>{g?.cnss_rubrique || 'À vérifier'}</span><span>{g?.amount ?? 'Montant absent'}</span></div>)}</div>}
            {mode === 'detaille' && <details className="decl-historique-cnss"><summary>Historique des vérifications{evenements ? ` · ${evenements.length} événement(s)` : ' indisponible'}</summary>{evenements?.length ? <ul className="decl-historique-liste">{evenements.map(v => <li key={v.id}><strong>{({ rectification: 'Rectification choisie', profil: 'Type de paie', jours: 'Jours déclarables', heures: 'Heures déclarables', gains: 'Classement des gains' })[v.nature] || 'Vérification'} · {v.cree_le && Number.isFinite(Date.parse(v.cree_le)) ? new Date(v.cree_le).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : 'Date indisponible'}</strong><span>Bulletin : {bulletins.find(b => b.id === v.bulletin_id)?.slip_number || 'indisponible'} · Source : {v.source || 'non renseignée'}</span><span>Auteur enregistré</span><details><summary>Détail technique</summary>Identifiant auteur : {v.auteur_id || 'indisponible'}</details></li>)}</ul> : <p>{evenements ? 'Aucune vérification enregistrée.' : 'Relisez les vérifications avant de continuer.'}</p>}</details>}
            {messages.length > 0 && <details><summary>Voir les informations à contrôler ({messages.length})</summary><ul>{messages.map((m, i) => <li key={`${i}-${m}`}>{m}</li>)}</ul></details>}
          </article>
        })}
        {controle.anomalies.length === 0 && [...controle.groupes.mois, ...controle.groupes.heure].length > 0 && <section className="decl-resume-cnss" aria-label="Résumé avant création">
          <h3>Résumé avant création</h3><p>Vérifiez les informations et le périmètre avant de générer le fichier.</p>
          {['mois', 'heure'].flatMap(type => controle.groupes[type].map(l => <div key={l.id}>
            <strong>{l.prenoms} {l.nom}</strong><span>{type === 'mois' ? 'Paie mensuelle' : 'Paie horaire ou journalière'} · {l.quantite} {type === 'mois' ? 'jours' : 'heures'}</span>
            <span>Bulletin : {(l.bulletinIds || [l.bulletinId]).map(id => bulletins.find(b => b.id === id)?.slip_number || 'référence indisponible').join(' · ')}</span>
            <span>Salaire brut : {l.brut} · Rappels : {l.rappel} · Retraite : {l.retraite} · Licenciement : {l.licenciement} · Autres : {l.autres}</span>
          </div>))}
        </section>}
        {controle.anomalies.length > 0 && <div className="decl-controle-cnss"><strong>{partiel ? 'Avant de créer le brouillon partiel' : 'Avant de créer la liste nominative'}</strong><ul>{controle.anomalies.map((a, i) => <li key={`${i}-${a}`}>{a}</li>)}</ul><button type="button" className="decl-btn" onClick={ouvrirVerification}>Voir toutes les vérifications</button></div>}
        {!employeur.cnss_employer_number && peutModifier && <button type="button" className="decl-btn" onClick={ouvrirFicheEmployeur}>Vérifier le numéro CNSS employeur</button>}
        {peutModifier && <BrouillonListesCnss entrepriseId={entrepriseId} annee={periode.annee} mois={periode.mois} numeroEmployeur={employeur.cnss_employer_number} salaries={salaries} bulletins={bulletins} validations={validations} diagnostic={diagnostic} controle={controle} partiel={partiel} automatique={mode === 'assiste'} donneesInitiales={donnees} regroupements={regroupements} />}
      </div>}
    <p className="decl-note">Les listes générées ne sont pas déposées automatiquement. Vérifiez le périmètre et les conditions de transmission auprès de la CNSS.</p>
  </div>
}
