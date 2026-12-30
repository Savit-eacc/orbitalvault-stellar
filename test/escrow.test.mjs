import test from "node:test";
import assert from "node:assert/strict";
import {
  claimMilestone,
  createHorizonServer,
  createMilestoneEscrow,
  createMultisigVault,
  fundTestnetAccount,
  generateKeypair,
  getXlmBalance,
  listClaimableBalancesFor,
  releaseMultisigPayment,
} from "../src/escrow.mjs";

test("Mode A: live Stellar Testnet time-locked Claimable Balance escrow + claim", async () => {
  const server = createHorizonServer();
  const buyer = generateKeypair();
  const freelancer = generateKeypair();

  await Promise.all([
    fundTestnetAccount(buyer.publicKey),
    fundTestnetAccount(freelancer.publicKey),
  ]);

  const freelancerBefore = await getXlmBalance(freelancer.publicKey, server);

  const escrow = await createMilestoneEscrow({
    buyerSecret: buyer.secretKey,
    freelancerPublicKey: freelancer.publicKey,
    amountXlm: 25,
    timeoutSeconds: 3600,
    scopeLabel: "OV Test Milestone",
    server,
  });

  assert.match(escrow.hash, /^[0-9a-f]{64}$/);
  assert.ok(escrow.balanceId && escrow.balanceId.length >= 64);

  const balances = await listClaimableBalancesFor(freelancer.publicKey, server);
  assert.ok(balances.some((b) => b.id === escrow.balanceId));

  const claim = await claimMilestone({
    freelancerSecret: freelancer.secretKey,
    balanceId: escrow.balanceId,
    server,
  });

  assert.match(claim.hash, /^[0-9a-f]{64}$/);
  const freelancerAfter = await getXlmBalance(freelancer.publicKey, server);
  assert.ok(freelancerAfter > freelancerBefore + 24.99);

  console.log("MODE_A_CREATE_TX:", escrow.explorerUrl);
  console.log("MODE_A_CLAIM_TX:", claim.explorerUrl);
});

test("Mode B: live Stellar Testnet 2-of-2 multi-sig vault creation + co-signed release", async () => {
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

  // Verify single-signature attempt fails cleanly with tx_bad_auth on-chain!
  await assert.rejects(async () => {
    await releaseMultisigPayment({
      vaultMasterSecret: vault.vaultMasterSecret,
      freelancerSecret: buyer.secretKey, // wrong second signer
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
