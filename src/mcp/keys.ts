// Connector links for the Dispatch MCP server (George, 2026-12-01): a random secret in the URL; only its fingerprint
// is kept in kv dispatch-mcp-keys (part = fingerprint), with whose texts it sends and when it was last used.
import { createHash, randomBytes } from 'node:crypto';
export const KEYS = 'dispatch-mcp-keys';
export const fingerprint = (key: string) => createHash('sha256').update(key).digest('hex');
export const newKey = () => randomBytes(24).toString('base64url');
export interface KeyRow { agent: string; label: string; at: number; tail: string; lastUsed?: number; off?: boolean }
