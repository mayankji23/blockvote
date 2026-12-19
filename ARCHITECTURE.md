# BlockVote Architecture

BlockVote is an educational blockchain e-voting prototype. There is no
backend server and no database: a single Solidity contract on a local
Hardhat chain is the source of truth, and a Next.js frontend talks to it
directly from the browser through Ethers v6 and MetaMask.

> **Not for real elections.** Votes are recorded publicly on-chain and are
> **not anonymous** — anyone can see which wallet address voted for which
> candidate. See [Security model and its limits](#security-model-and-its-limits).

## System overview

```text
┌──────────────────────────────────────────────────────────────┐
│ Browser                                                      │
│                                                              │
│  Next.js 14 frontend (frontend/)                             │
│    /          landing page, live election status             │
│    /admin     admin dashboard                                │
│    /vote      voter portal                                   │
│    /results   tallies, charts, Voted-event audit log         │
│                                                              │
│  frontend/lib/ethers.ts                                      │
│    - loads contract address + ABI (written by deploy script) │
│    - BrowserProvider over window.ethereum (MetaMask)         │
│    - chain check / switch-or-add for chain ID 31337          │
│    - maps contract revert reasons to readable messages       │
└───────────────┬──────────────────────────┬───────────────────┘
                │ reads (view calls,       │ writes (signed
                │ event queries) via       │ transactions)
                │ JsonRpcProvider          │ via MetaMask signer
                ▼                          ▼
┌──────────────────────────────────────────────────────────────┐
│ Hardhat local node — http://127.0.0.1:8545, chain ID 31337   │
│                                                              │
│  BlockVote.sol (Solidity 0.8.20)                             │
│    candidates, voter registry, election status, tallies,     │
│    events (CandidateAdded, VoterRegistered, ElectionOpened,  │
│    ElectionClosed, Voted)                                    │
└──────────────────────────────────────────────────────────────┘
```

Reads and writes take different paths. Pages fetch state (candidates,
status, results, `Voted` events) through a plain `JsonRpcProvider` pointed
at the local node, so they render even before a wallet is connected.
Anything that changes state goes through MetaMask: the page checks the
wallet is on chain 31337, gets a signer from the `BrowserProvider`, and
sends the transaction for the user to confirm. Pages re-poll the contract
every 10 seconds, so tallies and status stay roughly live without event
subscriptions.

## Smart contract design

`contracts/BlockVote.sol` is a single, dependency-free contract (no
OpenZeppelin imports). One deployment runs exactly one election.

### State

| State | Type | Notes |
| --- | --- | --- |
| `admin` | `address` | Set to the deployer (`msg.sender`) in the constructor; never changes afterwards |
| `electionStatus` | `ElectionStatus` enum | `NOT_STARTED`, `OPEN`, or `CLOSED` |
| `candidates` | `Candidate[]` (private) | Each entry: `id`, `name`, `description`, `voteCount`; `id` is the array index |
| `voters` | `mapping(address => Voter)` (private) | Each entry: `registered`, `hasVoted` |

### Roles

There are three roles, distinguished only by wallet address:

- **Admin** — the deployer. The `onlyAdmin` modifier gates
  `addCandidate`, `registerVoter`, `registerVoters`, `openElection`, and
  `closeElection`. There is no admin transfer or renounce function, so
  losing the admin key permanently locks election management for that
  deployment.
- **Registered voter** — any address the admin has registered. May call
  `vote(candidateId)` once while the election is open. The admin is not
  automatically a voter; the admin can vote only if also registered.
- **Anyone else** — can read all public state and events, but every write
  reverts.

The frontend mirrors this: `/admin` compares the connected account against
`contract.admin()` and shows read-only mode to everyone else, and `/vote`
checks `isRegistered` / `hasVoted` before enabling the vote buttons. These
UI checks are convenience only — the contract re-checks everything, and it
is the contract's checks that actually enforce the rules.

### Election state machine

```text
                openElection()               closeElection()
  NOT_STARTED ───────────────────▶ OPEN ───────────────────▶ CLOSED
  (constructor)   requires ≥1      voting allowed            terminal:
                  candidate        here only                 no reopen,
                                                             new election =
                                                             new deployment
```

Guards around the transitions and writes, exactly as implemented:

- `openElection` — admin only; reverts unless status is `NOT_STARTED` and
  at least one candidate exists. An election can therefore be opened only
  once.
- `closeElection` — admin only; reverts unless status is `OPEN`. Closing
  is permanent.
- `vote(candidateId)` — reverts unless status is `OPEN`, the sender is
  registered, the sender has not voted, and `candidateId` is in range.
  On success it sets `hasVoted`, increments the candidate's `voteCount`,
  and emits `Voted(voter, candidateId, timestamp)`. State is updated
  before the event is emitted and the function makes no external calls,
  so there is no reentrancy surface.
- `addCandidate(name, description)` — admin only; reverts only once the
  election is `CLOSED`, so candidates can still be added while voting is
  open (see limits below).
- `registerVoter(address)` — admin only; reverts if already registered.
- `registerVoters(address[])` — admin only; batch variant that silently
  skips already-registered addresses instead of reverting, so one
  duplicate does not fail the whole batch. Neither registration function
  checks the election status.

### Views and events

- `getCandidates()` and `getResults()` both return the full candidate
  array (they are currently identical; the frontend uses the former on
  `/`, `/admin`, `/vote` and the latter on `/results`).
- `getWinner()` scans the array and returns the highest `voteCount`; the
  comparison is strictly greater-than, so on a tie the earliest-added
  candidate wins. It can be called in any state — with zero votes it
  returns the first candidate — so the frontend labels it "Current Vote
  Leader" until the election is `CLOSED`, and only then "Official
  Election Winner".
- `getElectionStatus()`, `isRegistered(address)`, `hasVoted(address)`,
  and the auto-generated `admin()` / `electionStatus()` getters.
- Events: `CandidateAdded`, `VoterRegistered`, `ElectionOpened`,
  `ElectionClosed`, `Voted`. The `/results` page rebuilds its audit log
  by querying all `Voted` events from block 0 (`queryFilter`), which is
  practical on a fresh local chain but would not scale to a long-lived
  public deployment.

## Frontend ↔ contract flow

`frontend/lib/ethers.ts` is the only module that knows how to reach the
contract:

1. `getContractMetadata()` loads `frontend/lib/deployed-address.json`
   (contract address) and `frontend/lib/BlockVote.json` (ABI) — both
   written by the deploy script, see below.
2. `getContract(signerOrProvider)` builds an Ethers v6 `Contract` from
   that address and ABI, throwing a readable error if either is missing.
3. `checkIsCorrectChain()` / `switchOrAddLocalhostNetwork()` verify
   MetaMask is on chain 31337 (`0x7a69`) and offer to switch, adding the
   network (`wallet_addEthereumChain`, RPC `http://127.0.0.1:8545`) if
   MetaMask does not know it yet (error 4902).
4. `parseContractError()` translates revert reasons ("Already voted",
   "Not admin", …) and MetaMask rejections into plain-language messages.

A typical vote: the voter opens `/vote`, the page reads candidates,
status, and the connected account's registration/`hasVoted` flags via
`JsonRpcProvider`; on clicking vote it re-checks the chain, obtains the
MetaMask signer, calls `contract.vote(id)`, waits for the receipt, and
re-fetches state. Admin actions on `/admin` follow the same shape through
a shared handler.

One failure mode is handled explicitly: after the Hardhat node restarts,
the saved contract address points at empty space. Pages call
`provider.getCode(address)` and, if it returns `0x`, show a "contract not
found — redeploy" banner instead of misleading empty data.

## Local-chain deployment flow

Three processes, started in this order (see the README for commands):

```text
1. npx hardhat node          local chain, 20 pre-funded test accounts
        │
2. npm run deploy            scripts/deploy.ts:
        │                      - deploys BlockVote (account #0 = admin)
        │                      - writes frontend/lib/deployed-address.json
        │                      - copies the ABI from Hardhat artifacts to
        │                        frontend/lib/BlockVote.json
        │
3. cd frontend && npm run dev   Next.js on http://localhost:3000
```

The address/ABI JSON files are the hand-off between the Hardhat side and
the frontend side; the copies committed in this repository are from a
previous local run and are overwritten on every deploy.

**Restarting the node wipes all chain state.** `npx hardhat node` keeps
the chain in memory: stop it and the deployed contract, candidates,
voters, and votes are gone. The recovery is always the same — start the
node again, re-run `npm run deploy`, then use the frontend. (MetaMask may
also hold stale nonces after a restart; clearing the account's activity
data in MetaMask settings fixes stuck transactions.) A fresh election is
the same flow: because the lifecycle is one-way, a new election means a
new deployment.

There are no environment variables anywhere in the project: the RPC URL
(`http://127.0.0.1:8545`) and chain ID (31337) are hardcoded in
`hardhat.config.ts` and `frontend/lib/ethers.ts`, which is acceptable for
a local-only prototype but is the first thing that would need to change
for any other network.

## Testing architecture

- `test/BlockVote.test.js` — 29 Hardhat/Chai tests against the in-process
  Hardhat network (`npm test`): admin access control, candidate
  management, single/batch registration, lifecycle transitions, voting
  rules (unregistered, double vote, invalid candidate, before open /
  after close), tally increments, and winner tie-breaking.
- `scripts/e2e-test.ts` — 14 end-to-end checks (`npm run test:e2e`)
  against a live local node and a fresh deployment, exercising the same
  calls the frontend makes, including revert checks and `Voted` event
  queries. It mutates state (adds candidates, votes, closes the
  election), so it must run against a fresh deployment.

## Security model and its limits

What the contract does enforce:

- Only the admin can manage candidates, the voter list, and the election
  lifecycle (`onlyAdmin` on every management function).
- Only registered addresses can vote, at most once each, only while the
  election is `OPEN`, and only for an existing candidate.
- Tallies and the audit trail are on-chain: vote counts cannot be edited
  after the fact, and every vote leaves a `Voted` event.

What it deliberately does **not** provide — the honest limits:

- **Votes are not anonymous.** Each `Voted` event and transaction publicly
  links a wallet address to its chosen candidate. There is no secret
  ballot, no commit–reveal, no zero-knowledge proof, and therefore no
  coercion resistance: a voter can prove how they voted.
- **The admin is fully trusted.** The admin alone decides who is
  registered (there is no identity verification behind an address), can
  add candidates while voting is already open, and can register new
  voters at any time, including mid-election. Nothing on-chain stops a
  dishonest or careless admin from skewing the electorate.
- **One person ≠ one wallet.** "One vote per wallet" is enforced;
  "one vote per person" depends entirely on the admin's registration
  list.
- **No recovery paths.** No admin transfer, no voter deregistration, no
  reopening a closed election, no fixing a mistyped candidate. Mistakes
  mean redeploying.
- **Not built to scale.** `getCandidates`/`getResults`/`getWinner` and
  batch registration loop over unbounded arrays, and the results page
  scans events from block 0. Fine for a classroom-sized local demo;
  not viable for a large electorate on a public chain.
- **Local chain only, unaudited.** The project is designed and verified
  only against a local Hardhat node (chain 31337). It has not been
  audited and has not been deployed to any public network. The Hardhat
  test-account keys mentioned in the README are Hardhat's well-known
  public test keys for local use only and must never hold real funds.

In short: BlockVote demonstrates how a smart contract can enforce
election rules transparently. It does not solve ballot secrecy or voter
identity, which are the hard problems of real e-voting, and it must not
be used for any real election.
