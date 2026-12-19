# Contract Pack 02 — Staking + Vesting + MultiSig

Built Dec 19, 2026. Solidity ^0.8.20, self-contained, deploys unchanged on
Ethereum, BNB Smart Chain, Avalanche C-Chain, Base, and Polygon.

Pack 01 (escrow / royalty splitter / token) proved the basics.
Pack 02 is the senior-pattern pack: the three contracts that show up in
production DeFi, team treasuries, and investor token schedules.

## The contracts

### 1. StakingVault.sol
Synthetix-style staking with the reward-per-token accumulator pattern.
- Stake one ERC-20, earn rewards pro-rata by pool share × time
- Owner funds a reward period (`notifyRewardAmount` + `setRewardsDuration`)
- `stake` / `withdraw` / `getReward` / `exit`, reentrancy lock, CEI throughout

### 2. TokenVesting.sol
Linear vesting with a cliff, for one beneficiary.
- Nothing releasable before the cliff, linear unlock after, full at duration end
- `revoke()` — owner recovers the unvested remainder; the beneficiary keeps
  everything already vested (vested amount is frozen at revoke, still claimable)

### 3. MultiSigWallet.sol
Classic M-of-N multisig (tested 2-of-3).
- Owners submit → confirm → execute; confirmations can be revoked pre-execution
- Executed flag is set before the external call; no owner can move funds alone

### MockERC20.sol
Mintable test token used by the test suite. Test-only, not for production.

## Demo front-end (`frontend/`)
A working staking dApp UI for StakingVault: MetaMask connect, live balances
(wallet / staked / rewards earned / total staked), stake with automatic
approve, withdraw, claim rewards, and full exit. Static HTML + ethers v6 —
open `frontend/index.html`, deploy StakingVault + a token on a testnet
(Sepolia / BNB Testnet / Base Sepolia), paste the addresses, and stake.

## Tests
`npm install && npm test` — **23/23 checks pass** (solc 0.8.20, Ganache, ethers v6).
See TEST-REPORT.md. Functional + access-control tests, not an audit.

## Security notes
Templates, NOT audited production contracts. Before holding real funds at
scale: independent audit, multisig for owner keys, timelock on admin actions.

## Status
- [x] Written, self-contained
- [x] Compile clean, solc 0.8.20
- [x] Tested Dec 19, 2026 — 23/23 pass
- [x] Published to GitHub Dec 19, 2026
- [x] Demo staking front-end (MetaMask) added Dec 19, 2026
- [ ] Testnet deployment — owner's wallet step
