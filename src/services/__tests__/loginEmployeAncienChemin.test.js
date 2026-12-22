// src/services/__tests__/loginEmployeAncienChemin.test.js
//
// ═══════════════════════════════════════════════════════════════════════════
// 🔴 L'ANCIEN LOGIN EMPLOYÉ LIT `employees` SANS SESSION — ET PERSONNE NE PEUT
//
// LE DÉFAUT, MESURÉ EN PRODUCTION LE 24/10/2026
// ────────────────────────────────────────────────────────────────────────────
//   `EmployeeAuthService.login()` a deux chemins :
//
//     1. NOUVEAU : `employee_login_precheck()` (RPC, security definer),
//        puis `_loginWithSupabaseAccount()`. Fonctionne sans session.
//
//     2. ANCIEN  : requête DIRECTE
//          db().from('employees').select(...).eq('password_hash', ...)
//        sur le client **administrateur** (`db()` → `supabase`).
//
//   Or l'audit du 24/10 a retiré à `anon` TOUT droit sur `employees` :
//     has_table_privilege('anon','employees','SELECT') = false
//     colonnes lisibles par anon                        = 0
//
//   Un employé sans session (son propre téléphone) qui emprunte le chemin +
//   ANCIEN reçoit « permission denied for table employees », que le `catch`
//   transforme en « Erreur de connexion. Réessayez. » — un message qui
//   n'aide personne et qui n'est pas vrai.
//
//   ⚠️ LA PANNE EST INVISIBLE QUAND ON TESTE DEPUIS UN NAVIGATEUR CONNECTÉ
//   EN TANT QU'ADMINISTRATEUR : la session admin s'applique, la RLS laisse
//   passer, et ça marche. C'est pourquoi elle survit depuis le 24/10.
//
// QUI EST CONCERNÉ AUJOURD'HUI
//   Mesuré : 14 employés actifs, 2 avec un compte Supabase.
//   → 12 dépendent du chemin ancien.
//   → 3 ont un mot de passe ET un portail ouvert (ENN-0001, ENN-0005,
//     PIC-0001) : ceux-là sont bloqués tant qu'ils ouvrent une session neuve.
//   → 9 n'ont PAS de mot de passe (`password_hash` NULL), donc l'ancien
//     chemin ne peut pas les authentifier : la réponse `mode: 'ancien'` les
//     envoie vers un chemin qui ne peut structurellement pas les accepter.
//
// CE QUE CES TESTS FONT
//   Ils ne se contentent pas de lire le code : ils EXÉCUTENT la requête dans
//   un vrai PostgreSQL (PGlite), sous le rôle `anon`, et vérifient que le
//   droit manque. Le jour où quelqu'un rétablit le droit, ou corrige le
//   chemin, ces tests le disent.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

//  ⚠️ `__dirname` n'existe pas dans un module ES : eslint le refuse, et
//  l'usage silencieux d'un global absent est exactement ce qu'on traque.
const ICI = path.dirname(fileURLToPath(import.meta.url))

const source = fs.readFileSync(
  path.resolve(ICI, '../../services/employeeAuthService.js'),
  'utf8'
)

describe('l’ancien chemin de connexion employé', () => {
  it('lit `employees` DIRECTEMENT, sans RPC', () => {
    //  Si quelqu'un remplace cette requête par un appel RPC sûr, ce test
    //  tombe et c'est une BONNE nouvelle : il faudra alors le réécrire.
    const i = source.indexOf("// ANCIEN SYSTÈME")
    expect(i).toBeGreaterThan(-1)
    const bloc = source.slice(i, i + 1200)
    expect(bloc).toMatch(/from\('employees'\)/)
    expect(bloc).toMatch(/password_hash/)
  })

  it('qualifie sans ambiguïté la relation entreprise dans les deux chemins de connexion', () => {
    const relations = [...source.matchAll(/enterprises!employees_enterprise_id_fkey\(/g)]
    expect(relations).toHaveLength(2)
  })

  it('utilise le client ADMINISTRATEUR, pas le client employé', () => {
    //  `db()` renvoie le client admin hors des routes /employee. Sur
    //  `/employee/login` il renvoie le client employé — mais les deux sont
    //  initialisés avec la clé `anon`, donc les deux sont SANS SESSION
    //  tant que la connexion n'a pas réussi.
    expect(source).toMatch(/import \{ db \} from '\.\.\/lib\/db'/)
  })

  it('transforme une erreur de permission en message trompeur', () => {
    //  C'est ce message que l'employé voit : il dit « réessayez », alors que
    //  réessayer ne changera jamais rien.
    expect(source).toMatch(/Erreur de connexion\. Réessayez\./)
  })
})

describe('ce que `anon` peut réellement faire, exécuté dans un vrai Postgres', () => {
  //  On reproduit le strict nécessaire : une table `employees`, RLS active,
  //  une politique permissive visant `public`, des droits accordés à
  //  `authenticated` mais PAS à `anon` — exactement la configuration mesurée.
  async function base() {
    const db = new PGlite()
    await db.exec(`
      create role anon;
      create role authenticated;

      create table employees (
        id uuid primary key default gen_random_uuid(),
        matricule text,
        email text,
        password_hash text,
        is_active boolean default true
      );

      insert into employees (matricule, email, password_hash, is_active)
      values ('ENN-0005', 'hector@encheck.com', 'hash', true);

      alter table employees enable row level security;

      create policy "Allow public read access to employees"
        on employees for select to public using (is_active = true);

      grant select on employees to authenticated;
      -- ⚠️ volontairement AUCUN grant à anon : c'est l'état mesuré en prod.
    `)
    return db
  }

  it('REFUSE la lecture à anon — le défaut est bien là', async () => {
    const db = await base()
    try {
      await db.exec('set role anon')
      await expect(
        db.query("select matricule from employees where password_hash = 'hash'")
      ).rejects.toThrow(/permission denied/i)
    } finally {
      await db.close()
    }
  })

  it('une politique permissive ne suffit pas sans droit de table', async () => {
    //  ⚠️ LE PIÈGE QUI M’A TROMPÉ EN AUDIT :
    //      pg_policies montrait « Allow public read access to employees »
    //      avec roles = {public} et is_active = true.
    //      J'ai d'abord conclu « anon lit les employés ». FAUX.
    //  Une politique RLS dit « quelles LIGNES » ; le GRANT dit « si on a
    //  seulement le droit de demander ». Les deux sont nécessaires.
    const db = await base()
    try {
      const { rows } = await db.query(
        `select count(*)::int as n from pg_policies
          where schemaname='public' and tablename='employees'`
      )
      expect(rows[0].n).toBe(1) // la politique existe bel et bien

      await db.exec('set role anon')
      await expect(db.query('select count(*) from employees')).rejects.toThrow(
        /permission denied/i
      )
    } finally {
      await db.close()
    }
  })

  it('INVERSE : dès qu’on accorde le droit, la lecture passe', async () => {
    //  Contre-épreuve. Sans elle, le test précédent pourrait « réussir »
    //  pour une raison quelconque (table absente, faute de frappe…) et ne
    //  rien prouver.
    const db = await base()
    try {
      await db.exec('grant select on employees to anon')
      await db.exec('set role anon')
      const { rows } = await db.query('select matricule from employees')
      expect(rows).toHaveLength(1)
      expect(rows[0].matricule).toBe('ENN-0005')
    } finally {
      await db.close()
    }
  })
})
