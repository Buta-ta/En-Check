import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ClipboardList, Clock, Calendar, CheckCircle2, Play, Pause, RotateCcw,
  MessageSquare, AlertTriangle, Camera, FileText, Users, User, RefreshCw,
  Eye, Paperclip, Image as ImageIcon, X, Download,
} from 'lucide-react'
import toast from 'react-hot-toast'
import EmployeeLayout from '../../components/EmployeeLayout'
import EmployeeAuthService from '../../services/employeeAuthService'
import StorageDocumentLink from '../../components/StorageDocumentLink'
import {
  getEmployeeTasks, markTaskAsSeen, startTask, pauseTask, resumeTask,
  completeTask, addTaskAttachment, uploadTaskAttachmentFile, formatDuration,
  getDeadlineStatus, getPriorityLabel, getStatusLabel,
} from '../../services/taskService'
import './EmployeeTasks.css'

function SelectedFileChip({ icon, name, onRemove }) {
  return <div className="et-fichier-selectionne">{icon}<span>{name}</span><button type="button" onClick={onRemove} aria-label={`Retirer ${name}`}><X size={15} /></button></div>
}

function CompleteTaskModal({ onClose, task, onConfirm, loading }) {
  const [comment, setComment] = useState('')
  const [documentFile, setDocumentFile] = useState(null)
  const [imageFile, setImageFile] = useState(null)
  const [cameraFile, setCameraFile] = useState(null)
  const documentInputRef = useRef(null)
  const imageInputRef = useRef(null)
  const cameraInputRef = useRef(null)
  const commentRef = useRef(null)

  useEffect(() => {
    const precedent = document.activeElement
    commentRef.current?.focus()
    return () => { if (precedent && typeof precedent.focus === 'function') precedent.focus() }
  }, [])
  useEffect(() => {
    if (loading) return undefined
    const echap = (event) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'Tab') {
        const elements = [...document.querySelectorAll('.et-modale button:not(:disabled), .et-modale textarea:not(:disabled)')]
        if (!elements.length) return
        if (event.shiftKey && document.activeElement === elements[0]) { event.preventDefault(); elements[elements.length - 1].focus() }
        else if (!event.shiftKey && document.activeElement === elements[elements.length - 1]) { event.preventDefault(); elements[0].focus() }
      }
    }
    document.addEventListener('keydown', echap)
    return () => document.removeEventListener('keydown', echap)
  }, [loading, onClose])

  if (!task) return null
  const handleSubmit = (event) => {
    event.preventDefault()
    if (!loading) onConfirm({ comment: comment.trim() || null, documentFile, imageFile, cameraFile })
  }

  return (
    <div className="et-voile" onClick={() => { if (!loading) onClose() }}>
      <section className="et-modale" role="dialog" aria-modal="true" aria-labelledby="et-modale-titre" onClick={(event) => event.stopPropagation()}>
        <header className="et-modale-entete"><h2 id="et-modale-titre">Terminer la tâche</h2><button type="button" className="et-fermer" onClick={onClose} disabled={loading} aria-label="Fermer"><X size={18} /></button></header>
        <form onSubmit={handleSubmit} className="et-modale-corps">
          <div className="et-resume"><strong>{task.title}</strong><p>{task.requires_comment ? 'Un commentaire est requis pour cette tâche.' : 'Vous pouvez ajouter un commentaire optionnel.'}</p>{task.requires_proof && <p><strong>Une preuve est requise avant la validation.</strong></p>}</div>
          <label className="et-champ"><span>Commentaire {task.requires_comment ? '*' : '(optionnel)'}</span><textarea ref={commentRef} value={comment} onChange={(event) => setComment(event.target.value)} rows={5} placeholder="Décrivez le travail effectué…" /></label>
          {(task.allow_document || task.allow_image || task.allow_camera_photo) && <div className="et-preuves"><h3>Preuves / pièces jointes</h3><div className="et-uploads">
            {task.allow_document && <><button type="button" className="et-bouton" onClick={() => documentInputRef.current?.click()} disabled={loading}><FileText size={15} /> Document</button><input ref={documentInputRef} aria-label="Choisir un document" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv" hidden onChange={(event) => setDocumentFile(event.target.files?.[0] || null)} /></>}
            {task.allow_image && <><button type="button" className="et-bouton" onClick={() => imageInputRef.current?.click()} disabled={loading}><ImageIcon size={15} /> Image</button><input ref={imageInputRef} aria-label="Choisir une image" type="file" accept="image/*" hidden onChange={(event) => setImageFile(event.target.files?.[0] || null)} /></>}
            {task.allow_camera_photo && <><button type="button" className="et-bouton" onClick={() => cameraInputRef.current?.click()} disabled={loading}><Camera size={15} /> Caméra</button><input ref={cameraInputRef} aria-label="Prendre une photo" type="file" accept="image/*" capture="environment" hidden onChange={(event) => setCameraFile(event.target.files?.[0] || null)} /></>}
          </div><div className="et-fichiers">
            {documentFile && <SelectedFileChip icon={<FileText size={15} />} name={documentFile.name} onRemove={() => { setDocumentFile(null); documentInputRef.current.value = '' }} />}
            {imageFile && <SelectedFileChip icon={<ImageIcon size={15} />} name={imageFile.name} onRemove={() => { setImageFile(null); imageInputRef.current.value = '' }} />}
            {cameraFile && <SelectedFileChip icon={<Camera size={15} />} name={cameraFile.name} onRemove={() => { setCameraFile(null); cameraInputRef.current.value = '' }} />}
          </div></div>}
          <div className="et-modale-actions"><button type="button" className="et-bouton" onClick={onClose} disabled={loading}>Annuler</button><button type="submit" className="et-bouton et-bouton--principal" disabled={loading}><CheckCircle2 size={16} /> {loading ? 'Enregistrement…' : 'Marquer terminée'}</button></div>
        </form>
      </section>
    </div>
  )
}

export default function EmployeeTasks() {
  const [employee, setEmployee] = useState(null)
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [initialLoading, setInitialLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)

  const [statusFilter, setStatusFilter] = useState('')
  const [selectedTask, setSelectedTask] = useState(null)
  const [showCompleteModal, setShowCompleteModal] = useState(false)

  const loadTasks = useCallback(async (employeeId) => {
    if (!employeeId) return

    setLoading(true)
    setLoadError(false)
    try {
      const { data, error } = await getEmployeeTasks(employeeId, {
        includeTeamTasks: true,
        limit: 100,
      })

      if (error) throw error
      setTasks(data || [])
    } catch (error) {
      console.error(error)
      setLoadError(true)
      toast.error('Impossible de charger vos tâches')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const initPage = async () => {
      const emp = EmployeeAuthService.getEmployee()
      if (!emp) return

      setEmployee(emp)
      await loadTasks(emp.id)
      setInitialLoading(false)
    }

    initPage()
  }, [loadTasks])

  const [, setTicker] = useState(0)

  useEffect(() => {
    const interval = setInterval(() => {
      setTicker(prev => prev + 1)
    }, 1000)

    return () => clearInterval(interval)
  }, [])

  const filteredTasks = useMemo(() => {
    return tasks.filter(task => {
      if (!statusFilter) return true
      return task.status === statusFilter
    })
  }, [tasks, statusFilter])

  const handleSeen = async (task) => {
    setActionLoading(true)
    try {
      const { error } = await markTaskAsSeen(task.id, employee.id)
      if (error) throw error
      await loadTasks(employee.id)
    } catch (error) {
      console.error(error)
      toast.error(error.message || 'Impossible de marquer la tâche comme vue')
    } finally {
      setActionLoading(false)
    }
  }

  const handleStart = async (task) => {
    setActionLoading(true)
    try {
      if (!task.seen_at) {
        const { error: seenError } = await markTaskAsSeen(task.id, employee.id)
        if (seenError) throw seenError
      }

      const { error } = await startTask(task.id, employee.id)
      if (error) throw error

      toast.success('Tâche démarrée')
      await loadTasks(employee.id)
    } catch (error) {
      console.error(error)
      toast.error(error.message || 'Impossible de démarrer')
    } finally {
      setActionLoading(false)
    }
  }

  const handlePause = async (task) => {
    setActionLoading(true)
    try {
      const { error } = await pauseTask(task.id, employee.id)
      if (error) throw error

      toast.success('Tâche mise en pause')
      await loadTasks(employee.id)
    } catch (error) {
      console.error(error)
      toast.error(error.message || 'Impossible de mettre en pause')
    } finally {
      setActionLoading(false)
    }
  }

  const handleResume = async (task) => {
    setActionLoading(true)
    try {
      const { error } = await resumeTask(task.id, employee.id)
      if (error) throw error

      toast.success('Tâche reprise')
      await loadTasks(employee.id)
    } catch (error) {
      console.error(error)
      toast.error(error.message || 'Impossible de reprendre')
    } finally {
      setActionLoading(false)
    }
  }

  const handleComplete = async (payload) => {
    if (!selectedTask) return

    setActionLoading(true)
    try {
      const filesToUpload = [
        payload.documentFile ? { file: payload.documentFile, mode: 'document' } : null,
        payload.imageFile ? { file: payload.imageFile, mode: 'image' } : null,
        payload.cameraFile ? { file: payload.cameraFile, mode: 'camera' } : null,
      ].filter(Boolean)

      for (const item of filesToUpload) {
        const { data: uploaded, error: uploadError } = await uploadTaskAttachmentFile(
          item.file,
          selectedTask.id,
          employee.id,
          item.mode
        )

        if (uploadError) throw uploadError

        const { error: attachError } = await addTaskAttachment(
          selectedTask.id,
          employee.id,
          uploaded
        )

        if (attachError) throw attachError
      }

      const { error } = await completeTask(selectedTask.id, employee.id, {
        comment: payload.comment,
      })
      if (error) throw error

      toast.success('Tâche terminée')
      setShowCompleteModal(false)
      setSelectedTask(null)
      await loadTasks(employee.id)
    } catch (error) {
      console.error(error)
      toast.error(error.message || 'Impossible de terminer la tâche')
    } finally {
      setActionLoading(false)
    }
  }

  const getLiveElapsed = (task) => {
    if (task.status !== 'in_progress' || !task.started_at) {
      return formatDuration(task.actual_duration_seconds || 0)
    }

    const startedAt = new Date(task.started_at).getTime()
    const now = Date.now()
    const elapsed = Math.floor((now - startedAt) / 1000)
    const total = (task.actual_duration_seconds || 0) + elapsed
    return formatDuration(total)
  }

  if (!employee) return <EmployeeLayout tableau><div className="et-chargement" role="status">Chargement de vos tâches…</div></EmployeeLayout>

  return (
    <EmployeeLayout tableau employeeTableau={employee}>
      <div className="et-page">
        <header className="et-entete"><div className="et-entete-papier"><div><p className="et-surtitre">Espace employé</p><h1>Mes tâches</h1></div><div className="et-entete-actions">{!loading && !loadError && <span>{filteredTasks.length} tâche{filteredTasks.length > 1 ? 's' : ''}</span>}<button type="button" className="et-bouton" onClick={() => loadTasks(employee?.id)} disabled={loading || actionLoading}><RefreshCw size={16} /> Rafraîchir</button></div></div></header>
        <div className="et-filtres"><label htmlFor="et-filtre">Filtrer par statut</label><select id="et-filtre" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="">Tous les statuts</option><option value="assigned">Assignée</option><option value="seen">Vue</option><option value="in_progress">En cours</option><option value="paused">En pause</option><option value="completed">Terminée</option><option value="validated">Validée</option><option value="rejected">Rejetée</option><option value="cancelled">Annulée</option>
        </select></div>
        {loadError && <p className="et-erreur" role="alert">Impossible de charger vos tâches. Réessayez avec « Rafraîchir ».</p>}
        {loading || initialLoading ? <div className="et-etat" role="status">Chargement de vos tâches…</div> : loadError ? null : filteredTasks.length === 0 ? <div className="et-etat"><ClipboardList size={32} aria-hidden="true" /><h2>Aucune tâche</h2><p>{statusFilter ? 'Aucune tâche ne correspond à ce statut.' : 'Vous n’avez aucune tâche pour le moment.'}</p></div> : (
          <div className="et-liste">{filteredTasks.map((task) => {
            const deadline = getDeadlineStatus(task.due_at)
            const comments = (task.comments || []).filter((comment) => comment.author_type === 'admin' || (comment.author_type === 'employee' && comment.author_id === employee.id))
            const attachments = task.attachments || []
            return <article key={task.id} className="et-carte">
              <div className="et-meta"><span className={`et-statut et-statut--${task.status || 'inconnu'}`}>{getStatusLabel(task.status)}</span><p><AlertTriangle size={15} aria-hidden="true" /> Priorité : <strong>{getPriorityLabel(task.priority)}</strong></p><p>{task.task_type === 'team' ? <Users size={15} aria-hidden="true" /> : <User size={15} aria-hidden="true" />} {task.task_type === 'team' ? `Équipe : ${task.team?.name || '—'}` : 'Tâche individuelle'}</p>{task.category && <p><ClipboardList size={15} aria-hidden="true" /> {task.category.name}</p>}{task.due_at && <p><Calendar size={15} aria-hidden="true" /> Échéance : {new Date(task.due_at).toLocaleString('fr-FR')}</p>}<p><Clock size={15} aria-hidden="true" /> Temps : {getLiveElapsed(task)}</p>{task.due_at && <p className={deadline.overdue ? 'et-echeance et-echeance--retard' : 'et-echeance'}>{deadline.text}</p>}</div>
              <div className="et-corps"><h2>{task.title}</h2>{task.description && <p className="et-description">{task.description}</p>}
                {(task.requires_proof || task.requires_comment || task.allow_document || task.allow_camera_photo || task.allow_image) && <div className="et-exigences">{task.requires_proof && <span><Paperclip size={14} /> Preuve requise</span>}{task.requires_comment && <span><MessageSquare size={14} /> Commentaire requis</span>}{task.allow_document && <span><FileText size={14} /> Document autorisé</span>}{task.allow_image && <span><ImageIcon size={14} /> Image autorisée</span>}{task.allow_camera_photo && <span><Camera size={14} /> Caméra autorisée</span>}</div>}
                {comments.length > 0 && <div className="et-infos"><h3><MessageSquare size={15} /> Commentaires</h3>{comments.map((comment) => <div key={comment.id} className="et-commentaire"><span>{comment.author_type === 'admin' ? 'Admin' : 'Employé'} · {new Date(comment.created_at).toLocaleString('fr-FR')}</span><p>{comment.comment}</p></div>)}</div>}
                {attachments.length > 0 && <div className="et-infos"><h3><Paperclip size={15} /> Mes preuves envoyées</h3><ul className="et-pieces">{attachments.map((file) => <li key={file.id}><StorageDocumentLink className="et-piece-link" reference={file.file_path || file.file_url} bucket={file.storage_bucket || (file.file_type === 'document' ? 'documents' : 'photos')}><FileText size={15} /><span>{file.file_name || 'Fichier'}<small>{new Date(file.uploaded_at).toLocaleString('fr-FR')}</small></span><Download size={15} /></StorageDocumentLink></li>)}</ul></div>}
              </div>
              <div className="et-actions">
                {!task.seen_at && task.status === 'assigned' && <button type="button" className="et-bouton" onClick={() => handleSeen(task)} disabled={actionLoading}><Eye size={15} /> Marquer vue</button>}
                {(task.status === 'assigned' || task.status === 'seen') && <button type="button" className="et-bouton" onClick={() => handleStart(task)} disabled={actionLoading}><Play size={15} /> Démarrer</button>}
                {task.status === 'in_progress' && <><button type="button" className="et-bouton" onClick={() => handlePause(task)} disabled={actionLoading}><Pause size={15} /> Pause</button><button type="button" className="et-bouton" onClick={() => { setSelectedTask(task); setShowCompleteModal(true) }} disabled={actionLoading}><CheckCircle2 size={15} /> Terminer</button></>}
                {task.status === 'paused' && <button type="button" className="et-bouton" onClick={() => handleResume(task)} disabled={actionLoading}><RotateCcw size={15} /> Reprendre</button>}
                {task.status === 'completed' && <p className="et-action-texte">En attente de validation admin</p>}{task.status === 'validated' && <p className="et-action-texte">Tâche validée</p>}{task.status === 'rejected' && <p className="et-action-texte">Tâche rejetée</p>}{task.status === 'cancelled' && <p className="et-action-texte">Tâche annulée</p>}
              </div>
            </article>
          })}</div>
        )}
      </div>
      {showCompleteModal && selectedTask && <CompleteTaskModal key={selectedTask.id} onClose={() => { setShowCompleteModal(false); setSelectedTask(null) }} task={selectedTask} onConfirm={handleComplete} loading={actionLoading} />}
    </EmployeeLayout>
  )
}
