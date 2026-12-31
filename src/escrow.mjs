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

/**
 * Cross-runtime SHA-256 hex digest (works identically in Node 22+ and browsers).
 */
export async function sha256Hex(text) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is unavailable in this runtime.");
  }
  const bytes = new TextEncoder().encode(String(text ?? ""));
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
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
 * Mode A (Single): Native Layer-1 Time-Locked Claimable Balance Escrow.
 * - Freelancer can claim before deadline (relative to ledger close time).
 * - Buyer automatically regains unconditional reclaim rights after deadline.
 */
export async function createMilestoneEscrow({
  buyerSecret,
  freelancerPublicKey,
  amountXlm,
  timeoutSeconds = 86400,
  scopeLabel = "OV Milestone",
  deliverableSpec = "",
  server = createHorizonServer(),
}) {
  const buyerKp = Keypair.fromSecret(buyerSecret);
  const buyerAccount = await server.loadAccount(buyerKp.publicKey());
  const amt = formatXlm(amountXlm);
  const secs = assertTimeoutSeconds(timeoutSeconds);

  const freelancerWindow = Claimant.predicateBeforeRelativeTime(secs);
  const refundWindow = Claimant.predicateNot(Claimant.predicateBeforeRelativeTime(secs));

  const claimants = [
    new Claimant(freelancerPublicKey, freelancerWindow),
    new Claimant(buyerKp.publicKey(), refundWindow),
  ];

  const proofHash = deliverableSpec && deliverableSpec.trim()
    ? await sha256Hex(deliverableSpec.trim())
    : null;

  const tx = new TransactionBuilder(buyerAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(proofHash ? Memo.hash(proofHash) : Memo.text(sanitizeMemo(scopeLabel, "OV-Escrow")))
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

  const effects = await server.effects().forTransaction(submitted.hash).limit(20).call();
  const created = effects.records.find((r) => r.type === "claimable_balance_created");
  if (!created || !created.balance_id) {
    throw new Error("Claimable balance created, but balance_id was not returned in Horizon effects.");
  }

  return {
    mode: "claimable_balance",
    balanceId: created.balance_id,
    proofHash,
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
 * Mode A (Atomic Batch): Lock 1 to 5 time-locked milestones in ONE atomic Stellar transaction,
 * optionally stamping the SHA-256 hash of the deliverable specification via Memo.hash.
 */
export async function createMilestoneBatch({
  buyerSecret,
  freelancerPublicKey,
  milestones,
  deliverableSpec = "",
  server = createHorizonServer(),
}) {
  if (!Array.isArray(milestones) || milestones.length < 1 || milestones.length > 5) {
    throw new Error("milestones must be an array containing 1 to 5 items.");
  }

  const buyerKp = Keypair.fromSecret(buyerSecret);
  const buyerAccount = await server.loadAccount(buyerKp.publicKey());

  const normalized = milestones.map((m, idx) => ({
    index: idx + 1,
    amountXlm: formatXlm(m.amountXlm),
    timeoutSeconds: assertTimeoutSeconds(m.timeoutSeconds ?? 86400),
    label: sanitizeMemo(m.label || `Milestone ${idx + 1}`, `M${idx + 1}`),
  }));

  const proofHash = deliverableSpec && deliverableSpec.trim()
    ? await sha256Hex(deliverableSpec.trim())
    : null;

  const builder = new TransactionBuilder(buyerAccount, {
    fee: String(Number(BASE_FEE) * normalized.length),
    networkPassphrase: NETWORK_PASSPHRASE,
  }).addMemo(proofHash ? Memo.hash(proofHash) : Memo.text("OV-Batch"));

  for (const m of normalized) {
    const freelancerWindow = Claimant.predicateBeforeRelativeTime(m.timeoutSeconds);
    const refundWindow = Claimant.predicateNot(Claimant.predicateBeforeRelativeTime(m.timeoutSeconds));
    builder.addOperation(
      Operation.createClaimableBalance({
        asset: Asset.native(),
        amount: m.amountXlm,
        claimants: [
          new Claimant(freelancerPublicKey, freelancerWindow),
          new Claimant(buyerKp.publicKey(), refundWindow),
        ],
      })
    );
  }

  const tx = builder.setTimeout(60).build();
  tx.sign(buyerKp);
  const submitted = await server.submitTransaction(tx);

  const effects = await server.effects().forTransaction(submitted.hash).limit(30).call();
  const createdRecords = effects.records.filter((r) => r.type === "claimable_balance_created");
  const balanceIds = createdRecords.map((r) => r.balance_id).filter(Boolean);
  if (balanceIds.length !== normalized.length) {
    throw new Error(`Expected ${normalized.length} claimable balances, got ${balanceIds.length}.`);
  }

  const enriched = normalized.map((m, i) => ({ ...m, balanceId: balanceIds[i] }));

  return {
    mode: "claimable_batch",
    hash: submitted.hash,
    ledger: submitted.ledger,
    proofHash,
    balanceIds,
    milestones: enriched,
    totalXlm: normalized.reduce((s, m) => s + Number(m.amountXlm), 0).toFixed(7),
    buyerPublicKey: buyerKp.publicKey(),
    freelancerPublicKey,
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
 * with Vault/Buyer (weight 1) + Freelancer (weight 1). Neither party can spend alone.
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

  const depositNum = Number(depositXlm);
  if (!Number.isFinite(depositNum) || depositNum <= 0) {
    throw new Error("Vault deposit must be a positive number.");
  }
  const reserveBuffer = 2.0;
  const startingBalance = (depositNum + reserveBuffer).toFixed(7);

  const tx = new TransactionBuilder(buyerAccount, {
    fee: String(Number(BASE_FEE) * 2),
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

/**
 * Mode C: Native Layer-1 2-of-3 Arbitrated Dispute Vault.
 * Permanently neuters the vault master key (masterWeight = 0) and installs
 * three equal-weight ed25519 signers: Buyer (1), Freelancer (1), Arbiter (1),
 * with low/med/high thresholds = 2. Any two parties can settle or refund.
 */
export async function createArbitratedVault({
  buyerSecret,
  freelancerPublicKey,
  arbiterPublicKey,
  depositXlm,
  deliverableSpec = "",
  server = createHorizonServer(),
}) {
  const buyerKp = Keypair.fromSecret(buyerSecret);
  const vaultKp = Keypair.random();
  const buyerAccount = await server.loadAccount(buyerKp.publicKey());

  const depositNum = Number(depositXlm);
  if (!Number.isFinite(depositNum) || depositNum <= 0) {
    throw new Error("Vault deposit must be a positive number.");
  }
  const uniqueKeys = new Set([buyerKp.publicKey(), freelancerPublicKey, arbiterPublicKey]);
  if (uniqueKeys.size !== 3) {
    throw new Error("Buyer, Freelancer, and Arbiter must be 3 distinct public keys.");
  }

  // Reserve buffer covers base reserve (1.0 XLM) + 3 extra ed25519 signers (1.5 XLM) + fee headroom.
  const reserveBuffer = 3.0;
  const startingBalance = (depositNum + reserveBuffer).toFixed(7);
  const proofHash = deliverableSpec && deliverableSpec.trim()
    ? await sha256Hex(deliverableSpec.trim())
    : null;

  const tx = new TransactionBuilder(buyerAccount, {
    fee: String(Number(BASE_FEE) * 4),
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(proofHash ? Memo.hash(proofHash) : Memo.text("OV-2of3-Vault"))
    .addOperation(
      Operation.createAccount({
        destination: vaultKp.publicKey(),
        startingBalance,
      })
    )
    .addOperation(
      Operation.setOptions({
        source: vaultKp.publicKey(),
        signer: { ed25519PublicKey: buyerKp.publicKey(), weight: 1 },
      })
    )
    .addOperation(
      Operation.setOptions({
        source: vaultKp.publicKey(),
        signer: { ed25519PublicKey: freelancerPublicKey, weight: 1 },
      })
    )
    .addOperation(
      Operation.setOptions({
        source: vaultKp.publicKey(),
        signer: { ed25519PublicKey: arbiterPublicKey, weight: 1 },
        masterWeight: 0,
        lowThreshold: 2,
        medThreshold: 2,
        highThreshold: 2,
      })
    )
    .setTimeout(60)
    .build();

  tx.sign(buyerKp, vaultKp);
  const submitted = await server.submitTransaction(tx);

  return {
    mode: "multisig_2of3",
    vaultPublicKey: vaultKp.publicKey(),
    hash: submitted.hash,
    ledger: submitted.ledger,
    proofHash,
    depositXlm: depositNum.toFixed(7),
    reserveBufferXlm: reserveBuffer.toFixed(7),
    startingBalanceXlm: startingBalance,
    buyerPublicKey: buyerKp.publicKey(),
    freelancerPublicKey,
    arbiterPublicKey,
    explorerUrl: expertTxUrl(submitted.hash),
    vaultExplorerUrl: expertAccountUrl(vaultKp.publicKey()),
  };
}

/**
 * Resolve/release a Mode C 2-of-3 Arbitrated Vault using ANY two authorized signers
 * (Buyer + Freelancer happy path, Freelancer + Arbiter payout, or Buyer + Arbiter refund).
 */
export async function releaseArbitratedVault({
  vaultPublicKey,
  signer1Secret,
  signer2Secret = null,
  destinationPublicKey,
  amountXlm,
  resolutionNote = "",
  server = createHorizonServer(),
}) {
  const s1 = Keypair.fromSecret(signer1Secret);
  const s2 = signer2Secret ? Keypair.fromSecret(signer2Secret) : null;
  const vaultAccount = await server.loadAccount(vaultPublicKey);
  const amt = formatXlm(amountXlm);
  const resolutionHash = resolutionNote && resolutionNote.trim()
    ? await sha256Hex(resolutionNote.trim())
    : null;

  const tx = new TransactionBuilder(vaultAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(resolutionHash ? Memo.hash(resolutionHash) : Memo.text("OV-2of3-Resolve"))
    .addOperation(
      Operation.payment({
        destination: destinationPublicKey,
        asset: Asset.native(),
        amount: amt,
      })
    )
    .setTimeout(60)
    .build();

  if (s2) {
    tx.sign(s1, s2);
  } else {
    tx.sign(s1);
  }
  const submitted = await server.submitTransaction(tx);

  return {
    action: "arbitrated_release",
    vaultPublicKey,
    destinationPublicKey,
    amountXlm: amt,
    signers: s2 ? [s1.publicKey(), s2.publicKey()] : [s1.publicKey()],
    resolutionHash,
    hash: submitted.hash,
    ledger: submitted.ledger,
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Freighter Wallet Extension helpers (optional mainnet/testnet UX path; safe in Node).
 */
export function detectFreighter() {
  if (typeof window === "undefined") return false;
  return Boolean(window.freighterApi || window.freighter);
}

export async function connectFreighter() {
  if (!detectFreighter()) {
    throw new Error("Freighter wallet extension not detected. Install Freighter or use Friendbot Testnet keys.");
  }
  const api = window.freighterApi || window.freighter;
  const res = typeof api.requestAccess === "function"
    ? await api.requestAccess()
    : await api.getAddress();
  const publicKey = typeof res === "string" ? res : (res.address || res.publicKey);
  const net = typeof api.getNetwork === "function" ? await api.getNetwork() : { network: "TESTNET" };
  return {
    publicKey,
    network: typeof net === "string" ? net : (net.network || "TESTNET"),
  };
}

export async function buildUnsignedMilestoneXdr({
  buyerPublicKey,
  freelancerPublicKey,
  amountXlm,
  timeoutSeconds = 86400,
  deliverableSpec = "",
  server = createHorizonServer(),
}) {
  const buyerAccount = await server.loadAccount(buyerPublicKey);
  const amt = formatXlm(amountXlm);
  const secs = assertTimeoutSeconds(timeoutSeconds);
  const proofHash = deliverableSpec && deliverableSpec.trim()
    ? await sha256Hex(deliverableSpec.trim())
    : null;

  const tx = new TransactionBuilder(buyerAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(proofHash ? Memo.hash(proofHash) : Memo.text("OV-Escrow"))
    .addOperation(
      Operation.createClaimableBalance({
        asset: Asset.native(),
        amount: amt,
        claimants: [
          new Claimant(freelancerPublicKey, Claimant.predicateBeforeRelativeTime(secs)),
          new Claimant(buyerPublicKey, Claimant.predicateNot(Claimant.predicateBeforeRelativeTime(secs))),
        ],
      })
    )
    .setTimeout(120)
    .build();

  return { xdr: tx.toXDR(), proofHash, networkPassphrase: NETWORK_PASSPHRASE };
}

export async function submitSignedXdr(signedXdr, server = createHorizonServer()) {
  const tx = TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
  const submitted = await server.submitTransaction(tx);
  return {
    hash: submitted.hash,
    ledger: submitted.ledger,
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

export async function listClaimableBalancesFor(publicKey, server = createHorizonServer()) {
  const page = await server.claimableBalances().claimant(publicKey).limit(20).call();
  return page.records;
}
