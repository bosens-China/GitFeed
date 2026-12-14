import { tool, type DynamicStructuredTool } from '@langchain/core/tools'
import { z } from 'zod'
import { getCommitDiffSlice, readRepoFile } from '../git/inspect'

export interface GitInspectionToolContext {
  allowedRepoIds: ReadonlySet<string>
  resolveRepoPath: (repoId: string) => Promise<string | null>
  onInspectCommit?: (hash: string) => void
}

async function resolveAllowedRepoPath(
  ctx: GitInspectionToolContext,
  repoId: string
): Promise<{ ok: true; repoPath: string } | { ok: false; error: string }> {
  if (!ctx.allowedRepoIds.has(repoId)) {
    return {
      ok: false,
      error: `Tool error: repoId "${repoId}" is outside the current analysis scope.`
    }
  }
  const repoPath = await ctx.resolveRepoPath(repoId)
  if (!repoPath) {
    return {
      ok: false,
      error: `Tool error: repository "${repoId}" is not registered in the local workbench.`
    }
  }
  return { ok: true, repoPath }
}

export function createGitInspectionTools(
  ctx: GitInspectionToolContext
): readonly [DynamicStructuredTool, DynamicStructuredTool] {
  const getCommitDiffTool = tool(
    async ({ repoId, hash, filePath }) => {
      const resolved = await resolveAllowedRepoPath(ctx, repoId)
      if (!resolved.ok) return resolved.error

      try {
        const result = await getCommitDiffSlice(resolved.repoPath, hash, filePath)
        ctx.onInspectCommit?.(hash)
        if (!result.patch.trim()) {
          return `No diff output found for commit ${hash}${filePath ? ` (${filePath})` : ''}.`
        }
        return result.patch
      } catch (error) {
        return `Tool error: ${error instanceof Error ? error.message : 'failed to read commit diff'}`
      }
    },
    {
      name: 'get_commit_diff',
      description:
        'Read the unified git diff for a specific commit in an authorized repository. Call this only when the commit message and file list are too vague to summarize accurately.',
      schema: z.object({
        repoId: z.string().min(1).describe('The exact repoId from the commit digest list.'),
        hash: z.string().min(4).max(64).describe('The commit hash (full or short hex).'),
        filePath: z
          .string()
          .min(1)
          .max(1024)
          .optional()
          .describe('Optional repo-relative file path to narrow the diff output.')
      })
    }
  )

  const readRepoFileTool = tool(
    async ({ repoId, ref, filePath, startLine, maxLines }) => {
      const resolved = await resolveAllowedRepoPath(ctx, repoId)
      if (!resolved.ok) return resolved.error

      try {
        const result = await readRepoFile(resolved.repoPath, ref, filePath, startLine, maxLines)
        if (result.binary) {
          return `File ${filePath} at ${ref} is binary and omitted.`
        }
        if (!result.content) {
          return `File ${filePath} at ${ref} is empty or startLine exceeds total lines (${result.totalLines}).`
        }
        return result.content
      } catch (error) {
        return `Tool error: ${error instanceof Error ? error.message : 'failed to read repository file'}`
      }
    },
    {
      name: 'read_repo_file',
      description:
        'Read a read-only line slice of a file from a specific git commit or ref in an authorized repository. Call this only when inspecting a diff is still insufficient.',
      schema: z.object({
        repoId: z.string().min(1).describe('The exact repoId from the commit digest list.'),
        ref: z.string().min(1).max(255).describe('Git commit hash or ref (e.g. the commit hash).'),
        filePath: z.string().min(1).max(1024).describe('Repo-relative file path.'),
        startLine: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe('1-based starting line number (default 1).'),
        maxLines: z
          .number()
          .int()
          .min(1)
          .max(300)
          .optional()
          .describe('Maximum number of lines to return (default 160, max 300).')
      })
    }
  )

  return [getCommitDiffTool, readRepoFileTool] as const
}
