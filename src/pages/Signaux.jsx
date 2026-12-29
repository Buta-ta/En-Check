// src/pages/Signaux.jsx
// File de travail Radar : lecture via RPC authentifiée, état personnel
// (lu/reporté), résolution métier réservée aux administrateurs et résumé
// des livraisons vers les canaux de l'administrateur courant. Les détecteurs
// ne sont jamais appelés depuis le navigateur.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, Bell, Check, CheckCircle2, Clock3, Info, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react'
import EmployeeProfilePhoto from '../components/EmployeeProfilePhoto'
import {
  FAMILLES, HORIZONS, SEVERITES,
  budgetAttention, lireSignaux, marquerSignalLu, reporterSignal, reactiverSignal, resoudreSignal, preuveLisible, resumer,
} from '../services/signauxService'
import './Signaux.css'

const formatDate = (v) => {
  if (!v) return '—'
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

const ICONES = {
  critical: AlertTriangle,
  warning: Bell,
  info: Info,
}

/*  ⚠️ L'ENTREPRISE ACTIVE SE LIT COMME PARTOUT AILLEURS DANS CE PRODUIT :
    `admin` en stockage local, `selectedEnterprise` d'abord (le super-admin peut
    en changer), `enterprise_id` ensuite. Inventer un hook dédié aurait créé
    une deuxième façon de répondre à la même question — et deux réponses
    divergentes le jour où l'une change. */
const entrepriseActive = () => {
  try {
    const brut = localStorage.getItem('admin')
    if (!brut) return null
    const a = JSON.parse(brut)
    return a?.selectedEnterprise?.id || a?.enterprise_id || null
  } catch {
    return null
  }
}

export default function Signaux() {
  const navigate = useNavigate()
  const [entrepriseId, setEntrepriseId] = useState(null)
  const [roleAdmin, setRoleAdmin] = useState('')
  const [signalEnAction, setSignalEnAction] = useState(null)
  const [erreurAction, setErreurAction] = useState('')
  const [etat, setEtat] = useState({ chargement: true, ok: false, signaux: [], motif: null })
  const [famille, setFamille] = useState('')
  const [severite, setSeverite] = useState('')

  useEffect(() => {
    const id = entrepriseActive()
    if (!id) {
      navigate('/login')
      return
    }
    setEntrepriseId(id)
    try { setRoleAdmin(JSON.parse(localStorage.getItem('admin') || '{}')?.role || '') } catch { setRoleAdmin('') }
  }, [navigate])

  const charger = useCallback(async () => {
    if (!entrepriseId) return
    setEtat((e) => ({ ...e, chargement: true }))
    const r = await lireSignaux({
      entrepriseId,
      famille: famille || null,
      severite: severite || null,
    })
    setEtat({ chargement: false, ok: r.ok, signaux: r.signaux, motif: r.motif })
  }, [entrepriseId, famille, severite])

  useEffect(() => { charger() }, [charger])

  const agirSurSignal = async (signal, action) => {
    if (signalEnAction) return
    setSignalEnAction(signal.id); setErreurAction('')
    try {
      let result
      if (action === 'read') result = await marquerSignalLu(signal.id)
      else if (action === 'snooze-1d') result = await reporterSignal(signal.id, new Date(Date.now() + 86400000).toISOString())
      else if (action === 'snooze-7d') result = await reporterSignal(signal.id, new Date(Date.now() + 7 * 86400000).toISOString())
      else if (action === 'unsnooze') result = await reactiverSignal(signal.id)
      else if (action === 'resolve') {
        if (!['admin','super_admin'].includes(roleAdmin) || !window.confirm('Résoudre ce signal pour l’entreprise ? Cette action sera visible aux autres administrateurs.')) return
        result = await resoudreSignal(signal.id)
      }
      if (result?.error) throw result.error
      await charger()
    } catch (error) {
      setErreurAction(error?.message || 'L’action sur le signal a échoué.')
    } finally { setSignalEnAction(null) }
  }

  const resume = useMemo(() => resumer(etat.signaux), [etat.signaux])
  const budget = budgetAttention()

  return (
    <div className="sgx-page">
      <header className="sgx-entete">
        <div>
          <h1 className="sgx-titre">
            <ShieldCheck size={20} aria-hidden="true" /> Signaux
          </h1>
          <p className="sgx-sous-titre">
            Les signaux ouverts, leur preuve et leur suivi. Corrigez le fait dans la page métier liée ; la résolution clôt le signal pour l’entreprise.
          </p>
        </div>
        <button type="button" className="sgx-recharger" onClick={charger} disabled={etat.chargement}>
          <RefreshCw size={14} aria-hidden="true" className={etat.chargement ? 'sgx-tourne' : ''} />
          Actualiser
        </button>
      </header>

      {/*  ⚠️ LE BUDGET D'ATTENTION EST AFFICHÉ COMME PROVISOIRE.
           L'audit exige que D4 soit tranchée AVANT les détecteurs. Elle ne
           l'est pas. Masquer ce fait dans l'écran reviendrait à présenter une
           décision non prise comme un acquis. */}
      {erreurAction && <div className="sgx-erreur sgx-erreur-action" role="alert"><AlertTriangle size={15} aria-hidden="true"/><span>{erreurAction}</span></div>}

      <div className="sgx-budget" role="note">
        <strong>Budget d’attention : {budget.parMois} alertes par mois — provisoire.</strong>
        <span>{budget.motif}</span>
      </div>

      {!etat.chargement && etat.ok && (
        <div className="sgx-resume">
          <span><strong>{resume.total}</strong> signal(aux) ouvert(s)</span>
          {resume.critiques > 0 && <span className="sgx-pastille sgx-critique">{resume.critiques} critique(s)</span>}
          {resume.avertissements > 0 && <span className="sgx-pastille sgx-avertissement">{resume.avertissements} à surveiller</span>}
          {resume.informations > 0 && <span className="sgx-pastille sgx-info">{resume.informations} information(s)</span>}
        </div>
      )}

      <div className="sgx-filtres">
        <label>
          Famille
          <select value={famille} onChange={(e) => setFamille(e.target.value)}>
            <option value="">Toutes</option>
            {FAMILLES.map((f) => <option key={f.code} value={f.code}>{f.label}</option>)}
          </select>
        </label>
        <label>
          Gravité
          <select value={severite} onChange={(e) => setSeverite(e.target.value)}>
            <option value="">Toutes</option>
            {SEVERITES.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
          </select>
        </label>
      </div>

      {etat.chargement && <p className="sgx-vide">Lecture des signaux…</p>}

      {/*  ⚠️ ERREUR DE LECTURE ≠ AUCUN SIGNAL. On le dit explicitement. */}
      {!etat.chargement && !etat.ok && (
        <div className="sgx-erreur" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <div>
            <strong>Les signaux n’ont pas pu être lus.</strong>
            <p>{etat.motif}</p>
          </div>
        </div>
      )}

      {!etat.chargement && etat.ok && etat.signaux.length === 0 && (
        <div className="sgx-vide">
          {/*  ⚠️ La formulation est choisie : « n'ont rien signalé » plutôt que
               « tout va bien ». Le produit ne certifie pas l'absence de
               problème ; il constate que ses détecteurs sont muets. */}
          <p><strong>Aucun signal ouvert.</strong></p>
          <p>
            Les détecteurs n’ont rien signalé pour cette entreprise.
            Cela ne certifie pas que tout va bien : ils ne regardent que ce
            qu’ils savent mesurer, et le détecteur de site muet n’existe pas
            faute de rattachement des pointages à un lieu.
          </p>
        </div>
      )}

      {!etat.chargement && etat.ok && etat.signaux.length > 0 && (
        <ul className="sgx-liste">
          {etat.signaux.map((s) => {
            const Icone = ICONES[s.severity] || Info
            const preuve = preuveLisible(s)
            const action = s.recommended_action || null
            const actionRoute = action?.payload?.route || action?.payload?.path || null
            const citationIsUrl = /^https?:\/\//i.test(s.legal_reference || '')
            return (
              <li key={s.id} className={`sgx-signal sgx-${s.severity}`}>
                <div className="sgx-signal-entete">
                  <Icone size={16} aria-hidden="true" />
                  <h2>{s.title}</h2>
                  <span className="sgx-horizon">
                    {(HORIZONS.find((h) => h.code === s.horizon) || {}).label || s.horizon}
                  </span>
                </div>
                {s.detail && <p className="sgx-detail">{s.detail}</p>}

                {s.target_type === 'employee' && (
                  <section className="sgx-personnes" aria-label="Personne concernée">
                    <strong>Personne concernée</strong>
                    {s.personne_concernee ? (
                      <div className="sgx-personne">
                        <EmployeeProfilePhoto employee={s.personne_concernee} className="sgx-avatar" />
                        <span>{[s.personne_concernee.first_name, s.personne_concernee.last_name].filter(Boolean).join(' ') || 'Nom non renseigné'}</span>
                      </div>
                    ) : (
                      <p role="status">{s.personne_status === 'unavailable'
                        ? 'La fiche de la personne concernée n’est pas accessible pour le moment.'
                        : 'La fiche de la personne concernée n’a pas été trouvée dans cette entreprise.'}</p>
                    )}
                  </section>
                )}

                {/*  ⚠️ LA PREUVE EST TOUJOURS VISIBLE, PAS DANS UN MENU.
                     « Toute alerte montre sa preuve » est une règle du chantier
                     R2, pas une option d'affichage. */}
                {preuve.lignes.length > 0 && (
                  <ul className="sgx-preuve">
                    {preuve.lignes.map((l, i) => <li key={i}>{l}</li>)}
                  </ul>
                )}

                {preuve.limite && (
                  <p className="sgx-limite">
                    <strong>Limite de la preuve :</strong> {preuve.limite}
                  </p>
                )}

                {s.legal_reference ? (
                  <p className="sgx-citation">
                    <strong>Référence de droit :</strong>{' '}
                    {citationIsUrl
                      ? <a href={s.legal_reference} target="_blank" rel="noreferrer">{s.legal_reference}</a>
                      : s.legal_reference}
                    {s.legal_effective_date && <span> · applicable depuis le {s.legal_effective_date}</span>}
                    {s.legal_rule_version && <span> · version {s.legal_rule_version}</span>}
                  </p>
                ) : s.jurisdiction_code ? (
                  <p className="sgx-citation sgx-citation-absente">
                    <strong>Aucun article validé n’est associé à ce signal.</strong>{' '}
                    Il ne faut pas l’interpréter comme une conclusion juridique.
                  </p>
                ) : null}

                <div className="sgx-pied">
                  <span className="sgx-date">Détecté le {formatDate(s.detected_at)}</span>
                  {action?.label && actionRoute && <Link className="sgx-action" to={actionRoute}>{action.label}</Link>}
                </div>
                <div className="sgx-meta">
                  {s.jurisdiction_code && <span>Pays de règle : {s.jurisdiction_code}{s.legal_rule_version ? ` · version ${s.legal_rule_version}` : ''}</span>}
                  {s.source_status && s.source_status !== 'complete' && <span className="sgx-source-warning">Source {s.source_status} — vérifiez les données avant toute conclusion.</span>}
                  {s.read_at && <span>Lu le {formatDate(s.read_at)}</span>}
                  {s.snoozed_until && new Date(s.snoozed_until).getTime() > Date.now() && <span>Reporté jusqu’au {formatDate(s.snoozed_until)}</span>}
                  {Array.isArray(s.delivery_status) && s.delivery_status.length > 0 && <span className="sgx-delivery">Livraison : {s.delivery_status.map((d) => `${d.channel === 'email' ? 'e-mail' : 'push'} ${d.status}`).join(' · ')}</span>}
                </div>
                <div className="sgx-actions" aria-label={`Actions pour ${s.title}`}>
                  {!s.read_at && <button type="button" disabled={signalEnAction === s.id} onClick={() => agirSurSignal(s, 'read')}><Check size={13} aria-hidden="true"/>Marquer comme lu</button>}
                  {s.snoozed_until && new Date(s.snoozed_until).getTime() > Date.now()
                    ? <button type="button" disabled={signalEnAction === s.id} onClick={() => agirSurSignal(s, 'unsnooze')}><RotateCcw size={13} aria-hidden="true"/>Réactiver</button>
                    : <><button type="button" disabled={signalEnAction === s.id} onClick={() => agirSurSignal(s, 'snooze-1d')}><Clock3 size={13} aria-hidden="true"/>Reporter 1 jour</button><button type="button" disabled={signalEnAction === s.id} onClick={() => agirSurSignal(s, 'snooze-7d')}><Clock3 size={13} aria-hidden="true"/>Reporter 7 jours</button></>}
                  {['admin','super_admin'].includes(roleAdmin) && <button type="button" className="sgx-resoudre" disabled={signalEnAction === s.id} onClick={() => agirSurSignal(s, 'resolve')}><CheckCircle2 size={13} aria-hidden="true"/>Résoudre pour l’entreprise</button>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
