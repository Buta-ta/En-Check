import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AssistantSearchContext } from '../hooks/useAssistantSearchAccess'
import './AssistantWorkspace.css'

// Admin-only workspace: the side column takes real layout space, never overlays
// the page. Smaller workspaces keep the exchange at its inline insertion point.
export function AssistantSearchProvider({ children }) {
  const controller = useRef(null)
  const workspace = useRef(null)
  const slots = useRef(new Set())
  const [opened, setOpened] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [wide, setWide] = useState(false)
  const [inlineHost, setInlineHost] = useState(null)
  const [fallbackHost, setFallbackHost] = useState(null)
  const [sideHost, setSideHost] = useState(null)
  const registerSlot = useCallback(node => {
    slots.current.add(node)
    setInlineHost(node)
    return () => {
      slots.current.delete(node)
      setInlineHost([...slots.current].at(-1) || null)
    }
  }, [])
  useLayoutEffect(() => {
    const node = workspace.current
    const resize = () => setWide((node?.getBoundingClientRect().width || window.innerWidth) >= 1600)
    resize()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    if (node) observer?.observe(node)
    window.addEventListener('resize', resize)
    return () => { observer?.disconnect(); window.removeEventListener('resize', resize) }
  }, [])
  const side = opened && expanded && wide
  const value = useMemo(() => ({ controller, opened, setOpened, expanded, setExpanded,
    inlineHost: inlineHost || fallbackHost, sideHost, side, registerSlot }),
  [opened, expanded, inlineHost, fallbackHost, sideHost, side, registerSlot])
  return <AssistantSearchContext.Provider value={value}>
    <div ref={workspace} className={`ec-assistant-workspace${side ? ' has-assistant-side' : ''}`}>
      <div className="ec-assistant-workspace-main">
        <div ref={setFallbackHost} className="ec-assistant-inline-slot" />
        {children}
      </div>
      <aside ref={setSideHost} hidden={!side} className="ec-assistant-side-slot" aria-label="Espace de recherche intelligente" />
    </div>
  </AssistantSearchContext.Provider>
}
