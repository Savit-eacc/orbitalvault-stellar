# DoraHacks Submission Packet: OrbitalVault v3.0

**Hackathon:** Stellar Hacks: Full Orbit (`https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail`)
**Deadline:** January 1, 2027 (09:00 UTC)
**Live Demo:** https://savit-eacc.github.io/orbitalvault-stellar/
**GitHub Repo:** https://github.com/Savit-eacc/orbitalvault-stellar

*(All copy-paste text below uses zero em-dashes and zero en-dashes.)*

---

## Project Name
OrbitalVault v3.0

## Tagline (One Liner)
Zero-custody Stellar Layer-1 escrow suite with multi-asset OVUSD/XLM milestones, 2-of-3 arbitrated vaults, zero-key AI agent preAuthTx spend guardrails, XDR/SEP-0007 inspector, and a built-in stdio MCP server.

## Full Description (Copy-Paste)
Freelancers lose 5% to 10% in platform escrow fees, and teams deploying AI agents face huge security risk if they hand raw private keys to an agent runtime. OrbitalVault v3.0 solves both problems natively on Stellar Layer 1 with zero custodians, zero smart-contract bugs, zero backend servers, and 0.00001 XLM per operation.

Four native Layer-1 modes (leaving zero orphaned dust accounts):
1. Mode A (Multi-Asset Atomic Milestone Batch + Auto-Expiry Reclaim): Locks 1 to 5 time-locked Claimable Balances in native XLM OR Testnet OVUSD stablecoin (with one-click atomic trustline creation and minting) anchored to a SHA-256 deliverable hash via Memo.hash. Post-deadline, Freelancer claims fail on-chain and Buyer reclaims 100% trustlessly.
2. Mode B (2-of-2 Bilateral Vault + Atomic Reserve Sweep): Dedicated vault enforcing thresholds of 2. Solo spends fail on-chain (tx_bad_auth). Co-signed release atomically pays Freelancer, drops signer, lowers thresholds, and merges the ~2.0 XLM reserve back to Buyer.
3. Mode C (2-of-3 Arbitrated Dispute Vault + Atomic 5-Op Reserve Sweep): Permanently neuters the vault master key (masterWeight = 0) and installs Buyer, Freelancer, and Neutral Arbiter as equal weight-1 signers with threshold 2. Any 2 parties resolve disputes while atomically sweeping the ~3.0 XLM reserve back to Buyer.
4. Mode D (Zero-Key AI Agent Spend Guardrail via preAuthTx): Permanently neuters masterWeight = 0 and gives Buyer weight-2 admin control. Buyer hash-locks one exact payment (amount, recipient, expiry, SHA-256 task spec) via preAuthTx signer using Buyer as the outer sequence source. The AI agent submits with ZERO private keys and ZERO signatures (signatureCount = 0). Any tampered amount (+1 XLM) fails consensus (tx_bad_auth), Buyer can revoke on-chain anytime, and closeAgentVault sweeps 100% of the reserve back to Buyer.

Built-in judge verification & developer tooling:
- Zero-dependency stdio MCP server (`npm run mcp`) exposing 4 live tools (stellar_inspect_vault, stellar_list_claimable_balances, stellar_verify_deliverable_hash, stellar_execute_guarded_agent_xdr).
- Live Horizon Vault Signer Inspector (masterWeight, thresholds, subentryCount, signer keys, preAuthTx hash-locks).
- Live XDR Envelope Decoder & SEP-0007 Wallet URI Inspector (`web+stellar:tx` copy + direct Stellar Lab link).
- Live solo attack & tampered-agent rejection buttons proving tx_bad_auth on consensus.
- Optional Freighter wallet extension signing, 1-click Audit Receipt JSON export, and zero external CDN JavaScript (490.0 KB esbuild bundle).

## How Judges Can Test Live in 60 Seconds
1. Open https://savit-eacc.github.io/orbitalvault-stellar/ and click "Generate & Fund 3 Parties".
2. Test Mode A OVUSD: select "OVUSD Testnet Stablecoin", lock the batch, inspect the decoded XDR & SEP-0007 URI, and claim Milestone 1 as Freelancer.
3. Test Mode D AI Guardrail: switch to "D: AI Guard", deploy the vault (masterWeight=0), click "Authorize Exact Spend (preAuthTx)", click "Simulate Tampered Spend (+1 XLM)" to prove tx_bad_auth live, then click "Execute Zero-Key Agent Payout (0 Sigs)" and watch the vault settle with zero private keys!

## Verified Live Testnet Proof (`npm test` -> 7 / 7 PASS)
- Mode A Batch Create (XLM): https://stellar.expert/explorer/testnet/tx/ef26f069813e846e4a1d1af37afef95273989dba023ddc10ed91f12f15dadf87
- Mode A Milestone 1 Claim (XLM): https://stellar.expert/explorer/testnet/tx/6933361e80bd34a404007c1c2922f39c258b419ec90f172091d7cf67c6fdd7a1
- Mode A Expiry Create (12s): https://stellar.expert/explorer/testnet/tx/6062003ea9a29f24c265791ae94e4f8efb649d8c6863f5680b9556fd75f23984
- Mode A Post-Expiry Buyer Reclaim: https://stellar.expert/explorer/testnet/tx/f55e4eb37564a3e164c8acc85a8935316613e261d08b3bc84181ff985f0c4d42
- Mode A OVUSD Stablecoin Mint + Trustlines: https://stellar.expert/explorer/testnet/tx/1bfc4cbc997118110a176b1f9fd5318a5665e9ed61d45eb6758dacda86139d64
- Mode A OVUSD Lock: https://stellar.expert/explorer/testnet/tx/f337834c7272fbcbee34c7bf4d660f1a157ac287d1954b31d6e735fce598744f
- Mode A OVUSD Freelancer Claim (75.00 OVUSD): https://stellar.expert/explorer/testnet/tx/13ac6363a21e2fe1dde1e37506887f765675ef96a0ff1eddceb1b07b519628d9
- Mode B 2-of-2 Vault Create: https://stellar.expert/explorer/testnet/tx/147a89dca997fdda007ee31ac2796d73f9de031897dbc505b5c5e9a04b8ed3ed
- Mode B Release + Atomic 3-Op Sweep: https://stellar.expert/explorer/testnet/tx/9bd6ab102fdec2685b00fd10329b7d2f03165ee286db2c56aede0813a4910118
- Mode C 2-of-3 Arbitrated Vault (masterWeight=0): https://stellar.expert/explorer/testnet/tx/0accefac3576c075208ff8b14efb0d92015d641fbbdf321784952b1c1be619d6
- Mode C Freelancer+Arbiter + Atomic 5-Op Sweep: https://stellar.expert/explorer/testnet/tx/44104fac7850c42c3d47815fdb84e502a56dec5e5629b064ac82a7abfc50de7d
- Mode D AI Guardrail Vault (masterWeight=0): https://stellar.expert/explorer/testnet/tx/d2d8267ff02e3b8058f693fa0b3e66a2ff64bad75558315bfe716e2968fd37db
- Mode D preAuthTx Authorize (7 XLM exact): https://stellar.expert/explorer/testnet/tx/4bb786d12e48b505a6b43de8651b12027f8f60a87928f5824698d882385f87ef
- Mode D Zero-Key Execute (0 signatures): https://stellar.expert/explorer/testnet/tx/e52928fdc9971cf3eef75cd88d506a270e61fb504f3cb01e4f99c99922054b44
- Mode D On-Chain Revoke (post-revoke exec blocked): https://stellar.expert/explorer/testnet/tx/9deba7580fe403b1021902e759d9d904331dfacb12175abac9658c4cb6ceea35
- Mode D Close Vault + Atomic Reserve Sweep (404 closed): https://stellar.expert/explorer/testnet/tx/97ded1374eb9d61f51c4c0ce92631caa433fc7fd83f9130303d341b1ec4b370f

## Local Verification
Run `npm install && npm test` inside the repo (or `npm run mcp` to start the stdio MCP server). Full judge instructions are in `AGENTS.md`.
