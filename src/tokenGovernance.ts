export type ProposalStatus = 'open' | 'passed' | 'rejected' | 'executed';

export interface Proposal {
  id: string;
  description: string;
  votesFor: number;
  votesAgainst: number;
  status: ProposalStatus;
}

export interface GovernanceOptions {
  /** Fraction of total votes cast that must be "for" for a closed
   * proposal to pass. Defaults to 0.5 (simple majority). */
  passThreshold?: number;
}

/**
 * Client-side governance bookkeeping: tracks proposals and per-account
 * voting weight, tallies votes, and resolves a proposal's outcome once
 * closed. Mirrors the governance contract's accounting so UIs can show
 * live tallies without a round trip per vote.
 */
export class TokenGovernance {
  private readonly passThreshold: number;
  private readonly proposals = new Map<string, Proposal>();
  private readonly votesCast = new Map<string, Set<string>>();

  constructor(options: GovernanceOptions = {}) {
    const passThreshold = options.passThreshold ?? 0.5;
    if (passThreshold <= 0 || passThreshold > 1) {
      throw new Error('TokenGovernance: passThreshold must be in (0, 1]');
    }
    this.passThreshold = passThreshold;
  }

  /** Creates a new open proposal with the given `id`. Throws if `id` is
   * already in use. */
  createProposal(id: string, description: string): Proposal {
    if (this.proposals.has(id)) {
      throw new Error(`TokenGovernance: proposal "${id}" already exists`);
    }
    const proposal: Proposal = { id, description, votesFor: 0, votesAgainst: 0, status: 'open' };
    this.proposals.set(id, proposal);
    this.votesCast.set(id, new Set());
    return proposal;
  }

  /** Returns the proposal with `id`, if any. */
  getProposal(id: string): Proposal | undefined {
    return this.proposals.get(id);
  }

  /** Casts `weight` votes for or against `proposalId` on behalf of
   * `voter`. Throws if the proposal is missing, not open, or `voter` has
   * already voted on it. */
  vote(proposalId: string, voter: string, support: boolean, weight: number): void {
    const proposal = this.proposals.get(proposalId);
    if (!proposal) {
      throw new Error(`TokenGovernance: unknown proposal "${proposalId}"`);
    }
    if (proposal.status !== 'open') {
      throw new Error(`TokenGovernance: proposal "${proposalId}" is not open for voting`);
    }
    const voters = this.votesCast.get(proposalId)!;
    if (voters.has(voter)) {
      throw new Error(`TokenGovernance: "${voter}" has already voted on "${proposalId}"`);
    }
    voters.add(voter);
    if (support) {
      proposal.votesFor += weight;
    } else {
      proposal.votesAgainst += weight;
    }
  }

  /** Closes `proposalId`, deciding `passed` or `rejected` against
   * {@link GovernanceOptions.passThreshold}. Throws if already closed. */
  closeVoting(proposalId: string): Proposal {
    const proposal = this.proposals.get(proposalId);
    if (!proposal) {
      throw new Error(`TokenGovernance: unknown proposal "${proposalId}"`);
    }
    if (proposal.status !== 'open') {
      throw new Error(`TokenGovernance: proposal "${proposalId}" is already closed`);
    }
    const total = proposal.votesFor + proposal.votesAgainst;
    const forFraction = total === 0 ? 0 : proposal.votesFor / total;
    proposal.status = forFraction >= this.passThreshold ? 'passed' : 'rejected';
    return proposal;
  }

  /** Marks a `passed` proposal as `executed`. Throws if it hasn't passed. */
  execute(proposalId: string): Proposal {
    const proposal = this.proposals.get(proposalId);
    if (!proposal || proposal.status !== 'passed') {
      throw new Error(`TokenGovernance: proposal "${proposalId}" has not passed`);
    }
    proposal.status = 'executed';
    return proposal;
  }
}
