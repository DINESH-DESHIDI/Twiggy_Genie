import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { env } from "../config/env.js";
import { mcpBreaker } from "../lib/circuitBreaker.js";

/**
 * Creates an authenticated MCP client connected to the remote /mcp Streamable HTTP endpoint.
 * Genie Agent uses this strictly so all commerce operations cross the real MCP protocol boundary.
 */
export async function withMcpClient(bearerToken, fn, mcpUrl = env.MCP_SERVER_URL) {
  const client = new Client({
    name: "twiggy-genie-agent-client",
    version: "1.0.0",
  });

  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    },
  });

  try {
    await mcpBreaker.execute(() => client.connect(transport), { timeoutMs: 10_000 });
    return await fn(client);
  } finally {
    await client.close().catch(() => {});
  }
}

/**
 * Converts JSON Schema from MCP listTools() into Gemini-compatible function declarations.
 */
export function mcpToolsToGeminiDeclarations(mcpTools) {
  const sanitizeSchema = (schema) => {
    if (!schema || typeof schema !== "object") return { type: "OBJECT", properties: {} };
    const typeMap = {
      string: "STRING",
      number: "NUMBER",
      integer: "INTEGER",
      boolean: "BOOLEAN",
      array: "ARRAY",
      object: "OBJECT",
    };
    const out = {};
    if (schema.type && typeMap[schema.type]) {
      out.type = typeMap[schema.type];
    }
    if (schema.description) out.description = schema.description;
    if (Array.isArray(schema.enum)) out.enum = schema.enum;
    if (schema.properties && typeof schema.properties === "object") {
      out.properties = {};
      for (const [k, v] of Object.entries(schema.properties)) {
        out.properties[k] = sanitizeSchema(v);
      }
    }
    if (Array.isArray(schema.required) && schema.required.length > 0) {
      out.required = schema.required.filter((r) => out.properties && r in out.properties);
    }
    if (schema.items) {
      out.items = sanitizeSchema(schema.items);
    }
    return out;
  };

  return mcpTools.map((tool) => ({
    name: tool.name,
    description: tool.description || tool.title || tool.name,
    parameters: sanitizeSchema(tool.inputSchema),
  }));
}

export function parseMcpToolResult(result) {
  if (result?.structuredContent && typeof result.structuredContent === "object") {
    return result.structuredContent;
  }
  const textBlock = result?.content?.find((c) => c.type === "text");
  if (!textBlock?.text) return { ok: !result?.isError };
  try {
    return JSON.parse(textBlock.text);
  } catch {
    return { text: textBlock.text, error: Boolean(result?.isError) };
  }
}
