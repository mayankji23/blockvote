# Contributing to BlockVote

BlockVote is an educational prototype of blockchain e-voting. Contributions
that make it clearer, better tested, or more correct as a learning project
are welcome. Please keep in mind what it is not: it is not suitable for real
elections, votes are public and not anonymous, and changes should not claim
otherwise. The disclaimer in the README and the frontend footer must stay.

## Getting set up

Follow the Setup section of the [README](README.md): install dependencies
in the root and in `frontend/`, start `npx hardhat node`, run
`npm run deploy`, then start the frontend. Remember that restarting the
Hardhat node wipes chain state, so redeploy after every restart.

No environment variables are needed — the project runs entirely against a
local Hardhat chain (ID 31337). Never commit real private keys or secrets;
the only keys that belong in this project are Hardhat's well-known public
test keys, labelled as local-only.

## Making changes

- **Contract changes** (`contracts/BlockVote.sol`) should come with tests in
  `test/BlockVote.test.js`. If you change the contract's interface, redeploy
  so `frontend/lib/BlockVote.json` (ABI) and
  `frontend/lib/deployed-address.json` are regenerated, and update the
  frontend code that calls it.
- **Frontend changes** live in `frontend/` (Next.js 14 App Router,
  TypeScript strict mode, Tailwind). Contract access goes through
  `frontend/lib/ethers.ts` — please reuse its helpers instead of wiring up
  providers inline in pages.
- Keep the election rules enforced in the contract, not just in the UI.
  Frontend checks are for user experience; the contract is the source of
  truth.
- Match the existing code style. There is no linter configured, so keep
  formatting consistent with the file you are editing.

## Before you open a pull request

Run the checks that apply to your change:

```bash
npm test                       # 29 Hardhat contract tests (root)
npm run test:e2e               # 14 end-to-end checks; needs a running
                               # node and a fresh deployment (root)
cd frontend && npm run build   # frontend production build
```

All three should pass. In the pull request description, say what changed
and why, and note if the change affects the contract interface, the
deployment flow, or any documented behaviour (for example the
earliest-added tie-break in `getWinner()`). Update the README or
[ARCHITECTURE.md](ARCHITECTURE.md) when behaviour they describe changes.

## Reporting issues

Bug reports are most useful with: what you did (which page or command),
what you expected, what actually happened (including any contract revert
message or console error), and whether the Hardhat node had been restarted
since the last deploy — a stale deployment after a node restart is the most
common cause of confusing behaviour.
