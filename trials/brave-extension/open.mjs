#!/usr/bin/env node
// Opens a throwaway Brave with the test extension, and deletes its profile when the test tab closes.
//   node open.mjs
// Brave is driven only to know that the tab closed and to quit it, over a private pipe: no debug port opens.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { testBrowser } from "../../scripts/test-browser.cjs";

export const BRAVE = process.env.BRAVE ?? (process.platform === "darwin"
  ? "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" : "brave-browser");
export const EXTENSION = path.join(path.dirname(fileURLToPath(import.meta.url)), "extension");
/**
 * In ms: what a closed tab gets to send its last sign-out, then what Brave gets to quit. A busy Mac needs
 * over 10 s, and a killed Brave loses what it had not written.
 */
export const WAIT = { signOut: 3_000, quit: 40_000 };
const REMOVE = { recursive: true, force: true, maxRetries: 20, retryDelay: 250 };
const PREFERENCES = {
  credentials_enable_service: false, credentials_enable_autosignin: false,
  profile: { password_manager_enabled: false }, autofill: { profile_enabled: false, credit_card_enabled: false },
  signin: { allowed: false }, session: { restore_on_startup: 5 },
};

/**
 * Starts Brave on a new profile, or again on `profile`, one an earlier `quit()` left. `finish()` quits it
 * and deletes the profile. `headless` opens no window; `software` asks for software drawing, for a test that compares
 * pixels.
 */
export async function openBrave({ args = [], headless = false, software = false, preferences = {}, extension = EXTENSION, profile: again = null } = {}) {
  const profile = again ?? fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ink-tools-brave-test-"));
  if (!again) {
    fs.mkdirSync(path.join(profile, "Default"));
    fs.writeFileSync(path.join(profile, "Default", "Preferences"),
      JSON.stringify({ ...PREFERENCES, ...preferences, profile: { ...PREFERENCES.profile, ...preferences.profile } }));
  }
  // On macOS Brave opens the last session's tabs again, whatever its preferences say; a test wants its own page.
  if (again) fs.rmSync(path.join(profile, "Default", "Sessions"), REMOVE);
  // Brave refuses to start as root with its sandbox: only so in a throwaway image, such as CI's (#885).
  const root = process.getuid?.() === 0 ? ["--no-sandbox"] : [];
  const program = testBrowser(BRAVE, { software, args: [
    `--user-data-dir=${profile}`, "--remote-debugging-pipe", `--load-extension=${extension}`, "--no-first-run",
    "--no-default-browser-check", "--use-mock-keychain", "--password-store=basic", "--disable-sync",
    "--disable-breakpad", "--disable-component-update", ...root, ...(headless ? ["--headless=new"] : []), ...args, "about:blank",
  ] });
  const child = spawn(program.executablePath, program.args, { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const ended = new Promise((resolve) => { child.once("exit", resolve); child.once("error", resolve); });
  const [input, output] = [child.stdio[3], child.stdio[4]];
  const waiting = new Map(), listeners = new Set();
  let next = 1, buffer = "";
  input.on("error", () => {});
  output.setEncoding("utf8");
  output.on("data", (chunk) => {
    buffer += chunk;
    for (let end; (end = buffer.indexOf("\0")) >= 0; buffer = buffer.slice(end + 1)) {
      const message = JSON.parse(buffer.slice(0, end));
      if (message.id === undefined) { for (const listener of listeners) listener(message); continue; }
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    }
  });
  const send = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
    const id = next++;
    waiting.set(id, { resolve, reject });
    void ended.then(() => reject(new Error("Brave closed")));
    input.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  });
  const quit = async () => {
    send("Browser.close").catch(() => {});
    const timer = setTimeout(() => child.kill("SIGKILL"), WAIT.quit);
    await ended;
    clearTimeout(timer);
  };
  const finish = async () => {
    await quit();
    fs.rmSync(profile, REMOVE);
    if (fs.existsSync(profile)) throw new Error(`the test profile is still at ${profile}`);
  };
  // Its first answer comes once it has started, after any wait for a free place, so no later limit counts that wait. A
  // Brave that never starts is found by the caller's first own request, as before.
  await send("Browser.getVersion").catch(() => {});
  return { profile, send, listen: (listener) => listeners.add(listener), ended, quit, finish };
}

/** Resolves when the extension's page is open, and then when it is closed or Brave quits. */
export async function testPage(brave) {
  let opened, closed, id = null;
  const open = new Promise((resolve) => { opened = resolve; });
  const close = new Promise((resolve) => { closed = resolve; });
  void brave.ended.then(() => { opened(null); closed(); });
  brave.listen(({ method, params }) => {
    const target = params?.targetInfo;
    if (target?.type === "page" && /^chrome-extension:.*\/page\.html$/.test(target.url)) { id ??= target.targetId; opened(id); }
    if (method === "Target.targetDestroyed" && params.targetId === id) closed();
  });
  await brave.send("Target.setDiscoverTargets", { discover: true });
  return { open, close };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.platform === "darwin" && !fs.existsSync(BRAVE)) { console.error("Brave is not in Applications."); process.exit(1); }
  const brave = await openBrave();
  let done;
  const stop = () => (done ??= brave.finish().then(
    () => { console.log("The trial Brave is closed and its profile deleted."); process.exit(0); },
    (error) => { console.error(`The trial profile was not deleted: ${brave.profile} (${error.message})`); process.exit(1); }));
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop);
  try {
    const { open, close } = await testPage(brave);
    if (await open) console.log("The trial Brave is open. Follow the page; closing its tab deletes everything.");
    else console.error("The trial Brave did not open.");
    await close;
    await new Promise((resolve) => setTimeout(resolve, WAIT.signOut));
  } finally { await stop(); }
}
