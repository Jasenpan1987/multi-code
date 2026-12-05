// Which Multi-Code restores the sessions contacts.json marks open: the one holding
// the lock beside it. A dev build run without --user-data-dir shares the installed
// app's folder (CLAUDE.md, Data Storage), and a second app restoring them would put
// a second CLI on every session the first has open.

import { spawn, type ChildProcess } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it, vi } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-store-lock-test-"));
const lockFile = path.join(dir, "contacts.lock");

vi.mock("electron", () => ({ app: { getPath: () => dir } }));

const { claimContacts } = await import("./store");

// Another app holding the lock: a process of its own, as the other Multi-Code is.
// Resolves once it holds it.
function otherHolder(): Promise<ChildProcess> {
  const child = spawn(
    process.execPath,
    [
      "-e",
      `const fs = require("fs");
       const { O_RDWR, O_CREAT, O_NONBLOCK } = fs.constants;
       fs.openSync(${JSON.stringify(lockFile)}, O_RDWR | O_CREAT | O_NONBLOCK | 0x20, 0o600);
       console.log("held");
       setInterval(() => {}, 1000);`,
    ],
    { stdio: ["ignore", "pipe", "inherit"] }
  );
  return new Promise((resolve, reject) => {
    child.stdout?.once("data", () => resolve(child));
    child.once("exit", (code) => reject(new Error(`holder exited ${code}`)));
  });
}

function gone(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) resolve();
    else child.once("exit", () => resolve());
  });
}

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe.runIf(process.platform === "darwin")("claimContacts", () => {
  it("is refused while another app holds the lock, and taken once that app is killed", async () => {
    const holder = await otherHolder();
    try {
      expect(claimContacts()).toBe(false);
    } finally {
      // A crash: the system lets the lock go with the process, so no lock is left
      // behind to stop the next launch's restore.
      holder.kill("SIGKILL");
      await gone(holder);
    }
    expect(claimContacts()).toBe(true);
  });

  it("is held for as long as this app runs, and asking again keeps it", async () => {
    expect(claimContacts()).toBe(true);
    expect(fs.statSync(lockFile).mode & 0o777).toBe(0o600);

    // Another app launched now doesn't get it.
    const child = spawn(
      process.execPath,
      [
        "-e",
        `const fs = require("fs");
         const { O_RDWR, O_CREAT, O_NONBLOCK } = fs.constants;
         try { fs.openSync(${JSON.stringify(lockFile)}, O_RDWR | O_CREAT | O_NONBLOCK | 0x20); console.log("got it"); }
         catch (e) { console.log(e.code); }`,
      ],
      { stdio: ["ignore", "pipe", "inherit"] }
    );
    let out = "";
    child.stdout?.on("data", (d) => (out += d));
    await gone(child);
    expect(out.trim()).toBe("EAGAIN");
  });
});
