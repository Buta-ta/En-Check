import { useEffect, useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { analyserVariablesPaie, montantVariable, montantVariableValide, proposerColonnesVariables, natureTempsVariable } from '../../lib/variablesPaieImport'
import { preparerImportTemps } from '../../lib/preparerImportTemps'
import { lireReferencesTempsPaie } from '../../services/referenceTempsPaie'
import { lireCorrectionsTempsCandidat, enregistrerCorrectionsTempsCandidat } from '../../services/correctionsTempsCandidat'
import { enregistrerVariablesPaie } from '../../services/variablesPaieEcriture'
import { lireBulletinsComparaison, lireVariablesPeriode } from '../../services/variablesPaieLecture'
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
  const [correspondancesManuelles, setCorrespondancesManuelles] = useState({})
  const [erreur, setErreur] = useState('')
  const [revision, setRevision] = useState(0)
  const [occupe, setOccupe] = useState(false)
  const [accord, setAccord] = useState(false)
  const [message, setMessage] = useState('')
  const cleStockage = `encheck:variables:operation:${enterpriseId}`
  const [operation, setOperation] = useState(() => { try { const v = sessionStorage.getItem(`encheck:variables:operation:${enterpriseId}`); return v ? JSON.parse(v) : null } catch { return { invalide: true } } })
  const verrou = useRef(false)
  const [enregistres, setEnregistres] = useState({ cle: '', statut: 'chargement', ponctuels: [], imports: [] })
  const [bulletins, setBulletins] = useState({ cle: '', statut: 'attente', lignes: [] })
  const [motifTemps, setMotifTemps] = useState('')
  const [referencesTemps, setReferencesTemps] = useState({ cle: '', statut: 'attente' })
  const tempsChoisi = vue === 'import' && colonnes.some(c => ['remplacement', 'ajustement'].includes(c.nature))
  const clePeriode = `${enterpriseId}:${periode[0]}:${periode[1]}:${revision}`
  useEffect(() => {
    let actif = true
    if (!enterpriseId || !periode[0] || !periode[1] || periode[0] > periode[1]) return () => { actif = false }
    lireVariablesPeriode(enterpriseId, periode[0], periode[1]).then(data => { if (actif) setEnregistres({ cle: clePeriode, statut: 'ok', ...data }) }, () => { if (actif) setEnregistres({ cle: clePeriode, statut: 'erreur', ponctuels: [], imports: [] }) })
    return () => { actif = false }
  }, [enterpriseId, periode, clePeriode])
  useEffect(() => {
    let actif = true
    if (!fichier || !enterpriseId || !periode[0] || !periode[1] || periode[0] > periode[1]) return () => { actif = false }
    setBulletins({ cle: '', statut: 'chargement', lignes: [] })
    lireBulletinsComparaison(enterpriseId, periode[0], periode[1]).then(lignes => {
      if (actif) setBulletins({ cle: clePeriode, statut: 'ok', lignes })
    }, () => { if (actif) setBulletins({ cle: clePeriode, statut: 'erreur', lignes: [] }) })
    return () => { actif = false }
  }, [enterpriseId, periode, clePeriode, fichier])
  useEffect(() => {
    let actif = true
    if (!tempsChoisi || !enterpriseId || !periode[0] || !periode[1] || periode[0] > periode[1]) return () => { actif = false }
    Promise.all([lireReferencesTempsPaie(enterpriseId, periode[0], periode[1]), lireCorrectionsTempsCandidat(enterpriseId, periode[0], periode[1], employees)])
      .then(([references, existantes]) => { if (actif) setReferencesTemps({ cle: clePeriode, statut: 'ok', references, existantes }) }, () => { if (actif) setReferencesTemps({ cle: clePeriode, statut: 'erreur' }) })
    return () => { actif = false }
  }, [tempsChoisi, enterpriseId, periode, clePeriode, employees])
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
  useEffect(() => { setAccord(false) }, [periode, vue, brouillon, fichier, colonnes, correspondancesManuelles, bulletins, motifTemps, referencesTemps])
  const resultat = useMemo(() => fichier ? analyserVariablesPaie({ entetes: fichier.entetes, lignes: fichier.lignes, colonnes, employees, correspondancesManuelles, bulletins: bulletins.cle === clePeriode && bulletins.statut === 'ok' ? bulletins.lignes : [] }) : null, [fichier, colonnes, employees, correspondancesManuelles, bulletins, clePeriode])
  const preparationTemps = useMemo(() => {
    if (!tempsChoisi || referencesTemps.cle !== clePeriode || referencesTemps.statut !== 'ok' || !resultat?.valide) return null
    try {
      if (!motifTemps.trim() || motifTemps.trim().length > 500 || /[\u0000-\u001f\u007f]/.test(motifTemps)) throw new Error('Indiquez un motif de correction valide (500 caractères maximum).')
      const preparation = preparerImportTemps({ resultat, colonnes, references: referencesTemps.references, debut: periode[0], fin: periode[1], motif: motifTemps })
      for (const ligne of preparation.lignes) {
        const existantes = referencesTemps.existantes.get(ligne.employee_id) || []
        if (existantes.some(c => c.type === ligne.nature && (c.type === 'absence' || c.lignes.some(h => h.lundi === ligne.lundi && h.palier === ligne.palier)))) throw new Error('Une correction existe déjà pour ce salarié, cette semaine et ce palier. Vérifiez avant de continuer.')
      }
      return preparation
    } catch (e) { return { erreur: e.message || 'Correction invalide.' } }
  }, [tempsChoisi, referencesTemps, clePeriode, resultat, colonnes, periode, motifTemps])
  const lire = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const requete = ++lecture.current
    setFichier(null); setColonnes([]); setCorrespondancesManuelles({}); setErreur('')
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
  // La source est conservée atomiquement dans le registre privé existant.
  // Ne jamais tronquer une association manuelle : si elle ne tient pas,
  // l'utilisateur doit scinder le fichier plutôt que perdre la traçabilité.
  const associations = resultat?.lignes.filter(l => l.associationManuelle && l.employee).map(l => [l.numero, l.matricule, l.employee.id]) || []
  const sourceImport = associations.length ? `Import : ${JSON.stringify({ fichier: fichier.nom, associations })}` : `Import : ${fichier?.nom || ''}`.slice(0, 200)
  const sourceTropLongue = vue === 'import' && sourceImport.length > 200
  const lectureBulletinsEnCours = vue === 'import' && fichier && colonnes.some(c => c.nature === 'comparer' && c.comparaisonSource === 'bulletin') && bulletins.cle !== clePeriode
  const doublonsVisibles = enregistres.cle === clePeriode && enregistres.statut === 'ok' ? elements.filter(e => enregistres.ponctuels.some(p => p.employee_id === e.employee_id && p.nature === (e.nature === 'gain' ? 'Prime' : 'Retenue') && String(p.name || '').trim().toLowerCase() === e.nom.trim().toLowerCase())) : []
  const periodeValide = Boolean(periode[0] && periode[1] && periode[0] <= periode[1])
  const lignesEnregistrement = tempsChoisi ? (preparationTemps?.lignes || []) : elements
  const peutEnregistrer = !occupe && !operation && periodeValide && enregistres.cle === clePeriode && enregistres.statut === 'ok' && accord && lignesEnregistrement.length > 0 && lignesEnregistrement.length <= 2000 && !preparationTemps?.erreur && !doublonsVisibles.length && !lectureBulletinsEnCours && !(vue === 'tableau' && saisieInvalide) && (vue !== 'import' || (resultat?.valide && !sourceTropLongue))
  const envoyer = async existante => {
    if (verrou.current) return
    let demande = existante
    if (!demande) {
      if (!peutEnregistrer) return
      try {
        demande = { typeLot: tempsChoisi ? 'temps' : 'monetaire', p_entreprise: enterpriseId, p_debut: periode[0], p_fin: periode[1], p_requete: crypto.randomUUID(), p_source: vue === 'import' ? sourceImport : 'Saisie dans le tableau', p_lignes: lignesEnregistrement }
        sessionStorage.setItem(cleStockage, JSON.stringify(demande))
        setOperation(demande)
      } catch { setErreur('Impossible de conserver la clé de cette opération. Aucun enregistrement n’a été lancé.'); return }
    }
    if (demande.invalide || demande.p_entreprise !== enterpriseId) { setErreur('Opération locale illisible. Contactez un administrateur avant de continuer.'); return }
    verrou.current = true; setOccupe(true); setErreur('')
    try {
      if (demande.typeLot === 'temps') await enregistrerCorrectionsTempsCandidat(demande)
      else if (!demande.typeLot || demande.typeLot === 'monetaire') await enregistrerVariablesPaie(demande)
      else throw new Error('Type de lot inconnu.')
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
          <h3>Préparer un import</h3><p>Utilisez des montants positifs : la nature de la colonne détermine s’il s’agit d’un gain ou d’une retenue. Les résultats de paie ne sont pas importables. Les absences en jours et les heures en minutes nécessitent un traitement explicite.</p>
          <label className="vp-fichier">Choisir un fichier Excel / CSV<input type="file" accept=".xlsx,.xls,.csv" onChange={lire} /></label>
          {fichier && <><h4>{fichier.nom}</h4><p>Vérifiez les correspondances proposées. Rien n’est enregistré.</p><div className="vp-defile"><table><thead><tr><th>Colonne du fichier</th><th>Correspondance</th></tr></thead><tbody>{colonnes.map(c => <tr key={c.index}><td>{c.nom}</td><td><select aria-label={`Correspondance ${c.nom}`} value={c.nature} disabled={c.protegee && !c.comparable} onChange={e => { setCorrespondancesManuelles({}); setColonnes(cols => cols.map(v => v.index === c.index ? { ...v, nature: e.target.value } : v)) }}>{!c.protegee && <><option value="a_definir">À définir</option><option value="matricule">Matricule</option><option value="gain">Gain</option><option value="retenue">Retenue</option></>}{c.comparable && <option value="comparer">Comparer sans modifier</option>}{natureTempsVariable(c.nom) && <><option value="remplacement">Remplacer la quantité de référence</option><option value="ajustement">Ajuster la quantité de référence</option></>}<option value="ignorer">Ignorer</option></select>{c.protegee && <small> {natureTempsVariable(c.nom) ? 'Quantité, jamais un montant.' : c.comparable ? "Comparaison sans modification" : "Non importable comme montant : information, résultat ou quantité"}</small>}{natureTempsVariable(c.nom) === 'heures_supplementaires' && ['remplacement','ajustement'].includes(c.nature) && <div><label>Lundi de la semaine complète<input type="date" value={c.lundi || ''} onChange={e => setColonnes(cols => cols.map(v => v.index === c.index ? { ...v, lundi: e.target.value } : v))} /></label><label>Palier ordinaire<select value={c.palier || ''} onChange={e => setColonnes(cols => cols.map(v => v.index === c.index ? { ...v, palier: e.target.value } : v))}><option value="">Choisir</option><option value="palier1">Palier 1</option><option value="palier2">Palier 2</option></select></label></div>}</td></tr>)}</tbody></table></div>
            {tempsChoisi && <section aria-label="Corrections de temps"><h4>Corrections de temps</h4><p>Les heures doivent correspondre à une seule semaine complète et un seul palier ordinaire. Un total mensuel non ventilé ne peut pas être utilisé. Les semaines à cheval sont bloquées.</p><label>Motif de correction<input value={motifTemps} maxLength={500} onChange={e => setMotifTemps(e.target.value)} /></label>{referencesTemps.cle !== clePeriode ? <p role="status">Lecture des décomptes de référence…</p> : referencesTemps.statut === 'erreur' ? <p role="alert">Décomptes ou corrections enregistrées indisponibles : aucun enregistrement possible.</p> : null}{preparationTemps?.erreur && <p role="alert">{preparationTemps.erreur}</p>}{preparationTemps?.apercus?.map(a => <div key={a.employee.id}><strong>{a.employee.first_name} {a.employee.last_name}</strong><ul>{a.corrections.map((c, i) => <li key={i}>{c.type === 'absence' ? 'Absences en jours' : `Heures en minutes · semaine du ${c.lundi} · ${c.palier}`} : référence {c.avant}, {c.action} {c.fourni}, résultat {c.apres}</li>)}</ul></div>)}</section>}
            {lectureBulletinsEnCours && <p role="status">Lecture des bulletins établis de la période…</p>}{bulletins.cle === clePeriode && bulletins.statut === 'erreur' && <p role="alert">Comparaison aux bulletins indisponible. Aucune absence de bulletin n’est déduite de cette erreur.</p>}<p>Les totaux sont comparés uniquement à un bulletin établi visible de la période exacte, pas à un calcul en cours ; sans bulletin lisible, la comparaison est indisponible.</p><h4>Contrôle des lignes</h4><p>{resultat.ignores} ligne(s) vide(s) ou de totaux ignorée(s).</p><p>Les associations manuelles sont enregistrées dans la trace du lot. Vérifiez chaque salarié avant confirmation.</p>{sourceTropLongue && <p role="alert">Les associations manuelles dépassent la capacité de la trace. Raccourcissez le nom du fichier ou répartissez les lignes en plusieurs fichiers.</p>}{resultat.erreurs.map(e => <p role="alert" key={e}>{e}</p>)}<div className="vp-defile"><table><thead><tr><th>Ligne</th><th>Salarié</th><th>Éléments proposés</th><th>Contrôle</th></tr></thead><tbody>{resultat.lignes.map(l => <tr key={l.numero}><td>{l.numero}</td><td>{l.matricule || 'Matricule vide'} {l.employee && `· ${l.employee.first_name} ${l.employee.last_name}`}{l.associationManuelle && <strong> — choix manuel</strong>}<label>Associer un salarié<select aria-label={`Salarié de la ligne ${l.numero}`} value={correspondancesManuelles[l.numero] || ''} onChange={e => setCorrespondancesManuelles(m => ({ ...m, [l.numero]: e.target.value }))}><option value="">Correspondance par matricule</option>{employees.map(emp => <option key={emp.id} value={emp.id}>{emp.matricule || 'Sans matricule'} · {emp.first_name} {emp.last_name}</option>)}</select></label></td><td>{l.elements.map(e => `${e.nom} : ${e.nature === 'retenue' ? '−' : '+'}${e.montant.toLocaleString('fr-FR')} ${deviseAffichee}`).join(' ; ') || '—'}</td><td>{l.problemes.join(', ') || 'À confirmer'}{l.comparaisons.length > 0 && <ul aria-label={`Comparaison ligne ${l.numero}`}>{l.comparaisons.map((c, i) => <li key={`${c.entete}-${i}`}>{c.entete} : {c.statut === 'identique' ? `identique (${c.source === 'bulletin' ? 'bulletin établi' : 'fiche salarié'})` : c.statut === 'different' ? `différent — fichier : ${c.fichier} ; ${c.source === 'bulletin' ? 'bulletin établi' : 'fiche salarié'} : ${c.actuel}` : c.statut === 'absent' ? `absent de la fiche — fichier : ${c.fichier}` : 'comparaison indisponible'}</li>)}</ul>}</td></tr>)}</tbody></table></div><p>Comparaisons indicatives sans modification : fiche salarié accessible et bulletin établi visible. Le salaire de fiche peut différer du profil utilisé au calcul. les textes sont comparés sans tenir compte des accents, de la casse et de la ponctuation.</p>
          </>}
        </>}
        </fieldset>{!operation && <><section aria-label="Bilan avant enregistrement"><h3>Bilan avant enregistrement</h3><p>{tempsChoisi ? `${lignesEnregistrement.length} correction(s) de temps à créer` : `${elements.length} élément(s) monétaire(s) à créer`}. {vue === 'import' && `${colonnes.filter(c => c.nature === 'comparer').length} colonne(s) comparée(s) en lecture seule ; ${colonnes.filter(c => c.nature === 'ignorer').length} ignorée(s).`}</p>{doublonsVisibles.length > 0 && <p role="alert">Un élément de même nature et nom existe déjà pour {doublonsVisibles.length} élément(s) de ce brouillon. Vérifiez les éléments enregistrés avant de continuer.</p>}<p>Les vérifications visibles ne remplacent pas les contrôles effectués au moment de l’enregistrement.</p></section><label className="vp-confirmation"><input type="checkbox" checked={accord} onChange={e => setAccord(e.target.checked)} /> Je confirme la période, les salariés, les valeurs et le traitement indiqué ci-dessus.</label></>}
      </div><footer className="vp-footer"><button type="button" disabled={occupe} onClick={onClose}>Fermer</button>{operation ? <><button type="button" disabled={occupe} onClick={() => { setPeriode([operation.p_debut || periode[0], operation.p_fin || periode[1]]); setRevision(n => n + 1) }}>Relire la période</button><button type="button" disabled={occupe} onClick={() => { if (window.confirm('Abandonner ne revient pas sur un lot déjà enregistré. Vérifiez la période avant de créer une nouvelle demande, sinon des doublons sont possibles. Continuer ?')) { try { sessionStorage.removeItem(cleStockage); setOperation(null); setErreur('') } catch { setErreur('Impossible de retirer la demande locale.') } } }}>Abandonner la demande</button><button type="button" disabled={occupe || operation.invalide} onClick={() => envoyer(operation)}>Relancer la même demande</button></> : <button type="button" disabled={!peutEnregistrer} onClick={() => envoyer(null)}>{occupe ? 'Enregistrement…' : 'Enregistrer les variables'}</button>}</footer>
    </section>
  </div>
}
