import { TokenGovernance } from '../tokenGovernance';

describe('TokenGovernance', () => {
  it('creates a proposal in the open state', () => {
    const gov = new TokenGovernance();
    const proposal = gov.createProposal('p1', 'raise the fee');
    expect(proposal.status).toBe('open');
    expect(gov.getProposal('p1')).toEqual(proposal);
  });

  it('rejects creating a proposal with a duplicate id', () => {
    const gov = new TokenGovernance();
    gov.createProposal('p1', 'raise the fee');
    expect(() => gov.createProposal('p1', 'again')).toThrow();
  });

  it('tallies votes for and against', () => {
    const gov = new TokenGovernance();
    gov.createProposal('p1', 'raise the fee');
    gov.vote('p1', 'alice', true, 10);
    gov.vote('p1', 'bob', false, 4);
    const proposal = gov.getProposal('p1')!;
    expect(proposal.votesFor).toBe(10);
    expect(proposal.votesAgainst).toBe(4);
  });

  it('rejects a double vote from the same account', () => {
    const gov = new TokenGovernance();
    gov.createProposal('p1', 'raise the fee');
    gov.vote('p1', 'alice', true, 10);
    expect(() => gov.vote('p1', 'alice', false, 5)).toThrow();
  });

  it('closeVoting marks a majority-for proposal as passed', () => {
    const gov = new TokenGovernance();
    gov.createProposal('p1', 'raise the fee');
    gov.vote('p1', 'alice', true, 10);
    gov.vote('p1', 'bob', false, 4);
    const proposal = gov.closeVoting('p1');
    expect(proposal.status).toBe('passed');
  });

  it('closeVoting marks a majority-against proposal as rejected', () => {
    const gov = new TokenGovernance();
    gov.createProposal('p1', 'raise the fee');
    gov.vote('p1', 'alice', false, 10);
    gov.vote('p1', 'bob', true, 4);
    const proposal = gov.closeVoting('p1');
    expect(proposal.status).toBe('rejected');
  });

  it('execute requires the proposal to have passed first', () => {
    const gov = new TokenGovernance();
    gov.createProposal('p1', 'raise the fee');
    gov.vote('p1', 'alice', true, 10);
    gov.closeVoting('p1');
    expect(gov.execute('p1').status).toBe('executed');

    gov.createProposal('p2', 'rejected one');
    gov.vote('p2', 'alice', false, 10);
    gov.closeVoting('p2');
    expect(() => gov.execute('p2')).toThrow();
  });
});
