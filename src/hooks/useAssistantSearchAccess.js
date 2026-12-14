import { createContext, useContext } from 'react'

export const AssistantSearchContext = createContext(null)

export function useAssistantSearchAccess() {
  return useContext(AssistantSearchContext)
}
