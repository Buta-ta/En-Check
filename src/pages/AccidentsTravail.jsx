// ═══════════════════════════════════════════════════════════════════════════
//  🩺 LES ACCIDENTS DU TRAVAIL — le registre et le compte à rebours
//
//  DÉCISION DU FONDATEUR (round 152) :
//    « En-Check doit gérer ces registres (paie, accidents du travail etc.) »
//
//  ⚠️ CE QUE CET ÉCRAN NE FAIT PAS
//
//    Il ne calcule AUCUN délai. Le délai, le déclencheur et les destinataires
//    viennent de la fiche du pays, via `registreAccidents`. L'écran affiche ce
//    que le module rend — y compris quand le module rend « je ne sais pas ».
//
//  ⚠️ LA RÈGLE QUI COMPTE, ET QUI EST BÉNINOISE AUTANT QU'UNIVERSEL
//
//    Le délai court à partir du moment où l'EMPLOYEUR APPREND l'accident, pas
//    du moment où il a eu lieu. Un salarié blessé le 20 et qui prévient le 24
//    laisse 48 h à compter du 24, pas du 20. Confondre les deux fait perdre
//    quatre jours de délai — ou en fait gagner à tort.
//
//    D'où DEUX champs de date à la saisie, et un avertissement quand le second
//    est vide. Le premier (`survenu_le`) est obligatoire en base ; le second
//    (`informe_le`) ne l'est pas, et son absence rend le délai incalculable —
//    ce que l'écran dit, au lieu de supposer « à l'heure ».
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  AlertTriangle, Check, Clock, FileWarning, Plus, RefreshCw,
  ShieldQuestion, X, Info, Building2, UserRound, Pencil,
} from 'lucide-react'

import CoqueAdmin from '../components/coque/CoqueAdmin'
import ModaleAccident from '../components/ModaleAccident'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { CHAMPS_MODULES_NAVIGATION_ADMIN } from '../constants/navigationAdminModules'
import { useTheme } from '../contexts/ThemeContext'
import { supabase } from '../lib/supabase'

import {
  construireRegistreAccidents,
  mentionsObligatoires,
  delaiLegalHeures,
  destinatairesPays,
  obligationAccident,
  etatAccident,
  ETAT_DECLARATION,
} from '../lib/registreAccidents'

import './AccidentsTravail.css'

const GRAVITES = [
  { cle: 'sans_arret', libelle: 'Sans arrêt de travail' },
  { cle: 'avec_arret', libelle: 'Avec arrêt de travail' },
  { cle: 'hospitalisation', libelle: 'Hospitalisation' },
  { cle: 'mortel', libelle: 'Mortel' },
  { cle: 'non_renseignee', libelle: 'Non renseignée' },
]

/**
 * Les deux clés de déclaration d'une fiche.
 *
 * ⚠️ On les DÉDUIT de la fiche au lieu de les écrire. Le jour où un pays
 *    déclarera trois destinataires, cet écran en affichera trois — la base,
 *    elle, n'a que deux colonnes et le dira (`indisponible` ci-dessous).
 */
const VERS_COLONNE = {
  inspection_travail: 'declaration_inspection_le',
  cnss: 'declaration_cnss_le',
}

/** « 3 h », « 2 j 4 h » — une durée lisible, jamais un nombre nu. */
function duree(heures) {
  if (heures === null || heures === undefined) return '—'
  const signe = heures < 0 ? '−' : ''
  const minutes = Math.round(Math.abs(heures) * 60)
  return `${signe}${String(Math.floor(minutes / 60)).padStart(2, '0')}h${String(minutes % 60).padStart(2, '0')}`
}

export default function AccidentsTravail({ enModale = false, entrepriseInitiale = null, salarieInitial = null, onClose = null }) {
  const navigate = useNavigate()
  const { darkMode, toggleTheme } = useTheme()

  const [context, setContext] = useState(null)
  const [erreurChargement, setErreurChargement] = useState(null)
  const [entrepriseId, setEntrepriseId] = useState(null)
  const [salaries, setSalaries] = useState([])

  const [accidents, setAccidents] = useState([])
  const [liensAbsences, setLiensAbsences] = useState(null)
  const [filtreSalarie, setFiltreSalarie] = useState(() => salarieInitial || new URLSearchParams(window.location.search).get('salarie') || '')
  const [chargement, setChargement] = useState(false)
  const [erreurRegistre, setErreurRegistre] = useState(false)
  const [donneesEntrepriseId, setDonneesEntrepriseId] = useState(null)
  const sequenceLecture = useRef(0)
  const [formulaireOuvert, setFormulaireOuvert] = useState(false)
  const [enregistrement, setEnregistrement] = useState(false)
  const [demarche, setDemarche] = useState(null)
  const [dateDemarche, setDateDemarche] = useState('')

  const [form, setForm] = useState({
    employee_id: '',
    survenu_le: '',
    informe_le: '',
    nature: '',
    circonstances: '',
    gravite: 'non_renseignee',
    arret_jours: '',
    temoins: '',
  })

  const entreprise = context?.enterprises.find(e => e.id === entrepriseId) || null
  const codePays = entreprise?.country_code || null

  // ── 1. L'administration, les entreprises, les salariés ──
  useEffect(() => {
    let annule = false
    ;(async () => {
      try {
        const admin = JSON.parse(localStorage.getItem('admin') || 'null')
        if (!admin) { navigate('/login'); return }

        const { data, error } = await supabase
          .from('enterprises')
          .select([
            'id', 'name', 'country_code', 'currency', 'logo_url',
            ...CHAMPS_MODULES_NAVIGATION_ADMIN,
          ].join(', '))
          .eq('is_active', true)
          .order('name')
        if (error) throw error

        const autorisees = new Set([admin.enterprise_id, ...(admin.entreprises || []).map(e => e.id)])
        const liste = admin.role === 'super_admin' ? data : data.filter(e => autorisees.has(e.id))
        if (!liste.length) throw new Error('Aucune entreprise accessible.')
        if (annule) return

        setContext({ admin, enterprises: liste })
        const preferee = entrepriseInitiale || new URLSearchParams(window.location.search).get('entreprise') || admin.selectedEnterprise?.id || admin.enterprise_id
        setEntrepriseId(courant =>
          liste.some(e => e.id === courant)
            ? courant
            : liste.find(e => e.id === preferee)?.id || liste[0].id)
      } catch (err) {
        if (!annule) setErreurChargement(err.message || 'Chargement impossible.')
      }
    })()
    return () => { annule = true }
  }, [navigate, entrepriseInitiale])

  // ── 2. Les données de l'entreprise ──
  const charger = useCallback(async () => {
    if (!entrepriseId) return
    const sequence = ++sequenceLecture.current
    setChargement(true)
    setErreurRegistre(false)
    setDonneesEntrepriseId(null)
    setLiensAbsences(null)
    try {
      const [sal, acc] = await Promise.all([
        supabase
          .from('employees')
          .select('id, first_name, last_name, matricule, is_active')
          .eq('enterprise_id', entrepriseId)
          .order('last_name'),
        supabase
          .from('work_accidents')
          .select('id, employee_id, survenu_le, informe_le, nature, circonstances, gravite, arret_jours, temoins, declaration_inspection_le, declaration_cnss_le, statut')
          .eq('enterprise_id', entrepriseId)
          .order('survenu_le', { ascending: false }),
      ])
      if (sequence !== sequenceLecture.current) return
      if (sal.error) throw sal.error
      if (acc.error) throw acc.error
      setSalaries(sal.data || [])
      setAccidents(acc.data || [])
      setDonneesEntrepriseId(entrepriseId)
      const liens = await supabase.from('accident_absence_liens')
        .select('accident_id, absences(id, start_date, end_date, status)')
        .eq('enterprise_id', entrepriseId)
      if (sequence === sequenceLecture.current) setLiensAbsences(liens.error ? null : (liens.data || []))
    } catch {
      if (sequence === sequenceLecture.current) {
        setDonneesEntrepriseId(null)
        setErreurRegistre(true)
        toast.error('Lecture du registre impossible. Réessayez.')
      }
    } finally {
      if (sequence === sequenceLecture.current) setChargement(false)
    }
  }, [entrepriseId])

  useEffect(() => { charger(); return () => { sequenceLecture.current += 1 } }, [charger])

  // ── 3. Le registre, construit par le module ──
  const registre = useMemo(() => {
    if (!codePays || donneesEntrepriseId !== entrepriseId) return null
    const nomParId = new Map(salaries.map(s => [
      s.id,
      `${s.last_name || ''} ${s.first_name || ''}`.trim() || s.matricule || s.id,
    ]))
    const enrichis = accidents.filter(a => !filtreSalarie || a.employee_id === filtreSalarie).map(a => ({
      ...a,
      salarie_nom: nomParId.get(a.employee_id) || a.employee_id,
      declarations: {
        inspection_travail: a.declaration_inspection_le || null,
        cnss: a.declaration_cnss_le || null,
      },
    }))
    return construireRegistreAccidents(enrichis, codePays, { maintenant: new Date().toISOString() })
  }, [accidents, salaries, codePays, filtreSalarie, donneesEntrepriseId, entrepriseId])

  const mentions = useMemo(() => (codePays ? mentionsObligatoires(codePays) : []), [codePays])
  const limite = codePays ? delaiLegalHeures(codePays) : null
  const destinataires = codePays ? destinatairesPays(codePays) : []
  const obligationExiste = codePays ? Boolean(obligationAccident(codePays)) : false

  // ── 4. L'aperçu du délai pendant la SAISIE ──
  //
  //  ⚠️ Calculé avec le vrai module, sur l'accident en cours de saisie. Un
  //     aperçu calculé autrement finirait par diverger du registre — et c'est
  //     l'aperçu que l'employeur croit.
  const apercu = useMemo(() => {
    if (!codePays || !form.informe_le) return null
    return etatAccident(
      {
        survenu_le: form.survenu_le || null,
        informe_le: form.informe_le,
        declarations: {},
      },
      codePays,
      new Date().toISOString(),
    )
  }, [codePays, form.survenu_le, form.informe_le])

  // ── 5. Enregistrer ──
  const enregistrer = async (e) => {
    e.preventDefault()
    if (!form.employee_id) { toast.error('Choisissez le salarié concerné.'); return }
    if (!form.survenu_le) { toast.error('La date de l\'accident est obligatoire.'); return }
    if (form.informe_le && new Date(form.informe_le) < new Date(form.survenu_le)) {
      //  ⚠️ La base refuse déjà (`work_accidents_informe_apres_check`). On le
      //     dit AVANT l'aller-retour réseau : une contrainte de base n'est pas
      //     un message d'erreur destiné à l'utilisateur.
      toast.error('L\'information de l\'employeur ne peut pas précéder l\'accident.')
      return
    }
    setEnregistrement(true)
    try {
      const { error } = await supabase.from('work_accidents').insert({
        enterprise_id: entrepriseId,
        employee_id: form.employee_id,
        survenu_le: new Date(form.survenu_le).toISOString(),
        informe_le: form.informe_le ? new Date(form.informe_le).toISOString() : null,
        nature: form.nature || 'non renseignée',
        circonstances: form.circonstances || null,
        gravite: form.gravite,
        arret_jours: form.arret_jours === '' ? null : Number(form.arret_jours),
        temoins: form.temoins || null,
        statut: 'ouvert',
        created_by: context?.admin?.id || null,
      })
      if (error) throw error

      toast.success('Accident enregistré.')
      setFormulaireOuvert(false)
      setForm({
        employee_id: '', survenu_le: '', informe_le: '',
        nature: '', circonstances: '', gravite: 'non_renseignee',
        arret_jours: '', temoins: '',
      })
      await charger()
    } catch (err) {
      toast.error(err.message || 'Enregistrement impossible.')
    } finally {
      setEnregistrement(false)
    }
  }

  // ── 6. Déclarer à un destinataire ──
  const declarer = async (accident, cle, dateReelle) => {
    const colonne = VERS_COLONNE[cle]
    if (!colonne) {
      toast.error(`La base ne sait pas encore enregistrer une déclaration « ${cle} ».`)
      return
    }
    const date = new Date(dateReelle)
    if (!dateReelle || Number.isNaN(date.getTime()) || date > new Date() || date < new Date(accident.survenu_le)) {
      toast.error('Indiquez une date réelle valide, après l’accident et sans date future.')
      return
    }
    try {
      const { error } = await supabase
        .from('work_accidents')
        .update({ [colonne]: date.toISOString() })
        .eq('id', accident.id)
      if (error) throw error
      toast.success('Démarche indiquée comme effectuée. Aucun envoi n’a été réalisé.')
      setDemarche(null)
      setDateDemarche('')
      await charger()
    } catch (err) {
      toast.error(err.message || 'Enregistrement impossible.')
    }
  }

  // ── Rendu ──
  const sectionsNav = context
    ? sectionsNavAdmin({
        admin: context.admin,
        moduleActif: (champ) => context.admin.role === 'super_admin' || Boolean(entreprise?.[champ]),
      })
    : []

  const contenu = (
      <main className="acc-page" data-theme={darkMode ? 'dark' : 'light'}>
        <header className="acc-entete">
          <div className="acc-actions">
            <button type="button" className="acc-btn" onClick={charger} disabled={chargement}>
              <RefreshCw size={15} className={chargement ? 'acc-tourne' : ''} /> Relire
            </button>
            <button
              type="button"
              className="acc-btn acc-btn-primaire"
              onClick={() => { if (salaries.some(s => s.id === filtreSalarie)) setForm(f => ({ ...f, employee_id: filtreSalarie })); setFormulaireOuvert(v => !v) }}
              disabled={!obligationExiste || chargement || donneesEntrepriseId !== entrepriseId}
            >
              <Plus size={15} /> Enregistrer un accident
            </button>
          </div>
        </header>

        {erreurChargement && (
          <div className="acc-bandeau acc-bandeau-rouge">
            <AlertTriangle size={16} /> {erreurChargement}
          </div>
        )}

        {/* ── Le pays n'a pas de règle : on le dit AVANT tout ── */}
        {codePays && !obligationExiste && (
          <section className="acc-carte acc-carte-refus">
            <h2><ShieldQuestion size={17} /> Ce pays ne déclare pas encore d'obligation</h2>
            <p>
              Aucune règle d'accident du travail n'est enregistrée pour « {codePays} ».
              Le registre peut être tenu, mais <strong>aucun délai n'est appliqué</strong> :
              recopier le délai d'un autre pays serait pire qu'un délai absent.
            </p>
          </section>
        )}

        {/* ── Le Congo : registre tenable, mais non jugé ── */}
        {registre && !registre.juge && accidents.length > 0 && (
          <section className="acc-carte acc-carte-refus">
            <h2><Info size={17} /> Registre tenu, aucun jugement de délai</h2>
            <p>
              Le pays ne déclare pas de délai : les {accidents.length} accident(s)
              ci-dessous sont enregistrés, et leur ponctualité n'est pas qualifiée.
            </p>
          </section>
        )}

        {/* ── Les avertissements du registre ── */}
        {registre?.avertissements.map((a, i) => (
          <section key={i} className={`acc-avert acc-avert-${a.gravite}`}>
            <strong>
              {a.gravite === 'retard'
                ? <><FileWarning size={16} /> Retard acquis</>
                : a.gravite === 'en_cours'
                  ? <><Clock size={16} /> Déclaration en cours</>
                  : <><ShieldQuestion size={16} /> Délai non calculable</>}
            </strong>
            <p>{a.texte}</p>
            <ul>
              {a.lignes.map((l, j) => (
                <li key={j}>
                  <strong>{l.salarie}</strong>
                  {l.motif && <> — {l.motif}</>}
                  {l.depassements?.map((d, k) => (
                    <span key={k}> · {d.destinataire} : +{d.depassement} h</span>
                  ))}
                  {l.restant?.map((r, k) => (
                    <span key={k}> · {r.destinataire} : {duree(r.heures_restantes)} restantes</span>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        ))}

        {/* ── Le formulaire ── */}
        {formulaireOuvert && obligationExiste && donneesEntrepriseId === entrepriseId && (
          <ModaleAccident titre="Enregistrer un accident du travail" idTitre="acc-nouveau-titre" entreprise={entreprise?.name} codePays={codePays} darkMode={darkMode} limite={limite} occupe={enregistrement} onClose={() => setFormulaireOuvert(false)}>
            <p className="acc-modal-intro">Renseignez les faits connus. L’enregistrement ne transmet aucune déclaration.</p>
            <form className="acc-form acc-modal-form" onSubmit={enregistrer}>
              <label className="acc-salarie">
                Salarié
                <select
                  value={form.employee_id}
                  onChange={e => setForm(f => ({ ...f, employee_id: e.target.value }))}
                  required
                >
                  <option value="">— choisir —</option>
                  {salaries.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.last_name} {s.first_name}{s.matricule ? ` (${s.matricule})` : ''}
                      {s.is_active === false ? ' — inactif' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="acc-survenue">
                Accident survenu le
                <input
                  type="datetime-local"
                  value={form.survenu_le}
                  onChange={e => setForm(f => ({ ...f, survenu_le: e.target.value }))}
                  required
                />
              </label>

              <label className="acc-champ-cle acc-information">
                Employeur informé le
                <input
                  type="datetime-local"
                  value={form.informe_le}
                  onChange={e => setForm(f => ({ ...f, informe_le: e.target.value }))}
                />
                <span className="acc-aide">
                  ⚠️ Point de départ du délai de {limite} h. Vide = délai non calculable,
                  et l'écran ne conclura pas « à l'heure ».
                </span>
              </label>

              {/* L'APERÇU DU DÉLAI, CALCULÉ PAR LE MÊME MODULE QUE LE REGISTRE.
                  ⚠️ Un aperçu calculé autrement finirait par diverger du
                     registre — et c'est l'aperçu que l'employeur croit. */}
              {apercu && (
                <div className="acc-apercu acc-pleine-largeur acc-delais">
                  {apercu.calculable ? (
                    <>
                      <Clock size={15} />
                      <div>
                        <strong>
                          Échéance : {new Date(apercu.echeance).toLocaleString('fr-FR')}
                        </strong>
                        <span className="acc-aide">
                          {apercu.destinataires.length} destinataire(s) à déclarer
                          {apercu.destinataires.length > 1 ? ' SIMULTANÉMENT' : ''} :
                          {' '}{apercu.destinataires.map(d => d.libelle).join(' · ')}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <ShieldQuestion size={15} />
                      <div>
                        <strong>Délai non calculable</strong>
                        <span className="acc-aide">{apercu.motif}</span>
                      </div>
                    </>
                  )}
                </div>
              )}

              <label className="acc-nature">
                Nature de l'accident
                <input
                  type="text"
                  value={form.nature}
                  onChange={e => setForm(f => ({ ...f, nature: e.target.value }))}
                  placeholder="chute, coupure, brûlure…"
                />
              </label>

              <label className="acc-gravite">
                Gravité
                <select
                  value={form.gravite}
                  onChange={e => setForm(f => ({ ...f, gravite: e.target.value }))}
                >
                  {GRAVITES.map(g => <option key={g.cle} value={g.cle}>{g.libelle}</option>)}
                </select>
              </label>

              <label className="acc-champ-arret">
                Arrêt (jours)
                <input
                  type="number"
                  min="0"
                  placeholder="0 si aucun arrêt"
                  value={form.arret_jours}
                  onChange={e => setForm(f => ({ ...f, arret_jours: e.target.value }))}
                />
              </label>

              <label className="acc-circonstances">
                Circonstances
                <textarea
                  rows={2}
                  value={form.circonstances}
                  onChange={e => setForm(f => ({ ...f, circonstances: e.target.value }))}
                  placeholder="Ce que le document doit rapporter : les faits, pas l'interprétation."
                />
              </label>

              <label className="acc-temoins">
                Témoins
                <input
                  type="text"
                  placeholder="Nom, rôle, contact (facultatif)…"
                  value={form.temoins}
                  onChange={e => setForm(f => ({ ...f, temoins: e.target.value }))}
                />
              </label>

              <div className="acc-form-actions">
                <button type="button" className="acc-btn" onClick={() => setFormulaireOuvert(false)}>
                  <X size={15} /> Annuler
                </button>
                <button type="submit" className="acc-btn acc-btn-primaire" disabled={enregistrement}>
                  <Check size={15} /> Enregistrer
                </button>
              </div>
            </form>
          </ModaleAccident>
        )}

        {demarche && donneesEntrepriseId === entrepriseId && (
          <ModaleAccident titre="Renseigner une démarche" idTitre="demarche-titre" entreprise={entreprise?.name} codePays={codePays} darkMode={darkMode} compacte onClose={() => setDemarche(null)}>
            <div className="acc-modal-identite"><div className="acc-avatar"><UserRound size={34} /></div><div><strong>{(() => { const personne = salaries.find(s => s.id === demarche.accident?.employee_id); return personne ? `${personne.first_name} ${personne.last_name}` : 'Salarié concerné' })()}</strong><span>Accident survenu le {new Date(demarche.accident.survenu_le).toLocaleString('fr-FR')}</span><span>Statut : <b className="acc-modal-statut">À renseigner</b></span></div></div>
            <div className="acc-modal-destinataire-titre">Destinataire de la démarche</div><div className="acc-modal-destinataire"><Building2 size={30} /><strong>{demarche.libelle}</strong></div>
            <form className="acc-form acc-modal-form" onSubmit={e => { e.preventDefault(); declarer(demarche.accident, demarche.cle, dateDemarche) }}>
              <label className="acc-pleine-largeur">Date et heure réelles de la démarche <input type="datetime-local" required value={dateDemarche} onChange={e => setDateDemarche(e.target.value)} /></label>
              <p className="acc-modal-information acc-pleine-largeur"><Info size={19} /><span><strong>En-Check ne transmet aucune déclaration automatiquement.</strong><br />Renseignez uniquement une démarche réellement effectuée.</span></p>
              <div className="acc-form-actions"><button type="button" className="acc-btn" onClick={() => setDemarche(null)}>Annuler</button><button type="submit" className="acc-btn acc-btn-primaire"><Pencil size={17} /> Enregistrer la démarche</button></div>
            </form>
          </ModaleAccident>
        )}

        {filtreSalarie && <section className="acc-filtre"><span>Personne : <strong>{salaries.find(s => s.id === filtreSalarie) ? `${salaries.find(s => s.id === filtreSalarie).first_name} ${salaries.find(s => s.id === filtreSalarie).last_name}` : 'non accessible'}</strong></span><button type="button" className="acc-btn" onClick={() => setFiltreSalarie('')}>Voir tous les accidents</button></section>}

        {/* ── Le registre ── */}
        <section className="acc-carte">
          <h2>
            Registre
            {registre && (
              <span className="acc-dim">
                {registre.totaux.accidents} accident(s)
                {registre.totaux.en_retard > 0 && ` · ${registre.totaux.en_retard} en retard`}
                {registre.totaux.non_calcules > 0 && ` · ${registre.totaux.non_calcules} non calculable(s)`}
              </span>
            )}
          </h2>

          {erreurRegistre ? <p className="acc-note" role="alert">Lecture du registre impossible. Relisez avant de conclure qu’il est vide.</p> : !registre ? <p className="acc-note">Chargement du registre…</p> : registre.lignes.length === 0 ? (
            <div className="acc-vide"><SceneRegistreVide /><h3>Votre registre est prêt</h3><p>{filtreSalarie ? 'Aucun accident enregistré pour cette personne.' : 'Aucun accident enregistré pour le moment.'}</p><p>Enregistrez un accident si nécessaire pour en assurer le suivi.</p></div>
          ) : (
            <div className="acc-liste">
              {registre.lignes.map(l => (
                <article key={l.id} className="acc-item">
                  <div className="acc-item-tete">
                    <strong>{l.salarie}</strong>
                    <span className="acc-item-date">
                      accident {l.survenu_le ? new Date(l.survenu_le).toLocaleString('fr-FR') : 'sans date'}
                    </span>
                    <PastilleEtat etat={l.etat} />
                  </div>

                  <div className="acc-item-corps">
                    <span>{l.nature}</span>
                    <span className="acc-sep">·</span>
                    <span>{GRAVITES.find(g => g.cle === l.gravite)?.libelle || l.gravite}</span>
                    {l.informe_le && (
                      <>
                        <span className="acc-sep">·</span>
                        <span>informé le {new Date(l.informe_le).toLocaleString('fr-FR')}</span>
                      </>
                    )}
                  </div>

                  {l.etat.calculable === false ? (
                    <p className="acc-motif">
                      <ShieldQuestion size={13} /> {l.etat.motif}
                    </p>
                  ) : (
                    <div className="acc-destinataires">
                      {l.etat.destinataires.map(d => (
                        <div key={d.cle} className={`acc-dest acc-dest-${d.etat.toLowerCase()}`}>
                          <div>
                            <strong>{d.libelle}</strong>
                            {d.simultane && <span className="acc-simultane">simultané</span>}
                          </div>
                          <div className="acc-dest-etat">
                            {d.etat === ETAT_DECLARATION.FAITE && (
                              <>
                                <Check size={13} /> déclaré
                                {d.heures !== null && d.heures !== undefined && (
                                  <> en {duree(d.heures)}</>
                                )}
                              </>
                            )}
                            {d.etat === ETAT_DECLARATION.A_FAIRE && (
                              <>
                                <Clock size={13} /> {duree(d.heures_restantes)} restantes
                                <button
                                  type="button"
                                  className="acc-btn-mini"
                                  onClick={() => { setDateDemarche(''); setDemarche({ accident: accidents.find(a => a.id === l.id), cle: d.cle, libelle: d.libelle }) }}
                                >
                                  Renseigner la démarche
                                </button>
                              </>
                            )}
                            {d.etat === ETAT_DECLARATION.EN_RETARD && (
                              <>
                                <FileWarning size={13} /> hors délai
                                {d.heures !== null && <> ({duree(d.heures)} écoulées)</>}
                                <button
                                  type="button"
                                  className="acc-btn-mini"
                                  onClick={() => { setDateDemarche(''); setDemarche({ accident: accidents.find(a => a.id === l.id), cle: d.cle, libelle: d.libelle }) }}
                                >
                                  Renseigner la démarche
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {(l.gravite === 'avec_arret' || l.gravite === 'hospitalisation' || Number(accidents.find(a => a.id === l.id)?.arret_jours) > 0 || liensAbsences?.some(x => x.accident_id === l.id)) && <div className="acc-arret">
                    <strong>Arrêt de travail</strong>
                    {liensAbsences === null ? <p>Liens avec Absences indisponibles ou en cours de lecture.</p> : liensAbsences.filter(x => x.accident_id === l.id).length === 0 ? <p>Aucune absence liée.</p> : <ul>{liensAbsences.filter(x => x.accident_id === l.id).map(x => <li key={x.absences?.id}>{x.absences ? `Du ${x.absences.start_date.split('-').reverse().join('/')} au ${x.absences.end_date.split('-').reverse().join('/')} · ${x.absences.status || 'statut non renseigné'}` : 'Absence inaccessible'}</li>)}</ul>}
                    {liensAbsences?.some(x => x.accident_id === l.id) && <button type="button" className="acc-btn" onClick={() => navigate('/absences')}>Voir dans Absences</button>}
                    {liensAbsences !== null && <button type="button" className="acc-btn" onClick={() => navigate('/absences', { state: { accidentId: l.id } })}>{liensAbsences.some(x => x.accident_id === l.id) ? 'Ajouter une prolongation dans Absences' : 'Enregistrer un arrêt dans Absences'}</button>}
                    <small>Dates et motif à vérifier. Aucun arrêt n’est créé automatiquement.</small>
                  </div>}
                  {l.etat.en_retard === true && (
                    <p className="acc-motif acc-motif-retard">
                      <FileWarning size={13} /> Le retard est <strong>acquis</strong> : il ne se
                      corrige pas, il se documente.
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        {/* ── Ce que le document doit porter ── */}
        {mentions.length > 0 && (
          <section className="acc-carte acc-carte-discrete">
            <h2><Info size={17} /> Ce que le document doit porter</h2>
            <ul className="acc-mentions">
              {mentions.map((m, i) => (
                <li key={i}>
                  <span className={`acc-pastille acc-pastille-${m.niveau === 'LOI' ? 'loi' : 'pratique'}`}>
                    {m.niveau}
                  </span>
                  {m.texte}
                </li>
              ))}
            </ul>
            <p className="acc-note">
              <Info size={14} /> Le délai et les destinataires affichés viennent de la fiche
              du pays, jamais de cet écran. {destinataires.length} destinataire(s) déclaré(s)
              {destinataires.length > 1 && ' — la loi les nomme tous, un seul ne suffit pas'}.
            </p>
          </section>
        )}
      </main>
  )
  const registreModal = <ModaleAccident registre titre="Registre des accidents du travail" idTitre="acc-registre-titre" entreprise={entreprise?.name} codePays={codePays} darkMode={darkMode} limite={limite} onClose={onClose || (() => navigate('/employes'))}>{contenu}</ModaleAccident>
  if (enModale) return registreModal
  return (
    <CoqueAdmin
      sidebar={context ? (
        <SidebarUnique
          admin={context.admin}
          sections={sectionsNav}
          nomAdmin={[context.admin?.first_name, context.admin?.last_name].filter(Boolean).join(' ')}
          initialeAdmin={(context.admin?.first_name || 'A').charAt(0).toUpperCase()}
          darkMode={darkMode}
          surTheme={toggleTheme}
          surDeconnexion={() => {
            localStorage.removeItem('admin')
            localStorage.removeItem('last_enterprise_id')
            navigate('/login')
          }}
          entreprises={context.enterprises}
          entrepriseActive={entreprise}
          surEntreprise={(e) => {
            const id = typeof e === 'string' ? e : e?.id || null
            if (id && id !== entrepriseId) { setFiltreSalarie(''); setDemarche(null); setFormulaireOuvert(false); setForm(f => ({ ...f, employee_id: '' })); setEntrepriseId(id) }
          }}
        />
      ) : null}
    >
      {registreModal}
    </CoqueAdmin>
  )
}

/** Scène décorative sans données personnelles. */
function SceneRegistreVide() {
  return <svg className="acc-scene" viewBox="0 0 380 205" aria-hidden="true" focusable="false">
    <path d="M30 150L255 85l101 31-7 57-220 28-99-27z" fill="#ba8a67" stroke="#4c2e20" strokeWidth="4" strokeLinejoin="round" />
    <path d="M47 147l82 35 205-43M127 183v16M340 140v37" fill="none" stroke="#4c2e20" strokeWidth="3" />
    <path d="M63 132q30-35 91-25 31 2 49 14 14-26 55-28l37 38q-53 1-77 24-14-13-46-13-55-8-85 21z" fill="#fff7e8" stroke="#4c2e20" strokeWidth="4" strokeLinejoin="round" />
    <path d="M153 107l65 48M83 131q35-19 79-11m-68 19q35-18 78-10m-67 19q34-18 77-9m24-16q15-11 37-14m-29 23q17-11 38-13" fill="none" stroke="#895c41" strokeWidth="2" />
    <path d="M219 97q2-47 44-50 38 1 43 42l10 8q-29 24-97 10-9-4 0-10z" fill="#bd7148" stroke="#4c2e20" strokeWidth="4" /><path d="M262 48q-9 19-10 44m16-42q12 17 13 41m-60 11q46 12 89-3" fill="none" stroke="#633d29" strokeWidth="3" />
    <rect x="263" y="119" width="68" height="51" rx="8" fill="#c47b51" stroke="#4c2e20" strokeWidth="4" /><path d="M281 119v-6q0-10 16-10t16 10v6M292 130h9v9h9v9h-9v9h-9v-9h-9v-9h9z" fill="#fff5e5" stroke="#4c2e20" strokeWidth="3" />
  </svg>
}

/** L'état d'un accident, en une pastille. Aucun état inventé. */
function PastilleEtat({ etat }) {
  if (etat.calculable === false) {
    return <span className="acc-pastille acc-pastille-inconnu">délai inconnu</span>
  }
  if (etat.en_retard === true) {
    return <span className="acc-pastille acc-pastille-retard">hors délai</span>
  }
  if (etat.complet) {
    return <span className="acc-pastille acc-pastille-fait">déclaré</span>
  }
  return <span className="acc-pastille acc-pastille-cours">en cours</span>
}
