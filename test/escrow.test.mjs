import test from "node:test";
import assert from "node:assert/strict";
import {
  claimMilestone,
  createArbitratedVault,
  createHorizonServer,
  createMilestoneBatch,
  createMilestoneEscrow,
  createMultisigVault,
  fundTestnetAccount,
  generateKeypair,
  getVaultInspector,
  getXlmBalance,
  listClaimableBalancesFor,
  reclaimExpiredMilestone,
  releaseArbitratedVault,
  releaseMultisigPayment,
  testUnauthorizedSpend,
} from "../src/escrow.mjs";

test("Mode A (Batch): atomic 2-milestone Claimable Balance batch + Memo.hash proof + claim", async () => {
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
    deliverableSpec: "TradeMesh Milestone Spec v2.1",
    server,
  });

  assert.match(batch.hash, /^[0-9a-f]{64}$/);
  assert.match(batch.proofHash, /^[0-9a-f]{64}$/);
  assert.equal(batch.balanceIds.length, 2);

  const balances = await listClaimableBalancesFor(freelancer.publicKey, server);
  assert.ok(balances.some((b) => b.id === batch.balanceIds[0]));
  assert.ok(balances.some((b) => b.id === batch.balanceIds[1]));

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
    deliverableSpec: "Short expiry auto-refund verification",
    server,
  });

  // Wait past the 12s relative timeout so ledger close time passes predicate expiry.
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
  assert.ok(buyerEnd >= buyerStart - 0.01, `Expected full refund, start=${buyerStart} end=${buyerEnd}`);

  console.log("MODE_A_EXPIRY_CREATE_TX:", escrow.explorerUrl);
  console.log("MODE_A_RECLAIM_TX:", reclaim.explorerUrl);
});

test("Mode B (2-of-2 Bilateral): tx_bad_auth rejected + co-signed release + atomic accountMerge reserve sweep", async () => {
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
    scopeLabel: "OV 2of2 Sweep",
    server,
  });

  const info = await getVaultInspector(vault.vaultPublicKey, server);
  assert.equal(info.thresholds.med, 2);
  assert.ok(info.signers.some((s) => s.key === freelancer.publicKey && s.weight === 1));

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

  assert.equal(release.reserveSweptTo, buyer.publicKey);
  const freelancerAfter = await getXlmBalance(freelancer.publicKey, server);
  const buyerAfter = await getXlmBalance(buyer.publicKey, server);
  assert.ok(freelancerAfter >= freelancerBefore + 29.99);
  // Buyer paid 30 XLM deposit + tiny fees, and recovered the 2.0 XLM reserve via accountMerge!
  assert.ok(buyerAfter >= buyerBefore - 30.01, `Reserve sweep failed: before=${buyerBefore} after=${buyerAfter}`);

  // Confirm vault account is cleanly closed (404 on Horizon).
  await assert.rejects(async () => {
    await server.loadAccount(vault.vaultPublicKey);
  });

  console.log("MODE_B_VAULT_TX:", vault.explorerUrl);
  console.log("MODE_B_SWEEP_TX:", release.explorerUrl);
});

test("Mode C (2-of-3 Arbitrated): masterWeight=0 inspector + tx_bad_auth + Freelancer+Arbiter resolution + atomic sweep", async () => {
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
    deliverableSpec: "OrbitalVault v2.1 Arbitrated Scope Agreement",
    server,
  });

  const info = await getVaultInspector(vault.vaultPublicKey, server);
  assert.equal(info.thresholds.high, 2);
  const master = info.signers.find((s) => s.isMaster);
  assert.equal(master ? master.weight : 0, 0);

  const attack = await testUnauthorizedSpend({
    vaultPublicKey: vault.vaultPublicKey,
    unauthorizedSecret: freelancer.secretKey,
    destinationPublicKey: freelancer.publicKey,
    amountXlm: 25,
    server,
  });
  assert.equal(attack.rejected, true);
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
  assert.ok(buyerAfter >= buyerBefore - 25.01, `Mode C sweep failed: before=${buyerBefore} after=${buyerAfter}`);

  await assert.rejects(async () => {
    await server.loadAccount(vault.vaultPublicKey);
  });

  console.log("MODE_C_VAULT_TX:", vault.explorerUrl);
  console.log("MODE_C_SWEEP_RESOLVE_TX:", resolution.explorerUrl);
});
