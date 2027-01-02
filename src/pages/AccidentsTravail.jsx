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
  ShieldQuestion, X, Info, Building2, UserRound, Pencil, Trash2, Bell,
} from 'lucide-react'

import CoqueAdmin from '../components/coque/CoqueAdmin'
import ModaleAccident from '../components/ModaleAccident'
import PreparationIdentiteAccidentCnss from '../components/PreparationIdentiteAccidentCnss'
import InformationAccidentCnss from '../components/InformationAccidentCnss'
import RappelAccidentCnss from '../components/RappelAccidentCnss'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { CHAMPS_MODULES_NAVIGATION_ADMIN } from '../constants/navigationAdminModules'
import { useTheme } from '../contexts/ThemeContext'
import { supabase } from '../lib/supabase'

import {
  construireRegistreAccidents,
  delaiLegalHeures,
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

export default function AccidentsTravail({ enModale = false, entrepriseInitiale = null, salarieInitial = null, ouvrirFormulaire = false, onClose = null }) {
  const navigate = useNavigate()
  const { darkMode, toggleTheme } = useTheme()

  const [context, setContext] = useState(null)
  const [erreurChargement, setErreurChargement] = useState(null)
  const [entrepriseId, setEntrepriseId] = useState(null)
  const [salaries, setSalaries] = useState([])

  const [accidents, setAccidents] = useState([])
  const [retrait, setRetrait] = useState(null)
  const [motifRetrait, setMotifRetrait] = useState('')
  const [retraitEnCours, setRetraitEnCours] = useState(false)
  const [datesInitiales, setDatesInitiales] = useState({ debut: '', fin: '' })
  const idSaisie = useRef(null)
  const [liensAbsences, setLiensAbsences] = useState(null)
  const [filtreSalarie, setFiltreSalarie] = useState(() => salarieInitial || new URLSearchParams(window.location.search).get('salarie') || '')
  const [chargement, setChargement] = useState(false)
  const [erreurRegistre, setErreurRegistre] = useState(false)
  const [donneesEntrepriseId, setDonneesEntrepriseId] = useState(null)
  const sequenceLecture = useRef(0)
  const [formulaireOuvert, setFormulaireOuvert] = useState(ouvrirFormulaire)
  const [enregistrement, setEnregistrement] = useState(false)
  const [demarche, setDemarche] = useState(null)
  const [declarationCnss, setDeclarationCnss] = useState(null)
  const [rappelOuvert, setRappelOuvert] = useState(false)
  const [dateDemarche, setDateDemarche] = useState('')
  const [arret, setArret] = useState(null)
  const [datesArret, setDatesArret] = useState({ debut: '', fin: '' })
  const [enregistrementArret, setEnregistrementArret] = useState(false)

  const [form, setForm] = useState({
    employee_id: salarieInitial || '',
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
        if (enModale && entrepriseInitiale && !liste.some(e => e.id === entrepriseInitiale)) throw new Error('Cette entreprise n’est pas accessible pour le registre des accidents.')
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
  }, [navigate, entrepriseInitiale, enModale])

  // ── 2. Les données de l'entreprise ──
  const charger = useCallback(async () => {
    if (!entrepriseId) return
    const sequence = ++sequenceLecture.current
    setChargement(true)
    setErreurRegistre(false)
    setDonneesEntrepriseId(null)
    setLiensAbsences(null)
    try {
      const [sal, acc, retires] = await Promise.all([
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
        supabase.from('encheck_accidents_retires').select('accident_id').eq('enterprise_id', entrepriseId),
      ])
      if (sequence !== sequenceLecture.current) return
      if (sal.error) throw sal.error
      if (acc.error) throw acc.error
      if (retires.error) throw retires.error
      const idsRetires = new Set((retires.data || []).map(r => r.accident_id))
      setSalaries(sal.data || [])
      setAccidents((acc.data || []).filter(a => !idsRetires.has(a.id)))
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

  const limite = codePays ? delaiLegalHeures(codePays) : null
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
    if (!form.employee_id || !salaries.some(s => s.id === form.employee_id && s.is_active === true)) { toast.error('Choisissez un salarié accessible de cette entreprise.'); return }
    if (!form.survenu_le) { toast.error('La date de l\'accident est obligatoire.'); return }
    if (form.informe_le && new Date(form.informe_le) < new Date(form.survenu_le)) {
      //  ⚠️ La base refuse déjà (`work_accidents_informe_apres_check`). On le
      //     dit AVANT l'aller-retour réseau : une contrainte de base n'est pas
      //     un message d'erreur destiné à l'utilisateur.
      toast.error('L\'information de l\'employeur ne peut pas précéder l\'accident.')
      return
    }
    const avecArret = form.gravite === 'avec_arret' || form.gravite === 'hospitalisation'
    if (avecArret && (!datesInitiales.debut || !datesInitiales.fin || datesInitiales.fin < datesInitiales.debut)) { toast.error('Indiquez les dates réelles de l’arrêt.'); return }
    if (!idSaisie.current) idSaisie.current = crypto.randomUUID()
    setEnregistrement(true)
    try {
      const donnees = {
        id: idSaisie.current,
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
      }
      const { error } = avecArret
        ? await supabase.rpc('encheck_enregistrer_accident_avec_arret', { p_accident: donnees, p_debut: datesInitiales.debut, p_fin: datesInitiales.fin })
        : await supabase.from('work_accidents').insert(donnees)
      if (error) throw error
      idSaisie.current = null
      setDatesInitiales({ debut: '', fin: '' })

      toast.success(avecArret ? 'Accident et arrêt enregistrés.' : 'Accident enregistré.')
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

  const retirerAccident = async (event) => {
    event.preventDefault()
    if (motifRetrait.trim().length < 3) { toast.error('Indiquez le motif du retrait.'); return }
    setRetraitEnCours(true)
    try {
      const { error } = await supabase.from('encheck_accidents_retires').insert({ accident_id: retrait.id, enterprise_id: entrepriseId, employee_id: retrait.employee_id, retire_par: context.admin.id, motif: motifRetrait.trim() })
      if (error) throw error
      setRetrait(null)
      toast.success('Accident retiré du registre. Les arrêts sont conservés.')
      await charger()
    } catch (err) { toast.error(err.message || 'Retrait impossible.') }
    finally { setRetraitEnCours(false) }
  }

  const enregistrerArret = async (event) => {
    event.preventDefault()
    if (!datesArret.debut || !datesArret.fin || datesArret.fin < datesArret.debut) {
      toast.error('Vérifiez les dates de l’arrêt.')
      return
    }
    setEnregistrementArret(true)
    try {
      const { error } = await supabase.rpc('encheck_creer_absence_accident', {
        p_accident: arret.id, p_debut: datesArret.debut, p_fin: datesArret.fin,
        p_motif: 'maladie', p_statut: 'approuve', p_notes: 'Arrêt de travail lié à un accident.',
        p_document_url: null, p_compter_feries: false,
      })
      if (error) throw error
      toast.success('Arrêt enregistré dans Absences.')
      setArret(null)
      await charger()
    } catch (err) {
      toast.error(err.message || 'Enregistrement de l’arrêt impossible. Relisez avant de réessayer.')
      await charger()
    } finally { setEnregistrementArret(false) }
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
              onClick={() => { if (salaries.some(s => s.id === filtreSalarie && s.is_active === true)) setForm(f => ({ ...f, employee_id: filtreSalarie })); setFormulaireOuvert(v => !v) }}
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
          <ModaleAccident titre="Enregistrer un accident du travail" idTitre="acc-nouveau-titre" entreprise={entreprise?.name} codePays={codePays} darkMode={darkMode} limite={limite} occupe={enregistrement} onClose={() => { setFormulaireOuvert(false); idSaisie.current = null }}>
            <p className="acc-modal-intro">Renseignez les faits connus. L’enregistrement ne transmet aucune déclaration.</p>
            {codePays === 'BJ' && (
              <section className="acc-cnss-reperes" aria-labelledby="acc-cnss-reperes-titre">
                <h3 id="acc-cnss-reperes-titre">Préparer la déclaration CNSS</h3>
                <p>Déjà disponibles dans ce registre : entreprise <strong>{entreprise?.name || 'non renseignée'}</strong> ; salarié <strong>{(() => {
                  const personne = salaries.find(s => s.id === form.employee_id && s.is_active === true)
                  return personne ? `${personne.last_name || ''} ${personne.first_name || ''}`.trim() : 'à choisir'
                })()}</strong>. La date et les faits ci-dessous seront conservés dans le registre après enregistrement.</p>
                <PreparationIdentiteAccidentCnss
                  entrepriseId={entrepriseId}
                  employeeId={salaries.some(s => s.id === form.employee_id && s.is_active === true) ? form.employee_id : null}
                  accident={{ ...form, debut_arret: datesInitiales.debut, fin_arret: datesInitiales.fin }}
                  onModifierFait={(cle, valeur) => {
                    if (cle === 'debut_arret') setDatesInitiales(d => ({ ...d, debut: valeur }))
                    else if (['survenu_le', 'circonstances', 'temoins'].includes(cle)) setForm(f => ({ ...f, [cle]: valeur }))
                  }}
                />
                <a href={`${import.meta.env.BASE_URL}documents-cnss/declaration-accident-travail-bj.pdf`} target="_blank" rel="noopener noreferrer">Voir le modèle CNSS vierge ↗</a>
              </section>
            )}
            <form className="acc-form acc-modal-form" onSubmit={enregistrer}>
              <label className="acc-salarie">
                Salarié
                <select
                  value={form.employee_id}
                  onChange={e => setForm(f => ({ ...f, employee_id: e.target.value }))}
                  required
                >
                  <option value="">— choisir —</option>
                  {salaries.filter(s => s.is_active === true).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.last_name} {s.first_name}{s.matricule ? ` (${s.matricule})` : ''}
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

              {(form.gravite === 'avec_arret' || form.gravite === 'hospitalisation') && <>
                <p className="acc-pleine-largeur">L’arrêt sera enregistré dans Absences pour ce salarié. Indiquez ses dates réelles.</p>
                <label>Début de l’arrêt <input type="date" required value={datesInitiales.debut} onChange={e => setDatesInitiales(d => ({ ...d, debut: e.target.value }))} /></label>
                <label>Fin de l’arrêt <input type="date" required min={datesInitiales.debut} value={datesInitiales.fin} onChange={e => setDatesInitiales(d => ({ ...d, fin: e.target.value }))} /></label>
              </>}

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

        {retrait && donneesEntrepriseId === entrepriseId && (
          <ModaleAccident titre="Retirer cet accident ?" idTitre="acc-retrait-titre" entreprise={entreprise?.name} codePays={codePays} darkMode={darkMode} compacte occupe={retraitEnCours} onClose={() => setRetrait(null)}>
            <form className="acc-form acc-modal-form" onSubmit={retirerAccident}>
              <p className="acc-pleine-largeur">L’accident sera retiré du registre actif et une trace sera conservée. Les arrêts liés restent dans Absences et dans l’espace salarié. Corrigez-les séparément si nécessaire.</p>
              <label className="acc-pleine-largeur">Motif du retrait <textarea required minLength={3} maxLength={500} value={motifRetrait} onChange={e => setMotifRetrait(e.target.value)} /></label>
              <div className="acc-form-actions"><button type="button" className="acc-btn" disabled={retraitEnCours} onClick={() => setRetrait(null)}>Annuler</button><button type="submit" className="acc-btn acc-btn-primaire" disabled={retraitEnCours}>Retirer l’accident</button></div>
            </form>
          </ModaleAccident>
        )}

        {arret && donneesEntrepriseId === entrepriseId && (
          <ModaleAccident titre="Enregistrer un arrêt de travail" idTitre="acc-arret-titre" entreprise={entreprise?.name} codePays={codePays} darkMode={darkMode} compacte occupe={enregistrementArret} onClose={() => setArret(null)}>
            <form className="acc-form acc-modal-form" onSubmit={enregistrerArret}>
              <p className="acc-pleine-largeur">Indiquez les dates réelles de l’arrêt. Il sera enregistré dans Absences pour ce salarié.</p>
              <label>Du <input type="date" required value={datesArret.debut} onChange={e => setDatesArret(d => ({ ...d, debut: e.target.value }))} /></label>
              <label>Au <input type="date" required min={datesArret.debut} value={datesArret.fin} onChange={e => setDatesArret(d => ({ ...d, fin: e.target.value }))} /></label>
              <div className="acc-form-actions"><button type="button" className="acc-btn" onClick={() => setArret(null)} disabled={enregistrementArret}>Annuler</button><button type="submit" className="acc-btn acc-btn-primaire" disabled={enregistrementArret}>Enregistrer l’arrêt</button></div>
            </form>
          </ModaleAccident>
        )}

        {declarationCnss && codePays === 'BJ' && donneesEntrepriseId === entrepriseId && (
          <ModaleAccident titre="Préparer le PDF CNSS" idTitre="acc-pdf-cnss-titre" entreprise={entreprise?.name} codePays={codePays} darkMode={darkMode} onClose={() => setDeclarationCnss(null)}>
            <div className="acc-cnss-reperes">
              <p>Les modifications ci-dessous concernent le PDF, pas le registre.</p>
              <PreparationIdentiteAccidentCnss entrepriseId={entrepriseId} employeeId={declarationCnss.employee_id} accident={declarationCnss} />
            </div>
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
            {codePays === 'BJ' && <button type="button" className="acc-btn-mini acc-registre-rappel" onClick={() => setRappelOuvert(true)} disabled={donneesEntrepriseId !== entrepriseId} aria-label="Configurer un rappel de déclaration"><Bell size={15} /> Rappel</button>}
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
                    {codePays === 'BJ' && <button type="button" className="acc-btn-mini" onClick={() => setDeclarationCnss(accidents.find(a => a.id === l.id))}>Préparer le PDF CNSS</button>}
                    <button type="button" className="acc-btn-mini" onClick={() => { setMotifRetrait(''); setRetrait(accidents.find(a => a.id === l.id)) }}><Trash2 size={14} /> Supprimer</button>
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
                    {liensAbsences !== null && <button type="button" className="acc-btn" onClick={() => { setDatesArret({ debut: '', fin: '' }); setArret(accidents.find(a => a.id === l.id)) }}>{liensAbsences.some(x => x.accident_id === l.id) ? 'Ajouter une prolongation' : 'Enregistrer un arrêt'}</button>}
                    <small>Renseignez les dates réelles pour enregistrer l’arrêt dans Absences.</small>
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

        <section className="acc-conseil" aria-label="À savoir sur la déclaration">
          <span className="acc-conseil-icone"><Info size={19} /></span>
          <div className="acc-conseil-contenu">
            <h2>À savoir pour la déclaration</h2>
            <p>Ce registre facilite le suivi. Il ne remplace pas le formulaire officiel et n’envoie aucune déclaration.</p>
            {codePays === 'BJ' && <a href="https://cnss.bj/wp-content/uploads/2019/11/Benin-Code-securite-sociale-2003-MAJ-2007.pdf" target="_blank" rel="noopener noreferrer">Consulter le Code de sécurité sociale du Bénin (version 2007) <span aria-hidden="true">↗</span><span className="acc-sr-only"> (nouvel onglet)</span></a>}
          </div>
        </section>
      </main>
  )
  const registreModal = <ModaleAccident registre titre="Registre des accidents du travail" idTitre="acc-registre-titre" entreprise={entreprise?.name} codePays={codePays} darkMode={darkMode} limite={limite} onClose={onClose || (() => navigate('/employes'))}>{contenu}</ModaleAccident>
  const modales = <>
    {registreModal}
    {codePays === 'BJ' && entrepriseId && donneesEntrepriseId === entrepriseId && <InformationAccidentCnss key={entrepriseId} entreprise={entreprise?.name} darkMode={darkMode} />}
    {rappelOuvert && codePays === 'BJ' && donneesEntrepriseId === entrepriseId && <RappelAccidentCnss entreprise={entreprise?.name} entrepriseId={entrepriseId} api={supabase} darkMode={darkMode} accidents={accidents} salaries={salaries} onClose={() => setRappelOuvert(false)} />}
  </>
  if (enModale) return modales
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
            if (id && id !== entrepriseId) { setFiltreSalarie(''); setDemarche(null); setDeclarationCnss(null); setRappelOuvert(false); setFormulaireOuvert(false); setForm(f => ({ ...f, employee_id: '' })); setEntrepriseId(id) }
          }}
        />
      ) : null}
    >
      {modales}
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
