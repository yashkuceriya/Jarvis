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

export const githubListRepos: ToolDefinition = {
  name: 'github_list_repos',
  description: 'List repositories for a GitHub user, or list your own repos if no username given. Returns repo names, descriptions, stars, and languages.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      username: { type: 'string', description: 'GitHub username. Omit to list your own repos.' },
    },
    required: [],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { username } = input as { username?: string };
    const result = username
      ? await githubClient.listUserRepos(username)
      : await githubClient.listAuthenticatedUserRepos();
    const repos = result.data.map((r: any) =>
      `${r.full_name} — ${r.description || 'No description'} (${r.language || 'unknown'}, ${r.stargazers_count} stars)`
    ).join('\n');
    return {
      content: repos || 'No repositories found.',
      evidence: username ? `https://github.com/${username}?tab=repositories` : 'https://github.com/settings/repositories',
    };
  },
};

export const githubListCommits: ToolDefinition = {
  name: 'github_list_commits',
  description: 'List recent commits in a GitHub repository. Shows commit messages, authors, and dates.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string', description: 'Repository owner' },
      repo: { type: 'string', description: 'Repository name' },
    },
    required: ['owner', 'repo'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { owner, repo } = input as { owner: string; repo: string };
    const result = await githubClient.listCommits(owner, repo);
    const commits = result.data.map((c: any) =>
      `${c.sha.slice(0, 7)} — ${c.commit.message.split('\n')[0]} (${c.commit.author?.name}, ${c.commit.author?.date})`
    ).join('\n');
    return {
      content: commits || 'No commits found.',
      evidence: `https://github.com/${owner}/${repo}/commits`,
    };
  },
};

export const githubCreateIssue: ToolDefinition = {
  name: 'github_create_issue',
  description: 'Create a new issue in a GitHub repository.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string' },
      repo: { type: 'string' },
      title: { type: 'string', description: 'Issue title' },
      body: { type: 'string', description: 'Issue body/description' },
      labels: { type: 'array', items: { type: 'string' }, description: 'Labels to add' },
    },
    required: ['owner', 'repo', 'title'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { owner, repo, title, body, labels } = input as any;
    const issue = await githubClient.createIssue(owner, repo, title, body, labels);
    return {
      content: `Created issue #${issue.number}: ${issue.title}\nURL: ${issue.html_url}`,
      evidence: issue.html_url,
    };
  },
};

export const githubListBranches: ToolDefinition = {
  name: 'github_list_branches',
  description: 'List branches in a GitHub repository.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string' },
      repo: { type: 'string' },
    },
    required: ['owner', 'repo'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { owner, repo } = input as { owner: string; repo: string };
    const result = await githubClient.listBranches(owner, repo);
    const branches = result.data.map((b: any) => b.name).join('\n');
    return {
      content: branches || 'No branches found.',
      evidence: `https://github.com/${owner}/${repo}/branches`,
    };
  },
};

export const githubListWorkflows: ToolDefinition = {
  name: 'github_list_workflow_runs',
  description: 'List recent CI/CD workflow runs (GitHub Actions) for a repository. Shows status, conclusion, and branch.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string' },
      repo: { type: 'string' },
    },
    required: ['owner', 'repo'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { owner, repo } = input as { owner: string; repo: string };
    const result = await githubClient.listWorkflowRuns(owner, repo);
    const runs = result.data.map((r: any) =>
      `${r.name} — ${r.status}/${r.conclusion || 'running'} on ${r.head_branch} (${r.created_at})`
    ).join('\n');
    return {
      content: runs || 'No workflow runs found.',
      evidence: `https://github.com/${owner}/${repo}/actions`,
    };
  },
};

export const githubGetFile: ToolDefinition = {
  name: 'github_get_file',
  description: 'Read the contents of a file from a GitHub repository.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      owner: { type: 'string' },
      repo: { type: 'string' },
      path: { type: 'string', description: 'File path in the repository' },
      ref: { type: 'string', description: 'Branch or commit SHA (defaults to main)' },
    },
    required: ['owner', 'repo', 'path'],
  },
  timeoutMs: 10000,
  handler: async (input) => {
    const { owner, repo, path, ref } = input as any;
    const result = await githubClient.getFileContents(owner, repo, path, ref);
    const file = result.data as any;
    if (file.type !== 'file') {
      return { content: `${path} is a ${file.type}, not a file.` };
    }
    const content = Buffer.from(file.content, 'base64').toString('utf-8');
    return {
      content: content.slice(0, 4000),
      evidence: `https://github.com/${owner}/${repo}/blob/${ref || 'main'}/${path}`,
    };
  },
};

export const githubTools: ToolDefinition[] = [
  githubGetRepo,
  githubListRepos,
  githubListIssues,
  githubGetIssue,
  githubCreateIssue,
  githubListPRs,
  githubGetPR,
  githubListCommits,
  githubListBranches,
  githubListWorkflows,
  githubGetFile,
  githubSearchCode,
];
