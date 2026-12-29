// ═══════════════════════════════════════════════════════════
// ⏱️ TEMPS DE TRAVAIL — les deux seuils de pause et les bornes du taux de charge
//
// Déplacé de « Configuration pointeuse » vers « Mon entreprise », où il s'ouvre
// dans une fenêtre (TempsDeTravailModale). Même logique, mêmes appels :
//   · lecture et écriture des seuils de pause (`encheck_seuils_pause`,
//     `encheck_seuil_ecrire`) ;
//   · bornes du taux de charge (`chargerSeuilsPointage`, `encheck_seuil_charge_ecrire`).
// ═══════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Clock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  BORNES_SEUILS_PAUSE, invaliderCacheSeuils, validerSeuilsPause,
  SEUILS_CHARGE_USAGE, chargerSeuilsPointage, validerSeuilsCharge,
} from '../services/seuilsPointage'
import '../pages/ConfigurationPointeuse.css'

//  Les valeurs d'usage des deux seuils de pause — celles que le moteur
//  applique quand l'entreprise n'a rien réglé. Elles sont aussi semées en base
//  (`20261105000001`), et `SEUILS_PAR_DEFAUT` les porte ; recopiées ici pour
//  que « Revenir aux valeurs d'usage » n'ait pas à charger un module de paie.
const SEUILS_USAGE = { tolerance: 15, max: 120 }

function dateHeure(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('fr-FR', {
    day: '2-digit', month: '2-digit', year: '2-digit',
    hour: '2-digit', minute: '2-digit',
  })
}

/**
 * L'aperçu de l'onglet « Temps de travail » : ce que les deux seuils font à
 * une pause prévue de 90 minutes. Les trois cas sont CALCULÉS à partir des
 * champs — un seuil qu'on change change la démonstration, sinon l'aperçu
 * mentirait dès la première saisie.
 *
 *   · sous la tolérance  → « Normale » (dépassement chiffré) ;
 *   · au-delà de la tolérance, sous le plafond → « Dépassement » ;
 *   · au-delà du plafond → « Très longue » (c'est le plafond qui alerte).
 *
 * Le plafond l'emporte : une pause de 2 h 05 sur 90 prévues est « très
 * longue », pas « dépassement doublé ». Un fait, une alerte.
 */
function apercuSeuils({ tolerance, max }) {
  const prevue = 90
  const tol = Number(tolerance)
  const plafond = Number(max)
  const heures = (min) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`

  // Trois durées choisies pour tomber de part et d'autre des seuils saisis.
  const cas = [
    { min: prevue + 8 },
    { min: prevue + (Number.isFinite(tol) ? Math.max(1, tol + 6) : 21) },
    { min: Math.max(prevue + 36, (Number.isFinite(plafond) ? plafond : 120) + 5) },
  ]

  return cas.map(({ min }) => {
    const depasse = min - prevue
    if (Number.isFinite(plafond) && min > plafond) {
      return {
        duree: heures(min),
        badge: `Très longue · au-delà de ${plafond}`,
        ton: 'absent',
      }
    }
    if (Number.isFinite(tol) && depasse > tol) {
      return {
        duree: heures(min),
        badge: `Dépassement · ${depasse} min`,
        ton: 'retard',
      }
    }
    return {
      duree: heures(min),
      badge: `Normale · dépassement ${depasse} min`,
      ton: 'present',
    }
  })
}

export default function TempsDeTravailPanneau({ entrepriseId, nomAffiche = '' }) {
  const demandeSeuils = useRef(0)
  // ── Temps de travail : les deux seuils de pause ───────────────────────────
  //  `seuils` garde ce que le serveur dit ; `saisieSeuils` ce que l'admin tape.
  //  Deux états distincts, parce qu'un champ vidé n'est pas une valeur à
  //  envoyer — on ne l'écrase pas en base, on le montre en erreur.
  const [seuils, setSeuils] = useState(null)
  const [seuilsErreur, setSeuilsErreur] = useState(null)
  const [saisieSeuils, setSaisieSeuils] = useState({ tolerance: '', max: '' })
  const [erreurSaisie, setErreurSaisie] = useState(null)
  const [enregistrementSeuils, setEnregistrementSeuils] = useState(false)
  const [avisSeuils, setAvisSeuils] = useState(null)

  // ── Temps de travail : les bornes du taux de charge (faille n°5) ──────────
  //  Ces deux réglages existaient en base depuis F4 sans écran. Ils décident
  //  seulement si un message apparaît dans le bandeau : ce ne sont PAS des
  //  seuils de paie.
  const [charge, setCharge] = useState(null)
  const [saisieCharge, setSaisieCharge] = useState({ surcharge: '', sousUtilisation: '' })
  const [erreurCharge, setErreurCharge] = useState(null)
  const [enregistrementCharge, setEnregistrementCharge] = useState(false)
  const [avisCharge, setAvisCharge] = useState(null)

  // ── les deux seuils de pause : lecture ────────────────────────────────────
  //  On ne lit qu'en arrivant sur l'onglet : la page s'ouvre sur les pointeuses
  //  neuf fois sur dix, et un appel de plus au chargement serait payé pour tous.
  const chargerSeuils = useCallback(async (entId) => {
    if (!entId) return
    const demande = ++demandeSeuils.current
    setSeuilsErreur(null)
    const { data, error } = await supabase.rpc('encheck_seuils_pause', { p_enterprise: entId })
    if (demande !== demandeSeuils.current) return
    if (error) {
      console.warn('[Configuration pointeuse] seuils de pause indisponibles :', error.message)
      setSeuilsErreur(
        'Les seuils ne peuvent pas être lus pour le moment. Les valeurs d’usage restent '
        + 'appliquées par le moteur : rien n’est cassé, seul ce réglage est indisponible.',
      )
      setSeuils(null)
      return
    }
    const lu = data || {}
    setSeuils(lu)
    setSaisieSeuils({
      tolerance: String(lu.tolerance_minutes ?? ''),
      max: String(lu.max_minutes ?? ''),
    })
    setErreurSaisie(null)
    setAvisSeuils(null)
  }, [])



  // ── les bornes du taux de charge : lecture ────────────────────────────────
  //  On lit par le service déjà utilisé partout (`chargerSeuilsPointage`) :
  //  il applique déjà la règle « l'entreprise écrase le global ». Réécrire
  //  cette résolution ici aurait fait une deuxième vérité.
  const chargerCharge = useCallback(async (entId) => {
    if (!entId) return
    setErreurCharge(null)
    try {
      const lus = await chargerSeuilsPointage(entId, { force: true })
      const sur = lus.surchargePourcent ?? SEUILS_CHARGE_USAGE.surcharge
      const sous = lus.sousUtilisationPourcent ?? SEUILS_CHARGE_USAGE.sousUtilisation
      setCharge({ surcharge: sur, sousUtilisation: sous, chargement: lus.chargement })
      setSaisieCharge({ surcharge: String(sur), sousUtilisation: String(sous) })
      setAvisCharge(null)
    } catch (e) {
      console.warn('[Configuration pointeuse] bornes de charge indisponibles :', e?.message)
      setErreurCharge(
        'Les bornes du taux de charge ne peuvent pas être lues pour le moment. Les valeurs '
        + 'd’usage (110 % et 70 %) restent appliquées par le moteur : rien n’est cassé.',
      )
      setCharge(null)
    }
  }, [])



  // ── enregistrer : bornes d'abord, réseau ensuite, cache invalidé après ────
  const enregistrerSeuils = async () => {
    if (!entrepriseId || enregistrementSeuils) return
    const verdict = validerSeuilsPause({
      toleranceMinutes: saisieSeuils.tolerance,
      maxMinutes: saisieSeuils.max,
    })
    if (!verdict.ok) {
      setErreurSaisie(verdict.erreur)
      setAvisSeuils(null)
      return
    }

    setErreurSaisie(null)
    setEnregistrementSeuils(true)
    try {
      const { data, error } = await supabase.rpc('encheck_seuil_ecrire', {
        p_enterprise: entrepriseId,
        p_tolerance: verdict.valeurs.toleranceMinutes,
        p_max: verdict.valeurs.maxMinutes,
      })
      if (error) {
        // Le message de la base est déjà en français et nomme la règle refusée.
        setErreurSaisie(error.message || 'L’enregistrement a été refusé.')
        setAvisSeuils(null)
        return
      }

      //  Le cache de `seuilsPointage` vit en mémoire : sans cette ligne, les
      //  pages déjà ouvertes (Pointages, Rapports) gardent l'ancien chiffre
      //  jusqu'au rechargement — le défaut se voit en production, pas en recette.
      invaliderCacheSeuils(entrepriseId)

      setAvisSeuils({
        tolerance: verdict.valeurs.toleranceMinutes,
        max: verdict.valeurs.maxMinutes,
        auteur: data?.auteur || null,
        majLe: data?.maj_le || new Date().toISOString(),
      })
      await chargerSeuils(entrepriseId)
    } catch (error) {
      setErreurSaisie(error.message || 'L’enregistrement a échoué.')
      setAvisSeuils(null)
    } finally {
      setEnregistrementSeuils(false)
    }
  }

  // ── les bornes du taux de charge : enregistrement ─────────────────────────
  const enregistrerCharge = async () => {
    if (!entrepriseId || enregistrementCharge) return
    //  Bornes AVANT le réseau : l'écran ne laisse pas partir ce que la base
    //  refusera, et le message nomme la règle plutôt qu'un code d'erreur.
    const verdict = validerSeuilsCharge({
      surchargePourcent: saisieCharge.surcharge,
      sousUtilisationPourcent: saisieCharge.sousUtilisation,
    })
    if (!verdict.ok) {
      setErreurCharge(verdict.erreur)
      setAvisCharge(null)
      return
    }

    setErreurCharge(null)
    setEnregistrementCharge(true)
    const { data, error } = await supabase.rpc('encheck_seuil_charge_ecrire', {
      p_enterprise: entrepriseId,
      p_surcharge_pct: verdict.valeurs.surchargePourcent,
      p_sous_util_pct: verdict.valeurs.sousUtilisationPourcent,
    })
    setEnregistrementCharge(false)

    if (error) {
      //  Le message de la base est déjà en français et nomme la règle refusée.
      setErreurCharge(error.message || 'L’enregistrement a été refusé.')
      setAvisCharge(null)
      return
    }

    //  Le cache mémoire porte aussi ces deux clés : sans cette ligne, les
    //  pages déjà ouvertes gardent l'ancien chiffre jusqu'au rechargement.
    invaliderCacheSeuils(entrepriseId)
    await chargerSeuilsPointage(entrepriseId, { force: true })

    setAvisCharge({
      surcharge: verdict.valeurs.surchargePourcent,
      sousUtilisation: verdict.valeurs.sousUtilisationPourcent,
      auteur: data?.auteur || null,
      majLe: data?.maj_le || new Date().toISOString(),
    })
    await chargerCharge(entrepriseId)
  }

  const revenirAuxValeursDusageCharge = () => {
    setSaisieCharge({
      surcharge: String(SEUILS_CHARGE_USAGE.surcharge),
      sousUtilisation: String(SEUILS_CHARGE_USAGE.sousUtilisation),
    })
    setErreurCharge(null)
    setAvisCharge(null)
  }

  const revenirAuxValeursDusage = () => {
    setSaisieSeuils({
      tolerance: String(SEUILS_USAGE.tolerance),
      max: String(SEUILS_USAGE.max),
    })
    setErreurSaisie(null)
    setAvisSeuils(null)
  }

  // Une lecture à l'ouverture, puis à chaque changement d'entreprise.
  useEffect(() => {
    if (!entrepriseId) return
    chargerSeuils(entrepriseId)
    chargerCharge(entrepriseId)
  }, [entrepriseId, chargerSeuils, chargerCharge])

  return (
          <section className="cp-vue tdt-panneau" aria-labelledby="tdt-titre">
                        <header className="cp-vue-tete">
              <div>
                <p className="cp-eyebrow">Ce que le moteur applique</p>
                <h2 id="tdt-titre" className="cp-titre-vue">Temps de travail<span>.</span></h2>
              </div>
              <p className="cp-tete-note">
                <Clock size={11} aria-hidden="true" />
                {nomAffiche}
              </p>
            </header>

            {seuilsErreur && (
              <p className="cp-erreur" role="alert">{seuilsErreur}</p>
            )}

            {seuils && (
              <>
                <div className="cp-grille-seuils">
                  <div className="cp-ligne-seuil">
                    <div className="cp-seuil-libelle">
                      <b id="cp-seuil-tol-titre">Tolérance de dépassement</b>
                      <small id="cp-seuil-tol-aide">
                        Une pause peut dépasser son créneau de ce nombre de minutes avant
                        d’être signalée. Ce n’est pas la pause prévue : elle vient de la
                        grille horaire de chaque employé. Sans grille, cette règle ne
                        s’applique pas — il n’y a rien à comparer.
                      </small>
                    </div>
                    <div className="cp-seuil-saisie">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={BORNES_SEUILS_PAUSE.pauseToleranceMinutes.min}
                        max={BORNES_SEUILS_PAUSE.pauseToleranceMinutes.max}
                        step="1"
                        value={saisieSeuils.tolerance}
                        onChange={(e) => {
                          setSaisieSeuils((s) => ({ ...s, tolerance: e.target.value }))
                          setErreurSaisie(null)
                          setAvisSeuils(null)
                        }}
                        aria-labelledby="cp-seuil-tol-titre"
                        aria-describedby="cp-seuil-tol-aide cp-seuil-erreur"
                      />
                      <span>min</span>
                    </div>
                  </div>

                  <div className="cp-ligne-seuil">
                    <div className="cp-seuil-libelle">
                      <b id="cp-seuil-max-titre">Plafond d’une pause</b>
                      <small id="cp-seuil-max-aide">
                        Au-delà, la pause est marquée « très longue » et le manager est
                        prévenu — <b>même sans grille horaire</b>, puisque c’est une durée
                        absolue et non un écart. Une sortie en pleine pause au-delà de ce
                        plafond demande une vérification.
                      </small>
                    </div>
                    <div className="cp-seuil-saisie">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={BORNES_SEUILS_PAUSE.pauseDureeMaxMinutes.min}
                        max={BORNES_SEUILS_PAUSE.pauseDureeMaxMinutes.max}
                        step="1"
                        value={saisieSeuils.max}
                        onChange={(e) => {
                          setSaisieSeuils((s) => ({ ...s, max: e.target.value }))
                          setErreurSaisie(null)
                          setAvisSeuils(null)
                        }}
                        aria-labelledby="cp-seuil-max-titre"
                        aria-describedby="cp-seuil-max-aide cp-seuil-erreur"
                      />
                      <span>min</span>
                    </div>
                  </div>

                  {/* L'aperçu : ce que ces deux valeurs font à une journée réelle.
                      Les durées sont calculées, pas écrites — changer un champ
                      change la démonstration, et c'est tout l'intérêt. La pause
                      prévue de 90 min est l'exemple, pas une règle. */}
                  <div className="cp-seuil-apercu">
                    <h3>Avec ces deux valeurs, sur une pause prévue de 90 min</h3>
                    <ul>
                      {apercuSeuils(saisieSeuils).map(({ duree, badge, ton }) => (
                        <li key={duree}>
                          <span className="cp-seuil-duree">{duree}</span>
                          <span className={`cp-seuil-pastille`} data-ton={ton}>{badge}</span>
                        </li>
                      ))}
                    </ul>
                    {/*  La deuxième règle, dite à part : elle ne dépend pas de la
                        grille. Le confondre avec la tolérance ferait croire à un
                        administrateur que son plafond ne sert à rien sans grille.
                        (Vérifié en base le 22/11/2026 : un employé sans aucune
                        grille, pause de 150 min → marquée « très longue ».) */}
                    <p className="cp-seuil-note-grille">
                      Sans grille horaire, seule la deuxième règle s’applique : une pause
                      de plus de {saisieSeuils.max || '…'} min reste « très longue ». Le
                      dépassement, lui, n’a pas de créneau à quoi se comparer.
                    </p>
                  </div>
                </div>

                {erreurSaisie && (
                  <p className="cp-erreur" role="alert" id="cp-seuil-erreur">{erreurSaisie}</p>
                )}

                {avisSeuils && (
                  <p className="cp-sceau" data-ton="ok" role="status">
                    Enregistré. Tolérance {avisSeuils.tolerance} min · plafond {avisSeuils.max} min
                    {avisSeuils.auteur ? ` — par ${avisSeuils.auteur}` : ''}
                    {avisSeuils.majLe ? `, le ${dateHeure(avisSeuils.majLe)}` : ''}.
                  </p>
                )}

                <div className="cp-seuil-pied">
                  <button
                    type="button"
                    className="cp-bouton"
                    onClick={enregistrerSeuils}
                    disabled={enregistrementSeuils}
                  >
                    <Check size={14} aria-hidden="true" />
                    {enregistrementSeuils ? 'Enregistrement…' : 'Enregistrer'}
                  </button>
                  <button
                    type="button"
                    className="cp-bouton-creux"
                    onClick={revenirAuxValeursDusage}
                    disabled={enregistrementSeuils}
                  >
                    Valeurs d’usage
                  </button>
                  {seuils.maj_le && (
                    <p className="cp-seuil-trace">
                      Dernière modification : <strong>{dateHeure(seuils.maj_le)}</strong>
                      {seuils.maj_par ? <> · par <strong>{seuils.maj_par}</strong></> : null}
                    </p>
                  )}
                </div>

                <p className="cp-note">
                  La pause <em>prévue</em> n’est pas réglée ici : elle vient de la grille
                  horaire de chaque employé. Ce seuil-ci dit seulement quand un
                  dépassement devient anormal. Chaque enregistrement est tracé au nom de
                  son auteur, avec l’ancienne et la nouvelle valeur, dans le journal
                  d’audit.
                </p>
              </>
            )}

            {!seuils && !seuilsErreur && (
              <p className="cp-note" role="status">Lecture des seuils…</p>
            )}

            {/* ── LES BORNES DU TAUX DE CHARGE (faille n°5) ──────────────────
                Réglables en base depuis F4, sans écran jusqu'ici. Elles ne
                décident PAS d'un montant : seulement si un message apparaît
                dans le bandeau d'alertes. */}
            <section className="cp-seuils-charge" aria-labelledby="cp-charge-titre">
              <header className="cp-seuils-charge-tete">
                <div>
                  <p className="cp-eyebrow">Ce que le bandeau signale</p>
                  <h3 className="cp-seuils-charge-titre" id="cp-charge-titre">
                    Taux de charge<span>.</span>
                  </h3>
                </div>
                <p className="cp-seuils-charge-note">
                  Bornes de LECTURE, pas de paie : aucun montant n’en dépend. Une entreprise
                  qui travaille structurellement au-delà de son seuil reçoit un message ;
                  c’est ici qu’on décide lequel.
                </p>
              </header>

              {charge && (
                <div className="cp-grille-seuils">
                  <div className="cp-ligne-seuil">
                    <div className="cp-seuil-libelle">
                      <b id="cp-charge-sur-titre">Surcharge détectée au-delà de</b>
                      <small id="cp-charge-sur-aide">
                        Valeur d’usage : {SEUILS_CHARGE_USAGE.surcharge} %. Doit rester
                        <strong> au-dessus </strong> du seuil de sous-utilisation.
                      </small>
                    </div>
                    <div className="cp-seuil-saisie">
                      <input
                        type="number"
                        min="1"
                        max="1000"
                        step="1"
                        inputMode="numeric"
                        aria-labelledby="cp-charge-sur-titre"
                        aria-describedby="cp-charge-sur-aide"
                        value={saisieCharge.surcharge}
                        onChange={(e) => {
                          setSaisieCharge((v) => ({ ...v, surcharge: e.target.value }))
                          setErreurCharge(null)
                        }}
                        disabled={enregistrementCharge}
                      />
                      <span className="cp-seuil-unite">%</span>
                    </div>
                  </div>

                  <div className="cp-ligne-seuil">
                    <div className="cp-seuil-libelle">
                      <b id="cp-charge-sous-titre">Sous-utilisation en dessous de</b>
                      <small id="cp-charge-sous-aide">
                        Valeur d’usage : {SEUILS_CHARGE_USAGE.sousUtilisation} %. Doit rester
                        strictement sous le seuil de surcharge.
                      </small>
                    </div>
                    <div className="cp-seuil-saisie">
                      <input
                        type="number"
                        min="1"
                        max="1000"
                        step="1"
                        inputMode="numeric"
                        aria-labelledby="cp-charge-sous-titre"
                        aria-describedby="cp-charge-sous-aide"
                        value={saisieCharge.sousUtilisation}
                        onChange={(e) => {
                          setSaisieCharge((v) => ({ ...v, sousUtilisation: e.target.value }))
                          setErreurCharge(null)
                        }}
                        disabled={enregistrementCharge}
                      />
                      <span className="cp-seuil-unite">%</span>
                    </div>
                  </div>
                </div>
              )}

              {erreurCharge && (
                <p className="cp-erreur" role="alert" id="cp-charge-erreur">{erreurCharge}</p>
              )}

              {avisCharge && (
                <p className="cp-sceau" data-ton="ok" role="status">
                  Enregistré. Surcharge {avisCharge.surcharge} % · sous-utilisation{' '}
                  {avisCharge.sousUtilisation} %
                  {avisCharge.auteur ? ` — par ${avisCharge.auteur}` : ''}
                  {avisCharge.majLe ? `, le ${dateHeure(avisCharge.majLe)}` : ''}.
                </p>
              )}

              <div className="cp-seuil-pied">
                <button
                  type="button"
                  className="cp-bouton"
                  onClick={enregistrerCharge}
                  disabled={enregistrementCharge || !charge}
                >
                  <Check size={14} aria-hidden="true" />
                  {enregistrementCharge ? 'Enregistrement…' : 'Enregistrer'}
                </button>
                <button
                  type="button"
                  className="cp-bouton-creux"
                  onClick={revenirAuxValeursDusageCharge}
                  disabled={enregistrementCharge}
                >
                  Valeurs d’usage
                </button>
              </div>

              <p className="cp-note">
                110 % et 70 % sont des choix de lecture du produit, pas une norme. Chaque
                enregistrement est tracé au nom de son auteur, avec l’ancienne et la nouvelle
                valeur, dans le journal d’audit.
              </p>
            </section>
          </section>
  )
}
