// Shared helpers for the test-browser scripts in this folder.
import puppeteer from "puppeteer-core";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

/** The repository root (the unpacked extension). */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Chrome derives an unpacked extension's id from its absolute path:
// the first 32 hex digits of sha256(path), with 0-f mapped to a-p.
const id = [...createHash("sha256").update(ROOT).digest("hex").slice(0, 32)]
  .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
  .join("");

/** Base URL of the extension's own pages in the test browser. */
export const EXT = `chrome-extension://${id}`;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Connect to the browser started by tools/launch.sh. */
export const connect = () => puppeteer.connect({ browserURL: "http://127.0.0.1:9333", defaultViewport: null });

/**
 * Read an Anthropic API key from the file named by MB_KEY_FILE. The key is
 * only ever handed to the throwaway test profile; never print it.
 */
export async function readKey() {
  const file = process.env.MB_KEY_FILE;
  if (!file) throw new Error("Set MB_KEY_FILE to a file containing your Anthropic API key.");
  const { readFileSync } = await import("node:fs");
  const raw = readFileSync(file, "utf8");
  return (raw.match(/sk-ant-[A-Za-z0-9_\-]+/) || [raw.trim()])[0];
}
