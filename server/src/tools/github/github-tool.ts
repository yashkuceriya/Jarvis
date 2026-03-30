import type { ToolDefinition } from '../base-tool.js';
import { githubClient } from './github-client.js';

export const githubGetRepo: ToolDefinition = {
  name: 'github_get_repo',
  description: 'Get metadata about a GitHub repository including description, stars, language, and recent activity.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string', description: 'Repository owner (user or org)' },
      repo: { type: 'string', description: 'Repository name' },
    },
    required: ['owner', 'repo'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { owner, repo } = input as { owner: string; repo: string };
    const result = await githubClient.getRepo(owner, repo);
    const r = result.data;
    return {
      content: `Repository: ${r.full_name}\nDescription: ${r.description || 'None'}\nLanguage: ${r.language}\nStars: ${r.stargazers_count}\nForks: ${r.forks_count}\nOpen Issues: ${r.open_issues_count}\nDefault Branch: ${r.default_branch}\nUpdated: ${r.updated_at}`,
      evidence: `https://github.com/${owner}/${repo}`,
    };
  },
};

export const githubListIssues: ToolDefinition = {
  name: 'github_list_issues',
  description: 'List issues in a GitHub repository. Returns titles, labels, and authors.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string', description: 'Repository owner' },
      repo: { type: 'string', description: 'Repository name' },
      state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'Filter by state' },
      labels: { type: 'string', description: 'Comma-separated label names' },
    },
    required: ['owner', 'repo'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { owner, repo, state, labels } = input as any;
    const result = await githubClient.listIssues(owner, repo, { state, labels });
    const issues = result.data.map((i: any) =>
      `#${i.number}: ${i.title} [${i.state}] by ${i.user?.login} (${i.labels.map((l: any) => l.name).join(', ')})`
    ).join('\n');
    return {
      content: issues || 'No issues found.',
      evidence: `https://github.com/${owner}/${repo}/issues`,
    };
  },
};

export const githubGetIssue: ToolDefinition = {
  name: 'github_get_issue',
  description: 'Get details of a specific GitHub issue including body and comments.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string' },
      repo: { type: 'string' },
      issue_number: { type: 'number', description: 'Issue number' },
    },
    required: ['owner', 'repo', 'issue_number'],
  },
  timeoutMs: 15000,
  handler: async (input) => {
    const { owner, repo, issue_number } = input as any;
    const [issueResult, commentsResult] = await Promise.all([
      githubClient.getIssue(owner, repo, issue_number),
      githubClient.getIssueComments(owner, repo, issue_number),
    ]);
    const issue = issueResult.data;
    const comments = commentsResult.data;

    let content = `Issue #${issue.number}: ${issue.title}\nState: ${issue.state}\nAuthor: ${issue.user?.login}\nCreated: ${issue.created_at}\n\nBody:\n${issue.body || 'No description'}\n`;

    if (comments.length > 0) {
      content += `\nComments (${comments.length}):\n`;
      for (const c of comments.slice(0, 10)) {
        content += `- ${c.user?.login} (${c.created_at}): ${c.body?.slice(0, 200)}\n`;
      }
    }

    return {
      content,
      evidence: `https://github.com/${owner}/${repo}/issues/${issue_number}`,
    };
  },
};

export const githubListPRs: ToolDefinition = {
  name: 'github_list_prs',
  description: 'List pull requests in a GitHub repository.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string' },
      repo: { type: 'string' },
      state: { type: 'string', enum: ['open', 'closed', 'all'] },
    },
    required: ['owner', 'repo'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { owner, repo, state } = input as any;
    const result = await githubClient.listPullRequests(owner, repo, { state });
    const prs = result.data.map((pr: any) =>
      `#${pr.number}: ${pr.title} [${pr.state}] by ${pr.user?.login} (${pr.head.ref} → ${pr.base.ref})`
    ).join('\n');
    return {
      content: prs || 'No pull requests found.',
      evidence: `https://github.com/${owner}/${repo}/pulls`,
    };
  },
};

export const githubGetPR: ToolDefinition = {
  name: 'github_get_pr',
  description: 'Get details of a specific pull request including diff stats and reviews.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string' },
      repo: { type: 'string' },
      pr_number: { type: 'number' },
    },
    required: ['owner', 'repo', 'pr_number'],
  },
  timeoutMs: 15000,
  handler: async (input) => {
    const { owner, repo, pr_number } = input as any;
    const [prResult, reviewsResult] = await Promise.all([
      githubClient.getPullRequest(owner, repo, pr_number),
      githubClient.getPullRequestReviews(owner, repo, pr_number),
    ]);
    const pr = prResult.data;
    const reviews = reviewsResult.data;

    let content = `PR #${pr.number}: ${pr.title}\nState: ${pr.state} ${pr.merged ? '(merged)' : ''}\nAuthor: ${pr.user?.login}\nBranch: ${pr.head.ref} → ${pr.base.ref}\nChanges: +${pr.additions} -${pr.deletions} (${pr.changed_files} files)\nCreated: ${pr.created_at}\n\n${pr.body?.slice(0, 500) || 'No description'}\n`;

    if (reviews.length > 0) {
      content += `\nReviews:\n`;
      for (const r of reviews) {
        content += `- ${r.user?.login}: ${r.state}\n`;
      }
    }

    return {
      content,
      evidence: `https://github.com/${owner}/${repo}/pull/${pr_number}`,
    };
  },
};

export const githubSearchCode: ToolDefinition = {
  name: 'github_search_code',
  description: 'Search for code across GitHub repositories.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      query: { type: 'string', description: 'Search query. Can include qualifiers like repo:owner/name' },
    },
    required: ['query'],
  },
  timeoutMs: 15000,
  handler: async (input) => {
    const { query } = input as { query: string };
    const result = await githubClient.searchCode(query);
    const items = result.items.map((item: any) =>
      `${item.repository.full_name}/${item.path} (score: ${item.score})`
    ).join('\n');
    return {
      content: items || 'No results found.',
      evidence: `https://github.com/search?q=${encodeURIComponent(query)}&type=code`,
    };
  },
};

export const githubTools: ToolDefinition[] = [
  githubGetRepo,
  githubListIssues,
  githubGetIssue,
  githubListPRs,
  githubGetPR,
  githubSearchCode,
];
