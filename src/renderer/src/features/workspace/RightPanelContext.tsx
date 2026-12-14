import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import type { AiRunScope } from '@shared/ai'
import type { CommitItem } from '@shared/models'

export interface CommitInspectionSelection {
  commit: CommitItem
  filePath?: string
}

export interface RightPanelAiContext {
  scope: AiRunScope
  commits: CommitItem[]
  repoNames?: Record<string, string>
}

export interface WorkspaceRightPaneState {
  diffOpen: boolean
  diffSelection: CommitInspectionSelection | null
  aiOpen: boolean
  aiAutoRunNonce: number
  aiContext: RightPanelAiContext | null
}

export interface OpenAiOptions {
  autoStart?: boolean
}

export interface RightPanelContextValue {
  workspaceKey: string
  panesByKey: Record<string, WorkspaceRightPaneState>
  mountedAiKeys: string[]
  diffOpen: boolean
  diffSelection: CommitInspectionSelection | null
  aiOpen: boolean
  aiAutoRunNonce: number
  aiContext: RightPanelAiContext | null
  diffWidth: number
  aiWidth: number
  diffExpanded: boolean
  aiExpanded: boolean
  openDiff: (commit: CommitItem, filePath?: string) => void
  openAi: (options?: OpenAiOptions) => void
  closeDiff: () => void
  closeAi: () => void
  closeAllPanels: () => void
  setDiffWidth: (px: number) => void
  setAiWidth: (px: number) => void
  toggleDiffExpanded: () => void
  toggleAiExpanded: () => void
  registerAiContext: (
    targetKey: string,
    owner: symbol,
    context: RightPanelAiContext | null,
    options?: { isUnmount?: boolean }
  ) => void
}

export const DEFAULT_WORKSPACE_KEY = 'default'
export const DIFF_WIDTH_STORAGE_KEY = 'gitfeed.diff-panel-width'
export const AI_WIDTH_STORAGE_KEY = 'gitfeed.ai-panel-width'
export const DEFAULT_DIFF_WIDTH = 460
export const MIN_DIFF_WIDTH = 340
export const MAX_DIFF_WIDTH = 720
export const DEFAULT_AI_WIDTH = 440
export const MIN_AI_WIDTH = 360
export const MAX_AI_WIDTH = 680

// eslint-disable-next-line react-refresh/only-export-components
export const EMPTY_WORKSPACE_PANE_STATE: WorkspaceRightPaneState = {
  diffOpen: false,
  diffSelection: null,
  aiOpen: false,
  aiAutoRunNonce: 0,
  aiContext: null
}

function clampWidth(px: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(px)) return fallback
  return Math.min(max, Math.max(min, Math.round(px)))
}

function readStoredWidth(storageKey: string, min: number, max: number, fallback: number): number {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(storageKey)
    return raw ? clampWidth(Number(raw), min, max, fallback) : fallback
  } catch {
    return fallback
  }
}

function persistWidth(storageKey: string, width: number): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(storageKey, String(width))
  } catch {
    // Ignore storage write errors in restricted environments.
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export function getWorkspacePaneState(
  panesByKey: Record<string, WorkspaceRightPaneState>,
  workspaceKey: string
): WorkspaceRightPaneState {
  return panesByKey[workspaceKey] ?? EMPTY_WORKSPACE_PANE_STATE
}

// eslint-disable-next-line react-refresh/only-export-components
export function openDiffInPanes(
  panesByKey: Record<string, WorkspaceRightPaneState>,
  workspaceKey: string,
  commit: CommitItem,
  filePath?: string
): Record<string, WorkspaceRightPaneState> {
  const current = getWorkspacePaneState(panesByKey, workspaceKey)
  return {
    ...panesByKey,
    [workspaceKey]: { ...current, diffOpen: true, diffSelection: { commit, filePath } }
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export function openAiInPanes(
  panesByKey: Record<string, WorkspaceRightPaneState>,
  workspaceKey: string,
  options?: OpenAiOptions
): Record<string, WorkspaceRightPaneState> {
  const current = getWorkspacePaneState(panesByKey, workspaceKey)
  return {
    ...panesByKey,
    [workspaceKey]: {
      ...current,
      aiOpen: true,
      aiAutoRunNonce: options?.autoStart ? current.aiAutoRunNonce + 1 : current.aiAutoRunNonce
    }
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export function closeDiffInPanes(
  panesByKey: Record<string, WorkspaceRightPaneState>,
  workspaceKey: string
): Record<string, WorkspaceRightPaneState> {
  const current = panesByKey[workspaceKey]
  if (!current || (!current.diffOpen && !current.diffSelection)) return panesByKey
  return { ...panesByKey, [workspaceKey]: { ...current, diffOpen: false, diffSelection: null } }
}

// eslint-disable-next-line react-refresh/only-export-components
export function closeAiInPanes(
  panesByKey: Record<string, WorkspaceRightPaneState>,
  workspaceKey: string
): Record<string, WorkspaceRightPaneState> {
  const current = panesByKey[workspaceKey]
  if (!current || !current.aiOpen) return panesByKey
  return { ...panesByKey, [workspaceKey]: { ...current, aiOpen: false } }
}

// eslint-disable-next-line react-refresh/only-export-components
export function closeAllInPanes(
  panesByKey: Record<string, WorkspaceRightPaneState>,
  workspaceKey: string
): Record<string, WorkspaceRightPaneState> {
  const current = panesByKey[workspaceKey]
  if (!current || (!current.diffOpen && !current.diffSelection && !current.aiOpen))
    return panesByKey
  return {
    ...panesByKey,
    [workspaceKey]: { ...current, diffOpen: false, diffSelection: null, aiOpen: false }
  }
}

const noop = (): void => undefined

const defaultRightPanelValue: RightPanelContextValue = {
  workspaceKey: DEFAULT_WORKSPACE_KEY,
  panesByKey: {},
  mountedAiKeys: [],
  diffOpen: false,
  diffSelection: null,
  aiOpen: false,
  aiAutoRunNonce: 0,
  aiContext: null,
  diffWidth: DEFAULT_DIFF_WIDTH,
  aiWidth: DEFAULT_AI_WIDTH,
  diffExpanded: false,
  aiExpanded: false,
  openDiff: noop,
  openAi: noop,
  closeDiff: noop,
  closeAi: noop,
  closeAllPanels: noop,
  setDiffWidth: noop,
  setAiWidth: noop,
  toggleDiffExpanded: noop,
  toggleAiExpanded: noop,
  registerAiContext: noop
}

const RightPanelContext = createContext<RightPanelContextValue | null>(null)

export function RightPanelProvider({
  workspaceKey = DEFAULT_WORKSPACE_KEY,
  children
}: {
  workspaceKey?: string
  children: ReactNode
}): React.JSX.Element {
  const [panesByKey, setPanesByKey] = useState<Record<string, WorkspaceRightPaneState>>({})
  const [mountedAiKeys, setMountedAiKeys] = useState<string[]>([])
  const [diffWidth, setDiffWidthState] = useState(() =>
    readStoredWidth(DIFF_WIDTH_STORAGE_KEY, MIN_DIFF_WIDTH, MAX_DIFF_WIDTH, DEFAULT_DIFF_WIDTH)
  )
  const [aiWidth, setAiWidthState] = useState(() =>
    readStoredWidth(AI_WIDTH_STORAGE_KEY, MIN_AI_WIDTH, MAX_AI_WIDTH, DEFAULT_AI_WIDTH)
  )
  const [diffExpanded, setDiffExpanded] = useState(false)
  const [aiExpanded, setAiExpanded] = useState(false)

  const aiContextOwnersRef = useRef(new Map<string, symbol>())
  const mountedAiKeySetRef = useRef(new Set<string>())

  const openDiff = useCallback(
    (commit: CommitItem, filePath?: string) =>
      setPanesByKey((prev) => openDiffInPanes(prev, workspaceKey, commit, filePath)),
    [workspaceKey]
  )

  const openAi = useCallback(
    (options?: OpenAiOptions) => {
      setPanesByKey((prev) => openAiInPanes(prev, workspaceKey, options))
      if (!mountedAiKeySetRef.current.has(workspaceKey)) {
        mountedAiKeySetRef.current.add(workspaceKey)
        setMountedAiKeys((prev) => (prev.includes(workspaceKey) ? prev : [...prev, workspaceKey]))
      }
    },
    [workspaceKey]
  )

  const closeDiff = useCallback(() => {
    setPanesByKey((prev) => closeDiffInPanes(prev, workspaceKey))
    setDiffExpanded(false)
  }, [workspaceKey])

  const closeAi = useCallback(() => {
    setPanesByKey((prev) => closeAiInPanes(prev, workspaceKey))
    setAiExpanded(false)
  }, [workspaceKey])

  const closeAllPanels = useCallback(() => {
    setPanesByKey((prev) => closeAllInPanes(prev, workspaceKey))
    setDiffExpanded(false)
    setAiExpanded(false)
  }, [workspaceKey])

  const setDiffWidth = useCallback((px: number) => {
    const next = clampWidth(px, MIN_DIFF_WIDTH, MAX_DIFF_WIDTH, DEFAULT_DIFF_WIDTH)
    setDiffWidthState(next)
    persistWidth(DIFF_WIDTH_STORAGE_KEY, next)
  }, [])

  const setAiWidth = useCallback((px: number) => {
    const next = clampWidth(px, MIN_AI_WIDTH, MAX_AI_WIDTH, DEFAULT_AI_WIDTH)
    setAiWidthState(next)
    persistWidth(AI_WIDTH_STORAGE_KEY, next)
  }, [])

  const toggleDiffExpanded = useCallback(() => setDiffExpanded((prev) => !prev), [])
  const toggleAiExpanded = useCallback(() => setAiExpanded((prev) => !prev), [])

  const registerAiContext = useCallback(
    (
      targetKey: string,
      owner: symbol,
      context: RightPanelAiContext | null,
      options?: { isUnmount?: boolean }
    ) => {
      if (context) {
        aiContextOwnersRef.current.set(targetKey, owner)
        setPanesByKey((prev) => {
          const current = getWorkspacePaneState(prev, targetKey)
          return current.aiContext === context
            ? prev
            : { ...prev, [targetKey]: { ...current, aiContext: context } }
        })
        return
      }
      if (aiContextOwnersRef.current.get(targetKey) !== owner) return
      aiContextOwnersRef.current.delete(targetKey)
      // Preserve last aiContext on unmount for routes with mounted AI chats so hidden chats survive route switches.
      if (options?.isUnmount && mountedAiKeySetRef.current.has(targetKey)) {
        return
      }
      setPanesByKey((prev) => {
        const current = prev[targetKey]
        return !current || current.aiContext === null
          ? prev
          : { ...prev, [targetKey]: { ...current, aiContext: null } }
      })
    },
    []
  )

  const activePane = getWorkspacePaneState(panesByKey, workspaceKey)

  const value = useMemo<RightPanelContextValue>(
    () => ({
      workspaceKey,
      panesByKey,
      mountedAiKeys,
      diffOpen: activePane.diffOpen,
      diffSelection: activePane.diffSelection,
      aiOpen: activePane.aiOpen,
      aiAutoRunNonce: activePane.aiAutoRunNonce,
      aiContext: activePane.aiContext,
      diffWidth,
      aiWidth,
      diffExpanded,
      aiExpanded,
      openDiff,
      openAi,
      closeDiff,
      closeAi,
      closeAllPanels,
      setDiffWidth,
      setAiWidth,
      toggleDiffExpanded,
      toggleAiExpanded,
      registerAiContext
    }),
    [
      activePane,
      aiExpanded,
      aiWidth,
      closeAi,
      closeAllPanels,
      closeDiff,
      diffExpanded,
      diffWidth,
      mountedAiKeys,
      openAi,
      openDiff,
      panesByKey,
      registerAiContext,
      setAiWidth,
      setDiffWidth,
      toggleAiExpanded,
      toggleDiffExpanded,
      workspaceKey
    ]
  )

  return <RightPanelContext.Provider value={value}>{children}</RightPanelContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRightPanel(): RightPanelContextValue {
  return useContext(RightPanelContext) ?? defaultRightPanelValue
}

// eslint-disable-next-line react-refresh/only-export-components
export function useHasRightPanelProvider(): boolean {
  return useContext(RightPanelContext) !== null
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRegisterRightPanelAiContext(aiContext: RightPanelAiContext | null): void {
  const { workspaceKey, registerAiContext } = useRightPanel()
  const ownerRef = useRef<symbol | null>(null)
  const registeredKeyRef = useRef<string>(workspaceKey)

  useEffect(() => {
    const owner = ownerRef.current ?? Symbol('right-panel-ai-context')
    ownerRef.current = owner
    registeredKeyRef.current = workspaceKey
    registerAiContext(workspaceKey, owner, aiContext)
  }, [aiContext, registerAiContext, workspaceKey])

  useEffect(() => {
    return () => {
      if (ownerRef.current) {
        registerAiContext(registeredKeyRef.current, ownerRef.current, null, { isUnmount: true })
      }
    }
  }, [registerAiContext])
}
