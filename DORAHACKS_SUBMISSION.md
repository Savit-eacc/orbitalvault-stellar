# DoraHacks Submission Packet: OrbitalVault v2.1

**Hackathon:** Stellar Hacks: Full Orbit (`https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail`)
**Deadline:** January 1, 2027 (09:00 UTC)
**Live Demo:** https://savit-eacc.github.io/orbitalvault-stellar/
**GitHub Repo:** https://github.com/Savit-eacc/orbitalvault-stellar

*(All copy-paste text below uses zero em-dashes and zero en-dashes.)*

---

## Project Name
OrbitalVault v2.1

## Tagline (One Liner)
Zero-custody multi-milestone and 2-of-3 arbitrated dispute escrow powered natively by Stellar Layer 1 with SHA-256 Memo.hash proofs and atomic accountMerge reserve sweeps.

## Full Description (Copy-Paste)
Independent freelancers and small contractors lose 5% to 10% in platform escrow fees and wait days for payout holds. OrbitalVault v2.1 eliminates custodial escrow completely using three native Stellar Layer-1 primitives running directly in the browser with zero backend server, zero smart-contract exploits, and 5-second finality at 0.00001 XLM per operation.

Three native Layer-1 escrow modes (zero orphaned dust accounts):
1. Mode A (Atomic Multi-Milestone Batch + Live Auto-Expiry Reclaim): Locks 1 to 5 time-locked Claimable Balances in one atomic transaction anchored to a SHA-256 deliverable spec hash via Memo.hash. Post-deadline, Freelancer claims are blocked on-chain and Buyer reclaims 100% trustlessly.
2. Mode B (2-of-2 Bilateral Vault + Atomic Reserve Sweep): Dedicated vault enforcing thresholds of 2. Unilateral spend attempts fail on-chain (tx_bad_auth). Co-signed release atomically pays Freelancer, drops signer, lowers thresholds, and calls accountMerge returning 100% of the ~2.0 XLM reserve to Buyer.
3. Mode C (2-of-3 Arbitrated Dispute Vault + Atomic 5-Op Reserve Sweep): Permanently neuters the vault master key (masterWeight = 0) and installs Buyer, Freelancer, and Neutral Arbiter as equal weight-1 signers with threshold 2. Any 2 parties can settle or refund while atomically removing all signers, zeroing thresholds, and sweeping the ~3.0 XLM reserve cleanly back to Buyer.

Built-in judge verification tools:
- Live 4-stage settlement pipeline tracker.
- Live Horizon Vault Signer Inspector (real consensus-verified masterWeight, thresholds, subentryCount, and signer keys).
- Live "Simulate Solo Attack (Prove tx_bad_auth)" button.
- 15-second live expiry option so judges can watch timeout auto-reclaim unlock in real time.
- Optional Freighter wallet extension connect & XDR signing.
- 1-click Audit Receipt JSON export and zero external CDN JavaScript (482.3 KB esbuild bundle).

## How Judges Can Test Live in 45 Seconds
1. Open https://savit-eacc.github.io/orbitalvault-stellar/
2. Click "Generate & Fund 3 Parties" to fund Buyer, Freelancer, and Neutral Arbiter via Friendbot.
3. For Mode A expiry demo: select "15 seconds (Live Expiry & Refund Demo)", lock the batch, wait 15 seconds, watch the countdown flip, try Claim (blocked on-chain), then click Reclaim (Buyer gets 100% back).
4. For Mode C dispute demo: pick "C: 2-of-3", lock on-chain, inspect masterWeight=0 in the live Signer Inspector, click "Simulate Solo Attack" to prove tx_bad_auth live, then execute "Freelancer + Arbiter (Dispute -> Freelancer)" and watch the accountMerge sweep close the vault cleanly with zero dust remaining.

## Verified Live Testnet Proof (`npm test` -> 4 / 4 PASS)
- Mode A Batch Create: https://stellar.expert/explorer/testnet/tx/a9c7d546956e8d990498a4d9d092fbd38c3b7af5b5d53973433b825b7ee7e06b
- Mode A Milestone 1 Claim: https://stellar.expert/explorer/testnet/tx/3e4dc7a44de83f333e150cd241c2aa99299412e79bd6385ea6ffd53796c32942
- Mode A Expiry Create (12s): https://stellar.expert/explorer/testnet/tx/a224a3625f5da7a20536f76992706de8a33385dab8fd59e0596d4bed97fdcb12
- Mode A Post-Expiry Buyer Reclaim: https://stellar.expert/explorer/testnet/tx/bcbc88cd3416ea939865e3cc1f7ac3a6a9628c79b833d410124778daf01f865e
- Mode B 2-of-2 Vault Create: https://stellar.expert/explorer/testnet/tx/91f8e0734dd791f6470bce18ea23df8bea967aa88383c8d61463b809213869e4
- Mode B Co-Signed Release + Atomic Reserve Sweep: https://stellar.expert/explorer/testnet/tx/f11f1118116a2ea3c85137a5e7ccddabe1ac4fde12a726107a8d1e0c9bbca33e
- Mode C 2-of-3 Arbitrated Vault (masterWeight=0): https://stellar.expert/explorer/testnet/tx/588176662629ef1c85a531d06f8ff0f4b9aaa957d2b7b13d12ed5cf2e882f694
- Mode C Freelancer+Arbiter Payout + Atomic 5-Op Sweep: https://stellar.expert/explorer/testnet/tx/ff3ddad2d41b475c030dd6f31e4366bf5a2c772349b4e0cb4506d2fcd55e1eea

## Local Verification
Run `npm install && npm test` inside the repository to reproduce all 4 live Stellar Testnet integration tests, post-expiry claim rejections, tx_bad_auth rejections, and accountMerge vault closures.
