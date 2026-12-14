import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseUnifiedDiff } from '../src/shared/unified-diff'
import type { CommitItem } from '../src/shared/models'
import { CommitDiffViewer } from '../src/renderer/src/features/commits/CommitDiffViewer'
import {
  flattenHunkToUnifiedLines,
  shouldCloseInspectionOnEscape
} from '../src/renderer/src/features/commits/unified-diff-view'
import { CommitInspectionPanel } from '../src/renderer/src/features/commits/CommitInspectionPanel'
import type { CommitInspectionSelection } from '../src/renderer/src/features/commits/CommitInspectionContext'
import { Combobox } from '../src/renderer/src/components/ui/combobox'
import {
  RightWorkspacePanel,
  computeEffectivePaneWidths
} from '../src/renderer/src/features/workspace/RightWorkspacePanel'
import {
  closeAiInPanes,
  closeDiffInPanes,
  getWorkspacePaneState,
  openAiInPanes,
  openDiffInPanes,
  type RightPanelAiContext,
  type WorkspaceRightPaneState
} from '../src/renderer/src/features/workspace/RightPanelContext'
import { ProjectReportTab } from '../src/renderer/src/features/this-week/ProjectReportTab'
import { WeeklyReportPreviewCard } from '../src/renderer/src/features/weekly-report/WeeklyReportPreviewCard'

const { mockState, rightPanelState, routerNavigate, capturedChats, buttons, collapsibles } =
  vi.hoisted(() => ({
    mockState: {
      selection: null as CommitInspectionSelection | null,
      openCommit: vi.fn(),
      closeCommit: vi.fn(),
      diffPatch: '',
      isLoading: false,
      error: null as Error | null
    },
    rightPanelState: {
      workspaceKey: '/weekly-report',
      panesByKey: {} as Record<string, WorkspaceRightPaneState>,
      mountedAiKeys: [] as string[],
      diffOpen: false,
      diffSelection: null as CommitInspectionSelection | null,
      aiOpen: false,
      aiAutoRunNonce: 0,
      aiContext: null as RightPanelAiContext | null,
      diffWidth: 460,
      aiWidth: 440,
      diffExpanded: false,
      aiExpanded: false,
      openDiff: vi.fn(),
      openAi: vi.fn(),
      closeDiff: vi.fn(),
      closeAi: vi.fn(),
      closeAllPanels: vi.fn(),
      setDiffWidth: vi.fn(),
      setAiWidth: vi.fn(),
      toggleDiffExpanded: vi.fn(),
      toggleAiExpanded: vi.fn(),
      registerAiContext: vi.fn()
    },
    routerNavigate: vi.fn(),
    capturedChats: [] as Array<{
      autoRunNonce?: number
      inRightPanel?: boolean
      onOpenSettings?: () => void
    }>,
    buttons: [] as Array<{
      ariaLabel?: string
      text?: string
      variant?: string
      onClick?: () => void
    }>,
    collapsibles: [] as Array<{ open?: boolean }>
  }))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ navigate: routerNavigate })
}))

vi.mock('../src/renderer/src/features/workspace/RightPanelContext', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../src/renderer/src/features/workspace/RightPanelContext')
    >()
  return {
    ...actual,
    useRightPanel: () => rightPanelState
  }
})

vi.mock('../src/renderer/src/features/ai/AiAnalysisChat', () => ({
  AiAnalysisChat: ({
    autoRunNonce,
    inRightPanel,
    onOpenSettings
  }: {
    autoRunNonce?: number
    inRightPanel?: boolean
    onOpenSettings?: () => void
  }) => {
    capturedChats.push({ autoRunNonce, inRightPanel, onOpenSettings })
    return createElement('div', {
      'data-testid': 'mock-ai-analysis-chat',
      'data-in-right-panel': String(Boolean(inRightPanel)),
      'data-auto-run-nonce': String(autoRunNonce ?? 0)
    })
  }
}))

vi.mock('../src/renderer/src/components/ui/popover', () => ({
  Popover: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  PopoverAnchor: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  PopoverTrigger: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  PopoverContent: ({ children }: { children?: ReactNode }) =>
    createElement('div', { 'data-testid': 'popover-content' }, children)
}))

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: mockState.diffPatch ? { patch: mockState.diffPatch } : undefined,
    isLoading: mockState.isLoading,
    error: mockState.error,
    refetch: vi.fn()
  })
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key
  })
}))

vi.mock('../src/renderer/src/features/commits/CommitInspectionContext', () => ({
  useCommitInspection: () => ({
    selection: mockState.selection,
    openCommit: mockState.openCommit,
    closeCommit: mockState.closeCommit
  })
}))

vi.mock('../src/renderer/src/components/ui/button', () => ({
  Button: ({
    children,
    onClick,
    variant,
    'aria-label': ariaLabel
  }: {
    children?: ReactNode
    onClick?: () => void
    variant?: string
    'aria-label'?: string
  }) => {
    const text = Array.isArray(children)
      ? children.filter((child) => typeof child === 'string').join('')
      : typeof children === 'string'
        ? children
        : undefined
    buttons.push({ ariaLabel, text, variant, onClick })
    return createElement('button', { 'aria-label': ariaLabel, 'data-variant': variant }, children)
  }
}))

vi.mock('../src/renderer/src/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children?: ReactNode }) => children,
  Tooltip: ({ children }: { children?: ReactNode }) => children,
  TooltipTrigger: ({ children }: { children?: ReactNode }) => children,
  TooltipContent: () => null
}))

vi.mock('../src/renderer/src/components/ui/collapsible', () => ({
  Collapsible: ({ open, children }: { open?: boolean; children?: ReactNode }) => {
    collapsibles.push({ open })
    return createElement('div', { 'data-collapsible-open': String(Boolean(open)) }, children)
  },
  CollapsibleTrigger: ({ children }: { children?: ReactNode }) =>
    createElement('div', null, children),
  CollapsibleContent: ({ children }: { children?: ReactNode }) =>
    createElement('div', null, children)
}))

vi.mock('../src/renderer/src/components/ui/tabs', () => ({
  Tabs: ({ children }: { children?: ReactNode }) =>
    createElement('div', { 'data-tabs': 'true' }, children),
  TabsList: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  TabsTrigger: ({ value, children }: { value: string; children?: ReactNode }) =>
    createElement('button', { 'data-tab-trigger': value }, children),
  TabsContent: ({ value, children }: { value: string; children?: ReactNode }) =>
    createElement('div', { 'data-tab': value }, children)
}))

const samplePatch = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,3 +1,3 @@',
  ' const keep = 1',
  '-const oldVal = 2',
  '+const newVal = 3',
  ' export { keep }',
  'diff --git a/src/b.ts b/src/b.ts',
  '--- a/src/b.ts',
  '+++ b/src/b.ts',
  '@@ -1,2 +1,3 @@',
  ' export const b = 1',
  '+export const b2 = 2',
  ' export const b3 = 3'
].join('\n')

const sampleCommit: CommitItem = {
  hash: '1234567890abcdef1234567890abcdef12345678',
  shortHash: '1234567',
  authorName: 'Alice',
  authorEmail: 'alice@example.com',
  authoredAt: '2026-12-10T10:00:00Z',
  message: 'feat: right diff panel\n\nDetailed body text',
  isMerge: false,
  branch: 'main',
  repoId: '/tmp/repo-a',
  repoName: 'GitFeed',
  files: [
    { path: 'src/a.ts', status: 'M', additions: 1, deletions: 1, binary: false },
    { path: 'src/b.ts', status: 'M', additions: 1, deletions: 0, binary: false }
  ]
}

const sampleAiContext: RightPanelAiContext = {
  scope: {
    kind: 'weekly',
    title: '本季汇总',
    timeRangeLabel: '2026-10-01 ~ 2026-12-31',
    periodKind: 'quarter'
  },
  commits: [sampleCommit]
}

function syncActiveRightPanelState(workspaceKey: string): void {
  rightPanelState.workspaceKey = workspaceKey
  const pane = getWorkspacePaneState(rightPanelState.panesByKey, workspaceKey)
  rightPanelState.diffOpen = pane.diffOpen
  rightPanelState.diffSelection = pane.diffSelection
  rightPanelState.aiOpen = pane.aiOpen
  rightPanelState.aiAutoRunNonce = pane.aiAutoRunNonce
  rightPanelState.aiContext = pane.aiContext
}

beforeEach(() => {
  mockState.selection = null
  mockState.diffPatch = samplePatch
  mockState.isLoading = false
  mockState.error = null
  mockState.openCommit.mockReset()
  mockState.closeCommit.mockReset()
  rightPanelState.workspaceKey = '/weekly-report'
  rightPanelState.panesByKey = {}
  rightPanelState.mountedAiKeys = []
  rightPanelState.diffOpen = false
  rightPanelState.diffSelection = null
  rightPanelState.aiOpen = false
  rightPanelState.aiAutoRunNonce = 0
  rightPanelState.aiContext = null
  rightPanelState.diffWidth = 460
  rightPanelState.aiWidth = 440
  rightPanelState.diffExpanded = false
  rightPanelState.aiExpanded = false
  rightPanelState.openDiff.mockReset()
  rightPanelState.openAi.mockReset()
  rightPanelState.closeDiff.mockReset()
  rightPanelState.closeAi.mockReset()
  rightPanelState.closeAllPanels.mockReset()
  routerNavigate.mockReset()
  capturedChats.length = 0
  buttons.length = 0
  collapsibles.length = 0
})

describe('unified diff view transformation', () => {
  it('flattens paired side-by-side hunks into sequential deletion then addition lines', () => {
    const [fileA] = parseUnifiedDiff(samplePatch)
    const lines = flattenHunkToUnifiedLines(fileA.hunks[0])

    expect(lines).toEqual([
      { kind: 'context', oldLineNumber: 1, newLineNumber: 1, content: 'const keep = 1' },
      { kind: 'deletion', oldLineNumber: 2, newLineNumber: null, content: 'const oldVal = 2' },
      { kind: 'addition', oldLineNumber: null, newLineNumber: 2, content: 'const newVal = 3' },
      { kind: 'context', oldLineNumber: 3, newLineNumber: 3, content: 'export { keep }' }
    ])
  })

  it('renders both unified and split diff modes cleanly', () => {
    const [fileA] = parseUnifiedDiff(samplePatch)

    const unifiedHtml = renderToStaticMarkup(
      createElement(CommitDiffViewer, { file: fileA, mode: 'unified' })
    )
    expect(unifiedHtml).toContain('data-diff-mode="unified"')
    expect(unifiedHtml).toContain('const oldVal = 2')
    expect(unifiedHtml).toContain('const newVal = 3')

    const splitHtml = renderToStaticMarkup(
      createElement(CommitDiffViewer, { file: fileA, mode: 'split' })
    )
    expect(splitHtml).toContain('data-diff-mode="split"')
    expect(splitHtml).toContain('const oldVal = 2')
    expect(splitHtml).toContain('const newVal = 3')
  })
})

describe('CommitInspectionPanel', () => {
  it('renders nothing when no commit is selected', () => {
    const html = renderToStaticMarkup(createElement(CommitInspectionPanel))
    expect(html).toBe('')
  })

  it('renders right-side panel with unified diff by default, prioritizes focused file, and closes cleanly', () => {
    mockState.selection = { commit: sampleCommit, filePath: 'src/b.ts' }

    const html = renderToStaticMarkup(createElement(CommitInspectionPanel))

    expect(html).toContain('<aside')
    expect(html).toContain('role="separator"')
    expect(html).toContain('1234567')
    expect(html).toContain('GitFeed')
    expect(html).toContain('feat: right diff panel')
    expect(html).toContain('data-diff-mode="unified"')
    expect(html).toContain('data-segmented="unified"')

    expect(collapsibles).toEqual([{ open: true }, { open: false }])
    expect(html.indexOf('data-diff-file="src/b.ts"')).toBeLessThan(
      html.indexOf('data-diff-file="src/a.ts"')
    )

    expect(html).toContain(sampleCommit.hash)
    const fileBtn = buttons.find((btn) => btn.text === 'src/a.ts')
    expect(fileBtn).toBeDefined()
    fileBtn?.onClick?.()
    expect(mockState.openCommit).toHaveBeenCalledWith(sampleCommit, 'src/a.ts')

    const closeBtn = buttons.find((btn) => btn.ariaLabel === '关闭面板')
    expect(closeBtn).toBeDefined()
    closeBtn?.onClick?.()
    expect(mockState.closeCommit).toHaveBeenCalledTimes(1)
  })
})

describe('shouldCloseInspectionOnEscape', () => {
  it('closes on Escape when no modal overlay is visible', () => {
    const emptyDoc = { querySelectorAll: () => [] }
    expect(
      shouldCloseInspectionOnEscape({ key: 'Escape', defaultPrevented: false }, emptyDoc)
    ).toBe(true)
    expect(shouldCloseInspectionOnEscape({ key: 'Enter', defaultPrevented: false }, emptyDoc)).toBe(
      false
    )
    expect(shouldCloseInspectionOnEscape({ key: 'Escape', defaultPrevented: true }, emptyDoc)).toBe(
      false
    )
  })

  it('skips closing when a dialog overlay is open on top, but ignores hidden ones', () => {
    const visibleModalDoc = {
      querySelectorAll: () => [{ style: { display: 'block' }, getAttribute: () => null }]
    }
    expect(
      shouldCloseInspectionOnEscape({ key: 'Escape', defaultPrevented: false }, visibleModalDoc)
    ).toBe(false)

    const hiddenModalDoc = {
      querySelectorAll: () => [
        { style: { display: 'none' }, getAttribute: () => null },
        { style: { display: 'block' }, getAttribute: () => 'true' }
      ]
    }
    expect(
      shouldCloseInspectionOnEscape({ key: 'Escape', defaultPrevented: false }, hiddenModalDoc)
    ).toBe(true)
  })
})

describe('RightWorkspacePanel 3/4-pane layout, per-route isolation & period-aware CTA', () => {
  it('isolates per-route state and keeps closing Diff/AI independent', () => {
    let panes: Record<string, WorkspaceRightPaneState> = {}
    panes = openAiInPanes(panes, '/project/a', { autoStart: true })
    panes = openDiffInPanes(panes, '/project/a', sampleCommit, 'src/a.ts')

    // Project A has both Diff and AI open simultaneously; Project B remains closed.
    const paneA = getWorkspacePaneState(panes, '/project/a')
    const paneB = getWorkspacePaneState(panes, '/project/b')
    expect(paneA.aiOpen).toBe(true)
    expect(paneA.aiAutoRunNonce).toBe(1)
    expect(paneA.diffOpen).toBe(true)
    expect(paneA.diffSelection?.filePath).toBe('src/a.ts')
    expect(paneB.aiOpen).toBe(false)
    expect(paneB.diffOpen).toBe(false)

    // Closing Diff leaves AI open on Project A.
    const afterCloseDiff = closeDiffInPanes(panes, '/project/a')
    expect(getWorkspacePaneState(afterCloseDiff, '/project/a').diffOpen).toBe(false)
    expect(getWorkspacePaneState(afterCloseDiff, '/project/a').aiOpen).toBe(true)

    // Closing AI leaves Diff open on Project A.
    const afterCloseAi = closeAiInPanes(panes, '/project/a')
    expect(getWorkspacePaneState(afterCloseAi, '/project/a').aiOpen).toBe(false)
    expect(getWorkspacePaneState(afterCloseAi, '/project/a').diffOpen).toBe(true)
    expect(getWorkspacePaneState(afterCloseAi, '/project/a').diffSelection?.commit).toBe(
      sampleCommit
    )
  })

  it('renders two independent <aside> columns in 4-pane mode with independent close handlers', () => {
    rightPanelState.panesByKey = {
      '/project/a': {
        diffOpen: true,
        diffSelection: { commit: sampleCommit },
        aiOpen: true,
        aiAutoRunNonce: 2,
        aiContext: sampleAiContext
      }
    }
    rightPanelState.mountedAiKeys = ['/project/a']
    syncActiveRightPanelState('/project/a')

    const html = renderToStaticMarkup(createElement(RightWorkspacePanel))

    // Both independent <aside> columns render simultaneously (4-pane layout).
    expect(html.match(/<aside\b/g)).toHaveLength(2)
    expect(html).toContain('data-workspace-pane="diff"')
    expect(html).toContain('data-workspace-pane="ai"')
    expect(html).toContain('代码 Diff')
    expect(html).toContain('AI 季报整理')
    expect(html.match(/role="separator"/g)).toHaveLength(2)
    expect(html).toContain('data-diff-mode="unified"')
    expect(html).toContain('data-auto-run-nonce="2"')

    // Closing Diff only invokes closeDiff; closing AI only invokes closeAi.
    const closeDiffBtn = buttons.find((btn) => btn.ariaLabel === '关闭代码 Diff')
    const closeAiBtn = buttons.find((btn) => btn.ariaLabel === '关闭 AI 面板')
    expect(closeDiffBtn).toBeDefined()
    expect(closeAiBtn).toBeDefined()
    closeDiffBtn?.onClick?.()
    expect(rightPanelState.closeDiff).toHaveBeenCalledTimes(1)
    expect(rightPanelState.closeAi).not.toHaveBeenCalled()

    closeAiBtn?.onClick?.()
    expect(rightPanelState.closeAi).toHaveBeenCalledTimes(1)

    // Settings link inside AI closes AI and navigates to /settings.
    expect(capturedChats[0]?.onOpenSettings).toBeTypeOf('function')
    capturedChats[0]?.onOpenSettings?.()
    expect(routerNavigate).toHaveBeenCalledWith({ to: '/settings' })
  })

  it('hides Project A panels on Project B while keeping Project A AiAnalysisChat mounted', () => {
    rightPanelState.panesByKey = {
      '/project/a': {
        diffOpen: true,
        diffSelection: { commit: sampleCommit },
        aiOpen: true,
        aiAutoRunNonce: 1,
        aiContext: sampleAiContext
      }
    }
    rightPanelState.mountedAiKeys = ['/project/a']
    syncActiveRightPanelState('/project/b')

    const html = renderToStaticMarkup(createElement(RightWorkspacePanel))
    expect(html).not.toContain('data-workspace-pane="diff"')
    expect(html).toContain('data-workspace-pane="ai"')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('data-workspace-key="/project/a" class="hidden"')
    expect(html).toContain('data-testid="mock-ai-analysis-chat"')
  })

  it('caps combined 4-pane widths so the center main workspace never collapses', () => {
    const widths = computeEffectivePaneWidths({
      viewportWidth: 1200,
      diffOpen: true,
      aiOpen: true,
      diffWidth: 500,
      aiWidth: 500,
      diffExpanded: false,
      aiExpanded: false
    })
    // 1200 - 580 reserved (sidebar + min 340 main) = 620 total budget.
    expect(widths.diffWidth + widths.aiWidth).toBeLessThanOrEqual(620)
  })

  it('renders period-aware AI primary CTA and outline copy CTA in project & weekly report cards', () => {
    renderToStaticMarkup(
      createElement(ProjectReportTab, {
        repoName: 'GitFeed',
        timeRangeLabel: '2026 Q4',
        periodKind: 'quarter',
        commits: [sampleCommit]
      })
    )
    const projectAiBtn = buttons.find((btn) => btn.text === 'AI 生成季报')
    const projectCopyBtn = buttons.find((btn) => btn.text === '复制周报 Markdown')
    expect(projectAiBtn?.variant).toBe('default')
    expect(projectCopyBtn?.variant).toBe('outline')
    projectAiBtn?.onClick?.()
    expect(rightPanelState.openAi).toHaveBeenCalledWith({ autoStart: true })

    buttons.length = 0
    rightPanelState.aiOpen = true
    renderToStaticMarkup(
      createElement(WeeklyReportPreviewCard, {
        commits: [sampleCommit],
        timeRangeLabel: '2026-12',
        periodKind: 'month',
        layout: 'timeline',
        onLayoutChange: vi.fn()
      })
    )
    const weeklyAiBtn = buttons.find((btn) => btn.text === 'AI 生成月报')
    const weeklyCopyBtn = buttons.find((btn) => btn.text === '复制周报 Markdown')
    expect(weeklyAiBtn?.variant).toBe('secondary')
    expect(weeklyCopyBtn?.variant).toBe('outline')
  })

  it('shows all options in freeSolo Combobox when opened with a pre-selected value', () => {
    const html = renderToStaticMarkup(
      createElement(Combobox, {
        freeSolo: true,
        value: 'deepseek-chat',
        onChange: vi.fn(),
        options: [
          { value: 'deepseek-chat', label: 'DeepSeek Chat' },
          { value: 'gpt-5', label: 'GPT-5' },
          { value: 'claude-sonnet', label: 'Claude Sonnet' }
        ]
      })
    )

    expect(html).toContain('DeepSeek Chat')
    expect(html).toContain('GPT-5')
    expect(html).toContain('Claude Sonnet')
  })
})
