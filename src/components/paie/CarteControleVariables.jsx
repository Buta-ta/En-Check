import { useState } from 'react'

function PhotoSalarie({ employee }) {
  const [photoEnErreur, setPhotoEnErreur] = useState(false)
  const initiales = `${employee.first_name?.[0] || ''}${employee.last_name?.[0] || ''}`.toUpperCase() || '—'
  return <span className="vp-carte-photo" aria-hidden="true">{employee.photo_url && !photoEnErreur ? <img src={employee.photo_url} alt="" onError={() => setPhotoEnErreur(true)} /> : initiales}</span>
}

function texteComparaison(c) {
  const source = c.source === 'bulletin' ? 'bulletin établi' : 'fiche salarié'
  if (c.statut === 'identique') return `${c.entete} : identique (${source})`
  if (c.statut === 'different') return `${c.entete} : différent — fichier : ${c.fichier} ; ${source} : ${c.actuel}`
  if (c.statut === 'absent') return `${c.entete} : absent de la fiche — fichier : ${c.fichier}`
  return `${c.entete} : comparaison indisponible`
}

function ListeComparaisons({ comparaisons }) {
  return <ul>{comparaisons.map((c, i) => <li key={`${c.entete}-${i}`}>{texteComparaison(c)}</li>)}</ul>
}

export default function CarteControleVariables({ ligne, employees, selection, onSelection, devise, colonnes }) {
  const identiques = ligne.comparaisons.filter(c => c.statut === 'identique')
  const differences = ligne.comparaisons.filter(c => c.statut === 'different' || c.statut === 'absent')
  const indisponibles = ligne.comparaisons.filter(c => c.statut !== 'identique' && c.statut !== 'different' && c.statut !== 'absent')
  const employee = ligne.employee
  return <article className="vp-carte" aria-label={`Ligne ${ligne.numero} : ${employee ? `${employee.first_name} ${employee.last_name}` : 'salarié non reconnu'}`}>
    <div className="vp-carte-corps">
      <div className="vp-carte-entete">
        <div className="vp-carte-identite">
          {employee ? <PhotoSalarie key={`${employee.id}:${employee.photo_url || ''}`} employee={employee} /> : <span className="vp-carte-photo" aria-hidden="true">?</span>}
          <div><h5>{employee ? `${employee.first_name} ${employee.last_name}` : 'Salarié non reconnu'}</h5><p>Fichier : {ligne.matricule || 'matricule vide'} · ligne {ligne.numero}{employee && employee.matricule !== ligne.matricule ? ` · Salarié associé : ${employee.matricule || 'sans matricule'}` : ''}</p><span className="vp-carte-badge">{ligne.associationManuelle ? 'Association manuelle' : employee ? 'Reconnu par matricule' : 'Association nécessaire'}</span></div>
        </div>
        {identiques.length > 0 && <span className="vp-carte-identiques">✓ {identiques.length} information(s) identique(s)</span>}
      </div>
      <details className="vp-carte-association" open={!employee ? true : undefined}>
        <summary>{employee ? 'Changer de salarié' : 'Associer un salarié'}</summary>
        <label>Salarié associé à la ligne {ligne.numero}<select aria-label={`Salarié de la ligne ${ligne.numero}`} value={selection || ''} onChange={e => onSelection(e.target.value)}><option value="">Correspondance par matricule</option>{employees.map(emp => <option key={emp.id} value={emp.id}>{emp.matricule || 'Sans matricule'} · {emp.first_name} {emp.last_name}</option>)}</select></label>
      </details>
      {ligne.problemes.length > 0 && <div className="vp-carte-alerte" role="alert"><strong>À corriger</strong><ul>{ligne.problemes.map((probleme, i) => <li key={`${probleme}-${i}`}>{probleme}</li>)}</ul></div>}
      {differences.length > 0 && <div className="vp-carte-alerte"><strong>Informations à vérifier</strong><ListeComparaisons comparaisons={differences} /></div>}
      {(ligne.elements.length > 0 || ligne.quantitesTemps.length > 0) && <div className="vp-carte-elements"><strong>Données choisies à vérifier</strong><ul>{ligne.elements.map((e, i) => <li key={`${e.nom}-${i}`}>{e.nom} : {e.nature === 'retenue' ? '−' : '+'}{e.montant.toLocaleString('fr-FR')} {devise}</li>)}{ligne.quantitesTemps.map(q => <li key={q.index}>{colonnes.find(c => c.index === q.index)?.nom} : {q.quantite} ({q.action === 'remplacement' ? 'remplacer' : 'ajuster'})</li>)}</ul></div>}
    </div>
    {(identiques.length > 0 || indisponibles.length > 0) && <details className="vp-carte-details"><summary>Voir les comparaisons identiques et indisponibles</summary>{identiques.length > 0 && <><strong>Identiques</strong><ListeComparaisons comparaisons={identiques} /></>}{indisponibles.length > 0 && <><strong>Comparaison indisponible</strong><ListeComparaisons comparaisons={indisponibles} /></>}</details>}
  </article>
}
