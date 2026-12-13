// src/components/TauxHeuresComplementaires.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE TAUX DES HEURES COMPLÉMENTAIRES, SAISI AVEC SA PREUVE
// ═══════════════════════════════════════════════════════════════════════════
//
// CE QUE CET ÉCRAN NE FAIT PAS
//   Il ne propose PAS de taux par défaut. Le champ est VIDE, et le restera
//   tant que quelqu'un n'aura pas écrit une valeur, une source, un article et
//   une date. Les 10 % et 25 % sont français (L3123-29) : les pré-remplir
//   ferait payer à des salariés béninois une règle qui ne les concerne pas.
//
// ⚠️ ET IL DIT POURQUOI LE CHAMP EST VIDE.
//   Un champ vide sans explication se lit « le produit a oublié ». Le texte
//   sous le champ dit l'inverse : aucun texte national ne fixe ce taux, il
//   relève d'une convention de branche, et tant qu'il n'est pas saisi les
//   heures sont COMPTÉES et non VALORISÉES.
//
// ⚠️ LE REFUS EST DIT AVANT L'ENREGISTREMENT.
//   `validerTauxComplementaires` tourne à la frappe, pas au clic : l'employeur
//   voit ce qui manque pendant qu'il remplit, avec la même fonction qui garde
//   la base. Un refus qui n'arriverait qu'après l'aller-retour ferait perdre
//   la saisie.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo, useState } from 'react'
import { AlertTriangle, Check, Info } from 'lucide-react'
import { validerTauxComplementaires, NATURES_TAUX } from '../lib/tauxHeuresComplementaires'
import EnSavoirPlusDoc from './EnSavoirPlusDoc'
import { AIDE } from '../data/aide'
import {
  REPONSE_CONVENTION,
  PREMIERE_QUESTION,
  CE_QUE_DIT_LA_LOI,
  parcoursDeSaisie,
} from '../lib/guideSaisieTaux'

const VIDE = {
  valeur: '',
  nature: NATURES_TAUX.CONVENTION,
  sourceReference: '',
  sourceNature: 'CONVENTION',
  sourcePreuve: 'LU',
  article: '',
  motif: '',
  dateEffet: '',
}

/**
 * @param {object} props
 * @param {object|null} props.tauxActuel
 *        la ligne applicable (`{ taux, nature, source_reference, article_cite,
 *        motif, date_effet }`), ou null.
 * @param {(saisie: object) => Promise<void>} [props.onEnregistrer]
 * @param {boolean} [props.desactive]
 */
export default function TauxHeuresComplementaires({
  tauxActuel = null,
  onEnregistrer = null,
  desactive = false,
}) {
  const [saisie, setSaisie] = useState(VIDE)
  /*  ⚖️ ROUND 192 (R7) — LA DATE DE LECTURE DU TEXTE.
      ⚠️ Elle n'est PAS décorative : c'est elle qui permet de dire, dans deux
         ans, que ce taux repose sur un texte que personne n'a rouvert. Sans
         elle, `source_lu_le` reste vide, et la valorisation répondra
         « âge inconnu » sur CHAQUE bulletin — un aveu, mais un aveu qu'on
         pouvait éviter en demandant la date une fois.
      ⚠️ Par défaut : le jour même. L'employeur qui saisit un taux vient de
         lire le texte — c'est le cas ordinaire. Il peut la changer. */
  const [luLe, setLuLe] = useState(() => new Date().toISOString().slice(0, 10))
  const [ouvert, setOuvert] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [message, setMessage] = useState('')
  /*  🧭 ROUND 197 — LA MARCHE, AVANT LE CHIFFRE.
      ⚠️ `null` au départ, donc l'écran s'ouvre sur la QUESTION, pas sur le
         champ « Majoration (%) ». C'est tout l'objet du round : un champ
         numérique vide reçoit toujours un chiffre ; une question sur la
         convention reçoit une réponse, et cette réponse oriente la saisie. */
  const [reponseConvention, setReponseConvention] = useState(null)
  const [conventionConnue, setConventionConnue] = useState(false)

  const guide = useMemo(
    () => parcoursDeSaisie({ reponseConvention, conventionConnue }),
    [reponseConvention, conventionConnue],
  )
  /*  ⚠️ TANT QUE LA MARCHE N'EST PAS NOMMÉE, LE CHAMP RESTE FERMÉ.
      Ce n'est pas une politesse d'ergonomie : c'est la seule façon d'empêcher
      qu'un chiffre entre sans qu'on sache d'où il vient. */
  const marcheNommee = reponseConvention !== null && guide.peutSaisirUnTaux

  const maj = (champ, valeur) => setSaisie((s) => ({ ...s, [champ]: valeur }))

  //  ⚠️ LA MÊME FONCTION QUE LE CALCUL ET QUE LA BASE. Trois validations
  //     écrites séparément finiraient par ne plus dire la même chose.
  const decision = useMemo(() => validerTauxComplementaires({
    valeur: saisie.valeur,
    nature: saisie.nature,
    source: saisie.sourceReference
      ? {
        reference: saisie.sourceReference,
        preuve: saisie.sourcePreuve,
        nature: saisie.sourceNature,
      }
      : null,
    article: saisie.article,
    motif: saisie.motif,
    dateEffet: saisie.dateEffet,
  }), [saisie])

  const enregistrer = async () => {
    if (!decision.ok || !onEnregistrer || envoi) return
    setEnvoi(true)
    setMessage('')
    try {
      await onEnregistrer({
        taux: decision.valeur,
        nature: saisie.nature,
        source_reference: saisie.sourceReference,
        source_nature: saisie.sourceNature,
        source_preuve: saisie.sourcePreuve,
        article_cite: saisie.article,
        motif: saisie.motif || null,
        date_effet: saisie.dateEffet,
        source_lu_le: luLe || null,
      })
      setMessage('Taux enregistré. Il s’appliquera à partir de la date indiquée.')
      setSaisie(VIDE)
      setOuvert(false)
    } catch (e) {
      //  ⚠️ Le message de la base est repris tel quel : il est déjà en
      //     français et dit précisément ce qui a été refusé.
      setMessage(e?.message || 'L’enregistrement a échoué.')
    } finally {
      setEnvoi(false)
    }
  }

  const renseigne = tauxActuel && tauxActuel.taux !== null && tauxActuel.taux !== undefined

  return (
    <div className="ot-rules-section">
      <h3>Heures complémentaires (temps partiel)</h3>

      {renseigne ? (
        <p className="ot-aide">
          Taux appliqué : <strong>{Number(tauxActuel.taux)} %</strong>
          {tauxActuel.source_reference ? ` — ${tauxActuel.source_reference}` : ''}
          {tauxActuel.article_cite ? `, ${tauxActuel.article_cite}` : ''}
          {tauxActuel.date_effet ? ` (depuis le ${String(tauxActuel.date_effet).slice(0, 10)})` : ''}.
        </p>
      ) : (
        /*  🔴 LA PHRASE QUI EMPÊCHE DE CROIRE À UN OUBLI.
            ⚠️ ROUND 197 — FORMULATION CORRIGÉE. On n'écrit plus « aucun texte
               national ne fixe ce taux » : c'est trop dire. La loi renvoie à un
               arrêté, et le même renvoi existe en Côte d'Ivoire (art. 21.2) et
               au Togo (art. 58). On dit ce qu'on a lu, et ce qu'on n'a pas lu. */
        /*  📚 LA PHRASE RESTE, LA DÉMONSTRATION PART.
            « La loi renvoie à un arrêté » est le fait qui empêche de croire à un
            oubli : il tient en une ligne. Ce qui part à la documentation, c'est
            le renvoi identique en Côte d'Ivoire et au Togo, et pourquoi on refuse
            d'écrire « la loi ne dit rien ».
            ⚠️ `CE_QUE_DIT_LA_LOI.taux` N'EST PAS SUPPRIMÉ : il est déplacé dans
            le résumé ci-dessous, dans les mêmes mots. Deux formulations
            finiraient par ne plus dire la même chose. */
        <p className="ot-aide">
          <Info size={13} aria-hidden="true" /> {CE_QUE_DIT_LA_LOI.taux} Les heures
          complémentaires sont <strong>comptées et non valorisées</strong> tant que
          le taux n’est pas saisi.
        </p>
      )}

      {/*  📚 LA DÉMONSTRATION PART, LE FAIT RESTE.
          « La loi renvoie à un arrêté » tient en une ligne et empêche de croire à
          un oubli : il reste ci-dessus. Ce qui part à la documentation, c'est le
          renvoi identique en Côte d'Ivoire et au Togo, et pourquoi on refuse
          d'écrire « la loi ne dit rien ». */}
      <EnSavoirPlusDoc
        entree={AIDE.HEURES_COMPLEMENTAIRES_TAUX}
        quand="loi_muette"
        titre="Ce qu’on a lu, et ce qu’on n’a pas lu"
        className="ot-aide"
      />

      {!ouvert ? (
        <p className="ot-aide">
          <button
            type="button"
            className="contrat-action"
            disabled={desactive}
            onClick={() => setOuvert(true)}
          >
            {renseigne ? 'Changer le taux' : 'Fixer un taux'}
          </button>
        </p>
      ) : (
        <>
          {/*  🧭 ROUND 197 — MARCHE ① : LA CONVENTION, AVANT LE CHIFFRE. */}
          <fieldset className="ot-champ" disabled={desactive || envoi}>
            <legend className="ot-etiquette">{PREMIERE_QUESTION.intitule}</legend>
            <span className="ot-aide">{PREMIERE_QUESTION.aide}</span>
            {PREMIERE_QUESTION.reponses.map((r) => (
              <label key={r.code} className="ot-aide" style={{ display: 'block' }}>
                <input
                  type="radio"
                  name="ot-hc-convention"
                  value={r.code}
                  checked={reponseConvention === r.code}
                  onChange={() => {
                    setReponseConvention(r.code)
                    /*  ⚠️ La nature de la donnée suit la réponse, et elle n'est
                        plus librement modifiable ensuite : choisir « décision
                        d'entreprise » après avoir dit « aucune convention » est
                        cohérent ; le proposer après « une convention s'applique »
                        permettrait d'enregistrer une convention comme un choix
                        interne, donc de lui retirer sa force. */
                    maj('nature', r.code === REPONSE_CONVENTION.OUI
                      ? NATURES_TAUX.CONVENTION
                      : NATURES_TAUX.ENTREPRISE)
                  }}
                />{' '}
                {r.libelle}
              </label>
            ))}
          </fieldset>

          {reponseConvention && (
            <p className="ot-aide">{guide.avertissement || PREMIERE_QUESTION.reponses
              .find((r) => r.code === reponseConvention)?.suite}</p>
          )}

          {/*  ⚠️ « OUI » SANS LA CONVENTION SOUS LA MAIN : LA QUESTION QUI ÉVITE
              LE 10 % « EN ATTENDANT ». */}
          {reponseConvention === REPONSE_CONVENTION.OUI && (
            <div className="ot-champ">
              <label className="ot-aide" htmlFor="ot-hc-convention-connue">
                <input
                  id="ot-hc-convention-connue"
                  type="checkbox"
                  checked={conventionConnue}
                  onChange={(e) => setConventionConnue(e.target.checked)}
                />{' '}
                J’ai la convention sous les yeux, avec son article
              </label>
            </div>
          )}

          {/*  🧭 MARCHE ② : LE CHIFFRE — ET SEULEMENT MAINTENANT. */}
          {marcheNommee ? (
            <>
          <div className="ot-rang">
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="ot-hc-taux">Majoration (%)</label>
              <input
                id="ot-hc-taux"
                className="ot-champ-cadre"
                type="number"
                min="0"
                max="200"
                step="0.01"
                disabled={desactive || envoi}
                value={saisie.valeur}
                onChange={(e) => maj('valeur', e.target.value)}
                placeholder="à saisir"
              />
            </div>

            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="ot-hc-nature">Fondée sur</label>
              <select
                id="ot-hc-nature"
                className="ot-champ-cadre"
                disabled={desactive || envoi}
                value={saisie.nature}
                onChange={(e) => maj('nature', e.target.value)}
              >
                <option value={NATURES_TAUX.CONVENTION}>Une convention collective de branche</option>
                <option value={NATURES_TAUX.ENTREPRISE}>Une décision de l’entreprise</option>
              </select>
            </div>
          </div>

          <div className="ot-champ">
            <label className="ot-etiquette" htmlFor="ot-hc-source">
              {saisie.nature === NATURES_TAUX.CONVENTION ? 'Convention collective' : 'Décision'}
            </label>
            <input
              id="ot-hc-source"
              className="ot-champ-cadre"
              type="text"
              disabled={desactive || envoi}
              value={saisie.sourceReference}
              onChange={(e) => maj('sourceReference', e.target.value)}
              placeholder="référence exacte du texte"
            />
          </div>

          <div className="ot-rang">
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="ot-hc-article">Article</label>
              <input
                id="ot-hc-article"
                className="ot-champ-cadre"
                type="text"
                disabled={desactive || envoi}
                value={saisie.article}
                onChange={(e) => maj('article', e.target.value)}
                placeholder="art. 66"
              />
            </div>

            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="ot-hc-preuve">Preuve</label>
              <select
                id="ot-hc-preuve"
                className="ot-champ-cadre"
                disabled={desactive || envoi}
                value={saisie.sourcePreuve}
                onChange={(e) => maj('sourcePreuve', e.target.value)}
              >
                <option value="LU">Texte lu</option>
                <option value="LU_PARTIELLEMENT">Lu partiellement</option>
                <option value="RESUME_SEULEMENT">Résumé seulement (refusé)</option>
                <option value="NON_LU">Non lu (refusé)</option>
              </select>
            </div>
          </div>

          <div className="ot-champ">
            <label className="ot-etiquette" htmlFor="ot-hc-lu-le">
              Texte lu le
            </label>
            <input
              id="ot-hc-lu-le"
              className="ot-champ-cadre"
              type="date"
              disabled={desactive || envoi}
              value={luLe}
              onChange={(e) => setLuLe(e.target.value)}
            />
            <span className="ot-aide">
              La date à laquelle ce texte a été lu. Elle permet de dire, plus
              tard, depuis quand personne ne l’a relu.
            </span>
          </div>

          <div className="ot-champ">
            <label className="ot-etiquette" htmlFor="ot-hc-date">Applicable à partir du</label>
            <input
              id="ot-hc-date"
              className="ot-champ-cadre"
              type="date"
              disabled={desactive || envoi}
              value={saisie.dateEffet}
              onChange={(e) => maj('dateEffet', e.target.value)}
            />
          </div>

          {saisie.nature === NATURES_TAUX.ENTREPRISE && (
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="ot-hc-motif">Motif de la décision</label>
              <textarea
                id="ot-hc-motif"
                className="ot-champ-cadre"
                disabled={desactive || envoi}
                value={saisie.motif}
                onChange={(e) => maj('motif', e.target.value)}
                placeholder="pourquoi ce taux s’applique ici"
              />
              {/*  ⚠️ REPÈRE, PAS BARÈME : on donne la longueur attendue, jamais
                  un taux. Un exemple chiffré ici redeviendrait un défaut. */}
              <span className="ot-aide">
                Une décision sans motif est indistinguable d’une faute de frappe :
                10 caractères minimum.
              </span>
            </div>
          )}

          {/*  ⚠️ LE VERDICT, À LA FRAPPE. */}
          {decision.ok ? (
            <p className="ot-aide">
              <Check size={13} aria-hidden="true" /> {decision.motif}
            </p>
          ) : (
            <p className="ot-aide">
              <AlertTriangle size={13} aria-hidden="true" /> {decision.motif}
            </p>
          )}
            </>
          ) : (
            /*  ⚠️ PAS DE CHAMP TANT QUE LA MARCHE N'EST PAS NOMMÉE — ET ON DIT
                POURQUOI, SINON L'ÉCRAN SEMBLE CASSÉ. */
            <p className="ot-aide">
              <Info size={13} aria-hidden="true" /> Les heures complémentaires
              restent comptées et dues ; elles ne sont simplement pas valorisées.
              Le champ de saisie s’ouvrira dès que la convention sera éclaircie.
            </p>
          )}

          <p className="ot-aide">
            {marcheNommee && (
              <>
                <button
                  type="button"
                  className="contrat-action"
                  disabled={!decision.ok || envoi || desactive || !onEnregistrer}
                  onClick={enregistrer}
                >
                  {envoi ? 'Enregistrement…' : 'Enregistrer le taux'}
                </button>{' '}
              </>
            )}
            <button
              type="button"
              className="contrat-action"
              disabled={envoi}
              onClick={() => {
                setOuvert(false)
                setSaisie(VIDE)
                setMessage('')
                setReponseConvention(null)
                setConventionConnue(false)
              }}
            >
              Annuler
            </button>
          </p>
        </>
      )}

      {message && <p className="ot-aide" role="status">{message}</p>}

      {/*  📚 LE POINT DE SORTIE DE L'ÉCRAN — une seule fois, en bas.
          Le détail de la marche (convention d'abord, pourquoi, et ce qu'on a
          cherché chez les voisins) vit à `/documentation`. */}
      <EnSavoirPlusDoc
        entree={AIDE.HEURES_COMPLEMENTAIRES_TAUX}
        quand={renseigne ? 'taux_saisi' : 'taux_absent'}
        titre="Ce que cette saisie engage"
        className="ot-aide"
      />
    </div>
  )
}
