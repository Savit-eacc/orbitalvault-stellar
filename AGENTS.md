# AGENTS.md: OrbitalVault v3.0 Runbook

This repository implements **OrbitalVault v3.0**, a zero-custody Stellar Layer-1 escrow, multi-asset stablecoin milestone, arbitrated dispute vault, and zero-key AI agent spend-guardrail suite. It also ships a zero-dependency stdio MCP server so AI agents can inspect vaults, verify SHA-256 `Memo.hash` deliverable proofs, and execute pre-authorized `preAuthTx` payments without ever touching a private key.

## Architecture

- `src/escrow.mjs`: Pure ES module (zero Node `Buffer` dependencies; browser-safe) implementing Modes A, B, C, and D, `OVUSD` stablecoin issuance, `decodeTransactionXdr`, `buildSep0007TxUri`, and Freighter signing helpers.
- `src/browser.mjs`: Browser bundle entry point compiled via `esbuild` to `dist/orbitalvault.bundle.js`.
- `src/mcp-server.mjs`: Zero-dependency JSON-RPC 2.0 stdio MCP server exposing 4 live Stellar Testnet tools.
- `index.html`: Self-contained quiet-luxury browser UI using the local `dist/orbitalvault.bundle.js` bundle (zero external CDN JavaScript).
- `test/escrow.test.mjs`: 7 automated tests (6 live Stellar Testnet E2E flows + 1 MCP stdio JSON-RPC integration test).

## Four Native Layer-1 Modes

1. **Mode A (Atomic Multi-Milestone Batch + Stablecoin Rail):** Locks 1 to 5 time-locked Claimable Balances in one atomic transaction anchored to a SHA-256 deliverable hash via `Memo.hash`. Supports both native `XLM` and custom Testnet `OVUSD` stablecoin issuance/trustlines. Post-deadline, Freelancer claims are rejected on-chain and Buyer reclaims 100% trustlessly.
2. **Mode B (2-of-2 Bilateral Vault + Atomic Reserve Sweep):** Thresholds locked at 2. Solo spends fail with `tx_bad_auth`. Co-signed release atomically pays Freelancer, drops signer, and merges the ~2.0 XLM reserve back to Buyer (`404` closed account).
3. **Mode C (2-of-3 Arbitrated Dispute Vault + Atomic 5-Op Sweep):** Sets `masterWeight = 0` with Buyer, Freelancer, and Neutral Arbiter as equal weight-1 signers (`thresholds = 2`). Any 2 signers resolve delivery or disputes and merge the ~3.0 XLM reserve back to Buyer (`404` closed account).
4. **Mode D (Zero-Key AI Agent Spend Guardrail via `preAuthTx`):** Vault with `masterWeight = 0` and Buyer weight-2 admin control. Buyer authorizes one exact payment digest (`preAuthTx`, amount + recipient + expiry + SHA-256 task spec). The AI agent executes with zero private keys (`signatureCount = 0`). Any tampered amount fails on-chain (`tx_bad_auth`), Buyer can revoke on-chain anytime, and `closeAgentVault` strips all signers and merges the reserve back to Buyer.

## Commands

```bash
npm install      # Install @stellar/stellar-sdk and esbuild
npm run build    # Bundle src/browser.mjs -> dist/orbitalvault.bundle.js
npm test         # Run 7/7 tests (6 live Stellar Testnet E2E + 1 MCP stdio JSON-RPC)
npm run mcp      # Start the stdio MCP server (JSON-RPC 2.0)
```

## Environment & Safety

- Network: Stellar Testnet (`https://horizon-testnet.stellar.org`).
- No environment variables or secret keys are required.
- Never paste mainnet secret keys into any browser demo or test script.
