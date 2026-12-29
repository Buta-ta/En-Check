import { useEffect, useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { analyserVariablesPaie, montantVariable, montantVariableValide, proposerColonnesVariables } from '../../lib/variablesPaieImport'
import { enregistrerVariablesPaie } from '../../services/variablesPaieEcriture'
import { lireVariablesPeriode } from '../../services/variablesPaieLecture'
import './ModaleVariablesPaie.css'

function moisCourant() {
  const date = new Date()
  const debut = new Date(date.getFullYear(), date.getMonth(), 1)
  const fin = new Date(date.getFullYear(), date.getMonth() + 1, 0)
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return [iso(debut), iso(fin)]
}

export default function ModaleVariablesPaie({ enterpriseId, employees, devise, onOuvrirFiche, onClose }) {
  const [periode, setPeriode] = useState(moisCourant)
  const [vue, setVue] = useState('tableau')
  const [brouillon, setBrouillon] = useState({})
  const [fichier, setFichier] = useState(null)
  const [colonnes, setColonnes] = useState([])
  const [erreur, setErreur] = useState('')
  const [revision, setRevision] = useState(0)
  const [occupe, setOccupe] = useState(false)
  const [accord, setAccord] = useState(false)
  const [message, setMessage] = useState('')
  const cleStockage = `encheck:variables:operation:${enterpriseId}`
  const [operation, setOperation] = useState(() => { try { const v = sessionStorage.getItem(`encheck:variables:operation:${enterpriseId}`); return v ? JSON.parse(v) : null } catch { return { invalide: true } } })
  const verrou = useRef(false)
  const [enregistres, setEnregistres] = useState({ cle: '', statut: 'chargement', ponctuels: [], imports: [] })
  const clePeriode = `${enterpriseId}:${periode[0]}:${periode[1]}:${revision}`
  useEffect(() => {
    let actif = true
    if (!enterpriseId || !periode[0] || !periode[1] || periode[0] > periode[1]) return () => { actif = false }
    lireVariablesPeriode(enterpriseId, periode[0], periode[1]).then(data => { if (actif) setEnregistres({ cle: clePeriode, statut: 'ok', ...data }) }, () => { if (actif) setEnregistres({ cle: clePeriode, statut: 'erreur', ponctuels: [], imports: [] }) })
    return () => { actif = false }
  }, [enterpriseId, periode, clePeriode])
  const fermeture = useRef(null)
  const lecture = useRef(0)
  useEffect(() => {
    const precedent = document.activeElement
    const compteurLecture = lecture
    fermeture.current?.focus()
    const touche = e => { if (e.key === 'Escape' && !verrou.current) onClose() }
    document.addEventListener('keydown', touche)
    return () => { compteurLecture.current++; document.removeEventListener('keydown', touche); precedent?.focus?.() }
  }, [onClose])
  const resultat = useMemo(() => fichier ? analyserVariablesPaie({ entetes: fichier.entetes, lignes: fichier.lignes, colonnes, employees }) : null, [fichier, colonnes, employees])
  const lire = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const requete = ++lecture.current
    setFichier(null); setColonnes([]); setErreur('')
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Fichier trop volumineux : maximum 5 Mo.')
      const bytes = await file.arrayBuffer()
      const wb = XLSX.read(bytes, { type: 'array', cellFormula: true, cellDates: false })
      const feuille = wb.Sheets[wb.SheetNames[0]]
      if (!feuille || !feuille['!ref']) throw new Error('Aucune feuille lisible.')
      const plage = XLSX.utils.decode_range(feuille['!ref'])
      if (plage.e.r > 5000 || plage.e.c > 99) throw new Error('Le fichier dépasse 5 000 lignes ou 100 colonnes.')
      if (Object.entries(feuille).some(([key, cell]) => !key.startsWith('!') && (cell.f || cell.t === 'e'))) throw new Error('Le fichier contient une formule ou une cellule en erreur. Fournissez des valeurs vérifiées.')
      const tableau = XLSX.utils.sheet_to_json(feuille, { header: 1, defval: '', raw: true, blankrows: true })
      if (tableau.length < 2 || tableau.length > 5001 || (tableau[0]?.length || 0) > 100) throw new Error('Le fichier doit contenir des en-têtes et de 1 à 5 000 lignes, avec 100 colonnes au maximum.')
      const entetes = tableau[0].map(v => String(v ?? '').trim())
      if (entetes.some(e => !e)) throw new Error('Chaque colonne doit avoir un en-tête.')
      if (requete !== lecture.current) return
      setFichier({ nom: file.name, entetes, lignes: tableau.slice(1) })
      setColonnes(proposerColonnesVariables(entetes))
    } catch (e) { if (requete === lecture.current) setErreur(e.message || 'Impossible de lire ce fichier.') }
  }
  const modele = () => {
    const lignes = [['Matricule', 'Prime', 'Commission', 'Retenue'], ...employees.map(e => [e.matricule || '', '', '', ''])]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(lignes), 'Variables')
    XLSX.writeFile(wb, 'modele-variables-paie.xlsx')
  }
  const edit = (id, champ, valeur) => setBrouillon(b => ({ ...b, [id]: { ...b[id], [champ]: valeur } }))
  const totaux = employees.reduce((s, e) => {
    const ligne = brouillon[e.id] || {}
    for (const type of ['prime', 'commission', 'retenue']) { const v = Number(ligne[type]); if (Number.isFinite(v) && v > 0) s[type] += v }
    return s
  }, { prime: 0, commission: 0, retenue: 0 })
  const deviseAffichee = devise || ''
  const elementsManuels = []
  let saisieInvalide = false
  for (const emp of employees) for (const [champ, nom, nature] of [['prime', 'Prime', 'gain'], ['commission', 'Commission', 'gain'], ['retenue', 'Retenue', 'retenue']]) {
    const montant = montantVariable(brouillon[emp.id]?.[champ])
    if (montant === null || montant === 0) continue
    if (!montantVariableValide(montant)) saisieInvalide = true
    else elementsManuels.push({ employee_id: emp.id, nature, nom, montant })
  }
  const elementsImportes = resultat?.valide ? resultat.lignes.flatMap(l => l.elements.map(e => ({ employee_id: l.employee.id, nature: e.nature, nom: e.nom.trim(), montant: e.montant }))) : []
  const elements = vue === 'tableau' ? elementsManuels : elementsImportes
  const periodeValide = Boolean(periode[0] && periode[1] && periode[0] <= periode[1])
  const peutEnregistrer = !occupe && !operation && periodeValide && enregistres.cle === clePeriode && enregistres.statut === 'ok' && accord && elements.length > 0 && elements.length <= 2000 && !(vue === 'tableau' && saisieInvalide) && (vue !== 'import' || resultat?.valide)
  const envoyer = async existante => {
    if (verrou.current) return
    let demande = existante
    if (!demande) {
      if (!peutEnregistrer) return
      try {
        demande = { p_entreprise: enterpriseId, p_debut: periode[0], p_fin: periode[1], p_requete: crypto.randomUUID(), p_source: vue === 'import' ? `Import : ${fichier.nom}`.slice(0, 200) : 'Saisie dans le tableau', p_lignes: elements }
        sessionStorage.setItem(cleStockage, JSON.stringify(demande))
        setOperation(demande)
      } catch { setErreur('Impossible de conserver la clé de cette opération. Aucun enregistrement n’a été lancé.'); return }
    }
    if (demande.invalide || demande.p_entreprise !== enterpriseId) { setErreur('Opération locale illisible. Contactez un administrateur avant de continuer.'); return }
    verrou.current = true; setOccupe(true); setErreur('')
    try {
      await enregistrerVariablesPaie(demande)
      sessionStorage.removeItem(cleStockage)
      setOperation(null); setBrouillon({}); setFichier(null); setColonnes([]); setAccord(false); setPeriode([demande.p_debut, demande.p_fin]); setRevision(n => n + 1)
      setMessage('Variables enregistrées. Elles seront prises en compte lors du prochain calcul de cette période.')
    } catch (e) {
      const indication = e?.code === '23505' ? 'Un doublon ou un ancien import a été détecté.' : e?.code === 'PGRST202' ? 'Le service d’enregistrement sécurisé est indisponible.' : ''
      setErreur(`${indication} Enregistrement non confirmé. Relancez la même demande ; avant de l’abandonner, relisez les éléments de cette période.`.trim())
    }
    finally { verrou.current = false; setOccupe(false) }
  }

  return <div className="vp-overlay" onMouseDown={e => { if (!occupe && e.target === e.currentTarget) onClose() }}>
    <section className="vp-dialog" role="dialog" aria-modal="true" aria-labelledby="vp-titre">
      <header className="vp-header"><div><span className="vp-sur-titre">ATELIER PAIE · PRÉPARATION</span><h2 id="vp-titre">Variables de la période</h2><p>Saisissez ou préparez les éléments avant le calcul de la paie.</p></div><button ref={fermeture} type="button" className="vp-fermer" aria-label="Fermer" disabled={occupe} onClick={onClose}>×</button></header>
      <div className="vp-contenu">
        <fieldset disabled={Boolean(operation) || occupe} className="vp-champs"><div className="vp-periode"><label>Début de période<input type="date" value={periode[0]} onChange={e => setPeriode([e.target.value, periode[1]])} /></label><label>Fin de période<input type="date" value={periode[1]} onChange={e => setPeriode([periode[0], e.target.value])} /></label></div>
        {(!periode[0] || !periode[1] || periode[0] > periode[1]) && <p role="alert">Choisissez une période valide.</p>}
        <div className="vp-actions"><button type="button" aria-pressed={vue === 'tableau'} onClick={() => setVue('tableau')}>Saisir dans le tableau</button><button type="button" aria-pressed={vue === 'import'} onClick={() => setVue('import')}>Importer Excel / CSV</button><button type="button" onClick={modele}>Télécharger un modèle</button></div>
        <p className="vp-avertissement">Les gains de ce lot sont enregistrés comme primes imposables et soumises aux cotisations ; leur classement CNSS reste à vérifier dans la fiche. Les retenues sont des retenues ponctuelles, sans gestion de solde de prêt. Pour un traitement différent, utilisez la fiche salarié.</p>
        {message && <p role="status">{message}</p>}
        {operation && <p role="alert">Une demande précédente n’a pas été confirmée. Relancez exactement cette demande avant toute autre saisie. Elle concerne la période {operation.p_debut || 'inconnue'} au {operation.p_fin || 'inconnue'} ; la clé est conservée dans cet onglet du navigateur.</p>}
        {erreur && <p role="alert">{erreur}</p>}
        <section className="vp-enregistres" aria-label="Variables déjà enregistrées">
          <h3>Éléments déjà enregistrés pour cette période</h3>
          <p>Ces éléments sont distincts du brouillon ci-dessous. La paie lit les éléments ponctuels correspondant exactement à la période choisie.</p>
          {(!enterpriseId || !periode[0] || !periode[1] || periode[0] > periode[1]) ? <p>Choisissez une période valide.</p> : enregistres.cle !== clePeriode ? <p role="status">Lecture des éléments…</p> : enregistres.statut === 'erreur' ? <p role="alert">Impossible de lire les éléments de cette période. Réessayez en rouvrant la modale.</p> : <>
            {!enregistres.ponctuels.length && !enregistres.imports.length && <p>Aucun élément ponctuel ou ancien import visible pour cette période.</p>}
            {enregistres.ponctuels.length > 0 && <div className="vp-defile"><table><thead><tr><th>Salarié</th><th>Élément</th><th>Nature</th><th>Montant</th><th>Origine</th><th>Accès</th></tr></thead><tbody>{enregistres.ponctuels.map(item => { const emp = employees.find(e => e.id === item.employee_id); return <tr key={`${item.nature}-${item.id}`}><td>{emp ? `${emp.first_name} ${emp.last_name}` : 'Salarié non accessible'}</td><td>{item.name || 'Sans nom'}</td><td>{item.nature}</td><td>{Number(item.amount).toLocaleString('fr-FR')} {deviseAffichee}</td><td>{item.reason?.startsWith('Lot variables ') ? 'Lot de variables' : 'Autre saisie'}</td><td>{emp && onOuvrirFiche && <button type="button" onClick={() => onOuvrirFiche(emp.id)}>Ouvrir la fiche</button>}</td></tr> })}</tbody></table></div>}
            {enregistres.imports.length > 0 && <div className="vp-avertissement"><strong>Anciens imports : {enregistres.imports.length} ligne(s) visible(s)</strong><p>Ils restent séparés des primes et retenues de la fiche. Ils peuvent être utilisés au calcul si l’option « Variables importées » est activée. Vérifiez leur contenu avant de calculer : les anciennes colonnes n’ont pas été qualifiées automatiquement.</p><ul>{enregistres.imports.map(item => { const emp = employees.find(e => e.id === item.employee_id); return <li key={item.id}><strong>{emp ? `${emp.first_name} ${emp.last_name}` : item.matricule || 'Salarié non accessible'}</strong> — {Object.entries(item.data || {}).map(([k, v]) => `${k} : ${typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')}`).join(' ; ') || 'aucune valeur'}</li> })}</ul></div>}
          </>}
        </section>
        {vue === 'tableau' ? <>
          <div className="vp-bilan"><span>{employees.length} salarié(s)</span><span>Gains préparés : {(totaux.prime + totaux.commission).toLocaleString('fr-FR')} {deviseAffichee}</span><span>Retenues préparées : {totaux.retenue.toLocaleString('fr-FR')} {deviseAffichee}</span></div>
          <div className="vp-defile"><table><thead><tr><th>Salarié</th><th>Matricule</th><th>Prime</th><th>Commission</th><th>Retenue</th><th>Origine</th></tr></thead><tbody>{employees.map(emp => <tr key={emp.id}><td>{emp.first_name} {emp.last_name}</td><td>{emp.matricule || '—'}</td>{['prime', 'commission', 'retenue'].map(champ => <td key={champ}><input type="number" min="0" step="0.01" aria-label={`${champ} de ${emp.first_name} ${emp.last_name}`} value={brouillon[emp.id]?.[champ] ?? ''} onChange={e => edit(emp.id, champ, e.target.value)} /></td>)}<td>Brouillon</td></tr>)}</tbody></table></div>
          {!employees.length && <p>Aucun salarié actif accessible.</p>}
          {saisieInvalide && <p role="alert">Vérifiez les montants : ils doivent être positifs ou nuls, inférieurs à 1 000 milliards et comporter au plus deux décimales.</p>}
          {elementsManuels.length > 2000 && <p role="alert">Un lot ne peut pas dépasser 2000 éléments.</p>}
        </> : <>
          <h3>Préparer un import</h3><p>Utilisez des montants positifs : la nature de la colonne détermine s’il s’agit d’un gain ou d’une retenue. Les résultats de paie et les temps ne sont pas importables.</p>
          <label className="vp-fichier">Choisir un fichier Excel / CSV<input type="file" accept=".xlsx,.xls,.csv" onChange={lire} /></label>
          {fichier && <><h4>{fichier.nom}</h4><p>Vérifiez les correspondances proposées. Rien n’est enregistré.</p><div className="vp-defile"><table><thead><tr><th>Colonne du fichier</th><th>Correspondance</th></tr></thead><tbody>{colonnes.map(c => <tr key={c.index}><td>{c.nom}</td><td><select aria-label={`Correspondance ${c.nom}`} value={c.nature} disabled={c.protegee} onChange={e => setColonnes(cols => cols.map(v => v.index === c.index ? { ...v, nature: e.target.value } : v))}><option value="a_definir">À définir</option><option value="matricule">Matricule</option><option value="gain">Gain</option><option value="retenue">Retenue</option><option value="ignorer">Ignorer</option></select>{c.protegee && <small> Information ou résultat exclu</small>}</td></tr>)}</tbody></table></div>
            <h4>Contrôle des lignes</h4><p>{resultat.ignores} ligne(s) vide(s) ou de totaux ignorée(s).</p>{resultat.erreurs.map(e => <p role="alert" key={e}>{e}</p>)}<div className="vp-defile"><table><thead><tr><th>Ligne</th><th>Salarié</th><th>Éléments proposés</th><th>Contrôle</th></tr></thead><tbody>{resultat.lignes.map(l => <tr key={l.numero}><td>{l.numero}</td><td>{l.matricule} {l.employee && `· ${l.employee.first_name} ${l.employee.last_name}`}</td><td>{l.elements.map(e => `${e.nom} : ${e.nature === 'retenue' ? '−' : '+'}${e.montant.toLocaleString('fr-FR')} ${deviseAffichee}`).join(' ; ') || '—'}</td><td>{l.problemes.join(', ') || 'À confirmer'}</td></tr>)}</tbody></table></div>
          </>}
        </>}
        </fieldset>{!operation && <label className="vp-confirmation"><input type="checkbox" checked={accord} onChange={e => setAccord(e.target.checked)} /> Je confirme la période, les salariés, les montants et le traitement indiqué ci-dessus.</label>}
      </div><footer className="vp-footer"><button type="button" disabled={occupe} onClick={onClose}>Fermer</button>{operation ? <><button type="button" disabled={occupe} onClick={() => { setPeriode([operation.p_debut || periode[0], operation.p_fin || periode[1]]); setRevision(n => n + 1) }}>Relire la période</button><button type="button" disabled={occupe} onClick={() => { if (window.confirm('Abandonner ne revient pas sur un lot déjà enregistré. Vérifiez la période avant de créer une nouvelle demande, sinon des doublons sont possibles. Continuer ?')) { try { sessionStorage.removeItem(cleStockage); setOperation(null); setErreur('') } catch { setErreur('Impossible de retirer la demande locale.') } } }}>Abandonner la demande</button><button type="button" disabled={occupe || operation.invalide} onClick={() => envoyer(operation)}>Relancer la même demande</button></> : <button type="button" disabled={!peutEnregistrer} onClick={() => envoyer(null)}>{occupe ? 'Enregistrement…' : 'Enregistrer les variables'}</button>}</footer>
    </section>
  </div>
}
