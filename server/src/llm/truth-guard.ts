import { createChildLogger } from '../observability/logger.js';

const log = createChildLogger('truth-guard');

export interface EvidenceEntry {
  toolName: string;
  toolCallId: string;
  sourceUrl?: string;
  snippet: string;
}

export interface TruthCheckResult {
  grounded: boolean;
  evidenceCount: number;
  toolsUsed: string[];
  violations: string[];
}

// Tracks evidence from tool calls during a single interaction turn
// and enforces truth constraints on the response
export class TruthGuard {
  private evidence: EvidenceEntry[] = [];
  private preferences: string[] = [];
  private toolsInvoked: Set<string> = new Set();

  addEvidence(entry: EvidenceEntry) {
    this.evidence.push(entry);
    this.toolsInvoked.add(entry.toolName);
  }

  setPreferences(prefs: string[]) {
    this.preferences = prefs;
  }

  getEvidenceMap(): EvidenceEntry[] {
    return [...this.evidence];
  }

  hasEvidence(): boolean {
    return this.evidence.length > 0;
  }

  // Check if the response is grounded in tool evidence
  checkGrounding(responseText: string): TruthCheckResult {
    const result: TruthCheckResult = {
      grounded: this.evidence.length > 0,
      evidenceCount: this.evidence.length,
      toolsUsed: [...this.toolsInvoked],
      violations: [],
    };

    // Check preference violations
    result.violations.push(...this.checkPreferences(responseText));

    // Detect potential hallucination patterns in responses that had no tool calls
    if (this.evidence.length === 0 && this.containsFactualClaims(responseText)) {
      result.grounded = false;
      log.warn({ responseSnippet: responseText.slice(0, 100) },
        'Response contains factual claims without tool evidence');
    }

    log.info({
      grounded: result.grounded,
      evidenceCount: result.evidenceCount,
      toolsUsed: result.toolsUsed,
      violationCount: result.violations.length,
    }, 'Truth check complete');

    return result;
  }

  // Heuristic: does the response contain patterns that suggest factual claims?
  private containsFactualClaims(text: string): boolean {
    const lower = text.toLowerCase();
    const factualPatterns = [
      /there (?:are|is|were) \d+/i,             // "there are 5 issues"
      /(?:pr|issue|pull request) #\d+/i,        // "PR #123"
      /https?:\/\/\S+/i,                         // URLs
      /\d+\.\d+\.\d+/,                           // version numbers
      /(?:merged|deployed|released) (?:on|at)/i, // deployment claims
      /\d+ (?:files?|commits?|changes?) /i,      // diff stats
    ];
    return factualPatterns.some(p => p.test(lower));
  }

  checkPreferences(responseText: string): string[] {
    const violations: string[] = [];
    for (const pref of this.preferences) {
      const lower = pref.toLowerCase();
      if (lower.startsWith('never mention') || lower.startsWith('never recommend')) {
        const subject = pref.replace(/^never (mention|recommend)\s+/i, '').trim();
        if (responseText.toLowerCase().includes(subject.toLowerCase())) {
          violations.push(`Response mentions "${subject}" which violates preference: "${pref}"`);
        }
      }
    }
    if (violations.length > 0) {
      log.warn({ violations }, 'Preference violations detected');
    }
    return violations;
  }

  reset() {
    this.evidence = [];
    this.toolsInvoked.clear();
  }
}
