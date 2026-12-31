import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  authorizeAgentSpend,
  claimMilestone,
  closeAgentVault,
  createAgentGuardrailVault,
  createArbitratedVault,
  createHorizonServer,
  createMilestoneBatch,
  createMilestoneEscrow,
  createMultisigVault,
  decodeTransactionXdr,
  executeGuardedAgentSpend,
  fundTestnetAccount,
  generateKeypair,
  getAssetBalance,
  getVaultInspector,
  getXlmBalance,
  issueTestnetStablecoin,
  listClaimableBalancesFor,
  reclaimExpiredMilestone,
  releaseArbitratedVault,
  releaseMultisigPayment,
  revokeAgentSpend,
  sha256Hex,
  testTamperedAgentSpend,
  testUnauthorizedSpend,
} from "../src/escrow.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP_PATH = path.resolve(__dirname, "../src/mcp-server.mjs");

test("Mode A (Batch XLM): atomic 2-milestone Claimable Balance batch + Memo.hash + claim", async () => {
  const server = createHorizonServer();
  const buyer = generateKeypair();
  const freelancer = generateKeypair();

  await Promise.all([
    fundTestnetAccount(buyer.publicKey),
    fundTestnetAccount(freelancer.publicKey),
  ]);

  const freelancerBefore = await getXlmBalance(freelancer.publicKey, server);

  const batch = await createMilestoneBatch({
    buyerSecret: buyer.secretKey,
    freelancerPublicKey: freelancer.publicKey,
    milestones: [
      { label: "Phase 1 Prototype", amountXlm: 12, timeoutSeconds: 3600 },
      { label: "Phase 2 Launch", amountXlm: 8, timeoutSeconds: 7200 },
    ],
    deliverableSpec: "OrbitalVault v3.0 Milestone Spec",
    server,
  });

  assert.match(batch.hash, /^[0-9a-f]{64}$/);
  assert.match(batch.proofHash, /^[0-9a-f]{64}$/);
  assert.equal(batch.balanceIds.length, 2);

  const decoded = decodeTransactionXdr(batch.xdr);
  assert.equal(decoded.operationCount, 2);
  assert.equal(decoded.memoType, "hash");
  assert.equal(decoded.memoValue, batch.proofHash);
  assert.match(decoded.sep0007Uri, /^web\+stellar:tx\?xdr=/);

  const balances = await listClaimableBalancesFor(freelancer.publicKey, server);
  assert.ok(balances.some((b) => b.id === batch.balanceIds[0]));

  const claim = await claimMilestone({
    freelancerSecret: freelancer.secretKey,
    balanceId: batch.balanceIds[0],
    server,
  });

  const freelancerAfter = await getXlmBalance(freelancer.publicKey, server);
  assert.ok(freelancerAfter >= freelancerBefore + 11.99);

  console.log("MODE_A_BATCH_TX:", batch.explorerUrl);
  console.log("MODE_A_CLAIM_TX:", claim.explorerUrl);
});

test("Mode A (Expiry & Auto-Reclaim): Freelancer claim blocked post-deadline, Buyer reclaims 100%", async () => {
  const server = createHorizonServer();
  const buyer = generateKeypair();
  const freelancer = generateKeypair();

  await Promise.all([
    fundTestnetAccount(buyer.publicKey),
    fundTestnetAccount(freelancer.publicKey),
  ]);

  const buyerStart = await getXlmBalance(buyer.publicKey, server);

  const escrow = await createMilestoneEscrow({
    buyerSecret: buyer.secretKey,
    freelancerPublicKey: freelancer.publicKey,
    amountXlm: 15,
    timeoutSeconds: 12,
    scopeLabel: "Expiry Test",
    deliverableSpec: "Short expiry auto-refund verification v3",
    server,
  });

  await new Promise((r) => setTimeout(r, 17000));

  await assert.rejects(async () => {
    await claimMilestone({
      freelancerSecret: freelancer.secretKey,
      balanceId: escrow.balanceId,
      server,
    });
  });

  const reclaim = await reclaimExpiredMilestone({
    buyerSecret: buyer.secretKey,
    balanceId: escrow.balanceId,
    server,
  });

  const buyerEnd = await getXlmBalance(buyer.publicKey, server);
  assert.ok(buyerEnd >= buyerStart - 0.01);

  console.log("MODE_A_EXPIRY_CREATE_TX:", escrow.explorerUrl);
  console.log("MODE_A_RECLAIM_TX:", reclaim.explorerUrl);
});

test("Mode A (Multi-Asset OVUSD Stablecoin): atomic trustlines + mint + Claimable Balance lock + claim", async () => {
  const server = createHorizonServer();
  const issuer = generateKeypair();
  const buyer = generateKeypair();
  const freelancer = generateKeypair();

  await Promise.all([
    fundTestnetAccount(issuer.publicKey),
    fundTestnetAccount(buyer.publicKey),
    fundTestnetAccount(freelancer.publicKey),
  ]);

  const mint = await issueTestnetStablecoin({
    issuerSecret: issuer.secretKey,
    recipientSecrets: [buyer.secretKey, freelancer.secretKey],
    amount: "250.0000000",
    assetCode: "OVUSD",
    server,
  });
  assert.equal(mint.assetCode, "OVUSD");
  const assetConfig = { code: "OVUSD", issuer: issuer.publicKey };
  assert.equal(await getAssetBalance(buyer.publicKey, assetConfig, server), 250);

  const batch = await createMilestoneBatch({
    buyerSecret: buyer.secretKey,
    freelancerPublicKey: freelancer.publicKey,
    milestones: [
      { label: "Stablecoin M1", amountXlm: 75, timeoutSeconds: 3600 },
    ],
    deliverableSpec: "OVUSD stablecoin invoice milestone",
    assetConfig,
    server,
  });
  assert.equal(batch.assetCode, "OVUSD");
  assert.equal(await getAssetBalance(buyer.publicKey, assetConfig, server), 175);

  const claim = await claimMilestone({
    freelancerSecret: freelancer.secretKey,
    balanceId: batch.balanceIds[0],
    server,
  });
  assert.equal(await getAssetBalance(freelancer.publicKey, assetConfig, server), 75);

  console.log("MODE_A_OVUSD_MINT_TX:", mint.explorerUrl);
  console.log("MODE_A_OVUSD_LOCK_TX:", batch.explorerUrl);
  console.log("MODE_A_OVUSD_CLAIM_TX:", claim.explorerUrl);
});

test("Mode B (2-of-2 Bilateral): tx_bad_auth rejected + co-signed release + atomic accountMerge sweep", async () => {
  const server = createHorizonServer();
  const buyer = generateKeypair();
  const freelancer = generateKeypair();

  await Promise.all([
    fundTestnetAccount(buyer.publicKey),
    fundTestnetAccount(freelancer.publicKey),
  ]);

  const buyerBefore = await getXlmBalance(buyer.publicKey, server);
  const freelancerBefore = await getXlmBalance(freelancer.publicKey, server);

  const vault = await createMultisigVault({
    buyerSecret: buyer.secretKey,
    freelancerPublicKey: freelancer.publicKey,
    depositXlm: 30,
    scopeLabel: "OV 2of2 v3",
    server,
  });

  const attack = await testUnauthorizedSpend({
    vaultPublicKey: vault.vaultPublicKey,
    unauthorizedSecret: freelancer.secretKey,
    destinationPublicKey: freelancer.publicKey,
    amountXlm: 30,
    server,
  });
  assert.equal(attack.rejected, true);
  assert.equal(attack.txResultCode, "tx_bad_auth");

  const release = await releaseMultisigPayment({
    vaultMasterSecret: vault.vaultMasterSecret,
    freelancerSecret: freelancer.secretKey,
    destinationPublicKey: freelancer.publicKey,
    amountXlm: 30,
    buyerPublicKey: buyer.publicKey,
    sweepReserveToBuyer: true,
    server,
  });

  const freelancerAfter = await getXlmBalance(freelancer.publicKey, server);
  const buyerAfter = await getXlmBalance(buyer.publicKey, server);
  assert.ok(freelancerAfter >= freelancerBefore + 29.99);
  assert.ok(buyerAfter >= buyerBefore - 30.01);
  await assert.rejects(async () => server.loadAccount(vault.vaultPublicKey));

  console.log("MODE_B_VAULT_TX:", vault.explorerUrl);
  console.log("MODE_B_SWEEP_TX:", release.explorerUrl);
});

test("Mode C (2-of-3 Arbitrated): masterWeight=0 + tx_bad_auth + Freelancer+Arbiter sweep", async () => {
  const server = createHorizonServer();
  const buyer = generateKeypair();
  const freelancer = generateKeypair();
  const arbiter = generateKeypair();

  await Promise.all([
    fundTestnetAccount(buyer.publicKey),
    fundTestnetAccount(freelancer.publicKey),
    fundTestnetAccount(arbiter.publicKey),
  ]);

  const buyerBefore = await getXlmBalance(buyer.publicKey, server);
  const freelancerBefore = await getXlmBalance(freelancer.publicKey, server);

  const vault = await createArbitratedVault({
    buyerSecret: buyer.secretKey,
    freelancerPublicKey: freelancer.publicKey,
    arbiterPublicKey: arbiter.publicKey,
    depositXlm: 25,
    deliverableSpec: "OrbitalVault v3.0 Arbitrated Scope Agreement",
    server,
  });

  const info = await getVaultInspector(vault.vaultPublicKey, server);
  const master = info.signers.find((s) => s.isMaster);
  assert.equal(master ? master.weight : 0, 0);

  const attack = await testUnauthorizedSpend({
    vaultPublicKey: vault.vaultPublicKey,
    unauthorizedSecret: freelancer.secretKey,
    destinationPublicKey: freelancer.publicKey,
    amountXlm: 25,
    server,
  });
  assert.equal(attack.txResultCode, "tx_bad_auth");

  const resolution = await releaseArbitratedVault({
    vaultPublicKey: vault.vaultPublicKey,
    signer1Secret: freelancer.secretKey,
    signer2Secret: arbiter.secretKey,
    destinationPublicKey: freelancer.publicKey,
    amountXlm: 25,
    resolutionNote: "Arbiter approved milestone against SHA-256 spec",
    buyerPublicKey: buyer.publicKey,
    allSigners: [buyer.publicKey, freelancer.publicKey, arbiter.publicKey],
    sweepReserve: true,
    server,
  });

  const freelancerAfter = await getXlmBalance(freelancer.publicKey, server);
  const buyerAfter = await getXlmBalance(buyer.publicKey, server);
  assert.ok(freelancerAfter >= freelancerBefore + 24.99);
  assert.ok(buyerAfter >= buyerBefore - 25.01);
  await assert.rejects(async () => server.loadAccount(vault.vaultPublicKey));

  console.log("MODE_C_VAULT_TX:", vault.explorerUrl);
  console.log("MODE_C_SWEEP_TX:", resolution.explorerUrl);
});

test("Mode D (Zero-Key AI Agent Guardrail): preAuthTx tamper block + 0-sig exec + revoke block + atomic close", async () => {
  const server = createHorizonServer();
  const buyer = generateKeypair();
  const vendor = generateKeypair();

  await Promise.all([
    fundTestnetAccount(buyer.publicKey),
    fundTestnetAccount(vendor.publicKey),
  ]);

  const buyerStart = await getXlmBalance(buyer.publicKey, server);
  const vendorStart = await getXlmBalance(vendor.publicKey, server);

  const vault = await createAgentGuardrailVault({
    buyerSecret: buyer.secretKey,
    depositXlm: 20,
    agentLabel: "ResearchBot",
    server,
  });

  const auth1 = await authorizeAgentSpend({
    buyerSecret: buyer.secretKey,
    vaultPublicKey: vault.vaultPublicKey,
    destinationPublicKey: vendor.publicKey,
    amountXlm: 7,
    validForSeconds: 3600,
    taskSpec: "Pay API credit invoice #101",
    server,
  });

  const tamper = await testTamperedAgentSpend({
    vaultPublicKey: vault.vaultPublicKey,
    destinationPublicKey: vendor.publicKey,
    tamperedAmountXlm: 8,
    server,
  });
  assert.equal(tamper.rejected, true);
  assert.equal(tamper.txResultCode, "tx_bad_auth");

  const exec1 = await executeGuardedAgentSpend({
    unsignedAgentXdr: auth1.unsignedAgentXdr,
    server,
  });
  assert.equal(exec1.signatureCount, 0);
  const vendorAfter = await getXlmBalance(vendor.publicKey, server);
  assert.ok(vendorAfter >= vendorStart + 6.99);

  const auth2 = await authorizeAgentSpend({
    buyerSecret: buyer.secretKey,
    vaultPublicKey: vault.vaultPublicKey,
    destinationPublicKey: vendor.publicKey,
    amountXlm: 5,
    validForSeconds: 3600,
    taskSpec: "Pay API credit invoice #102 (to revoke)",
    server,
  });

  const revoke = await revokeAgentSpend({
    buyerSecret: buyer.secretKey,
    vaultPublicKey: vault.vaultPublicKey,
    preAuthHashHex: auth2.preAuthHashHex,
    server,
  });

  await assert.rejects(async () => {
    await executeGuardedAgentSpend({ unsignedAgentXdr: auth2.unsignedAgentXdr, server });
  });

  const close = await closeAgentVault({
    buyerSecret: buyer.secretKey,
    vaultPublicKey: vault.vaultPublicKey,
    server,
  });

  await assert.rejects(async () => server.loadAccount(vault.vaultPublicKey));
  const buyerEnd = await getXlmBalance(buyer.publicKey, server);
  assert.ok(buyerEnd >= buyerStart - 7.05, `AI reserve sweep failed: start=${buyerStart} end=${buyerEnd}`);

  console.log("MODE_D_VAULT_TX:", vault.explorerUrl);
  console.log("MODE_D_AUTH_TX:", auth1.explorerUrl);
  console.log("MODE_D_EXEC_0SIG_TX:", exec1.explorerUrl);
  console.log("MODE_D_REVOKE_TX:", revoke.explorerUrl);
  console.log("MODE_D_CLOSE_TX:", close.explorerUrl);
});

test("MCP Server (stdio JSON-RPC 2.0): initialize + tools/list (4 tools) + SHA-256 verify", async () => {
  const spec = "OrbitalVault v3.0 MCP Verification Payload";
  const expectedHash = await sha256Hex(spec);

  const child = spawn(process.execPath, [MCP_PATH], { stdio: ["pipe", "pipe", "pipe"] });
  const lines = [];
  let buf = "";

  const waitForId = (targetId) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for MCP id=${targetId}`)), 5000);
      const check = () => {
        const idx = lines.findIndex((o) => o.id === targetId);
        if (idx >= 0) {
          clearTimeout(timer);
          resolve(lines.splice(idx, 1)[0]);
          return;
        }
        setTimeout(check, 20);
      };
      check();
    });

  child.stdout.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const raw = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (raw) lines.push(JSON.parse(raw));
    }
  });

  try {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }) + "\n");
    const init = await waitForId(1);
    assert.equal(init.result.serverInfo.name, "orbitalvault-mcp-server");

    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }) + "\n");
    const list = await waitForId(2);
    const names = list.result.tools.map((t) => t.name);
    assert.deepEqual(names, [
      "stellar_inspect_vault",
      "stellar_list_claimable_balances",
      "stellar_verify_deliverable_hash",
      "stellar_execute_guarded_agent_xdr",
    ]);

    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "stellar_verify_deliverable_hash",
          arguments: { deliverableSpec: spec },
        },
      }) + "\n"
    );
    const call = await waitForId(3);
    const parsed = JSON.parse(call.result.content[0].text);
    assert.equal(parsed.expectedSha256, expectedHash);
  } finally {
    child.kill();
  }
});
