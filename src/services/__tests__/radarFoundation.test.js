// ═══════════════════════════════════════════════════════════════════════════
// 🧪 TESTS UNITAIRES — Socle SQL Radar & correctifs de sécurité
// ═══════════════════════════════════════════════════════════════════════════
// Vérifie aussi que les pages consultatives ne disposent pas d'écriture directe
// sur les signaux, les réglages ou les préférences Radar.

import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { jourLocal, minutesDepuisMinuit } from '../../utils/timezoneUtils'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const MIGRATION_PATH = path.resolve(
  __dirname,
  '../../../supabase/migrations/20261012000001_radar_foundation.sql'
)
const VERROU_ECRITURE_PATH = path.resolve(
  __dirname,
  '../../../supabase/migrations/20261228000001_radar_client_ecritures_fermees.sql'
)
const PLANIFICATION_WORKER_PATH = path.resolve(
  __dirname,
  '../../../supabase/migrations/20261228000004_radar_worker_planification.sql'
)
const EDGE_CONFIG_PATH = path.resolve(__dirname, '../../../supabase/config.toml')
const DAILY_REST_MIGRATION_PATH = path.resolve(__dirname, '../../../supabase/migrations/20261228000005_radar_repos_quotidien.sql')
const DAILY_REST_CRON_PATH = path.resolve(__dirname, '../../../supabase/migrations/20261228000006_radar_repos_quotidien_planification.sql')
const WEEKLY_PROVENANCE_PATH = path.resolve(__dirname, '../../../supabase/migrations/20261228000007_radar_seuil_hebdomadaire_provenance.sql')
const RETIREMENT_RPC_PATH = path.resolve(__dirname, '../../../supabase/migrations/20261228000008_radar_retraite_rh.sql')

describe('Socle Radar & Correctifs Revue CEO (B2, B3, B4, B5)', () => {
  const sql = fs.readFileSync(MIGRATION_PATH, 'utf8')

  it('B2 — planifie effectivement radar_run_all() toutes les 5 minutes via cron.schedule', () => {
    expect(sql).toContain('cron.schedule(')
    expect(sql).toContain("'radar-run-all'")
    expect(sql).toContain("'*/5 * * * *'")
    expect(sql).toContain('SELECT public.radar_run_all()')
  })

  it('B3 — découpe la journée à 00h30 heure locale de Cotonou (23h30 UTC la veille) sur le bon jour', () => {
    const instantMinuitTrenteCotonou = '2026-10-11T23:30:00.000Z'
    expect(jourLocal(instantMinuitTrenteCotonou, 'UTC')).toBe('2026-10-11')
    expect(jourLocal(instantMinuitTrenteCotonou, 'Africa/Porto-Novo')).toBe('2026-10-12')
    expect(minutesDepuisMinuit(instantMinuitTrenteCotonou, 'Africa/Porto-Novo')).toBe(30)
    expect(sql).not.toContain("(p_now AT TIME ZONE 'UTC')::date")
    expect(sql).toContain('(p_now AT TIME ZONE v_tz)::date')
    expect(sql).toContain('v_day_start_utc := (v_today::timestamp AT TIME ZONE v_tz)')
    expect(sql).toContain('v_day_end_utc   := ((v_today + 1)::timestamp AT TIME ZONE v_tz)')
  })

  it('B4 — définit des politiques RLS (CREATE POLICY) sur les 3 tables Radar', () => {
    expect(sql).toContain('CREATE POLICY radar_signals_admin_select')
    expect(sql).toContain('CREATE POLICY radar_signals_admin_update')
    expect(sql).toContain('CREATE POLICY radar_signal_config_admin_all')
    expect(sql).toContain('CREATE POLICY radar_user_preferences_owner_all')
  })

  it('B5 — verrouille search_path et interdit à un visiteur anonyme les fonctions privilégiées', () => {
    const securityDefinerCount = (sql.match(/^\s*SECURITY DEFINER\s*$/gm) || []).length
    const searchPathCount = (sql.match(/^\s*SET search_path = public, pg_temp\s*$/gm) || []).length
    expect(securityDefinerCount).toBe(3)
    expect(searchPathCount).toBe(3)
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.radar_expire_stale_signals(timestamptz) FROM PUBLIC, anon, authenticated;'
    )
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.radar_detect_absence_non_declaree(uuid, timestamptz) FROM PUBLIC, anon, authenticated;'
    )
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.radar_run_all(timestamptz) FROM PUBLIC, anon, authenticated;'
    )
  })

  it('retire les écritures directes authenticated et conserve la lecture des 3 tables Radar', () => {
    const verrou = fs.readFileSync(VERROU_ECRITURE_PATH, 'utf8')
    for (const table of ['radar_signals', 'radar_signal_config', 'radar_user_preferences']) {
      expect(verrou).toContain(`on public.${table} from authenticated`)
      expect(verrou).toContain(`grant select on public.${table} to authenticated`)
    }
    expect(verrou).toContain('revoke insert, update, delete, truncate, references, trigger')
  })

  it('planifie le worker mais ne l’active qu’après configuration/déploiement explicites', () => {
    const sql = fs.readFileSync(PLANIFICATION_WORKER_PATH, 'utf8')
    const edge = fs.readFileSync(EDGE_CONFIG_PATH, 'utf8')
    expect(sql).toContain("'encheck-radar-notifications'")
    expect(sql).toContain("'* * * * *'")
    expect(sql).toContain("cron.alter_job(jobid, active := false)")
    expect(sql).toContain("cle='radar_notification_url'")
    expect(sql).toContain("cle='radar_notification_secret'")
    expect(edge).toContain('[functions.radar-notifications]')
    expect(edge).toContain('verify_jwt = false')
  })

  it('limite l’écriture du signal repos quotidien au service role et garde le cron inactif', () => {
    const migration = fs.readFileSync(DAILY_REST_MIGRATION_PATH, 'utf8')
    const cron = fs.readFileSync(DAILY_REST_CRON_PATH, 'utf8')
    const edge = fs.readFileSync(EDGE_CONFIG_PATH, 'utf8')
    expect(migration).toContain("coalesce(auth.role(), '') <> 'service_role'")
    expect(migration).toContain("'repos_quotidien'")
    expect(migration).toContain('Écart observé inférieur au réglage configuré')
    expect(migration).toContain('on conflict (enterprise_id,signal_code,dedupe_key) where status=\'open\'')
    expect(cron).toContain('radar_daily_rest_secret')
    expect(cron).toContain('cron.alter_job(jobid,active:=false)')
    expect(edge).toContain('[functions.radar-daily-rest]')
  })

  it('relie le plafond hebdomadaire au seuil versionné et contextualise la preuve', () => {
    const sql = fs.readFileSync(WEEKLY_PROVENANCE_PATH, 'utf8')
    expect(sql).not.toContain('v_seuil    numeric := 48')
    expect(sql).toContain("'alerte_hebdo_heures'")
    expect(sql).toContain("'alerte_hebdo_activee'")
    expect(sql).toContain('date_effet<=v_lundi')
    expect(sql).toContain("'source_status'")
    expect(sql).toContain('pas une conclusion juridique')
  })

  it('réserve les rappels retraite au worker et ne les présente pas comme un verdict légal', () => {
    const sql = fs.readFileSync(RETIREMENT_RPC_PATH, 'utf8')
    expect(sql).toContain("coalesce(auth.role(),'') <> 'service_role'")
    expect(sql).toContain("'echeance_retraite'")
    expect(sql).toContain('ni décision d’admissibilité ni calcul de pension')
  })
})
