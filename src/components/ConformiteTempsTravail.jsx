import { useMemo } from 'react'
import { AlertTriangle, Check, HelpCircle, Info } from 'lucide-react'
import { controlerConfiguration, baremePays, contingent } from '../lib/conformiteTempsTravail'
import './ConformiteTempsTravail.css'

/**
 * CE QUE LE PAYS EXIGE, COMPARÉ À CE QUE L'ENTREPRISE A RÉGLÉ.
 *
 * ⚠️ POURQUOI CE PANNEAU EXISTE.
 *
 *    `conformiteTempsTravail.js` existait depuis le round 165 avec 601 lignes
 *    de tests et AUCUN écran. Il savait dire « 12 % est le plancher, vous avez
 *    réglé 15 % : c'est plus favorable, donc légal ». Il ne le disait nulle
 *    part. Une règle qui n'est pas affichée ne protège personne.
 *
 * ⚠️ TROIS ÉTATS, PAS DEUX. Le produit a l'habitude d'opposer « conforme » et
 *    « non conforme ». Ici il y en a un troisième, et c'est le plus important :
 *    `conforme: null` veut dire « le pays ne permet pas de trancher ». Une
 *    absence de règle n'est pas une autorisation — l'afficher comme un « OK »
 *    serait le mensonge le plus coûteux de cet écran.
 *
 * @param {string} pays   code du pays de l'entreprise
 * @param {object} config les réglages effectifs (rate_normal, rate_major, …)
 */
const LIBELLE_PREUVE = {
  LU: 'texte lu en entier',
  LU_PARTIELLEMENT: 'texte lu partiellement',
  RESUME_SEULEMENT: 'résumé seulement',
  NON_LU: 'texte non lu',
}

export default function ConformiteTempsTravail({ pays, config }) {
  const controle = useMemo(
    () => (pays ? controlerConfiguration(pays, config || {}) : null),
    [pays, config],
  )
  const bareme = useMemo(() => (pays ? baremePays(pays) : null), [pays])
  const plafondAnnuel = useMemo(() => (pays ? contingent(pays) : null), [pays])

  if (!pays) {
    return (
      <Bloc ton="neutre" icone={<HelpCircle size={16} />} titre="Pays de l’entreprise inconnu">
        Aucune règle ne peut être comparée sans le pays. Renseignez-le dans la
        fiche de l’entreprise : ce n’est pas un détail, c’est ce qui décide des
        taux.
      </Bloc>
    )
  }

  if (!controle) return null

  //  ⚠️ « Non vérifiable » AVANT « conforme ». Sans règle pays, on ne sait
  //     rien — et un écran qui ne dit rien se lit comme un accord.
  if (controle.conforme === null) {
    return (
      <Bloc ton="inconnu" icone={<HelpCircle size={16} />} titre="Non vérifiable">
        {controle.verdict}
      </Bloc>
    )
  }

  return (
    <div className="conformite-temps">
      <Bloc
        ton={controle.infractions.length > 0 ? 'alerte' : controle.complet ? 'ok' : 'inconnu'}
        icone={
          controle.infractions.length > 0
            ? <AlertTriangle size={16} />
            : controle.complet
              ? <Check size={16} />
              : <HelpCircle size={16} />
        }
        titre={controle.verdict}
      >
        {controle.pays && (
          <span className="conformite-temps__pays">Pays appliqué : {controle.pays}</span>
        )}
      </Bloc>

      {controle.controles.length > 0 && (
        <table className="conformite-temps__table">
          <thead>
            <tr>
              <th>Réglage</th>
              <th>Vous</th>
              <th>Plancher / plafond</th>
              <th>Ce que dit le texte</th>
            </tr>
          </thead>
          <tbody>
            {controle.controles.map((c) => (
              <tr key={c.cle} className={`ligne-${c.sens?.toLowerCase() || 'neutre'}`}>
                <td>{c.libelle}</td>
                <td>{c.regle_entreprise ?? '—'}</td>
                <td>{c.plancher ?? '—'}</td>
                <td>
                  {c.texte}
                  {c.article && <span className="conformite-temps__article"> ({c.article})</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/*  ⚠️ LE CONTINGENT ANNUEL ET LES PLAFONDS ABSOLUS.
           Le Bénin : 240 h par an (art. 145), 12 h par jour et 60 h par
           semaine (art. 146). Ces chiffres étaient dans la fiche et
           n'apparaissaient sur AUCUN écran — un dirigeant ne pouvait donc pas
           savoir où il en était de son enveloppe annuelle, alors que c'est
           elle qui déclenche l'autorisation de l'inspecteur. */}
      {(plafondAnnuel || bareme?.duree?.plafond_journalier || bareme?.duree?.plafond_hebdomadaire) && (
        <div className="conformite-temps__plafonds">
          {plafondAnnuel && (
            <p className={plafondAnnuel.est_un_plafond ? 'plafond-dur' : 'plafond-souple'}>
              <strong>{plafondAnnuel.est_un_plafond ? 'Plafond' : 'Contingent'} annuel :</strong>{' '}
              {plafondAnnuel.valeur} {plafondAnnuel.unite} — {plafondAnnuel.texte}
            </p>
          )}
          {(bareme?.duree?.plafond_journalier || bareme?.duree?.plafond_hebdomadaire) && (
            <p>
              <strong>Durée effective maximale :</strong>{' '}
              {[
                bareme?.duree?.plafond_journalier
                  && `${bareme.duree.plafond_journalier.valeur} h par jour`,
                bareme?.duree?.plafond_hebdomadaire
                  && `${bareme.duree.plafond_hebdomadaire.valeur} h par semaine`,
              ].filter(Boolean).join(' et ')}
              {bareme?.duree?.plafond_journalier?.article
                && ` (${bareme.duree.plafond_journalier.article})`}.
              {/*  ⚠️ Ce plafond borne la durée EFFECTIVE, heures
                   supplémentaires comprises — ce n'est pas un seuil de
                   déclenchement. Confondre les deux fait payer des heures qui
                   n'en sont pas. */}
            </p>
          )}
        </div>
      )}

      {/*  ⚠️ LES ÉCARTS À LA LOI, séparés des faveurs. Un décompte journalier
           là où la loi dit hebdomadaire n'est pas un bonus : c'est un écart. */}
      {controle.ecarts?.length > 0 && (
        <div className="conformite-temps__ecarts">
          <p className="ecarts-titre">
            <strong>Ce que la loi impose, et que le réglage ne suit pas</strong>
            {' — '}la loi passe avant la convention, la convention avant la
            règle de l’entreprise.
          </p>
          {controle.ecarts.map((e) => (
            <p key={e.cle}>
              <strong>{e.libelle} :</strong> {e.texte}
              {e.article && <span className="conformite-temps__article"> ({e.article})</span>}
            </p>
          ))}
        </div>
      )}

      {/*  ⚠️ CE QUE LA LOI NE FIXE PAS. C'est aussi important que ce qu'elle
           fixe : l'absence d'amplitude maximale au Bénin est une information
           de gestion, pas un vide à cacher. */}
      {(bareme?.duree?.non_fixe?.length > 0 || bareme?.non_fixe_hs?.length > 0) && (
        <details className="conformite-temps__non-fixe">
          <summary>
            <Info size={14} /> Ce que le texte ne fixe pas
          </summary>
          <ul>
            {[...(bareme?.duree?.non_fixe || []), ...(bareme?.non_fixe_hs || [])].map((n) => (
              <li key={n.cle}>
                <strong>{n.libelle} :</strong> {n.motif}
              </li>
            ))}
          </ul>
        </details>
      )}

      {/*  La preuve : sur quoi repose tout ce qui précède. */}
      {bareme?.preuve && (
        <p className="conformite-temps__preuve">
          {/*  ⚠️ La preuve AFFICHÉE est la plus FAIBLE des sources du domaine.
               Un texte lu à côté d'un texte non lu ne rend pas la règle
               prouvée : c'est la source la moins bonne qui décide. */}
          Fondé sur : {bareme.preuve.reference || bareme.preuve.cle}
          {bareme.preuve.preuve && ` — ${LIBELLE_PREUVE[bareme.preuve.preuve] || bareme.preuve.preuve}`}
        </p>
      )}
    </div>
  )
}

function Bloc({ ton, icone, titre, children }) {
  return (
    <div className={`conformite-temps__bloc ton-${ton}`}>
      <div className="conformite-temps__titre">
        {icone}
        <strong>{titre}</strong>
      </div>
      <div className="conformite-temps__corps">{children}</div>
    </div>
  )
}
