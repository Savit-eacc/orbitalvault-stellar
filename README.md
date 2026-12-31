# OrbitalVault v3.0

Zero-custody **Stellar Layer-1** escrow, multi-asset stablecoin milestone, arbitrated dispute vault, and zero-key AI agent spend-guardrail suite, plus a zero-dependency **stdio MCP server** (`src/mcp-server.mjs`). Built for **Stellar Hacks: Full Orbit** on DoraHacks.

- **Live Demo (GitHub Pages):** https://savit-eacc.github.io/orbitalvault-stellar/
- **Repository:** https://github.com/Savit-eacc/orbitalvault-stellar
- **Network:** Stellar Testnet (`https://horizon-testnet.stellar.org`)
- **Judge / Agent Runbook:** [AGENTS.md](./AGENTS.md)

## Four Native Layer-1 Modes (Zero Dust, Zero Custody)

1. **Mode A: Multi-Asset Atomic Milestone Batch (`XLM` & `OVUSD` Stablecoin) + Live Auto-Expiry Reclaim**
   - `createMilestoneBatch` locks 1 to 5 time-locked Claimable Balances in one atomic transaction anchored to a SHA-256 deliverable spec hash via `Memo.hash`.
   - Includes `issueTestnetStablecoin` for one-click Testnet `OVUSD` trustline creation and minting so judges can verify both native XLM and issued stablecoin escrow live.
   - Post-deadline, Freelancer claims are rejected by Stellar consensus and Buyer reclaims 100% trustlessly via `reclaimExpiredMilestone`.
2. **Mode B: 2-of-2 Bilateral Vault + Atomic `accountMerge` Reserve Sweep**
   - Dedicated vault with `low/med/highThreshold = 2`. Solo spends fail on-chain with `tx_bad_auth`.
   - Release atomically pays Freelancer, drops signer, lowers thresholds, and calls `accountMerge` returning 100% of the ~2.0 XLM reserve to Buyer (`404` closed account).
3. **Mode C: 2-of-3 Arbitrated Dispute Vault (`masterWeight = 0`) + Atomic 5-Op Sweep**
   - Permanently neuters the vault master key (`masterWeight = 0`) and installs Buyer, Freelancer, and Neutral Arbiter as equal weight-1 signers with `thresholds = 2`.
   - Any 2 signers resolve delivery or disputes, atomically remove all 3 signers, zero thresholds, and sweep 100% of the ~3.0 XLM reserve back to Buyer in one 5-operation transaction.
4. **Mode D: Zero-Key AI Agent Spend Guardrail (`preAuthTx` Hash-Lock + Instant Revocation)**
   - Permanently neuters `masterWeight = 0` and gives Buyer weight-2 admin control.
   - Buyer authorizes one exact payment digest via `preAuthTx` (amount + recipient + expiry + SHA-256 task spec) using Buyer as the outer sequence source.
   - An AI agent submits the payment with **zero private keys and zero signatures** (`signatureCount = 0`). Any +1 XLM alteration fails consensus (`tx_bad_auth`), Buyer can revoke on-chain anytime, and `closeAgentVault` strips all signers (including dangling `preAuthTx` signers) and merges 100% of the reserve back to Buyer.

## Verification & Inspection Features

- **Live Horizon Vault Signer Inspector** (`getVaultInspector`)
- **Live XDR Envelope Decoder & `SEP-0007` Wallet URI Inspector** (`decodeTransactionXdr`, `buildSep0007TxUri`, Stellar Lab link)
- **Zero-Dependency stdio MCP Server** (`npm run mcp`, 4 tools: `stellar_inspect_vault`, `stellar_list_claimable_balances`, `stellar_verify_deliverable_hash`, `stellar_execute_guarded_agent_xdr`)
- **Freighter Wallet Extension Support** (`connectFreighter`, `signAndSubmitWithFreighter`)
- **1-Click Audit Receipt JSON Export** & **490.0 KB zero-CDN `esbuild` bundle**

## Verified Live Stellar Testnet Transactions (`npm test` -> `7 / 7 PASS`)

- **Mode A Batch Create (XLM):** https://stellar.expert/explorer/testnet/tx/ef26f069813e846e4a1d1af37afef95273989dba023ddc10ed91f12f15dadf87
- **Mode A Milestone 1 Claim (XLM):** https://stellar.expert/explorer/testnet/tx/6933361e80bd34a404007c1c2922f39c258b419ec90f172091d7cf67c6fdd7a1
- **Mode A Expiry Create (12s window):** https://stellar.expert/explorer/testnet/tx/6062003ea9a29f24c265791ae94e4f8efb649d8c6863f5680b9556fd75f23984
- **Mode A Post-Expiry Buyer Reclaim:** https://stellar.expert/explorer/testnet/tx/f55e4eb37564a3e164c8acc85a8935316613e261d08b3bc84181ff985f0c4d42
- **Mode A `OVUSD` Stablecoin Mint + Trustlines:** https://stellar.expert/explorer/testnet/tx/1bfc4cbc997118110a176b1f9fd5318a5665e9ed61d45eb6758dacda86139d64
- **Mode A `OVUSD` Escrow Lock:** https://stellar.expert/explorer/testnet/tx/f337834c7272fbcbee34c7bf4d660f1a157ac287d1954b31d6e735fce598744f
- **Mode A `OVUSD` Freelancer Claim (75.00 OVUSD):** https://stellar.expert/explorer/testnet/tx/13ac6363a21e2fe1dde1e37506887f765675ef96a0ff1eddceb1b07b519628d9
- **Mode B 2-of-2 Vault Create:** https://stellar.expert/explorer/testnet/tx/147a89dca997fdda007ee31ac2796d73f9de031897dbc505b5c5e9a04b8ed3ed
- **Mode B Release + Atomic 3-Op Reserve Sweep:** https://stellar.expert/explorer/testnet/tx/9bd6ab102fdec2685b00fd10329b7d2f03165ee286db2c56aede0813a4910118
- **Mode C 2-of-3 Arbitrated Vault (`masterWeight=0`):** https://stellar.expert/explorer/testnet/tx/0accefac3576c075208ff8b14efb0d92015d641fbbdf321784952b1c1be619d6
- **Mode C Freelancer+Arbiter + Atomic 5-Op Sweep:** https://stellar.expert/explorer/testnet/tx/44104fac7850c42c3d47815fdb84e502a56dec5e5629b064ac82a7abfc50de7d
- **Mode D AI Guardrail Vault (`masterWeight=0`):** https://stellar.expert/explorer/testnet/tx/d2d8267ff02e3b8058f693fa0b3e66a2ff64bad75558315bfe716e2968fd37db
- **Mode D `preAuthTx` Authorize (7 XLM exact):** https://stellar.expert/explorer/testnet/tx/4bb786d12e48b505a6b43de8651b12027f8f60a87928f5824698d882385f87ef
- **Mode D Zero-Key Execute (`0` signatures):** https://stellar.expert/explorer/testnet/tx/e52928fdc9971cf3eef75cd88d506a270e61fb504f3cb01e4f99c99922054b44
- **Mode D On-Chain Revoke (post-revoke exec blocked):** https://stellar.expert/explorer/testnet/tx/9deba7580fe403b1021902e759d9d904331dfacb12175abac9658c4cb6ceea35
- **Mode D Close Vault + Atomic Reserve Sweep (`404` closed):** https://stellar.expert/explorer/testnet/tx/97ded1374eb9d61f51c4c0ce92631caa433fc7fd83f9130303d341b1ec4b370f

## Run & Verify Locally

```bash
npm install
npm run build     # esbuild bundle -> dist/orbitalvault.bundle.js (490.0 KB)
npm test          # 7 / 7 PASS (6 live Stellar Testnet E2E + 1 MCP stdio JSON-RPC)
npm run mcp       # Start stdio MCP server
```

## Safety Note

OrbitalVault runs exclusively on **Stellar Testnet** for demonstration purposes. Do not paste mainnet secret keys into any browser demo.
