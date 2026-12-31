import test from "node:test";
import assert from "node:assert/strict";
import {
  claimMilestone,
  createArbitratedVault,
  createHorizonServer,
  createMilestoneBatch,
  createMultisigVault,
  fundTestnetAccount,
  generateKeypair,
  getXlmBalance,
  listClaimableBalancesFor,
  releaseArbitratedVault,
  releaseMultisigPayment,
} from "../src/escrow.mjs";

test("Mode A: atomic multi-milestone Claimable Balance batch + Memo.hash proof + claim", async () => {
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
    deliverableSpec: "TradeMesh Milestone Spec v2",
    server,
  });

  assert.match(batch.hash, /^[0-9a-f]{64}$/);
  assert.match(batch.proofHash, /^[0-9a-f]{64}$/);
  assert.equal(batch.balanceIds.length, 2);
  assert.notEqual(batch.balanceIds[0], batch.balanceIds[1]);

  const balances = await listClaimableBalancesFor(freelancer.publicKey, server);
  assert.ok(balances.some((b) => b.id === batch.balanceIds[0]));
  assert.ok(balances.some((b) => b.id === batch.balanceIds[1]));

  const claim = await claimMilestone({
    freelancerSecret: freelancer.secretKey,
    balanceId: batch.balanceIds[0],
    server,
  });

  assert.match(claim.hash, /^[0-9a-f]{64}$/);
  const freelancerAfter = await getXlmBalance(freelancer.publicKey, server);
  assert.ok(freelancerAfter >= freelancerBefore + 11.99);

  console.log("MODE_A_BATCH_TX:", batch.explorerUrl);
  console.log("MODE_A_PROOF_HASH:", batch.proofHash);
  console.log("MODE_A_CLAIM_TX:", claim.explorerUrl);
});

test("Mode B: live Stellar Testnet 2-of-2 multi-sig vault creation + tx_bad_auth + co-signed release", async () => {
  const server = createHorizonServer();
  const buyer = generateKeypair();
  const freelancer = generateKeypair();

  await Promise.all([
    fundTestnetAccount(buyer.publicKey),
    fundTestnetAccount(freelancer.publicKey),
  ]);

  const freelancerBefore = await getXlmBalance(freelancer.publicKey, server);

  const vault = await createMultisigVault({
    buyerSecret: buyer.secretKey,
    freelancerPublicKey: freelancer.publicKey,
    depositXlm: 30,
    scopeLabel: "OV 2of2 Test",
    server,
  });

  assert.match(vault.hash, /^[0-9a-f]{64}$/);
  const vaultAcc = await server.loadAccount(vault.vaultPublicKey);
  assert.equal(vaultAcc.thresholds.med_threshold, 2);
  assert.ok(vaultAcc.signers.some((s) => s.key === freelancer.publicKey && s.weight === 1));

  // Verify unauthorized second signer fails cleanly on-chain (tx_bad_auth).
  await assert.rejects(async () => {
    await releaseMultisigPayment({
      vaultMasterSecret: vault.vaultMasterSecret,
      freelancerSecret: buyer.secretKey,
      destinationPublicKey: freelancer.publicKey,
      amountXlm: 30,
      server,
    });
  });

  const release = await releaseMultisigPayment({
    vaultMasterSecret: vault.vaultMasterSecret,
    freelancerSecret: freelancer.secretKey,
    destinationPublicKey: freelancer.publicKey,
    amountXlm: 30,
    server,
  });

  assert.match(release.hash, /^[0-9a-f]{64}$/);
  const freelancerAfter = await getXlmBalance(freelancer.publicKey, server);
  assert.ok(freelancerAfter > freelancerBefore + 29.99);

  console.log("MODE_B_VAULT_TX:", vault.explorerUrl);
  console.log("MODE_B_RELEASE_TX:", release.explorerUrl);
});

test("Mode C: live Stellar Testnet 2-of-3 arbitrated dispute vault (masterWeight=0) + Freelancer+Arbiter payout", async () => {
  const server = createHorizonServer();
  const buyer = generateKeypair();
  const freelancer = generateKeypair();
  const arbiter = generateKeypair();

  await Promise.all([
    fundTestnetAccount(buyer.publicKey),
    fundTestnetAccount(freelancer.publicKey),
    fundTestnetAccount(arbiter.publicKey),
  ]);

  const freelancerBefore = await getXlmBalance(freelancer.publicKey, server);

  const vault = await createArbitratedVault({
    buyerSecret: buyer.secretKey,
    freelancerPublicKey: freelancer.publicKey,
    arbiterPublicKey: arbiter.publicKey,
    depositXlm: 25,
    deliverableSpec: "OrbitalVault v2.0 Arbitrated Scope Agreement",
    server,
  });

  assert.match(vault.hash, /^[0-9a-f]{64}$/);
  assert.match(vault.proofHash, /^[0-9a-f]{64}$/);

  const vaultAcc = await server.loadAccount(vault.vaultPublicKey);
  assert.equal(vaultAcc.thresholds.low_threshold, 2);
  assert.equal(vaultAcc.thresholds.med_threshold, 2);
  assert.equal(vaultAcc.thresholds.high_threshold, 2);
  const masterSigner = vaultAcc.signers.find((s) => s.key === vault.vaultPublicKey);
  assert.equal(masterSigner ? masterSigner.weight : 0, 0);

  // Single-signer Freelancer attempt MUST fail on-chain (tx_bad_auth).
  await assert.rejects(async () => {
    await releaseArbitratedVault({
      vaultPublicKey: vault.vaultPublicKey,
      signer1Secret: freelancer.secretKey,
      destinationPublicKey: freelancer.publicKey,
      amountXlm: 25,
      resolutionNote: "Unauthorized solo drain attempt",
      server,
    });
  });

  // Dispute resolved: Freelancer + Neutral Arbiter co-sign release to Freelancer.
  const resolution = await releaseArbitratedVault({
    vaultPublicKey: vault.vaultPublicKey,
    signer1Secret: freelancer.secretKey,
    signer2Secret: arbiter.secretKey,
    destinationPublicKey: freelancer.publicKey,
    amountXlm: 25,
    resolutionNote: "Arbiter verified milestone delivery against SHA-256 spec",
    server,
  });

  assert.match(resolution.hash, /^[0-9a-f]{64}$/);
  assert.match(resolution.resolutionHash, /^[0-9a-f]{64}$/);
  const freelancerAfter = await getXlmBalance(freelancer.publicKey, server);
  assert.ok(freelancerAfter >= freelancerBefore + 24.99);

  console.log("MODE_C_VAULT_TX:", vault.explorerUrl);
  console.log("MODE_C_PROOF_HASH:", vault.proofHash);
  console.log("MODE_C_RESOLVE_TX:", resolution.explorerUrl);
});
