// src/pages/MonEntreprise.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🏢 MON ENTREPRISE — ce que l'entreprise a décidé, et depuis quand
//
// Maquette retenue le 24/11/2026 : `maquettes/choix-mon-entreprise.png`.
// Le fondateur a dit : « refais la page Mon entreprise car ça ne colle pas avec
// l'identité En-Check ». La page est donc UNE FEUILLE : bande de bogolan en
// haut, cadre d'encre de 2 px, ombre dure à flou zéro, bandes de colle, rabat
// au coin, registre à traits de feutre. Aucune carte à gros arrondi, aucune
// ombre floue, aucune couleur en dur.
//
// QUATRE SECTIONS, ET RIEN D'AUTRE
//   1. Identité — lecture seule. La modifier reste l'affaire du super-admin
//      dans « Entreprises » ; un écran qui laisse croire le contraire mentirait.
//   2. Règles de temps de travail — la valeur, son origine, sa date d'effet,
//      l'écriture en deux temps, l'aperçu d'impact. Chaque écriture crée une
//      VERSION : rien ne se réécrit, donc rien ne s'efface. L'historique est la
//      colonne de droite, comme un registre qu'on tourne.
//   3. Modèle proposé — 48 h / 50 h. Le produit PROPOSE, l'entreprise CONFIRME.
//   4. Pied — la dernière écriture, datée.
//
// CE QUE CET ÉCRAN N'INVENTE PAS
//   · aucun « seuil légal » : aucune source pays n'est vérifiée (D5) ;
//   · aucun rattachement pays → modèle : `MODELES_PAR_PAYS` est vide ;
//   · aucune valeur par défaut écrite en douce : confirmer est un acte.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, BellRing, Check, Clock4, History, Info, Lock, ShieldCheck, Gauge,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import ResumeQuotidienEntreprise from '../components/ResumeQuotidienEntreprise'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import { useTheme } from '../contexts/ThemeContext'
import * as Regles from '../services/reglesTempsTravail'
import { reglesPays, DOMAINE_TEMPS } from '../lib/conformiteTempsTravail'
import CouverturePays from '../components/CouverturePays'
import ErreurAffichee from '../components/ErreurAffichee'
import FicheEmployeurModal from '../components/FicheEmployeurModal'
import PreferenceVoyantsModal from '../components/PreferenceVoyantsModal'
import TempsDeTravailModale from '../components/TempsDeTravailModale'
import ReglageGeneralRetraiteEntreprise from '../components/ReglageGeneralRetraiteEntreprise'
import {
  REGLES_AFFICHEES,
  accesAutorise,
  cibleRetour,
  formaterHeures,
  libelleStatutModele,
  propositionsAlerte,
  statutModele,
} from '../lib/monEntreprise'
import { dateEffetCourte } from '../lib/reglesPersonnelles'
import { useLibellesNavigation } from '../hooks/useLibellesNavigation'
import { dateEffetAuLundi } from '../services/seuilsHebdoParSemaine'
import './MonEntreprise.css'

// Le rail a aussi besoin du logo et des modules de l'entreprise.
const CHAMPS_ENTREPRISE = '*'
//  ⚠️ `AUJOURDHUI()` (date UTC du jour) a été RETIRÉE : elle servait de date
//  d'effet au seuil, ce que la décision B0-a interdit. La date d'effet se
//  calcule désormais avec `dateEffetAuLundi`, dans le fuseau de l'entreprise.

/**
 * La date d'effet d'une confirmation de SEUIL, au lundi (décision B0-a).
 *
 * ⚠️ Ce n'est PAS la date du jour : c'est le lundi où la nouvelle valeur
 * commence à gouverner, à 04:00 dans le fuseau de l'entreprise. Une
 * confirmation un mardi prend effet le lundi suivant.
 *
 * ⚠️ Sans fuseau d'entreprise, `dateEffetAuLundi` REFUSE (throw). On ne
 * remplace jamais ce refus par la date UTC du jour : ce serait exactement le
 * repli silencieux que la décision B0-a interdit. L'appelant doit traiter
 * l'erreur et le dire à l'écran.
 */
function dateEffetSeuil(fuseau) {
  return dateEffetAuLundi(new Date(), fuseau)
}

function lireAdmin() {
  try {
    return JSON.parse(localStorage.getItem('admin') || 'null')
  } catch {
    return null
  }
}

/** L'état d'une règle, pour le trait de feutre. */
function etatRegle(resolution) {
  if (!resolution || resolution.origine === 'aucune') return 'aucune'
  if (resolution.verrouille === true) return 'verrouillee'
  if (resolution.origine === 'employe') return 'personnelle'
  if (resolution.origine === 'contrat') return 'contrat'
  return 'entreprise'
}

/** Le tampon dit l'origine en trois mots, jamais une couleur seule (C7). */
function tamponOrigine(resolution) {
  const etat = etatRegle(resolution)
  if (etat === 'aucune') return 'Aucune valeur'
  if (etat === 'verrouillee') return 'Personnel · verrouillé'
  if (etat === 'personnelle') return 'Réglage personnel'
  if (etat === 'contrat') return 'Valeur du contrat'
  return 'Règle de l’entreprise'
}

/**
 * Le retour, en haut à gauche de la feuille — même objet que sur la fiche
 * employé (`.e360-retour`) et sur l'annuaire (`.empv3-fleche`) : 34 px, pilule,
 * contour d'encre de 2 px, papier, survol `--charte-surface2`. La maison n'a
 * qu'une flèche retour ; on ne lui en invente pas une seconde.
 *
 * Où il mène : là d'où l'on vient s'il y a un « d'où », sinon au tableau de
 * bord. Un retour ne doit jamais déposer personne hors de l'application.
 */
function RetourEntete() {
  const navigate = useNavigate()
  const retour = () => {
    const cible = cibleRetour(window.history.state?.idx)
    if (cible === 'precedent') navigate(-1)
    else navigate(cible)
  }
  return (
    <button
      type="button"
      className="me-retour"
      onClick={retour}
      aria-label="Retour à la page précédente"
      title="Retour"
    >
      <ArrowLeft size={18} aria-hidden="true" />
    </button>
  )
}

export default function MonEntreprise() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const ouvrirReglageRetraiteDepuisRadar = searchParams.get('ouvrir') === 'reglage-retraite'
  const { entrepriseId: entrepriseActiveId } = useEntrepriseActiveOptionnel()
  const { darkMode, toggleTheme } = useTheme()
  const demandeRegles = useRef(0)
  const demandeImpact = useRef(0)
  const [admin, setAdmin] = useState(null)
  const [entreprises, setEntreprises] = useState([])
  const [entrepriseId, setEntrepriseId] = useState(null)
  const [entreprise, setEntreprise] = useState(null)
  const [regles, setRegles] = useState({})
  const [historique, setHistorique] = useState([])
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState('')
  const [enCours, setEnCours] = useState(false)
  const [showFicheEmployeur, setShowFicheEmployeur] = useState(false)
  const [showPreferenceVoyants, setShowPreferenceVoyants] = useState(false)
  const ouvrirTempsTravailDepuisAlerte = searchParams.get('ouvrir') === 'temps-travail'
  const [showTempsTravail, setShowTempsTravail] = useState(ouvrirTempsTravailDepuisAlerte)

  /*  LES NOMS D'ONGLETS — la barre les APPLIQUE ; cette page n'a plus de
      réglage à eux (le crayon vit dans la barre, au survol de l'onglet),
      mais elle construit la MÊME liste : sans ça, sa propre barre
      afficherait « Employés » quand les autres pages disent
      « Collaborateurs ». Même source, donc même mot. */
  const { libelles } = useLibellesNavigation(entrepriseId)

  //  Édition en deux temps : on saisit, puis on CONFIRME en voyant l'ancienne
  //  valeur. Un écran qui écrase sans montrer ce qu'il remplace n'informe pas.
  const [edition, setEdition] = useState(null)
  const [confirmationModele, setConfirmationModele] = useState(false)
  /*  🚧 ROUND 185 — le modèle que l'utilisateur a cliqué.
      ⚠️ Avec trois propositions, « le modèle » n'est plus unique : confirmer
         doit appliquer CELUI QU'ON A CHOISI, pas le premier de la liste. */
  const [modeleChoisi, setModeleChoisi] = useState(null)
  //  Aperçu d'impact (protection (a) du §3.3) : chargé AVANT l'écriture.
  const [impact, setImpact] = useState(null)

  useEffect(() => {
    if (searchParams.get('ouvrir') !== 'fiche-employeur' || !entreprise) return
    setShowFicheEmployeur(true)
    const params = new URLSearchParams(searchParams)
    params.delete('ouvrir')
    setSearchParams(params, { replace: true })
  }, [searchParams, entreprise, setSearchParams])

  useEffect(() => {
    const courant = lireAdmin()
    if (!courant) {
      navigate('/login')
      return
    }
    setAdmin(courant)
  }, [navigate])

  //  ── 1) Les entreprises visibles ──────────────────────────────
  useEffect(() => {
    if (!admin) return
    let actif = true

    const charger = async () => {
      if (admin.role === 'super_admin') {
        const { data } = await supabase
          .from('enterprises')
          .select(CHAMPS_ENTREPRISE)
          .eq('is_active', true)
          .order('name')
        if (!actif) return
        const liste = data || []
        setEntreprises(liste)
        const choix =
          liste.find((ent) => ent.id === entrepriseActiveId)?.id
          || admin.selectedEnterprise?.id || admin.enterprise_id || liste[0]?.id || null
        setEntrepriseId((precedent) => precedent || choix)
        return
      }

      //  Un administrateur ordinaire ne choisit pas son entreprise ici : elle
      //  est portée par son compte. On la relit pour l'identité seulement.
      const id = admin.selectedEnterprise?.id || admin.enterprise_id || null
      if (!id) {
        if (actif) {
          setErreur('Aucune entreprise n’est rattachée à ce compte.')
          setChargement(false)
        }
        return
      }
      const { data } = await supabase
        .from('enterprises')
        .select(CHAMPS_ENTREPRISE)
        .eq('id', id)
        .maybeSingle()
      if (!actif) return
      const liste = data ? [data] : []
      setEntreprises(liste)
      setEntrepriseId(id)
    }

    charger()
    return () => { actif = false }
  }, [admin, entrepriseActiveId])

  const autorise = useMemo(
    () => (admin && entrepriseId ? accesAutorise(admin, entrepriseId, entreprises) : false),
    [admin, entrepriseId, entreprises],
  )

  //  ── 2) Identité + règles + historique ────────────────────────
  const chargerRegles = useCallback(async (id, demande) => {
    const [resolutions, histo] = await Promise.all([
      Promise.all(
        REGLES_AFFICHEES.map((regle) =>
          Regles.resoudre({ entrepriseId: id, cle: regle.cle }).catch(() => null),
        ),
      ),
      Regles.historique({ entrepriseId: id }).catch(() => []),
    ])
    if (demande !== demandeRegles.current) return
    const parCle = {}
    REGLES_AFFICHEES.forEach((regle, i) => { parCle[regle.cle] = resolutions[i] })
    setRegles(parCle)
    setHistorique(histo)
  }, [])

  useEffect(() => {
    if (!entrepriseId || !autorise) return
    let actif = true
    const demande = ++demandeRegles.current
    setChargement(true)
    setErreur('')

    ;(async () => {
      try {
        const { data } = await supabase
          .from('enterprises')
          .select(CHAMPS_ENTREPRISE)
          .eq('id', entrepriseId)
          .maybeSingle()
        if (!actif) return
        setEntreprise(data || null)
        await chargerRegles(entrepriseId, demande)
      } catch (e) {
        if (actif) setErreur(e?.message || 'Les règles n’ont pas pu être lues.')
      } finally {
        if (actif) setChargement(false)
      }
    })()

    return () => {
      actif = false
      if (demande === demandeRegles.current) demandeRegles.current += 1
    }
  }, [entrepriseId, autorise, chargerRegles])

  //  ── 3) Écriture ──────────────────────────────────────────────
  //  ── DATE D'EFFET, DÉCISION B0-a ─────────────────────────────
  //  ⚠️ `dateEffetAuLundi` REFUSE sans fuseau d'entreprise (throw). On ne
  //  remplace pas ce refus par la date UTC du jour : ce serait le repli
  //  silencieux que la décision interdit. Le motif est mémorisé et NOMMÉ.
  const [refusDateEffet, setRefusDateEffet] = useState('')

  /** La date d'effet du seuil, ou null si elle est refusée. */
  const calculerDateEffet = useCallback(() => {
    try {
      const date = dateEffetSeuil(entreprise?.timezone)
      setRefusDateEffet('')
      return date
    } catch (e) {
      //  Le refus est affiché, jamais contourné.
      setRefusDateEffet(e?.message || 'La date d’effet ne peut pas être calculée.')
      return null
    }
  }, [entreprise?.timezone])

  /** Ouvre une édition : sans date d'effet valide, l'écriture est refusée. */
  const saisirDateEffet = useCallback(() => calculerDateEffet(), [calculerDateEffet])

  const dateEffetModele = useMemo(() => calculerDateEffet(), [calculerDateEffet, confirmationModele]) // eslint-disable-line react-hooks/exhaustive-deps

  const appliquer = async ({ cle, valeur, dateEffet }) => {
    //  ⚠️ Une date d'effet REFUSÉE n'est jamais remplacée par un défaut.
    if (!dateEffet) {
      setErreur(refusDateEffet || 'Date d’effet indisponible : enregistrement refusé.')
      return
    }
    setEnCours(true)
    setErreur('')
    try {
      await Regles.ecrire({ entrepriseId, cle, valeur, dateEffet })
      await chargerRegles(entrepriseId, ++demandeRegles.current)
      setEdition(null)
      setConfirmationModele(false)
    } catch (e) {
      setErreur(e?.message || 'La règle n’a pas pu être enregistrée.')
    } finally {
      setEnCours(false)
    }
  }

  /*  🚧 ROUND 185 — LE MODÈLE SUIT LE PAYS, ET IL DIT CE QU'IL EST.
      ⚠️ Ce que cette section fait : elle propose un SEUIL D'ALERTE. Il ne
         change aucun montant, ne bloque rien, ne paie rien — c'est un
         confort de pilotage. L'écrire ici évite qu'on le confonde avec un
         seuil légal, ce que l'ancien libellé (« défaut du produit »)
         entretenait.
      ⚠️ Les propositions sont décalées sur la durée légale du pays : 40/44/48
         au Bénin, 35/39/43 pour un pays à 35 h. Le pays s'affiche à côté
         pour qu'on sache d'où sortent ces chiffres. */
  const semaineLegalePays = useMemo(() => {
    const code = entreprise?.country_code
    if (!code) return null
    const regle = reglesPays(code, DOMAINE_TEMPS).find((r) => r.cle === 'duree_hebdomadaire')
    const h = Number(regle?.valeur)
    return Number.isFinite(h) && h > 0 ? h : null
  }, [entreprise?.country_code])
  const propositions = useMemo(
    () => propositionsAlerte(semaineLegalePays),
    [semaineLegalePays],
  )
  const modele = propositions.propositions[0]
  const etatDuModele = statutModele({
    valeurRegle: regles.alerte_hebdo_heures?.valeur ?? null,
    modele,
  })

  // Le rail et le sélecteur de la feuille partagent le même périmètre.
  const changerEntreprise = (choix) => {
    if (admin?.role !== 'super_admin') return
    const id = typeof choix === 'string' ? choix : choix?.id
    if (!id || id === entrepriseId || !entreprises.some((ent) => ent.id === id)) return
    if (enCours) {
      setErreur('Attendez la fin de l’enregistrement avant de changer d’entreprise.')
      return
    }
    if ((edition || confirmationModele) && !window.confirm('Abandonner les modifications en cours et changer d’entreprise ?')) return
    demandeRegles.current += 1
    demandeImpact.current += 1
    setEntreprise(null)
    setRegles({})
    setHistorique([])
    setChargement(true)
    setEdition(null)
    setConfirmationModele(false)
    setImpact(null)
    setErreur('')
    setEntrepriseId(id)
  }

  const deconnexion = async () => {
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw error
    } catch (error) {
      console.error('Déconnexion :', error)
      setErreur('Déconnexion impossible. Réessayez dans un instant.')
      return
    }
    localStorage.removeItem('admin')
    localStorage.removeItem('last_enterprise_id')
    localStorage.removeItem('selected_enterprise_id')
    navigate('/login')
  }

  /*  ── LES NOMS D'ONGLETS ────────────────────────────────────────────
      La liste vient de la MÊME fabrique que la barre : un onglet ajouté au
      produit apparaît ici sans qu'on y touche, et un onglet masqué pour
      cette entreprise n'y est pas proposé.
      ⚠️ LES RUBRIQUES N'Y SONT PAS (consigne du 28/11 : « on ne modifie pas
      les rubriques seulement les onglets »). Elles servent de TITRES de
      groupe, jamais de cibles.
      ⚠️ Ce `useMemo` vit AVANT le `return null` ci-dessous : un hook placé
      après un retour conditionnel n'est pas appelé au premier rendu et
      React refuse alors de rendre l'écran (« more hooks than during the
      previous render »). Il ne dépend que de `admin`, qu'il sait lire. */
  const entreprisesRail = admin?.role === 'super_admin'
    ? entreprises
    : entreprises.filter((ent) => accesAutorise(admin, ent.id, entreprises))
  const entrepriseActive = entreprisesRail.find((ent) => ent.id === entrepriseId) || null

  //  ── Rendu ────────────────────────────────────────────────────
  if (!admin) return null

  const sections = sectionsNavAdmin({
    admin,
    moduleActif: (champ) => admin.role === 'super_admin' || Boolean(entrepriseActive?.[champ]),
    libelles,
  })
  const nomAdmin = `${admin.first_name || ''} ${admin.last_name || ''}`.trim()
    || admin.name || admin.email || 'Administrateur'
  const sidebar = <SidebarUnique
    sections={sections}
    //  Le crayon de renommage n'apparaît que pour qui peut l'utiliser.
    admin={admin}
    nomAdmin={nomAdmin}
    initialeAdmin={nomAdmin.charAt(0).toUpperCase()}
    darkMode={darkMode}
    surTheme={toggleTheme}
    surDeconnexion={deconnexion}
    entreprises={entreprisesRail}
    entrepriseActive={entrepriseActive}
    surEntreprise={changerEntreprise}
    vueConsolidee={false}
  />

  if (admin.role !== 'super_admin' && entrepriseId && entreprises.length && !autorise) {
    return (
      <CoqueAdmin sidebar={sidebar}>
      <main className="me-page">
        <div className="me-feuille">
          <span className="me-bande-motif" aria-hidden="true" />
          <RetourEntete />
          <div className="me-carte" role="alert">
            <h1>Accès refusé</h1>
            <p>Cette entreprise n’est pas rattachée à votre compte.</p>
          </div>
        </div>
      </main>
      </CoqueAdmin>
    )
  }

  const derniere = historique[0] || null

  return (
    <CoqueAdmin sidebar={sidebar}>
    <main className="me-page">
      <div className="me-feuille">
        <span className="me-bande-motif" aria-hidden="true" />

        <header className="me-tete">
          <div className="me-tete-texte">
            <div className="me-entete-commandes">
              <RetourEntete />
              <ReglageGeneralRetraiteEntreprise enterpriseId={entrepriseId} adminId={admin?.id} countryCode={entreprise?.country_code} ouvrirInitialement={ouvrirReglageRetraiteDepuisRadar} />
            </div>
            <p className="me-surtitre">En-Check · Réglages</p>
            <h1 className="me-titre">Mon entreprise</h1>
            <p className="me-sous-titre">
              Les règles de temps de travail qui s’appliquent ici, d’où elles
              viennent et depuis quand.
            </p>
          </div>

          <div className="me-tete-actions">
            <button type="button" className="me-bouton me-bouton--discret me-bouton--voyants" onClick={() => setShowPreferenceVoyants(true)} aria-label="Régler les voyants de notifications">
              <BellRing size={15} aria-hidden="true" />
              <span>Voyants</span>
            </button>
            <button
              type="button"
              className="me-bouton me-bouton--discret"
              onClick={() => setShowTempsTravail(true)}
              aria-label="Ouvrir les règles de temps de travail"
            >
              <Gauge size={15} aria-hidden="true" />
              <span>Temps de travail</span>
            </button>
            <button
              type="button"
              className="me-bouton"
              onClick={() => setShowFicheEmployeur(true)}
              aria-label="Ouvrir la fiche employeur"
            >
              Mes informations
            </button>
          </div>
        </header>

        {erreur && (
          <ErreurAffichee
            titre={erreur}
            surReessayer={() => {
              setErreur('')
              chargerRegles(entrepriseId, ++demandeRegles.current)
            }}
          />
        )}

        {/*  ⚠️ CE QUE LE PRODUIT SAIT VÉRIFIER POUR CE PAYS — ET CE QU'IL NE
             SAIT PAS. `couverturePays()` existait, testée, et ne s'affichait
             nulle part : l'utilisateur voyait des écrans qui « marchaient »
             sans savoir que 1 domaine sur 13, au Bénin, n'est pas vérifié. */}
        <CouverturePays pays={entreprise?.country_code || null} />

        {/* ── Identité : lecture seule, et on dit pourquoi ─────────── */}
        <section className="me-carte me-carte--identite" aria-label="Identité de l’entreprise">
          <h2 className="me-carte-titre">Identité</h2>
          <dl className="me-identite">
            <div><dt>Nom</dt><dd>{entreprise?.name || '—'}</dd></div>
            <div><dt>Code</dt><dd>{entreprise?.code || '—'}</dd></div>
            <div><dt>Pays</dt><dd>{entreprise?.country_code || 'non renseigné'}</dd></div>
            <div><dt>Devise</dt><dd>{entreprise?.currency || 'non renseignée'}</dd></div>
            <div><dt>Fuseau</dt><dd>{entreprise?.timezone || '—'}</dd></div>
          </dl>
          <p className="me-note">
            <Lock size={14} aria-hidden="true" /> Cette identité se modifie dans
            « Entreprises », réservé au super-administrateur. Ici, elle se lit.
          </p>
        </section>

        <ResumeQuotidienEntreprise key={entrepriseId} entrepriseId={entrepriseId} enCours={enCours} setEnCours={setEnCours} />

        {/* ── Règles de temps de travail + historique ───────────────── */}
        <section id="regles-temps-travail" className="me-carte me-carte--regles" aria-label="Règles de temps de travail">
          <div className="me-regles-corps">
            <div className="me-regles-principal">
              <h2 className="me-carte-titre">Règles de temps de travail</h2>
              <p className="me-note">
                <Info size={14} aria-hidden="true" /> Ce sont des paramètres
                d’entreprise, pas des obligations légales. Chaque changement crée
                une version : la précédente reste dans l’historique.
              </p>

              {chargement ? (
                <p className="me-vide">Chargement des règles…</p>
              ) : (
                <ul className="me-regles">
                  {REGLES_AFFICHEES.map((regle) => {
                    const resolution = regles[regle.cle]
                    const enEdition = edition?.cle === regle.cle
                    const etat = etatRegle(resolution)
                    const dateEffet = dateEffetCourte(resolution?.dateEffet)
                    return (
                      <li key={regle.cle} className={`me-regle me-regle--${etat}`}>
                        <span className="me-trait" aria-hidden="true" />

                        <div className="me-regle-texte">
                          <h3 className="me-regle-titre">{regle.libelle}</h3>
                          <p className="me-regle-aide">{regle.aide}</p>
                        </div>

                        <p className="me-regle-valeur">{formaterHeures(resolution?.valeur)}</p>

                        <div className="me-regle-origine">
                          <span className="me-tampon">{tamponOrigine(resolution)}</span>
                          {dateEffet ? (
                            <span className="me-regle-date">
                              {etat === 'entreprise' || etat === 'contrat'
                                ? 'depuis le '
                                : 'décidé le '}
                              {dateEffet}
                            </span>
                          ) : (
                            <span className="me-regle-date">contrôle indisponible</span>
                          )}
                        </div>

                        {!enEdition && (
                          <button
                            type="button"
                            className="me-bouton me-bouton--discret"
                            onClick={() => {
                              setConfirmationModele(false)
                              setImpact(null)
                              setEdition({
                                cle: regle.cle,
                                valeur: resolution?.valeur ?? '',
                                //  La date d'effet n'est pas saisie : elle est
                                //  calculée au lundi par la règle B0-a.
                                dateEffet: saisirDateEffet(),
                                confirme: false,
                              })
                            }}
                          >
                            Modifier
                          </button>
                        )}

                        {enEdition && (
                          <div className="me-edition">
                            <div className="me-edition-champs">
                              <label>
                                <span>Nouvelle valeur (heures)</span>
                                <input
                                  type="number"
                                  min="0.5"
                                  step="0.5"
                                  value={edition.valeur}
                                  onChange={(e) => setEdition({ ...edition, valeur: e.target.value, confirme: false })}
                                />
                              </label>
                              <label>
                                <span>À partir du lundi</span>
                                {/*  ⚠️ Non éditable : la date d'effet est
                                    calculée (B0-a, borne 04:00). La laisser
                                    saisir librement permettrait de viser une
                                    semaine déjà entamée — ce que la règle
                                    interdit. */}
                                <input
                                  type="text"
                                  value={dateEffetCourte(edition.dateEffet) || '—'}
                                  readOnly
                                  aria-readonly="true"
                                />
                                {/*  Un refus est DIT, jamais contourné. */}
                                {!edition.dateEffet && (
                                  <span className="me-note me-note--alerte" role="alert">
                                    {refusDateEffet || 'Date d’effet indisponible.'}
                                  </span>
                                )}
                                {edition.dateEffet && (
                                  <span className="me-note">
                                    C’est le lundi où la valeur commence à gouverner, à 04:00
                                    dans le fuseau de l’entreprise. Une confirmation en
                                    semaine vise le lundi suivant.
                                  </span>
                                )}
                              </label>
                            </div>

                            {/*  La confirmation montre ce qui sera remplacé. */}
                            <div className="me-confirmation">
                              <p>
                                Remplacer <strong>{formaterHeures(resolution?.valeur)}</strong> par{' '}
                                <strong>{formaterHeures(edition.valeur)}</strong> à partir du{' '}
                                <strong>{dateEffetCourte(edition.dateEffet) || '—'}</strong>.
                              </p>
                              <label className="me-case">
                                <input
                                  type="checkbox"
                                  checked={edition.confirme}
                                  onChange={async (e) => {
                                    const coche = e.target.checked
                                    demandeImpact.current += 1
                                    setEdition({ ...edition, confirme: coche })
                                    setImpact(null)
                                    if (!coche) return
                                    const valeur = Number(edition.valeur)
                                    if (!Number.isFinite(valeur)) return
                                    const demande = ++demandeImpact.current
                                    try {
                                      const resultat = await Regles.apercuImpact({
                                        entrepriseId,
                                        cle: regle.cle,
                                        valeur,
                                        date: edition.dateEffet,
                                      })
                                      if (demande === demandeImpact.current) setImpact(resultat)
                                    } catch {
                                      //  Pas d'aperçu : on n'en fabrique pas un.
                                      if (demande === demandeImpact.current) setImpact(null)
                                    }
                                  }}
                                />
                                <span>Je confirme ce changement</span>
                              </label>

                              {/*  Ce que le changement va remplacer, nommé, avant l'écriture. */}
                              {impact && (
                                <p className={impact.ecritureBloquee ? 'me-impact me-impact--bloque' : 'me-impact'}>
                                  {impact.valeursChangees === 0
                                    ? 'Aucune valeur personnelle ne serait remplacée.'
                                    : impact.valeursChangees === 1
                                      ? `1 employé verrait sa valeur remplacée (sur ${impact.employesConcernes} ayant une valeur personnelle).`
                                      : `${impact.valeursChangees} employés verraient leur valeur remplacée (sur ${impact.employesConcernes} ayant une valeur personnelle).`}
                                  {impact.dontVerrouillees > 0 && (
                                    <> {impact.dontVerrouillees} valeur{impact.dontVerrouillees > 1 ? 's sont verrouillées' : ' est verrouillée'}
                                      {impact.ecritureBloquee
                                        ? ' : l’enregistrement sera refusé. Un super-administrateur doit lever le verrou.'
                                        : '.'}</>
                                  )}
                                </p>
                              )}
                            </div>

                            <div className="me-actions">
                              <button
                                type="button"
                                className="me-bouton me-bouton--discret"
                                onClick={() => setEdition(null)}
                                disabled={enCours}
                              >
                                Annuler
                              </button>
                              <button
                                type="button"
                                className="me-bouton"
                                disabled={!edition.confirme || enCours || impact?.ecritureBloquee === true}
                                onClick={() =>
                                  appliquer({
                                    cle: regle.cle,
                                    valeur: edition.valeur === '' ? null : Number(edition.valeur),
                                    dateEffet: edition.dateEffet,
                                  })
                                }
                              >
                                Enregistrer
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            <aside className="me-historique-col" aria-label="Historique des règles">
              <h3 className="me-historique-titre">
                <History size={13} aria-hidden="true" /> Historique
              </h3>
              {historique.length === 0 ? (
                <p className="me-vide">
                  Aucune règle enregistrée. Tant qu’il n’y en a pas, l’alerte
                  retombe sur la valeur par défaut du produit et le dit.
                </p>
              ) : (
                <ol className="me-historique">
                  {historique.slice(0, 12).map((v) => {
                    const libelle = REGLES_AFFICHEES.find((r) => r.cle === v.cle)?.libelle || v.cle
                    return (
                      <li key={v.id}>
                        <span className="me-historique-date">
                          <Clock4 size={11} aria-hidden="true" />
                          {dateEffetCourte(v.dateEffet) || '—'}
                        </span>
                        <span className="me-historique-texte">
                          {libelle} : <strong>{formaterHeures(v.valeur)}</strong>
                          {v.employeId ? ' (personnel)' : ''}
                          {v.verrouille ? ' · verrouillée' : ''}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              )}
            </aside>
          </div>
        </section>

        {/* ── Modèle proposé (G4b) ─────────────────────────────────── */}
        <section className="me-carte me-carte--modele" aria-label="Modèle proposé">
          <h2 className="me-carte-titre">Seuil d’alerte hebdomadaire</h2>

          <div className="me-modele-corps">
            <p className="me-modele-grand">{formaterHeures(etatDuModele.valeur)}</p>

            <div className="me-modele-texte">
              <p className={`me-statut me-statut--${etatDuModele.statut_source}`}>
                {libelleStatutModele(etatDuModele.statut_source)}
              </p>
              {/*  🚧 CE QUE CETTE SECTION EST, ET CE QU'ELLE N'EST PAS.
                      ⚠️ Elle proposait « 48 h / 50 h — défaut du produit », deux
                         chiffres qui ne viennent d'aucun texte béninois. Elle
                         propose maintenant des paliers décalés sur la semaine
                         légale du pays, et elle dit à quoi ils servent : une
                         ALERTE, pas un seuil de déclenchement. */}
              <p className="me-note">
                <Info size={14} aria-hidden="true" /> Un <strong>seuil d’alerte</strong> :
                au-delà, une semaine est signalée dans la fiche employé. Il ne change
                aucun montant et ne bloque rien. Les heures supplémentaires, elles, se
                décomptent sur la semaine légale du pays.
              </p>
              <p className="me-note">
                <Info size={14} aria-hidden="true" /> Pays :{' '}
                <strong>{entreprise?.country_code || 'non renseigné'}</strong>
                {semaineLegalePays
                  ? ` — semaine légale de ${semaineLegalePays} h. Les propositions partent de là.`
                  : ' — ce pays ne déclare pas sa durée hebdomadaire dans sa fiche. Les propositions ci-dessous sont celles du produit, pas les siennes.'}
              </p>
              <div className="me-modele-liste">
                {propositions.propositions.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`me-bouton ${i === 0 ? '' : 'me-bouton--discret'}`}
                    disabled={enCours}
                    onClick={() => {
                      setConfirmationModele(true)
                      setModeleChoisi(p)
                    }}
                  >
                    Utiliser le modèle {p.heures} h
                  </button>
                ))}
              </div>

            </div>
          </div>

          {confirmationModele && (
            <div className="me-confirmation">
              <p>
                Appliquer <strong>{(modeleChoisi || modele).heures} h</strong> au seuil d’alerte
                hebdomadaire, à partir du <strong>{dateEffetCourte(dateEffetModele) || '—'}</strong>. Un
                changement d’avis est possible : chaque version reste dans
                l’historique.
              </p>
              <div className="me-actions">
                <button
                  type="button"
                  className="me-bouton me-bouton--discret"
                  onClick={() => { setConfirmationModele(false); setModeleChoisi(null) }}
                  disabled={enCours}
                >
                  Annuler
                </button>
                <button
                  type="button"
                  className="me-bouton"
                  disabled={enCours || !dateEffetModele}
                  onClick={() =>
                    appliquer({
                      cle: 'alerte_hebdo_heures',
                      valeur: (modeleChoisi || modele).heures,
                      dateEffet: dateEffetModele,
                    })
                  }
                >
                  <Check size={15} aria-hidden="true" /> Confirmer l’application
                </button>
              </div>
            </div>
          )}

          {etatDuModele.statut_source === 'applique' && (
            <p className="me-note">
              <ShieldCheck size={14} aria-hidden="true" /> Ce modèle est bien celui
              en vigueur. Il reste modifiable ci-dessus, réglage par réglage.
            </p>
          )}

        </section>

<footer className="me-pied">
          {derniere ? (
            <p className="me-pied-texte">
              Dernière écriture : <strong>{dateEffetCourte(derniere.dateEffet) || '—'}</strong>
              {' · '}
              {formaterHeures(derniere.valeur)}
            </p>
          ) : (
            <p className="me-pied-texte">Aucune écriture enregistrée pour l’instant.</p>
          )}
        </footer>
      </div>
    </main>

    {showPreferenceVoyants && <PreferenceVoyantsModal adminId={admin.id} onClose={() => setShowPreferenceVoyants(false)} />}
    {showTempsTravail && entrepriseId && (
      <TempsDeTravailModale
        entrepriseId={entrepriseId}
        nomEntreprise={entreprise?.name || ''}
        onClose={() => setShowTempsTravail(false)}
      />
    )}
    {showFicheEmployeur && entreprise && (
      <FicheEmployeurModal
        entreprise={entreprise}
        /*  L'entreprise affichée est déjà celle du compte connecté (admin
            ordinaire) ou celle choisie par le super-admin : elle peut donc
            éditer ses propres informations. */
        canEdit={true}
        onClose={() => setShowFicheEmployeur(false)}
        onSaved={async () => {
          setShowFicheEmployeur(false)
          if (!entrepriseId) return
          const { data } = await supabase
            .from('enterprises')
            .select(CHAMPS_ENTREPRISE)
            .eq('id', entrepriseId)
            .maybeSingle()
          setEntreprise(data || null)
        }}
      />
    )}
    </CoqueAdmin>
  )
}
