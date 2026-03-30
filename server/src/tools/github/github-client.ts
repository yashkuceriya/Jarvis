import { Octokit } from '@octokit/rest';
import { config } from '../../config.js';
import { createChildLogger } from '../../observability/logger.js';

const log = createChildLogger('github-client');

interface CacheEntry {
  etag: string;
  data: any;
  fetchedAt: Date;
}

class GitHubClient {
  private octokit: Octokit;
  private etagCache = new Map<string, CacheEntry>();

  constructor() {
    this.octokit = new Octokit({
      auth: config.githubToken,
      throttle: {
        onRateLimit: (retryAfter: number, options: any) => {
          log.warn({ retryAfter, endpoint: options.url }, 'Rate limit hit');
          return retryAfter <= 60; // Retry if wait is under 60s
        },
        onSecondaryRateLimit: (_retryAfter: number, options: any) => {
          log.warn({ endpoint: options.url }, 'Secondary rate limit hit');
          return false;
        },
      },
    });
  }

  async getRepo(owner: string, repo: string) {
    return this.cachedRequest(`repos/${owner}/${repo}`, () =>
      this.octokit.repos.get({ owner, repo })
    );
  }

  async listIssues(owner: string, repo: string, params: {
    state?: 'open' | 'closed' | 'all';
    labels?: string;
    per_page?: number;
  } = {}) {
    return this.cachedRequest(`repos/${owner}/${repo}/issues`, () =>
      this.octokit.issues.listForRepo({ owner, repo, per_page: 10, ...params })
    );
  }

  async getIssue(owner: string, repo: string, issueNumber: number) {
    return this.cachedRequest(`repos/${owner}/${repo}/issues/${issueNumber}`, () =>
      this.octokit.issues.get({ owner, repo, issue_number: issueNumber })
    );
  }

  async getIssueComments(owner: string, repo: string, issueNumber: number) {
    return this.cachedRequest(`repos/${owner}/${repo}/issues/${issueNumber}/comments`, () =>
      this.octokit.issues.listComments({ owner, repo, issue_number: issueNumber, per_page: 20 })
    );
  }

  async listPullRequests(owner: string, repo: string, params: {
    state?: 'open' | 'closed' | 'all';
    per_page?: number;
  } = {}) {
    return this.cachedRequest(`repos/${owner}/${repo}/pulls`, () =>
      this.octokit.pulls.list({ owner, repo, per_page: 10, ...params })
    );
  }

  async getPullRequest(owner: string, repo: string, prNumber: number) {
    return this.cachedRequest(`repos/${owner}/${repo}/pulls/${prNumber}`, () =>
      this.octokit.pulls.get({ owner, repo, pull_number: prNumber })
    );
  }

  async getPullRequestReviews(owner: string, repo: string, prNumber: number) {
    return this.cachedRequest(`repos/${owner}/${repo}/pulls/${prNumber}/reviews`, () =>
      this.octokit.pulls.listReviews({ owner, repo, pull_number: prNumber })
    );
  }

  async getFileContents(owner: string, repo: string, path: string, ref?: string) {
    return this.cachedRequest(`repos/${owner}/${repo}/contents/${path}`, () =>
      this.octokit.repos.getContent({ owner, repo, path, ref })
    );
  }

  async listUserRepos(username: string, perPage = 20) {
    const result = await this.octokit.repos.listForUser({ username, per_page: perPage, sort: 'updated' });
    return { data: result.data, fromCache: false, fetchedAt: new Date().toISOString() };
  }

  async listAuthenticatedUserRepos(perPage = 20) {
    const result = await this.octokit.repos.listForAuthenticatedUser({ per_page: perPage, sort: 'updated' });
    return { data: result.data, fromCache: false, fetchedAt: new Date().toISOString() };
  }

  async listCommits(owner: string, repo: string, perPage = 10) {
    const result = await this.octokit.repos.listCommits({ owner, repo, per_page: perPage });
    return { data: result.data, fromCache: false, fetchedAt: new Date().toISOString() };
  }

  async createIssue(owner: string, repo: string, title: string, body?: string, labels?: string[]) {
    const result = await this.octokit.issues.create({ owner, repo, title, body, labels });
    return result.data;
  }

  async listBranches(owner: string, repo: string) {
    const result = await this.octokit.repos.listBranches({ owner, repo, per_page: 30 });
    return { data: result.data, fromCache: false, fetchedAt: new Date().toISOString() };
  }

  async listWorkflowRuns(owner: string, repo: string) {
    const result = await this.octokit.actions.listWorkflowRunsForRepo({ owner, repo, per_page: 10 });
    return { data: result.data.workflow_runs, fromCache: false, fetchedAt: new Date().toISOString() };
  }

  async searchCode(query: string) {
    const result = await this.octokit.search.code({ q: query, per_page: 10 });
    return result.data;
  }

  async createIssueComment(owner: string, repo: string, issueNumber: number, body: string) {
    const result = await this.octokit.issues.createComment({
      owner, repo, issue_number: issueNumber, body,
    });
    return result.data;
  }

  private async cachedRequest(cacheKey: string, request: () => Promise<any>) {
    const cached = this.etagCache.get(cacheKey);

    try {
      const response = await request();
      const etag = response.headers?.etag;

      if (etag) {
        this.etagCache.set(cacheKey, {
          etag,
          data: response.data,
          fetchedAt: new Date(),
        });
      }

      return {
        data: response.data,
        fromCache: false,
        fetchedAt: new Date().toISOString(),
      };
    } catch (err: any) {
      // 304 Not Modified — use cached data
      if (err.status === 304 && cached) {
        log.debug({ cacheKey }, 'Using cached response (304)');
        return {
          data: cached.data,
          fromCache: true,
          fetchedAt: cached.fetchedAt.toISOString(),
        };
      }
      throw err;
    }
  }
}

export const githubClient = new GitHubClient();
