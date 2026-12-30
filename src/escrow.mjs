import {
  Asset,
  BASE_FEE,
  Claimant,
  Horizon,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";

export const HORIZON_TESTNET_URL = "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const STELLAR_EXPERT_TX = "https://stellar.expert/explorer/testnet/tx/";
export const STELLAR_EXPERT_ACCOUNT = "https://stellar.expert/explorer/testnet/account/";
export const NETWORK_PASSPHRASE = Networks.TESTNET;

export function createHorizonServer(url = HORIZON_TESTNET_URL) {
  return new Horizon.Server(url);
}

export function expertTxUrl(hash) {
  return `${STELLAR_EXPERT_TX}${hash}`;
}

export function expertAccountUrl(publicKey) {
  return `${STELLAR_EXPERT_ACCOUNT}${publicKey}`;
}

export function formatXlm(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error("XLM amount must be a positive finite number.");
  }
  return num.toFixed(7);
}

export function generateKeypair() {
  const kp = Keypair.random();
  return { publicKey: kp.publicKey(), secretKey: kp.secret() };
}

export async function fundTestnetAccount(publicKey) {
  const res = await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Friendbot funding failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return res.json();
}

export async function getXlmBalance(publicKey, server = createHorizonServer()) {
  const account = await server.loadAccount(publicKey);
  const native = account.balances.find((b) => b.asset_type === "native");
  return native ? Number(native.balance) : 0;
}

function sanitizeMemo(label, fallback = "OrbitalVault") {
  const clean = String(label || fallback)
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .slice(0, 28);
  return clean || fallback;
}

function assertTimeoutSeconds(timeoutSeconds) {
  const secs = Math.floor(Number(timeoutSeconds));
  if (!Number.isFinite(secs) || secs < 1) {
    throw new Error("Timeout window must be at least 1 second.");
  }
  return secs;
}

/**
 * Mode A: Native Layer-1 Time-Locked Claimable Balance Escrow.
 * - Freelancer can claim before deadline (relative to ledger close time).
 * - Buyer automatically regains unconditional reclaim rights after deadline.
 */
export async function createMilestoneEscrow({
  buyerSecret,
  freelancerPublicKey,
  amountXlm,
  timeoutSeconds = 86400,
  scopeLabel = "OV Milestone",
  server = createHorizonServer(),
}) {
  const buyerKp = Keypair.fromSecret(buyerSecret);
  const buyerAccount = await server.loadAccount(buyerKp.publicKey());
  const amt = formatXlm(amountXlm);
  const secs = assertTimeoutSeconds(timeoutSeconds);

  // Use native predicateBeforeRelativeTime + predicateNot so neither party depends on a custodian.
  const freelancerWindow = Claimant.predicateBeforeRelativeTime(secs);
  const refundWindow = Claimant.predicateNot(Claimant.predicateBeforeRelativeTime(secs));

  const claimants = [
    new Claimant(freelancerPublicKey, freelancerWindow),
    new Claimant(buyerKp.publicKey(), refundWindow),
  ];

  const tx = new TransactionBuilder(buyerAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text(sanitizeMemo(scopeLabel, "OV-Escrow")))
    .addOperation(
      Operation.createClaimableBalance({
        asset: Asset.native(),
        amount: amt,
        claimants,
      })
    )
    .setTimeout(60)
    .build();

  tx.sign(buyerKp);
  const submitted = await server.submitTransaction(tx);

  // Extract canonical claimable balance ID from Horizon effects for this transaction.
  const effects = await server.effects().forTransaction(submitted.hash).limit(20).call();
  const created = effects.records.find((r) => r.type === "claimable_balance_created");
  if (!created || !created.balance_id) {
    throw new Error("Claimable balance created, but balance_id was not returned in Horizon effects.");
  }

  return {
    mode: "claimable_balance",
    balanceId: created.balance_id,
    hash: submitted.hash,
    ledger: submitted.ledger,
    amountXlm: amt,
    timeoutSeconds: secs,
    buyerPublicKey: buyerKp.publicKey(),
    freelancerPublicKey,
    scopeLabel: sanitizeMemo(scopeLabel, "OV-Escrow"),
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Claim an open Claimable Balance milestone (called by Freelancer before timeout).
 */
export async function claimMilestone({
  freelancerSecret,
  balanceId,
  server = createHorizonServer(),
}) {
  const freelancerKp = Keypair.fromSecret(freelancerSecret);
  const account = await server.loadAccount(freelancerKp.publicKey());

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text("OV-Claim"))
    .addOperation(
      Operation.claimClaimableBalance({
        balanceId,
      })
    )
    .setTimeout(60)
    .build();

  tx.sign(freelancerKp);
  const submitted = await server.submitTransaction(tx);

  return {
    action: "claim",
    balanceId,
    hash: submitted.hash,
    ledger: submitted.ledger,
    claimantPublicKey: freelancerKp.publicKey(),
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Reclaim an expired Claimable Balance milestone (called by Buyer after timeout).
 */
export async function reclaimExpiredMilestone({
  buyerSecret,
  balanceId,
  server = createHorizonServer(),
}) {
  const buyerKp = Keypair.fromSecret(buyerSecret);
  const account = await server.loadAccount(buyerKp.publicKey());

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text("OV-Reclaim"))
    .addOperation(
      Operation.claimClaimableBalance({
        balanceId,
      })
    )
    .setTimeout(60)
    .build();

  tx.sign(buyerKp);
  const submitted = await server.submitTransaction(tx);

  return {
    action: "reclaim",
    balanceId,
    hash: submitted.hash,
    ledger: submitted.ledger,
    claimantPublicKey: buyerKp.publicKey(),
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Mode B: Native Layer-1 2-of-2 Co-Signed Multi-Sig Escrow Vault.
 * Buyer creates a dedicated vault account, funds it, and enforces medThreshold=2
 * with Buyer (weight 1) + Freelancer (weight 1). Neither party can spend alone.
 */
export async function createMultisigVault({
  buyerSecret,
  freelancerPublicKey,
  depositXlm,
  scopeLabel = "OV Vault",
  server = createHorizonServer(),
}) {
  const buyerKp = Keypair.fromSecret(buyerSecret);
  const vaultKp = Keypair.random();
  const buyerAccount = await server.loadAccount(buyerKp.publicKey());

  // Minimum vault balance must cover base reserves (3 x 0.5 XLM = 1.5 XLM for account + extra signer) + deposit + fees.
  const depositNum = Number(depositXlm);
  if (!Number.isFinite(depositNum) || depositNum <= 0) {
    throw new Error("Vault deposit must be a positive number.");
  }
  const reserveBuffer = 2.0;
  const startingBalance = (depositNum + reserveBuffer).toFixed(7);

  const tx = new TransactionBuilder(buyerAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text(sanitizeMemo(scopeLabel, "OV-Vault")))
    .addOperation(
      Operation.createAccount({
        destination: vaultKp.publicKey(),
        startingBalance,
      })
    )
    .addOperation(
      Operation.setOptions({
        source: vaultKp.publicKey(),
        signer: {
          ed25519PublicKey: freelancerPublicKey,
          weight: 1,
        },
        masterWeight: 1,
        lowThreshold: 2,
        medThreshold: 2,
        highThreshold: 2,
      })
    )
    .setTimeout(60)
    .build();

  // Both buyer (funding) and vault master key (setting options) sign setup.
  tx.sign(buyerKp, vaultKp);
  const submitted = await server.submitTransaction(tx);

  return {
    mode: "multisig_2of2",
    vaultPublicKey: vaultKp.publicKey(),
    vaultMasterSecret: vaultKp.secret(),
    hash: submitted.hash,
    ledger: submitted.ledger,
    depositXlm: depositNum.toFixed(7),
    reserveBufferXlm: reserveBuffer.toFixed(7),
    startingBalanceXlm: startingBalance,
    buyerPublicKey: buyerKp.publicKey(),
    freelancerPublicKey,
    scopeLabel: sanitizeMemo(scopeLabel, "OV-Vault"),
    explorerUrl: expertTxUrl(submitted.hash),
    vaultExplorerUrl: expertAccountUrl(vaultKp.publicKey()),
  };
}

/**
 * Release funds from a 2-of-2 vault with BOTH signatures (Vault/Buyer key + Freelancer key).
 * Uses accountMerge into Freelancer or Buyer to return reserves cleanly, or direct payment.
 */
export async function releaseMultisigPayment({
  vaultMasterSecret,
  freelancerSecret,
  destinationPublicKey,
  amountXlm,
  server = createHorizonServer(),
}) {
  const vaultKp = Keypair.fromSecret(vaultMasterSecret);
  const freelancerKp = Keypair.fromSecret(freelancerSecret);
  const vaultAccount = await server.loadAccount(vaultKp.publicKey());
  const amt = formatXlm(amountXlm);

  const tx = new TransactionBuilder(vaultAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text("OV-2of2-Release"))
    .addOperation(
      Operation.payment({
        destination: destinationPublicKey,
        asset: Asset.native(),
        amount: amt,
      })
    )
    .setTimeout(60)
    .build();

  // Requires BOTH signatures to satisfy medThreshold = 2 on-chain.
  tx.sign(vaultKp, freelancerKp);
  const submitted = await server.submitTransaction(tx);

  return {
    action: "multisig_release",
    vaultPublicKey: vaultKp.publicKey(),
    destinationPublicKey,
    amountXlm: amt,
    hash: submitted.hash,
    ledger: submitted.ledger,
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

export async function listClaimableBalancesFor(publicKey, server = createHorizonServer()) {
  const page = await server.claimableBalances().claimant(publicKey).limit(20).call();
  return page.records;
}
