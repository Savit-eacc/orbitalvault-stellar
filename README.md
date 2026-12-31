# OrbitalVault v2.1

Zero-custody milestone and 2-of-3 arbitrated dispute escrow built directly on **Stellar Layer 1** for freelancers, small agencies, and independent contractors. Built for **Stellar Hacks: Full Orbit** on DoraHacks.

- **Live Demo (GitHub Pages):** https://savit-eacc.github.io/orbitalvault-stellar/
- **Repository:** https://github.com/Savit-eacc/orbitalvault-stellar
- **Network:** Stellar Testnet (`https://horizon-testnet.stellar.org`)

## Three Native Layer-1 Escrow Modes (Zero Dust, Zero Custody)

1. **Mode A: Atomic Multi-Milestone Batch + Live Auto-Expiry Reclaim**
   - `createMilestoneBatch` locks 1 to 5 time-locked Claimable Balances in one atomic transaction with SHA-256 deliverable proof anchored in `Memo.hash`.
   - Post-deadline, Freelancer claims are rejected by Stellar consensus and Buyer reclaims 100% trustlessly via `reclaimExpiredMilestone`.
2. **Mode B: 2-of-2 Bilateral Vault + Atomic `accountMerge` Reserve Sweep**
   - Dedicated vault with `low/med/highThreshold = 2`. Single-signature spends fail on-chain with `tx_bad_auth`.
   - Release atomically pays Freelancer, drops signer, lowers thresholds, and calls `accountMerge` returning 100% of the ~2.0 XLM reserve to Buyer (leaving zero orphaned accounts).
3. **Mode C: 2-of-3 Arbitrated Dispute Vault (`masterWeight = 0`) + Atomic Reserve Sweep**
   - Permanently neuters the vault master key (`masterWeight = 0`) and installs Buyer, Freelancer, and Neutral Arbiter as equal weight-1 signers with `thresholds = 2`.
   - Any 2 signers resolve delivery or disputes, atomically remove all 3 signers, zero thresholds, and sweep 100% of the ~3.0 XLM reserve back to Buyer in one 5-operation transaction.

Also includes live **Horizon Vault Signer Inspector** (`getVaultInspector`), live **Solo Attack Tester** (`testUnauthorizedSpend`), optional **Freighter Wallet signing** (`signAndSubmitWithFreighter`), and **1-click Audit Receipt JSON export**.

## Verified Live Stellar Testnet Transactions (`npm test` -> `4 / 4 PASS`)

- **Mode A Batch Create:** https://stellar.expert/explorer/testnet/tx/a9c7d546956e8d990498a4d9d092fbd38c3b7af5b5d53973433b825b7ee7e06b
- **Mode A Milestone 1 Claim:** https://stellar.expert/explorer/testnet/tx/3e4dc7a44de83f333e150cd241c2aa99299412e79bd6385ea6ffd53796c32942
- **Mode A Expiry Create (12s window):** https://stellar.expert/explorer/testnet/tx/a224a3625f5da7a20536f76992706de8a33385dab8fd59e0596d4bed97fdcb12
- **Mode A Post-Expiry Buyer Reclaim (claim blocked on-chain):** https://stellar.expert/explorer/testnet/tx/bcbc88cd3416ea939865e3cc1f7ac3a6a9628c79b833d410124778daf01f865e
- **Mode B 2-of-2 Vault Create:** https://stellar.expert/explorer/testnet/tx/91f8e0734dd791f6470bce18ea23df8bea967aa88383c8d61463b809213869e4
- **Mode B Co-Signed Release + Atomic `accountMerge` Reserve Sweep:** https://stellar.expert/explorer/testnet/tx/f11f1118116a2ea3c85137a5e7ccddabe1ac4fde12a726107a8d1e0c9bbca33e
- **Mode C 2-of-3 Arbitrated Vault (`masterWeight=0`):** https://stellar.expert/explorer/testnet/tx/588176662629ef1c85a531d06f8ff0f4b9aaa957d2b7b13d12ed5cf2e882f694
- **Mode C Freelancer+Arbiter Payout + Atomic 5-Op `accountMerge` Sweep:** https://stellar.expert/explorer/testnet/tx/ff3ddad2d41b475c030dd6f31e4366bf5a2c772349b4e0cb4506d2fcd55e1eea

## Run & Verify Locally

```bash
npm install
npm test          # 4/4 live Stellar Testnet E2E tests (batch, expiry reclaim, 2-of-2 sweep, 2-of-3 sweep)
npm run build     # esbuild bundle -> dist/orbitalvault.bundle.js (482.3 KB)
```

## Safety Note

OrbitalVault runs exclusively on **Stellar Testnet** for demonstration purposes. Do not paste mainnet secret keys into any browser demo.
