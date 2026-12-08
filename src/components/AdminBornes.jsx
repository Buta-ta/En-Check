import { useEffect, useRef, useState } from "react";
import { accountRpc } from "../services/adminAccounts";
import useAdminMfaCheckpoint from "../hooks/useAdminMfaCheckpoint";
import AdminExplication from "./AdminExplication";
import AdminConfirmModal from "./AdminConfirmModal";
import {
  lienDeLaBorne,
  verifierIdentifiantAppareil,
  appareilsObservés,
  POURQUOI_PAS_DE_CERTITUDE,
} from "../services/bornesSupervision";

// Chaque action sur une ligne de la liste passe par une modale
// de confirmation avec son propre motif : plus besoin de remplir
// un champ en haut de page, et plus de window.confirm.
const ACTIONS = {
  renouveler: {
    rpc: "encheck_borne_secret_renouveler",
    titre: (b) => `Renouveler le secret de ${b.device_id}`,
    texte:
      "Le nouveau secret sera présenté une seule fois, puis masqué. Les sessions actuelles de la borne sont invalidées : la borne devra être ré-autorisée avec le nouveau secret.",
    label: "Renouveler le secret",
    tonne: "plein",
  },
  revoquer: {
    rpc: "encheck_borne_revoquer",
    titre: (b) => `Révoquer l’accès de ${b.device_id}`,
    //  ⚠️ CE TEXTE A DÉJÀ MENTI. Il affirmait « ne pourra plus se connecter
    //  ni synchroniser » — vrai pour la télémétrie, faux pour le pointage,
    //  qui continuait. Il dit maintenant la vérité de CETTE borne, et il la
    //  dit AVANT qu'on clique.
    texte: (b) =>
      b && b.device_alias
        ? `La borne ne pourra plus se connecter ni synchroniser. Ses pointages seront aussi coupés : la borne ${b.device_alias} est reliée et ne pourra plus enregistrer d’arrivée ni de départ. La révocation est consignée au journal.`
        : "La borne ne pourra plus se connecter ni synchroniser. MAIS, aucune borne n’étant reliée, elle pourra continuer à pointer : révoquez, puis reliez la borne pour arrêter réellement ses pointages. La révocation est consignée au journal.",
    label: "Révoquer la borne",
    tonne: "danger",
  },
  lier: {
    rpc: "encheck_borne_lier_appareil",
    titre: (b) => `Relier une borne à ${b.device_id}`,
    texte: `${POURQUOI_PAS_DE_CERTITUDE} Tant qu’aucune borne n’est reliée, révoquer cet enregistrement arrête sa remontée mais N’ARRÊTE PAS ses pointages.`,
    label: "Relier la borne",
    tonne: "plein",
  },
  delier: {
    rpc: "encheck_borne_delier_appareil",
    titre: (b) => `Délier la borne de ${b.device_id}`,
    texte:
      "La borne redevient « non liée ». Elle ne révoque rien : ses pointages repasseront, comme avant le rattachement. Le motif reste au journal.",
    label: "Délier la borne",
    tonne: "danger",
  },
  supprimer: {
    rpc: "encheck_borne_supprimer",
    titre: (b) => `Supprimer définitivement ${b.device_id}`,
    //  ⚠️ CE TEXTE DOIT DIRE LA VÉRITÉ DEPUIS LE CORRECTIF DU 9/12.
    //  Il promettait « irréversible » sans dire ce qui restait : la borne
    //  disparaît, mais si elle était reliée, son identifiant reste au
    //  souvenir et sa tablette demeure refusée. Le taire ferait croire
    //  qu’une borne supprimée peut repointeur — c’est faux.
    texte: (b) =>
      b && b.device_alias
        ? "La borne, ses sessions et son secret seront définitivement supprimés. Son identifiant reste consigné : cette tablette ne pourra pas recommencer à pointer. La trace de l’intervention reste au journal. Cette action est irréversible."
        : "La borne, ses sessions et son secret seront définitivement supprimés. Aucune tablette n’étant reliée à cet enregistrement, rien ne sera retenu de son identifiant. La trace de l’intervention reste au journal. Cette action est irréversible.",
    label: "Supprimer définitivement",
    tonne: "danger",
  },
};

export default function AdminBornes({ enterprises = [] }) {
  const [rows, setRows] = useState(null),
    [device, setDevice] = useState(""),
    [enterprise, setEnterprise] = useState(""),
    [days, setDays] = useState(30),
    [reason, setReason] = useState(""),
    [secret, setSecret] = useState(null),
    [busy, setBusy] = useState(false),
    [action, setAction] = useState(null),
    [message, setMessage] = useState("");
  //  ⚠️ CE QUE LE SERVEUR A VU, PAS CE QU'ON IMAGINE. Chargé à l'ouverture
  //  du geste de rattachement : les appareils qui ont réellement pointé
  //  pour cette entreprise. Il n'y a aucune preuve qui les relie à la
  //  borne — l'administrateur reconnaît sa tablette, c'est tout.
  const [appareils, setAppareils] = useState(null);
  const [chargementAppareils, setChargementAppareils] = useState(false);
  const lock = useRef(false);
  const { ensureMfa, challenge } = useAdminMfaCheckpoint();
  useEffect(() => {
    if (!secret) return;
    const timer = setTimeout(() => setSecret(null), 120000);
    const hide = () => {
      if (document.hidden) setSecret(null);
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [secret]);
  async function load() {
    const data = await accountRpc("encheck_bornes_lister", {});
    if (data?.ok !== true || !Array.isArray(data.bornes))
      throw Error("invalid");
    setRows(data.bornes);
  }
  async function run(name, args) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setSecret(null);
    setMessage("");
    try {
      await ensureMfa();
      if (name) {
        const result = await accountRpc(name, args);
        if (result?.ok !== true) throw Error("refused");
        if (result.secret)
          setSecret({ value: result.secret, id: result.borne_id });
        setMessage(
          "Intervention enregistrée. Le secret ne sera pas conservé dans cet écran.",
        );
      }
      try {
        await load();
      } catch {
        setMessage(
          name
            ? "Intervention enregistrée, mais liste non actualisée. Ne répétez pas la création."
            : "Liste indisponible. Vérifiez la migration et votre session MFA dans Mon compte.",
        );
      }
    } catch {
      setMessage(
        "Intervention refusée ou non confirmée. Vérifiez votre session MFA et le catalogue avant de réessayer.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function lancerAction(type, borne, motif) {
    const def = ACTIONS[type];
    //  ⚠️ LE GESTE DE LIAISON PORTE UN PARAMÈTRE DE PLUS. On le construit
    //  ici : c'est le seul endroit qui connaît à la fois le geste et la borne.
    const args =
      type === "lier"
        ? {
            p_borne_id: borne.id,
            p_device_id: (motif.identifiant || "").trim(),
            p_motif: (motif.motif || "").trim(),
          }
        : { p_borne_id: borne.id, p_motif: motif };
    return run(def.rpc, args).finally(() => setAction(null));
  }
  //  Le geste de rattachement demande au serveur ce qu'il a observé. Une
  //  lecture ratée ne doit pas empêcher la saisie manuelle : on le dit, et
  //  on laisse le champ libre.
  useEffect(() => {
    if (!action || action.type !== "lier") return;
    let vivant = true;
    setAppareils(null);
    setChargementAppareils(true);
    accountRpc("encheck_borne_appareils_candidats", {
      p_borne_id: action.borne.id,
    })
      .then((data) => {
        if (vivant) setAppareils(appareilsObservés(data));
      })
      .catch(() => {
        if (vivant) setAppareils(null);
      })
      .finally(() => {
        if (vivant) setChargementAppareils(false);
      });
    return () => {
      vivant = false;
    };
  }, [action]);

  if (challenge) return challenge;
  const creationBloquee =
    busy ||
    reason.trim().length < 5 ||
    reason.length > 500 ||
    !device.trim() ||
    !enterprise ||
    days < 1 ||
    days > 90;
  const def = action ? ACTIONS[action.type] : null;
  return (
    <section className="cpa" aria-labelledby="cpa-titre">
      {/* ══ LA PLAQUE — ce qu'on voit avant d'avoir chargé quoi que ce soit ══
          Le titre porte le double feutre de la page ; le cartouche des deux
          gestes tient le cadre d'encre, l'ombre dure et la bande de colle.
          Rien n'est plus habillé à distance par la page Administrateurs. */}
      <header className="cpa-tete">
        <div className="cpa-tete-texte">
          <p className="cpa-surtitre">Le parc autorisé</p>
          <h2 className="cpa-titre" id="cpa-titre">
            Bornes de pointage autorisées
          </h2>
          <p className="cpa-sous-titre">
            Une borne n’accède aux employés et aux gabarits de son entreprise
            qu’après cette autorisation. Chaque geste exige la double
            authentification et laisse une trace au journal.
          </p>
        </div>
        <span className="cpa-sceau">
          {rows === null
            ? "non chargées"
            : `${rows.length} autorisée${rows.length > 1 ? "s" : ""}`}
        </span>
      </header>

      <AdminExplication titre="Ce que cette autorisation permet">
        <p>
          Une borne peut recevoir les employés actifs et les gabarits approuvés
          de son entreprise. Réservez cette autorisation aux bornes
          contrôlées. MFA obligatoire.
        </p>
        <p>
          Une révocation bloque les prochaines requêtes, pas une copie déjà
          téléchargée hors ligne. Le cache doit expirer au plus tard à la date
          renvoyée par le serveur.
        </p>
        <p>
          Suppression : une borne encore autorisée (et non expirée) doit d’abord
          être révoquée. Une fois révoquée ou expirée, elle peut être supprimée
          définitivement ; la trace reste au journal.
        </p>
      </AdminExplication>

      {/* ── LE CARTEAU D'INTERVENTION : ce qui se fait, et sous quel contrôle ── */}
      <div className="cpa-cartouche">
        <div className="cpa-cartouche-tete">
          <h3 className="cpa-cartouche-titre">Autoriser une nouvelle borne</h3>
          <button
            type="button"
            className="cpa-lire"
            disabled={busy}
            onClick={() => run()}
          >
            Charger les bornes avec vérification MFA
          </button>
        </div>

        <form
          className="cpa-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (creationBloquee) return;
            run("encheck_borne_creer", {
              p_device_id: device.trim(),
              p_enterprise_id: enterprise,
              p_expire_le: new Date(Date.now() + days * 86400000).toISOString(),
              p_motif: reason.trim(),
            });
          }}
        >
          <div className="cpa-champs">
            <label className="cpa-champ cpa-champ--large">
              <span className="cpa-etiquette">
                Identifiant de la borne
                <b className="cpa-obligatoire">requis</b>
              </span>
              <input
                required
                maxLength={128}
                value={device}
                disabled={busy}
                onChange={(e) => setDevice(e.target.value)}
                placeholder="Identifiant affiché par la borne"
              />
            </label>
            <label className="cpa-champ cpa-champ--large">
              <span className="cpa-etiquette">
                Entreprise de la borne
                <b className="cpa-obligatoire">requis</b>
              </span>
              <select
                required
                value={enterprise}
                disabled={busy}
                onChange={(e) => setEnterprise(e.target.value)}
              >
                <option value="">Choisir une entreprise</option>
                {enterprises.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="cpa-champ">
              <span className="cpa-etiquette">Validité en jours</span>
              <input
                type="number"
                required
                min={1}
                max={90}
                value={days}
                disabled={busy}
                onChange={(e) => setDays(Number(e.target.value))}
              />
              <small className="cpa-aide">De 1 à 90 jours.</small>
            </label>
            <label className="cpa-champ cpa-champ--large">
              <span className="cpa-etiquette">
                Motif de l’intervention
                <b className="cpa-obligatoire">requis</b>
              </span>
              <textarea
                required
                minLength={5}
                maxLength={500}
                rows={3}
                value={reason}
                disabled={busy}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex. : installation de la borne d’accueil"
              />
            </label>
          </div>

          <div className="cpa-pied">
            <p className="cpa-pied-note">
              Le motif reste au journal ; le secret, lui, ne s’affiche qu’une
              fois.
            </p>
            <button
              type="submit"
              className="cpa-autoriser"
              disabled={creationBloquee}
            >
              Autoriser la borne
            </button>
          </div>
        </form>
      </div>

      {/* ── LE SECRET — présenté une fois, et il ne se conserve nulle part ── */}
      {secret && (
        <section className="cpa-secret" role="status" aria-live="polite">
          <h3 className="cpa-secret-titre">
            Secret de la borne <span className="cpa-mono">{secret.id}</span>
          </h3>
          <p className="cpa-secret-texte">
            Il n’est présenté qu’une fois, puis masqué au bout de deux minutes
            ou en quittant cet écran. Transmettez-le par un canal sécurisé,
            jamais dans le journal.
          </p>
          <div className="cpa-secret-cle">
            <code>{secret.value}</code>
          </div>
          <div className="cpa-secret-gestes">
            <button
              type="button"
              className="cpa-bouton"
              onClick={() => setSecret(null)}
            >
              Masquer le secret
            </button>
          </div>
        </section>
      )}

      {message && (
        <p className="cpa-message" role="status">
          {message}
        </p>
      )}

      {/* ── LA LISTE — un registre, pas une suite de phrases ── */}
      {rows && rows.length === 0 && (
        <p className="cpa-vide" role="status">
          Aucune borne autorisée pour l’instant. Une tablette n’apparaît ici
          qu’après son autorisation.
        </p>
      )}

      {rows && rows.length > 0 && (
        <div className="cpa-registre">
          <div className="cpa-registre-tete">
            <h3 className="cpa-registre-titre">Les bornes autorisées</h3>
            <p className="cpa-registre-note">
              Une ligne par borne. La révocation des unes n’efface jamais la
              trace des autres.
            </p>
          </div>
          <ul className="cpa-list">
            {rows.map((b) => {
              const expirée = new Date(b.expire_le) <= new Date();
              const etat = b.revoque_le
                ? "revoquee"
                : expirée
                  ? "expiree"
                  : "active";
              const mot =
                etat === "revoquee"
                  ? `Révoquée le ${new Date(b.revoque_le).toLocaleDateString("fr-FR")}`
                  : etat === "expiree"
                    ? `Expirée le ${new Date(b.expire_le).toLocaleDateString("fr-FR")}`
                    : `Valable jusqu’au ${new Date(b.expire_le).toLocaleDateString("fr-FR")}`;
              const lien = lienDeLaBorne(b);
              return (
                <li key={b.id} className="cpa-ligne" data-etat={etat}>
                  <span className="cpa-ligne-trait" aria-hidden="true" />
                  <div className="cpa-ligne-corps">
                    <div className="cpa-ligne-haut">
                      <strong className="cpa-ligne-device cpa-mono">
                        {b.device_id}
                      </strong>
                      <span className="cpa-tampon">
                        {etat === "active"
                          ? "Autorisée"
                          : etat === "revoquee"
                            ? "Révoquée"
                            : "Expirée"}
                      </span>
                    </div>
                    <p className="cpa-ligne-meta">
                      <span className="cpa-ligne-ent">
                        {enterprises.find((e) => e.id === b.enterprise_id)
                          ?.name || b.enterprise_id}
                      </span>
                      <span className="cpa-ligne-suite"> · {mot}</span>
                    </p>

                    {/*  ⚠️ CE QUE « RÉVOQUER » FERA VRAIMENT, dit à côté du
                        bouton et pas dans une aide à trois écrans de là.
                        Sans borne reliée, la révocation arrête la
                        télémétrie mais laisse la tablette pointer : c’est
                        exactement le défaut du 7 décembre. */}
                    <p
                      className="cpa-ligne-lien"
                      data-lien={lien.liee ? "oui" : "non"}
                    >
                      <span className="cpa-ligne-lien-mot">
                        {lien.liee
                          ? `Borne reliée : ${lien.deviceAlias}`
                          : "Aucune borne reliée"}
                      </span>
                      <span className="cpa-ligne-lien-suite">
                        {" "}
                        · {lien.explication}
                      </span>
                    </p>
                  </div>
                  <div className="cpa-ligne-gestes">
                    {/*  ⚠️ LE PREMIER GESTE, PARCE QUE SANS LUI LES AUTRES
                        MENTENT. Tant que la borne n’est pas reliée,
                        « Révoquer » ne coupe pas le pointage. */}
                    {!lien.liee ? (
                      <button
                        className="cpa-bouton cpa-bouton--lier"
                        disabled={busy || !!b.revoque_le}
                        type="button"
                        onClick={() => setAction({ type: "lier", borne: b })}
                      >
                        Relier la borne
                      </button>
                    ) : (
                      <button
                        className="cpa-bouton"
                        disabled={busy || !!b.revoque_le}
                        type="button"
                        onClick={() => setAction({ type: "delier", borne: b })}
                      >
                        Délier la borne
                      </button>
                    )}
                    <button
                      className="cpa-bouton"
                      disabled={busy || !!b.revoque_le || expirée}
                      type="button"
                      onClick={() =>
                        setAction({ type: "renouveler", borne: b })
                      }
                    >
                      Renouveler le secret
                    </button>
                    <button
                      className="cpa-bouton"
                      disabled={busy || !!b.revoque_le}
                      type="button"
                      onClick={() => setAction({ type: "revoquer", borne: b })}
                    >
                      Révoquer la borne
                    </button>
                    <button
                      className="cpa-bouton cpa-bouton--danger"
                      disabled={busy || (!b.revoque_le && !expirée)}
                      type="button"
                      onClick={() => setAction({ type: "supprimer", borne: b })}
                    >
                      Supprimer
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {action && def && (
        <AdminConfirmModal
          key={`${action.type}-${action.borne.id}`}
          ouvert
          titre={def.titre(action.borne)}
          texte={
            typeof def.texte === "function" ? def.texte(action.borne) : def.texte
          }
          actionLabel={def.label}
          tonne={def.tonne}
          busy={busy}
          onFermer={() => setAction(null)}
          onConfirmer={(motif) =>
            lancerAction(action.type, action.borne, motif)
          }
          //  Le seul geste qui demande DEUX renseignements : la borne à
          //  rattacher, puis pourquoi.
          champSupplementaire={
            action.type === "lier"
              ? {
                  //  ⚠️ LE CHAMP N'EST PLUS LE CHEMIN PRINCIPAL.
                  //  « moi je n'ai pas cet identifiant tout le temps » — il a
                  //  raison, et l'exiger était un défaut de conception. La
                  //  liste suffit ; le champ ne sert qu'au cas où la borne
                  //  n'a jamais pointé (tablette neuve).
                  etiquette: "Ou saisir l’identifiant à la main (facultatif)",
                  aide: "La liste suffit dans le cas normal. Ce champ ne sert qu’à une borne qui n’a jamais pointé. Jamais le nom de la borne.",
                  placeholder: "ex. : f9486271-4fcf-445f-a695-a4edb5dfb38f",
                  maxLength: 128,
                  //  Le même refus que le serveur, dit AVANT l'envoi.
                  verifier: (valeur) =>
                    verifierIdentifiantAppareil(
                      valeur,
                      (rows || []).map((b) => b.device_id),
                    ).message,
                  //  ⚠️ CE QUE LE SERVEUR A VU. Pas une preuve : une liste de
                  //  faits. L'administrateur reconnaît sa tablette.
                  //  Une fonction : la modale seule sait écrire dans son
                  //  champ. Cliquer une proposition ne devine rien — ça
                  //  remplit le champ, que l'humain peut encore corriger.
                  propositions: ({ choisir }) =>
                    chargementAppareils ? (
                      <p className="aa-modal-note">Lecture des bornes…</p>
                    ) : appareils && appareils.length > 0 ? (
                      <>
                        <p className="aa-modal-note">
                          Bornes ayant réellement pointé pour cette
                          entreprise. Celle qui partage le réseau de cet
                          enregistrement est en tête — c’est un indice, pas
                          une preuve.
                        </p>
                        <ul className="aa-modal-appareils">
                          {appareils.map((a) => (
                            <li key={a.deviceId}>
                              <button
                                type="button"
                                className="aa-modal-appareil"
                                data-reseau={a.memeReseau ? "oui" : undefined}
                                disabled={busy || !a.utilisable}
                                onClick={() => choisir(a.deviceId)}
                                title={
                                  a.utilisable
                                    ? undefined
                                    : `Déjà rattaché à ${a.dejaLieA}`
                                }
                              >
                                <code>{a.deviceId}</code>
                                {a.indice ? <b>{a.indice}</b> : null}
                                <span>{a.description}</span>
                                {!a.utilisable ? (
                                  <em>déjà rattaché à {a.dejaLieA}</em>
                                ) : null}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <p className="aa-modal-note">
                        Aucune borne observée pour cette entreprise. Saisissez
                        l’identifiant affiché par la tablette.
                      </p>
                    ),
                }
              : null
          }
        />
      )}
    </section>
  );
}
