// ═══════════════════════════════════════════════════════════════════════════
// 🚪 UNE POLICY QUI APPELLE UNE FONCTION INTERDITE VAUT UN 403 GARANTI
//
//   Constat du 12/12/2026, en production :
//     GET  /enterprise_department_leads  → 403 Forbidden
//     POST /enterprise_department_leads  → 403 Forbidden
//
//   Six policies appelaient `encheck_custom_has_permission(...)`, que
//   `20261025000010_admin_custom_permissions.sql` avait révoquée pour
//   `authenticated`. PostgreSQL refuse alors l'exécution, la policy ne peut
//   pas rendre son verdict, et la requête entière tombe en 403 — sans que
//   rien dans le code de l'écran ne soit en cause.
//
//   ⚠️ CE TEST LIT LE SQL, IL N'EXÉCUTE RIEN. La base ne se prête pas au
//   jeu depuis la CI (pas de connexion). Ce qu'il vérifie est précisément
//   ce qui manquait : dans les fichiers de migration, une policy ne doit
//   pas appeler une fonction que la même base interdit aux utilisateurs.
//
//   Le bug était invisible pour tous les tests existants : ils lisent les
//   composants, pas les migrations. Un 403 de policy ne produit aucune
//   erreur de code — juste un écran vide.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const DOSSIER = join(process.cwd(), 'supabase', 'migrations')

const fichiers = readdirSync(DOSSIER).filter((nom) => nom.endsWith('.sql')).sort()

const lire = (nom) => readFileSync(join(DOSSIER, nom), 'utf8')

//  Toutes les migrations, concaténées : la dernière écriture gagne, comme
//  dans une vraie base où les fichiers s'appliquent dans l'ordre du nom.
const TOUT = fichiers.map(lire).join('\n')

/**
 * ⚠️ LES COMMENTAIRES COMPTENT POUR DU TEXTE, PAS POUR DU SQL.
 *
 *   Le fichier de réparation CITE le `revoke` fautif dans son en-tête pour
 *   expliquer la panne. Sans ce nettoyage, le test lirait la citation comme
 *   une vraie instruction et croirait le droit retiré — il passerait au
 *   vert pour la mauvaise raison. On retire donc les commentaires AVANT
 *   toute lecture.
 */
const SQL = TOUT.replace(/--[^\n]*/g, '')

/**
 * 📜 LE DROIT PAR DÉFAUT DE POSTGRESQL, ET CE QUI LE RETIRE VRAIMENT.
 *
 *    Une fonction créée SANS `revoke` est exécutable par `PUBLIC` — donc par
 *    `authenticated`. Un `grant … to authenticated` n'ajoute donc rien.
 *
 *    Ce qui retire le droit, c'est un `revoke` qui vise `authenticated`
 *    LUI-MÊME, ou `PUBLIC` (le pseudo-rôle qui couvre tout le monde).
 *
 *    ⚠️ `revoke … from anon` NE RETIRE RIEN À `authenticated`. Ce sont deux
 *       rôles distincts, et c'est exactement le correctif qu'a apporté
 *       `20261203000001_informations_revoquer_anon.sql` : la fonction était
 *       ouverte au rôle ANONYME (un visiteur non connecté), pas au rôle
 *       authentifié. Traiter ce `revoke` comme un retrait total faisait
 *       accuser une policy parfaitement saine — et rendait rouge une `main`
 *       saine (`encheck_employe_courant`, mesuré le 11/12/2026).
 *
 *    L'ordre des fichiers compte : le dernier mot gagne.
 */
const etatDesPrivileges = (nomFonction) => {
  //  État initial : Postgres accorde EXECUTE à PUBLIC tant qu'on ne retire
  //  rien. C'est exactement pourquoi le bug du 12/12/2026 était silencieux.
  let autorise = true

  //  ⚠️ UNE INSTRUCTION PEUT NOMMER PLUSIEURS FONCTIONS. Le revoke du
  //  25/10/2026 en cite neuf sur une seule ligne, séparées par des virgules :
  //      revoke all on function public.a(), public.b(text), …
  //        from public, anon, authenticated;
  //  Chercher « on function public.X( » ne trouve donc QUE la première.
  //  On découpe par instruction, puis on demande si le nom y figure.
  for (const instruction of SQL.split(';')) {
    if (!/\b(grant|revoke)\b/i.test(instruction)) continue
    if (!/\bon\s+function\b/i.test(instruction)) continue

    const nomEchappe = nomFonction.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    //  Le nom doit apparaître comme fonction publique, pas comme fragment.
    if (!new RegExp(`public\\.${nomEchappe}\\s*\\(`, 'i').test(instruction)) continue

    if (/^\s*grant\b/i.test(instruction)) {
      //  Un grant nomme toujours son destinataire : on ne rend le droit que
      //  s'il vise `authenticated` (le seul rôle qui lit et écrit).
      if (/\bauthenticated\b/i.test(instruction)) autorise = true
      continue
    }
    //  ⚠️ ON NE LIT QUE LE DESTINATAIRE, PAS TOUTE L'INSTRUCTION.
    //  La liste des FONCTIONS citées peut contenir n'importe quel mot : c'est
    //  la clause `from …` qui dit à QUI l'on retire. Chercher « public » dans
    //  l'instruction entière confond `on function public.x()` (le SCHÉMA) avec
    //  `from public` (le pseudo-rôle) — la confusion qui a produit un faux
    //  rouge sur `main`.
    const destinataire = instruction.match(/\bfrom\s+([\s\S]*)$/i)
    const vise = destinataire ? destinataire[1] : ''
    const viseAuth = /\bauthenticated\b/i.test(vise)
    //  `public` ici est le pseudo-rôle : un revoke `from public` couvre
    //  `authenticated`. `anon` seul, en revanche, ne le couvre pas.
    const visePublic = /\bpublic\b/i.test(vise)
    if (viseAuth || visePublic) autorise = false
  }
  return autorise
}

/** Les fonctions appelées DANS une policy (USING ou WITH CHECK). */
const fonctionsAppeleesParLesPolicies = () => {
  const trouvees = new Set()
  const creations = TOUT.match(/create\s+policy[\s\S]*?;/gi) || []
  for (const bloc of creations) {
    const appels = bloc.match(/public\.([a-z_][a-z0-9_]*)\s*\(/gi) || []
    for (const appel of appels) {
      const nom = appel.replace(/^public\./i, '').replace(/\s*\($/, '')
      trouvees.add(nom.toLowerCase())
    }
  }
  return [...trouvees].sort()
}

describe('toute fonction appelée par une policy est exécutable par authenticated', () => {
  const appellees = fonctionsAppeleesParLesPolicies()

  it('le relevé trouve bien des fonctions — sinon le test ne prouve rien', () => {
    //  Si un jour le motif de lecture casse, ce test tomberait avant de
    //  laisser passer une policy fautive en silence.
    expect(appellees.length).toBeGreaterThan(5)
    expect(appellees).toContain('encheck_custom_has_permission')
    expect(appellees).toContain('admin_has_access_to_enterprise')
  })

  it('⚠️ aucune policy n’appelle une fonction révoquée pour authenticated', () => {
    const fautives = appellees.filter((nom) => etatDesPrivileges(nom) === false)
    //  Le nom exact dans le message : on veut savoir LAQUELLE, pas juste
    //  « une fonction est révoquée ».
    expect(fautives).toEqual([])
  })

  it('⚠️ un revoke visant seulement `anon` ne retire rien à `authenticated`', () => {
    //  Régression du 11/12/2026 : `20261203000001_informations_revoquer_anon.sql`
    //  ferme la fonction au rôle ANONYME — un visiteur non connecté — sans
    //  toucher au rôle authentifié. Compter ce `revoke` comme un retrait
    //  total faisait échouer la CI sur une base parfaitement saine, et
    //  accusait à tort la policy `employee_hr_documents_select`.
    //  Ce test fige la distinction : `anon` ≠ `authenticated`.
    const source = readFileSync(
      join(process.cwd(), 'supabase', 'migrations', '20261203000001_informations_revoquer_anon.sql'),
      'utf8',
    )
    expect(source).toMatch(/revoke\s+execute\s+on\s+function\s+public\.encheck_employe_courant\(\)\s+from\s+anon/i)
    //  Et le droit reste bien accordé à `authenticated` plus haut : si un jour
    //  on fermait la fonction aux deux rôles, la policy deviendrait un 403.
    expect(etatDesPrivileges('encheck_employe_courant')).toBe(true)
  })

  it('la réparation du 12/12 est dans le dépôt, pas seulement en base', () => {
    //  Une migration appliquée à la main et jamais commitée se perd au
    //  prochain environnement. Le fichier doit exister.
    const reparation = fichiers.find((nom) => nom.includes('policy_fonctions_executables'))
    expect(reparation).toBeTruthy()
    expect(lire(reparation)).toMatch(
      /grant\s+execute\s+on\s+function\s+public\.encheck_custom_has_permission/i,
    )
  })
})

describe('les colonnes de paiement des bulletins existent dans le dépôt', () => {
  it('payment_method, payment_reference et paid_by sont ajoutées', () => {
    //  Le 400 venait de là : l'écran demandait quatre colonnes absentes.
    expect(TOUT).toMatch(/add column if not exists paid_at/i)
    expect(TOUT).toMatch(/add column if not exists paid_by/i)
    expect(TOUT).toMatch(/add column if not exists payment_method/i)
    expect(TOUT).toMatch(/add column if not exists payment_reference/i)
  })

  it('⚠️ la migration porte un numéro POSTÉRIEUR à ceux déjà appliqués', () => {
    //  `20261026000018_paiement_bulletins.sql` existait déjà et n'a jamais
    //  été appliquée. La rejouer sous le même numéro ne sert à rien : le
    //  registre la croit passée. Il faut un fichier à part, plus récent.
    const recentes = fichiers.filter((nom) => nom.startsWith('202612'))
    expect(recentes.some((nom) => nom.includes('paiement_bulletins_colonnes'))).toBe(true)
  })
})
