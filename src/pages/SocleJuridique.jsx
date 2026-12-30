// src/pages/SocleJuridique.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ SOCLE JURIDIQUE — mettre la loi à jour sans toucher au code
//
// LA DEMANDE (round 189, arbitrage du fondateur)
//   « il nous faudra un socle solide + mise à jour du socle par un superadmin
//     quand la loi évolue, SANS toucher au code. »
//
// POURQUOI CETTE PAGE EST INTERNE, ET POURQUOI ELLE NE S'OUVRE PAS AU CLIENT
//   Aucun concurrent ne laisse un client changer le socle : Silae pousse 900
//   conventions depuis son équipe légale, PaySpace pousse la législation
//   centralement. Ici, l'éditeur du produit, c'est En-Check. Cette page est
//   donc notre CMS juridique — pas un réglage client. Elle vit dans
//   « En-Check interne » et la base le vérifie de son côté
//   (`encheck_est_super_admin()`), pas seulement ce routeur.
//
// CE QUE LA PAGE MONTRE, ET CE QU'ELLE REFUSE DE MONTRER
//   · montre la valeur, son unité, son ARTICLE, sa source, et l'ÂGE de sa
//     preuve — « non revérifiée depuis 14 mois » plutôt qu'une coche verte ;
//   · montre l'écart entre la fiche pays du CODE et la base, sans jamais le
//     corriger : cinq états, en mots (C7) ;
//   · refuse d'écrire sans les quatre preuves : valeur, date d'effet, source,
//     motif. Le refus est dit AVANT l'aller-retour.
//
// ⚠️ PORTÉE DU BRANCHEMENT
//   Le barème des heures supplémentaires possède un chemin de lecture du socle,
//   avec repli visible sur la fiche pays en cas d'échec. Cela ne signifie pas
//   que toutes les règles de cette page alimentent les calculs : chaque domaine
//   doit être explicitement branché et testé.
//
// Maquette : aucune. La charte s'applique telle quelle (D-013, D-016, D-020) :
// trois tailles de texte, rayons {6, 8, 11, 12, 999}, ombre dure à flou zéro,
// aucune couleur en dur, aucune décision par la couleur seule.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle, ArrowLeft, Check, Clock4, Info, Lock, X,
} from 'lucide-react'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import PageCulturalBand from '../components/PageCulturalBand'
import { useTheme } from '../contexts/ThemeContext'
import * as Socle from '../services/socleJuridique'
import {
  ageDeLaPreuve, comparerSocle, LIBELLE_ETAT, phraseImpact, reglesNumeriques, verifierEcriture,
} from '../lib/socleVersionne'
import { fichePays, codesPays } from '../data/pays'
import './SocleJuridique.css'

/**
 * Les pays qui ont une fiche, lus à la source.
 *
 * ⚠️ AUCUNE LISTE RECOPIÉE ICI. `codesPays()` est la seule vérité ; une liste
 *    écrite à la main finirait par proposer un pays que le produit ne connaît
 *    pas — c'est exactement l'écart qu'on mesure plus bas.
 */
function paysDisponibles() {
  try {
    const codes = typeof codesPays === 'function' ? codesPays() : []
    return (Array.isArray(codes) ? codes : []).map((code) => {
      const fiche = fichePays(code)
      return { code, nom: fiche?.pays?.nom || fiche?.nom || code }
    })
  } catch {
    return []
  }
}

/** L'administration courante, lue là où les autres pages la lisent. */
function lireAdmin() {
  try {
    return JSON.parse(localStorage.getItem('admin') || 'null')
  } catch {
    return null
  }
}

/** Une date ISO en clair. Rend la chaîne vide, jamais « Invalid Date ». */
function jourLisible(valeur) {
  if (!valeur) return ''
  const d = new Date(valeur)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function SocleJuridique() {
  const navigate = useNavigate()
  const { darkMode, toggleTheme } = useTheme()

  const [admin, setAdmin] = useState(null)
  const [pays, setPays] = useState('BJ')
  const [lignesBase, setLignesBase] = useState([])
  const [sourcesCatalogue, setSourcesCatalogue] = useState([])
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState('')
  const [erreurSources, setErreurSources] = useState('')

  //  L'écriture : une règle visée, quatre preuves, deux gestes.
  const [cible, setCible] = useState(null)
  const [saisie, setSaisie] = useState({ valeur: '', article: '', sourceId: '', motif: '', dateEffet: '' })
  const [message, setMessage] = useState('')
  const [enCours, setEnCours] = useState(false)
  const champValeur = useRef(null)

  const listePays = useMemo(paysDisponibles, [])

  useEffect(() => {
    const courant = lireAdmin()
    if (!courant) {
      navigate('/login')
      return
    }
    setAdmin(courant)
  }, [navigate])

  //  ── La lecture du socle ───────────────────────────────────────
  const charger = useCallback(async (codePays) => {
    setChargement(true)
    setErreur('')
    setErreurSources('')
    try {
      const donnees = await Socle.lignes({ pays: codePays })
      setLignesBase(donnees)
    } catch (e) {
      setLignesBase([])
      setErreur(e?.message || 'Le socle n’a pas pu être lu.')
    }
    try {
      const catalogue = await Socle.sources({ pays: codePays })
      setSourcesCatalogue(catalogue)
    } catch (e) {
      setSourcesCatalogue([])
      setErreurSources(e?.message || 'Le catalogue des sources n’a pas pu être lu.')
    } finally {
      setChargement(false)
    }
  }, [])

  useEffect(() => {
    if (!admin) return
    charger(pays)
  }, [admin, pays, charger])

  //  ── La comparaison code ↔ base ────────────────────────────────
  //  ⚠️ On ne compare QUE pour un pays dont on a la fiche. Sans fiche, il n'y
  //  a rien à confronter — et prétendre le contraire inventerait un écart.
  const comparaison = useMemo(() => {
    let duCode = []
    try {
      const fiche = fichePays(pays)
      duCode = fiche?.obligations ? reglesNumeriques(fiche.obligations) : []
    } catch {
      duCode = []
    }
    return comparerSocle({ duCode, deLaBase: lignesBase })
  }, [pays, lignesBase])

  const ouvrir = (ligne) => {
    setCible(ligne)
    setMessage('')
    setSaisie({
      valeur: ligne?.valeur !== null && ligne?.valeur !== undefined ? String(ligne.valeur) : '',
      article: ligne?.articleBase || ligne?.article || '',
      // Seul un UUID présent dans le catalogue pays peut être soumis à la RPC.
      sourceId: sourcesCatalogue.some((source) => source.id === ligne?.sourceId)
        ? ligne.sourceId
        : '',
      motif: '',
      dateEffet: '',
    })
    //  Le champ principal prend le focus : ouvrir un panneau sans y entrer,
    //  c'est obliger à cliquer deux fois pour la même intention.
    setTimeout(() => champValeur.current?.focus(), 0)
  }

  const fermer = () => {
    setCible(null)
    setMessage('')
  }

  const verif = useMemo(
    () => verifierEcriture({
      valeur: saisie.valeur === '' ? null : saisie.valeur,
      article: saisie.article,
      sourceId: saisie.sourceId,
      motif: saisie.motif,
      dateEffet: saisie.dateEffet,
    }),
    [saisie],
  )

  const enregistrer = async () => {
    if (!verif.ok || !cible) return
    setEnCours(true)
    setMessage('')
    try {
      await Socle.ecrireRegle({
        pays,
        domaine: cible.domaine,
        cle: cible.cle,
        valeur: Number(saisie.valeur),
        unite: cible.unite || cible.uniteBase || null,
        article: saisie.article,
        sourceId: saisie.sourceId,
        motif: saisie.motif,
        dateEffet: saisie.dateEffet,
        libelle: cible.libelle,
      })
      setMessage('Version enregistrée. Seuls les calculs explicitement reliés au socle peuvent utiliser cette règle ; vérifiez le parcours métier concerné.')
      setCible(null)
      await charger(pays)
    } catch (e) {
      setMessage(e?.message || 'L’écriture a été refusée.')
    } finally {
      setEnCours(false)
    }
  }

  //  ── La coque ──────────────────────────────────────────────────
  const nomAdmin = [admin?.first_name, admin?.last_name].filter(Boolean).join(' ') || admin?.email || 'Administrateur'
  const rail = admin ? (
    <SidebarUnique
      admin={admin}
      sections={sectionsNavAdmin({ admin, moduleActif: () => admin?.role === 'super_admin' })}
      nomAdmin={nomAdmin}
      initialeAdmin={nomAdmin.charAt(0).toUpperCase()}
      darkMode={darkMode}
      surTheme={toggleTheme}
      surDeconnexion={() => {
        try { localStorage.removeItem('admin'); localStorage.removeItem('last_enterprise_id') } catch { /* sans stockage, la sortie marche encore */ }
        navigate('/login')
      }}
    />
  ) : null

  const nonRevérifiees = comparaison.lignes.filter(
    (l) => ageDeLaPreuve(l.joursDepuisLecture).ton === 'attention',
  ).length

  return (
    <CoqueAdmin sidebar={rail}>
      <main className="socle-page">
        <PageCulturalBand pathname="/socle-juridique" />

        <header className="socle-entete">
          <button
            type="button"
            className="socle-retour"
            onClick={() => navigate('/dashboard')}
            aria-label="Revenir au tableau de bord"
            title="Tableau de bord"
          >
            <ArrowLeft size={16} />
          </button>

          <div className="socle-titre-bloc">
            <p className="socle-eyebrow">En-Check interne · le droit, versionné</p>
            <h1 className="socle-titre">Socle juridique<span>.</span></h1>
            <p className="socle-sous-titre">
              La valeur qui s’applique, l’article qui la fonde, et depuis quand on ne l’a pas relue.
            </p>
          </div>

          <div className="socle-portee">
            <Lock size={14} aria-hidden="true" />
            <span>Super-administrateur · la base le vérifie aussi</span>
          </div>
        </header>

        {/* ⚠️ LA PHRASE QUI PROTÈGE. Sans elle, un super-admin croirait changer
            la paie en changeant une valeur. Voir l'en-tête du fichier. */}
        <p className="socle-avertissement" role="note">
          <Info size={15} aria-hidden="true" />
          <span>
            Le barème des heures supplémentaires dispose d’un branchement au socle, mais les autres domaines
            ne sont pas automatiquement reliés. Une valeur ne peut influer sur un calcul que si sa lecture,
            sa source et le parcours métier correspondant sont opérationnels et validés.
          </span>
        </p>

        <div className="socle-seuil">
          <label className="socle-seuil-champ">
            <span>Pays</span>
            <select value={pays} onChange={(e) => setPays(e.target.value)}>
              {listePays.map((p) => (
                <option key={p.code} value={p.code}>{p.code} — {p.nom}</option>
              ))}
            </select>
          </label>

          <ul className="socle-compte" aria-label="État du socle">
            <li><strong>{erreur ? '—' : comparaison.resume.total}</strong> règles comparables</li>
            <li><strong>{erreur ? '—' : comparaison.resume.identique}</strong> identiques à la fiche</li>
            <li><strong>{erreur ? '—' : comparaison.resume.aReprendre}</strong> à reprendre</li>
            <li data-ton={erreur ? 'inconnu' : nonRevérifiees > 0 ? 'attention' : 'ok'}>
              <strong>{erreur ? '—' : nonRevérifiees}</strong> non revérifiées depuis plus d’un an
            </li>
          </ul>
        </div>

        {erreur && (
          <div className="socle-message socle-message--erreur" role="alert">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{erreur}</span>
          </div>
        )}

        {message && (
          <div className="socle-message socle-message--succes" role="status">
            <Check size={15} aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}

        {chargement ? (
          <p className="socle-vide">Lecture du socle…</p>
        ) : erreur ? (
          <div className="socle-vide" role="status">
            <p>Comparaison impossible : la base n’a pas pu être lue.</p>
            <p className="socle-vide-aide">
              Les règles de la fiche pays ne sont pas classées « absentes de la base » :
              leur présence ou leur absence en base est inconnue jusqu’au rétablissement de la lecture.
            </p>
          </div>
        ) : comparaison.lignes.length === 0 ? (
          <div className="socle-vide">
            <p>Aucune règle enregistrée pour ce pays.</p>
            <p className="socle-vide-aide">
              La fiche pays du code en porte peut-être : le tableau les montrerait en
              « absente de la base ». Une base vide n’est pas une absence de règles.
            </p>
          </div>
        ) : (
          <div className="socle-tableau-cadre">
            <table className="socle-tableau">
              <caption className="socle-legende">
                {comparaison.lignes.length} règles · la fiche du code et la base, côte à côte
              </caption>
              <thead>
                <tr>
                  <th scope="col">Règle</th>
                  <th scope="col">Fiche</th>
                  <th scope="col">Base</th>
                  <th scope="col">Source et preuve</th>
                  <th scope="col">État</th>
                  <th scope="col"><span className="socle-sr">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {comparaison.lignes.map((ligne) => {
                  const age = ageDeLaPreuve(ligne.joursDepuisLecture)
                  const id = `${ligne.domaine}::${ligne.cle}`
                  return (
                    <tr key={id}>
                      <th scope="row" className="socle-regle">
                        <span className="socle-regle-cle">{ligne.cle}</span>
                        <span className="socle-regle-libelle">{ligne.libelle}</span>
                        <span className="socle-regle-domaine">{ligne.domaine}</span>
                      </th>
                      <td className="socle-chiffre">
                        {ligne.valeur === null ? '—' : `${ligne.valeur} ${ligne.unite || ''}`}
                        {ligne.article && <span className="socle-article">{ligne.article}</span>}
                      </td>
                      <td className="socle-chiffre">
                        {ligne.valeurBase === null ? '—' : `${ligne.valeurBase} ${ligne.uniteBase || ''}`}
                        {ligne.dateEffetBase && (
                          <span className="socle-article">depuis le {jourLisible(ligne.dateEffetBase)}</span>
                        )}
                      </td>
                      <td className="socle-source">
                        {ligne.sourceBase ? (
                          <>
                            <span>{ligne.sourceBase}</span>
                            <span className="socle-age" data-ton={age.ton}>{age.texte}</span>
                          </>
                        ) : ligne.sources?.length > 0 ? (
                          <span className="socle-absence">
                            Références de l’obligation parente, non attribuées à cette règle : {ligne.sources.join(', ')}
                          </span>
                        ) : (
                          <span className="socle-absence">aucune source rattachée à la règle</span>
                        )}
                        {ligne.sourcesRegle?.length > 0 && (
                          <ul className="socle-sources-regle" aria-label="Sources rattachées à cette règle">
                            {ligne.sourcesRegle.map((lien, index) => (
                              <li key={`${lien.sourceKey || 'source'}-${index}`}>
                                <strong>{lien.sourceKey || 'source sans clé'}</strong>
                                {lien.article && <span>, {lien.article}</span>}
                                <span> — {lien.role}</span>
                                {lien.preuve && <span> · preuve de la source déclarée {lien.preuve}</span>}
                                {lien.preuveSupport && <span> · {lien.preuveSupport.replaceAll('_', ' ')}</span>}
                                {lien.statutAttribution && <span> · attribution {lien.statutAttribution.replaceAll('_', ' ')}</span>}
                                {lien.support && (
                                  <a href={lien.support} target="_blank" rel="noreferrer"> support consulté</a>
                                )}
                                {ligne.applicabilite && ligne.applicabilite !== 'non_renseignee' && (
                                  <span> · applicabilité {ligne.applicabilite.replaceAll('_', ' ')}</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {ligne.noteRattachement && (
                          <span className="socle-note-provenance">{ligne.noteRattachement}</span>
                        )}
                      </td>
                      <td>
                        <span className="socle-tampon" data-etat={ligne.etat}>{LIBELLE_ETAT[ligne.etat]}</span>
                      </td>
                      <td className="socle-action-cellule">
                        <button type="button" className="socle-action" onClick={() => ouvrir(ligne)}>
                          Nouvelle version
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Le panneau d'écriture (D-020 : 560 px, deux boutons) ── */}
        {cible && (
          <div className="socle-voile" role="dialog" aria-modal="true" aria-labelledby="socle-panneau-titre">
            <div className="socle-panneau">
              <header className="socle-panneau-entete">
                <div>
                  <p className="socle-eyebrow">{cible.domaine}</p>
                  <h2 id="socle-panneau-titre" className="socle-panneau-titre">{cible.libelle}</h2>
                </div>
                <button type="button" className="socle-fermer" onClick={fermer} aria-label="Fermer">
                  <X size={16} />
                </button>
              </header>

              <p className="socle-impact">
                <Clock4 size={14} aria-hidden="true" />
                <span>
                  {phraseImpact({
                    regle: cible,
                    valeur: saisie.valeur === '' ? '…' : saisie.valeur,
                    dateEffet: saisie.dateEffet || 'la date choisie',
                  })}
                </span>
              </p>

              <div className="socle-champs">
                <label>
                  <span>Valeur</span>
                  <input
                    ref={champValeur}
                    type="number"
                    step="any"
                    value={saisie.valeur}
                    onChange={(e) => setSaisie((s) => ({ ...s, valeur: e.target.value }))}
                    aria-invalid={!verif.ok && verif.manques.some((m) => m.champ === 'valeur')}
                  />
                  {cible.unite && <small>{cible.unite}</small>}
                </label>

                <label>
                  <span>Date d’effet</span>
                  <input
                    type="date"
                    value={saisie.dateEffet}
                    onChange={(e) => setSaisie((s) => ({ ...s, dateEffet: e.target.value }))}
                  />
                </label>

                <label>
                  <span>Article</span>
                  <input
                    type="text"
                    value={saisie.article}
                    onChange={(e) => setSaisie((s) => ({ ...s, article: e.target.value }))}
                    placeholder="art. 147"
                  />
                </label>

                {/*  ⚠️ LA SOURCE SE CHOISIT PARMI CELLES DÉJÀ ENREGISTRÉES.
                    Un champ libre permettrait de citer un texte que personne
                    n'a lu — et c'est exactement ce que la RPC refuserait. */}
                <label>
                  <span>Source enregistrée (UUID)</span>
                  <select
                    value={saisie.sourceId}
                    onChange={(e) => setSaisie((s) => ({ ...s, sourceId: e.target.value }))}
                    disabled={Boolean(erreurSources) || sourcesCatalogue.length === 0}
                  >
                    <option value="">— choisir une source réelle du pays —</option>
                    {sourcesCatalogue.map((source) => (
                      <option key={source.id} value={source.id}>
                        {source.reference} ({source.cle})
                      </option>
                    ))}
                  </select>
                  {erreurSources && <small role="alert">{erreurSources} — écriture désactivée sans UUID vérifiable.</small>}
                </label>

                <label className="socle-champ-large">
                  <span>Motif du changement</span>
                  <textarea
                    rows={3}
                    value={saisie.motif}
                    onChange={(e) => setSaisie((s) => ({ ...s, motif: e.target.value }))}
                    placeholder="Ce qui a changé dans le texte, et ce que vous avez lu."
                  />
                </label>
              </div>

              {!verif.ok && (
                <ul className="socle-manques">
                  {verif.manques.map((m) => (
                    <li key={m.champ}>{m.texte}</li>
                  ))}
                </ul>
              )}

              <footer className="socle-panneau-pied">
                <button type="button" className="socle-action" onClick={fermer}>Annuler</button>
                <button
                  type="button"
                  className="socle-principal"
                  onClick={enregistrer}
                  disabled={!verif.ok || enCours}
                >
                  {enCours ? 'Enregistrement…' : 'Enregistrer une version'}
                </button>
              </footer>
            </div>
          </div>
        )}
      </main>
    </CoqueAdmin>
  )
}
