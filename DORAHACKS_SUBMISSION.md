# DoraHacks Submission Packet: OrbitalVault

**Hackathon:** Stellar Hacks: Full Orbit (`https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail`)
**Deadline:** January 1, 2027 (09:00 UTC)
**Live Demo:** https://savit-eacc.github.io/orbitalvault-stellar/
**GitHub Repo:** https://github.com/Savit-eacc/orbitalvault-stellar

*(All copy-paste text below uses zero em-dashes and zero en-dashes.)*

---

## Project Name
OrbitalVault

## Tagline (One Liner)
Zero-custody freelancer and contractor milestone escrow powered natively by Stellar Layer-1 Claimable Balances and 2-of-2 Multi-Sig Vaults.

## Full Description (Copy-Paste)
Independent freelancers and small contractors regularly face delayed invoices, disputed scopes, or 5% to 10% platform escrow fees. OrbitalVault removes the middleman completely by implementing two zero-custody escrow workflows directly on Stellar Layer 1 with zero backend server, zero smart-contract custodian, and roughly 5-second finality at 0.00001 XLM per operation.

How it works:
1. Time-Locked Claimable Balance (Mode A): A buyer locks XLM on-chain using Operation.createClaimableBalance with two native predicates relative to ledger close time. The freelancer can claim funds inside the delivery window via predicateBeforeRelativeTime. If the window expires unclaimed, the buyer automatically regains unconditional reclaim rights via predicateNot.
2. 2-of-2 Co-Signed Multi-Sig Vault (Mode B): A buyer funds a dedicated vault account and sets low, med, and high thresholds to 2 with buyer/vault key weight 1 and freelancer signer weight 1. Neither party can spend unilaterally; single-signature attempts are rejected on-chain (tx_bad_auth). Both keys must co-sign to release funds.

Everything runs client-side in the browser against live Stellar Horizon Testnet with zero external CDN JavaScript (bundled via esbuild). Every generated account, escrow lock, claim, and co-signed release links directly to Stellar Expert for independent verification.

## How Judges Can Test Live in 45 Seconds
1. Open https://savit-eacc.github.io/orbitalvault-stellar/
2. Click "Generate & Fund Accounts" to create real Buyer and Freelancer Testnet accounts funded by Friendbot.
3. Choose "Time-Lock Claimable" or "2-of-2 Multi-Sig", set a scope memo and XLM amount, and click "Lock Funds on Stellar Testnet".
4. Click "Claim Milestone" or "Co-Sign & Release" and verify both live Horizon balance changes and every transaction hash on Stellar Expert.

## Verified Live Testnet Proof (From `npm test`)
- Mode A Create: https://stellar.expert/explorer/testnet/tx/c09d4447940547f9b8f562fe4e2507b2154d23b3bc436e927e68d92d64cdea36
- Mode A Claim: https://stellar.expert/explorer/testnet/tx/6116f6e264515fab2fc67bf2413ea47aa7a7980b8621af10fa32ede9b9d4024f
- Mode B 2-of-2 Vault: https://stellar.expert/explorer/testnet/tx/3238278167cf425bfc61763ac89b203e7d67a42e85946bd8efceb1699b8b9a27
- Mode B Co-Signed Release: https://stellar.expert/explorer/testnet/tx/40768ba8f1a10f7d547c370f87360cf50fedab4d47bd2f2b4ecb5825e45b2259

## Local Test Verification
Run `npm install && npm test` inside the repository to execute end-to-end integration tests directly against live Stellar Testnet (both escrow modes plus an on-chain negative test proving a single signature cannot drain a 2-of-2 vault).
