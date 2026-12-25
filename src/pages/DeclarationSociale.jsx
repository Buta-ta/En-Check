// ═══════════════════════════════════════════════════════════════════════════
//  📄 LA DÉCLARATION SOCIALE — l'imprimé de la caisse, construit par la fiche
//
//  DÉCISION DU FONDATEUR (round 152) :
//    « En Check doit gérer cette déclaration sur imprimé de la caisse »
//
//  ⚠️ CET ÉCRAN NE CONNAÎT AUCUN PAYS.
//
//    Il ne sait pas qu'il y a 5 colonnes d'en-tête et 13 de lignes, ni que la
//    colonne G porte des jours au mois et des heures à l'heure. Il demande à
//    `gabaritPourPays(code)` ce que le pays a déclaré, et il le rend.
//
//    Conséquence directe, et c'est le but : le jour où le Congo déclarera sa
//    forme, cet écran fonctionnera SANS MODIFICATION. S'il ne le peut pas
//    encore, il le dira avec le motif du pays — pas avec un message générique.
//
//  ⚠️ CE QUE L'ÉCRAN REFUSE DE FAIRE
//
//    · Il n'exporte pas un fichier que la caisse rejetterait : `deposable`
//      faux ⇒ le bouton est là mais il DIT pourquoi il n'exportera rien.
//    · Il ne remplit pas une cellule manquante par zéro. Un zéro déclaré est
//      une fausse déclaration ; une cellule vide est un manque nommé.
//    · Il n'affirme pas un taux « légal ». Il affiche l'écart et, quand aucun
//      décret n'a été lu, il le qualifie d'INDICATIF.
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  FileSpreadsheet, Download, AlertTriangle, Info, Check, X,
  Building2, Landmark, Scale, ShieldQuestion, RefreshCw, ChevronLeft, ChevronRight,
} from 'lucide-react'

import ModaleDeclaration from '../components/ModaleDeclaration'
import ChargementDeclarationSociale from '../components/ChargementDeclarationSociale'
import DrapeauPays from '../components/paie/DrapeauPays'
import FicheEmployeModal from '../components/FicheEmployeModal'
import FicheEmployeurModal from '../components/FicheEmployeurModal'
import DeclarationAmo from '../components/DeclarationAmo'
import '../components/AmoFiche.css'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { CHAMPS_MODULES_NAVIGATION_ADMIN } from '../constants/navigationAdminModules'
import { useTheme } from '../contexts/ThemeContext'
import { supabase } from '../lib/supabase'
import { diagnostiquerCnssBenin, bulletinsApercuBenin } from '../lib/diagnosticCnssBenin'
import DeclarationSocialeTableau from '../components/DeclarationSocialeTableau'
import ValidationsCnss from '../components/ValidationsCnss'
import RegroupementsCnss from '../components/RegroupementsCnss'
import ParcoursDeclarationCnss from '../components/ParcoursDeclarationCnss'
import { controlePreparationCnss } from '../lib/controlePreparationCnss'

import {
  gabaritPourPays,
  construireDeclarationPays,
  declarationVersCsv,
  motifExport,
  ecartTauxPays,
  referencesDeclaration,
  variantesDeclaration,
  dimensionsDeclarationPays,
} from '../lib/declarationSociale'

//  Les sources, par pays — le module générique remplace l'ancien
//  `sourcesLegalesBenin`. Le pays est un ARGUMENT, plus un nom de fichier.
import { source, autoriteDe, etatSources } from '../lib/sourcesLegales'

import './DeclarationSociale.css'

const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]

/** Les deux bornes d'un mois, en AAAA-MM-JJ. */
function bornesDuMois(annee, mois) {
  const p = (n) => String(n).padStart(2, '0')
  const dernier = new Date(annee, mois, 0).getDate()
  return {
    debut: `${annee}-${p(mois)}-01`,
    fin: `${annee}-${p(mois)}-${p(dernier)}`,
  }
}

export default function DeclarationSociale() {
  const navigate = useNavigate()
  const { darkMode, toggleTheme } = useTheme()

  // ── L'administration et les entreprises accessibles ──
  const [annonceVisible, setAnnonceVisible] = useState(true)
  const [selectionValidation, setSelectionValidation] = useState(null)
  const [salarieParcours, setSalarieParcours] = useState(null)
  const [retourFiche, setRetourFiche] = useState(null)
  const [modale, setModale] = useState(null)
  const [origineVerifications, setOrigineVerifications] = useState(null)
  const [salarieSelectionne, setSalarieSelectionne] = useState(null)
  const [fiche, setFiche] = useState(null)
  const [photos, setPhotos] = useState({})
  const [context, setContext] = useState(null)
  const [erreurChargement, setErreurChargement] = useState(null)
  const [erreurLecture, setErreurLecture] = useState(null)
  const [entrepriseId, setEntrepriseId] = useState(null)

  // ── La période et la variante ──
  const maintenant = new Date()
  const [annee, setAnnee] = useState(maintenant.getFullYear())
  const [mois, setMois] = useState(maintenant.getMonth() + 1)
  const [variante, setVariante] = useState(null)

  // ── Les données de la déclaration ──
  const [chargement, setChargement] = useState(false)
  const [initialisation, setInitialisation] = useState(true)
  const [operations, setOperations] = useState(0)
  // Chaque opération reçoit une fin idempotente : les lectures concurrentes
  // et les effets annulés ne doivent pas masquer le chargement trop tôt.
  const commencerOperation = useCallback(() => {
    let terminee = false
    setOperations(n => n + 1)
    return () => {
      if (terminee) return
      terminee = true
      setOperations(n => Math.max(0, n - 1))
    }
  }, [])
  const [donnees, setDonnees] = useState(null)
  const [declaration, setDeclaration] = useState(null)
  const [ecart, setEcart] = useState(null)
  const [validationsCnss, setValidationsCnss] = useState(null)
  const [regroupementsCnss, setRegroupementsCnss] = useState(null)
  const lectureEnCours = useRef(0)

  const entreprise = context?.enterprises.find(e => e.id === entrepriseId) || null
  const codePays = entreprise?.country_code || null
  const peutModifierFiches = ['admin', 'super_admin'].includes(context?.admin?.role) && Boolean(entreprise)

  function natureDiagnostic(message) {
    if (message.startsWith('rectification présente')) return 'rectification'
    if (message.startsWith('type de rémunération historique')) return 'profil'
    if (message.startsWith('heures du bulletin') || message.startsWith('heures réelles non certifiées')) return 'heures'
    if (message.startsWith('jours du bulletin') || message.startsWith('jours déclarables')) return 'jours'
    if (message.includes('rubrique CNSS non qualifiée') || message.startsWith('classement CNSS des gains')) return 'gains'
    return null
  }
  function actionDiagnostic(salarie, message, retour = 'salarie') {
    if (message.startsWith('date d’embauche absente')) {
      setRetourFiche(retour); setModale(null); setFiche({ type: 'salarie', salarie, champ: 'hire_date' }); return
    }
    if (message.startsWith('numéro CNSS manquant')) {
      setRetourFiche(retour); setModale(null); setFiche({ type: 'salarie', salarie, champ: 'cnps_number' }); return
    }
    setSalarieSelectionne(salarie)
    setModale('salarie')
  }
  function ouvrirValidation(salarie, nature, mode = 'detaille', retour = 'salarie') {
    setSalarieSelectionne(salarie)
    setSelectionValidation({ employeeId: salarie.id, nature, mode, retour, bulletinId: diagnosticCnss?.lignes.find(l => l.employeeId === salarie.id)?.bulletinId || null })
    setModale('validation')
  }
  async function ouvrirFicheEmployeur() {
    const terminer = commencerOperation()
    try {
      const { data, error } = await supabase.from('enterprises').select('*').eq('id', entrepriseId).maybeSingle()
      if (error || !data) { toast.error('Fiche employeur inaccessible. Réessayez.'); return }
      setRetourFiche('generer'); setModale(null); setFiche({ type: 'employeur', entreprise: data, champ: 'cnps_employeur' })
    } catch { toast.error('Fiche employeur inaccessible. Réessayez.') } finally { terminer() }
  }

  // Les photos sont une lecture décorative séparée : elles ne modifient pas
  // la photographie CNSS, et une erreur de droits ne bloque pas le diagnostic.
  useEffect(() => {
    let annule = false
    setPhotos({})
    let terminer = () => {}
    if (codePays === 'BJ' && entrepriseId) {
      terminer = commencerOperation()
      Promise.resolve(supabase.from('employees').select('id, photo_url').eq('enterprise_id', entrepriseId)).then(({ data, error }) => {
        if (!annule && !error && Array.isArray(data)) setPhotos(Object.fromEntries(data.map(s => [s.id, s.photo_url])))
      }).catch(() => {}).finally(terminer)
    }
    return () => { annule = true; terminer() }
  }, [entrepriseId, codePays, commencerOperation])

  // ── 1. Charger l'administration et les entreprises ──
  useEffect(() => {
    let annule = false
    ;(async () => {
      try {
        const admin = JSON.parse(localStorage.getItem('admin') || 'null')
        if (!admin) { navigate('/login'); return }

        const { data, error } = await supabase
          .from('enterprises')
          // Les deux champs sont lus pour détecter un éventuel conflit historique.
          .select([
            'id', 'name', 'country_code', 'currency', 'logo_url',
            'cnss_employer_number', 'cnps_employeur',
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

        const preferee = admin.selectedEnterprise?.id || admin.enterprise_id
        setEntrepriseId(courant =>
          liste.some(e => e.id === courant)
            ? courant
            : liste.find(e => e.id === preferee)?.id || liste[0].id)
      } catch (err) {
        if (!annule) setErreurChargement(err.message || 'Chargement impossible.')
      } finally {
        if (!annule) setInitialisation(false)
      }
    })()
    return () => { annule = true }
  }, [navigate])

  // ── 2. Le pays change ⇒ la variante doit être redéclarée ──
  const variantes = useMemo(
    () => (codePays ? variantesDeclaration(codePays) : []),
    [codePays],
  )
  useEffect(() => {
    //  ⚠️ On ne garde PAS la variante de l'ancien pays. Deux pays peuvent avoir
    //     des variantes de même nom qui ne veulent pas dire la même chose.
    setVariante(variantes[0]?.cle || null)
  }, [variantes])

  // ── 3. Lire les données de la période ──
  const charger = useCallback(async () => {
    if (!entrepriseId || !codePays) { setChargement(false); return }
    const lecture = ++lectureEnCours.current
    setChargement(true)
    setErreurLecture(null)
    setDonnees(null)
    setDeclaration(null)
    setEcart(null)
    try {
      const { debut, fin } = bornesDuMois(annee, mois)

      const construireLectureBulletins = () => {
        let requete = supabase.from('employee_payslips')
          .select(codePays === 'BJ'
            ? 'id, enterprise_id, employee_id, slip_number, gross_salary, net_salary, worked_days, worked_hours, bonuses_total, period_start, period_end, currency, details, status, sent_at, is_deleted, est_vivant, is_rectification, original_payslip_id, version'
            : 'id, employee_id, gross_salary, net_salary, worked_days, worked_hours, bonuses_total, period_start, period_end, currency')
          .eq('enterprise_id', entrepriseId)
        return codePays === 'BJ'
          ? requete.gte('period_end', debut).lte('period_start', fin)
          : requete.gte('period_start', debut).lte('period_end', fin).or('is_deleted.is.null,is_deleted.eq.false')
      }
      const construireLectureSalaries = () => supabase.from('employees')
        .select(codePays === 'BJ'
          ? 'id, first_name, last_name, matricule, cnps_number, hire_date, contract_end_date, date_depart_effectif, is_active'
          : 'id, first_name, last_name, matricule, cnps_number, hire_date, contract_end_date, is_active')
        .eq('enterprise_id', entrepriseId)
      let bulletins, salaries
      if (codePays === 'BJ') {
        const { data, error } = await supabase.rpc('encheck_cnss_lire_periode', { p_entreprise: entrepriseId, p_debut: debut, p_fin: fin })
        if (error) throw error
        if (!Array.isArray(data?.bulletins) || !Array.isArray(data?.salaries)) throw new Error('Lecture CNSS indisponible ou incomplète.')
        ;({ bulletins, salaries } = data)
      } else {
        const [reponseBulletins, reponseSalaries] = await Promise.all([construireLectureBulletins(), construireLectureSalaries()])
        if (reponseBulletins.error) throw reponseBulletins.error
        if (reponseSalaries.error) throw reponseSalaries.error
        bulletins = reponseBulletins.data
        salaries = reponseSalaries.data
      }

      // Pour le Bénin, le numéro saisi en fiche fait référence. Un désaccord
      // historique n'est jamais résolu en écrasant ou en choisissant au hasard.
      const numeroFiche = entreprise?.cnps_employeur?.trim() || null
      const numeroAncien = entreprise?.cnss_employer_number?.trim() || null
      if (codePays === 'BJ' && numeroFiche && numeroAncien && numeroFiche !== numeroAncien) {
        throw new Error('Numéros CNSS employeur différents : vérifiez la fiche employeur avant de préparer la déclaration.')
      }

      const { data: cotisations, error: errC } = codePays === 'BJ'
        ? { data: [], error: null } // Les taux actuels ne prouvent pas les montants historiques.
        : await supabase.from('cnss_contributions')
        .select('rate_employee, rate_employer, is_active')
        .eq('enterprise_id', entrepriseId)
        .or('is_deleted.is.null,is_deleted.eq.false')
        .limit(50)
      //  ⚠️ Une table de cotisations absente n'empêche PAS de construire la
      //     déclaration : elle empêche seulement le contrôle d'écart. On ne
      //     transforme pas un contrôle facultatif en panne bloquante.
      if (errC && errC.code !== '42P01') throw errC

      if (lecture !== lectureEnCours.current) return
      setDonnees({
        entrepriseId,
        employeur: {
          cnss_employer_number: codePays === 'BJ' ? numeroFiche : numeroAncien,
          nom: entreprise?.name || null,
          devise: entreprise?.currency || null,
        },
        periode: { mois, annee, debut, fin },
        salaries: salaries || [],
        bulletins: bulletins || [],
        cotisations: cotisations || [],
        variante,
      })
    } catch (err) {
      if (lecture === lectureEnCours.current) { setErreurLecture(err.message || 'Lecture impossible.'); toast.error(err.message || 'Lecture impossible.') }
    } finally {
      if (lecture === lectureEnCours.current) setChargement(false)
    }
  }, [entrepriseId, codePays, annee, mois, variante, entreprise])

  useEffect(() => {
    charger()
    return () => { lectureEnCours.current += 1 }
  }, [charger])

  const diagnosticCnss = useMemo(() => codePays === 'BJ' && donnees?.entrepriseId === entrepriseId && donnees?.periode.annee === annee && donnees?.periode.mois === mois
    ? diagnostiquerCnssBenin({ enterpriseId: entrepriseId, debut: donnees.periode.debut, fin: donnees.periode.fin,
      salaries: donnees.salaries, bulletins: donnees.bulletins,
      validations: validationsCnss?.entrepriseId === entrepriseId && validationsCnss?.debut === donnees.periode.debut && validationsCnss?.fin === donnees.periode.fin ? validationsCnss.lignes : null,
      regroupements: regroupementsCnss?.entrepriseId === entrepriseId && regroupementsCnss?.debut === donnees.periode.debut && regroupementsCnss?.fin === donnees.periode.fin ? regroupementsCnss.lignes : null })
    : null, [codePays, donnees, entrepriseId, annee, mois, validationsCnss, regroupementsCnss])

  const controlePreparation = useMemo(() => codePays === 'BJ' && donnees && diagnosticCnss
    ? controlePreparationCnss({ diagnostic: diagnosticCnss, salaries: donnees.salaries, bulletins: donnees.bulletins,
      numeroEmployeur: donnees.employeur.cnss_employer_number, annee: donnees.periode.annee, mois: donnees.periode.mois })
    : null, [codePays, donnees, diagnosticCnss])

  // ── 4. Construire — le moteur, pas l'écran ──
  useEffect(() => {
    if (!codePays || !donnees) { setDeclaration(null); return }
    const resultat = construireDeclarationPays(codePays, codePays === 'BJ'
      ? { ...donnees, bulletins: bulletinsApercuBenin(donnees.bulletins), salaries: donnees.salaries.map(s => ({ ...s, contract_end_date: s.date_depart_effectif || null })) }
      : donnees)
    // Le moteur historique ne sépare ni les types de paie ni les montants.
    // Ne jamais qualifier son aperçu de déclaration CNSS déposable.
    setDeclaration(codePays === 'BJ' && resultat.ok ? {
      ...resultat,
      deposable: false,
      alertes: [...resultat.alertes, { gravite: 'bloquant', texte: 'La déclaration CNSS certifiée reste indisponible. Les brouillons de contrôle sont préparés séparément.' }],
    } : resultat)
    setEcart(ecartTauxPays(codePays, donnees.cotisations))
  }, [codePays, donnees])

  // ── 5. Les références et le gabarit, pour dire ce qu'on regarde ──
  const references = useMemo(
    () => (codePays ? referencesDeclaration(codePays) : []),
    [codePays],
  )
  const gabarit = useMemo(
    () => (codePays ? gabaritPourPays(codePays) : null),
    [codePays],
  )
  const dimensions = useMemo(
    () => (codePays ? dimensionsDeclarationPays(codePays) : null),
    [codePays],
  )
  const etatDesSources = useMemo(
    () => (codePays ? etatSources(codePays) : null),
    [codePays],
  )

  // ── 6. L'export ──
  const exporter = () => {
    if (codePays === 'BJ') {
      toast.error('La déclaration CNSS certifiée est indisponible. Utilisez les brouillons de contrôle ci-dessous.')
      return
    }
    if (!declaration?.ok) return
    if (!declaration.deposable) {
      //  ⚠️ Le bouton reste actif, mais il REFUSE. Un bouton grisé n'explique
      //     rien ; un bouton qui dit « je n'exporterai pas, voilà pourquoi »
      //     corrige la situation.
      toast.error(`Export refusé. ${motifExport(declaration) || ''}`)
      return
    }
    const csv = declarationVersCsv(declaration)
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `declaration-${codePays}-${annee}-${String(mois).padStart(2, '0')}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Fichier exporté.')
  }

  // ── Rendu ──
  const sectionsNav = context
    ? sectionsNavAdmin({
        admin: context.admin,
        moduleActif: (champ) => context.admin.role === 'super_admin' || Boolean(entreprise?.[champ]),
      })
    : []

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
            if (id && id !== entrepriseId) setEntrepriseId(id)
          }}
        />
      ) : null}
    >
      <ChargementDeclarationSociale actif={initialisation || chargement || operations > 0} darkMode={darkMode} />
      <main className="decl-page" aria-busy={initialisation || chargement || operations > 0}>
        <div className="decl-cadre-periode" data-cultural-motif="bogolan">
          <div className="decl-planche-periode">
        <header className="decl-entete">
          <div>
            <h1><FileSpreadsheet size={22} /> Déclaration sociale</h1>
            <p className="decl-sous-titre">
              {entreprise
                ? `${entreprise.name} — ${codePays || 'pays non renseigné'}`
                : 'Chargement…'}
              {codePays === 'BJ' && <span className="decl-drapeau"><DrapeauPays code="BJ" largeur={28} /></span>}
            </p>
          </div>
          <div className="decl-actions">
            <button type="button" className="decl-btn" onClick={charger} disabled={chargement}>
              <RefreshCw size={15} className={chargement ? 'decl-tourne' : ''} /> Relire
            </button>
            {codePays === 'BJ' ? <button type="button" className="decl-btn decl-btn-primaire decl-generer-fixe" onClick={() => { setSalarieParcours(null); setModale('generer') }}><Download size={15} /> Générer la déclaration</button> : <button
              type="button"
              className="decl-btn decl-btn-primaire"
              onClick={exporter}
              disabled={!declaration?.ok}
            >
              <Download size={15} /> Exporter
            </button>}
          </div>
        </header>

        {/* ── La période ── */}
        <section className="decl-carte decl-periode" aria-label="Période de déclaration">
          <div className="decl-champs">
            <label>
              Mois
              <select value={mois} onChange={e => setMois(Number(e.target.value))}>
                {MOIS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </label>
            <div className="decl-annee">
              <label htmlFor="decl-annee">Année</label>
              <div className="decl-annee-controles">
                <button type="button" className="decl-btn decl-annee-bouton" aria-label="Année précédente" disabled={annee <= 2000} onClick={() => setAnnee(a => Math.max(2000, a - 1))}><ChevronLeft size={17} /></button>
                <select id="decl-annee" value={annee} onChange={e => setAnnee(Number(e.target.value))}>
                  {Array.from({ length: Math.min(9999, Math.max(maintenant.getFullYear() + 5, annee + 5)) - 2000 + 1 }, (_, d) => {
                    const a = 2000 + d
                    return <option key={a} value={a}>{a}</option>
                  })}
                </select>
                <button type="button" className="decl-btn decl-annee-bouton" aria-label="Année suivante" disabled={annee >= 9999} onClick={() => setAnnee(a => Math.min(9999, a + 1))}><ChevronRight size={17} /></button>
              </div>
            </div>
            {variantes.length > 0 && (
              <label>
                Forme de paie
                <select value={variante || ''} onChange={e => setVariante(e.target.value)}>
                  {variantes.map(v => <option key={v.cle} value={v.cle}>{v.libelle}</option>)}
                </select>
              </label>
            )}
          </div>
          {variantes.length > 1 && (
            <p className="decl-note">
              <Info size={14} /><span>Le pays déclare <strong>{variantes.length} formes</strong> de
              déclaration. Elles ne mélangent pas les unités :{' '}
              {variantes.map(v => `${v.libelle.toLowerCase()} (${v.unite})`).join(' · ')}.</span>
            </p>
          )}
        </section>

          </div>
        </div>

        {erreurChargement && (
          <div className="decl-bandeau decl-bandeau-rouge">
            <AlertTriangle size={16} /> {erreurChargement}
          </div>
        )}

        {codePays === 'BJ' && annonceVisible && (
          <section className="decl-carte decl-a-venir" aria-label="Déclaration DGI–CNSS à venir">
            <button type="button" className="decl-modale-fermer decl-annonce-fermer" aria-label="Masquer l’annonce DGI–CNSS" onClick={() => setAnnonceVisible(false)}><X size={18} /></button>
            <div>
              <h2><Landmark size={17} /> Déclaration DGI–CNSS <span className="decl-pastille decl-pastille-avenir">À venir</span></h2>
              <p>La préparation de l’annexe de déclaration unique sera proposée ultérieurement. Son format officiel reste à confirmer.</p>
              <p>Les brouillons de listes CNSS ci-dessous sont distincts : ils ne constituent pas cette annexe et ne sont pas déposés automatiquement.</p>
            </div>
          </section>
        )}

        {codePays === 'BJ' && donnees && diagnosticCnss && controlePreparation && <DeclarationSocialeTableau
          donnees={{ ...donnees, salaries: donnees.salaries.map(s => ({ ...s, photo_url: photos[s.id] || s.photo_url })) }} diagnostic={diagnosticCnss} controle={controlePreparation} peutValider={context?.admin?.role === 'super_admin'}
          ouvrirModale={cible => { if (cible === 'generer') setSalarieParcours(null); setOrigineVerifications(null); setModale(cible) }} ouvrirSalarie={s => { setSalarieSelectionne(s); setModale('salarie') }} />}

        <ModaleDeclaration ouverte={modale === 'verifications'} titre="Vérifications et sources" onClose={() => setModale(origineVerifications)}>
        {origineVerifications === 'salarie' && <button type="button" className="decl-btn" onClick={() => setModale('salarie')}>← Retour aux informations à vérifier</button>}
        {origineVerifications === 'generer' && <button type="button" className="decl-btn" onClick={() => setModale('generer')}>← Retour à la génération</button>}
        {diagnosticCnss && (
          <section id="decl-diagnostic" className="decl-carte" aria-label="Diagnostic des sources CNSS">
            <h2><AlertTriangle size={17} /> Diagnostic des sources CNSS</h2>
            <p className="decl-note">Aperçu de contrôle uniquement : les lectures dépendent de vos droits et ne prouvent pas une déclaration complète.</p>
            <ul className="decl-alertes">{diagnosticCnss.anomalies.map((anomalie, i) => {
              const origine = diagnosticCnss.origineAnomalies?.[i]
              if (origineVerifications === 'salarie' && origine?.employeeId !== salarieSelectionne?.id) return null
              const salarie = donnees?.salaries.find(s => s.id === origine?.employeeId)
              const direct = origine?.message.startsWith('date d’embauche absente') || origine?.message.startsWith('numéro CNSS manquant')
              const nature = origine && natureDiagnostic(origine.message)
              const paie = origine?.message.startsWith('aucun bulletin visible') || origine?.message.startsWith('Détail des gains ou brut indisponible')
              return <li className="decl-alerte decl-alerte-bloquant" key={`${i}-${anomalie}`}>{origineVerifications === 'salarie' ? origine.message : anomalie}
                {salarie && (paie ? <Link className="decl-btn" to="/paie?onglet=fiches">Ouvrir les fiches de paie</Link> : nature && peutModifierFiches ? <button type="button" className="decl-btn" onClick={() => ouvrirValidation(salarie, nature)}>Ouvrir la validation concernée</button> : <button type="button" className="decl-btn" onClick={() => actionDiagnostic(salarie, origine.message, origineVerifications === 'salarie' ? 'salarie' : 'verifications')}>{direct ? 'Corriger la fiche' : 'Voir les actions pour ce salarié'}</button>)}
              </li>
            })}</ul>
            {diagnosticCnss.lignes.some(l => l.quantiteConfirmee && (origineVerifications !== 'salarie' || l.employeeId === salarieSelectionne?.id)) && <>
              <h3>Quantités confirmées à contrôler</h3>
              <p className="decl-note">Lecture indicative de validations humaines ; elles ne certifient pas la déclaration ; un brouillon peut être proposé pour contrôle.</p>
              <ul>{diagnosticCnss.lignes.filter(l => l.quantiteConfirmee && (origineVerifications !== 'salarie' || l.employeeId === salarieSelectionne?.id)).map(l => <li key={l.employeeId}>
                {l.nom} — {l.quantiteConfirmee.valeur} {l.type === 'monthly' ? 'jours' : 'heures'} — source : {l.quantiteConfirmee.source}
              </li>)}</ul>
            </>}
          </section>
        )}

        {controlePreparation && origineVerifications !== 'salarie' && <section className="decl-carte" aria-label="Contrôle de préparation CNSS">
          <h2>Contrôle de préparation CNSS</h2>
          <p className="decl-note">Aperçu indicatif des bulletins retenus, des quantités confirmées et des types de paie marqués comme vérifiés. Il peut manquer des personnes ; il ne constitue pas une déclaration certifiée. Un brouillon peut être téléchargé pour contrôle après vérification.</p>
          {controlePreparation.anomalies.length > 0 && <ul className="decl-alertes">{controlePreparation.anomalies.map((a, i) =>
            <li className="decl-alerte decl-alerte-bloquant" key={`${i}-${a}`}>{a}</li>)}</ul>}
          {['mois', 'heure'].map(type => <div key={type}>
            <h3>{type === 'mois' ? 'Salariés mensuels' : 'Salariés horaires ou journaliers'}</h3>
            {controlePreparation.groupes[type].length === 0 ? <p>Aucune ligne prête pour ce contrôle.</p> : <ul>
              {controlePreparation.groupes[type].map(l => <li key={l.id}>{l.nom} {l.prenoms} — {l.quantite} {type === 'mois' ? 'jours' : 'heures'} — brut {l.brut} — rappel {l.rappel} — retraite {l.retraite} — licenciement {l.licenciement} — autres {l.autres} — source quantité : {l.source}{l.sourceProfil ? ` — source type : ${l.sourceProfil}` : ''}</li>)}
            </ul>}
          </div>)}
        </section>}

        {peutModifierFiches && origineVerifications !== 'salarie' && <button type="button" className="decl-btn" onClick={() => { setSelectionValidation(null); setModale('validation') }}>Ouvrir les validations CNSS</button>}
        </ModaleDeclaration>
        <ModaleDeclaration ouverte={modale === 'validation'} titre={selectionValidation?.mode === 'assiste' ? 'Préparation assistée' : selectionValidation ? 'Vérification détaillée' : 'Validation CNSS'} onClose={() => setModale(selectionValidation?.retour || 'verifications')}>
          <button type="button" className="decl-btn" onClick={() => setModale(selectionValidation?.retour || 'verifications')}>← Retour</button>
        {codePays === 'BJ' && donnees?.entrepriseId === entrepriseId && donnees?.periode.annee === annee && donnees?.periode.mois === mois && peutModifierFiches && (
          <ValidationsCnss key={`${entrepriseId}-${donnees.periode.debut}`} entrepriseId={entrepriseId}
            debut={donnees.periode.debut} fin={donnees.periode.fin}
            salaries={donnees.salaries} bulletins={donnees.bulletins} onHistoriqueChange={setValidationsCnss} onOperationStart={commencerOperation} selection={selectionValidation} onContinuer={() => setModale(selectionValidation?.retour || 'verifications')} />
        )}

        </ModaleDeclaration>
        <ModaleDeclaration ouverte={modale === 'regroupements'} titre="Bulletins partiels" onClose={() => setModale(null)}>
        {codePays === 'BJ' && donnees?.entrepriseId === entrepriseId && donnees?.periode.annee === annee && donnees?.periode.mois === mois && context?.admin?.role === 'super_admin' && (
          <RegroupementsCnss key={`regroupement-${entrepriseId}-${annee}-${mois}`} entrepriseId={entrepriseId} debut={donnees.periode.debut} fin={donnees.periode.fin}
            salaries={donnees.salaries} bulletins={donnees.bulletins} onHistoriqueChange={setRegroupementsCnss} onOperationStart={commencerOperation} />
        )}

        </ModaleDeclaration>
        <ModaleDeclaration ouverte={modale === 'generer'} titre="Générer la déclaration" onClose={() => setModale(null)}>
          {chargement && <p>Lecture en cours…</p>}
          {(erreurLecture || erreurChargement) && <p role="alert">{erreurLecture || erreurChargement}</p>}
          {!donnees && !chargement && <p>La lecture de la période est nécessaire avant la génération.</p>}
          {codePays === 'BJ' && donnees?.entrepriseId === entrepriseId && donnees?.periode.annee === annee && donnees?.periode.mois === mois && <ParcoursDeclarationCnss
            key={`${entrepriseId}-${annee}-${mois}-${salarieParcours || 'tous'}`} donnees={donnees} salarieInitial={salarieParcours} peutModifier={peutModifierFiches}
            validations={validationsCnss?.entrepriseId === entrepriseId && validationsCnss?.debut === donnees.periode.debut && validationsCnss?.fin === donnees.periode.fin ? validationsCnss.lignes : null}
            regroupements={regroupementsCnss?.entrepriseId === entrepriseId && regroupementsCnss?.debut === donnees.periode.debut && regroupementsCnss?.fin === donnees.periode.fin ? regroupementsCnss.lignes : null}
            ouvrirValidation={(s, nature, mode) => ouvrirValidation(s, nature, mode, 'generer')}
            ouvrirMois={(a, m, ids) => { setSalarieParcours(ids?.length === 1 ? ids[0] : null); setAnnee(a); setMois(m); setModale(null) }}
            ouvrirFicheEmployeur={ouvrirFicheEmployeur} ouvrirVerification={() => { setOrigineVerifications('generer'); setModale('verifications') }} />}

        </ModaleDeclaration>
        <ModaleDeclaration ouverte={modale === 'salarie'} titre="Informations à vérifier" onClose={() => setModale(null)}>
          {salarieSelectionne && <>
            <h3>{[salarieSelectionne.first_name, salarieSelectionne.last_name].filter(Boolean).join(' ')}</h3>
            {peutModifierFiches && <button type="button" className="decl-btn decl-btn-primaire" onClick={() => { setSalarieParcours(salarieSelectionne.id); setModale('generer') }}>Préparer pour ce salarié</button>}
            {!diagnosticCnss && <p role="status">{erreurLecture ? `Lecture indisponible : ${erreurLecture}` : 'Actualisation des vérifications…'}</p>}
            {diagnosticCnss && (diagnosticCnss.anomaliesParSalarie?.[salarieSelectionne.id] || []).length === 0 && <p>Aucune anomalie individuelle signalée par ce diagnostic. Contrôlez aussi les sources et l’exhaustivité.</p>}
            <ul className="decl-alertes">{(diagnosticCnss?.anomaliesParSalarie?.[salarieSelectionne.id] || []).map((a, i) => <li className="decl-alerte" key={i}>{a}
              {a.startsWith('date d’embauche absente') && <button type="button" className="decl-btn" onClick={() => actionDiagnostic(salarieSelectionne, a)}>Corriger la date d’embauche</button>}
              {a.startsWith('numéro CNSS manquant') && <button type="button" className="decl-btn" onClick={() => actionDiagnostic(salarieSelectionne, a)}>Corriger le numéro CNSS</button>}
              {peutModifierFiches && natureDiagnostic(a) && <button type="button" className="decl-btn" onClick={() => ouvrirValidation(salarieSelectionne, natureDiagnostic(a))}>Ouvrir la validation concernée</button>}
              {(a.startsWith('aucun bulletin visible') || a.startsWith('Détail des gains ou brut indisponible')) && <Link className="decl-btn" to="/paie?onglet=fiches">Ouvrir les fiches de paie</Link>}
            </li>)}</ul>
            <button type="button" className="decl-btn" onClick={() => { setOrigineVerifications('salarie'); setModale('verifications') }}>Vérifier les sources de paie de ce salarié</button>
            <Link className="decl-btn" to="/paie?onglet=fiches">Ouvrir la paie</Link>
          </>}
        </ModaleDeclaration>
        {fiche?.type === 'salarie' && <FicheEmployeModal onOperationStart={commencerOperation} employee={fiche.salarie} mode="edit" champInitial={fiche.champ} libelleAnnulation="Retour sans enregistrer" entreprises={context?.enterprises || []} defaultEnterpriseId={entrepriseId} isSuperAdmin={context?.admin?.role === 'super_admin'} canEdit={peutModifierFiches} onClose={() => { setFiche(null); setModale(retourFiche || 'salarie') }} onSaved={async () => { await charger() }} />}
        {fiche?.type === 'employeur' && <FicheEmployeurModal onOperationStart={commencerOperation} entreprise={fiche.entreprise} champInitial={fiche.champ} canEdit={peutModifierFiches} onClose={() => { setFiche(null); setModale('generer') }} onSaved={async () => { const { data } = await supabase.from('enterprises').select('*').eq('id', entrepriseId).maybeSingle(); if (data) setContext(c => ({ ...c, enterprises: c.enterprises.map(e => e.id === data.id ? { ...e, ...data } : e) })); setModale('generer') }} />}
        {codePays === 'BJ' && <section className="amo-fiche" aria-label="État AMO Bénin"><div className="amo-fiche-drapeau"><DrapeauPays code="BJ" largeur={30} /><span>BÉNIN · FICHE PAYS</span></div><div className="amo-fiche-contenu"><h2>Assurance maladie · AMO</h2><p>Consultez l’état établi à partir des couvertures enregistrées, sans nouvelle saisie. Aucun dépôt n’est effectué.</p><button type="button" className="decl-btn" onClick={() => setModale('amo')}>Consulter l’état AMO</button>{' '}<Link className="decl-btn" to="/mon-entreprise">Gérer les couvertures</Link></div></section>}
        <ModaleDeclaration ouverte={modale === 'amo'} titre="État AMO — Bénin" onClose={() => setModale(null)}>{modale === 'amo' && <DeclarationAmo entrepriseId={entrepriseId} entrepriseNom={entreprise?.name} />}</ModaleDeclaration>
        {codePays === 'BJ' && <div className="decl-actions decl-options"><button type="button" className="decl-btn" onClick={() => setModale('sources')}>Sources et aperçu historique</button></div>}
        <ModaleDeclaration inline={codePays !== 'BJ'} ouverte={modale === 'sources'} titre="Sources et aperçu historique" onClose={() => setModale(null)}>
        {/* ── Ce qu'on regarde : la loi, puis la pratique ── */}
        {references.length > 0 && (
          <section className="decl-carte">
            <h2><Scale size={17} /> Ce qui impose et ce qui formate</h2>
            <ul className="decl-refs">
              {references.map((r, i) => (
                <li key={`${r.reference}-${i}`}>
                  <span className={`decl-pastille decl-pastille-${r.lu ? 'lue' : 'non-lue'}`}>
                    {r.lu ? <Check size={12} /> : <ShieldQuestion size={12} />}
                    {r.lu ? 'texte lu' : 'non lu'}
                  </span>
                  <span className="decl-ref-texte">{r.reference}</span>
                  {r.url && (
                    <a href={r.url} target="_blank" rel="noreferrer">source</a>
                  )}
                </li>
              ))}
            </ul>
            <p className="decl-note">
              <Info size={14} /><span>Un texte <em>lu</em> fonde une règle opposable. Un texte{' '}
              <em>non lu</em> n'est cité que pour dire qu'il existe : le produit ne s'en sert
              pas pour calculer.</span>
            </p>
          </section>
        )}

        {/* ── Le refus, quand le pays n'a pas de forme prouvée ── */}
        {codePays && gabarit && !gabarit.ok && (
          <section className="decl-carte decl-carte-refus">
            <h2><ShieldQuestion size={17} /> Ce pays ne peut pas encore produire sa déclaration</h2>
            <p className="decl-motif">{gabarit.motif}</p>
            {gabarit.a_faire?.length > 0 && (
              <ul className="decl-a-faire">
                {gabarit.a_faire.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            )}
            {etatDesSources && (
              <p className="decl-note">
                <Info size={14} /> {etatDesSources.message}
              </p>
            )}
          </section>
        )}

        {/* ── La déclaration construite ── */}
        {declaration?.ok && (
          <>
            <section className="decl-carte">
              <h2>
                <Landmark size={17} /> {codePays === 'BJ' ? 'En-tête — aperçu historique non vérifié' : 'En-tête'}
                {dimensions?.ok && (
                  <span className="decl-dim">
                    {dimensions.entete} colonne(s) d'en-tête · {dimensions.lignes} de ligne
                  </span>
                )}
              </h2>
              <table className="decl-table decl-table-entete">
                <tbody>
                  {declaration.colonnes.entete.map(c => (
                    <tr key={c.cle}>
                      <th>{c.colonne}</th>
                      <td className="decl-libelle">{c.libelle}</td>
                      <td className={(codePays === 'BJ' && ['D', 'E'].includes(c.colonne)) || declaration.entete[c.cle] === '' ? 'decl-vide' : 'decl-valeur'}>
                        {(codePays === 'BJ' && ['D', 'E'].includes(c.colonne)) || declaration.entete[c.cle] === ''
                          ? <span>— non vérifié —</span>
                          : declaration.entete[c.cle]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="decl-carte">
              <h2>
                <Building2 size={17} /> {codePays === 'BJ' ? 'Travailleurs — aperçu historique non vérifié' : 'Travailleurs déclarés'}
                <span className="decl-dim">
                  {declaration.totaux.travailleurs} ligne(s)
                </span>
              </h2>
              {declaration.lignes.length === 0 ? (
                <p className="decl-note">
                  <Info size={14} /> {codePays === 'BJ' ? 'Aucun bulletin visible : cela ne prouve pas que le mois est sans paie.' : "Aucun bulletin sur la période. Une déclaration à zéro travailleur n'est pas une déclaration vide : c'est un mois sans paie."}
                </p>
              ) : (
                <div className="decl-scroll">
                  <table className="decl-table decl-table-historique">
                    <thead>
                      <tr>
                        {declaration.colonnes.lignes.map(c => (
                          <th key={c.cle} title={c.libelle}>{c.colonne}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {declaration.lignes.map((ligne, i) => (
                        <tr key={i}>
                          {declaration.colonnes.lignes.map(c => (
                            <td key={c.cle} className={(codePays === 'BJ' && ['G', 'H', 'I', 'J', 'K', 'L', 'M'].includes(c.colonne)) || ligne[c.cle] === '' ? 'decl-vide' : ''}>
                              {(codePays === 'BJ' && ['G', 'H', 'I', 'J', 'K', 'L', 'M'].includes(c.colonne)) || ligne[c.cle] === '' ? '—' : ligne[c.cle]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="decl-note">
                <Info size={14} /> Les colonnes s'appellent par leur lettre, comme sur l'imprimé.
                Survolez un en-tête pour lire son libellé complet.
              </p>
            </section>

            {/* ── Les alertes ── */}
            {declaration.alertes.length > 0 && (
              <section className="decl-carte">
                <h2><AlertTriangle size={17} /> Ce qui bloque</h2>
                <ul className="decl-alertes">
                  {declaration.alertes.map((a, i) => (
                    <li key={i} className={`decl-alerte decl-alerte-${a.gravite}`}>
                      {a.texte}
                    </li>
                  ))}
                </ul>
                {!declaration.deposable && (
                  <p className="decl-note decl-note-forte">
                    <X size={14} /><span>Fichier <strong>non déposable</strong>. Les cellules
                    manquantes restent vides : un zéro déclaré serait une fausse déclaration.</span>
                  </p>
                )}
              </section>
            )}

            {/* ── L'écart de taux ── */}
            {ecart && ecart.saisi && (
              <section className="decl-carte">
                <h2><Scale size={17} /> Écart de taux</h2>
                <div className="decl-ecart">
                  <div>
                    <span className="decl-etiquette">Fourchette des branches</span>
                    <strong>{ecart.fourchette_employeur
                      ? `${ecart.fourchette_employeur.min.toFixed(2)} – ${ecart.fourchette_employeur.max.toFixed(2)} %`
                      : '—'}</strong>
                  </div>
                  <div>
                    <span className="decl-etiquette">Taux saisi (employeur)</span>
                    <strong>{ecart.taux_employeur ?? '—'} %</strong>
                  </div>
                  <div>
                    <span className="decl-etiquette">Attendu (salarié)</span>
                    <strong>{ecart.taux_salarie_attendu ?? '—'} %</strong>
                  </div>
                </div>
                {ecart.indicatif && (
                  <p className="decl-note decl-note-avert">
                    <ShieldQuestion size={14} /><span>Contrôle <strong>INDICATIF</strong> :
                    aucun décret fixant ces taux n'a été lu. Ce n'est pas la preuve
                    d'une erreur, mais le taux déclaré n'est pas adossé à un texte.</span>
                  </p>
                )}
              </section>
            )}
          </>
        )}

        {/* ── La forme déclarée, pour information ── */}
        {source('cnss_listes_nominatives', codePays) && (
          <section className="decl-carte decl-carte-discrete">
            <h2><Info size={17} /> D'où vient cette forme</h2>
            {(() => {
              const s = source('cnss_listes_nominatives', codePays)
              const a = autoriteDe('cnss_listes_nominatives', codePays)
              return (
                <>
                  <p>
                    <strong>{s.reference}</strong>
                    {a && <> — {a.libelle}</>}
                  </p>
                  {s.url && <a href={s.url} target="_blank" rel="noreferrer">Consulter la source</a>}
                  {s.ne_dit_pas?.length > 0 && (
                    <ul className="decl-a-faire">
                      {s.ne_dit_pas.map((t, i) => <li key={i}>{t}</li>)}
                    </ul>
                  )}
                </>
              )
            })()}
            <p className="decl-note">
              <Info size={14} /><span>Cet écran ne décrit pas la forme de la déclaration :
              il la <em>lit</em> dans la fiche du pays. C'est pour cela qu'il n'a pas
              besoin d'être modifié quand un pays change de forme.</span>
            </p>
          </section>
        )}
        </ModaleDeclaration>
      </main>
    </CoqueAdmin>
  )
}
