import {
  Asset,
  BASE_FEE,
  Claimant,
  Horizon,
  Keypair,
  Memo,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
} from "@stellar/stellar-sdk";

export const HORIZON_TESTNET_URL = "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const STELLAR_EXPERT_TX = "https://stellar.expert/explorer/testnet/tx/";
export const STELLAR_EXPERT_ACCOUNT = "https://stellar.expert/explorer/testnet/account/";
export const STELLAR_LAB_XDR = "https://lab.stellar.org/xdr/view?input=";
export const NETWORK_PASSPHRASE = Networks.TESTNET;

function bytesToHex(bytes) {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex) {
  const clean = String(hex || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error("Expected a 64-character hex SHA-256 hash.");
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function resolveAsset(assetConfig = null) {
  if (!assetConfig || !assetConfig.code || String(assetConfig.code).toUpperCase() === "XLM") {
    return Asset.native();
  }
  const code = String(assetConfig.code).trim();
  const issuer = String(assetConfig.issuer || "").trim();
  if (!/^[A-Za-z0-9]{1,12}$/.test(code)) {
    throw new Error("Asset code must be 1 to 12 alphanumeric characters.");
  }
  if (!StrKey.isValidEd25519PublicKey(issuer)) {
    throw new Error("Asset issuer must be a valid Stellar public key (G...).");
  }
  return new Asset(code, issuer);
}

export function buildSep0007TxUri(xdrBase64) {
  return `web+stellar:tx?xdr=${encodeURIComponent(String(xdrBase64 || "").trim())}&network_passphrase=${encodeURIComponent(NETWORK_PASSPHRASE)}`;
}

/**
 * Decode any Stellar transaction envelope XDR into structured fields for live UI inspection.
 */
export function decodeTransactionXdr(xdrBase64) {
  const clean = String(xdrBase64 || "").trim();
  if (!clean) throw new Error("XDR string is empty.");
  const tx = TransactionBuilder.fromXDR(clean, NETWORK_PASSPHRASE);
  const memoType = tx.memo ? tx.memo.type : "none";
  let memoValue = "";
  if (tx.memo && tx.memo.value !== null && tx.memo.value !== undefined) {
    memoValue = typeof tx.memo.value === "string"
      ? tx.memo.value
      : bytesToHex(tx.memo.value);
  }
  return {
    hash: bytesToHex(tx.hash()),
    source: tx.source,
    sequence: String(tx.sequence),
    fee: String(tx.fee),
    memoType,
    memoValue,
    timeBounds: tx.timeBounds || null,
    operationCount: tx.operations.length,
    operations: tx.operations.map((o) => ({
      type: o.type,
      source: o.source || tx.source,
      amount: o.amount || o.startingBalance || null,
      assetCode: o.asset ? (o.asset.isNative && o.asset.isNative() ? "XLM" : o.asset.code) : null,
      destination: o.destination || null,
      balanceId: o.balanceId || null,
      signerType: o.signer
        ? (o.signer.preAuthTx ? "preAuthTx" : o.signer.ed25519PublicKey ? "ed25519" : "hash")
        : null,
      signerWeight: o.signer ? o.signer.weight : null,
      masterWeight: o.masterWeight !== undefined ? o.masterWeight : null,
    })),
    signatureCount: tx.signatures.length,
    xdr: clean,
    sep0007Uri: buildSep0007TxUri(clean),
    labUrl: `${STELLAR_LAB_XDR}${encodeURIComponent(clean)}`,
  };
}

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

export async function getAssetBalance(publicKey, assetConfig = null, server = createHorizonServer()) {
  const asset = resolveAsset(assetConfig);
  const account = await server.loadAccount(publicKey);
  if (asset.isNative()) {
    const native = account.balances.find((b) => b.asset_type === "native");
    return native ? Number(native.balance) : 0;
  }
  const match = account.balances.find(
    (b) => b.asset_code === asset.getCode() && b.asset_issuer === asset.getIssuer()
  );
  return match ? Number(match.balance) : 0;
}

/**
 * Atomic Testnet stablecoin setup: creates trustlines for all recipient accounts
 * and mints `amount` of `assetCode` (default OVUSD) to the first recipient (Buyer).
 */
export async function issueTestnetStablecoin({
  issuerSecret,
  recipientSecrets,
  amount = "250.0000000",
  assetCode = "OVUSD",
  server = createHorizonServer(),
}) {
  if (!Array.isArray(recipientSecrets) || recipientSecrets.length < 1) {
    throw new Error("recipientSecrets must contain at least 1 funded account secret.");
  }
  const issuerKp = Keypair.fromSecret(issuerSecret);
  const recipientKps = recipientSecrets.map((s) => Keypair.fromSecret(s));
  const asset = resolveAsset({ code: assetCode, issuer: issuerKp.publicKey() });
  const amt = formatXlm(amount);
  const issuerAccount = await server.loadAccount(issuerKp.publicKey());

  const opCount = recipientKps.length + 1;
  const builder = new TransactionBuilder(issuerAccount, {
    fee: String(Number(BASE_FEE) * opCount),
    networkPassphrase: NETWORK_PASSPHRASE,
  }).addMemo(Memo.text(`OV-Mint-${asset.getCode()}`.slice(0, 28)));

  for (const rkp of recipientKps) {
    builder.addOperation(
      Operation.changeTrust({
        source: rkp.publicKey(),
        asset,
      })
    );
  }

  builder.addOperation(
    Operation.payment({
      source: issuerKp.publicKey(),
      destination: recipientKps[0].publicKey(),
      asset,
      amount: amt,
    })
  );

  const tx = builder.setTimeout(60).build();
  tx.sign(issuerKp, ...recipientKps);
  const submitted = await server.submitTransaction(tx);

  return {
    assetCode: asset.getCode(),
    assetIssuer: issuerKp.publicKey(),
    amount: amt,
    mintedTo: recipientKps[0].publicKey(),
    trustlinesCreated: recipientKps.map((k) => k.publicKey()),
    hash: submitted.hash,
    ledger: submitted.ledger,
    xdr: tx.toXDR(),
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Live Horizon account & signer inspector for multi-sig vaults.
 */
export async function getVaultInspector(publicKey, server = createHorizonServer()) {
  const account = await server.loadAccount(publicKey);
  const native = account.balances.find((b) => b.asset_type === "native");
  return {
    publicKey,
    xlmBalance: native ? Number(native.balance) : 0,
    subentryCount: Number(account.subentry_count || 0),
    thresholds: {
      low: account.thresholds.low_threshold,
      med: account.thresholds.med_threshold,
      high: account.thresholds.high_threshold,
    },
    signers: (account.signers || []).map((s) => ({
      key: s.key,
      weight: s.weight,
      type: s.type,
      isMaster: s.key === publicKey,
    })),
    explorerUrl: expertAccountUrl(publicKey),
  };
}

/**
 * Intentionally submit an unauthorized single-signer payment to Horizon Testnet
 * and return the consensus rejection codes (proving tx_bad_auth live).
 */
export async function testUnauthorizedSpend({
  vaultPublicKey,
  unauthorizedSecret,
  destinationPublicKey,
  amountXlm,
  server = createHorizonServer(),
}) {
  const signerKp = Keypair.fromSecret(unauthorizedSecret);
  const vaultAccount = await server.loadAccount(vaultPublicKey);
  const amt = formatXlm(amountXlm);

  const tx = new TransactionBuilder(vaultAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text("OV-Solo-Test"))
    .addOperation(
      Operation.payment({
        destination: destinationPublicKey,
        asset: Asset.native(),
        amount: amt,
      })
    )
    .setTimeout(60)
    .build();

  tx.sign(signerKp);
  try {
    const unexpected = await server.submitTransaction(tx);
    return {
      rejected: false,
      hash: unexpected.hash,
      txResultCode: "tx_success",
      opResultCodes: [],
    };
  } catch (err) {
    const rc = err?.response?.data?.extras?.result_codes || {};
    return {
      rejected: true,
      txResultCode: rc.transaction || "tx_failed",
      opResultCodes: rc.operations || [],
    };
  }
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
 */
export async function createMilestoneEscrow({
  buyerSecret,
  freelancerPublicKey,
  amountXlm,
  timeoutSeconds = 86400,
  scopeLabel = "OV Milestone",
  deliverableSpec = "",
  assetConfig = null,
  server = createHorizonServer(),
}) {
  const buyerKp = Keypair.fromSecret(buyerSecret);
  const buyerAccount = await server.loadAccount(buyerKp.publicKey());
  const amt = formatXlm(amountXlm);
  const secs = assertTimeoutSeconds(timeoutSeconds);
  const asset = resolveAsset(assetConfig);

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
        asset,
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
    assetCode: asset.isNative() ? "XLM" : asset.getCode(),
    assetIssuer: asset.isNative() ? null : asset.getIssuer(),
    proofHash,
    hash: submitted.hash,
    ledger: submitted.ledger,
    amountXlm: amt,
    timeoutSeconds: secs,
    expiresAtMs: Date.now() + secs * 1000,
    buyerPublicKey: buyerKp.publicKey(),
    freelancerPublicKey,
    scopeLabel: sanitizeMemo(scopeLabel, "OV-Escrow"),
    xdr: tx.toXDR(),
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
  assetConfig = null,
  server = createHorizonServer(),
}) {
  if (!Array.isArray(milestones) || milestones.length < 1 || milestones.length > 5) {
    throw new Error("milestones must be an array containing 1 to 5 items.");
  }

  const buyerKp = Keypair.fromSecret(buyerSecret);
  const buyerAccount = await server.loadAccount(buyerKp.publicKey());
  const asset = resolveAsset(assetConfig);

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
        asset,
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

  const nowMs = Date.now();
  const enriched = normalized.map((m, i) => ({
    ...m,
    balanceId: balanceIds[i],
    expiresAtMs: nowMs + m.timeoutSeconds * 1000,
    status: "locked",
  }));

  return {
    mode: "claimable_batch",
    assetCode: asset.isNative() ? "XLM" : asset.getCode(),
    assetIssuer: asset.isNative() ? null : asset.getIssuer(),
    hash: submitted.hash,
    ledger: submitted.ledger,
    proofHash,
    balanceIds,
    milestones: enriched,
    totalXlm: normalized.reduce((s, m) => s + Number(m.amountXlm), 0).toFixed(7),
    buyerPublicKey: buyerKp.publicKey(),
    freelancerPublicKey,
    xdr: tx.toXDR(),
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
    xdr: tx.toXDR(),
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
    xdr: tx.toXDR(),
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Mode B: Native Layer-1 2-of-2 Co-Signed Multi-Sig Escrow Vault.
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
    xdr: tx.toXDR(),
    explorerUrl: expertTxUrl(submitted.hash),
    vaultExplorerUrl: expertAccountUrl(vaultKp.publicKey()),
  };
}

/**
 * Release funds from a 2-of-2 vault with BOTH signatures.
 * When buyerPublicKey is provided and sweepReserveToBuyer=true, atomically removes
 * the Freelancer signer, lowers thresholds, and calls accountMerge to return 100% of
 * the remaining ~2.0 XLM vault reserve cleanly back to the Buyer (zero dust accounts).
 */
export async function releaseMultisigPayment({
  vaultMasterSecret,
  freelancerSecret,
  destinationPublicKey,
  amountXlm,
  buyerPublicKey = null,
  sweepReserveToBuyer = true,
  server = createHorizonServer(),
}) {
  const vaultKp = Keypair.fromSecret(vaultMasterSecret);
  const freelancerKp = Keypair.fromSecret(freelancerSecret);
  const vaultAccount = await server.loadAccount(vaultKp.publicKey());
  const amt = formatXlm(amountXlm);
  const doSweep = Boolean(buyerPublicKey && sweepReserveToBuyer);
  const opCount = doSweep ? 3 : 1;

  const builder = new TransactionBuilder(vaultAccount, {
    fee: String(Number(BASE_FEE) * opCount),
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text(doSweep ? "OV-2of2-Sweep" : "OV-2of2-Release"))
    .addOperation(
      Operation.payment({
        destination: destinationPublicKey,
        asset: Asset.native(),
        amount: amt,
      })
    );

  if (doSweep) {
    builder
      .addOperation(
        Operation.setOptions({
          lowThreshold: 1,
          medThreshold: 1,
          highThreshold: 1,
          signer: { ed25519PublicKey: freelancerKp.publicKey(), weight: 0 },
        })
      )
      .addOperation(
        Operation.accountMerge({
          destination: buyerPublicKey,
        })
      );
  }

  const tx = builder.setTimeout(60).build();
  tx.sign(vaultKp, freelancerKp);
  const submitted = await server.submitTransaction(tx);

  return {
    action: doSweep ? "multisig_release_sweep" : "multisig_release",
    vaultPublicKey: vaultKp.publicKey(),
    destinationPublicKey,
    amountXlm: amt,
    reserveSweptTo: doSweep ? buyerPublicKey : null,
    hash: submitted.hash,
    ledger: submitted.ledger,
    xdr: tx.toXDR(),
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Mode C: Native Layer-1 2-of-3 Arbitrated Dispute Vault.
 * Permanently neuters vault master key (masterWeight = 0) and installs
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
    xdr: tx.toXDR(),
    explorerUrl: expertTxUrl(submitted.hash),
    vaultExplorerUrl: expertAccountUrl(vaultKp.publicKey()),
  };
}

/**
 * Resolve/release a Mode C 2-of-3 Arbitrated Vault using ANY two authorized signers.
 * When buyerPublicKey + allSigners are provided and sweepReserve=true, atomically
 * removes all 3 signers, zeroes thresholds, and merges the reserve back to Buyer.
 */
export async function releaseArbitratedVault({
  vaultPublicKey,
  signer1Secret,
  signer2Secret = null,
  destinationPublicKey,
  amountXlm,
  resolutionNote = "",
  buyerPublicKey = null,
  allSigners = null,
  sweepReserve = false,
  server = createHorizonServer(),
}) {
  const s1 = Keypair.fromSecret(signer1Secret);
  const s2 = signer2Secret ? Keypair.fromSecret(signer2Secret) : null;
  const vaultAccount = await server.loadAccount(vaultPublicKey);
  const amt = formatXlm(amountXlm);
  const resolutionHash = resolutionNote && resolutionNote.trim()
    ? await sha256Hex(resolutionNote.trim())
    : null;

  const canSweep = Boolean(
    sweepReserve &&
    buyerPublicKey &&
    s2 &&
    Array.isArray(allSigners) &&
    allSigners.length === 3
  );
  const nonSignerPub = canSweep
    ? allSigners.find((k) => k !== s1.publicKey() && k !== s2.publicKey())
    : null;
  const doSweep = Boolean(canSweep && nonSignerPub);
  const opCount = doSweep ? 5 : 1;

  const builder = new TransactionBuilder(vaultAccount, {
    fee: String(Number(BASE_FEE) * opCount),
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(resolutionHash ? Memo.hash(resolutionHash) : Memo.text("OV-2of3-Resolve"))
    .addOperation(
      Operation.payment({
        destination: destinationPublicKey,
        asset: Asset.native(),
        amount: amt,
      })
    );

  if (doSweep) {
    builder
      .addOperation(
        Operation.setOptions({
          lowThreshold: 1,
          medThreshold: 1,
          highThreshold: 1,
          signer: { ed25519PublicKey: nonSignerPub, weight: 0 },
        })
      )
      .addOperation(
        Operation.setOptions({
          signer: { ed25519PublicKey: s2.publicKey(), weight: 0 },
        })
      )
      .addOperation(
        Operation.setOptions({
          lowThreshold: 0,
          medThreshold: 0,
          highThreshold: 0,
          signer: { ed25519PublicKey: s1.publicKey(), weight: 0 },
        })
      )
      .addOperation(
        Operation.accountMerge({
          destination: buyerPublicKey,
        })
      );
  }

  const tx = builder.setTimeout(60).build();
  if (s2) {
    tx.sign(s1, s2);
  } else {
    tx.sign(s1);
  }
  const submitted = await server.submitTransaction(tx);

  return {
    action: doSweep ? "arbitrated_release_sweep" : "arbitrated_release",
    vaultPublicKey,
    destinationPublicKey,
    amountXlm: amt,
    reserveSweptTo: doSweep ? buyerPublicKey : null,
    signers: s2 ? [s1.publicKey(), s2.publicKey()] : [s1.publicKey()],
    resolutionHash,
    hash: submitted.hash,
    ledger: submitted.ledger,
    xdr: tx.toXDR(),
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Mode D: Zero-Key AI Agent Spend-Guardrail Vault (Protocol-Native preAuthTx).
 * Permanently neuters vault masterWeight = 0 and gives Buyer weight-2 admin control.
 * Individual agent payments are hash-locked by exact transaction digest (preAuthTx)
 * so an AI agent needs ZERO private keys and cannot alter amount, asset, or recipient.
 */
export async function createAgentGuardrailVault({
  buyerSecret,
  depositXlm,
  agentLabel = "AI-Agent",
  server = createHorizonServer(),
}) {
  const buyerKp = Keypair.fromSecret(buyerSecret);
  const vaultKp = Keypair.random();
  const buyerAccount = await server.loadAccount(buyerKp.publicKey());

  const depositNum = Number(depositXlm);
  if (!Number.isFinite(depositNum) || depositNum <= 0) {
    throw new Error("Vault deposit must be a positive number.");
  }
  const reserveBuffer = 3.0;
  const startingBalance = (depositNum + reserveBuffer).toFixed(7);

  const tx = new TransactionBuilder(buyerAccount, {
    fee: String(Number(BASE_FEE) * 2),
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text(sanitizeMemo(`OV-AI-${agentLabel}`, "OV-AI-Guard")))
    .addOperation(
      Operation.createAccount({
        destination: vaultKp.publicKey(),
        startingBalance,
      })
    )
    .addOperation(
      Operation.setOptions({
        source: vaultKp.publicKey(),
        signer: { ed25519PublicKey: buyerKp.publicKey(), weight: 2 },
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
    mode: "agent_guardrail",
    vaultPublicKey: vaultKp.publicKey(),
    buyerPublicKey: buyerKp.publicKey(),
    depositXlm: depositNum.toFixed(7),
    reserveBufferXlm: reserveBuffer.toFixed(7),
    startingBalanceXlm: startingBalance,
    agentLabel: sanitizeMemo(agentLabel, "AI-Agent"),
    hash: submitted.hash,
    ledger: submitted.ledger,
    xdr: tx.toXDR(),
    explorerUrl: expertTxUrl(submitted.hash),
    vaultExplorerUrl: expertAccountUrl(vaultKp.publicKey()),
  };
}

/**
 * Authorize one exact capped payment via native preAuthTx signer.
 * Uses Buyer as outer tx source so vaultAccount's sequence number stays unchanged.
 */
export async function authorizeAgentSpend({
  buyerSecret,
  vaultPublicKey,
  destinationPublicKey,
  amountXlm,
  validForSeconds = 3600,
  taskSpec = "",
  server = createHorizonServer(),
}) {
  const buyerKp = Keypair.fromSecret(buyerSecret);
  const [vaultAccount, buyerAccount] = await Promise.all([
    server.loadAccount(vaultPublicKey),
    server.loadAccount(buyerKp.publicKey()),
  ]);
  const amt = formatXlm(amountXlm);
  const secs = assertTimeoutSeconds(validForSeconds);
  const taskHash = taskSpec && taskSpec.trim() ? await sha256Hex(taskSpec.trim()) : null;

  const agentTx = new TransactionBuilder(vaultAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(taskHash ? Memo.hash(taskHash) : Memo.text("OV-Agent-Pay"))
    .addOperation(
      Operation.payment({
        destination: destinationPublicKey,
        asset: Asset.native(),
        amount: amt,
      })
    )
    .setTimeout(secs)
    .build();

  const preAuthHashHex = bytesToHex(agentTx.hash());

  const authTx = new TransactionBuilder(buyerAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text("OV-PreAuth-Set"))
    .addOperation(
      Operation.setOptions({
        source: vaultPublicKey,
        signer: { preAuthTx: preAuthHashHex, weight: 2 },
      })
    )
    .setTimeout(60)
    .build();

  authTx.sign(buyerKp);
  const submitted = await server.submitTransaction(authTx);

  return {
    action: "agent_authorize",
    vaultPublicKey,
    destinationPublicKey,
    amountXlm: amt,
    preAuthHashHex,
    taskHash,
    unsignedAgentXdr: agentTx.toXDR(),
    validForSeconds: secs,
    hash: submitted.hash,
    ledger: submitted.ledger,
    xdr: authTx.toXDR(),
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Execute an authorized agent spend with ZERO private keys and ZERO signatures.
 */
export async function executeGuardedAgentSpend({
  unsignedAgentXdr,
  server = createHorizonServer(),
}) {
  const tx = TransactionBuilder.fromXDR(unsignedAgentXdr, NETWORK_PASSPHRASE);
  const submitted = await server.submitTransaction(tx);
  return {
    action: "agent_execute",
    hash: submitted.hash,
    ledger: submitted.ledger,
    signatureCount: tx.signatures.length,
    xdr: unsignedAgentXdr,
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Attempt a tampered spend (+amount) with zero signatures to prove consensus rejects it.
 */
export async function testTamperedAgentSpend({
  vaultPublicKey,
  destinationPublicKey,
  tamperedAmountXlm,
  server = createHorizonServer(),
}) {
  const vaultAccount = await server.loadAccount(vaultPublicKey);
  const tx = new TransactionBuilder(vaultAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text("OV-Tamper-Test"))
    .addOperation(
      Operation.payment({
        destination: destinationPublicKey,
        asset: Asset.native(),
        amount: formatXlm(tamperedAmountXlm),
      })
    )
    .setTimeout(60)
    .build();

  try {
    const unexpected = await server.submitTransaction(tx);
    return { rejected: false, hash: unexpected.hash, txResultCode: "tx_success", opResultCodes: [] };
  } catch (err) {
    const rc = err?.response?.data?.extras?.result_codes || {};
    return {
      rejected: true,
      txResultCode: rc.transaction || "tx_failed",
      opResultCodes: rc.operations || [],
    };
  }
}

/**
 * Instantly revoke a previously authorized preAuthTx hash on-chain.
 */
export async function revokeAgentSpend({
  buyerSecret,
  vaultPublicKey,
  preAuthHashHex,
  server = createHorizonServer(),
}) {
  const buyerKp = Keypair.fromSecret(buyerSecret);
  const buyerAccount = await server.loadAccount(buyerKp.publicKey());
  const rawBytes = hexToBytes(preAuthHashHex);

  const tx = new TransactionBuilder(buyerAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addMemo(Memo.text("OV-PreAuth-Rev"))
    .addOperation(
      Operation.setOptions({
        source: vaultPublicKey,
        signer: { preAuthTx: bytesToHex(rawBytes), weight: 0 },
      })
    )
    .setTimeout(60)
    .build();

  tx.sign(buyerKp);
  const submitted = await server.submitTransaction(tx);

  return {
    action: "agent_revoke",
    vaultPublicKey,
    preAuthHashHex: bytesToHex(rawBytes),
    hash: submitted.hash,
    ledger: submitted.ledger,
    xdr: tx.toXDR(),
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Atomically strip Buyer + any dangling preAuthTx signers, zero thresholds,
 * and merge 100% of remaining XLM + reserve back to Buyer (zero dust).
 */
export async function closeAgentVault({
  buyerSecret,
  vaultPublicKey,
  server = createHorizonServer(),
}) {
  const buyerKp = Keypair.fromSecret(buyerSecret);
  const vaultAccount = await server.loadAccount(vaultPublicKey);

  const extraSigners = (vaultAccount.signers || []).filter(
    (s) => s.key !== vaultPublicKey && s.key !== buyerKp.publicKey() && s.weight > 0
  );
  const opCount = extraSigners.length + 2;

  const builder = new TransactionBuilder(vaultAccount, {
    fee: String(Number(BASE_FEE) * opCount),
    networkPassphrase: NETWORK_PASSPHRASE,
  }).addMemo(Memo.text("OV-AI-Close"));

  for (const s of extraSigners) {
    if (s.type === "preauth_tx") {
      builder.addOperation(
        Operation.setOptions({
          signer: { preAuthTx: bytesToHex(StrKey.decodePreAuthTx(s.key)), weight: 0 },
        })
      );
    } else if (s.type === "ed25519_public_key") {
      builder.addOperation(
        Operation.setOptions({
          signer: { ed25519PublicKey: s.key, weight: 0 },
        })
      );
    }
  }

  builder
    .addOperation(
      Operation.setOptions({
        lowThreshold: 0,
        medThreshold: 0,
        highThreshold: 0,
        signer: { ed25519PublicKey: buyerKp.publicKey(), weight: 0 },
      })
    )
    .addOperation(
      Operation.accountMerge({
        destination: buyerKp.publicKey(),
      })
    );

  const tx = builder.setTimeout(60).build();
  tx.sign(buyerKp);
  const submitted = await server.submitTransaction(tx);

  return {
    action: "agent_vault_close",
    vaultPublicKey,
    reserveSweptTo: buyerKp.publicKey(),
    hash: submitted.hash,
    ledger: submitted.ledger,
    xdr: tx.toXDR(),
    explorerUrl: expertTxUrl(submitted.hash),
  };
}

/**
 * Freighter Wallet Extension helpers (optional signing path; safe in Node).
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

export async function signAndSubmitWithFreighter({
  buyerPublicKey,
  freelancerPublicKey,
  amountXlm,
  timeoutSeconds = 86400,
  deliverableSpec = "",
  server = createHorizonServer(),
}) {
  if (!detectFreighter()) {
    throw new Error("Freighter extension not detected.");
  }
  const api = window.freighterApi || window.freighter;
  const { xdr, proofHash } = await buildUnsignedMilestoneXdr({
    buyerPublicKey,
    freelancerPublicKey,
    amountXlm,
    timeoutSeconds,
    deliverableSpec,
    server,
  });
  const signed = await api.signTransaction(xdr, { networkPassphrase: NETWORK_PASSPHRASE });
  const signedXdr = typeof signed === "string" ? signed : signed.signedTxXdr;
  const submitted = await submitSignedXdr(signedXdr, server);
  return { ...submitted, proofHash };
}

export async function listClaimableBalancesFor(publicKey, server = createHorizonServer()) {
  const page = await server.claimableBalances().claimant(publicKey).limit(20).call();
  return page.records;
}
