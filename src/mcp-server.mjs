#!/usr/bin/env node
/**
 * OrbitalVault v3.0 Zero-Dependency stdio MCP Server (JSON-RPC 2.0)
 * Exposes 4 live Stellar Testnet verification and zero-key agent execution tools.
 */
import readline from "node:readline";
import {
  createHorizonServer,
  executeGuardedAgentSpend,
  getVaultInspector,
  listClaimableBalancesFor,
  sha256Hex,
} from "./escrow.mjs";

const server = createHorizonServer();

const TOOLS = [
  {
    name: "stellar_inspect_vault",
    description: "Inspect a live Stellar Testnet account or multi-sig/guardrail vault (balance, thresholds, masterWeight, signers).",
    inputSchema: {
      type: "object",
      properties: {
        publicKey: { type: "string", description: "Stellar public key (G...)." },
      },
      required: ["publicKey"],
    },
  },
  {
    name: "stellar_list_claimable_balances",
    description: "List open time-locked Claimable Balance milestones for a Stellar Testnet address.",
    inputSchema: {
      type: "object",
      properties: {
        publicKey: { type: "string", description: "Claimant Stellar public key (G...)." },
      },
      required: ["publicKey"],
    },
  },
  {
    name: "stellar_verify_deliverable_hash",
    description: "Compute the SHA-256 hex digest of a deliverable spec and optionally verify it matches a live Horizon transaction Memo.hash.",
    inputSchema: {
      type: "object",
      properties: {
        deliverableSpec: { type: "string", description: "Exact deliverable agreement text." },
        txHash: { type: "string", description: "Optional 64-char Stellar Testnet transaction hash to verify on-chain Memo.hash." },
      },
      required: ["deliverableSpec"],
    },
  },
  {
    name: "stellar_execute_guarded_agent_xdr",
    description: "Submit a pre-authorized zero-key Stellar preAuthTx envelope XDR to Horizon Testnet (requires zero private keys).",
    inputSchema: {
      type: "object",
      properties: {
        unsignedAgentXdr: { type: "string", description: "Base64 XDR of a transaction hash-locked via preAuthTx." },
      },
      required: ["unsignedAgentXdr"],
    },
  },
];

async function callTool(name, args = {}) {
  if (name === "stellar_inspect_vault") {
    return await getVaultInspector(String(args.publicKey || ""), server);
  }
  if (name === "stellar_list_claimable_balances") {
    const records = await listClaimableBalancesFor(String(args.publicKey || ""), server);
    return records.map((r) => ({
      id: r.id,
      asset: r.asset,
      amount: r.amount,
      claimants: r.claimants,
    }));
  }
  if (name === "stellar_verify_deliverable_hash") {
    const spec = String(args.deliverableSpec || "").trim();
    const expectedHex = await sha256Hex(spec);
    if (!args.txHash) {
      return { expectedSha256: expectedHex, verifiedOnChain: null };
    }
    const tx = await server.transactions().transaction(String(args.txHash).trim()).call();
    const memoBase64 = tx.memo_type === "hash" ? tx.memo : null;
    const onChainHex = memoBase64 ? Buffer.from(memoBase64, "base64").toString("hex") : null;
    return {
      expectedSha256: expectedHex,
      txHash: tx.hash,
      memoType: tx.memo_type,
      onChainMemoHash: onChainHex,
      verifiedOnChain: onChainHex === expectedHex,
    };
  }
  if (name === "stellar_execute_guarded_agent_xdr") {
    return await executeGuardedAgentSpend({
      unsignedAgentXdr: String(args.unsignedAgentXdr || "").trim(),
      server,
    });
  }
  throw new Error(`Unknown tool: ${name}`);
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }
  const { id, method, params } = req;

  if (method === "notifications/initialized") return;

  if (method === "initialize") {
    send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "orbitalvault-mcp-server", version: "3.0.0" },
      },
    });
    return;
  }

  if (method === "tools/list") {
    send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    return;
  }

  if (method === "tools/call") {
    try {
      const data = await callTool(params?.name, params?.arguments);
      send({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        },
      });
    } catch (err) {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: JSON.stringify({ error: err.message }) }],
        },
      });
    }
    return;
  }

  if (id !== undefined) {
    send({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  }
});
