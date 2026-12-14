import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  assertSafeCommitHash,
  assertSafeGitRef,
  getCommitDiffSlice,
  readRepoFile,
  sanitizeRepoRelativePath
} from '../src/main/git/inspect'

const execFileAsync = promisify(execFile)

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test Dev',
      GIT_AUTHOR_EMAIL: 'dev@example.com',
      GIT_COMMITTER_NAME: 'Test Dev',
      GIT_COMMITTER_EMAIL: 'dev@example.com'
    }
  })
  return stdout.trim()
}

describe('git inspect validators', () => {
  it('validates commit hashes, refs, and relative paths safely', () => {
    expect(assertSafeCommitHash('a1b2c3d')).toBe('a1b2c3d')
    expect(() => assertSafeCommitHash('--all')).toThrow()
    expect(() => assertSafeCommitHash('xyz')).toThrow()

    expect(assertSafeGitRef('HEAD')).toBe('HEAD')
    expect(assertSafeGitRef('feature/ai-agent')).toBe('feature/ai-agent')
    expect(() => assertSafeGitRef('-n')).toThrow()
    expect(() => assertSafeGitRef('main..HEAD')).toThrow()
    expect(() => assertSafeGitRef('HEAD@{0}')).toThrow()

    expect(sanitizeRepoRelativePath('./src\\main\\index.ts')).toBe('src/main/index.ts')
    expect(() => sanitizeRepoRelativePath('../secret.txt')).toThrow()
    expect(() => sanitizeRepoRelativePath('/etc/passwd')).toThrow()
    expect(() => sanitizeRepoRelativePath('-rf')).toThrow()
    expect(() => sanitizeRepoRelativePath('a\u0000b.ts')).toThrow()
  })
})

describe('read-only git inspection helpers', () => {
  let repoDir = ''
  let commitHash = ''

  beforeEach(async () => {
    repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gitfeed-inspect-'))
    await git(repoDir, ['init'])
    await fs.mkdir(path.join(repoDir, 'src'), { recursive: true })
    const lines = Array.from({ length: 40 }, (_, i) => `export const line${i + 1} = ${i + 1}`).join(
      '\n'
    )
    await fs.writeFile(path.join(repoDir, 'src/demo.ts'), `${lines}\n`, 'utf8')
    await fs.writeFile(path.join(repoDir, 'src/large.txt'), `${'x'.repeat(2000)}\n`, 'utf8')
    await fs.writeFile(path.join(repoDir, 'src/bin.dat'), Buffer.from([0, 1, 2, 0, 255]))
    await git(repoDir, ['add', '.'])
    await git(repoDir, ['commit', '-m', 'feat: seed repo for inspection'])
    commitHash = await git(repoDir, ['rev-parse', 'HEAD'])
  })

  afterEach(async () => {
    await fs.rm(repoDir, { recursive: true, force: true })
  })

  it('reads single-file diff and truncates oversized diffs cleanly', async () => {
    const single = await getCommitDiffSlice(repoDir, commitHash, 'src/demo.ts')
    expect(single.truncated).toBe(false)
    expect(single.patch).toContain('src/demo.ts')
    expect(single.patch).not.toContain('src/large.txt')

    const truncated = await getCommitDiffSlice(repoDir, commitHash, 'src/large.txt', 512)
    expect(truncated.truncated).toBe(true)
    expect(truncated.patch).toContain('[truncated:')
    expect(truncated.totalBytes).toBeGreaterThan(512)
  })

  it('reads numbered file slices and skips binary files', async () => {
    const slice = await readRepoFile(repoDir, commitHash, 'src/demo.ts', 10, 5)
    expect(slice.binary).toBe(false)
    expect(slice.startLine).toBe(10)
    expect(slice.endLine).toBe(14)
    expect(slice.truncated).toBe(true)
    expect(slice.content).toContain('L10: export const line10 = 10')
    expect(slice.content).toContain('L14: export const line14 = 14')
    expect(slice.content).toContain('[truncated: showing lines 10-14')

    const bin = await readRepoFile(repoDir, commitHash, 'src/bin.dat')
    expect(bin.binary).toBe(true)
    expect(bin.content).toContain('binary')
  })
})
