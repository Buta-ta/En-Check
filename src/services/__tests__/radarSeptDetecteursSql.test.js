// src/services/__tests__/radarSeptDetecteursSql.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 194 — LES SEPT DÉTECTEURS, EXÉCUTÉS POUR DE VRAI (Postgres)
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ POURQUOI CE FICHIER EXISTE.
//
//    Une fonction SQL qui ne compile pas ne se voit pas dans un test qui lit
//    le texte de la migration. Un test qui vérifie `toContain('radar_detect_')`
//    passe au vert pendant que la base refuse d'exécuter la fonction.
//
//    Ici on charge la migration dans un vrai Postgres (PGlite), on insère des
//    faits, on appelle chaque détecteur, et on regarde ce qu'il produit.
//
// ⚠️ ET CE FICHIER DÉFEND LA RÈGLE « PRÉCISION AVANT RAPPEL » : chaque
//    détecteur a son test de NON-déclenchement. Un détecteur qui crie tout le
//    temps est aussi inutile qu'un détecteur muet, et plus dangereux.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const FONDATION = 'supabase/migrations/20261012000001_radar_foundation.sql'
const MIGRATION = 'supabase/migrations/20261218000001_radar_sept_detecteurs.sql'
const WEEKLY_PROVENANCE = 'supabase/migrations/20261228000007_radar_seuil_hebdomadaire_provenance.sql'
const PAYROLL_DEADLINE = 'supabase/migrations/20261228000013_radar_echeance_paie_fiche_pays.sql'

const ENT = '11111111-1111-4111-8111-111111111111'
const EMP_A = 'aaaaaaaa-0000-4000-8000-00000000000a'
const EMP_B = 'bbbbbbbb-0000-4000-8000-00000000000b'
const EMP_C = 'cccccccc-0000-4000-8000-00000000000c'
const BORNE = 'dddddddd-0000-4000-8000-00000000000d'

let db

//  ⚠️ `now` FIxÉ : les détecteurs comparent des dates. Un test qui dépend de
//     l'heure d'exécution passe le 3 du mois et échoue le 8.
const NOW = '2026-04-08T09:00:00Z'

/*  ⚠️ `select * from` et non `select public.fn(...) as s` : un `SETOF`
    composite rendu en une seule colonne arrive sérialisé, et les assertions
    sur ses champs liraient `undefined` en croyant lire un signal vide. */
const appeler = async (fn, params = [ENT, NOW]) => {
  const { rows } = await db.query(`select * from public.${fn}($1, $2)`, params)
  return rows
}

beforeAll(async () => {
  db = new PGlite()
  //  La fondation crée `radar_signals`, la config, et le premier détecteur.
  //  Elle référence `pg_cron`, absent de PGlite : on le remplace par un schéma
  //  minimal pour que la migration passe, sans prétendre tester le cron.
  await db.exec(`
    create schema if not exists cron;
    create table if not exists cron.job (
      jobid bigint primary key, schedule text, command text,
      nodename text, nodeport integer, database text, username text,
      active boolean default true, jobname text
    );
    create or replace function cron.schedule(p_name text, p_schedule text, p_command text)
      returns bigint language sql as $$ select 1::bigint $$;
    create or replace function cron.unschedule(p_name text)
      returns boolean language sql as $$ select true $$;

    create role anon;
    create role authenticated;
    create role service_role;

    create table public.admins (
      id uuid primary key, role text not null, is_active boolean not null default true,
      email text, enterprise_id uuid
    );
    create table public.admin_entreprises (
      admin_id uuid not null, enterprise_id uuid not null,
      is_active boolean not null default true, primary key (admin_id, enterprise_id)
    );
    create table public.enterprises (
      id uuid primary key, name text not null, timezone text default 'UTC', country_code text default 'BJ',
      is_active boolean not null default true
    );
    --  ⚠️ Tables minimales : seulement les colonnes que les détecteurs lisent.
    create table public.employees (
      id uuid primary key, enterprise_id uuid not null, first_name text not null,
      last_name text not null, matricule text, is_active boolean not null default true,
      hire_date date not null default '2020-01-01', timezone text, payment_frequency text
    );
    create table public.attendances (
      id uuid primary key default gen_random_uuid(),
      employee_id uuid not null, check_time timestamptz not null, check_type text not null,
      anomalie text, is_auto_closed boolean default false
    );
    create table public.absences (
      id uuid primary key default gen_random_uuid(),
      employee_id uuid not null, start_date date not null, end_date date not null
    );
    create table public.pointage_bornes (
      id uuid primary key default gen_random_uuid(),
      device_id text not null unique, enterprise_id uuid not null,
      secret_hash text not null, expire_le timestamptz not null,
      revoque_le timestamptz, cree_le timestamptz not null default now()
    );
    create table public.employee_payslips (
      id uuid primary key default gen_random_uuid(),
      enterprise_id uuid not null, employee_id uuid not null,
      period_start date not null, period_end date not null,
      status text, is_deleted boolean default false
    );

    create table public.encheck_regles_temps_travail (
      id uuid primary key default gen_random_uuid(), entreprise_id uuid not null, cle text not null,
      employe_id uuid, valeur numeric, date_effet date not null, verrouille boolean not null default false,
      maj_le timestamptz not null default now()
    );
    create or replace function public.encheck_regles_tt_valeur(p_entreprise uuid,p_employe uuid,p_cle text,p_date date)
    returns numeric language sql stable as $$
      select r.valeur from public.encheck_regles_temps_travail r
       where r.entreprise_id=p_entreprise and r.cle=p_cle
         and (r.employe_id is null or r.employe_id=p_employe) and r.date_effet<=p_date
       order by r.date_effet desc,r.maj_le desc,case when r.employe_id is not null then 0 else 2 end,r.id desc limit 1
    $$;
    create schema if not exists auth;
    create or replace function auth.jwt() returns jsonb
      language sql as $$ select '{}'::jsonb $$;
    create or replace function auth.uid() returns uuid
      language sql as $$ select null::uuid $$;
  `)
  await db.exec(readFileSync(FONDATION, 'utf8').replace(/create extension[^;]+;/gi, ''))
  await db.exec(readFileSync(MIGRATION, 'utf8'))
  await db.exec(`alter table public.radar_signals
    add column source_status text not null default 'complete', add column source_code text,
    add column jurisdiction_code text, add column source_observed_at timestamptz`)
  await db.exec(readFileSync(WEEKLY_PROVENANCE, 'utf8'))
  await db.exec(`alter table public.radar_signals
    add column legal_rule_key text, add column legal_rule_version text,
    add column legal_effective_date date, add column legal_reference text`)
  await db.exec(readFileSync(PAYROLL_DEADLINE, 'utf8'))

  await db.exec(`
    insert into public.enterprises (id, name, timezone) values ('${ENT}', 'EN-A', 'Africa/Porto-Novo');
    insert into public.employees (id, enterprise_id, first_name, last_name, matricule, hire_date, payment_frequency)
    values
      ('${EMP_A}', '${ENT}', 'Fatou', 'ADJOVI', 'M-001', '2020-01-01', 'monthly'),
      ('${EMP_B}', '${ENT}', 'Koffi', 'HOUNKPATIN', 'M-002', '2020-01-01', 'monthly'),
      ('${EMP_C}', '${ENT}', 'Awa', 'DOSSOU', 'M-003', '2020-01-01', 'monthly');
    insert into public.encheck_regles_temps_travail(entreprise_id,cle,valeur,date_effet)
    values ('${ENT}','alerte_hebdo_heures',48,'2026-01-01'),('${ENT}','alerte_hebdo_activee',1,'2026-01-01');
  `)
})

afterAll(async () => { await db?.close() })

beforeEach(async () => {
  await db.exec(`
    delete from public.radar_signals;
    delete from public.attendances;
    delete from public.absences;
    delete from public.pointage_bornes;
    delete from public.employee_payslips;
    update public.employees set payment_frequency='monthly';
    delete from public.radar_signal_config;
    delete from public.encheck_regles_temps_travail where date_effet > '2026-01-01';
  `)
})

describe('1. Repos insuffisant', () => {
  it('12 jours d’affilée produisent un signal', async () => {
    //  ⚠️ La série doit être EN COURS : du 28 mars au 8 avril, elle finit
    //     aujourd'hui. Une série terminée il y a trois jours n'est plus
    //     « 12 jours d'affilée », c'est un fait passé — et le salarié a
    //     repris son repos depuis.
    const valeurs = []
    for (let i = 0; i < 12; i += 1) {
      const d = new Date('2026-03-28T08:00:00Z')
      d.setUTCDate(d.getUTCDate() + i)
      valeurs.push(`('${EMP_A}', '${d.toISOString()}', 'in')`)
    }
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type) values ${valeurs.join(',')}`)

    const s = await appeler('radar_detect_repos_insuffisant')
    expect(s).toHaveLength(1)
    expect(s[0].signal_code).toBe('repos_insuffisant')
    expect(s[0].data.jours_consecutifs).toBe(12)
  })

  it('🔴 11 jours ne produisent RIEN — précision avant rappel', async () => {
    const valeurs = []
    for (let i = 0; i < 11; i += 1) {
      const d = new Date('2026-03-26T08:00:00Z')
      d.setUTCDate(d.getUTCDate() + i)
      valeurs.push(`('${EMP_A}', '${d.toISOString()}', 'in')`)
    }
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type) values ${valeurs.join(',')}`)
    expect(await appeler('radar_detect_repos_insuffisant')).toHaveLength(0)
  })

  it('⚠️ un congé validé sur la série l’explique : pas de signal', async () => {
    const valeurs = []
    for (let i = 0; i < 12; i += 1) {
      const d = new Date('2026-03-28T08:00:00Z')
      d.setUTCDate(d.getUTCDate() + i)
      valeurs.push(`('${EMP_A}', '${d.toISOString()}', 'in')`)
    }
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type) values ${valeurs.join(',')}`)
    await db.exec(`insert into public.absences (employee_id, start_date, end_date)
                   values ('${EMP_A}', '2026-03-28', '2026-04-01')`)
    expect(await appeler('radar_detect_repos_insuffisant')).toHaveLength(0)
  })

  it('⚠️ une semaine de 6 jours n’est pas du repos insuffisant', async () => {
    const valeurs = []
    for (let i = 0; i < 6; i += 1) {
      const d = new Date('2026-04-01T08:00:00Z')
      d.setUTCDate(d.getUTCDate() + i)
      valeurs.push(`('${EMP_A}', '${d.toISOString()}', 'in')`)
    }
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type) values ${valeurs.join(',')}`)
    expect(await appeler('radar_detect_repos_insuffisant')).toHaveLength(0)
  })
})

describe('2. Plafond hebdomadaire', () => {
  //  Semaine du lundi 6 avril 2026.
  const paires = (jours, hDebut = 8, heures = 10) => jours.flatMap((j) => [
    `('${EMP_A}', '2026-04-${j}T${String(hDebut).padStart(2, '0')}:00:00Z', 'in')`,
    `('${EMP_A}', '2026-04-${j}T${String(hDebut + heures).padStart(2, '0')}:00:00Z', 'out')`,
  ])

  it('50 h dépassent le seuil d’alerte versionné de 48 h sans conclusion juridique', async () => {
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type)
                   values ${paires(['06', '07', '08', '09', '10'], 7, 10).join(',')}`)
    const s = await appeler('radar_detect_plafond_hebdomadaire')
    expect(s).toHaveLength(1)
    expect(s[0].severity).toBe('warning')
    expect(Number(s[0].data.heures)).toBe(50)
    expect(s[0].data.seuil_alerte_configure).toBe(48)
    expect(s[0].data.depassement_du_seuil).toBe(2)
    expect(s[0].data.interpretation).toContain('pas une conclusion juridique')
    expect(s[0].data.source_status).toBe('complete')
    expect(s[0].jurisdiction_code).toBe('BJ')
  })

  it('résout le seuil applicable au lundi et ne garde pas 48 h en dur', async () => {
    await db.exec(`insert into public.encheck_regles_temps_travail(entreprise_id,cle,valeur,date_effet)
      values ('${ENT}','alerte_hebdo_heures',44,'2026-04-06')`)
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type)
                   values ${paires(['06', '07', '08', '09', '10'], 7, 9).join(',')}`)
    const signals = await appeler('radar_detect_plafond_hebdomadaire')
    expect(signals).toHaveLength(1)
    expect(signals[0].data.seuil_alerte_configure).toBe(44)
    expect(signals[0].data.date_effet_seuil).toBe('2026-04-06')
  })

  it('émet le type Radar du second palier au lieu de dupliquer le premier', async () => {
    await db.exec(`insert into public.encheck_regles_temps_travail(entreprise_id,cle,valeur,date_effet)
      values ('${ENT}','alerte_hebdo_niveau2_heures',56,'2026-04-06')`)
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type)
                   values ${paires(['06', '07', '08', '09', '10', '11'], 7, 10).join(',')}`)
    const signals = await appeler('radar_detect_plafond_hebdomadaire')
    expect(signals).toHaveLength(1)
    expect(signals[0].signal_code).toBe('alerte_hebdo_niveau2')
    expect(signals[0].data.niveau_alerte).toBe(2)
    expect(signals[0].data.seuil_alerte_principal).toBe(48)
    expect(signals[0].data.seuil_alerte_niveau2).toBe(56)
  })

  it('respecte la désactivation versionnée du contrôle', async () => {
    await db.exec(`insert into public.encheck_regles_temps_travail(entreprise_id,cle,valeur,date_effet)
      values ('${ENT}','alerte_hebdo_activee',0,'2026-04-06')`)
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type)
                   values ${paires(['06', '07', '08', '09', '10'], 7, 10).join(',')}`)
    expect(await appeler('radar_detect_plafond_hebdomadaire')).toHaveLength(0)
  })

  it('⚠️ 45 h ne produisent RIEN : sous le seuil d’alerte configuré de 48 h', async () => {
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type)
                   values ${paires(['06', '07', '08', '09', '10'], 7, 9).join(',')}`)
    expect(await appeler('radar_detect_plafond_hebdomadaire')).toHaveLength(0)
  })

  it('🔴 une entrée sans sortie ne compte pas comme des heures', async () => {
    //  ⚠️ Sans cette règle, une entrée orpheline d'il y a trois jours ferait
    //     72 h et déclencherait une alerte critique fausse.
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type)
                   values ('${EMP_A}', '2026-04-06T08:00:00Z', 'in')`)
    expect(await appeler('radar_detect_plafond_hebdomadaire')).toHaveLength(0)
  })

  it('le pointage incomplet est DIT dans la preuve', async () => {
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type)
                   values ${paires(['06', '07', '08', '09', '10'], 7, 10).join(',')},
                   ('${EMP_A}', '2026-04-11T08:00:00Z', 'in')`)
    const s = await appeler('radar_detect_plafond_hebdomadaire')
    expect(s[0].data.pointages_incomplets).toBe(1)
    expect(s[0].data.source_status).toBe('partial')
    expect(s[0].source_status).toBe('partial')
  })
})

describe('3. Borne muette', () => {
  it('une borne expirée depuis 30 h produit un signal', async () => {
    await db.exec(`insert into public.pointage_bornes (id, device_id, enterprise_id, secret_hash, expire_le)
                   values ('${BORNE}', 'BORNE-ENTREE', '${ENT}', 'h', '2026-04-07T03:00:00Z')`)
    const s = await appeler('radar_detect_borne_muette')
    expect(s).toHaveLength(1)
    expect(s[0].signal_code).toBe('borne_muette')
    expect(s[0].data.device_id).toBe('BORNE-ENTREE')
  })

  it('⚠️ une borne expirée depuis 10 h ne produit RIEN', async () => {
    await db.exec(`insert into public.pointage_bornes (id, device_id, enterprise_id, secret_hash, expire_le)
                   values ('${BORNE}', 'B', '${ENT}', 'h', '2026-04-07T23:00:00Z')`)
    expect(await appeler('radar_detect_borne_muette')).toHaveLength(0)
  })

  it('⚠️ une borne révoquée est hors service VOLONTAIREMENT : pas de signal', async () => {
    await db.exec(`insert into public.pointage_bornes (id, device_id, enterprise_id, secret_hash, expire_le, revoque_le)
                   values ('${BORNE}', 'B', '${ENT}', 'h', '2026-04-01T00:00:00Z', '2026-04-02T00:00:00Z')`)
    expect(await appeler('radar_detect_borne_muette')).toHaveLength(0)
  })

  it('🔴 la preuve DIT ce qu’elle ne prouve pas', async () => {
    await db.exec(`insert into public.pointage_bornes (id, device_id, enterprise_id, secret_hash, expire_le)
                   values ('${BORNE}', 'B', '${ENT}', 'h', '2026-04-07T03:00:00Z')`)
    const s = await appeler('radar_detect_borne_muette')
    expect(s[0].data.limite_de_la_preuve).toContain('ne relie aucun pointage')
  })
})

describe('4. Salarié silencieux', () => {
  it('10 jours sans badge produisent un signal', async () => {
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type)
                   values ('${EMP_A}', '2026-03-29T08:00:00Z', 'in')`)
    const s = await appeler('radar_detect_salarie_silencieux')
    expect(s).toHaveLength(1)
    expect(s[0].signal_code).toBe('salarie_silencieux')
    expect(Number(s[0].data.jours_silence)).toBeGreaterThanOrEqual(8)
  })

  it('⚠️ un salarié en absence validée n’est pas « silencieux »', async () => {
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type)
                   values ('${EMP_A}', '2026-03-29T08:00:00Z', 'in')`)
    await db.exec(`insert into public.absences (employee_id, start_date, end_date)
                   values ('${EMP_A}', '2026-03-30', '2026-04-15')`)
    expect(await appeler('radar_detect_salarie_silencieux')).toHaveLength(0)
  })

  it('⚠️ un salarié qui n’a JAMAIS pointé n’a pas disparu', async () => {
    //  ⚠️ C'est un problème d'embauche, pas de présence. Le signaler ici
    //     noierait les vraies disparitions.
    expect(await appeler('radar_detect_salarie_silencieux')).toHaveLength(0)
  })

  it('⚠️ un nouveau salarié n’a pas eu le temps de disparaître', async () => {
    await db.exec(`update public.employees set hire_date = '2026-04-05' where id = '${EMP_A}'`)
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type)
                   values ('${EMP_A}', '2026-04-05T08:00:00Z', 'in')`)
    expect(await appeler('radar_detect_salarie_silencieux')).toHaveLength(0)
  })
})

describe('5. Double badge', () => {
  it('deux salariés à 3 s d’écart produisent un signal', async () => {
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type) values
                   ('${EMP_A}', '2026-04-08T07:00:00Z', 'in'),
                   ('${EMP_B}', '2026-04-08T07:00:03Z', 'in')`)
    const s = await appeler('radar_detect_double_badge')
    expect(s).toHaveLength(1)
    expect(s[0].data.ecart_secondes).toBe(3)
  })

  it('⚠️ à 10 s d’écart, c’est un embouteillage normal : rien', async () => {
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type) values
                   ('${EMP_A}', '2026-04-08T07:00:00Z', 'in'),
                   ('${EMP_B}', '2026-04-08T07:00:10Z', 'in')`)
    expect(await appeler('radar_detect_double_badge')).toHaveLength(0)
  })

  it('⚠️ entrée et sortie rapprochées ne sont PAS un double badge', async () => {
    //  Le même salarié qui entre et sort à 2 s : deux badges, une personne.
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type) values
                   ('${EMP_A}', '2026-04-08T07:00:00Z', 'in'),
                   ('${EMP_A}', '2026-04-08T07:00:02Z', 'out')`)
    expect(await appeler('radar_detect_double_badge')).toHaveLength(0)
  })

  it('🔴 la preuve refuse de conclure à une fraude', async () => {
    await db.exec(`insert into public.attendances (employee_id, check_time, check_type) values
                   ('${EMP_A}', '2026-04-08T07:00:00Z', 'in'),
                   ('${EMP_B}', '2026-04-08T07:00:03Z', 'in')`)
    const s = await appeler('radar_detect_double_badge')
    //  ⚠️ Le pluriel est celui du texte SQL : « deux badges ... ne prouvent
    //     pas ». Une assertion au singulier échouerait sur une phrase juste.
    expect(s[0].data.limite_de_la_preuve).toContain('ne prouvent pas une fraude')
    expect(s[0].severity).toBe('info')
  })
})

describe('6. Échéance de paie issue de la fiche pays', () => {
  it('au jour limite documenté BJ (8 du mois), signale les bulletins mensuels manquants avec provenance', async () => {
    const s = await appeler('radar_detect_echeance_paie')
    expect(s).toHaveLength(1)
    expect(s[0].signal_code).toBe('echeance_paie')
    expect(s[0].data.echeance).toBe('2026-04-08')
    expect(s[0].data.jours_restants).toBe(0)
    expect(s[0].data.jurisdiction_code).toBe('BJ')
    expect(s[0].legal_rule_key).toBe('paiement_salaire_delai_mensuel')
    expect(s[0].legal_reference).toContain('art. 222')
    expect(s[0].data.salaries_actifs).toBe(3)
    expect(s[0].data.bulletins_prepares).toBe(0)
  })

  it('refuse d’émettre pour un pays sans politique de paie documentée', async () => {
    await db.exec(`update public.enterprises set country_code='XX' where id='${ENT}'`)
    expect(await appeler('radar_detect_echeance_paie')).toHaveLength(0)
    await db.exec(`update public.enterprises set country_code='BJ' where id='${ENT}'`)
  })

  it('refuse de projeter le délai mensuel si une fréquence salariale est absente ou non mensuelle', async () => {
    await db.exec(`update public.employees set payment_frequency='weekly' where id='${EMP_A}'`)
    expect(await appeler('radar_detect_echeance_paie')).toHaveLength(0)
  })

  it('⚠️ tous les bulletins préparés : rien à signaler', async () => {
    await db.exec(`insert into public.employee_payslips (enterprise_id, employee_id, period_start, period_end, status)
                   values ('${ENT}','${EMP_A}','2026-03-01','2026-03-31','sent'),
                          ('${ENT}','${EMP_B}','2026-03-01','2026-03-31','sent'),
                          ('${ENT}','${EMP_C}','2026-03-01','2026-03-31','sent')`)
    expect(await appeler('radar_detect_echeance_paie')).toHaveLength(0)
  })

  it('⚠️ un salarié sans bulletin suffit à déclencher', async () => {
    await db.exec(`insert into public.employee_payslips (enterprise_id, employee_id, period_start, period_end, status)
                   values ('${ENT}','${EMP_A}','2026-03-01','2026-03-31','sent'),
                          ('${ENT}','${EMP_B}','2026-03-01','2026-03-31','sent')`)
    const s = await appeler('radar_detect_echeance_paie')
    expect(s).toHaveLength(1)
    expect(s[0].data.salaries_sans_bulletin).toBe(1)
  })
})

describe('7. 🔴 Le budget d’attention est marqué PROVISOIRE', () => {
  it('chaque signal porte D4 non tranchée', async () => {
    //  ⚠️ L'audit est explicite : D4 doit être tranchée AVANT R2. Elle ne
    //     l'est pas. Présenter trois alertes/mois comme un acquis serait
    //     présenter une décision non prise comme faite.
    await db.exec(`insert into public.pointage_bornes (id, device_id, enterprise_id, secret_hash, expire_le)
                   values ('${BORNE}', 'B', '${ENT}', 'h', '2026-04-07T03:00:00Z')`)
    const s = await appeler('radar_detect_borne_muette')
    expect(s[0].data.budget.statut).toBe('provisoire')
    expect(s[0].data.budget.par_mois).toBe(3)
  })
})

describe('8. 🔴 Le détecteur « site muet » n’existe pas, et c’est documenté', () => {
  it('aucune fonction de site n’est créée', async () => {
    //  ⚠️ Aucune table de sites ni de geofence n'existe dans ce dépôt. Un
    //     détecteur de site muet supposerait un rattachement inexistant.
    const { rows } = await db.query(
      `select proname from pg_proc where proname like 'radar_detect_site%'`,
    )
    expect(rows).toHaveLength(0)
  })

  it('la migration dit pourquoi', () => {
    const sql = readFileSync(MIGRATION, 'utf8')
    expect(sql).toContain('AUCUNE table `sites`')
    expect(sql).toContain('AUCUNE colonne\n--   `site_id`')
  })
})

describe('9. Le dédoublonnage tient : dix passages, un signal', () => {
  it('le même fait ne produit pas dix alertes en dix minutes', async () => {
    //  ⚠️ Le cron tourne toutes les cinq minutes. Sans `dedupe_key` sur
    //     l'index partiel des signaux ouverts, une borne morte produirait
    //     288 alertes par jour.
    await db.exec(`insert into public.pointage_bornes (id, device_id, enterprise_id, secret_hash, expire_le)
                   values ('${BORNE}', 'B', '${ENT}', 'h', '2026-04-07T03:00:00Z')`)
    for (let i = 0; i < 10; i += 1) {
      await appeler('radar_detect_borne_muette')
    }
    const { rows } = await db.query('select count(*)::int as n from public.radar_signals')
    expect(rows[0].n).toBe(1)
  })
})

describe('10. L’ordonnanceur appelle bien les six détecteurs', () => {
  it('radar_run_all ne lève pas et compte', async () => {
    await db.exec(`insert into public.pointage_bornes (id, device_id, enterprise_id, secret_hash, expire_le)
                   values ('${BORNE}', 'B', '${ENT}', 'h', '2026-04-07T03:00:00Z')`)
    const { rows } = await db.query('select public.radar_run_all($1) as n', [NOW])
    expect(Number(rows[0].n)).toBeGreaterThanOrEqual(1)
  })
})
