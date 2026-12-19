# Contract Pack 02 — Test Report

**Run:** Dec 19, 2026 · solc 0.8.20 · local Ganache chain · ethers v6
**Result: 23 passed, 0 failed** (`npm install && npm test`)

## What was exercised
- **StakingVault (9 checks):** stake 0 reverts; stake/total accounting; sole staker earns ~50 tokens in 50s at 1/sec funded rate; reward claim pays out; double claim reverts; partial withdraw; over-withdraw reverts; non-owner funding reverts.
- **TokenVesting (7 checks):** zero releasable before cliff; early release reverts; ~60% releasable at 60% of duration; beneficiary receives vested tokens; non-owner revoke reverts; owner recovers ~50% unvested on revoke at the halfway point; beneficiary still claims his frozen ~50% vested after revoke.
- **MultiSigWallet (7 checks):** ETH funding; non-owner submit reverts; execute with 1 of 2 confirmations reverts; double-confirm reverts; 2-of-3 execution pays recipient exactly 1 ETH; re-execution reverts; confirmation revocation returns count to 0.

## Honest scope
Functional + access-control tests on a local chain. Not an independent audit;
no fuzzing, invariant testing, or mainnet conditions. Templates stay
"not audited — no real funds at scale until audit + multisig" per the README.
