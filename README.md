# BlockVote

A blockchain-based e-voting decentralized application (dApp) built as an
educational prototype. An admin manages candidates and registered voters,
voters cast one vote each from a MetaMask wallet, and results are read back
from a Solidity smart contract running on a local Hardhat chain.

> **Not for real elections.** BlockVote is a learning project. Votes are
> recorded publicly on-chain and are **not anonymous** — anyone can see which
> wallet address voted for which candidate. It has no secret ballot, no
> coercion resistance, and no identity verification beyond an admin-managed
> voter list. Do not use it for any real election.

## Features

- **Admin-only management** — only the contract deployer (the admin) can add
  candidates, register voters (single or batch), and open or close the
  election.
- **Election lifecycle** — the contract moves through
  `NOT_STARTED → OPEN → CLOSED`. Voting is only possible while `OPEN`, and an
  election can be opened only once, after at least one candidate exists.
- **One vote per wallet** — only registered voters can vote, each registered
  address can vote at most once, and invalid candidate IDs revert.
- **On-chain audit trail** — every vote emits a `Voted` event; the results
  page lists these events as a public transaction audit log.
- **Results and winner** — live vote counts with bar and pie charts
  (Recharts). `getWinner()` returns the highest-voted candidate; on a tie,
  the earliest-added candidate wins.
- **Wallet UX** — MetaMask connection, admin/voter role detection, and a
  prompt to switch to the local Hardhat network (chain ID 31337).

## Architecture and contract design

```text
Browser (Next.js frontend)
        │  Ethers v6 + MetaMask (window.ethereum)
        ▼
BlockVote.sol  ── deployed on ──▶  Hardhat local node (chain ID 31337)
```

There is no backend server or database: the smart contract is the source of
truth for candidates, voter registration, election status, and tallies.

`contracts/BlockVote.sol` (Solidity 0.8.20) contains:

- **State** — `admin` (set to the deployer in the constructor),
  `electionStatus`, a `Candidate[]` array (`id`, `name`, `description`,
  `voteCount`), and a `voters` mapping (`registered`, `hasVoted`).
- **Admin functions** (`onlyAdmin`) — `addCandidate`,
  `registerVoter`, `registerVoters` (batch, skips already-registered
  addresses), `openElection`, `closeElection`.
- **Voting** — `vote(candidateId)` checks the election is `OPEN`, the sender
  is registered, has not voted, and the candidate exists; then it marks the
  voter as voted, increments the tally, and emits `Voted`.
- **Views** — `getCandidates`, `getResults`, `getWinner` (earliest-added
  tie-break), `getElectionStatus`, `isRegistered`, `hasVoted`.
- **Events** — `CandidateAdded`, `VoterRegistered`, `ElectionOpened`,
  `ElectionClosed`, `Voted`.

The deploy script (`scripts/deploy.ts`) deploys the contract and writes the
deployed address and ABI into `frontend/lib/deployed-address.json` and
`frontend/lib/BlockVote.json`, which the frontend imports. The copies in this
repository are from a previous local deployment and are overwritten on every
deploy.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full design: contract state
and roles, the election state machine, the frontend↔contract flow, the
local deployment cycle, and the security model with its limits.

## Tech stack

| Layer | Technology |
| --- | --- |
| Smart contract | Solidity 0.8.20 |
| Contract tooling | Hardhat 2.x, Hardhat Toolbox, TypeChain |
| Web3 library | Ethers v6 |
| Frontend | Next.js 14 (App Router), React 18, TypeScript (strict mode) |
| Styling / charts | Tailwind CSS 3, Recharts |
| Wallet | MetaMask |
| Network | Local Hardhat node, chain ID 31337, RPC `http://127.0.0.1:8545` |

## Project structure

```text
blockvote/
├── contracts/
│   └── BlockVote.sol              # Voting smart contract
├── scripts/
│   ├── deploy.ts                  # Deploy + export address/ABI to frontend
│   └── e2e-test.ts                # End-to-end workflow checks (live local node)
├── test/
│   └── BlockVote.test.js          # Hardhat test suite (29 tests)
├── hardhat.config.ts              # Solidity 0.8.20, localhost network
├── package.json                   # Root (Hardhat) scripts and dependencies
├── package-lock.json
├── tsconfig.json                  # Root TypeScript config (strict)
├── .gitignore
├── LICENSE
├── README.md
├── ARCHITECTURE.md                # Design, state machine, security limits
├── CONTRIBUTING.md
└── frontend/                      # Next.js 14 App Router app
    ├── app/
    │   ├── layout.tsx             # Global layout (Navbar + Footer)
    │   ├── page.tsx               # Landing page with election status
    │   ├── globals.css            # Tailwind global styles
    │   ├── admin/page.tsx         # Admin dashboard
    │   ├── vote/page.tsx          # Voter portal
    │   └── results/page.tsx       # Charts, winner, Voted-event audit log
    ├── components/
    │   ├── Navbar.tsx             # Wallet connect + network switch
    │   └── Footer.tsx             # Disclaimer footer
    ├── lib/
    │   ├── ethers.ts              # Provider/contract helpers, chain checks
    │   ├── BlockVote.json         # Contract ABI (written by deploy script)
    │   └── deployed-address.json  # Contract address (written by deploy)
    ├── next.config.js
    ├── next-env.d.ts
    ├── postcss.config.js
    ├── tailwind.config.ts
    ├── tsconfig.json              # Frontend TypeScript config (strict)
    ├── package.json               # Frontend scripts and dependencies
    └── package-lock.json
```

## Setup

### Prerequisites

- Node.js 18.17 or newer and npm
- MetaMask browser extension

### 1. Install dependencies

From the repository root:

```bash
npm install --legacy-peer-deps
cd frontend
npm install --legacy-peer-deps
cd ..
```

### 2. Start the local chain (terminal 1)

```bash
npx hardhat node
```

Leave this running. It serves a local chain at `http://127.0.0.1:8545`
(chain ID 31337) with 20 pre-funded test accounts.

> **Restarting the node wipes all chain state.** Every time you restart
> `npx hardhat node`, the previously deployed contract, candidates, voters,
> and votes are gone, so you must redeploy (step 3) before using the
> frontend again. MetaMask may also complain about nonces after a restart;
> clear the account's activity data in MetaMask settings if transactions get
> stuck.

### 3. Deploy the contract (terminal 2)

```bash
npm run deploy
```

This deploys `BlockVote` to the local node and writes the address and ABI to
`frontend/lib/deployed-address.json` and `frontend/lib/BlockVote.json`. The
deploying account (Hardhat account #0) becomes the contract admin.

### 4. Start the frontend (terminal 3)

```bash
cd frontend
npm run dev
```

Open <http://localhost:3000>.

### 5. Configure MetaMask

Add a custom network in MetaMask:

| Field | Value |
| --- | --- |
| Network name | Localhost 8545 |
| RPC URL | `http://127.0.0.1:8545` |
| Chain ID | `31337` |
| Currency symbol | ETH |

(The frontend's "Switch to Localhost (31337)" button can also add/switch to
this network for you.)

Then import a Hardhat test account so you can sign transactions. Hardhat
prints the accounts and their private keys when the node starts; account #0
is the admin/deployer and account #1 works well as a test voter.

> **Local test keys only.** The private keys printed by `npx hardhat node`
> are Hardhat's well-known, publicly documented test keys for local chain
> 31337. They are the same for every Hardhat installation, hold no real
> funds, and must **never** be used on any real network or with real assets.
> For reference, account #0 is `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`
> with the public test key
> `0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80`, and
> account #1 is `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` with the public
> test key
> `0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d`.

### 6. Run a demo election

1. Connect MetaMask with account #0 and open `/admin`.
2. Add candidates, register voter addresses (for example account #1), then
   click **Open Election**.
3. Switch MetaMask to a registered voter account, open `/vote`, and cast a
   vote.
4. Open `/results` to see live tallies, charts, and the `Voted`-event audit
   log.
5. As admin, close the election from `/admin`; `/results` then shows the
   official winner.

## Testing

Contract test suite (runs on Hardhat's in-process network, no node needed):

```bash
npm test
```

End-to-end workflow checks against a live local node — start
`npx hardhat node`, run `npm run deploy` against a fresh deployment, then:

```bash
npm run test:e2e
```

Note that the end-to-end script performs real state changes (adds candidates,
registers voters, votes, closes the election), so run it against a fresh
deployment and redeploy before a manual demo.

Verified results:

- **29/29 Hardhat tests passing** — admin access control, candidate
  management, single and batch voter registration, election lifecycle,
  voting rules (unregistered voter, double voting, invalid candidate,
  voting before open / after close), tally increments, and winner
  tie-breaking.
- **14/14 end-to-end checks passing** — the full admin → voter → results
  workflow against a live local node, including revert checks and `Voted`
  event verification.
- **Clean production build** — `cd frontend && npm run build` completes
  successfully.

## Limitations and disclaimer

- **Educational prototype only — not for real elections.**
- Votes are public and linkable to wallet addresses; there is no secret
  ballot, anonymity, or coercion resistance.
- Voter eligibility is whatever the single admin registers; there is no
  identity verification, and the admin is fully trusted.
- One election per deployment, with a one-way lifecycle
  (`NOT_STARTED → OPEN → CLOSED`); a new election means a new deployment.
- Designed and verified only against a local Hardhat chain (31337). It has
  not been audited and has not been deployed to any public network.
- Ties are resolved in favour of the earliest-added candidate, which is a
  simple deterministic rule, not a fair tie-break procedure.

## Project status

Educational prototype, complete for its intended scope: the full
admin → voter → results workflow works end to end on a local Hardhat chain,
with 29/29 contract tests and 14/14 end-to-end checks passing and a clean
frontend production build (see Testing above). It is not deployed to any
public network and is not under active development as a product.

## Future work

Possible directions if the project is extended — none of these exist today:

- Ballot secrecy research: a commit–reveal scheme or zero-knowledge proofs
  so votes are not publicly linkable to wallets.
- Multiple elections per deployment instead of one election per deploy.
- Admin transfer, voter deregistration, and stricter lifecycle guards (for
  example, no new candidates or voter registrations once voting opens).
- Deployment to a public testnet, which would first require moving the
  hardcoded RPC URL and chain ID into configuration.
- Pagination or indexed event queries so results scale beyond a
  classroom-sized electorate.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Author

Mayank

## License

MIT — see [LICENSE](LICENSE).
