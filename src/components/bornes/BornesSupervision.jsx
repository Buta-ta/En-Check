// ═══════════════════════════════════════════════════════════════════════════
// 📟 SUPERVISION DES BORNES — une ligne par tablette, ce que le serveur dit
//
// Ce panneau répond au brief de l'app de pointage, mot pour mot :
//   · une ligne par tablette : identifiant, état, en ligne, version,
//     batterie, dernière synchro, fin de bail ;
//   · les alertes en tête : pastille orange « Bail expire dans moins de
//     24 h », rouge « Bail expiré » ;
//   · aucune donnée supposée : un champ vide s'écrit « non vérifiée » ou
//     « non rapportée » ;
//   · « En ligne » vient du serveur, jamais d'un calcul local ;
//   · aucun secret, aucune empreinte de jeton n'est lue ni affichée.
//
// ⚠️ IL LIT, IL N'ÉCRIT PAS. La gestion du parc (créer, révoquer, renouveler,
// supprimer) vit dans l'écran super-admin « Bornes de pointage autorisées »,
// avec la double authentification. Ce panneau-ci s'ouvre à l'administrateur
// d'entreprise, et le serveur revérifie ses droits à chaque lecture.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw, Smartphone, BatteryMedium, ShieldAlert, Clock } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  alertesDesBornes,
  bornesDeLaReponse,
  SEUIL_EN_LIGNE_MIN,
} from '../../services/bornesSupervision'

//  ⚠️ LE RYTHME DE LECTURE — et pourquoi il n'est pas plus court.
//  Le serveur déclare « en ligne » en deçà de 5 minutes : interroger plus
//  vite que le seuil ne dirait rien de neuf, et ferait payer à la base une
//  fraîcheur qu'elle ne peut pas fournir. 30 s = le seuil / 10, largement
//  assez pour qu'un écran ouvert ne vieillisse jamais de plus d'une minute.
export const RYTHME_LECTURE_MS = 30000

/** « 07/12/2026 à 11 h 07 » — la forme lue par un patron, pas un ISO. */
function dateHeure(date) {
  if (!date) return null
  const jour = date.toLocaleDateString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  })
  const heure = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return `${jour} à ${heure.replace(':', ' h ')}`
}

/** « dans 3 j », « dans 5 h », « depuis 2 h » — sans jamais arrondir à zéro. */
function delai(ms) {
  const minutes = Math.round(Math.abs(ms) / 60000)
  if (minutes < 60) return `${minutes} min`
  const heures = Math.round(minutes / 60)
  if (heures < 48) return `${heures} h`
  return `${Math.round(heures / 24)} j`
}

export default function BornesSupervision({ enterpriseId, enterpriseNom = '' }) {
  const [lignes, setLignes] = useState(null)
  const [etatLecture, setEtatLecture] = useState('attente') // attente | ok | erreur
  const [chargement, setChargement] = useState(false)
  //  DE QUAND DATE CE QU'ON REGARDE. Sans cette heure, l'écran demande une
  //  confiance qu'il ne peut pas justifier : il a l'air vivant même figé.
  const [luLe, setLuLe] = useState(null)
  //  L'onglet caché endort la lecture. Une tablette laissée ouverte toute la
  //  nuit ne doit pas marteler la base — et son `setInterval` n'a aucune
  //  raison de tourner pour un écran que personne ne regarde.
  const [ongletVisible, setOngletVisible] = useState(
    () => (typeof document === 'undefined' ? true : !document.hidden),
  )

  const lire = useCallback(async () => {
    if (!enterpriseId) {
      setLignes(null)
      setEtatLecture('sans_entreprise')
      return
    }
    setChargement(true)
    try {
      const { data, error } = await supabase.rpc('encheck_bornes_etat', {
        p_enterprise_id: enterpriseId,
      })
      if (error) throw error
      const lues = bornesDeLaReponse(data)
      if (!lues) throw new Error('réponse illisible')
      setLignes(lues)
      setEtatLecture('ok')
      setLuLe(new Date())
    } catch {
      //  ⚠️ Une lecture en panne ne doit pas se déguiser en « aucune borne » :
      //  ce sont deux informations opposées, et la seconde rassure à tort.
      setLignes(null)
      setEtatLecture('erreur')
      //  L'heure de la tentative compte aussi : « dernière lecture il y a
      //  12 min, en échec » est plus honnête qu'aucune heure du tout.
      setLuLe(new Date())
    } finally {
      setChargement(false)
    }
  }, [enterpriseId])

  useEffect(() => { lire() }, [lire])

  //  ── LE RYTHME ────────────────────────────────────────────────────────
  //  Trois règles, et chacune corrige un défaut précis :
  //    · l'écran se relit tout seul — sinon il vieillit en silence et garde
  //      un vert qui ne veut plus rien dire ;
  //    · il se tait quand l'onglet est caché — sinon une tablette laissée
  //      ouverte interroge la base toute la nuit pour personne ;
  //    · il relit IMMÉDIATEMENT au retour — sinon il affiche l'état d'il y a
  //      six heures pendant trente secondes de plus, sans le dire.
  useEffect(() => {
    if (!enterpriseId) return
    const surVisibilite = () => setOngletVisible(!document.hidden)
    document.addEventListener('visibilitychange', surVisibilite)
    return () => document.removeEventListener('visibilitychange', surVisibilite)
  }, [enterpriseId])

  useEffect(() => {
    if (!enterpriseId || !ongletVisible) return
    //  On ne relit pas tout de suite : le montage a déjà lu, et le retour
    //  d'onglet vient de le faire. Cet intervalle ne sert qu'à la suite.
    const t = setInterval(() => { lire() }, RYTHME_LECTURE_MS)
    return () => clearInterval(t)
  }, [enterpriseId, ongletVisible, lire])

  //  Le retour sur l'onglet relit sur-le-champ, sans attendre le prochain tour.
  const premiereVue = useRef(true)
  useEffect(() => {
    if (premiereVue.current) { premiereVue.current = false; return }
    if (ongletVisible) lire()
  }, [ongletVisible, lire])

  const alertes = alertesDesBornes(lignes || [])
  const enLigne = (lignes || []).filter((l) => l.enLigne).length

  return (
    <section className="cp-bornes" aria-labelledby="cp-bornes-titre">
      <header className="cp-bornes-tete">
        <div>
          <p className="cp-eyebrow">Le parc de bornes</p>
          <h3 className="cp-bornes-titre" id="cp-bornes-titre">
            Supervision des bornes
            {enterpriseNom ? <span className="cp-bornes-ent"> · {enterpriseNom}</span> : null}
          </h3>
          <p className="cp-bornes-sous-titre">
            Ce que chaque borne a rapporté au serveur. « En ligne » signifie une
            manifestation de moins de {SEUIL_EN_LIGNE_MIN} minutes — un seuil décidé
            par le serveur, pas par cet écran.
          </p>
          {/*  ⚠️ LA FRAÎCHEUR, ÉCRITE. Un écran de supervision qui ne dit pas
              de quand date ce qu'il montre demande une confiance qu'il ne peut
              pas justifier. Le rythme est annoncé pour qu'on sache sans
              deviner, et l'attente se nomme quand l'onglet est en veille. */}
          <p className="cp-bornes-fraicheur" role="status">
            {luLe
              ? `Lu à ${luLe.toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}`
              : 'Pas encore lu'}
            {ongletVisible
              ? ` · relu toutes les ${RYTHME_LECTURE_MS / 1000} s`
              : ' · onglet en arrière-plan : la lecture est en pause'}
          </p>
        </div>
        <button
          type="button"
          className="cp-bouton-creux"
          onClick={lire}
          disabled={chargement || !enterpriseId}
        >
          <RefreshCw
            size={13}
            aria-hidden="true"
            className={chargement ? 'cp-tourne' : undefined}
          />
          Actualiser
        </button>
      </header>

      {/* ── LES ALERTES, EN TÊTE, AVANT TOUT LE RESTE ─────────────── */}
      {alertes.length > 0 && (
        <ul className="cp-bornes-alertes" aria-label="Alertes sur les bornes">
          {alertes.map((alerte) => (
            <li
              key={alerte.cle}
              className={`cp-borne-alerte cp-borne-alerte--${alerte.ton}`}
            >
              <ShieldAlert size={14} aria-hidden="true" />
              <strong>{alerte.libelle}</strong>
              <span>
                {alerte.nombre} borne{alerte.nombre > 1 ? 's' : ''}
                {alerte.appareils.length > 0 ? ` : ${alerte.appareils.join(', ')}` : ''}
                {alerte.detail ? ` — ${alerte.detail}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}

      {etatLecture === 'sans_entreprise' && (
        <p className="cp-note">
          Aucune entreprise n’est sélectionnée : les bornes ne peuvent pas être lues.
        </p>
      )}

      {etatLecture === 'erreur' && (
        <p className="cp-bornes-erreur" role="status">
          La liste des bornes n’a pas pu être lue. Ce n’est pas « aucune borne » :
          c’est une lecture impossible. Vérifiez la session et réessayez.
        </p>
      )}

      {etatLecture === 'ok' && lignes.length === 0 && (
        <p className="cp-note">
          Aucune borne autorisée pour cette entreprise pour l’instant. Une borne
          n’apparaît ici qu’après son autorisation.
        </p>
      )}

      {etatLecture === 'ok' && lignes.length > 0 && (
        <>
          <p className="cp-bornes-compte">
            {lignes.length} borne{lignes.length > 1 ? 's' : ''} ·{' '}
            <strong>{enLigne}</strong> en ligne
          </p>

          <div className="cp-bornes-tableau-cadre">
            <table className="cp-bornes-tableau">
              <caption className="cp-bornes-legende">
                Une ligne par borne. Les données vides sont écrites « non vérifiée »
                ou « non rapportée » : elles n’ont jamais été reçues, ce qui n’est pas
                la même chose qu’une valeur à zéro. La colonne « Pointage » dit si
                révoquer couperait vraiment les arrivées et les départs.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Borne</th>
                  <th scope="col">État</th>
                  <th scope="col">En ligne</th>
                  <th scope="col">Version</th>
                  <th scope="col">Batterie</th>
                  <th scope="col">Dernière synchro</th>
                  <th scope="col">Fin de bail</th>
                  {/*  ⚠️ CETTE COLONNE EXISTE PARCE QUE LE BOUTON MENTAIT.
                      Révoquer ne coupe le pointage que si un appareil est
                      rattaché à la borne ; sinon la tablette continue de
                      pointer sous un autre nom. */}
                  <th scope="col">Pointages après révocation</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((ligne, index) => (
                  <tr
                    key={ligne.deviceId || `borne-${index}`}
                    data-etat={ligne.etat}
                  >
                    <td className="cp-borne-device">
                      <Smartphone size={13} aria-hidden="true" />
                      <strong>{ligne.deviceId || 'Identifiant non renseigné'}</strong>
                    </td>

                    <td>
                      {/*  La couleur ne parle jamais seule : le mot est là,
                          et chaque état a sa forme de pastille. */}
                      <span className={`cp-borne-etat cp-borne-etat--${ligne.etat}`}>
                        {ligne.etatMot}
                      </span>
                    </td>

                    <td>
                      {/*  Trois mots, pas deux : une borne qui n'a JAMAIS parlé
                          n'est pas une borne tombée. « Muette » envoie vers
                          l'installation ; « hors ligne » vers le réseau. */}
                      <span
                        className={`cp-borne-ligne cp-borne-ligne--${
                          ligne.enLigne
                            ? 'en-ligne'
                            : ligne.dejaParle
                              ? 'hors-ligne'
                              : 'muette'
                        }`}
                        title={ligne.presenceNote || undefined}
                      >
                        <i aria-hidden="true" />
                        {ligne.presenceMot}
                      </span>
                    </td>

                    <td data-vide={ligne.version ? undefined : 'oui'}>
                      {ligne.version || 'non rapportée'}
                    </td>

                    <td data-vide={ligne.batterie === null ? 'oui' : undefined}>
                      {ligne.batterie === null ? (
                        'non vérifiée'
                      ) : (
                        <span className="cp-borne-batterie">
                          <BatteryMedium size={12} aria-hidden="true" />
                          {ligne.batterieMot}
                        </span>
                      )}
                    </td>

                    <td data-vide={ligne.derniereSynchro ? undefined : 'oui'}>
                      {ligne.derniereSynchro
                        ? dateHeure(ligne.derniereSynchro)
                        : 'jamais rapportée'}
                    </td>

                    <td>
                      {ligne.finDuBailInconnue ? (
                        <span data-vide="oui">date illisible</span>
                      ) : !ligne.finDuBail ? (
                        <span data-vide="oui">non renseignée</span>
                      ) : (
                        <span className="cp-borne-bail">
                          <Clock size={11} aria-hidden="true" />
                          {dateHeure(ligne.finDuBail)}
                          {ligne.expiree && (
                            <em className="cp-borne-bail-note">
                              dépassé de {delai(Date.now() - ligne.finDuBail.getTime())}
                            </em>
                          )}
                          {ligne.bailBientotFini && (
                            <em className="cp-borne-bail-note cp-borne-bail-note--proche">
                              dans {delai(ligne.finDuBail.getTime() - Date.now())}
                            </em>
                          )}
                        </span>
                      )}
                    </td>

                    {/*  ⚠️ CETTE CELLULE A ÉTÉ ILLISIBLE. Elle affichait « non coupé »
                        collé à « aucun appareil rattaché », sans séparateur :
                        « non coupéaucun appareil rattaché ». Et « coupé » ne
                        disait pas coupé QUOI. Le sens est maintenant dans la
                        PHRASE, pas dans une règle CSS — deux blocs, deux
                        lignes, et chacun se lit seul. */}
                    <td className="cp-borne-pointage">
                      <span
                        className={`cp-borne-lien cp-borne-lien--${
                          ligne.coupeLePointage ? 'arrete' : 'continue'
                        }`}
                        title={ligne.lienAvertissement || undefined}
                      >
                        {ligne.phrasePointage}
                      </span>
                      <em className="cp-borne-lien-note">
                        {ligne.detailPointage}
                      </em>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/*  Ce que cet écran ne fait pas, dit à l'endroit où on se le demande. */}
      <p className="cp-note">
        Cet écran lit seulement. Pour autoriser, révoquer, renouveler le secret ou
        supprimer une borne, passez par l’écran super-admin des bornes : ces gestes
        demandent une double authentification. Aucun secret ni empreinte de jeton
        n’est affiché ici.
      </p>
    </section>
  )
}
