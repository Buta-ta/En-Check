// src/components/ChangementFondement.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 198 — L'ÉCRAN QUI MANQUAIT À L'ACTE
// ═══════════════════════════════════════════════════════════════════════════
//
// Au round 196, l'acte de changement de fondement existait en base et en
// logique. Il lui manquait son écran : personne ne pouvait ni demander, ni
// confirmer, ni appliquer.
//
// ⚠️ CE QUE CET ÉCRAN DOIT EMPÊCHER, ET QUI EST LE VRAI SUJET.
//
//   · Qu'on « promeuve » une règle en modifiant sa nature. L'écran ne propose
//     que l'ACTE : il ne touche jamais l'ancienne version.
//   · Que le superadministrateur choisisse une date passée. Le champ est
//     borné à demain côté écran, mais la vérification qui compte est ailleurs
//     (`changementFondement.js` ET la base la refusent) — un client peut
//     appeler PostgREST directement.
//   · Qu'une règle soit changée sans que l'entreprise le sache. La voie
//     exceptionnelle passe par `appliquerEtNotifier`, jamais par
//     `appliquer` tout court.
//
// ⚠️ ET IL DIT LE PASSÉ. La phrase « vos bulletins antérieurs gardent leur
//   fondement d'origine » est répétée à CHAQUE étape. Ce n'est pas une
//   redondance : c'est la seule promesse qui rassure sur la réécriture du
//   passé, et elle se lit au moment où la question se pose.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo, useState } from 'react'
import { AlertTriangle, Check, Clock, Info } from 'lucide-react'
import {
  ETAPE,
  SENS,
  verifierEnvoi,
  verifierApplication,
  motifDeLActe,
} from '../lib/changementFondement'
import { libelleDeLActe } from '../lib/notificationEntreprise'
import EnSavoirPlusDoc from './EnSavoirPlusDoc'
import { AIDE } from '../data/aide'

const aujourdhui = () => new Date().toISOString().slice(0, 10)
const demain = () => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return d.toISOString().slice(0, 10)
}

const VIDE = {
  reference: '',
  article: '',
  preuve: 'LU',
  nouveauTaux: '',
  dateEffet: '',
  motifSansConfirmation: '',
}

/**
 * @param {object} props
 * @param {object|null} props.regle        la règle d'entreprise en vigueur
 * @param {Array} props.actes              l'historique des actes
 * @param {string} props.role             `super_admin` | `admin`
 * @param {(saisie: object) => Promise<void>} [props.onDemander]
 * @param {(acte: object) => Promise<void>} [props.onConfirmer]
 * @param {(acte: object, options: object) => Promise<void>} [props.onRefuser]
 * @param {(acte: object, options: object) => Promise<void>} [props.onAppliquer]
 * @param {boolean} [props.desactive]
 */
export default function ChangementFondement({
  regle = null,
  actes = [],
  role = 'admin',
  onDemander = null,
  onConfirmer = null,
  onRefuser = null,
  onAppliquer = null,
  desactive = false,
}) {
  const [saisie, setSaisie] = useState(VIDE)
  const [ouvert, setOuvert] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [message, setMessage] = useState('')
  const [acteEnCours, setActeEnCours] = useState(null)

  const estSuperAdmin = role === 'super_admin'
  const maj = (champ, valeur) => setSaisie((s) => ({ ...s, [champ]: valeur }))

  /*  ⚠️ LA MÊME FONCTION QUE LA BASE. Trois validations écrites séparément
      finiraient par ne plus dire la même chose. */
  const decision = useMemo(() => verifierEnvoi({
    natureActuelle: regle?.nature || null,
    ancienTaux: regle?.taux ?? null,
    nouveauTaux: saisie.nouveauTaux,
    dateEffet: saisie.dateEffet,
    aujourdhui: aujourdhui(),
    fondement: {
      nature: 'CONVENTION',
      reference: saisie.reference,
      article: saisie.article,
      preuve: saisie.preuve,
    },
  }), [regle, saisie])

  /*  ⚠️ L'APERÇU DE L'ACTE — ce que l'entreprise lira. Le montrer AVANT
      l'envoi évite d'écrire une phrase qu'on regrette : c'est le texte qui
      sera opposé, pas l'intention. */
  const apercu = useMemo(() => {
    if (!decision.ok) return null
    return motifDeLActe({
      ancienTaux: regle?.taux ?? null,
      nouveauTaux: saisie.nouveauTaux,
      sens: decision.sens,
      fondement: { reference: saisie.reference, article: saisie.article },
      dateEffet: saisie.dateEffet,
    })
  }, [decision, regle, saisie])

  const envoyer = async () => {
    if (!decision.ok || !onDemander || envoi) return
    setEnvoi(true)
    setMessage('')
    try {
      await onDemander({
        regleId: regle?.id,
        fondementReference: saisie.reference,
        fondementArticle: saisie.article,
        fondementPreuve: saisie.preuve,
        nouveauTaux: Number(saisie.nouveauTaux),
        dateEffet: saisie.dateEffet,
      })
      setMessage('Demande enregistrée. L’entreprise doit confirmer avant toute application.')
      setSaisie(VIDE)
      setOuvert(false)
    } catch (e) {
      setMessage(e?.message || 'La demande a échoué.')
    } finally {
      setEnvoi(false)
    }
  }

  const appliquer = async (acte, sansConfirmation) => {
    if (!onAppliquer) return
    setEnvoi(true)
    setMessage('')
    try {
      /*  ⚠️ VÉRIFICATION AVANT L'APPEL, avec la même fonction que la base.
          Une date devenue passée entre la demande et aujourd'hui doit être
          refusée ici — sinon l'écran laisse croire qu'on va appliquer, et le
          serveur refuse. */
      const v = verifierApplication({
        etape: acte.etape,
        confirmeParLEntreprise: Boolean(acte.confirmee_par),
        sansConfirmation,
        motifSansConfirmation: saisie.motifSansConfirmation,
        dateEffet: acte.date_effet,
        aujourdhui: aujourdhui(),
        sens: acte.sens,
      })
      if (!v.ok) {
        setMessage(v.motif)
        return
      }
      await onAppliquer(acte, {
        sansConfirmation,
        motif: sansConfirmation ? saisie.motifSansConfirmation : null,
      })
      setMessage(
        sansConfirmation
          ? 'Appliqué sans confirmation. L’entreprise a été prévenue — elle ne l’a pas consenti.'
          : 'Appliqué après confirmation de l’entreprise, qui en a été informée.',
      )
      setSaisie(VIDE)
      setActeEnCours(null)
    } catch (e) {
      setMessage(e?.message || 'L’application a échoué.')
    } finally {
      setEnvoi(false)
    }
  }

  const confirmer = async (acte, accepter) => {
    const f = accepter ? onConfirmer : onRefuser
    if (!f) return
    if (!accepter && saisie.motifSansConfirmation.trim().length < 10) {
      setMessage('Un refus sans motif ne permet aucune nouvelle demande : dix caractères au moins.')
      return
    }
    setEnvoi(true)
    setMessage('')
    try {
      await f(acte, { motif: saisie.motifSansConfirmation.trim() || null })
      setMessage(
        accepter
          ? 'Confirmé. Le superadministrateur peut maintenant appliquer le changement.'
          : 'Refus enregistré. Aucune règle n’a été modifiée ; le superadministrateur est informé.',
      )
      setSaisie(VIDE)
      setActeEnCours(null)
    } catch (e) {
      setMessage(e?.message || 'L’enregistrement a échoué.')
    } finally {
      setEnvoi(false)
    }
  }

  const promouvable = regle && regle.nature === 'entreprise'

  /*  ⚠️ RIEN À DIRE → RIEN À AFFICHER.
      Une section vide (« Changement de fondement » puis rien) se lit comme une
      panne, et elle décale la numérotation des sections voisines : un test de
      page a signalé que la première section n'était plus celle du plafond
      journalier. Le défaut n'était pas dans le test, il était ici. */
  if (!regle && (!Array.isArray(actes) || actes.length === 0)) return null

  return (
    <div className="ot-rules-section">
      <h3>Changement de fondement</h3>

      {/*  ⚠️ L'ÉTAT ACTUEL, EN UNE PHRASE. Sans lui, l'écran demande d'agir
          sans dire sur quoi. */}
      {regle ? (
        <p className="ot-aide">
          Taux en vigueur : <strong>{Number(regle.taux)} %</strong>
          {regle.article_cite ? ` (${regle.article_cite})` : ''} — fondé sur{' '}
          {regle.nature === 'entreprise'
            ? 'une décision de l’entreprise. Aucun texte ne le fixe : c’est le cas où un fondement peut être retrouvé.'
            : 'une convention collective.'}
        </p>
      ) : (
        <p className="ot-aide">
          <Info size={13} aria-hidden="true" /> Aucun taux n’est enregistré : il n’y a
          rien à promouvoir. Fixez d’abord un taux.
        </p>
      )}

      {regle && !promouvable && (
        <p className="ot-aide">
          <Info size={13} aria-hidden="true" /> Ce taux est déjà fondé sur une
          convention : il n’y a pas de fondement à retrouver.
        </p>
      )}

      {/*  ⚠️ LA PROMESSE, RÉPÉTÉE. Ce n'est pas une redondance : elle répond à
          la seule inquiétude qui compte ici — « est-ce que vous allez réécrire
          mes anciens bulletins ? ». */}
      {promouvable && (
        <EnSavoirPlusDoc
          entree={AIDE.CHANGEMENT_FONDEMENT}
          quand="passee"
          titre="Pourquoi aucun bulletin passé n’est réécrit"
          className="ot-aide"
        />
      )}

      {promouvable && !ouvert && (
        <p className="ot-aide">
          <button type="button" className="contrat-action" disabled={desactive} onClick={() => setOuvert(true)}>
            Retrouver un fondement
          </button>
        </p>
      )}

      {promouvable && ouvert && (
        <>
          <div className="ot-rang">
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="cf-reference">Convention retrouvée</label>
              <input
                id="cf-reference"
                className="ot-champ-cadre"
                type="text"
                disabled={desactive || envoi}
                value={saisie.reference}
                onChange={(e) => maj('reference', e.target.value)}
                placeholder="ex. Convention collective de branche du 12 mars 2026"
              />
            </div>
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="cf-article">Article</label>
              <input
                id="cf-article"
                className="ot-champ-cadre"
                type="text"
                disabled={desactive || envoi}
                value={saisie.article}
                onChange={(e) => maj('article', e.target.value)}
                placeholder="art. 14"
              />
            </div>
          </div>

          <div className="ot-rang">
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="cf-preuve">Preuve</label>
              <select
                id="cf-preuve"
                className="ot-champ-cadre"
                disabled={desactive || envoi}
                value={saisie.preuve}
                onChange={(e) => maj('preuve', e.target.value)}
              >
                <option value="LU">Texte lu</option>
                <option value="LU_PARTIELLEMENT">Lu partiellement</option>
                <option value="RESUME_SEULEMENT">Résumé seulement (refusé)</option>
                <option value="NON_LU">Non lu (refusé)</option>
              </select>
            </div>
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="cf-taux">Nouveau taux (%)</label>
              <input
                id="cf-taux"
                className="ot-champ-cadre"
                type="number"
                min="0"
                max="200"
                step="0.01"
                disabled={desactive || envoi}
                value={saisie.nouveauTaux}
                onChange={(e) => maj('nouveauTaux', e.target.value)}
                placeholder="le taux que fixe la convention"
              />
            </div>
          </div>

          <div className="ot-champ">
            <label className="ot-etiquette" htmlFor="cf-date">
              Applicable à partir du {estSuperAdmin ? '(vous choisissez la date)' : ''}
            </label>
            <input
              id="cf-date"
              className="ot-champ-cadre"
              type="date"
              min={demain()}
              disabled={desactive || envoi}
              value={saisie.dateEffet}
              onChange={(e) => maj('dateEffet', e.target.value)}
            />
            <span className="ot-aide">
              Jamais dans le passé : la règle retrouvée ne vaut pas pour des paies
              déjà établies sans elle.
            </span>
          </div>

          {/*  ⚠️ L'APERÇU DE CE QUE L'ENTREPRISE LIRA. */}
          {apercu && (
            <p className="ot-aide">
              <Info size={13} aria-hidden="true" /> Ce que l’entreprise lira : « {apercu} »
            </p>
          )}

          {decision.ok ? (
            <p className="ot-aide">
              <Check size={13} aria-hidden="true" /> {decision.motif}
            </p>
          ) : (
            <p className="ot-aide">
              <AlertTriangle size={13} aria-hidden="true" /> {decision.motif}
            </p>
          )}

          <p className="ot-aide">
            <button
              type="button"
              className="contrat-action"
              disabled={!decision.ok || envoi || desactive || !onDemander}
              onClick={envoyer}
            >
              {envoi ? 'Envoi…' : 'Demander le changement'}
            </button>{' '}
            <button
              type="button"
              className="contrat-action"
              disabled={envoi}
              onClick={() => { setOuvert(false); setSaisie(VIDE); setMessage('') }}
            >
              Annuler
            </button>
          </p>
        </>
      )}

      {/*  ⚠️ L'HISTORIQUE, PARCE QUE C'EST LUI QUI PROUVE QU'ON N'A RIEN
          RÉÉCRIT. Un acte appliqué reste lisible, avec son ancien taux. */}
      {Array.isArray(actes) && actes.length > 0 && (
        <div className="ot-champ">
          <h4 className="ot-etiquette">Actes de changement de fondement</h4>
          <ul className="ot-aide">
            {actes.map((a) => {
              const l = libelleDeLActe(a)
              const peutConfirmer = a.etape === ETAPE.A_CONFIRMER || a.etape === ETAPE.DEMANDEE
              const peutAppliquer = a.etape === ETAPE.CONFIRMEE
              return (
                <li key={a.id}>
                  <strong>{a.ancien_taux} % → {a.nouveau_taux} %</strong>
                  {' — '}
                  {a.fondement_reference}, {a.fondement_article}
                  {' — '}
                  <em>{l.texte}</em>
                  {l.ton === 'critique' && (
                    <> <AlertTriangle size={12} aria-hidden="true" /></>
                  )}
                  {l.ton === 'attention' && (
                    <> <Clock size={12} aria-hidden="true" /></>
                  )}

                  {/*  ⚠️ LE CÔTÉ ENTREPRISE : confirmer ou refuser. */}
                  {!estSuperAdmin && peutConfirmer && (
                    <span>
                      {' '}
                      <button
                        type="button"
                        className="contrat-action"
                        disabled={envoi || desactive}
                        onClick={() => confirmer(a, true)}
                      >
                        Confirmer
                      </button>{' '}
                      <button
                        type="button"
                        className="contrat-action"
                        disabled={envoi || desactive}
                        onClick={() => confirmer(a, false)}
                      >
                        Refuser
                      </button>
                    </span>
                  )}

                  {/*  ⚠️ LE CÔTÉ SUPERADMIN : appliquer, avec ou sans accord. */}
                  {estSuperAdmin && (peutAppliquer || peutConfirmer) && (
                    <span>
                      {' '}
                      <button
                        type="button"
                        className="contrat-action"
                        disabled={envoi || desactive || !peutAppliquer}
                        onClick={() => appliquer(a, false)}
                      >
                        Appliquer
                      </button>{' '}
                      <button
                        type="button"
                        className="contrat-action"
                        disabled={envoi || desactive}
                        onClick={() => {
                          setActeEnCours(a)
                          if (saisie.motifSansConfirmation.trim().length >= 20) {
                            appliquer(a, true)
                          } else {
                            setMessage(
                              'La voie exceptionnelle exige un motif d’au moins vingt caractères : '
                              + 'saisissez-le dans le champ ci-dessous, puis relancez.',
                            )
                          }
                        }}
                      >
                        Appliquer sans confirmation
                      </button>
                    </span>
                  )}
                </li>
              )
            })}
          </ul>

          {(acteEnCours || estSuperAdmin) && (
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="cf-motif">
                Motif (obligatoire pour un refus et pour la voie exceptionnelle)
              </label>
              <textarea
                id="cf-motif"
                className="ot-champ-cadre"
                disabled={desactive || envoi}
                value={saisie.motifSansConfirmation}
                onChange={(e) => maj('motifSansConfirmation', e.target.value)}
                placeholder="pourquoi cette décision, et à quoi elle répond"
              />
              <span className="ot-aide">
                ⚠️ La voie exceptionnelle n’est pas un raccourci : l’entreprise est
                prévenue <strong>et</strong> le motif lui est transmis.
              </span>
            </div>
          )}
        </div>
      )}

      {message && <p className="ot-aide" role="status">{message}</p>}

      {/*  📚 LE POINT DE SORTIE — ce qu'un acte de changement engage, et à
          quelle condition il devient critique. */}
      <EnSavoirPlusDoc
        entree={AIDE.CHANGEMENT_FONDEMENT}
        quand="sans_confirmation"
        titre="Ce qu’un changement de fondement engage"
        className="ot-aide"
      />
    </div>
  )
}
