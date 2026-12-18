// Les formulaires sont partagés entre Planning et la fiche employé.
import { X, Users, Shield, Briefcase, Coffee, Palette, Save, Building2, Clock, Calendar, AlertCircle, Zap, Trash2 } from 'lucide-react'

export function ModaleModelePlanning({ showModal, setShowModal, editingPlanning, formData, setFormData, admin, entreprises, joursSemaine, toggleJour, confirmDelete, handleSave, fiche = false }) {
  if (!showModal) return null
  return (
<div className="sk-modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="sk-modal-box" role="dialog" aria-modal="true" aria-label="Modèle de planning" onClick={(e) => e.stopPropagation()}>
            <div className="sk-modal-head">
              <div>
                <h2 className="sk-modal-title">
                  {editingPlanning ? "Modifier le modèle" : "Nouveau modèle glissable"}
                </h2>
                <span className="sk-modal-sub">
                  Modèle d&apos;horaires entreprise (work_schedules)
                </span>
              </div>
              <button
                type="button"
                className="sk-back-btn"
                aria-label="Fermer"
                onClick={() => setShowModal(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="sk-modal-body">
              {!fiche && admin?.role === "super_admin" && (
                <div>
                  <label className="sk-field-label">
                    <Building2 size={13} /> Entreprise *
                  </label>
                  <select
                    className="sk-select"
                    value={formData.enterprise_id}
                    onChange={(e) =>
                      setFormData({ ...formData, enterprise_id: e.target.value })
                    }
                  >
                    <option value="">-- Sélectionner --</option>
                    {entreprises.map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        {ent.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="sk-field-label">Nom du modèle *</label>
                <input
                  className="sk-input"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ex: Matin Officine, Garde Soir..."
                />
              </div>

              <div className="sk-row-2">
                <div>
                  <label className="sk-field-label">
                    <Clock size={13} /> Arrivée
                  </label>
                  <input
                    className="sk-input"
                    type="time"
                    value={formData.start_time}
                    onChange={(e) =>
                      setFormData({ ...formData, start_time: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="sk-field-label">
                    <Clock size={13} /> Départ
                  </label>
                  <input
                    className="sk-input"
                    type="time"
                    value={formData.end_time}
                    onChange={(e) =>
                      setFormData({ ...formData, end_time: e.target.value })
                    }
                  />
                </div>
              </div>

              <div>
                <label className="sk-field-label sk-field-label--geste">
                  <input
                    type="checkbox"
                    checked={formData.has_break}
                    onChange={(e) =>
                      setFormData({ ...formData, has_break: e.target.checked })
                    }
                  />
                  <Coffee size={14} />
                  <span>Inclure une pause déjeuner</span>
                </label>
              </div>

              {formData.has_break && (
                <div className="sk-row-2">
                  <div>
                    <label className="sk-field-label">Début pause</label>
                    <input
                      className="sk-input"
                      type="time"
                      value={formData.break_start}
                      onChange={(e) =>
                        setFormData({ ...formData, break_start: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="sk-field-label">Fin pause</label>
                    <input
                      className="sk-input"
                      type="time"
                      value={formData.break_end}
                      onChange={(e) =>
                        setFormData({ ...formData, break_end: e.target.value })
                      }
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="sk-field-label">
                  <Calendar size={13} /> Jours de travail
                </label>
                <div className="sk-days-pills">
                  {joursSemaine.map((j) => (
                    <button
                      key={j.id}
                      type="button"
                      className={`sk-day-pill ${
                        formData.work_days.includes(j.id) ? "active" : ""
                      }`}
                      onClick={() => toggleJour(j.id)}
                    >
                      {j.court}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sk-row-2">
                <div>
                  <label className="sk-field-label">
                    <AlertCircle size={13} /> Tolérance retard (min)
                  </label>
                  <input
                    className="sk-input"
                    type="number"
                    min="0"
                    max="120"
                    value={formData.late_tolerance_minutes}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        late_tolerance_minutes: e.target.value,
                      })
                    }
                  />
                </div>
                {!fiche && <div className="sk-modal-pied-ligne">
                  <label className="sk-field-label sk-field-label--geste sk-field-label--sans-marge">
                    <input
                      type="checkbox"
                      checked={formData.is_default}
                      onChange={(e) =>
                        setFormData({ ...formData, is_default: e.target.checked })
                      }
                    />
                    <Zap size={14} />
                    <span>Planning par défaut</span>
                  </label>
                </div>}
              </div>
            </div>

            <div className="sk-modal-foot">
              {editingPlanning && (
                <button
                  type="button"
                  className="sk-btn-secondary sk-btn--danger"
                  onClick={() => {
                    setShowModal(false);
                    confirmDelete(editingPlanning);
                  }}
                >
                  <Trash2 size={14} /> Supprimer
                </button>
              )}
              <button
                type="button"
                className="sk-btn-secondary"
                onClick={() => setShowModal(false)}
              >
                Annuler
              </button>
              <button type="button" className="sk-btn-publish" onClick={handleSave}>
                <Save size={14} /> {editingPlanning ? "Enregistrer" : "Créer le modèle"}
              </button>
            </div>
          </div>
        </div>
  )
}

export function ModaleHoraireCollaborateur({ showEmployeeScheduleModal, setShowEmployeeScheduleModal, editingEmployeeSchedule, cellEditContext, jourViseParLaCase, employeeScheduleForm, setEmployeeScheduleForm, filteredEmployees, filteredPlannings, formatTime, formatDuration, joursSemaine, toggleCustomJour, ENCHECK_COLOR_PALETTE, TEINTE_PAR_DEFAUT, handleRetirerTeinteDeLaCase, handleSaveEmployeeSchedule, fiche = false, ouvrirModele, brouillon = false, casePartagee = false, motifCase = '', setMotifCase, ecritureCaseEnCours = false }) {
  if (!showEmployeeScheduleModal) return null
  return (
<div
          className="sk-modal-backdrop"
          onClick={() => setShowEmployeeScheduleModal(false)}
        >
          <div className="sk-modal-box sk-modal-box--defilable" role="dialog" aria-modal="true" aria-label="Ajuster le planning du collaborateur" onClick={(e) => e.stopPropagation()}>
            <div className="sk-modal-head">
              <div>
                <h2 className="sk-modal-title">
                  {editingEmployeeSchedule
                    ? "Ajuster le planning du collaborateur"
                    : "Attribuer un planning"}
                </h2>
                <span className="sk-modal-sub">
                  {cellEditContext?.dateStr
                    ? `Une seule case — cette fenêtre ne change que le ${jourViseParLaCase(
                        cellEditContext.dateStr
                      )}`
                    : "Configuration individuelle En-Check"}
                </span>
              </div>
              <button
                type="button"
                className="sk-back-btn"
                aria-label="Fermer"
                onClick={() => setShowEmployeeScheduleModal(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="sk-modal-body">
              {fiche && <p className="sk-modal-note">{brouillon ? 'Le choix sera appliqué après l’enregistrement de la personne.' : 'Cette modification concerne l’horaire habituel et peut modifier le calcul des périodes passées ; aucun historique fiable n’est garanti.'}</p>}
              <div>
                <label className="sk-field-label">
                  <Users size={13} /> Collaborateur *
                </label>
                <select
                  className="sk-select"
                  disabled={fiche || casePartagee}
                  value={employeeScheduleForm.employee_id}
                  onChange={(e) =>
                    setEmployeeScheduleForm({
                      ...employeeScheduleForm,
                      employee_id: e.target.value,
                    })
                  }
                >
                  <option value="">-- Sélectionner --</option>
                  {filteredEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.first_name} {emp.last_name} ({emp.matricule})
                    </option>
                  ))}
                </select>
              </div>

              {fiche ? <div>
                <label htmlFor="fiche-mode-horaire" className="sk-field-label">Définir les horaires *</label>
                <select id="fiche-mode-horaire" className="sk-select" value={employeeScheduleForm.mode || ''} onChange={e => setEmployeeScheduleForm({ ...employeeScheduleForm, mode: e.target.value, use_custom_hours: e.target.value === 'personnel' })}>
                  <option value="">Choisir</option><option value="general">Planning général de l’entreprise</option><option value="modele">Modèle de planning</option><option value="personnel">Horaires personnalisés</option>
                </select>
                {employeeScheduleForm.mode === 'general' && <p className="sk-modal-note">Le modèle général actuel sera attribué. Si le modèle général change, vérifiez cette attribution.</p>}
              </div> : <div>
                <label className="sk-field-label sk-field-label--geste">
                  <input type="checkbox" checked={employeeScheduleForm.use_custom_hours} onChange={e => setEmployeeScheduleForm({ ...employeeScheduleForm, use_custom_hours: e.target.checked })} />
                  <Shield size={14} /><span>Horaires sur-mesure (personnalisés)</span>
                </label>
              </div>}

              {(!fiche || employeeScheduleForm.mode === "modele" || employeeScheduleForm.mode === "personnel") && (!employeeScheduleForm.use_custom_hours ? (
                <div>
                  <label className="sk-field-label">
                    <Briefcase size={13} /> Modèle de planning *
                  </label>
                  <select
                    className="sk-select"
                    value={employeeScheduleForm.schedule_id}
                    onChange={(e) =>
                      setEmployeeScheduleForm({
                        ...employeeScheduleForm,
                        schedule_id: e.target.value,
                      })
                    }
                  >
                    <option value="">-- Sélectionner --</option>
                    {filteredPlannings.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} • {formatTime(p.start_time)}-{formatTime(p.end_time)} (
                        {formatDuration(p)})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div className="sk-row-2">
                    <div>
                      <label className="sk-field-label">Arrivée</label>
                      <input
                        className="sk-input"
                        type="time"
                        value={employeeScheduleForm.custom_start_time}
                        onChange={(e) =>
                          setEmployeeScheduleForm({
                            ...employeeScheduleForm,
                            custom_start_time: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="sk-field-label">Départ</label>
                      <input
                        className="sk-input"
                        type="time"
                        value={employeeScheduleForm.custom_end_time}
                        onChange={(e) =>
                          setEmployeeScheduleForm({
                            ...employeeScheduleForm,
                            custom_end_time: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <label className="sk-field-label sk-field-label--geste">
                      <input
                        type="checkbox"
                        checked={employeeScheduleForm.custom_has_break}
                        onChange={(e) =>
                          setEmployeeScheduleForm({
                            ...employeeScheduleForm,
                            custom_has_break: e.target.checked,
                          })
                        }
                      />
                      <Coffee size={14} />
                      <span>Inclure une pause</span>
                    </label>
                  </div>

                  {employeeScheduleForm.custom_has_break && (
                    <div className="sk-row-2">
                      <div>
                        <label className="sk-field-label">Début pause</label>
                        <input
                          className="sk-input"
                          type="time"
                          value={employeeScheduleForm.custom_break_start}
                          onChange={(e) =>
                            setEmployeeScheduleForm({
                              ...employeeScheduleForm,
                              custom_break_start: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className="sk-field-label">Fin pause</label>
                        <input
                          className="sk-input"
                          type="time"
                          value={employeeScheduleForm.custom_break_end}
                          onChange={(e) =>
                            setEmployeeScheduleForm({
                              ...employeeScheduleForm,
                              custom_break_end: e.target.value,
                            })
                          }
                        />
                      </div>
                    </div>
                  )}

                  {!casePartagee && <div>
                    <label className="sk-field-label">Jours travaillés</label>
                    <div className="sk-days-pills">
                      {joursSemaine.map((j) => (
                        <button
                          key={j.id}
                          type="button"
                          className={`sk-day-pill ${
                            employeeScheduleForm.custom_work_days.includes(j.id)
                              ? "active"
                              : ""
                          }`}
                          onClick={() => toggleCustomJour(j.id)}
                        >
                          {j.court}
                        </button>
                      ))}
                    </div>
                  </div>}
                </>
              ))}
              {fiche && ouvrirModele && <button type="button" className="sk-btn-secondary" onClick={ouvrirModele}>Créer un modèle</button>}

              {casePartagee && <label className="sk-field-label">Motif de correction (obligatoire pour aujourd’hui ou une date passée)
                <textarea value={motifCase} maxLength={500} onChange={e => setMotifCase(e.target.value)} />
                <span>Les pointages, pauses et paies déjà établis ne sont pas recalculés automatiquement.</span>
              </label>}

              {/* Personnalisation de la couleur — la portée se dit dans le titre
                  du champ, pas dans une note qu'on ne lit pas */}
              <div>
                <label className="sk-field-label">
                  <Palette size={13} />{" "}
                  {cellEditContext?.dateStr
                    ? `Couleur du ${jourViseParLaCase(cellEditContext.dateStr)}`
                    : "Couleur de l'horaire"}
                </label>
                <p className="sk-modal-note">
                  {cellEditContext?.dateStr
                    ? "Une seule case : les six autres gardent leur teinte, et les jours sans couleur restent sur celle de l'horaire."
                    : "Toute la ligne, pour les jours qui n'ont pas encore choisi leur teinte. Une case qui a la sienne la garde."}
                </p>
                <div className="sk-color-swatches">
                  {ENCHECK_COLOR_PALETTE.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`sk-color-swatch ${
                        employeeScheduleForm.custom_color === c.value ? "active" : ""
                      }`}
                      style={{ "--pastille": c.value }}
                      title={c.label}
                      onClick={() =>
                        setEmployeeScheduleForm({
                          ...employeeScheduleForm,
                          custom_color: c.value,
                        })
                      }
                    />
                  ))}
                  <input
                    type="color"
                    className="sk-color-input"
                    value={employeeScheduleForm.custom_color || TEINTE_PAR_DEFAUT}
                    onChange={(e) =>
                      setEmployeeScheduleForm({
                        ...employeeScheduleForm,
                        custom_color: e.target.value,
                      })
                    }
                    title="Couleur libre"
                  />
                </div>
                {cellEditContext?.dateStr && (
                  // Une teinte par case veut dire aussi que la case peut la
                  // rendre : sans ce geste, un clic de trop reste peint pour
                  // toujours et la personne n'ose plus essayer.
                  <button
                    type="button"
                    className="sk-btn-secondary"
                    onClick={casePartagee ? () => setEmployeeScheduleForm({ ...employeeScheduleForm, custom_color:null }) : handleRetirerTeinteDeLaCase}
                  >
                    Reprendre la teinte de l'horaire
                  </button>
                )}
              </div>
            </div>

            <div className="sk-modal-foot">
              <button
                type="button"
                className="sk-btn-secondary"
                onClick={() => setShowEmployeeScheduleModal(false)}
              >
                Annuler
              </button>
              <button
                type="button"
                className="sk-btn-publish"
                disabled={ecritureCaseEnCours}
                onClick={handleSaveEmployeeSchedule}
              >
                <Save size={14} /> Enregistrer
              </button>
            </div>
          </div>
        </div>
  )
}
