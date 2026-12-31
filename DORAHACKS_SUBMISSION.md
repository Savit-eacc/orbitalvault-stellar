# DoraHacks Submission Packet: OrbitalVault v2.0

**Hackathon:** Stellar Hacks: Full Orbit (`https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail`)
**Deadline:** January 1, 2027 (09:00 UTC)
**Live Demo:** https://savit-eacc.github.io/orbitalvault-stellar/
**GitHub Repo:** https://github.com/Savit-eacc/orbitalvault-stellar

*(All copy-paste text below uses zero em-dashes and zero en-dashes.)*

---

## Project Name
OrbitalVault v2.0

## Tagline (One Liner)
Zero-custody multi-milestone and 2-of-3 arbitrated dispute escrow powered natively by Stellar Layer 1 with SHA-256 Memo.hash proof anchoring.

## Full Description (Copy-Paste)
Independent freelancers and small contractors regularly lose 5% to 10% in platform escrow fees and wait days for payout holds. OrbitalVault v2.0 replaces custodial escrow with three native Stellar Layer-1 primitives running directly in the browser with zero backend server, zero smart-contract custodian, and 5-second finality at 0.00001 XLM per operation.

Three native Layer-1 escrow modes:
1. Mode A (Atomic Multi-Milestone Batch): Locks 1 to 5 time-locked Claimable Balances inside a single atomic Stellar transaction using predicateBeforeRelativeTime and predicateNot, anchored to a SHA-256 hash of the deliverable specification via Memo.hash.
2. Mode B (2-of-2 Bilateral Multi-Sig Vault): Creates a dedicated vault account enforcing low, med, and high thresholds of 2 with buyer/vault key weight 1 and freelancer signer weight 1. Single-signature attempts fail on-chain (tx_bad_auth).
3. Mode C (2-of-3 Arbitrated Dispute Vault): Permanently neuters the vault master key (masterWeight = 0) and installs Buyer, Freelancer, and Neutral Arbiter as equal weight-1 signers with threshold 2. Normal delivery settles with Buyer + Freelancer; disputes resolve cleanly with Freelancer + Arbiter payout or Buyer + Arbiter refund, stamping the resolution note hash into Memo.hash.

Extras built in:
- Optional Freighter wallet extension integration (with 1-click Friendbot Testnet accounts for zero-friction judge testing).
- Live Web Crypto SHA-256 deliverable proof preview before signing.
- 1-click Audit Receipt JSON export bundling every live transaction hash, ledger number, proof hash, and Stellar Expert URL.
- Zero external CDN JavaScript (single minified esbuild bundle).

## How Judges Can Test Live in 45 Seconds
1. Open https://savit-eacc.github.io/orbitalvault-stellar/
2. Click "Generate & Fund 3 Parties" to fund Buyer, Freelancer, and Neutral Arbiter via Friendbot.
3. Select Mode A (Atomic Batch), Mode B (2-of-2 Vault), or Mode C (2-of-3 Arbitrated Vault), edit the deliverable spec to watch the SHA-256 Memo.hash update live, and click "Lock on Stellar Testnet".
4. In Step 03, settle (or choose Freelancer + Arbiter to simulate a dispute payout in Mode C), verify live balances, click any Stellar Expert link, and click "Export Audit Receipt JSON".

## Verified Live Testnet Proof (From `npm test` -> 3 / 3 PASS)
- Mode A Atomic Batch Create (Memo.hash 568317a07f864e98e5e4044be965c04b1d01f145a7bf9abea4cb2dc331a0b669): https://stellar.expert/explorer/testnet/tx/9cdd68c64603d707b1e62ef66c5101e99850c08e56ea861ffdc552e2b4ec2234
- Mode A Claim Milestone 1: https://stellar.expert/explorer/testnet/tx/5e5e45082617bbb2e4692bf1f111f525e05480fb974991a7a74ce67b2eb29116
- Mode B 2-of-2 Vault Create (solo signer rejected with tx_bad_auth): https://stellar.expert/explorer/testnet/tx/03ace259f2ff49e513c7b11e80cd9f4cf97b41c2794b96b242f9e0fade0190e6
- Mode B 2-of-2 Co-Signed Release: https://stellar.expert/explorer/testnet/tx/4dbd7151b0291506ca897df316bb8a6db96840724c33eedc5139407a5e3855f3
- Mode C 2-of-3 Arbitrated Vault (masterWeight=0, Memo.hash 05522063b57fcf156c8c07ed1c203446fcd4cc02e4d8691eabefdbef62bec4e3): https://stellar.expert/explorer/testnet/tx/f199355934c8a2f303b5cba8dfaea45127ba9d97a84e143756412a66bb010893
- Mode C Freelancer + Arbiter Dispute Resolution: https://stellar.expert/explorer/testnet/tx/0e8bd9c88cac077d085ab72eda53e73b21e7c0f76b78f42def2e25de68761c

## Local Verification
Run `npm install && npm test` inside the repository to reproduce all 3 live Stellar Testnet integration tests and on-chain tx_bad_auth rejections.
