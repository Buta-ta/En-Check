import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { lirePagesCnss } from '../lib/lecturePagesCnss'
import { montantsEgauxCnss, sommeDecimaleCnss } from '../lib/decimalCnss'
import { qualifierGainsConnusCnss } from '../lib/ventilationCnss'
import { gainsConfirmesCnss } from '../lib/validationCnssLecture'

const classesDuBulletin = (bulletin, assiste, historique, entrepriseId) => {
  const gagne = bulletin && gainsConfirmesCnss({ bulletin, validations: historique, enterpriseId: entrepriseId, employeeId: bulletin.employee_id, debut: bulletin.period_start, fin: bulletin.period_end })
  const gains = gagne?.etat === 'confirme' ? gagne.gains : Array.isArray(bulletin?.details?.earnings) ? bulletin.details.earnings : []
  return (assiste && gagne?.etat !== 'confirme' ? qualifierGainsConnusCnss(gains, 'BJ') : gains).map(g => ({ rubrique: g?.cnss_rubrique || '', periodes: Array.isArray(g?.cnss_periodes_rappel) ? g.cnss_periodes_rappel.map(p => ({ debut: p?.debut || '', fin: p?.fin || '' })) : [] }))
}
const titres = { rectification: 'Quel bulletin rectifié faut-il utiliser ?', profil: 'Quel était le type de paie sur cette période ?', jours: 'Combien de jours faut-il déclarer ?', heures: 'Combien d’heures faut-il déclarer ?', gains: 'Vérifiez les gains du bulletin' }
const natures = { rectification: 'Rectification choisie', profil: 'Type de paie', jours: 'Jours déclarables', heures: 'Heures déclarables', gains: 'Classement des gains' }

// Cette saisie enregistre une décision humaine sans modifier les bulletins et
// ne débloque pas l'export : les validations doivent encore être raccordées à
// une sélection et une photographie serveur vérifiées.
export default function ValidationsCnss({ entrepriseId, debut, fin, salaries, bulletins, onHistoriqueChange, onOperationStart = null, selection = null, onContinuer = null }) {
  const [bulletinId, setBulletinId] = useState('')
  const [nature, setNature] = useState('rectification')
  const [valeur, setValeur] = useState('')
  const [typeConfirme, setTypeConfirme] = useState('')
  const [classes, setClasses] = useState([])
  const [source, setSource] = useState('')
  const [confirme, setConfirme] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [message, setMessage] = useState('')
  const [historique, setHistorique] = useState(null)
  const [revision, setRevision] = useState(0)
  const [relectureRequise, setRelectureRequise] = useState(false)
  const [regularisationConfirmee, setRegularisationConfirmee] = useState(null)
  const envoiEnCours = useRef(false)
  const noms = useMemo(() => new Map(salaries.map(s => [s.id, [s.first_name, s.last_name].filter(Boolean).join(' ') || s.id])), [salaries])
  const candidats = useMemo(() => bulletins.filter(b => b.enterprise_id === entrepriseId && b.is_deleted === false &&
    b.status === 'sent' && b.sent_at && b.period_start >= debut && b.period_end <= fin && noms.has(b.employee_id) &&
    (!selection || b.employee_id === selection.employeeId) && (nature !== 'rectification' || b.is_rectification === true)), [bulletins, debut, fin, entrepriseId, nature, noms, selection])
  const choisi = candidats.find(b => b.id === bulletinId)
  const natureQuantite = ['jours', 'heures'].includes(nature)
  const valeurBulletin = nature === 'jours' ? choisi?.worked_days : choisi?.worked_hours
  const typeBulletin = choisi?.details?.profile?.salary_type
  const typeConnu = ['monthly', 'hourly', 'daily'].includes(typeBulletin)
  // Une donnée absente ou différente est une régularisation, pas une simple
  // confirmation de la quantité du bulletin. Ne jamais modifier ce dernier.
  const regularisation = natureQuantite && choisi && valeur.trim() !== '' &&
    (valeurBulletin == null || !montantsEgauxCnss(valeur, valeurBulletin))
  const signatureRegularisation = regularisation ? JSON.stringify([choisi.id, nature, valeur, valeurBulletin, source]) : null
  const regularisationValide = !regularisation || regularisationConfirmee === signatureRegularisation
  const bulletinsParId = useMemo(() => new Map(bulletins.map(b => [b.id, b])), [bulletins])
  const historiqueAffiche = historique && (selection ? historique.filter(v => v.employee_id === selection.employeeId) : historique)

  useEffect(() => {
    let annule = false
    const terminer = onOperationStart?.() || (() => {})
    setHistorique(null)
    lirePagesCnss(() => supabase.from('cnss_validations_tracees')
      .select('id, enterprise_id, employee_id, bulletin_id, original_id, periode_debut, periode_fin, nature, numero_ordre, valeur, valeur_texte, valeur_gains, confirmation_employeur, source, auteur_id, cree_le, bulletin_version, bulletin_brut, bulletin_jours, bulletin_heures, bulletin_gains, bulletin_type, bulletin_remise')
      .eq('enterprise_id', entrepriseId).gte('periode_debut', debut).lte('periode_fin', fin))
      .then(lignes => { if (!annule) { setHistorique(lignes); onHistoriqueChange?.({ entrepriseId, debut, fin, lignes }) } })
      .catch(() => { if (!annule) { setHistorique(null); onHistoriqueChange?.({ entrepriseId, debut, fin, lignes: null }) } })
      .finally(terminer)
    return () => { annule = true; terminer() }
  }, [entrepriseId, debut, fin, revision, onHistoriqueChange, onOperationStart])

  useEffect(() => {
    if (!selection) return
    const { employeeId, nature: natureDemandee } = selection
    const eligibles = bulletins.filter(b => b.employee_id === employeeId && b.enterprise_id === entrepriseId && b.is_deleted === false &&
      b.status === 'sent' && b.sent_at && b.period_start >= debut && b.period_end <= fin &&
      (natureDemandee !== 'rectification' || b.is_rectification === true))
    const cible = eligibles.find(b => b.id === selection.bulletinId) || (eligibles.length === 1 ? eligibles[0] : null)
    setNature(natureDemandee)
    setSource(''); setValeur(''); setTypeConfirme('')
    setBulletinId(cible?.id || '')
    setConfirme(false)
    setRegularisationConfirmee(null)
    setClasses(classesDuBulletin(cible, selection.mode === 'assiste', null, entrepriseId))
    setMessage(eligibles.length === 0 ? 'Aucun bulletin remis compatible pour ce salarié : vérifiez la paie et la période.' : eligibles.length > 1 && !cible ? 'Plusieurs bulletins sont possibles : choisissez explicitement le bulletin concerné.' : '')
  }, [selection, bulletins, entrepriseId, debut, fin])

  useEffect(() => {
    if (!Array.isArray(historique) || !selection || selection.nature !== 'gains') return
    const eligibles = bulletins.filter(x => x.employee_id === selection.employeeId && x.enterprise_id === entrepriseId && x.is_deleted === false && x.status === 'sent' && x.sent_at && x.period_start >= debut && x.period_end <= fin)
    const b = eligibles.find(x => x.id === selection.bulletinId) || (eligibles.length === 1 ? eligibles[0] : null)
    if (b) setClasses(classesDuBulletin(b, selection.mode === 'assiste', historique, entrepriseId))
  }, [historique, selection, bulletins, entrepriseId, debut, fin])

  async function enregistrer(event) {
    event.preventDefault()
    if (!choisi || !confirme || source.trim().length < 5 || source.trim().length > 500 || envoiEnCours.current || !Array.isArray(historique) || relectureRequise || !regularisationValide) return
    const quantite = ['jours', 'heures'].includes(nature) ? sommeDecimaleCnss([valeur]) : null
    if (['jours', 'heures'].includes(nature) && (valeur.trim() === '' || quantite === null || quantite < 0 || quantite > 1000)) {
      setMessage('Indiquez une quantité valide entre 0 et 1000.')
      return
    }
    if (nature === 'gains' && (!Array.isArray(choisi.details?.earnings) || !choisi.details.earnings.length || classes.length !== choisi.details.earnings.length || classes.some(c => !c.rubrique || (c.rubrique === 'rappel' && (!c.periodes?.length || c.periodes.some(p => !p.debut || !p.fin || p.debut > p.fin)))))) {
      setMessage('Choisissez une rubrique pour chaque gain et précisez les périodes des rappels.')
      return
    }
    if (nature === 'profil' && !['monthly', 'hourly', 'daily'].includes(typeConfirme)) {
      setMessage('Choisissez le type de paie vérifié.')
      return
    }
    const terminer = onOperationStart?.() || (() => {})
    envoiEnCours.current = true
    // Dès l'envoi, les anciennes validations ne doivent plus alimenter un
    // brouillon pendant que la nouvelle décision est en cours d'enregistrement.
    onHistoriqueChange?.({ entrepriseId, debut, fin, lignes: null })
    setHistorique(null)
    setRegularisationConfirmee(null)
    setEnvoi(true); setMessage('')
    try {
      const { data, error } = await supabase.rpc('encheck_cnss_enregistrer_validation', {
        p_entreprise: entrepriseId, p_bulletin: choisi.id, p_nature: nature, p_valeur: quantite,
        p_valeur_texte: nature === 'profil' ? typeConfirme : null,
        p_source: source.trim(), p_version_attendue: choisi.version ?? null,
        p_brut_attendu: choisi.gross_salary ?? null, p_jours_attendus: choisi.worked_days ?? null,
        p_heures_attendues: choisi.worked_hours ?? null, p_gains_attendus: choisi.details?.earnings ?? null,
        p_type_attendu: choisi.details?.profile?.salary_type ?? null, p_remise_attendue: choisi.sent_at,
        p_confirmation_employeur: nature === 'gains' || Boolean(regularisation),
        p_gains_classes: nature === 'gains' ? classes : null,
      })
      if (error || !data) throw error || new Error('Enregistrement non confirmé')
      onHistoriqueChange?.({ entrepriseId, debut, fin, lignes: null })
      setSource(''); setValeur(''); setTypeConfirme(''); setClasses(classesDuBulletin(choisi, selection?.mode === 'assiste', historique, entrepriseId)); setBulletinId(selection ? choisi.id : ''); setConfirme(false); setRevision(r => r + 1)
      setMessage('Validation enregistrée. La déclaration certifiée reste bloquée ; le brouillon devient disponible quand toutes les informations nécessaires sont vérifiées.')
    } catch {
      // Une réponse perdue peut suivre une écriture réussie ; ne pas inviter à
      // réessayer à l'aveugle, afin de ne pas multiplier les événements.
      onHistoriqueChange?.({ entrepriseId, debut, fin, lignes: null })
      setHistorique(null); setConfirme(false); setRelectureRequise(true)
      setMessage('Enregistrement non confirmé. Relisez l’historique avant toute nouvelle tentative ; une opération encore en cours peut apparaître plus tard.')
      setRevision(r => r + 1)
    } finally { envoiEnCours.current = false; setEnvoi(false); terminer() }
  }

  return <section id="decl-validations" className="decl-carte" aria-label="Validations CNSS tracées">
    <h2>{selection?.mode === 'assiste' ? 'Préparation assistée' : 'Vérification détaillée'}</h2>
    <p className="decl-note">Vérifiez cette information et indiquez sa source. Votre confirmation est conservée sans modifier le bulletin.</p>
    {selection && <div className="decl-validation-contexte">
      <div className="decl-etapes-cnss"><span>Salarié</span><span>Vérifications</span><span>Résumé</span></div>
      <div className="decl-identite-cnss"><strong>{noms.get(selection.employeeId) || 'Salarié'}</strong><span>{salaries.find(s => s.id === selection.employeeId)?.matricule || 'Matricule non renseigné'}</span></div>
      {choisi && <div className="decl-bulletin-cnss"><strong>Bulletin utilisé</strong><span>{choisi.slip_number || choisi.id}{choisi.is_rectification ? ' · Rectification' : ''}</span>{choisi.is_rectification && <small>Remplace {bulletinsParId.get(choisi.original_payslip_id)?.slip_number || 'le bulletin d’origine'}</small>}</div>}
      <h3>{titres[nature]}</h3>
    </div>}
    <form onSubmit={enregistrer}>
      <div className="decl-champs">
        <label className={selection?.mode === 'assiste' ? 'decl-selection-assistee' : undefined}>Élément à vérifier
          <select value={nature} onChange={e => { setNature(e.target.value); setBulletinId(''); setConfirme(false); setRegularisationConfirmee(null) }}>
            <option value="rectification">Rectification applicable</option>
            <option value="jours">Jours du bulletin</option>
            <option value="heures">Heures du bulletin</option>
            <option value="profil">Type de paie historique</option>
            <option value="gains">Rubriques CNSS des gains historiques</option>
          </select>
        </label>
        <label>Bulletin remis
          <select value={bulletinId} onChange={e => { const id = e.target.value; setBulletinId(id); setSource(''); setValeur(''); setTypeConfirme(''); setConfirme(false); setRegularisationConfirmee(null); const b = candidats.find(x => x.id === id); setClasses(classesDuBulletin(b, selection?.mode === 'assiste', historique, entrepriseId)) }} required>
            <option value="">Choisir un bulletin</option>
            {candidats.map(b => <option key={b.id} value={b.id}>{noms.get(b.employee_id)} — {b.slip_number || b.id} — {b.period_start} au {b.period_end}{b.is_rectification ? ' (rectification)' : ''}</option>)}
          </select>
        </label>
        {['jours', 'heures'].includes(nature) && <label>Valeur vérifiée
          <input type="number" min="0" max="1000" step="any" value={valeur} onChange={e => { setValeur(e.target.value); setConfirme(false); setRegularisationConfirmee(null) }} required />
        </label>}
        {nature === 'profil' && <label>Type de paie vérifié pour la période
          <select value={typeConfirme} onChange={e => { setTypeConfirme(e.target.value); setConfirme(false) }} required>
            <option value="">Choisir le type</option>
            <option value="monthly">Mensuel</option>
            <option value="hourly">Horaire</option>
            <option value="daily">Journalier</option>
          </select>
        </label>}
        <label>Source de la vérification
          <input type="text" minLength="5" maxLength="500" value={source} onChange={e => { setSource(e.target.value); setConfirme(false); setRegularisationConfirmee(null) }} placeholder="Ex. registre signé du mois" required />
        </label>
      </div>
      {nature === 'gains' && choisi && <div className="decl-gains-cnss">
        <p>Vérifiez la rubrique de chaque gain. Le bulletin et ses montants ne seront pas modifiés.{selection?.mode === 'assiste' && ' Certaines rubriques peuvent être proposées selon leur origine connue ; elles restent à confirmer.'}</p>
        {(Array.isArray(choisi.details?.earnings) ? choisi.details.earnings : []).map((g, i) => <div className="decl-gain-cnss" key={i}>
          <label>{g?.label || g?.code || `Gain ${i + 1}`} — {g?.amount ?? 'montant absent'}
            <select value={classes[i]?.rubrique || ''} onChange={e => { const rubrique = e.target.value; setClasses(cs => cs.map((c, n) => n === i ? { ...c, rubrique, periodes: rubrique === 'rappel' && !c.periodes.length ? [{ debut: '', fin: '' }] : c.periodes } : c)); setConfirme(false) }}>
              <option value="">À vérifier</option><option value="brut">Salaire brut</option><option value="rappel">Rappel</option><option value="retraite">Départ à la retraite</option><option value="licenciement">Licenciement</option><option value="autres">Autres primes et indemnités</option>
            </select>
          </label>
          {classes[i]?.rubrique === 'rappel' && <div>{classes[i].periodes.map((plage, j) => <div key={j}>
            <label>Début du rappel <input type="date" value={plage.debut} onChange={e => { const valeur = e.target.value; setClasses(cs => cs.map((c, n) => n === i ? { ...c, periodes: c.periodes.map((p, k) => k === j ? { ...p, debut: valeur } : p) } : c)); setConfirme(false) }} /></label>
            <label>Fin du rappel <input type="date" value={plage.fin} onChange={e => { const valeur = e.target.value; setClasses(cs => cs.map((c, n) => n === i ? { ...c, periodes: c.periodes.map((p, k) => k === j ? { ...p, fin: valeur } : p) } : c)); setConfirme(false) }} /></label>
            {classes[i].periodes.length > 1 && <button type="button" onClick={() => { setClasses(cs => cs.map((c, n) => n === i ? { ...c, periodes: c.periodes.filter((_, k) => k !== j) } : c)); setConfirme(false) }}>Retirer cette période</button>}
          </div>)}<button type="button" onClick={() => { setClasses(cs => cs.map((c, n) => n === i ? { ...c, periodes: [...c.periodes, { debut: '', fin: '' }] } : c)); setConfirme(false) }}>Ajouter une période</button></div>}
        </div>)}
      </div>}
      {choisi && Array.isArray(choisi.details?.earnings) && <details>
        <summary>Voir les gains conservés dans ce bulletin</summary>
        <ul>{choisi.details.earnings.map((gain, index) => <li key={`${index}-${gain?.code || 'gain'}`}>
          {gain?.label || gain?.code || `Gain ${index + 1}`} — {gain?.amount ?? 'montant absent'} — {gain?.cnss_rubrique ? `rubrique CNSS : ${gain.cnss_rubrique}` : 'rubrique CNSS non renseignée'}
        </li>)}</ul>
        <p>Les anciennes rubriques manquantes ne sont pas modifiées ici. Le classement d’une prime dans la paie ne modifie pas un bulletin déjà remis.</p>
      </details>}
      {natureQuantite && choisi && <p>Valeur du bulletin : {valeurBulletin == null ? 'absente' : String(valeurBulletin)} {nature}.{' '}
        {valeurBulletin != null && String(valeurBulletin).trim() !== '' && Number.isFinite(Number(valeurBulletin)) && Number(valeurBulletin) >= 0 && Number(valeurBulletin) <= 1000 &&
          <button type="button" className="decl-btn" onClick={() => { setValeur(String(valeurBulletin)); setConfirme(false); setRegularisationConfirmee(null) }}>Reprendre cette valeur</button>}
        {Number(valeurBulletin) === 0 && valeurBulletin != null && ' Vérifiez que ce zéro est réel avant de confirmer.'}
      </p>}
      {natureQuantite && choisi?.details?.sources?.encheck && (() => {
        const brut = nature === 'jours' ? choisi.details.sources.encheck.workedDays : choisi.details.sources.encheck.totalWorkedMinutes
        const n = brut == null || String(brut).trim() === '' ? NaN : Number(brut)
        if (!Number.isFinite(n) || n < 0 || n > (nature === 'jours' ? 1000 : 60000)) return null
        const proposition = nature === 'jours' ? n : n / 60
        return <p>Donnée conservée au calcul de paie : {nature === 'jours' ? `${n} jours` : `${n} minutes`}. Cette donnée ne prouve pas à elle seule la quantité déclarable.{' '}
          <button type="button" className="decl-btn" onClick={() => { setValeur(String(proposition)); setConfirme(false); setRegularisationConfirmee(null) }}>Reprendre pour vérification</button>
        </p>
      })()}
      {nature === 'profil' && choisi && <p>Type indiqué sur le bulletin : {typeConnu ? ({ monthly: 'mensuel', hourly: 'horaire', daily: 'journalier' })[typeBulletin] : 'absent ou inconnu'}.{' '}
        {typeConnu && <button type="button" className="decl-btn" onClick={() => { setTypeConfirme(typeBulletin); setConfirme(false) }}>Reprendre ce type</button>}
      </p>}
      {regularisation && <div role="alert">
        <p>La valeur saisie diffère du bulletin ou complète une valeur absente. Elle sera tracée comme régularisation, sans modifier le bulletin.</p>
        <label><input type="checkbox" checked={regularisationValide} onChange={e => setRegularisationConfirmee(e.target.checked ? signatureRegularisation : null)} /> Je confirme que l’employeur a validé cette régularisation et que sa source est indiquée.</label>
      </div>}
      <label><input type="checkbox" checked={confirme} onChange={e => setConfirme(e.target.checked)} /> {nature === 'gains' ? 'Je confirme que l’employeur a validé ce classement et sa source.' : 'Je confirme avoir vérifié cette information et sa source.'}</label>
      <div><button className="decl-btn" type="submit" disabled={!choisi || !confirme || envoi || historique === null || relectureRequise || !regularisationValide}>{envoi ? 'Enregistrement…' : 'Enregistrer la validation'}</button></div>
      {message && <p role="status">{message}</p>}
      {selection && onContinuer && message.startsWith('Validation enregistrée') && <button type="button" className="decl-btn decl-btn-primaire" onClick={onContinuer}>Continuer les vérifications</button>}
    </form>
    <details className="decl-historique-cnss"><summary>Historique des vérifications{historiqueAffiche ? ` · ${historiqueAffiche.length} événement(s)` : ''}</summary>
    {historique === null ? <p>Historique indisponible ou non chargé. <button type="button" onClick={() => setRevision(r => r + 1)} disabled={envoi}>Relire l’historique</button></p> : historiqueAffiche.length === 0 ? <p>Aucune validation enregistrée pour cette période.</p> :
      <ul className="decl-historique-liste">{historiqueAffiche.map(v => {
        const b = bulletinsParId.get(v.bulletin_id)
        const date = v.cree_le && Number.isFinite(Date.parse(v.cree_le)) ? new Date(v.cree_le).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : 'Date indisponible'
        return <li key={v.id}><strong>{natures[v.nature] || 'Vérification'} · {date}</strong>
          <span>{b ? `${noms.get(b.employee_id) || 'Salarié'} — ${b.slip_number || 'Bulletin'}` : 'Bulletin indisponible'}{b?.is_rectification ? ' · Rectification' : ''}</span>
          <span>Source : {v.source || 'non renseignée'} · Auteur enregistré</span>
          {v.nature !== 'gains' && (v.valeur_texte != null || v.valeur != null) && <span>Valeur : {v.valeur_texte ?? v.valeur}</span>}
          {v.nature === 'gains' && Array.isArray(v.valeur_gains) && <details><summary>Voir les gains vérifiés</summary><ul>{v.valeur_gains.map((c, i) => <li key={i}>{v.bulletin_gains?.[i]?.label || v.bulletin_gains?.[i]?.code || `Gain ${i + 1}`} — {v.bulletin_gains?.[i]?.amount ?? 'montant absent'} — {c.rubrique}{c.rubrique === 'rappel' && Array.isArray(c.periodes) ? ` — ${c.periodes.map(p => `${p.debut} au ${p.fin}`).join(', ')}` : ''}</li>)}</ul></details>}
          <details><summary>Détail technique</summary>Identifiant auteur : {v.auteur_id || 'indisponible'}</details>
        </li>
      })}</ul>}
    </details>
    {relectureRequise && historique !== null && <label><input type="checkbox" onChange={e => { if (e.target.checked) setRelectureRequise(false) }} /> J’ai relu l’historique et vérifié si ma validation y figure avant de reprendre.</label>}
  </section>
}
