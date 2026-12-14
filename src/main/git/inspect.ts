import { runGit } from './run'

export const DEFAULT_MAX_DIFF_BYTES = 24_000
export const DEFAULT_MAX_FILE_LINES = 160
export const DEFAULT_MAX_FILE_BYTES = 20_000
const MAX_ALLOWED_FILE_LINES = 400
const COMMIT_HASH_PATTERN = /^[0-9a-f]{4,64}$/iu
const SAFE_REF_PATTERN = /^(?!-)[A-Za-z0-9._/~^-]{1,255}$/u

export interface CommitDiffSliceResult {
  patch: string
  truncated: boolean
  totalBytes: number
}

export interface RepoFileSliceResult {
  content: string
  startLine: number
  endLine: number
  totalLines: number
  truncated: boolean
  binary: boolean
}

export function assertSafeCommitHash(hash: string): string {
  const trimmed = hash.trim()
  if (!COMMIT_HASH_PATTERN.test(trimmed)) {
    throw new Error('提交 Hash 格式无效')
  }
  return trimmed
}

export function assertSafeGitRef(ref: string): string {
  const trimmed = ref.trim()
  if (
    !SAFE_REF_PATTERN.test(trimmed) ||
    trimmed.includes('..') ||
    trimmed.includes('@{') ||
    trimmed.endsWith('/') ||
    trimmed.endsWith('.lock') ||
    trimmed.includes('//')
  ) {
    throw new Error('Git 引用格式无效')
  }
  return trimmed
}

export function sanitizeRepoRelativePath(filePath: string): string {
  const normalized = filePath.trim().replace(/\\/g, '/').replace(/^\.\//u, '')
  if (!normalized || normalized.length > 1024) {
    throw new Error('文件路径无效')
  }
  if (
    normalized.includes('\u0000') ||
    normalized.startsWith('/') ||
    normalized.startsWith('-') ||
    /^[A-Za-z]:/u.test(normalized) ||
    /[\r\n]/u.test(normalized)
  ) {
    throw new Error('文件路径不安全')
  }
  const segments = normalized.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new Error('文件路径不能包含越界或空片段')
  }
  return normalized
}

function truncateUtf8(
  input: string,
  maxBytes: number
): { text: string; truncated: boolean; totalBytes: number } {
  const buffer = Buffer.from(input, 'utf8')
  const totalBytes = buffer.byteLength
  if (totalBytes <= maxBytes) {
    return { text: input, truncated: false, totalBytes }
  }

  let end = maxBytes
  // Avoid cutting in the middle of a multi-byte UTF-8 sequence.
  while (end > 0 && (buffer[end] & 0xc0) === 0x80) {
    end -= 1
  }
  const sliced = buffer.subarray(0, end).toString('utf8')
  return {
    text: `${sliced}\n\n[truncated: showing first ${end} of ${totalBytes} bytes]`,
    truncated: true,
    totalBytes
  }
}

export async function getCommitDiffSlice(
  repoPath: string,
  hash: string,
  filePath?: string,
  maxBytes = DEFAULT_MAX_DIFF_BYTES
): Promise<CommitDiffSliceResult> {
  const safeHash = assertSafeCommitHash(hash)
  const safePath =
    filePath !== undefined && filePath.trim() !== ''
      ? sanitizeRepoRelativePath(filePath)
      : undefined
  const boundedBytes = Math.max(512, Math.min(Math.floor(maxBytes), 120_000))

  const baseArgs = [
    '-c',
    'core.quotepath=false',
    'show',
    '--format=',
    '--no-color',
    '--no-ext-diff',
    '--unified=3',
    '--root',
    '-M'
  ]
  const pathTail = safePath ? ['--', safePath] : ['--']

  let stdout = ''
  try {
    ;({ stdout } = await runGit(repoPath, [
      ...baseArgs,
      '--diff-merges=first-parent',
      safeHash,
      ...pathTail
    ]))
  } catch {
    ;({ stdout } = await runGit(repoPath, [...baseArgs, safeHash, ...pathTail]))
  }

  const { text, truncated, totalBytes } = truncateUtf8(stdout, boundedBytes)
  return { patch: text, truncated, totalBytes }
}

export async function readRepoFile(
  repoPath: string,
  ref: string,
  filePath: string,
  startLine = 1,
  maxLines = DEFAULT_MAX_FILE_LINES
): Promise<RepoFileSliceResult> {
  const safeRef = assertSafeGitRef(ref)
  const safePath = sanitizeRepoRelativePath(filePath)
  const safeStart = Math.max(1, Math.floor(startLine))
  const safeMaxLines = Math.max(1, Math.min(Math.floor(maxLines), MAX_ALLOWED_FILE_LINES))

  const { stdout } = await runGit(
    repoPath,
    ['-c', 'core.quotepath=false', 'show', `${safeRef}:${safePath}`],
    { stripFinalNewline: false }
  )

  if (stdout.slice(0, 8192).includes('\u0000')) {
    return {
      content: '[binary file omitted]',
      startLine: safeStart,
      endLine: safeStart,
      totalLines: 0,
      truncated: false,
      binary: true
    }
  }

  const normalized = stdout.replace(/\r\n/g, '\n')
  const lines = normalized.length === 0 ? [] : normalized.split('\n')
  const totalLines = lines.length
  if (totalLines === 0 || safeStart > totalLines) {
    return {
      content: '',
      startLine: safeStart,
      endLine: Math.max(safeStart - 1, 0),
      totalLines,
      truncated: false,
      binary: false
    }
  }

  const maxIndex = Math.min(totalLines, safeStart - 1 + safeMaxLines)
  const outputLines: string[] = []
  let usedBytes = 0
  let endLine = safeStart - 1
  let truncatedByBytes = false

  for (let idx = safeStart - 1; idx < maxIndex; idx += 1) {
    const formatted = `L${idx + 1}: ${lines[idx]}`
    const lineBytes = Buffer.byteLength(formatted, 'utf8') + 1
    if (outputLines.length > 0 && usedBytes + lineBytes > DEFAULT_MAX_FILE_BYTES) {
      truncatedByBytes = true
      break
    }
    outputLines.push(formatted)
    usedBytes += lineBytes
    endLine = idx + 1
  }

  const truncated = truncatedByBytes || endLine < totalLines
  const suffix = truncated
    ? `\n[truncated: showing lines ${safeStart}-${endLine} of ${totalLines}]`
    : ''

  return {
    content: `${outputLines.join('\n')}${suffix}`,
    startLine: safeStart,
    endLine,
    totalLines,
    truncated,
    binary: false
  }
}
