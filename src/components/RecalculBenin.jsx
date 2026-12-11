// src/components/RecalculBenin.jsx
// ═══════════════════════════════════════════════════════════════════════════
//  LE RECALCUL, VU PAR UN HUMAIN — RAPPORT D'ABORD, ÉCRITURE ENSUITE
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ POURQUOI CET ÉCRAN EXISTE.
//     Le moteur (`recalculEntreprisesBjn`) savait lire les périodes, recalculer
//     et comparer — mais rien ne le déclenchait. Un service qu'aucun écran
//     n'appelle est un service mort, exactement comme le constat de l'article
//     147 l'était avant le round 178.
//
//  ───────────────────────────────────────────────────────────────────────────
//  ⚠️ L'ORDRE DES BOUTONS EST LA SÉCURITÉ
//  ───────────────────────────────────────────────────────────────────────────
//     « Lancer le recalcul » ne veut PAS dire « écrire ». Il calcule et
//     affiche. C'est un acte LECTEUR, et il est offert en premier.
//
//     L'écriture est un second bouton, qui :
//       · n'existe qu'après un rapport ;
//       · affiche le nombre exact de bulletins touchés et le montant net ;
//       · demande une saisie de confirmation, pas un simple clic.
//
//  ⚠️ POURQUOI UNE SAISIE ET PAS UNE CASE À COCHER.
//     Réécrire la paie de toutes les entreprises d'un pays n'est pas une
//     action qu'on doit pouvoir faire en cliquant au mauvais endroit. Une case
//     se coche par réflexe ; un mot se tape.
//
//  ⚠️ CE QUE L'ÉCRAN N'ÉCRIT JAMAIS
//     · Un bulletin déjà remplacé (`est_vivant = false`) : le moteur l'écarte.
//     · Une baisse sans que l'écran l'ait affichée d'abord.
//     · Une rectification sur une entreprise non BJ : le périmètre vient du
//       pays, pas de la liste affichée.

import { useCallback, useMemo, useState } from 'react'
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, Clock,
  FileWarning, Loader2, Lock, RefreshCw, ShieldAlert,
} from 'lucide-react'
import { classerLot } from '../services/recalculPays'
import './RecalculBenin.css'

/** ⚠️ Le mot à taper. Volontairement long : il ne se tape pas par hasard. */
const MOT_DE_CONFIRMATION = 'RECALCULER'

const formaterFrancs = (n) => {
  const v = Math.round(Number(n) || 0)
  return `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('fr-FR')} FCFA`
}

export default function RecalculBenin({ preparer = null, appliquer = null }) {
  const [etat, setEtat] = useState('repos') // repos | calcul | pret | ecriture | fait | erreur
  const [rapport, setRapport] = useState(null)
  const [erreur, setErreur] = useState(null)
  const [resultat, setResultat] = useState(null)
  const [confirmation, setConfirmation] = useState('')
  const [voirBaisses, setVoirBaisses] = useState(false)

  //  ⚠️ Les fonctions sont injectées pour être testables sans base. En
  //     production, l'appelant passe celles du service ; ici, on refuse de
  //     deviner.
  const lancer = useCallback(async () => {
    if (typeof preparer !== 'function') {
      setErreur('Le recalcul n’est pas branché sur cet écran.')
      setEtat('erreur')
      return
    }
    setEtat('calcul')
    setErreur(null)
    setResultat(null)
    setConfirmation('')
    try {
      const brut = await preparer()
      setRapport(brut)
      setEtat('pret')
    } catch (e) {
      setErreur(e?.message || String(e))
      setEtat('erreur')
    }
  }, [preparer])

  //  ⚠️ Le classement se fait ICI, sur les lignes du moteur, avec la MÊME
  //     fonction que le reste du produit (`classerLot`). Un second tri
  //     afficherait un ordre différent de celui qui décide des écritures.
  const classement = useMemo(() => {
    if (!rapport?.lignes) return null
    return classerLot(rapport.lignes)
  }, [rapport])

  //  ⚠️ TOUT N'EST PAS ÉCRIVABLE, MÊME SI TOUT EST AFFICHÉ.
  //     Un écart dont la cause est un pointage incomplet (ou disparu) ne doit
  //     pas devenir un « trop-perçu » : il faut corriger les données d'abord.
  //     L'écran les montre, les compte, et refuse de les écrire.
  //
  //  ⚠️ Ce filtre est déclaré ICI, avant `ecrire` : le placer plus bas faisait
  //     référencer une variable avant sa déclaration, et l'écriture aurait
  //     capturé une valeur périmée.
  const nonRectifiables = useMemo(
    () => (classement?.aRectifier || []).filter((l) => l.diagnostic && l.diagnostic.rectifiable === false),
    [classement],
  )
  const ecrivables = useMemo(
    () => (classement?.aRectifier || []).filter((l) => !l.diagnostic || l.diagnostic.rectifiable !== false),
    [classement],
  )

  const ecrire = useCallback(async () => {
    if (confirmation.trim().toUpperCase() !== MOT_DE_CONFIRMATION) return
    if (!classement) return
    if (typeof appliquer !== 'function') {
      setErreur('L’écriture n’est pas branchée sur cet écran.')
      setEtat('erreur')
      return
    }
    setEtat('ecriture')
    setErreur(null)
    try {
      const res = await appliquer(ecrivables)
      setResultat(res)
      setEtat('fait')
    } catch (e) {
      setErreur(e?.message || String(e))
      setEtat('erreur')
    }
  }, [appliquer, classement, confirmation, ecrivables])

  //  ── Écran de repos ────────────────────────────────────────────────────
  if (etat === 'repos') {
    return (
      <section className="recalc">
        <header className="recalc-tete">
          <div>
            <h2>Recalcul des bulletins — Bénin</h2>
            <p className="recalc-sous">
              Recalcule les bulletins déjà remis des entreprises enregistrées au Bénin,
              avec le décompte hebdomadaire des heures supplémentaires (art. 142 et 147).
              <strong> Toutes leurs périodes de paie, sans exception.</strong>
            </p>
          </div>
        </header>

        <div className="recalc-avertissement">
          <ShieldAlert size={18} aria-hidden="true" />
          <div>
            <strong>Ce bouton ne modifie rien.</strong>
            <p>
              Il calcule et affiche les écarts : ce qui monte, ce qui baisse, et ce qui échoue.
              L’écriture est un second geste, distinct, qui demande de taper un mot.
            </p>
          </div>
        </div>

        <button type="button" className="recalc-bouton" onClick={lancer}>
          <RefreshCw size={16} aria-hidden="true" />
          Calculer les écarts
        </button>
      </section>
    )
  }

  //  ── Calcul en cours ───────────────────────────────────────────────────
  if (etat === 'calcul') {
    return (
      <section className="recalc recalc--attente">
        <Loader2 className="recalc-tourne" size={20} aria-hidden="true" />
        <p>
          Lecture des périodes remises, recalcul, comparaison…
          <span className="recalc-sous">Cela peut prendre du temps sur un historique long.</span>
        </p>
      </section>
    )
  }

  //  ── Erreur ────────────────────────────────────────────────────────────
  if (etat === 'erreur') {
    return (
      <section className="recalc recalc--erreur">
        <AlertTriangle size={20} aria-hidden="true" />
        <div>
          <strong>Le recalcul s’est arrêté.</strong>
          <p>{erreur}</p>
          {/*  ⚠️ Une erreur n'écrit rien. On le dit, parce que la question
               suivante d'un humain est toujours « est-ce que ça a été fait ? » */}
          <p className="recalc-sous">Aucun bulletin n’a été modifié.</p>
          <button type="button" className="recalc-bouton recalc-bouton--discret" onClick={() => setEtat('repos')}>
            Revenir au début
          </button>
        </div>
      </section>
    )
  }

  //  ── Après écriture ────────────────────────────────────────────────────
  if (etat === 'fait' && resultat) {
    return (
      <section className="recalc recalc--fait">
        <CheckCircle2 size={20} aria-hidden="true" />
        <div>
          <strong>{resultat.resume?.ecrites ?? 0} rectification(s) écrite(s).</strong>
          <p>
            Les originaux restent consultables : chaque rectification s’ajoute à côté,
            elle ne remplace rien.
            {resultat.resume?.sautees > 0 && ` ${resultat.resume.sautees} ligne(s) laissée(s) de côté.`}
            {resultat.resume?.echecs > 0 && ` ${resultat.resume.echecs} échec(s), à reprendre.`}
          </p>
          {resultat.resume?.montantNet !== 0 && (
            <p className="recalc-sous">
              Montant net : <strong>{formaterFrancs(resultat.resume.montantNet)}</strong>
              {' '}(positif = à verser aux salariés, négatif = trop-perçu à traiter).
            </p>
          )}
        </div>
      </section>
    )
  }

  //  ── Le rapport, et la décision ────────────────────────────────────────
  const resume = classement.resume
  const entreprises = rapport.parEntreprise || []
  const periodes = entreprises.reduce((a, e) => a + (e.periodes || 0), 0)
  const echecs = rapport.echecs || []
  const pretAEcrire = confirmation.trim().toUpperCase() === MOT_DE_CONFIRMATION

  return (
    <section className="recalc">
      <header className="recalc-tete">
        <div>
          <h2>Ce que le recalcul change</h2>
          <p className="recalc-sous">
            {entreprises.length} entreprise(s) béninoise(s) · {periodes} période(s) remise(s) ·
            {' '}{resume.total} bulletin(s) comparé(s)
          </p>
        </div>
      </header>

      {/*  ⚠️ LES BAISSES EN PREMIER. Le salarié a déjà reçu l'argent. */}
      <div className="recalc-tuiles">
        <div className="recalc-tuile recalc-tuile--baisse">
          <ArrowDownRight size={16} aria-hidden="true" />
          <span className="recalc-tuile-nombre">{resume.baisses}</span>
          <span className="recalc-tuile-mot">baisses</span>
          <span className="recalc-tuile-detail">net trop versé</span>
        </div>
        <div className="recalc-tuile recalc-tuile--hausse">
          <ArrowUpRight size={16} aria-hidden="true" />
          <span className="recalc-tuile-nombre">{resume.hausses}</span>
          <span className="recalc-tuile-mot">hausses</span>
          <span className="recalc-tuile-detail">net à verser</span>
        </div>
        <div className="recalc-tuile">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span className="recalc-tuile-nombre">{resume.identiques}</span>
          <span className="recalc-tuile-mot">inchangés</span>
          <span className="recalc-tuile-detail">rien à rectifier</span>
        </div>
        <div className="recalc-tuile">
          <Clock size={16} aria-hidden="true" />
          <span className="recalc-tuile-nombre">{resume.montantNet >= 0 ? '+' : '−'}{Math.abs(resume.montantNet).toLocaleString('fr-FR')}</span>
          <span className="recalc-tuile-mot">FCFA net</span>
          <span className="recalc-tuile-detail">sur l’ensemble</span>
        </div>
      </div>

      {/*  ⚠️ Le détail des baisses est REPLIÉ par défaut, mais présent et
           compté. Le cacher entièrement serait les effacer du rapport. */}
      {classement.baisses.length > 0 && (
        <div className="recalc-bloc recalc-bloc--baisse">
          <div className="recalc-bloc-tete">
            <AlertTriangle size={16} aria-hidden="true" />
            <strong>{classement.baisses.length} bulletin(s) en baisse</strong>
            <span className="recalc-sous">
              Le salarié a déjà reçu l’argent : la rectification constate un trop-perçu,
              elle ne le réclame pas d’elle-même.
            </span>
          </div>
          <button
            type="button"
            className="recalc-bouton recalc-bouton--discret"
            onClick={() => setVoirBaisses((v) => !v)}
            aria-expanded={voirBaisses}
          >
            {voirBaisses ? 'Masquer le détail' : 'Voir le détail'}
          </button>
          {voirBaisses && (
            <table className="recalc-table">
              <thead>
                <tr>
                  <th>Salarié</th><th>Entreprise</th><th>Période</th>
                  <th>Net payé</th><th>Net recalculé</th><th>Écart</th>
                </tr>
              </thead>
              <tbody>
                {classement.baisses.map((l) => (
                  <tr key={l.bulletinId}>
                    <td>{l.employeeNom}</td>
                    <td>{l.entrepriseNom || '—'}</td>
                    <td>{l.periode}</td>
                    <td>{formaterFrancs(l.avant?.net)}</td>
                    <td>{formaterFrancs(l.apres?.net)}</td>
                    <td className="recalc-negatif">{formaterFrancs(l.ecartNet)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/*  ⚠️ Une entreprise sans période n'est pas une erreur : c'est une
           entreprise qui n'a jamais remis de bulletin. On le dit, pour que
           « 0 ligne » ne se confonde pas avec « rien n'a été lu ». */}
      {entreprises.length > 0 && (
        <details className="recalc-plie">
          <summary>Détail par entreprise</summary>
          <table className="recalc-table">
            <thead>
              <tr><th>Entreprise</th><th>Périodes</th><th>Bulletins comparés</th><th>Échecs</th></tr>
            </thead>
            <tbody>
              {entreprises.map((e) => (
                <tr key={e.enterpriseId}>
                  <td>{e.nom}</td>
                  <td>{e.periodes}</td>
                  <td>{e.lignes}</td>
                  <td className={e.echecs > 0 ? 'recalc-negatif' : ''}>{e.echecs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      {/*  ⚠️ Les échecs sont TOUJOURS visibles, jamais repliés dans un
           <details>. Un lot à moitié traité qui se présente comme complet est
           pire qu'un lot qui échoue franchement. */}
      {echecs.length > 0 && (
        <div className="recalc-bloc recalc-bloc--echec">
          <div className="recalc-bloc-tete">
            <FileWarning size={16} aria-hidden="true" />
            <strong>{echecs.length} échec(s) — ces bulletins ne seront pas rectifiés</strong>
          </div>
          <ul className="recalc-liste">
            {echecs.slice(0, 20).map((e, i) => (
              <li key={`${e.employeeId || e.periode?.debut || i}`}>
                {e.nom || e.employeeId} {e.periode?.debut ? `· ${e.periode.debut}` : ''} — {e.erreur}
              </li>
            ))}
            {echecs.length > 20 && <li>… et {echecs.length - 20} autre(s).</li>}
          </ul>
        </div>
      )}

      {/*  ⚠️ CE QUI NE SERA PAS ÉCRIT, ET POURQUOI. Ce bloc est au premier
           niveau : un humain doit voir qu'une partie du lot est écartée, et
           que la raison n'est pas le barème mais les données. */}
      {nonRectifiables.length > 0 && (
        <div className="recalc-bloc recalc-bloc--baisse">
          <div className="recalc-bloc-tete">
            <FileWarning size={16} aria-hidden="true" />
            <strong>{nonRectifiables.length} écart(s) NE seront PAS rectifiés</strong>
            <span className="recalc-sous">
              Ces écarts ne viennent pas du barème mais des données. Les
              rectifier régulariserait un pointage manquant, pas un trop-perçu.
            </span>
          </div>
          <ul className="recalc-liste">
            {nonRectifiables.slice(0, 15).map((l) => (
              <li key={l.bulletinId}>
                {l.employeeNom} · {l.periode} — {l.diagnostic.texte}
              </li>
            ))}
            {nonRectifiables.length > 15 && <li>… et {nonRectifiables.length - 15} autre(s).</li>}
          </ul>
        </div>
      )}

      {/*  ── La décision ──────────────────────────────────────────────── */}
      <div className="recalc-decision">
        <div className="recalc-bloc-tete">
          <Lock size={16} aria-hidden="true" />
          <strong>Écrire les rectifications</strong>
        </div>
        <p className="recalc-sous">
          {ecrivables.length} bulletin(s) seront rectifiés, dont{' '}
          {classement.baisses.length} en baisse. Les originaux restent consultables.
          Les rectifications sont enregistrées en brouillon : elles ne partent pas
          aux salariés tant que vous ne les envoyez pas.
        </p>
        {ecrivables.length === 0 ? (
          <p className="recalc-sous">
            Aucun bulletin à rectifier : rien ne sera écrit.
          </p>
        ) : (
          <>
            <label className="recalc-champ">
              <span>
                Tapez <code>{MOT_DE_CONFIRMATION}</code> pour autoriser l’écriture
              </span>
              <input
                type="text"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                autoComplete="off"
                spellCheck="false"
                aria-describedby="recalc-aide-confirmation"
              />
            </label>
            <p id="recalc-aide-confirmation" className="recalc-sous">
              Cette saisie existe pour qu’un clic au mauvais endroit ne réécrive pas la paie.
            </p>
            <button
              type="button"
              className="recalc-bouton recalc-bouton--danger"
              onClick={ecrire}
              disabled={!pretAEcrire}
            >
              Écrire {ecrivables.length} rectification(s)
            </button>
          </>
        )}
      </div>
    </section>
  )
}
