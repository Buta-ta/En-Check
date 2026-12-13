// src/pages/Contrat.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUGE 3 — LA PAGE DU CONTRAT UNIQUE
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
// CE QUE LA PAGE REFUSE DE FAIRE
//   · elle ne génère aucun contrat type — R4 a tranché : vérifier, pas
//     produire. Un document généré aurait l'air d'un contrat ;
//   · elle n'écrit rien. Chaque correction renvoie à l'écran qui possède la
//     donnée (la fiche salarié), pour qu'il n'y ait pas deux endroits où la
//     même valeur peut diverger ;
//   · elle ne dit jamais « conforme » : elle dit « aucun point relevé », et
//     elle rappelle qu'elle ne lit pas le document signé.
//
// ⚠️ LA PAGE EST EN LECTURE SEULE, ET LE DIT À L'ÉCRAN.
//    Un bouton « Enregistrer » grisé aurait laissé croire qu'il suffit de le
//    dégriser ; une phrase explique où la donnée se corrige.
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
import BandeauEcheances from '../components/BandeauEcheances'
import EmployeeProfilePhoto from '../components/EmployeeProfilePhoto'
import { supabase } from '../lib/supabase'
import { controlerContrat, echeanceCDD, heuresHebdomadairesDepuisMensuel } from '../lib/contratTravail'
import { echeancesDuContrat } from '../lib/echeancesContrat'
import { etatDesContrats, phraseDePortee } from '../lib/etatContrats'
import './Contrat.css'

/** Le nom lisible d'un salarié, ou un tiret — jamais une chaîne vide. */
function nomComplet(employe) {
  const nom = [employe?.first_name, employe?.last_name].filter(Boolean).join(' ')
  return nom || 'Salarié sans nom'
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
  /*  ⏰ ROUGE 6 — LA VUE D'ENSEMBLE.
      `null` = pas encore calculée. C'est ce qui distingue « on n'a pas
      regardé » de « on a regardé, il n'y a rien » — et le bandeau le dit
      différemment. Un tableau vide par défaut aurait dit « aucune échéance »
      pendant tout le chargement. */
  const [lignesEcheances, setLignesEcheances] = useState(null)
  /*  📊 L'ÉTAT DES CONTRATS.
      ⚠️ On garde les LIGNES, pas les comptes : un compte ne se recalcule pas,
      une ligne si. Si le module de comptage change demain, les chiffres de la
      page suivent sans qu'on retouche la requête. */
  const [salariesEntreprise, setSalariesEntreprise] = useState(null)
  const [chargementEcheances, setChargementEcheances] = useState(false)

  //  ── La lecture ──────────────────────────────────────────────────────────
  //  Trois requêtes, dans cet ordre parce que la deuxième a besoin de la
  //  première : le salarié porte son entreprise, l'entreprise porte son pays.
  useEffect(() => {
    let vivant = true
    const lire = async () => {
      setChargement(true)
      setErreur('')
      if (!employeId) {
        /*  ⏰ `/contrats` — LA VUE D'ENSEMBLE, SANS SALARIÉ.
            ⚠️ Pas une erreur : une adresse sans identifiant n'est pas une
               adresse cassée, c'est la liste. Le bandeau des échéances EST la
               page dans ce cas ; le reste (la fiche d'un salarié) n'a pas de
               sens sans lui. */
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
  //  ⚠️ Elle tourne MÊME quand un salarié est demandé : le bandeau reste en
  //     haut de la fiche, pour qu'on voie qui d'autre arrive au terme sans
  //     revenir en arrière.
  useEffect(() => {
    let vivant = true
    const lireEcheances = async () => {
      setChargementEcheances(true)
      try {
        let requete = supabase
          .from('employees')
          .select('id, first_name, last_name, contract_type, contract_end_date, essai_jours, essai_renouvele, hire_date, enterprise_id, enterprises(id, name, country_code)')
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
            //     ou qui est DÉJÀ passé / non calculable. Une échéance dans
            //     deux ans n'a rien à faire dans un bandeau « proches ».
            if (ech.etat === 'a_venir' && ech.joursRestants > 120) continue
            lignes.push({ ...ech, employeeId: e.id, nom })
          }
        }
        //  Le plus urgent d'abord, et à égalité le nom pour un ordre stable.
        const ordre = { passee: 0, proche: 1, inconnue: 2, a_venir: 3 }
        lignes.sort((a, b) => (ordre[a.etat] ?? 9) - (ordre[b.etat] ?? 9) || a.nom.localeCompare(b.nom))
        setLignesEcheances(lignes)
        /*  ⚠️ TOUTES les lignes lues, pas seulement celles qui ont une
            échéance : les KPI comptent l'effectif entier. */
        setSalariesEntreprise(data || [])
      } catch {
        //  ⚠️ Une panne ici ne casse pas la page : elle éteint le bandeau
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
      regardé : c'est la même règle que le bandeau des échéances. */
  const etat = useMemo(
    () => (salariesEntreprise ? etatDesContrats(salariesEntreprise) : null),
    [salariesEntreprise],
  )

  /*  ⚠️ QUI, ET PAS SEULEMENT COMBIEN.
      Un chiffre dit qu'il y a un trou ; une liste de visages dit où. Les
      groupes suivent l'ordre du travail : d'abord ce qui manque, ensuite ce
      qui est là. Un groupe vide ne s'affiche pas — une section « 0 » est du
      bruit, pas une information. */
  /*  ⚠️ CE QUE LA LECTURE A RÉELLEMENT TROUVÉ, POUR QUE LE BANDEAU PUISSE
      LE DIRE. « Aucune échéance » se lisait « tout va bien ». Or en base,
      neuf salariés sur dix n'ont AUCUN type de contrat : pour eux il n'y a
      ni terme ni fin d'essai à calculer. Le bandeau est vide parce que le
      produit n'a RIEN À LIRE — pas parce qu'il n'y a rien à prévoir.

      ⚠️ Un CDD sans date de fin ne compte PAS ici : `echeancesDuContrat`
      en fait déjà une ligne « inconnue ». Le compter deux fois ferait dire
      au bandeau une chose et à la liste une autre. */
  const resumeEcheances = useMemo(() => {
    if (!salariesEntreprise) return null
    let avecTerme = 0
    let sansType = 0
    for (const s of salariesEntreprise) {
      const type = String(s?.contract_type || '').trim().toUpperCase()
      if (!type) { sansType += 1; continue }
      if ((type === 'CDD' || type === 'STAGE')
        && s?.contract_end_date !== null && s?.contract_end_date !== undefined) {
        avecTerme += 1
      }
    }
    return { avecTerme, sansType, total: salariesEntreprise.length }
  }, [salariesEntreprise])

  const groupes = useMemo(() => {
    if (!salariesEntreprise) return []
    const avec = []
    const sans = []
    for (const s of salariesEntreprise) {
      const type = String(s?.contract_type || '').trim()
      if (type) avec.push(s)
      else sans.push(s)
    }
    return [
      sans.length && {
        type: 'sans',
        ton: 'manque',
        libelle: 'Sans type de contrat',
        membres: sans,
      },
      avec.length && {
        type: 'avec',
        ton: 'ok',
        libelle: 'Avec un contrat',
        membres: avec,
      },
    ].filter(Boolean)
  }, [salariesEntreprise])

  return (
    <CoqueAdmin
      sidebar={
        /*  ⚠️ `sectionsNavAdmin` EST UNE FONCTION, PAS UNE LISTE.
            Passée telle quelle, la barre appelait `.filter` sur une fonction :
            TypeError, et React démontait l'arbre entier — l'écran BLANC que le
            fondateur a vu. Le dépôt n'avait qu'un seul endroit qui faisait
            cette faute, et c'était ici.

            On l'APPELLE, comme les onze autres pages. `moduleActif` renvoie
            toujours vrai : c'est la règle posée par la page Absences — chaque
            page est gardée par SA porte, le rail ne décide pas du droit
            d'entrée. */
        <SidebarUnique
            admin={adminLocal}
            sections={sectionsNavAdmin({ admin: adminLocal, moduleActif: () => true })}
        />
      }
    >
      <main className="contrat-page">
        {/*  ═══ LE CADRE BOGOLAN ═══
            ⚠️ LA BANDE AU-DESSUS A ÉTÉ RETIRÉE, PAS DOUBLÉE.
            Le fondateur : « entoure le bloc d'en haut du bandeau motif
            bogolan, enlève ton bandeau actuel ». Le motif ne se pose donc
            plus AU-DESSUS de la feuille, il la TOURNE — c'est le placement
            `cadre`, celui que la page Paie emploie déjà.

            ⚠️ ET LE MOTIF DEVIENT UN FOND, PAS UN OBJET : il ne boit aucun
            clic, ne prend rien au clavier, et ne porte AUCUN texte (D-004).
            C'est la feuille posée par-dessus qui masque le centre de la
            toile et écrit les mots.

            ⚠️ UNE SEULE BANDE PAR PAGE (D-003). L'ancienne bande au sommet
            de la page est supprimée dans le même geste — la garder aurait
            mis deux fois le même motif sur le même écran. */}
        {/*  ⚠️ LE CADRE N'ENTOURE QUE LA PLAQUE, PAS LA PAGE.
            « je ne t'ai pas demandé de couvrir toute la page du bandeau
            actuel, j'ai dit d'entourer le bloc d'en haut ».
            J'avais enveloppé tout le contenu : le motif descendait le long de
            chaque objet, et deux cadres se suivaient. Le cadre est maintenant
            un objet COURT, autour d'une seule plaque. */}
        <div className="contrat-cadre">
          <PageCulturalBand pathname="/contrat" placement="cadre" />

        {/*  ═══ LA PLAQUE ═══
            Un objet POSÉ, pas un bandeau qui traverse la page : c'est le
            double feutre de la charte (contour 2 px + assise dure de 3 puis
            6 px, zéro flou).

            ⚠️ LE TITRE GARDE 20 px — la taille du h1 dans les jetons. La
            maquette le montrait plus gros ; une maquette n'a pas le droit de
            créer une taille de texte (contrat de `identites/CHARTE.md` §6.1),
            et la hiérarchie se fait ici par le POIDS et par l'assise, pas par
            une taille inventée. */}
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
              <p className="contrat-eyebrow">Le contrat, vérifié contre la loi</p>
              <h1 className="contrat-titre">Contrat<span>.</span></h1>
            </div>
          </div>
          <p className="contrat-sous-titre">
            Ce que la personne a signé, ce que la fiche pays en exige, et l’écart entre les deux.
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

        {chargement ? (
          <p className="contrat-vide">Lecture du contrat…</p>
        ) : !employeId ? (
          <>
            <p className="contrat-sous-titre">
              Tous les contrats de l’entreprise, et les échéances qui arrivent.
            </p>

            {/*  ═══ LES KPI — QUI A UN CONTRAT, QUI EN MANQUE ═══
                ⚠️ CE SONT DES COMPTES VÉRIFIABLES, PAS DES DÉCORATIONS.
                Chaque chiffre sort de `etatDesContrats`, qui est testé à part :
                la page ne recompte rien elle-même. Un KPI calculé dans le JSX
                serait un KPI que personne ne peut contrôler.

                ⚠️ ET LE VOCABULAIRE EST CHOISI : on dit « à renseigner », pas
                « non conforme ». Un contrat verbal est valable et vaut CDI
                (CCT 2005, art. 7) — un type absent est un TROU DE DONNÉE, pas
                une faute de l'employeur. Accuser à tort ferait fermer l'écran. */}
            {chargementEcheances && <p className="contrat-vide">Lecture des contrats…</p>}

            {etat && (
              <section className="contrat-kpi" aria-labelledby="contrat-kpi-titre">
                <div className="contrat-kpi-tete">
                  <h2 id="contrat-kpi-titre" className="contrat-kpi-titre">
                    L’état des contrats
                  </h2>
                  {etat.total > 0 && (
                    /*  ⚠️ L'ANNEAU PLUTÔT QUE QUATRE RECTANGLES.
                        « tes kpi sont moches, tu utilises trop les formes
                        rectangles ». Quatre boîtes côte à côte, c'est une
                        grille de tableur : elles disent la même chose, avec
                        la même forme, et l'œil ne sait pas par où entrer.
                        Un anneau dit la PROPORTION d'un coup d'œil — c'est
                        la seule des quatre informations qui soit un rapport.
                        Les trois autres deviennent des lignes de texte, pas
                        des boîtes. */
                    <div
                      className="contrat-anneau"
                      role="img"
                      aria-label={`${etat.avecContrat} salariés sur ${etat.total} ont un type de contrat renseigné`}
                      style={{
                        '--part': `${etat.total ? Math.round((etat.avecContrat / etat.total) * 100) : 0}%`,
                      }}
                    >
                      <span className="contrat-anneau-texte">
                        <strong>{etat.avecContrat}</strong>
                        <span>sur {etat.total}</span>
                      </span>
                    </div>
                  )}
                </div>

                {/*  Les trois comptes en LIGNES, pas en boîtes : un mot, un
                    chiffre, une explication. C'est une liste de travail, pas
                    un tableau de bord. */}
                <ul className="contrat-kpi-lignes">
                  <li className="contrat-kpi-ligne" data-ton="ok">
                    <span className="contrat-kpi-point" aria-hidden="true" />
                    <span className="contrat-kpi-ligne-mot">Ont un type de contrat</span>
                    <span className="contrat-kpi-ligne-n">{etat.avecContrat}</span>
                  </li>
                  <li className="contrat-kpi-ligne" data-ton={etat.sansType ? 'manque' : 'ok'}>
                    <span className="contrat-kpi-point" aria-hidden="true" />
                    <span className="contrat-kpi-ligne-mot">Sans type — à renseigner</span>
                    <span className="contrat-kpi-ligne-n">{etat.sansType}</span>
                  </li>
                  <li className="contrat-kpi-ligne" data-ton={etat.incomplets ? 'attention' : 'ok'}>
                    <span className="contrat-kpi-point" aria-hidden="true" />
                    <span className="contrat-kpi-ligne-mot">Dossier incomplet</span>
                    <span className="contrat-kpi-ligne-n">{etat.incomplets}</span>
                  </li>
                </ul>

                {/*  ⚠️ LES PERSONNES, PAS SEULEMENT LES NOMBRES.
                    « pourquoi tu n'affiches pas le profil et photo de
                    l'employé en CDI là ? » — parce que je comptais des lignes.
                    Un compteur qui dit « 1 » ne dit pas QUI. Sous chaque
                    compte, les visages : ceux qui ont un contrat, et ceux qui
                    n'en ont pas encore. */}
                {groupes.length > 0 && (
                  <div className="contrat-kpi-groupes">
                    {groupes.map((g) => (
                      <div key={g.type} className="contrat-kpi-groupe" data-ton={g.ton}>
                        <p className="contrat-kpi-groupe-titre">
                          {g.libelle}
                          <span className="contrat-kpi-groupe-n">{g.membres.length}</span>
                        </p>
                        <ul className="contrat-kpi-visages">
                          {g.membres.slice(0, 12).map((m) => (
                            <li key={m.id} className="contrat-kpi-visage">
                              <EmployeeProfilePhoto employee={m} />
                              <span className="contrat-kpi-visage-nom">{nomComplet(m)}</span>
                            </li>
                          ))}
                          {g.membres.length > 12 && (
                            <li className="contrat-kpi-visage contrat-kpi-visage--plus">
                              +{g.membres.length - 12}
                            </li>
                          )}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {/*  ⚠️ CE QUE LES CHIFFRES NE DISENT PAS. Sans cette phrase,
                    « sans type » se lit « irrégulier », et le KPI devient une
                    accusation au lieu d'une liste de travail. */}
                <p className="contrat-kpi-portee">
                  <Info size={13} aria-hidden="true" />
                  <span>{phraseDePortee(etat)}</span>
                </p>
              </section>
            )}

            <BandeauEcheances lignes={lignesEcheances} resume={resumeEcheances} />
          </>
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
          <>
            {/*  ⏰ ROUGE 6 — QUI D'AUTRE ARRIVE AU TERME.
                ⚠️ `lignesEcheances` vaut `null` tant que la liste n'a pas été
                   calculée : le bandeau ne s'affiche alors pas du tout. Il ne
                   dira jamais « aucune échéance » avant d'avoir regardé. */}
            <BandeauEcheances lignes={lignesEcheances} resume={resumeEcheances} />

            {/*  ── L'identité du contrat ── */}
            <section className="contrat-fiche" aria-labelledby="contrat-salarie">
              <span className="contrat-fiche-marque" aria-hidden="true">
                {(nomComplet(employe) || 'A').charAt(0).toUpperCase()}
              </span>
              <h2 id="contrat-salarie" className="contrat-fiche-nom">{nomComplet(employe)}</h2>
              <p className="contrat-fiche-aide">
                {employe?.matricule ? `Matricule ${employe.matricule} · ` : ''}
                {employe?.enterprises?.name || 'entreprise inconnue'}
                {pays ? ` · pays ${pays}` : ' · pays inconnu'}
              </p>

              <dl className="contrat-liste">
                <div>
                  <dt><FileCheck2 size={13} aria-hidden="true" /> Type de contrat</dt>
                  <dd>{employe?.contract_type || 'non précisé'}</dd>
                </div>
                <div>
                  <dt><Calendar size={13} aria-hidden="true" /> Date d’embauche</dt>
                  <dd>{jourLisible(employe?.hire_date) || 'non renseignée'}</dd>
                </div>
                <div>
                  <dt><Calendar size={13} aria-hidden="true" /> Fin de contrat</dt>
                  <dd>{jourLisible(employe?.contract_end_date) || 'sans terme'}</dd>
                </div>
                <div>
                  <dt><Clock size={13} aria-hidden="true" /> Durée prévue</dt>
                  <dd>
                    {heuresParSemaine
                      ? `${heuresParSemaine} h/semaine`
                      : heuresParMois
                        ? `${heuresParMois} h/mois`
                        : 'non renseignée'}
                  </dd>
                </div>
                <div>
                  <dt><Clock size={13} aria-hidden="true" /> Essai</dt>
                  <dd>
                    {employe?.essai_jours === null || employe?.essai_jours === undefined
                      ? 'non renseigné'
                      : `${employe.essai_jours} jour${Number(employe.essai_jours) > 1 ? 's' : ''}${employe.essai_renouvele ? ', renouvelé' : ''}`}
                  </dd>
                </div>
              </dl>
            </section>

            {/*  ── L'échéance, quand il y en a une ── */}
            {echeance && (
              <p
                className="contrat-echeance"
                data-ton={echeance.echu ? 'manque' : echeance.proche ? 'attention' : 'ok'}
              >
                <Calendar size={15} aria-hidden="true" />
                <span>
                  {echeance.echu
                    ? `Le terme du ${jourLisible(echeance.terme)} est passé depuis ${Math.abs(echeance.joursRestants)} jour${Math.abs(echeance.joursRestants) > 1 ? 's' : ''}.`
                    : echeance.proche
                      ? `Le terme tombe dans ${echeance.joursRestants} jour${echeance.joursRestants > 1 ? 's' : ''} (${jourLisible(echeance.terme)}).`
                      : `Le terme est fixé au ${jourLisible(echeance.terme)} — ${echeance.joursRestants} jours.`}
                </span>
              </p>
            )}

            {/*  ── La vérification, le cœur de la page ── */}
            <VerificationContrat
              codePays={pays}
              contrat={contratPourControle}
            />

            {/*  ── Où corriger : on renvoie à l'écran qui possède la donnée ── */}
            {aDesManques && (
              <p className="contrat-aide" role="note">
                <Info size={14} aria-hidden="true" />
                <span>
                  Cette page ne modifie rien. Les champs se corrigent dans la
                  fiche du salarié, à la rubrique « Poste &amp; contrat ».
                </span>
              </p>
            )}

            {/*
             * ⚠️ LA LIGNE LA PLUS IMPORTANTE DE LA PAGE.
             *    Elle dit ce que le produit ne sait pas, au lieu de laisser
             *    croire que « aucun point relevé » vaut signature conforme.
             */}
            <p className="contrat-limite" role="note">
              Cette page ne lit pas le contrat signé : elle confronte les
              données de la fiche aux textes du pays. Un contrat peut être
              irrégulier pour une clause qu’aucun champ ne porte — et le
              produit ne le verra pas.
            </p>
          </>
        )}
      </main>
    </CoqueAdmin>
  )
}
