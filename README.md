# OrbitalVault v2.0

Zero-custody milestone and arbitrated dispute escrow built directly on **Stellar Layer 1** for freelancers, small agencies, and independent contractors. Built for **Stellar Hacks: Full Orbit** on DoraHacks.

- **Live Demo (GitHub Pages):** https://savit-eacc.github.io/orbitalvault-stellar/
- **Repository:** https://github.com/Savit-eacc/orbitalvault-stellar
- **Network:** Stellar Testnet (`https://horizon-testnet.stellar.org`)

## Three Native Layer-1 Escrow Modes

1. **Mode A: Atomic Multi-Milestone Batch (`createMilestoneBatch` / `claimMilestone` / `reclaimExpiredMilestone`)**
   - Locks 1 to 5 time-locked Claimable Balances in one atomic transaction with one fee envelope and a SHA-256 deliverable spec hash anchored via `Memo.hash`.
2. **Mode B: 2-of-2 Co-Signed Bilateral Vault (`createMultisigVault` / `releaseMultisigPayment`)**
   - Dedicated vault account with `low/med/highThreshold = 2`, vault key weight `1`, Freelancer signer weight `1`. Single-signature attempts fail on-chain with `tx_bad_auth`.
3. **Mode C: 2-of-3 Arbitrated Dispute Vault (`createArbitratedVault` / `releaseArbitratedVault`)**
   - Permanently neuters the vault master key (`masterWeight = 0`) and installs three equal-weight ed25519 signers (Buyer, Freelancer, Arbiter) with `thresholds = 2`. Supports happy-path settlement (Buyer + Freelancer), dispute payout (Freelancer + Arbiter), or refund (Buyer + Arbiter), stamping resolution notes on-chain with `Memo.hash`.

Also includes optional **Freighter wallet extension** helpers (`detectFreighter`, `connectFreighter`, `buildUnsignedMilestoneXdr`, `submitSignedXdr`) and **1-click Audit Receipt JSON export** in the UI.

## Verified Live Stellar Testnet Transactions (`npm test` -> `3 / 3 PASS`)

- **Mode A Atomic Batch Create (`Memo.hash`: `568317a07f864e98e5e4044be965c04b1d01f145a7bf9abea4cb2dc331a0b669`):** https://stellar.expert/explorer/testnet/tx/9cdd68c64603d707b1e62ef66c5101e99850c08e56ea861ffdc552e2b4ec2234
- **Mode A Milestone 1 Claim:** https://stellar.expert/explorer/testnet/tx/5e5e45082617bbb2e4692bf1f111f525e05480fb974991a7a74ce67b2eb29116
- **Mode B 2-of-2 Vault Create (`tx_bad_auth` rejected on solo signer):** https://stellar.expert/explorer/testnet/tx/03ace259f2ff49e513c7b11e80cd9f4cf97b41c2794b96b242f9e0fade0190e6
- **Mode B 2-of-2 Co-Signed Release:** https://stellar.expert/explorer/testnet/tx/4dbd7151b0291506ca897df316bb8a6db96840724c33eedc5139407a5e3855f3
- **Mode C 2-of-3 Arbitrated Vault (`masterWeight=0`, `Memo.hash`: `05522063b57fcf156c8c07ed1c203446fcd4cc02e4d8691eabefdbef62bec4e3`):** https://stellar.expert/explorer/testnet/tx/f199355934c8a2f303b5cba8dfaea45127ba9d97a84e143756412a66bb010893
- **Mode C Freelancer + Arbiter Dispute Resolution:** https://stellar.expert/explorer/testnet/tx/0e8bd9c88cac077d085ab72eda53e73b21e7c0f76b78f42def2e25de68761c

## Run & Verify Locally

```bash
npm install
npm test          # 3/3 live Stellar Testnet integration tests + tx_bad_auth checks
npm run build     # esbuild bundle -> dist/orbitalvault.bundle.js (479.7 KB)
```

## Safety Note

OrbitalVault runs exclusively on **Stellar Testnet** for demonstration purposes. Do not paste mainnet secret keys into any browser demo.
