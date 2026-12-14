/** Read-only session context; no business data is persisted by the assistant. */
export function readAssistantContext() {
  try { return JSON.parse(localStorage.getItem('admin') || 'null') } catch { return null }
}
