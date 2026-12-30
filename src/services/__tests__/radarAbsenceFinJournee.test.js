// La règle « absence non déclarée » ne doit signaler qu'un salarié qui devait
// travailler, après la fin de sa journée prévue, sans pointage ni absence.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION = readFileSync('supabase/migrations/20261229000001_radar_absence_fin_de_journee.sql', 'utf8')
const REMEDIATION = readFileSync('supabase/migrations/20261230091539_radar_absence_non_declaree_apres_fin_journee.sql', 'utf8')
const ENT = '11111111-1111-4111-8111-111111111111'
const LEGACY_SIGNAL = '33333333-3333-4333-8333-333333333333'
// Entreprise séparée pour le jour férié : un férié vaut pour toute l'entreprise.
const ENT_FERIE = '22222222-2222-4222-8222-222222222222'
const ID = (n) => `00000000-0000-4000-8000-00000000000${n}`
// Mardi 29/12/2026, fuseau Africa/Porto-Novo (UTC+1).
const MIDI = '2026-12-29T12:00:00+01'
const MINUIT = '2026-12-29T00:05:00+01'
const AVANT_FIN = '2026-12-29T16:30:00+01'
const APRES_FIN = '2026-12-29T17:05:00+01'

let db

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create table public.enterprises(id uuid primary key, country_code text, timezone text);
    create table public.employees(id uuid primary key, enterprise_id uuid, is_active boolean default true,
      matricule text, first_name text, last_name text);
    create table public.attendances(id serial primary key, employee_id uuid, enterprise_id uuid, check_time timestamptz);
    create table public.absences(id serial primary key, employee_id uuid, start_date date, end_date date);
    create table public.public_holidays(id serial primary key, enterprise_id uuid, country_code text, name text,
      date date, is_recurring boolean default false, is_worked boolean default false);
    create table public.radar_signal_config(enterprise_id uuid, signal_code text, enabled boolean);
    create table public.radar_alert_catalog(signal_code text primary key, description text not null);
    insert into public.radar_alert_catalog values ('absence_non_declaree', 'Ancienne description');
    create table public.grilles(employee_id uuid primary key, start_time time, end_time time, work_days int[]);
    create table public.radar_notification_deliveries(
      signal_id uuid, status text not null, updated_at timestamptz
    );
    create table public.radar_signals(
      id uuid primary key default gen_random_uuid(), enterprise_id uuid not null,
      signal_code text not null, family text not null default 'presence', horizon text not null default 'now',
      severity text not null default 'warning', target_type text, target_id uuid,
      title text not null default 'Signal test', detail text, recommended_action jsonb not null default '{}',
      detected_at timestamptz not null default now(), status text not null default 'open',
      valid_until timestamptz not null default (now()+interval '2 days'),
      resolved_at timestamptz, resolved_by uuid, dedupe_key text not null default 'test', data jsonb not null default '{}'
    );
    create unique index radar_signals_open_dedupe on public.radar_signals(enterprise_id,signal_code,dedupe_key) where status='open';
    -- Simulation de la fonction de planning réelle : jour travaillé et horaires.
    create function public.encheck_resoudre_grille_employe(p_employee_id uuid, p_enterprise_id uuid, p_date date default current_date)
    returns table(start_time time, end_time time, est_jour_ouvre boolean, trouvee boolean)
    language sql stable as $$
      select g.start_time, g.end_time, (g.work_days @> array[extract(isodow from p_date)::int]), true
        from public.grilles g where g.employee_id = p_employee_id
    $$;
    insert into public.enterprises values ('${ENT}', 'BJ', 'Africa/Porto-Novo'), ('${ENT_FERIE}', 'BJ', 'Africa/Porto-Novo');
    insert into public.radar_signal_config values ('${ENT}', 'absence_non_declaree', true), ('${ENT_FERIE}', 'absence_non_declaree', true);
    insert into public.employees (id, enterprise_id, matricule, first_name, last_name) values
      ('${ID(1)}', '${ENT}', 'A', 'Travaille', 'Mardi'),
      ('${ID(2)}', '${ENT}', 'B', 'Repos', 'Mardi'),
      ('${ID(3)}', '${ENT}', 'C', 'Pas', 'Encore'),
      ('${ID(4)}', '${ENT}', 'D', 'Doit', 'Pointer'),
      ('${ID(5)}', '${ENT}', 'E', 'A', 'Pointe'),
      ('${ID(6)}', '${ENT_FERIE}', 'F', 'Ferie', 'Chome'),
      ('${ID(7)}', '${ENT}', 'G', 'Nuit', 'Poste'),
      ('${ID(8)}', '${ENT}', 'H', 'Sans', 'Planning'),
      ('${ID(9)}', '${ENT}', 'I', 'Absent', 'Declare');
    insert into public.grilles values
      ('${ID(1)}', '08:00', '17:00', '{1,2,3,4,5}'),
      ('${ID(2)}', '08:00', '17:00', '{3,6,7}'),
      ('${ID(3)}', '08:00', '17:00', '{1,2,3,4,5}'),
      ('${ID(4)}', '08:00', '17:00', '{1,2,3,4,5}'),
      ('${ID(5)}', '08:00', '17:00', '{1,2,3,4,5}'),
      ('${ID(6)}', '08:00', '17:00', '{1,2,3,4,5}'),
      ('${ID(7)}', '22:00', '06:00', '{1,2,3,4,5}'),
      ('${ID(9)}', '08:00', '17:00', '{1,2,3,4,5}');
    insert into public.attendances (employee_id, enterprise_id, check_time) values
      ('${ID(5)}', '${ENT}', '2026-12-29T08:02:00+01');
    insert into public.public_holidays (enterprise_id, country_code, name, date, is_worked)
      values ('${ENT_FERIE}', 'BJ', 'Jour de test', '2026-12-29', false);
    insert into public.absences (employee_id, start_date, end_date) values ('${ID(9)}', '2026-12-29', '2026-12-29');
  `)
  await db.exec(MIGRATION)
  // Signal créé par l'ancien détecteur à minuit : il doit disparaître dès le
  // déploiement du correctif, et sa livraison en attente doit être annulée.
  await db.exec(`
    update public.grilles set work_days = '{1,2,3,4,5,6,7}' where employee_id = '${ID(1)}';
    insert into public.radar_signals (
      id, enterprise_id, signal_code, family, horizon, severity, target_type, target_id,
      title, detected_at, valid_until, dedupe_key, data
    ) values (
      '${LEGACY_SIGNAL}', '${ENT}', 'absence_non_declaree', 'presence', 'now', 'critical',
      'employee', '${ID(1)}', 'Absence non déclarée : Travaille Mardi',
      ((((now() at time zone 'Africa/Porto-Novo')::date)::timestamp) at time zone 'Africa/Porto-Novo') + interval '5 minutes',
      ((((now() at time zone 'Africa/Porto-Novo')::date + 1)::timestamp) at time zone 'Africa/Porto-Novo'),
      format('absence_non_declaree:%s:%s', '${ID(1)}', to_char((now() at time zone 'Africa/Porto-Novo')::date, 'YYYY-MM-DD')),
      jsonb_build_object(
        'employee_id', '${ID(1)}',
        'date', to_char((now() at time zone 'Africa/Porto-Novo')::date, 'YYYY-MM-DD'),
        'timezone', 'Africa/Porto-Novo'
      )
    );
    insert into public.radar_notification_deliveries(signal_id, status)
      values ('${LEGACY_SIGNAL}', 'pending');
  `)
  await db.exec(REMEDIATION)
})

afterAll(async () => { await db?.close() })

async function cibles(maintenant) {
  const r = await db.query(
    `select target_id from public.radar_detect_absence_non_declaree($1, $2::timestamptz)`,
    [ENT, maintenant],
  )
  return r.rows.map((x) => x.target_id)
}

describe('absence non déclarée : seulement après la fin de la journée prévue', () => {
  it('ferme les anciens signaux prématurés et annule leur notification encore en attente', async () => {
    const { rows } = await db.query(
      `select s.status, d.status as delivery_status
         from public.radar_signals s
         join public.radar_notification_deliveries d on d.signal_id = s.id
        where s.id = $1`,
      [LEGACY_SIGNAL],
    )

    expect(rows).toEqual([{ status: 'resolved', delivery_status: 'cancelled' }])
    const { rows: catalogue } = await db.query(
      `select description from public.radar_alert_catalog where signal_code = 'absence_non_declaree'`,
    )
    expect(catalogue[0].description).toMatch(/heure de fin prévue/)
  })

  it('ne signale personne à minuit, même un salarié qui devait travailler', async () => {
    expect(await cibles(MINUIT)).toEqual([])
  })

  it('ne signale pas avant la fin de la journée prévue', async () => {
    expect(await cibles(AVANT_FIN)).toEqual([])
  })

  it('signale les salariés qui devaient travailler, sans pointage ni absence, après 17 h', async () => {
    expect((await cibles(APRES_FIN)).sort()).toEqual([ID(1), ID(3), ID(4)].sort())
  })

  it('ne recrée pas l’alerte le même jour (dédoublonnage)', async () => {
    expect(await cibles(APRES_FIN)).toEqual([])
  })

  it('ne signale pas un salarié un jour férié chômé, même après la fin de journée', async () => {
    const r = await db.query(
      `select target_id from public.radar_detect_absence_non_declaree($1, $2::timestamptz)`,
      [ENT_FERIE, APRES_FIN],
    )
    expect(r.rows.map((x) => x.target_id)).toEqual([])
  })

  it('exclut le jour de repos, le jour férié, le pointé, l’absent déclaré, le poste de nuit et le salarié sans planning', async () => {
    const tous = await db.query(`select target_id from public.radar_signals where signal_code = 'absence_non_declaree'`)
    const ids = tous.rows.map((x) => x.target_id)
    for (const exclu of [ID(2), ID(5), ID(6), ID(7), ID(8), ID(9)]) {
      expect(ids).not.toContain(exclu)
    }
  })

  it('ne touche pas une journée qui n’est pas encore finie', async () => {
    expect(await cibles(MIDI)).toEqual([])
  })
})
