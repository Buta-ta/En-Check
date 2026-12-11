// src/pages/Signaux.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🛡️ ROUND 194 — LA PAGE DES SIGNAUX (R1-fin, LECTURE SEULE)
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUE CETTE PAGE RÉPARE.
//
//   L'audit avait relevé que `radar_signals` n'apparaît dans aucun fichier de
//   `src/` hors test : « le moteur d'anticipation est une bouteille à la mer.
//   Il tourne toutes les cinq minutes et personne ne lit jamais ce qu'il
//   produit. » Sept détecteurs produisent désormais des signaux ; sans cet
//   écran, ils ne serviraient à rien.
//
// ⚠️ LECTURE SEULE, ET CE N'EST PAS DE LA PARESSE.
//
//   Cette page n'écrit pas `feedback`, ne résout rien, ne déclenche aucun
//   détecteur. Trois raisons, dans l'ordre de gravité :
//
//     1. Un bouton « ignoré » sur un signal qu'on n'a pas compris apprend à
//        faire taire le Radar. La boucle d'apprentissage (`useful` / `noise`)
//        existe en base ; lui donner une interface AVANT que le budget
//        d'attention (D4) soit tranché reviendrait à régler un volume sonore
//        sur un appareil dont on ne sait pas encore à qui il parle.
//
//     2. Les détecteurs sont `SECURITY DEFINER` et révoqués pour
//        `authenticated`. Aucune action de cette page ne peut produire un
//        signal — c'est ce qui garantit qu'un écran ne devient pas un
//        générateur de bruit.
//
//     3. Un signal se constate. Il se corrige dans l'écran qui porte le fait
//        (pointage, bornes, paie). Cette page y renvoie : c'est le rôle de
//        `recommended_action`.
//
// ⚠️ ET QUAND IL N'Y A RIEN, LA PAGE NE DIT PAS « TOUT VA BIEN ».
//
//   Une liste vide peut vouloir dire deux choses très différentes : « les six
//   détecteurs n'ont rien trouvé » ou « la lecture a échoué ». Les confondre
//   serait la faute la plus coûteuse de cet écran — même règle que partout
//   ailleurs dans ce produit : dire son ignorance plutôt que la masquer.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, Bell, Info, RefreshCw, ShieldCheck } from 'lucide-react'
import {
  FAMILLES, HORIZONS, SEVERITES,
  budgetAttention, lireSignaux, preuveLisible, resumer,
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
            Ce que les détecteurs ont remarqué et qui n’a pas encore été vu.
            Cette page constate ; elle ne corrige pas.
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

                <div className="sgx-pied">
                  <span className="sgx-date">Détecté le {formatDate(s.detected_at)}</span>
                  {action?.label && action?.payload?.route && (
                    <Link className="sgx-action" to={action.payload.route}>{action.label}</Link>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
