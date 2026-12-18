import { describe, expect, it, vi } from 'vitest'
import { datesPlanning, enregistrerCasesPlanning, lireCasesPlanning, preparerCasePlanning } from '../planningCases'

const horaire = (jour, extra = {}) => ({ jour, actif: true, debut: '08:00', fin: '17:00', pause: true, pauseDebut: '12:00', pauseFin: '13:00', repriseGeneral: false, revision: null, ...extra })
describe('édition groupée des cases du Planning', () => {
  it('construit une semaine du lundi au dimanche et les mois réels', () => {
    expect(datesPlanning('2028-02-29','semaine')).toEqual(['2028-02-28','2028-02-29','2028-03-01','2028-03-02','2028-03-03','2028-03-04','2028-03-05'])
    expect(datesPlanning('2028-02-29','mois')).toHaveLength(29)
    expect(datesPlanning('2027-02-01','mois')).toHaveLength(28)
    expect(() => datesPlanning('2027-02-29','mois')).toThrow()
  })
  it('valide les services et pauses de nuit sans inventer de jours', () => {
    const nuit = horaire('2028-02-29',{ debut:'22:00', fin:'06:00', pauseDebut:'23:30', pauseFin:'00:30' })
    expect(preparerCasePlanning(nuit)).toEqual(nuit)
    expect(() => preparerCasePlanning({ ...nuit, pauseDebut:'06:30', pauseFin:'07:00' })).toThrow(/pause/)
    expect(preparerCasePlanning(horaire('2028-03-01',{ actif:false, pause:false }))).toMatchObject({ debut:null, fin:null, pause:false })
  })
  it('transmet tout le lot une seule fois avec les révisions', async () => {
    const client = { rpc: vi.fn().mockResolvedValue({ data:2, error:null }) }
    const jours = [horaire('2028-02-28'),horaire('2028-02-29',{ debut:'09:00', revision:'9007199254740999' })]
    await expect(enregistrerCasesPlanning(client,{ enterpriseId:'ent',employeeId:'emp',jours })).resolves.toBe(2)
    expect(client.rpc).toHaveBeenCalledOnce()
    expect(client.rpc).toHaveBeenCalledWith('encheck_planning_cases_ecrire',{ p_enterprise:'ent',p_employee:'emp',p_jours:jours,p_motif:null })
    await expect(enregistrerCasesPlanning(client,{ enterpriseId:'ent',employeeId:'emp',jours:[jours[0],jours[0]] })).rejects.toThrow(/répété/)
  })
  it('distingue un retour au général d’un repos et le réserve aux employés', async () => {
    const general = horaire('2028-02-28',{ actif:false, debut:null, fin:null, pause:false, pauseDebut:null, pauseFin:null, repriseGeneral:true })
    expect(preparerCasePlanning(general)).toEqual(general)
    expect(() => preparerCasePlanning({ ...general, actif:true })).toThrow(/Retour général/)
    const client = { rpc: vi.fn().mockResolvedValue({ data:1, error:null }) }
    await expect(enregistrerCasesPlanning(client,{ enterpriseId:'ent', employeeId:null, jours:[general] })).rejects.toThrow(/réservé/)
    expect(client.rpc).not.toHaveBeenCalled()
    await expect(enregistrerCasesPlanning(client,{ enterpriseId:'ent', employeeId:'emp', jours:[general] })).resolves.toBe(1)
  })
  it('contrôle identité, portée et doublons à la lecture et refuse les erreurs', async () => {
    const ligne = { ...horaire('2028-02-28',{ revision:'1' }), employee_id:'emp' }
    const client = { rpc: vi.fn().mockResolvedValue({ data:{ enterprise_id:'ent',date_minimale:'2028-01-01',lignes:[ligne] },error:null }) }
    const options = { enterpriseId:'ent',employeeIds:['emp'],debut:'2028-02-28',fin:'2028-02-29' }
    await expect(lireCasesPlanning(client,options)).resolves.toEqual([ligne])
    client.rpc.mockResolvedValue({ data:{ enterprise_id:'autre',date_minimale:'2028-01-01',lignes:[ligne] },error:null })
    await expect(lireCasesPlanning(client,options)).rejects.toThrow(/indisponible/)
    client.rpc.mockResolvedValue({ data:{ enterprise_id:'ent',date_minimale:'2028-01-01',lignes:[ligne,ligne] },error:null })
    await expect(lireCasesPlanning(client,options)).rejects.toThrow(/indisponible/)
    client.rpc.mockResolvedValue({ data:null,error:{ message:'refus' } })
    await expect(lireCasesPlanning(client,options)).rejects.toThrow(/indisponible/)
  })
})
