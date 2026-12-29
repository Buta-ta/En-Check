import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check, CheckSquare, FileText, Info, Pencil, ShieldCheck, X } from 'lucide-react'
import './ConflitPaie.css'

export default function ConflitPaie({ client, employee, enterpriseId, periodStart, periodEnd, row, previewRows, requestId, buildPayslipData, calculerRectificationHistorique }) {
  const [ouvert, setOuvert] = useState(false)
  const [lecture, setLecture] = useState({ statut: 'chargement' })
  const [choix, setChoix] = useState(null)
  const [selection, setSelection] = useState(null)
  const [motif, setMotif] = useState('')
  const [confirmation, setConfirmation] = useState(false)
  const [message, setMessage] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [requeteIncertaine, setRequeteIncertaine] = useState(false)
  const titreId = useId()
  const groupeId = useId()
  const declencheur = useRef(null)
  const dialogue = useRef(null)
  const verrou = useRef(false)
  const sequence = useRef(0)

  const relire = useCallback(async () => {
    const numero = ++sequence.current
    setLecture({ statut: 'chargement' })
    try {
      const { data, error } = await client.rpc('encheck_paie_conflits_lire_v1', {
        p_enterprise: enterpriseId, p_employee: employee.id, p_debut: periodStart, p_fin: periodEnd,
      })
      if (error || !data || data.enterprise_id !== enterpriseId || data.employee_id !== employee.id ||
          data.debut !== periodStart || data.fin !== periodEnd || !Array.isArray(data.protections) || !Array.isArray(data.decisions) || !Array.isArray(data.rectifications)) throw error || new Error('Réponse incomplète')
      if (numero === sequence.current) setLecture({ statut: 'lu', ...data })
    } catch {
      if (numero === sequence.current) setLecture({ statut: 'erreur' })
    }
  }, [client, employee.id, enterpriseId, periodStart, periodEnd])
  useEffect(() => {
    if (!ouvert) return undefined
    relire()
    return () => { sequence.current += 1 }
  }, [ouvert, relire])
  const fermer = useCallback(() => { if (!envoi) { setOuvert(false); setChoix(null); setSelection(null); setMotif(''); setConfirmation(false); setMessage('') } }, [envoi])
  useEffect(() => {
    if (!ouvert) return undefined
    const touche = e => { if (e.key === 'Escape') { e.preventDefault(); fermer() } }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [ouvert, fermer])
  useEffect(() => {
    if (!ouvert) return undefined
    dialogue.current?.focus()
    return () => declencheur.current?.focus()
  }, [ouvert])
  const piegerFocus = event => {
    if (event.key !== 'Tab') return
    const elements = [...dialogue.current.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), summary, [href]')]
    if (!elements.length) { event.preventDefault(); return }
    const premier = elements[0]; const dernier = elements[elements.length - 1]
    if (event.shiftKey && (document.activeElement === premier || document.activeElement === dialogue.current)) { event.preventDefault(); dernier.focus() }
    else if (!event.shiftKey && document.activeElement === dernier) { event.preventDefault(); premier.focus() }
  }
  const choisir = async (mode, protection = null) => {
    if (verrou.current) return
    setMotif(''); setConfirmation(false); setMessage('')
    if (mode !== 'rectifier') { setChoix({ mode, protection, requestId, row }); return }
    verrou.current = true; setEnvoi(true)
    try {
      const rowHistorique = await calculerRectificationHistorique(protection, employee.id)
      if (!rowHistorique || rowHistorique.employee?.id !== employee.id || rowHistorique.impot_a_verifier || rowHistorique.taxation?.impot_a_verifier) throw new Error('Contrôle fiscal ou identité à vérifier avant rectification.')
      setChoix({ mode, protection, requestId, row, rowHistorique })
    } catch (error) {
      setMessage(error?.message || 'Recalcul historique impossible. Aucun brouillon créé.')
    } finally { verrou.current = false; setEnvoi(false) }
  }
  const confirmer = async () => {
    if (verrou.current || !choix?.protection || !confirmation || motif.trim().length < 5 || requeteIncertaine) return
    if (choix.mode === 'rectifier' && (choix.row !== row || choix.requestId !== requestId || !previewRows?.includes(row) || typeof buildPayslipData !== 'function' || !choix.rowHistorique || choix.rowHistorique?.impot_a_verifier || choix.rowHistorique?.taxation?.impot_a_verifier)) {
      setMessage('L’aperçu ou son contrôle fiscal a changé. Fermez et recalculez avant de corriger.')
      return
    }
    verrou.current = true; setEnvoi(true)
    try {
      const rectifier = choix.mode === 'rectifier'
      const ecarter = choix.mode === 'ecarter'
      const { data, error } = await client.rpc(rectifier ? 'encheck_paie_conflit_rectifier_v1' : ecarter ? 'encheck_paie_conflit_ecarter_v1' : 'encheck_paie_conflit_conserver_v1', {
        p_enterprise: enterpriseId, p_employee: employee.id, p_debut: periodStart, p_fin: periodEnd,
        ...(ecarter ? { p_protection_observee: choix.protection } : { p_protection_id: choix.protection.protection_id, p_bulletin_observe: choix.protection.bulletin }),
        ...(rectifier ? { p_photographie: buildPayslipData(choix.rowHistorique) } : {}),
        p_motif: motif.trim(), p_request_id: crypto.randomUUID(), p_confirme: true,
      })
      if (error || data?.enregistre !== true || (rectifier ? data?.statut !== 'brouillon' || data?.original_id !== choix.protection.bulletin.id : data?.decision !== choix.mode)) throw error || new Error('Réponse non confirmée')
      setChoix(null); setMotif(''); setConfirmation(false)
      setMessage(rectifier ? 'Brouillon de travail lié créé. L’original reste inchangé ; aucun nouveau bulletin n’est remis ou payé. Les autres conflits restent à examiner.' : ecarter ? 'Écartement enregistré pour cet élément. Aucun historique n’a été supprimé ; les protections restent actives ; l’établissement nécessite une vérification serveur de tous les conflits.' : 'Conservation enregistrée. Aucun bulletin supplémentaire n’a été établi, aucun historique n’a été supprimé et les autres conflits restent à examiner.')
      window.dispatchEvent(new Event('encheck:planning-protection-change'))
      await relire()
    } catch {
      setRequeteIncertaine(true)
      setMessage('Enregistrement non confirmé. Une réponse perdue peut masquer une écriture : relisez les décisions avant de recommencer.')
      await relire()
    } finally { verrou.current = false; setEnvoi(false) }
  }
  const finaliser = async () => {
    const brouillon = choix?.brouillon
    if (verrou.current || !brouillon || !confirmation || requeteIncertaine) return
    verrou.current = true; setEnvoi(true)
    try {
      const { data, error } = await client.rpc('encheck_paie_rectification_finaliser_v1', {
        p_enterprise: enterpriseId, p_rectification: brouillon.id, p_confirme: true,
      })
      if (error || data?.etabli !== true || data?.original_id !== brouillon.original_id || !data?.id) throw error || new Error('Réponse non confirmée')
      setChoix(null); setConfirmation(false)
      setMessage('Bulletin rectificatif établi et lié à l’original. Il n’a été ni remis au salarié ni payé.')
      window.dispatchEvent(new Event('encheck:planning-protection-change'))
      await relire()
    } catch (error) {
      setRequeteIncertaine(true)
      const raison = ['Un autre conflit', 'Bulletin original', 'Verrou Planning', 'contrôle fiscal', 'Un autre bulletin', 'Un autre brouillon', 'Prise en charge employeur', 'Place historique inactive', 'Contrôle fiscal serveur', 'Rémunération historique', 'Mode de rémunération historique']
        .find(debut => typeof error?.message === 'string' && error.message.includes(debut))
      setMessage(`${raison ? `${error.message} ` : ''}Finalisation non confirmée. Vérifiez les brouillons et bulletins avant de recommencer.`)
      await relire()
    } finally { verrou.current = false; setEnvoi(false) }
  }
  const remettre = async () => {
    const brouillon = choix?.brouillon
    if (verrou.current || !brouillon || !confirmation || requeteIncertaine) return
    verrou.current = true; setEnvoi(true)
    try {
      const { data, error } = await client.rpc('encheck_paie_rectification_remettre_v1', {
        p_enterprise: enterpriseId, p_rectification: brouillon.id, p_confirme: true,
      })
      if (error || data?.remis !== true || data?.payslip_id !== brouillon.payslip_id || data?.original_id !== brouillon.original_id) throw error || new Error('Réponse non confirmée')
      setChoix(null); setConfirmation(false)
      setMessage('Bulletin rectificatif remis au salarié. Le paiement n’a pas été effectué.')
      window.dispatchEvent(new Event('encheck:planning-protection-change'))
      await relire()
    } catch (error) {
      setRequeteIncertaine(true)
      const raison = ['Un autre conflit', 'Bulletin original', 'Verrou Planning', 'Contrôle fiscal', 'Un autre bulletin', 'Un autre brouillon', 'Bulletin rectificatif'].find(debut => typeof error?.message === 'string' && error.message.includes(debut))
      setMessage(`${raison ? `${error.message} ` : ''}Remise non confirmée. Relisez le statut avant de recommencer.`)
      await relire()
    } finally { verrou.current = false; setEnvoi(false) }
  }
  const nom = [employee.first_name, employee.last_name].filter(Boolean).join(' ') || 'Salarié'
  const initiales = [employee.first_name, employee.last_name].filter(Boolean).map(part => part[0]).join('').toUpperCase() || '–'
  const date = valeur => valeur ? new Date(`${String(valeur).slice(0, 10)}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : '—'
  const montant = (valeur, devise) => valeur === null || valeur === undefined || valeur === '' ? '—' : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(Number(valeur))} ${devise || ''}`.trim()
  const conserverPossible = p => {
    const b = p.bulletin
    return p.source_type === 'bulletin' && b && b.status === 'sent' && b.sent_at && b.is_deleted === false && b.est_vivant === true && p.period_start === periodStart && p.period_end === periodEnd && b.period_start === periodStart && b.period_end === periodEnd
  }
  const protections = lecture.statut === 'lu' ? lecture.protections : []
  const rectifierPossible = p => conserverPossible(p) && p.bulletin.is_rectification === false &&
    !lecture.rectifications?.some(r => r.original_id === p.bulletin.id) &&
    !protections.some(r => r.bulletin?.is_rectification === true && r.bulletin?.original_payslip_id === p.bulletin.id) && previewRows?.includes(row) && typeof buildPayslipData === 'function' && typeof calculerRectificationHistorique === 'function' && !envoi
  const ecarterPossible = p => (p.source_type === 'archive' && p.archive) || (p.source_type === 'bulletin' && p.bulletin && p.bulletin.est_vivant === false && p.bulletin.is_rectification === false)
  const cible = predicat => {
    const eligibles = protections.filter(predicat)
    return selection !== null ? eligibles.find(p => p.protection_id === selection) : protections.length === 1 && eligibles.length === 1 ? eligibles[0] : null
  }
  const source = choix?.protection?.bulletin || choix?.protection?.archive || choix?.brouillon
  return <>
    <button ref={declencheur} type="button" className="pw-settings-button cp-conflit-bouton" onClick={() => setOuvert(true)}><AlertTriangle size={14} /> Examiner le conflit</button>
    {ouvert && createPortal(<div className="cp-conflit-voile" onClick={fermer}>
      <section className={`cp-conflit-fenetre ${choix ? 'cp-conflit-fenetre-detail' : ''}`} ref={dialogue} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titreId} onKeyDown={piegerFocus} onClick={e => e.stopPropagation()}>
        <header className="cp-conflit-entete"><div className="cp-conflit-titre"><span className="cp-conflit-titre-icone">{choix?.mode === 'ecarter' ? <FileText size={24} /> : <AlertTriangle size={23} />}</span><div><h2 id={titreId}>{choix?.mode === 'conserver' ? 'Conserver le bulletin existant' : choix?.mode === 'rectifier' ? 'Corriger ce bulletin' : choix?.mode === 'remettre' ? 'Remettre la rectification' : choix?.mode === 'finaliser' ? 'Finaliser la rectification' : choix?.mode === 'ecarter' ? 'Écarter un élément après vérification' : 'Résoudre le conflit de paie'}</h2>{choix?.mode === 'ecarter' && <p>Vérifiez cet élément avant d’enregistrer votre décision.</p>}</div></div><button type="button" aria-label="Fermer" disabled={envoi} onClick={fermer}><X size={20} /></button></header>
        <div className="cp-conflit-corps">
          {message && <p className="cp-information" role="status">{message}</p>}
          {lecture.statut === 'chargement' && <p role="status">Lecture du registre des protections…</p>}
          {lecture.statut === 'erreur' && <p role="alert">Le registre des conflits est inaccessible. Aucune décision n’est possible. <button type="button" onClick={relire}>Relire</button></p>}
          {lecture.statut === 'lu' && !choix && <>
            <div className="cp-identite"><span className="cp-avatar">{initiales}</span><div><strong>{nom}</strong><span>Période : du {date(periodStart)} au {date(periodEnd)}</span></div></div>
            {protections.length === 0 ? <p>Aucune protection retournée. Relisez les protections avant de poursuivre.</p> : <>
              {protections.length > 1 && <p className="cp-instruction">Sélectionnez l’élément concerné avant de choisir une action.</p>}
              <div className="cp-cartes">{protections.map(protection => {
                const b = protection.bulletin
                const a = protection.archive
                const element = b || a
                const titre = b?.is_rectification ? 'Rectification' : b ? 'Bulletin' : a ? 'Archive' : protection.source_type === 'etablissement' ? 'Bulletin établi' : 'Élément historique'
                return <label className={`cp-carte ${selection === protection.protection_id ? 'cp-carte-selectionnee' : ''}`} key={protection.protection_id}>
                  <span className="cp-carte-entete"><FileText size={23} /><strong>{titre}</strong><span className="cp-badge">{a ? 'Archive' : b?.is_rectification ? 'Révision' : b ? 'Bulletin' : 'À vérifier'}</span><input type="radio" name={groupeId} checked={selection === protection.protection_id} onChange={() => setSelection(protection.protection_id)} aria-label={`Sélectionner ${titre} ${protection.source_id}`} /></span>
                  <span className="cp-reference">{element?.slip_number || protection.source_id}</span>
                  <span>Période : {date(protection.period_start)} – {date(protection.period_end)}</span>
                  {b && <><span>Statut : {b.status || 'inconnu'}</span><span>Montant brut : {montant(b.gross_salary, b.currency)}</span><span>Net à payer : {montant(b.net_salary, b.currency)}</span></>}
                  {a && <><span>Archive du bulletin {a.payslip_id}</span><span>Motif : {a.motif}</span><span>Montant brut : {montant(a.gross_salary, a.currency)}</span><span>Net à payer : {montant(a.net_salary, a.currency)}</span></>}
                  {!element && <span>Détail indisponible : aucune décision possible.</span>}
                  {b?.original_payslip_id && <span>Bulletin d’origine : {b.original_payslip_id}</span>}
                </label>
              })}</div>
              <div className="cp-conflit-actions"><h3>Actions disponibles <Info size={16} /></h3>
                <button type="button" className="cp-action cp-action-primaire" disabled={!cible(conserverPossible)} onClick={() => choisir('conserver', cible(conserverPossible))}><CheckSquare size={20} /> Conserver ce bulletin</button>
                <button type="button" className="cp-action" disabled={!cible(rectifierPossible)} onClick={() => choisir('rectifier', cible(rectifierPossible))}><Pencil size={20} /> Corriger ce bulletin</button>
                <button type="button" className="cp-action cp-action-pointille" disabled={!cible(ecarterPossible)} onClick={() => choisir('ecarter', cible(ecarterPossible))}><FileText size={20} /> Écarter cet élément</button>
                {!cible(conserverPossible) && !cible(ecarterPossible) && <p>Sélectionnez un élément éligible. Un établissement ou un détail indisponible ne peut pas être écarté ici.</p>}
              </div>
            </>}
            {lecture.rectifications.length > 0 && <div className="cp-brouillons"><h3>Brouillons de rectification</h3>{lecture.rectifications.map(brouillon => <div className="cp-detail-identite" key={brouillon.id}><FileText size={24} /><div><strong>{brouillon.statut === 'remis' ? 'Bulletin rectificatif remis' : brouillon.statut === 'etabli' ? 'Bulletin rectificatif établi · non remis' : 'Brouillon de travail · non remis'}</strong><span>Original : {brouillon.original_id}</span><span>Période : {date(brouillon.period_start)} – {date(brouillon.period_end)}</span><span>Brut : {montant(brouillon.gross_salary, brouillon.currency)} · Net : {montant(brouillon.net_salary, brouillon.currency)}</span><span>Motif : {brouillon.motif}</span><span>Auteur : {brouillon.auteur_id} · {brouillon.cree_le}</span>{brouillon.statut === 'remis' ? <span>Bulletin : {brouillon.payslip_id} · Remis : {brouillon.remis_le}</span> : brouillon.statut === 'etabli' ? <><span>Bulletin : {brouillon.payslip_id}</span><button type="button" className="cp-secondaire" onClick={() => { setChoix({mode:'remettre', brouillon}); setConfirmation(false); setMessage('') }}>Remettre au salarié</button></> : <button type="button" className="cp-secondaire" onClick={() => { setChoix({mode:'finaliser', brouillon}); setConfirmation(false); setMessage('') }}>Finaliser ce brouillon</button>}</div></div>)}<p>Un brouillon n’est ni finalisé ni remis. Un bulletin établi n’est pas envoyé automatiquement.</p></div>}
            <p className="cp-information"><Info size={19} /> Aucun historique n’est supprimé. L’établissement exige une vérification serveur de tous les conflits.</p>
            <details className="cp-historique"><summary>Décisions tracées ({lecture.decisions.length})</summary>
              {lecture.decisions.length ? <ul>{lecture.decisions.map(d => <li key={d.id}>Source {d.source_id} · protection {d.protection_id} · {d.decision} · {d.motif} · auteur {d.auteur_id} · {d.cree_le}</li>)}</ul> : <p>Aucune décision enregistrée pour cette période.</p>}
            </details>
            {requeteIncertaine && <><p role="alert">Une demande précédente n’a pas été confirmée. Vérifiez les décisions et les brouillons enregistrés avant de recommencer.</p><button type="button" className="cp-secondaire" onClick={() => { setRequeteIncertaine(false); setMessage('') }}>J’ai relu les décisions</button></>}
          </>}
          {lecture.statut === 'lu' && choix && <>
            <div className="cp-detail-identite"><FileText size={28} /><div><strong>{nom}</strong><span>{source?.slip_number || choix.protection?.source_id || source?.original_id}</span><span>Période : du {date(choix.protection?.period_start || choix.brouillon?.period_start)} au {date(choix.protection?.period_end || choix.brouillon?.period_end)}</span>{source?.status && <span>État : {source.status}</span>}{source?.payslip_id && <span>Archive du bulletin {source.payslip_id} · {source.motif}</span>}</div></div>
            {(choix.mode === 'conserver' || choix.mode === 'rectifier' || choix.mode === 'finaliser' || choix.mode === 'remettre') && <div className="cp-montants"><span>Salaire brut <strong>{montant(source?.gross_salary, source?.currency)}</strong></span><span>Cotisations <strong>{montant(source?.employee_contributions, source?.currency)}</strong></span><span>Net à payer <strong>{montant(source?.net_salary, source?.currency)}</strong></span><span>Heures <strong>{source?.worked_hours ?? '—'}</strong></span></div>}
            {choix.mode === 'rectifier' && <div className="cp-montants"><strong>Aperçu corrigé · rémunération du bulletin original</strong><span>Les autres données du recalcul restent à vérifier pour la période.</span><span>Salaire brut <strong>{montant(choix.rowHistorique?.grossSalary, buildPayslipData?.(choix.rowHistorique)?.currency)}</strong></span><span>Net à payer <strong>{montant(choix.rowHistorique?.netSalary, buildPayslipData?.(choix.rowHistorique)?.currency)}</strong></span></div>}
            {choix.mode === 'rectifier' && choix.rowHistorique?.elementsPaieHistoriqueNonEtabli && <p className="cp-avertissement" role="alert">Ce bulletin ancien ne contient pas la photographie des primes et retenues. Le recalcul utilise les données actuellement accessibles : comparez-les au bulletin original avant de poursuivre.</p>}
            <div className={`cp-avertissement ${choix.mode === 'ecarter' ? 'cp-avertissement-doux' : ''}`}><Info size={21} /><div><strong>{choix.mode === 'conserver' ? 'Attention : aucun second bulletin ne sera établi.' : choix.mode === 'rectifier' ? 'Un brouillon lié sera créé.' : choix.mode === 'remettre' ? 'La rectification sera accessible au salarié.' : choix.mode === 'finaliser' ? 'Un bulletin rectificatif lié sera établi.' : 'L’élément reste dans l’historique.'}</strong><p>{choix.mode === 'conserver' ? 'Cette décision ne modifie pas le document et ne débloque pas un nouvel établissement.' : choix.mode === 'rectifier' ? 'L’original reste inchangé. Le brouillon de travail est conservé séparément ; il ne constitue pas un bulletin finalisé, remis ou payé.' : choix.mode === 'remettre' ? 'Le serveur revérifie la fiche et les protections. La remise ne déclenche pas de paiement.' : choix.mode === 'finaliser' ? 'Le serveur revérifie l’original, les autres conflits et les contrôles. Le bulletin établi ne sera ni remis ni payé.' : 'La décision est tracée, mais les protections restent actives ; l’établissement nécessite une vérification serveur de tous les conflits.'}</p></div></div>
            {(choix.mode === 'finaliser' || choix.mode === 'remettre') && <p><strong>Motif : </strong>{choix.brouillon.motif}</p>}
            {choix.mode !== 'finaliser' && choix.mode !== 'remettre' && <label className="cp-motif">{choix.mode === 'ecarter' ? 'Vérification et motif obligatoire' : choix.mode === 'rectifier' ? 'Motif de la rectification' : 'Source ou motif de vérification'} <textarea value={motif} maxLength={500} placeholder="Expliquez brièvement votre décision…" onChange={e => { setMotif(e.target.value); setConfirmation(false) }} /><small>{motif.length} / 500</small></label>}
            <label className="cp-confirmation"><input type="checkbox" checked={confirmation} onChange={e => setConfirmation(e.target.checked)} /> {choix.mode === 'ecarter' ? 'J’ai vérifié l’identité et la période de cet élément précis.' : choix.mode === 'rectifier' ? 'J’ai vérifié le bulletin original et l’aperçu corrigé de cette période.' : choix.mode === 'remettre' ? 'J’ai vérifié le bulletin rectificatif et confirme sa remise au salarié.' : choix.mode === 'finaliser' ? 'J’ai vérifié le brouillon, son original et sa période ; je confirme son établissement.' : 'J’ai vérifié le bulletin et sa période.'}</label>
            <div className="cp-trace"><ShieldCheck size={27} /><span><strong>La décision sera tracée.</strong><br />Les autres conflits restent à examiner.</span></div>
            <div className="cp-pied-actions"><button type="button" className="cp-secondaire" disabled={envoi} onClick={() => setChoix(null)}>Retour (Annuler)</button>
              <button type="button" className="cp-primaire" disabled={envoi || !confirmation || (!['finaliser', 'remettre'].includes(choix.mode) && motif.trim().length < 5) || requeteIncertaine} onClick={choix.mode === 'remettre' ? remettre : choix.mode === 'finaliser' ? finaliser : confirmer}>{envoi ? 'Enregistrement…' : choix.mode === 'conserver' ? 'Confirmer la conservation' : choix.mode === 'rectifier' ? 'Créer le brouillon lié' : choix.mode === 'remettre' ? 'Confirmer la remise' : choix.mode === 'finaliser' ? 'Confirmer la finalisation' : 'Confirmer l’écartement'} <Check size={18} /></button></div>
          </>}
        </div>
        {!choix && <footer className="cp-pied"><button type="button" className="cp-secondaire" onClick={fermer}>Fermer</button><span>Aucun document ne sera supprimé <Info size={15} /></span></footer>}
      </section>
    </div>, document.body)}
  </>
}
