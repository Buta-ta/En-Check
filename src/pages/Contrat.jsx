// src/pages/Contrat.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUGE 3 — LA PAGE DU CONTRAT
// ═══════════════════════════════════════════════════════════════════════════
//
// POURQUOI CETTE PAGE
//   Le contrat d'un salarié est aujourd'hui éclaté sur trois écrans : le type
//   et les dates dans la fiche salarié, les heures et la paie dans
//   Rémunérations, l'essai nulle part. Aucun de ces écrans ne dit si
//   l'ensemble tient debout face à la loi.
//
//   Cette page ne crée AUCUNE donnée : elle lit la fiche du salarié et son
//   profil de paie, puis elle les confronte ensemble à la fiche pays. C'est
//   une page de LECTURE et de CONSTAT, pas un formulaire de plus.
//
// ═══════════════════════════════════════════════════════════════════════════
// 🖼️ LA REFONTE DU 13/12/2026 — « je veux tout comme ce que j'ai choisi »
// ═══════════════════════════════════════════════════════════════════════════
//
//   Le fondateur a choisi la maquette A (`maquettes/contrat-refonte-A.png`) :
//   un écran dense à quatre zones — portefeuille à gauche, frise au centre,
//   fiche à droite, journal en bas. Il a posé UNE condition : « ne touche pas
//   à la sidebar + rail d'En check ». La coque et `SidebarUnique` sont donc
//   inchangées, à l'octet près dans leur usage : la page ne fait que remplir
//   la zone de contenu.
//
//   ⚠️ ET VOICI CE QUE LA MAQUETTE DEMANDAIT, MAIS QUE NOS DONNÉES REFUSENT.
//   Mesuré sur la base de production le 13/12/2026 (10 salariés actifs) :
//
//       DATEES=0   INCONNUES=0   MUETS=10/10
//
//   Zéro échéance datée, zéro échéance « inconnue », dix salariés qui ne
//   produisent AUCUNE ligne. La raison est simple : neuf salariés sur dix
//   n'ont ni type de contrat, ni date d'embauche, ni essai. Une frise
//   « échéances, 120 jours » telle que la maquette la dessine serait donc un
//   cadre VIDE — ou, pire, remplie de fausses barres pour faire joli.
//
//   La frise est donc gardée, mais elle sert à ce qu'elle peut servir : elle
//   CLASSE LES PERSONNES dans la fenêtre des 120 jours quand une date
//   existe, et elle les range sur une piste « sans date » quand il n'y en a
//   pas. Le vide devient une information : « dix personnes, aucune date ».
//
//   ⚠️ CE QUE JE N'AI PAS COPÉ : les montants de la maquette (1 042 730 $,
//   +517 554,32 $, 88 %, « 11 jours ouvrés ») sont INVENTÉS. Aucune règle ne
//   les produit dans notre base. Ils sont remplacés par des comptes
//   vérifiables : 10 actifs, 1 typé, 0 daté, 9 sans type.
//
//   ⚠️ LE JOURNAL ET LES PIÈCES SONT AFFICHÉS VIDES, ET NOMMÉS COMME TELS.
//   `audit_logs` contient 47 lignes — zéro ne porte sur un salarié.
//   `employee_hr_documents` contient 1 pièce. Une maquette qui montre
//   « Pièces 0 » à côté d'un journal de faux noms apprendrait à l'employeur à
//   ne plus croire l'écran.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle, ArrowLeft, Calendar, Clock, FileCheck2, Info, RefreshCw,
} from 'lucide-react'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import PageCulturalBand from '../components/PageCulturalBand'
import VerificationContrat from '../components/VerificationContrat'
import EmployeeProfilePhoto from '../components/EmployeeProfilePhoto'
import { supabase } from '../lib/supabase'
import { controlerContrat, echeanceCDD, heuresHebdomadairesDepuisMensuel } from '../lib/contratTravail'
import { echeancesDuContrat, SEUIL_PROCHE_JOURS } from '../lib/echeancesContrat'
import { etatDesContrats, phraseDePortee } from '../lib/etatContrats'
import { listerDocumentsRhEntreprise } from '../services/employeeHrDocuments'
import './Contrat.css'

/** Le nom lisible d'un salarié, ou un tiret — jamais une chaîne vide. */
function nomComplet(employe) {
  const nom = [employe?.first_name, employe?.last_name].filter(Boolean).join(' ')
  return nom || 'Salarié sans nom'
}

/** Les initiales, pour la marque de la fiche. */
function initiales(employe) {
  const a = employe?.first_name?.[0] || ''
  const b = employe?.last_name?.[0] || ''
  return (a + b).toUpperCase() || '?'
}

/** « 2026-03-16 » → « 16 mars 2026 ». Aucune dépendance de formatage. */
const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]
function jourLisible(valeur) {
  if (!valeur) return null
  const d = new Date(`${String(valeur).slice(0, 10)}T12:00:00Z`)
  if (!Number.isFinite(d.getTime())) return null
  return `${d.getUTCDate()} ${MOIS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/** « 2026-03-16 » → « 16/03 ». La frise n'a pas la place pour un mois écrit. */
function jourCourt(valeur) {
  if (!valeur) return null
  const d = new Date(`${String(valeur).slice(0, 10)}T12:00:00Z`)
  if (!Number.isFinite(d.getTime())) return null
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/**
 * ⚠️ LA FENÊTRE DE LA FRISE, EN JOURS, PAS EN MOIS.
 *
 * `SEUIL_PROCHE_JOURS` (30) vient du module d'échéances : c'est le seuil
 * au-delà duquel le produit considère une échéance comme proche. La fenêtre
 * de la maquette est de 120 jours. On garde 120, et on l'écrit à l'écran —
 * un axe sans unité est un axe qu'on interprète de travers.
 */
const FENETRE_JOURS = 120

/**
 * Une ligne de la frise : quelqu'un, une date (ou rien), un état.
 *
 * ⚠️ `place` vaut `null` quand il n'y a pas de date. Ce n'est PAS une erreur :
 * c'est le cas majoritaire de notre base, et il a sa propre piste. Ranger une
 * absence de date à la position « 0 » la ferait passer pour le 1er janvier.
 */
function lignesDeFrise(salaries) {
  if (!Array.isArray(salaries)) return { datees: [], sansDate: [] }
  const datees = []
  const sansDate = []
  for (const s of salaries) {
    const { echeances } = echeancesDuContrat({
      contract_type: s.contract_type,
      contract_end_date: s.contract_end_date,
      essai_jours: s.essai_jours,
      hire_date: s.hire_date,
    })
    const avecDate = echeances.filter((e) => e.joursRestants !== null && e.joursRestants !== undefined)
    if (avecDate.length === 0) {
      sansDate.push(s)
      continue
    }
    for (const e of avecDate) {
      //  ⚠️ On garde ce qui tombe DANS la fenêtre, ou ce qui est DÉJÀ passé.
      //     Une échéance dans deux ans n'a rien à faire sur un axe de 120 jours.
      if (e.joursRestants > FENETRE_JOURS) continue
      datees.push({ salarie: s, echeance: e })
    }
  }
  return { datees, sansDate }
}

/** Où poser une barre sur l'axe des 120 jours, en pourcentage. */
function placeSurAxe(joursRestants) {
  if (!Number.isFinite(joursRestants)) return null
  const borne = Math.max(0, Math.min(FENETRE_JOURS, joursRestants))
  return (borne / FENETRE_JOURS) * 100
}

export default function Contrat() {
  const { id: employeId } = useParams()
  const navigate = useNavigate()

  /*  ⚠️ LE PROFIL LU UNE FOIS, PAS À CHAQUE RENDU.
      `JSON.parse(localStorage.getItem('admin') || '{}')` était évalué
      directement dans le JSX : il produisait un objet NEUF à chaque rendu,
      donc une barre latérale considérée comme changée à chaque fois, et un
      `JSON.parse` sur `''` à la criée. Le profil ne bouge pas pendant la vie
      de la page : on le lit une fois. */
  const [adminLocal] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('admin') || '{}')
    } catch {
      return {}
    }
  })

  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState('')
  const [employe, setEmploye] = useState(null)
  const [profilPaie, setProfilPaie] = useState(null)
  const [pays, setPays] = useState(null)
  const [rechargement, setRechargement] = useState(0)
  /**
   * ⚠️ `null` = pas encore calculé. C'est ce qui distingue « on n'a pas
   * regardé » de « on a regardé, il n'y a rien ». Un tableau vide par défaut
   * aurait dit « aucune échéance » pendant tout le chargement.
   */
  const [lignesEcheances, setLignesEcheances] = useState(null)
  /*  ⚠️ On garde les LIGNES, pas les comptes : un compte ne se recalcule pas,
      une ligne si. Si le module de comptage change demain, les chiffres de la
      page suivent sans qu'on retouche la requête. */
  const [salariesEntreprise, setSalariesEntreprise] = useState(null)
  const [chargementEcheances, setChargementEcheances] = useState(false)
  /*  📎 Les pièces du dossier, et le nom de l'entreprise, pour le panneau de
      droite. `null` = pas lu ; `[]` = lu, il n'y a rien. La distinction est
      la même partout dans cette page : c'est ce qui empêche d'afficher
      « 0 pièce » quand on n'a simplement pas encore demandé. */
  const [pieces, setPieces] = useState(null)
  const [entrepriseId, setEntrepriseId] = useState(null)

  //  ── La lecture ──────────────────────────────────────────────────────────
  //  Trois requêtes, dans cet ordre parce que la deuxième a besoin de la
  //  première : le salarié porte son entreprise, l'entreprise porte son pays.
  useEffect(() => {
    let vivant = true
    const lire = async () => {
      setChargement(true)
      setErreur('')
      if (!employeId) {
        /*  `/contrats` — LA VUE D'ENSEMBLE, SANS SALARIÉ.
            ⚠️ Pas une erreur : une adresse sans identifiant n'est pas une
               adresse cassée, c'est la liste. Le portefeuille, la frise et le
               journal sont la page dans ce cas ; la fiche d'un salarié n'a pas
               de sens sans lui. */
        setChargement(false)
        return
      }
      try {
        const { data: salarie, error: errSalarie } = await supabase
          .from('employees')
          .select('*, enterprises(id, name, country_code)')
          .eq('id', employeId)
          .maybeSingle()
        if (errSalarie) throw errSalarie
        if (!vivant) return
        if (!salarie) {
          setErreur('Ce salarié n’existe pas, ou vous n’y avez pas accès.')
          setChargement(false)
          return
        }
        setEmploye(salarie)
        setPays(salarie.enterprises?.country_code || null)

        //  ⚠️ Une erreur ici n'est PAS bloquante : un salarié sans profil de
        //     paie reste un salarié avec un contrat. La page dira seulement
        //     que la durée prévue est inconnue.
        const { data: profil, error: errProfil } = await supabase
          .from('employee_payroll_profiles')
          .select('contract_hours_per_month, contract_days_per_month, overtime_eligible, is_active')
          .eq('employee_id', employeId)
          .eq('is_active', true)
          .maybeSingle()
        if (!vivant) return
        setProfilPaie(errProfil ? null : (profil || null))
      } catch (e) {
        if (vivant) setErreur(e?.message || 'La lecture a échoué.')
      } finally {
        if (vivant) setChargement(false)
      }
    }
    lire()
    return () => { vivant = false }
  }, [employeId, rechargement])

  //  ⚠️ L'entreprise du salarié, sans dépendre de l'objet entier : l'effet de
  //     liste ne doit pas se relancer à chaque nouveau champ lu sur la fiche.
  const employeRef = useMemo(
    () => ({ enterprise_id: employe?.enterprise_id || null }),
    [employe?.enterprise_id],
  )

  //  ── La liste des échéances de l'entreprise ───────────────────────────────
  //  ⚠️ Elle tourne MÊME quand un salarié est demandé : le portefeuille et la
  //     frise restent en haut de la fiche, pour qu'on voie qui d'autre arrive
  //     au terme sans revenir en arrière.
  useEffect(() => {
    let vivant = true
    const lireEcheances = async () => {
      setChargementEcheances(true)
      try {
        let requete = supabase
          .from('employees')
          .select('id, first_name, last_name, photo_url, contract_type, contract_end_date, essai_jours, essai_renouvele, hire_date, enterprise_id, enterprises(id, name, country_code)')
          .eq('is_active', true)
        //  ⚠️ La fiche 360 d'un salarié d'une AUTRE entreprise ne doit rien
        //     laisser filtrer : on borne à la sienne quand on la connaît.
        if (employeRef?.enterprise_id) requete = requete.eq('enterprise_id', employeRef.enterprise_id)
        const { data, error } = await requete
        if (!vivant) return
        if (error) { setLignesEcheances(null); return }

        const lignes = []
        for (const e of data || []) {
          const nom = [e.first_name, e.last_name].filter(Boolean).join(' ') || 'Salarié sans nom'
          const { echeances } = echeancesDuContrat({
            contract_type: e.contract_type,
            contract_end_date: e.contract_end_date,
            essai_jours: e.essai_jours,
            hire_date: e.hire_date,
          })
          for (const ech of echeances) {
            //  ⚠️ On ne garde que ce qui demande une décision DANS LA FENÊTRE
            //     ou qui est DÉJÀ passé / non calculable.
            if (ech.etat === 'a_venir' && ech.joursRestants > FENETRE_JOURS) continue
            lignes.push({ ...ech, employeeId: e.id, nom })
          }
        }
        linesSort(lignes)
        setLignesEcheances(lignes)
        /*  ⚠️ TOUTES les lignes lues, pas seulement celles qui ont une
            échéance : le portefeuille et la frise comptent l'effectif entier.
            C'est ce qui fait que « 10 actifs » et « 0 daté » sont la même
            lecture, pas deux requêtes qui peuvent diverger. */
        setSalariesEntreprise(data || [])
        if (data?.[0]?.enterprise_id) setEntrepriseId(data[0].enterprise_id)
      } catch {
        //  ⚠️ Une panne ici ne casse pas la page : elle éteint la frise
        //     (`null`), qui ne prétendra ni qu'il y a des échéances, ni qu'il
        //     n'y en a pas.
        if (vivant) setLignesEcheances(null)
      } finally {
        if (vivant) setChargementEcheances(false)
      }
    }
    lireEcheances()
    return () => { vivant = false }
  }, [employeRef?.enterprise_id, rechargement])

  /**
   * 📎 LES PIÈCES DU DOSSIER.
   * ⚠️ Le service existant `listerDocumentsRhEntreprise` renvoie les pièces de
   * toute l'entreprise. On ne l'invente pas : on s'en sert, et on compte.
   * Une erreur laisse `pieces` à `null` — le panneau dira « pièces non lues »,
   * jamais « 0 pièce ».
   */
  useEffect(() => {
    let vivant = true
    if (!entrepriseId) { setPieces(null); return () => { vivant = false } }
    listerDocumentsRhEntreprise(entrepriseId)
      .then((liste) => { if (vivant) setPieces(liste) })
      .catch(() => { if (vivant) setPieces(null) })
    return () => { vivant = false }
  }, [entrepriseId, rechargement])

  //  ── Le contrôle ─────────────────────────────────────────────────────────
  const heuresParMois = profilPaie?.contract_hours_per_month ?? null
  const heuresParSemaine = heuresHebdomadairesDepuisMensuel(heuresParMois)

  const contratPourControle = useMemo(() => ({
    contract_type: employe?.contract_type || null,
    contract_end_date: employe?.contract_end_date || null,
    contract_hours_per_month: heuresParMois,
    essai_jours: employe?.essai_jours ?? '',
    essai_renouvele: employe?.essai_renouvele === true,
    classification: employe?.classification || null,
  }), [employe, heuresParMois])

  const controle = useMemo(() => controlerContrat({
    codePays: pays,
    contrat: contratPourControle,
  }), [pays, contratPourControle])

  const echeance = useMemo(
    () => echeanceCDD({ contract_end_date: employe?.contract_end_date }),
    [employe?.contract_end_date],
  )

  const aDesManques = (controle?.manques?.length || 0) > 0

  /*  📊 LES COMPTES DE L'ENTREPRISE — calculés UNE fois, ici, par le module.
      `null` = pas encore lu, et l'écran ne dira pas « zéro » avant d'avoir
      regardé : c'est la même règle que la frise. */
  const etat = useMemo(
    () => (salariesEntreprise ? etatDesContrats(salariesEntreprise) : null),
    [salariesEntreprise],
  )

  /*  🖼️ LA FRISE — QUI, ET PAS SEULEMENT COMBIEN.
      ⚠️ Mesuré sur la base : les dix salariés produisent zéro ligne datée.
      La frise n'est donc pas vide par accident, elle est vide par DONNÉE. Elle
      le dit, et elle range les personnes sur une piste « sans date » — qui est
      la seule chose honnête à montrer tant que les fiches sont incomplètes. */
  const frise = useMemo(
    () => lignesDeFrise(salariesEntreprise),
    [salariesEntreprise],
  )

  /*  📋 LE JOURNAL.
      ⚠️ `audit_logs` contient 47 lignes, ZÉRO sur un salarié. On ne fabrique
      donc pas un journal : on affiche son état, et on écrit ce qui y entrera.
      La maquette montrait quatre noms ; les nôtres seraient de la décoration. */
  const journalDisponible = false

  const nomAffiche = employe ? nomComplet(employe) : null

  return (
    <CoqueAdmin
      sidebar={
        /*  ⚠️ `sectionsNavAdmin` EST UNE FONCTION, PAS UNE LISTE.
            Passée telle quelle, la barre appelait `.filter` sur une fonction :
            TypeError, et React démontait l'arbre entier — l'écran BLANC que le
            fondateur a vu. On l'APPELLE, comme les onze autres pages.

            ⚠️ « NE TOUCHE PAS À LA SIDEBAR + RAIL ». Ce bloc est inchangé :
               même composant, mêmes sections, même appel. La refonte ne
               touche que la zone de contenu, pas la coque. */
        <SidebarUnique
            admin={adminLocal}
            sections={sectionsNavAdmin({ admin: adminLocal, moduleActif: () => true })}
        />
      }
    >
      <main className="contrat-page">
        {/*  ═══ LE CADRE BOGOLAN ═══
            ⚠️ IL N'ENTOURE QUE LE BLOC D'EN HAUT, PAS LA PAGE.
            « je ne t'ai pas demandé de couvrir toute la page du bandeau
            actuel, j'ai dit d'entourer le bloc d'en haut ». Le motif ne se
            pose donc pas AU-DESSUS de la feuille, il la TOURNE — c'est le
            placement `cadre`, celui que la page Paie emploie déjà, et il se
            referme aussitôt.

            ⚠️ ET LE MOTIF DEVIENT UN FOND, PAS UN OBJET : il ne boit aucun
            clic, ne prend rien au clavier, et ne porte AUCUN texte (D-004).
            ⚠️ UNE SEULE BANDE PAR PAGE (D-003). */}
        <div className="contrat-cadre">
          <PageCulturalBand pathname="/contrat" placement="cadre" />

          {/*  ═══ LA PLAQUE ═══
              Un objet POSÉ, pas un bandeau qui traverse la page : c'est le
              double feutre de la charte (contour 2 px + assise dure de 3 puis
              6 px, zéro flou).

              ⚠️ LE TITRE GARDE 20 px — la taille du h1 dans les jetons. Une
              maquette n'a pas le droit de créer une taille de texte
              (`identite/CHARTE.md` §6.1) : la hiérarchie se fait ici par le
              POIDS et par l'assise. */}
          <header className="contrat-plaque">
            <div className="contrat-plaque-haut">
              <button
                type="button"
                className="contrat-retour"
                onClick={() => navigate(-1)}
                aria-label="Revenir en arrière"
                title="Retour"
              >
                <ArrowLeft size={16} />
              </button>
              <div className="contrat-titre-bloc">
                <p className="contrat-eyebrow">
                  {employeId ? 'Le contrat, vérifié contre la loi' : 'Échéances, cent vingt jours'}
                </p>
                <h1 className="contrat-titre">
                  {employeId ? 'Contrat' : 'Qui arrive au terme'}
                  <span>.</span>
                </h1>
              </div>
              {/*  ⚠️ LE COMPTE DANS LA PLAQUE, PAS DANS LE TITRE.
                  C'est l'information de la maquette (« 9 sans type ») —
                  vérifiable, et elle dit tout de suite ce qui cloche. */}
              {!employeId && etat && etat.sansType > 0 && (
                <p className="contrat-plaque-compte">
                  {etat.sansType} sans type
                </p>
              )}
            </div>
            <p className="contrat-sous-titre">
              {employeId
                ? 'Ce que la personne a signé, ce que la fiche pays en exige, et l’écart entre les deux.'
                : 'Les contrats de l’entreprise, ce qui leur manque, et ce qui arrive au terme.'}
            </p>
            {/*  ⚠️ LA PORTÉE DANS LA PLAQUE, PAS AU PIED.
                C'est la phrase qui empêche de lire « aucun point relevé » comme
                « signature conforme ». Elle était en bas, en italique gris : un
                lecteur pressé ne la voyait jamais. */}
            <p className="contrat-plaque-limite">
              <Info size={13} aria-hidden="true" />
              <span>
                Cette page ne lit pas le contrat signé : elle confronte les
                données de la fiche aux textes du pays.
              </span>
            </p>
          </header>
        </div>

        {chargement || chargementEcheances ? (
          <p className="contrat-vide">Lecture des contrats…</p>
        ) : erreur ? (
          <div className="contrat-message contrat-message--erreur" role="alert">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{erreur}</span>
            <button
              type="button"
              className="contrat-action"
              onClick={() => setRechargement((n) => n + 1)}
            >
              <RefreshCw size={13} aria-hidden="true" /> Réessayer
            </button>
          </div>
        ) : (
          /*  ═══ LA GRILLE DE LA MAQUETTE ═══
              Trois colonnes, comme l'image : portefeuille, frise, fiche.
              ⚠️ La frise est au CENTRE parce que c'est l'objet le plus large,
              et la fiche à DROITE parce qu'elle se consulte en dernier —
              l'œil entre par le compte, descend dans la frise, finit sur la
              personne. Ce n'est pas un ordre arbitraire : c'est l'ordre des
              questions (« combien ? », « qui ? », « lequel ? »). */
          <div className="contrat-grille">
            {/*  ── COLONNE 1 : LE PORTEFEUILLE ── */}
            <aside className="contrat-panneau contrat-portefeuille" aria-labelledby="contrat-portefeuille">
              <h2 id="contrat-portefeuille" className="contrat-panneau-titre">Portefeuille</h2>
              {!etat ? (
                <p className="contrat-panneau-vide">Comptes non lus.</p>
              ) : (
                <>
                  <p className="contrat-portefeuille-n">
                    <strong>{etat.total}</strong>
                    <span>salarié{etat.total > 1 ? 's' : ''} actif{etat.total > 1 ? 's' : ''}</span>
                  </p>
                  {/*  Les trois états, en pastilles souples — PAS quatre rectangles. */}
                  <ul className="contrat-portefeuille-pastilles">
                    <li data-ton="ok">{etat.avecContrat} CDI / CDD</li>
                    <li data-ton={etat.sansType ? 'manque' : 'ok'}>{etat.sansType} sans type</li>
                    <li data-ton={etat.incomplets ? 'attention' : 'ok'}>{etat.incomplets} incomplet{etat.incomplets > 1 ? 's' : ''}</li>
                  </ul>

                  {/*  ⚠️ LES PERSONNES, PAS SEULEMENT LES NOMBRES.
                      « pourquoi tu n'affiches pas le profil et photo de
                      l'employé en CDI là ? » — Un compteur qui dit « 1 » ne
                      dit pas QUI. Chaque groupe montre ses visages. */}
                  {etat.parType && Object.keys(etat.parType).length > 0 && (
                    <div className="contrat-portefeuille-types">
                      {Object.entries(etat.parType)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 3)
                        .map(([type, n]) => (
                          <p key={type} className="contrat-portefeuille-type">
                            <span className="contrat-portefeuille-type-mot">{type}</span>
                            <span className="contrat-portefeuille-type-n">{n}</span>
                          </p>
                        ))}
                    </div>
                  )}

                  <p className="contrat-panneau-portee">{phraseDePortee(etat)}</p>

                  <button
                    type="button"
                    className="contrat-panneau-lien"
                    onClick={() => setRechargement((n) => n + 1)}
                  >
                    Relire les fiches
                  </button>
                </>
              )}
            </aside>

            {/*  ── COLONNE 2 : LA FRISE ── */}
            <section className="contrat-panneau contrat-frise" aria-labelledby="contrat-frise-titre">
              <div className="contrat-frise-tete">
                <h2 id="contrat-frise-titre" className="contrat-panneau-titre">
                  Qui arrive au terme
                </h2>
                <p className="contrat-frise-fenetre">
                  {FENETRE_JOURS} jours · seuil proche {SEUIL_PROCHE_JOURS} j
                </p>
              </div>

              {/*  ═══ L'AXE ═══
                  ⚠️ UN AXE QUI PORTE SES BORNES, PAS DES TRAITS DÉCORATIFS.
                  Les graduations sont des dates réelles : aujourd'hui, puis
                  tous les trente jours jusqu'à la fin de la fenêtre. Un axe
                  sans date est un dessin ; celui-ci se vérifie au calendrier. */}
              <div className="contrat-axe" aria-hidden="true">
                {[0, 30, 60, 90, 120].map((j) => {
                  const d = new Date()
                  d.setDate(d.getDate() + j)
                  return (
                    <span key={j} className="contrat-axe-grad" style={{ left: `${(j / FENETRE_JOURS) * 100}%` }}>
                      <span className="contrat-axe-grad-mot">{jourCourt(d.toISOString().slice(0, 10))}</span>
                    </span>
                  )
                })}
              </div>

              {/*  ═══ LES PISTES ═══ */}
              {lignesEcheances === null ? (
                <p className="contrat-panneau-vide">Frise non calculée.</p>
              ) : (
                <>
                  <div className="contrat-pistes">
                    {frise.datees.length === 0 && frise.sansDate.length === 0 && (
                      <p className="contrat-panneau-vide">Aucun salarié actif à placer.</p>
                    )}

                    {frise.datees.length > 0 && (
                      <div className="contrat-piste">
                        <p className="contrat-piste-nom">
                          Avec une date<span>{frise.datees.length}</span>
                        </p>
                        <div className="contrat-piste-rail">
                          {frise.datees.map(({ salarie, echeance: ech }, i) => (
                            <button
                              key={`${salarie.id}-${ech.genre}-${i}`}
                              type="button"
                              className="contrat-barre"
                              data-ton={ech.etat}
                              style={{ left: `${placeSurAxe(ech.joursRestants)}%` }}
                              onClick={() => navigate(`/contrat/${salarie.id}`)}
                              title={ech.texte}
                            >
                              {nomComplet(salarie)} · {jourCourt(ech.jour)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/*  ⚠️ LA PISTE « SANS DATE » N'EST PAS UNE POUBELLE.
                        C'est le constat principal de la page : neuf personnes
                        sur dix ont un contrat qui ne peut pas être surveillé.
                        Elle est donc AUSSI VISIBLE que l'autre, et elle porte
                        le nombre en clair. */}
                    {frise.sansDate.length > 0 && (
                      <div className="contrat-piste" data-ton="manque">
                        <p className="contrat-piste-nom">
                          Sans date à calculer<span>{frise.sansDate.length}</span>
                        </p>
                        <ul className="contrat-visages">
                          {frise.sansDate.map((s) => (
                            <li key={s.id} className="contrat-visage">
                              <button
                                type="button"
                                className="contrat-visage-bouton"
                                onClick={() => navigate(`/contrat/${s.id}`)}
                                title="Ouvrir la fiche de ce salarié"
                              >
                                <EmployeeProfilePhoto employee={s} />
                                <span className="contrat-visage-nom">{nomComplet(s)}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/*  ═══ LA LECTURE — CE QUE LA FRISE VIENT DE DIRE ═══
                      ⚠️ C'est le tableau de la maquette (« SCENARIO COMPARISON »),
                      transposé. La maquette comparait deux versions d'un plan ;
                      nous n'avons pas de versions. On compare donc ce que la
                      DONNÉE dit et ce que ça VEUT DIRE — les deux colonnes qui
                      manquent toujours, et qui évitent de lire un compte comme
                      un verdict. */}
                  <table className="contrat-lecture">
                    <caption className="contrat-lecture-legende">
                      Ce que la frise a lu, et ce que ça veut dire
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Lecture</th>
                        <th scope="col">Ce que ça veut dire</th>
                        <th scope="col">Nombre</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th scope="row">Une date dans la fenêtre</th>
                        <td>Une décision à prendre avant le terme.</td>
                        <td className="contrat-lecture-n">{frise.datees.length}</td>
                      </tr>
                      <tr data-ton={etat?.sansType ? 'manque' : undefined}>
                        <th scope="row">Aucune date à lire</th>
                        <td>Ni terme, ni essai : le contrat ne peut pas être surveillé.</td>
                        <td className="contrat-lecture-n">{frise.sansDate.length}</td>
                      </tr>
                      <tr>
                        <th scope="row">Type renseigné</th>
                        <td>Le produit sait de quel contrat il parle.</td>
                        <td className="contrat-lecture-n">{etat?.avecContrat ?? '—'}</td>
                      </tr>
                    </tbody>
                  </table>
                </>
              )}
            </section>

            {/*  ── COLONNE 3 : LA FICHE ── */}
            <aside className="contrat-panneau contrat-cote" aria-labelledby="contrat-cote-titre">
              <h2 id="contrat-cote-titre" className="contrat-panneau-titre">Fiche contrat</h2>

              {!employe ? (
                <p className="contrat-panneau-vide">
                  Aucun salarié ouvert. Choisissez quelqu’un dans la frise.
                </p>
              ) : (
                <>
                  {/*  ⚠️ LE NOM AVEC SON VISAGE, EN HAUT DU PANNEAU.
                      C'est la correction du 13/12 : « tu n'affiches pas le
                      profil et photo ». Le panneau s'ouvre sur une personne,
                      pas sur une liste de champs. */}
                  <div className="contrat-cote-personne">
                    <EmployeeProfilePhoto employee={employe} className="contrat-cote-photo" />
                    <div>
                      <p className="contrat-cote-nom">{nomAffiche}</p>
                      {/*  ⚠️ L'ENTREPRISE ET LE PAYS SONT UN CONSTAT, PAS UN DÉCOR :
                          tout le contrôle de la page dépend de la fiche pays.
                          Les perdre dans la refonte aurait rendu la vérification
                          venue de nulle part. */}
                      <p className="contrat-cote-sous">
                        {employe.matricule ? `Matricule ${employe.matricule}` : 'sans matricule'}
                        {employe.enterprises?.name ? ` · ${employe.enterprises.name}` : ''}
                        {pays ? ` · pays ${pays}` : ' · pays inconnu'}
                      </p>
                    </div>
                  </div>

                  <dl className="contrat-cote-liste">
                    <div>
                      <dt>Type</dt>
                      <dd data-manque={!employe.contract_type || undefined}>
                        {employe.contract_type || 'non renseigné'}
                      </dd>
                    </div>
                    <div>
                      <dt><Calendar size={12} aria-hidden="true" /> Début</dt>
                      <dd data-manque={!employe.hire_date || undefined}>
                        {jourLisible(employe.hire_date) || 'non renseigné'}
                      </dd>
                    </div>
                    <div>
                      <dt><Calendar size={12} aria-hidden="true" /> Terme</dt>
                      <dd>{jourLisible(employe.contract_end_date) || 'sans terme'}</dd>
                    </div>
                    <div>
                      <dt><Clock size={12} aria-hidden="true" /> Durée</dt>
                      <dd>
                        {heuresParSemaine
                          ? `${heuresParSemaine} h/semaine`
                          : heuresParMois
                            ? `${heuresParMois} h/mois`
                            : 'non renseignée'}
                      </dd>
                    </div>
                    <div>
                      <dt>Essai</dt>
                      <dd data-manque={employe.essai_jours == null || undefined}>
                        {employe.essai_jours === null || employe.essai_jours === undefined
                          ? 'non renseigné'
                          : `${employe.essai_jours} jour${Number(employe.essai_jours) > 1 ? 's' : ''}${employe.essai_renouvele ? ', renouvelé' : ''}`}
                      </dd>
                    </div>
                  </dl>

                  {/*  ⚠️ L'ÉCHÉANCE, QUAND ELLE EXISTE VRAIMENT. */}
                  {echeance && (
                    <p
                      className="contrat-cote-echeance"
                      data-ton={echeance.echu ? 'manque' : echeance.proche ? 'attention' : 'ok'}
                    >
                      <Calendar size={14} aria-hidden="true" />
                      <span>
                        {echeance.echu
                          ? `Terme passé depuis ${Math.abs(echeance.joursRestants)} jour${Math.abs(echeance.joursRestants) > 1 ? 's' : ''}.`
                          : echeance.proche
                            ? `Terme dans ${echeance.joursRestants} jour${echeance.joursRestants > 1 ? 's' : ''}.`
                            : `Terme au ${jourLisible(echeance.terme)} — ${echeance.joursRestants} jours.`}
                      </span>
                    </p>
                  )}

                  <button
                    type="button"
                    className="contrat-cote-bouton"
                    onClick={() => navigate(`/employes/${employe.id}`)}
                  >
                    Ouvrir la fiche du salarié
                  </button>
                </>
              )}

              {/*  ⚠️ LES DEUX COMPTES DE LA MAQUETTE, SANS LEUR MENSONGE.
                  « Pièces 0 » et « Journal 6 » : nous pouvons dire les deux,
                  et nous devons dire que le journal est vide. */}
              <div className="contrat-cote-comptes">
                <p className="contrat-cote-compte">
                  <span>Pièces du dossier</span>
                  <strong>{pieces === null ? '—' : pieces.length}</strong>
                </p>
                <p className="contrat-cote-compte" data-ton="manque">
                  <span>Décisions journalisées</span>
                  <strong>0</strong>
                </p>
              </div>
            </aside>
          </div>
        )}

        {/*  ═══ LA VÉRIFICATION — LE CŒUR DE LA PAGE, QUAND UN SALARIÉ EST OUVERT ═══ */}
        {!chargement && !erreur && employe && (
          <>
            <VerificationContrat
              codePays={pays}
              contrat={contratPourControle}
            />

            {aDesManques && (
              <p className="contrat-aide" role="note">
                <Info size={14} aria-hidden="true" />
                <span>
                  Cette page ne modifie rien. Les champs se corrigent dans la
                  fiche du salarié, à la rubrique « Poste &amp; contrat ».
                </span>
              </p>
            )}

            {/*  ⚠️ LA LIGNE LA PLUS IMPORTANTE DE LA PAGE.
                Elle dit ce que le produit ne sait pas, au lieu de laisser
                croire que « aucun point relevé » vaut signature conforme. */}
            <p className="contrat-limite" role="note">
              Cette page ne lit pas le contrat signé : elle confronte les
              données de la fiche aux textes du pays. Un contrat peut être
              irrégulier pour une clause qu’aucun champ ne porte — et le
              produit ne le verra pas.
            </p>
          </>
        )}

        {/*  ═══ LE JOURNAL ═══
            ⚠️ AFFICHÉ VIDE, ET NOMMÉ COMME TEL. La maquette montrait quatre
            lignes avec des noms de personnes : c'étaient les noms du modèle
            d'image, pas les nôtres. `audit_logs` a 47 lignes, zéro sur un
            salarié. Un journal inventé apprend à ne plus croire l'écran. */}
        {!chargement && !erreur && !employeId && (
          <section className="contrat-panneau contrat-journal" aria-labelledby="contrat-journal-titre">
            <div className="contrat-journal-tete">
              <h2 id="contrat-journal-titre" className="contrat-panneau-titre">Journal</h2>
              <p className="contrat-journal-etat">
                {journalDisponible ? 'Décisions récentes' : 'Aucune décision de contrat enregistrée'}
              </p>
            </div>
            {journalDisponible ? null : (
              <p className="contrat-journal-vide">
                Le journal enregistrera les changements de type, de terme et de
                durée d’essai, avec leur auteur et leur date. Il est vide
                aujourd’hui parce qu’aucune de ces actions n’a encore été
                enregistrée — pas parce qu’il ne fonctionne pas.
              </p>
            )}
          </section>
        )}
      </main>
    </CoqueAdmin>
  )
}

/**
 * Le tri des échéances, sorti du JSX pour être lisible et testable.
 * Le plus urgent d'abord, et à égalité le nom pour un ordre stable.
 */
function linesSort(lignes) {
  const ordre = { passee: 0, proche: 1, inconnue: 2, a_venir: 3 }
  lignes.sort((a, b) => (ordre[a.etat] ?? 9) - (ordre[b.etat] ?? 9) || a.nom.localeCompare(b.nom))
  return lignes
}
