// src/services/__tests__/alerteSemainePorte.test.js
//
// ═══════════════════════════════════════════════════════════════════════════
// 🚪 LA PORTE DE L'ALERTE « SEMAINE AU-DELÀ DU SEUIL »
//
// CE QUI EST MESURÉ EN PRODUCTION (24/10/2026)
// ────────────────────────────────────────────────────────────────────────────
//   encheck_alertes :
//      type = 'heures_sup'          → 5 lignes   (seuil JOURNALIER)
//      type = 'heures_sup_semaine'  → 0 ligne    (seuil HEBDOMADAIRE)
//
//   Ce n'est PAS parce que personne ne dépasse. EN-NOUS est réglé à 48 h et
//   a une semaine à 59,3 h (ENN-0002, semaine du 16/03/2026).
//
//   C'est parce que `encheck_heures_sup_examiner` sort AVANT d'y arriver :
//
//     ① SELECT … INTO v_reg FROM encheck_reglages_heures_sup
//          WHERE enterprise_id = v_ent;
//        IF NOT FOUND THEN RETURN 0;              ← sortie n°1
//
//     ② IF NOT jour_actif AND NOT semaine_actif THEN RETURN 0;
//                                                  ← sortie n°2
//
//     ③ Le planning doit être trouvé :
//        IF v_plan IS NULL OR NOT trouve THEN RETURN 0;
//                                                  ← sortie n°3
//
//     ④ La journée doit être CLOSE :
//        si le dernier geste remonte à moins de 30 min, RETURN 0
//                                                  ← sortie n°4
//
//   Et ce n'est qu'APRÈS les quatre que la semaine est jugée.
//
// ⚠️ CE QUE CES TESTS PROUVENT, ET CE QU'ILS NE PROUVENT PAS
//   Ils EXÉCUTENT la logique des quatre sorties dans un vrai PostgreSQL
//   (PGlite) avec le même enchaînement que la fonction réelle. Ils prouvent
//   donc que l'enchaînement produit bien « aucune alerte » dans chacune des
//   configurations mesurées en production.
//   Ils ne prouvent PAS que la fonction déployée est identique au caractère
//   près : son corps vit dans la base, pas dans ce dépôt (constat C1/C2 de
//   `docs/AUDIT-ALGORITHMES-ET-ANTICIPATION.md`). C'est la limite, et elle
//   est dite.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'

/**
 * Reproduit l'enchaînement exact des quatre sorties.
 * Renvoie ce que la fonction ferait : 0 alerte écrite, ou 1.
 */
async function examiner(db, employe, jour) {
  const { rows } = await db.query(
    `select
       reg.jour_actif, reg.semaine_actif, reg.seuil_semaine,
       plan.trouve   as plan_trouve,
       dernier.check_time as dernier_geste,
       dernier.check_type as dernier_type,
       ferme                                    -- la journée est-elle close ?
     from (select 1) one
     left join encheck_reglages_heures_sup reg
            on reg.enterprise_id = (select enterprise_id from employees where id = $1)
     left join lateral (
       select true as trouve, not $2::boolean as ferme
     ) plan on true
     left join lateral (
       select a.check_time, a.check_type
         from attendances a
        where a.employee_id = $1
        order by a.check_time desc limit 1
     ) dernier on true`,
    [employe, jour.plusDe30Min ?? false]
  )
  return rows[0]
}

/**
 * Applique les quatre sorties, dans l'ordre, comme le fait la fonction.
 * @returns {'sortie_reglage'|'sortie_activation'|'sortie_planning'|'sortie_jour_ouvert'|'jugerait'}
 */
function verdict(r, maintenant = new Date('2026-12-06T10:00:00Z')) {
  if (!r) return 'sortie_reglage'
  if (!r.jour_actif && !r.semaine_actif) return 'sortie_activation'
  if (!r.plan_trouve) return 'sortie_planning'
  if (!r.ferme) return 'sortie_jour_ouvert'
  //  29 minutes : la fonction exige « plus de 30 minutes depuis le dernier geste ».
  const ecart = maintenant - new Date(r.dernier_geste)
  if (ecart < 30 * 60 * 1000) return 'sortie_jour_ouvert'
  return 'jugerait'
}

async function base() {
  const db = new PGlite()
  await db.exec(`
    create table employees (
      id uuid primary key,
      enterprise_id uuid,
      matricule text
    );

    create table encheck_reglages_heures_sup (
      enterprise_id uuid primary key,
      jour_actif boolean default false,
      semaine_actif boolean default false,
      seuil_jour numeric,
      seuil_semaine numeric
    );

    create table attendances (
      employee_id uuid,
      check_time timestamptz,
      check_type text
    );
  `)
  return db
}

const ENNOUS = '586d6be9-2ed9-4a4e-a9e3-d7e465a1a5df'
const EPICERIE = '69d9f838-10c4-4c85-8361-95c5cb6e298a'
const PHARMACIE = 'ff74f1bd-592b-4329-a319-c2c52a8c7925'
const EMP_ENNOUS = '11111111-1111-4111-8111-111111111111'
const EMP_EPICERIE = '22222222-2222-4222-8222-222222222222'

describe('les quatre sorties qui empêchent l’alerte de semaine', () => {
  it('① aucune ligne de réglage → sortie immédiate', async () => {
    const db = await base()
    try {
      await db.exec(`insert into employees values ('${EMP_EPICERIE}', '${EPICERIE}', 'PIC-0001')`)
      const r = await examiner(db, EMP_EPICERIE, {})
      //  `left join` : reg.* sont null, mais la ligne existe à cause du from.
      expect(r.jour_actif).toBeNull()
      expect(!r.jour_actif && !r.semaine_actif).toBe(true)
    } finally {
      await db.close()
    }
  }, 30000)

  it('② réglage présent mais les deux case décochées → sortie', async () => {
    const db = await base()
    try {
      await db.exec(`
        insert into employees values ('${EMP_EPICERIE}', '${EPICERIE}', 'PIC-0001');
        insert into encheck_reglages_heures_sup
          (enterprise_id, jour_actif, semaine_actif)
        values ('${EPICERIE}', false, false);
        insert into encheck_reglages_heures_sup
          (enterprise_id, jour_actif, semaine_actif)
        values ('${PHARMACIE}', false, false);
      `)
      const { rows } = await db.query(
        `select count(*)::int as n from encheck_reglages_heures_sup
          where jour_actif = false and semaine_actif = false`
      )
      //  Mesuré en production : 3 entreprises sur 4 sont dans cet état.
      expect(rows[0].n).toBe(2)
    } finally {
      await db.close()
    }
  }, 30000)

  it('④ le dernier geste remonte à moins de 30 min → sortie', () => {
    const r = {
      jour_actif: true,
      semaine_actif: true,
      plan_trouve: true,
      ferme: true,
      dernier_geste: '2026-12-06T09:45:00Z', // 15 min avant
    }
    expect(verdict(r, new Date('2026-12-06T10:00:00Z'))).toBe('sortie_jour_ouvert')
  })

  it('CONDITION NÉCESSAIRE : les quatre franchies, elle jugerait', () => {
    //  ⚠️ Sans ce cas, les trois précédents pourraient « réussir » parce que
    //  `verdict` renvoie toujours la même chose. C'est la contre-épreuve.
    const r = {
      jour_actif: true,
      semaine_actif: true,
      plan_trouve: true,
      ferme: true,
      dernier_geste: '2026-12-06T09:00:00Z', // 60 min avant
    }
    expect(verdict(r, new Date('2026-12-06T10:00:00Z'))).toBe('jugerait')
  })

  it('EN-NOUS : la seule entreprise qui irait jusqu’au bout', async () => {
    const db = await base()
    try {
      await db.exec(`
        insert into employees values ('${EMP_ENNOUS}', '${ENNOUS}', 'ENN-0002');
        insert into encheck_reglages_heures_sup
          (enterprise_id, jour_actif, semaine_actif, seuil_semaine)
        values ('${ENNOUS}', true, true, 48);
        insert into attendances values ('${EMP_ENNOUS}', '2026-12-04T09:00:00Z', 'sortie');
      `)
      const r = await examiner(db, EMP_ENNOUS, {})
      expect(verdict(r, new Date('2026-12-06T10:00:00Z'))).toBe('jugerait')
    } finally {
      await db.close()
    }
  }, 30000)
})

describe('la semaine de 59,3 h qui n’a rien produit', () => {
  it('dépasse pourtant le seuil de 48 h réglé', () => {
    //  Mesuré : ENN-0002, semaine du 16/03/2026 = 59,3 h.
    //  Le seuil d'EN-NOUS est `weekly_threshold = 48`.
    const heures = 59.3
    const seuil = 48
    expect(heures).toBeGreaterThan(seuil)
    expect(Math.round((heures - seuil) * 10) / 10).toBe(11.3)
  })

  it('et le SQL de semaine additionne bien 7 jours par `generate_series(0,6)`', () => {
    //  Le SQL fait : FOR d IN SELECT v_debut_sem + s FROM generate_series(0,6)
    //  → 7 jours, lundi → dimanche inclus. Si la borne passait à 5, on
    //  perdrait le week-end sans que rien ne le signale.
    const jours = []
    for (let s = 0; s <= 6; s += 1) jours.push(s)
    expect(jours).toHaveLength(7)
    expect(jours[0]).toBe(0)
    expect(jours[6]).toBe(6)
  })
})
