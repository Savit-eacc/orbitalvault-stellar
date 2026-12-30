# OrbitalVault

Zero-custody milestone escrow built directly on **Stellar Layer 1** for freelancers, small agencies, and independent contractors. Built for **Stellar Hacks: Full Orbit** on DoraHacks.

- **Live Demo (GitHub Pages):** https://savit-eacc.github.io/orbitalvault-stellar/
- **Repository:** https://github.com/Savit-eacc/orbitalvault-stellar
- **Network:** Stellar Testnet (`https://horizon-testnet.stellar.org`)

## Why Native Stellar Instead of a Custom Escrow Server

Independent contractors lose 3% to 10% in platform fees and wait days for payout holds. OrbitalVault eliminates the custodian by exposing two native Layer-1 Stellar primitives directly in the browser with zero backend:

1. **Mode A: Time-Locked Claimable Balance (`createMilestoneEscrow` / `claimMilestone` / `reclaimExpiredMilestone`)**
   - Uses `Operation.createClaimableBalance` with two opposing native predicates:
     - **Freelancer:** `Claimant.predicateBeforeRelativeTime(timeoutSeconds)`
     - **Buyer (auto-refund):** `Claimant.predicateNot(Claimant.predicateBeforeRelativeTime(timeoutSeconds))`
   - Neither party relies on a third-party arbiter or off-chain cron job.
2. **Mode B: 2-of-2 Co-Signed Multi-Sig Vault (`createMultisigVault` / `releaseMultisigPayment`)**
   - Creates a dedicated vault account and sets `lowThreshold = medThreshold = highThreshold = 2` with Buyer/vault master weight `1` and Freelancer signer weight `1`.
   - Single-signature spend attempts fail on-chain with `tx_bad_auth`. Release requires both parties to co-sign.

## Quick Verification

```bash
npm install
npm test          # Runs real live Stellar Testnet integration tests (both modes + tx_bad_auth check)
npm run build     # Bundles src/browser.mjs into dist/orbitalvault.bundle.js via esbuild
```

## Verified Live Stellar Testnet Transactions (from `npm test`)

- **Mode A Create (Time-Locked Claimable Balance):** https://stellar.expert/explorer/testnet/tx/c09d4447940547f9b8f562fe4e2507b2154d23b3bc436e927e68d92d64cdea36
- **Mode A Claim (Freelancer Settlement):** https://stellar.expert/explorer/testnet/tx/6116f6e264515fab2fc67bf2413ea47aa7a7980b8621af10fa32ede9b9d4024f
- **Mode B Vault Create (2-of-2 Multi-Sig, `medThreshold=2`):** https://stellar.expert/explorer/testnet/tx/3238278167cf425bfc61763ac89b203e7d67a42e85946bd8efceb1699b8b9a27
- **Mode B Co-Signed Release:** https://stellar.expert/explorer/testnet/tx/40768ba8f1a10f7d547c370f87360cf50fedab4d47bd2f2b4ecb5825e45b2259

## File Structure

- `src/escrow.mjs`: Pure Stellar SDK (`@stellar/stellar-sdk`) escrow primitives for Horizon Testnet.
- `src/browser.mjs`: Browser bundle entry point compiled into `dist/orbitalvault.bundle.js`.
- `test/escrow.test.mjs`: Live Stellar Testnet integration tests covering Claimable Balance creation/claim and 2-of-2 Multi-Sig vault creation, unauthorized single-signer rejection, and co-signed release.
- `index.html`: Zero-backend quiet-luxury web interface with live Friendbot funding, escrow locking, settlement, and direct Stellar Expert links.
- `DORAHACKS_SUBMISSION.md`: Copy-paste submission text and judge walkthrough.

## Safety Note

OrbitalVault runs exclusively on **Stellar Testnet** for demonstration purposes. Do not paste mainnet secret keys into any browser demo.
