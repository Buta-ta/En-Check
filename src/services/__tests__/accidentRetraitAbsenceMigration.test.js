import { describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const sql = readFileSync('supabase/migrations/20261228160000_accident_retrait_absence_salarie.sql', 'utf8')
const ent = '00000000-0000-0000-0000-000000000001'
const emp = '00000000-0000-0000-0000-000000000002'
const admin = '00000000-0000-0000-0000-000000000003'
const accident = '00000000-0000-0000-0000-000000000004'

describe('Retrait accident et arrêt', () => {
  it('crée accident et arrêt ensemble, conserve l’arrêt lors du retrait et ne lit que ses absences', async () => {
    const db = new PGlite()
    try {
      await db.exec(`
        create role anon; create role authenticated;
        create table employees(id uuid primary key, enterprise_id uuid, is_active boolean);
        create table work_accidents(id uuid primary key, employee_id uuid,enterprise_id uuid,survenu_le timestamptz,informe_le timestamptz,nature text,circonstances text,gravite text,arret_jours int,temoins text,statut text,created_by uuid,unique(id,employee_id,enterprise_id));
        create table absences(id uuid primary key,employee_id uuid,enterprise_id uuid,start_date date,end_date date,reason varchar,status varchar);
        create function current_admin_id() returns uuid language sql as $$select '${admin}'::uuid$$;
        create function encheck_admin_channel_allowed() returns boolean language sql as $$select true$$;
        create function encheck_mfa_access_allowed() returns boolean language sql as $$select true$$;
        create function admin_has_access_to_enterprise(uuid) returns boolean language sql as $$select true$$;
        create function encheck_custom_row_allowed(text,text,jsonb) returns boolean language sql as $$select true$$;
        create function get_current_employee() returns table(employee_id uuid,enterprise_id uuid) language sql as $$select '${emp}'::uuid,'${ent}'::uuid$$;
        create function encheck_creer_absence_accident(a uuid,d date,f date,m text,s text,n text,u text,b boolean) returns uuid language plpgsql as $$begin insert into absences values ('00000000-0000-0000-0000-000000000005','${emp}','${ent}',d,f,m,s); return '00000000-0000-0000-0000-000000000005'; end$$;
        insert into employees values ('${emp}','${ent}',true);
        grant select,insert on work_accidents,absences to authenticated;
        grant select on employees to authenticated;
      `)
      await db.exec(sql)
      await db.query(`select encheck_enregistrer_accident_avec_arret($1::jsonb,'2026-12-01','2026-12-03')`, [JSON.stringify({id: accident, employee_id:emp,enterprise_id:ent,survenu_le:'2026-12-01T10:00:00Z',gravite:'avec_arret'})])
      await db.exec('set role authenticated')
      await db.query(`insert into encheck_accidents_retires(accident_id,employee_id,enterprise_id,retire_par,motif) values ($1,$2,$3,$4,'Doublon')`, [accident,emp,ent,admin])
      await expect(db.query(`update encheck_accidents_retires set motif='modifié'`)).rejects.toThrow()
      const { rows } = await db.query('select * from encheck_mes_absences()')
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ reason:'maladie',status:'approuve' })
      expect((await db.query('select count(*)::int n from work_accidents')).rows[0].n).toBe(1)
      await expect(db.query(`select encheck_enregistrer_accident_avec_arret($1::jsonb,'2026-12-01','2026-12-03')`, [JSON.stringify({id: accident, employee_id:emp,enterprise_id:ent,survenu_le:'2026-12-01T10:00:00Z',gravite:'avec_arret'})])).rejects.toThrow()
      expect((await db.query('select count(*)::int n from absences')).rows[0].n).toBe(1)
      const another = '00000000-0000-0000-0000-000000000006'
      await expect(db.query(`select encheck_enregistrer_accident_avec_arret($1::jsonb,'2026-12-04','2026-12-05')`, [JSON.stringify({id: another, employee_id:emp,enterprise_id:ent,survenu_le:'2026-12-04T10:00:00Z',gravite:'avec_arret'})])).rejects.toThrow()
      expect((await db.query('select count(*)::int n from work_accidents')).rows[0].n).toBe(1)
    } finally { await db.close() }
  })
})
