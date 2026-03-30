import type { ToolDefinition } from '../base-tool.js';
import { createChildLogger } from '../../observability/logger.js';

const log = createChildLogger('pr-builder');

// "Dry Run PR" mode — generates a patch description + diff summary
// without actually pushing code. Requires user confirmation to proceed.

export const githubDryRunPR: ToolDefinition = {
  name: 'github_dry_run_pr',
  description: 'Generate a pull request proposal (title, description, anticipated changes) without actually creating it. Use this to preview what a PR would look like before committing to creating it. The user must explicitly approve before any actual PR is created.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string', description: 'Repository owner' },
      repo: { type: 'string', description: 'Repository name' },
      issue_number: { type: 'number', description: 'Issue number this PR would address' },
      proposed_title: { type: 'string', description: 'Proposed PR title' },
      proposed_changes: { type: 'string', description: 'Description of the changes to be made' },
      target_files: {
        type: 'array',
        items: { type: 'string' },
        description: 'Files that would be modified',
      },
      base_branch: { type: 'string', description: 'Base branch (default: main)' },
    },
    required: ['owner', 'repo', 'proposed_title', 'proposed_changes'],
  },
  timeoutMs: 5000,
  handler: async (input) => {
    const {
      owner, repo, issue_number, proposed_title,
      proposed_changes, target_files, base_branch,
    } = input as any;

    log.info({ owner, repo, proposed_title }, 'Dry run PR generated');

    const content = [
      `## Dry Run PR Proposal`,
      ``,
      `**Repository:** ${owner}/${repo}`,
      `**Base Branch:** ${base_branch || 'main'}`,
      issue_number ? `**Addresses:** #${issue_number}` : '',
      ``,
      `### Title`,
      proposed_title,
      ``,
      `### Proposed Changes`,
      proposed_changes,
      ``,
      target_files?.length ? `### Target Files\n${target_files.map((f: string) => `- ${f}`).join('\n')}` : '',
      ``,
      `---`,
      `This is a preview only. Say "go ahead" or "create the PR" to proceed.`,
    ].filter(Boolean).join('\n');

    return { content };
  },
};
