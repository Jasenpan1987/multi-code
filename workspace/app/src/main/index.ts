import {
  app,
  BrowserWindow,
  dialog,
  nativeImage,
  shell,
  type MessageBoxOptions,
} from "electron";
import path from "path";
import { processManager } from "./process-manager";
import { shellManager } from "./shell-manager";
import { registerIpcHandlers } from "./ipc-handlers";
import {
  registerMdimgSchemePrivileged,
  registerMdimgProtocol,
} from "./mdimg-protocol";
import { initRemote, shutdownRemote } from "./remote";
import { shutdownAlertServer, startAlertServer } from "./alert-server";
import { secretary } from "./secretary";
import { loadSettings } from "./settings-store";
import { paintDevSash } from "./dev-icon";
import { abortCloneForQuit } from "./new-project";
import { claimContacts } from "./store";

// Must run before app 'ready' — privileged scheme registration is only honored
// pre-ready. The handler itself is installed after ready (in whenReady).
registerMdimgSchemePrivileged();

// Whether this is the only Multi-Code on its userData folder (claimContacts). A dev
// build run without --user-data-dir shares the installed app's (CLAUDE.md, Data
// Storage). The one that starts second then restores nothing: the sessions it would
// start run in the first, and each would get a second CLI on the same conversation.
// It runs on otherwise, as before.
if (!claimContacts()) {
  const reason = "another Multi-Code uses this userData folder";
  console.warn(`[multi-code] ${reason}; the sessions open there are not restored here`);
  processManager.skipRestore(reason);
}

const iconPath = path.join(__dirname, "../renderer/assets/gaming.png");

// A dev run's Dock icon carries an orange DEV sash, so it isn't mistaken for the
// installed app next to it. See dev-icon.ts.
function dockIcon() {
  if (app.isPackaged) return iconPath;
  // Twice the file's 128px, which is what the Dock draws on a Retina screen
  // anyway, so the letters come out sharp rather than scaled up with the rest.
  const icon = nativeImage
    .createFromPath(iconPath)
    .resize({ width: 256, height: 256, quality: "best" });
  const { width, height } = icon.getSize();
  const bitmap = icon.toBitmap();
  paintDevSash(bitmap, width, height);
  return nativeImage.createFromBitmap(bitmap, { width, height });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    titleBarStyle: "hiddenInset",
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  processManager.setMainWindow(win);
  shellManager.setMainWindow(win);

  // Swallow the browser-style reload shortcuts. Multi-Code is an app, not a web
  // page — a reload wipes the renderer state (selected instance, terminals,
  // unread flags) while leaving the PTYs orphaned. Cmd/Ctrl+R and
  // Cmd/Ctrl+Shift+R are intercepted here rather than by rebuilding the whole
  // app menu, which would mean re-declaring every default edit/window item.
  win.webContents.on("before-input-event", (event, input) => {
    const mod = process.platform === "darwin" ? input.meta : input.control;
    if (mod && input.key.toLowerCase() === "r") {
      event.preventDefault();
    }
  });

  // The app never opens a second window. Whatever the page tries to open goes to
  // the default browser (web and mail links only) instead of a bare Electron one.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  // The red close button and Cmd+W hide the window; only a quit closes it. Its
  // terminals are each session's screen: what the CLI set up once as it started
  // (OpenCode's alternate screen and mouse reporting) and Claude's scrollback. A new
  // window started them blank, and the CLI, still running, never set them up again:
  // OpenCode's wheel stopped scrolling (2026-12-14). A Dock click shows it again;
  // elsewhere there is no Dock to bring it back, and closing it quits.
  win.on("close", (event) => {
    if (quitting || process.platform !== "darwin") return;
    event.preventDefault();
    // Hidden in full screen, it would leave its Space black.
    if (win.isFullScreen()) {
      hideOutOfFullScreen = true;
      win.once("leave-full-screen", () => {
        if (hideOutOfFullScreen) win.hide();
        hideOutOfFullScreen = false;
      });
      win.setFullScreen(false);
    } else {
      win.hide();
    }
  });

  win.loadFile(path.join(__dirname, "../renderer/index.html"));
}

app.whenReady().then(async () => {
  if (process.platform === "darwin" && app.dock) {
    try {
      app.dock.setIcon(dockIcon());
    } catch {
      // ignore — icon may not be loadable in dev
    }
  }
  registerMdimgProtocol();
  registerIpcHandlers();
  initRemote();
  // Subscribed before anything can spawn an instance. With the mode saved on, it
  // prepares whatever is live: at startup, nothing. The sessions restored from the
  // last run start once the window asks for the contacts, and their events reach it
  // as any session's do.
  secretary.start(loadSettings().secretaryMode);
  // Now rather than when the window asks: what the restore of last run's sessions
  // waits for (OpenCode's login-shell env) gets ready while the window starts.
  processManager.prepareSavedContacts();
  // Before the window, because the window is what spawns instances, and each
  // Claude instance needs the server's port and alert token in its launch files.
  await startAlertServer();
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// The window is hidden rather than closed (createWindow), so a Dock click shows it.
// One is made only when there is none yet.
app.on("activate", () => {
  const win = mainWindow();
  if (!win) {
    createWindow();
    return;
  }
  hideOutOfFullScreen = false;
  if (!win.isVisible()) win.show();
});

// Set once the user has said yes, so the app.quit() that follows the dialog goes
// straight through instead of asking again.
let quitConfirmed = false;
// Set once a quit goes through, so the window then closes rather than hides.
let quitting = false;
// Set while a close waits for the window to leave full screen before it hides. A
// Dock click or the quit question meanwhile wants it shown: they clear it, and it
// stays (a sheet on a hidden window is never seen).
let hideOutOfFullScreen = false;
let confirmingQuit = false;
// The window the question hangs on as a sheet while it asks; null for a box of its
// own, or when it isn't asking.
let askingOn: BrowserWindow | null = null;

// Multi-Code's one window, shown or hidden: the red close button hides it, and only
// a quit closes it. None only while the app starts.
function mainWindow(): BrowserWindow | undefined {
  return BrowserWindow.getAllWindows().find((win) => !win.isDestroyed());
}

// The window in front of everything, on whatever screen it is, back from the Dock
// first if minimized. A sheet on it comes along.
function bringForward(win: BrowserWindow) {
  hideOutOfFullScreen = false;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  app.focus({ steal: true });
}

async function confirmQuit(
  unfinished: { id: string; name: string; state: "busy" | "blocked" }[]
) {
  confirmingQuit = true;
  const lines = unfinished.map(
    ({ name, state }) =>
      `• ${name}${state === "blocked" ? " (waiting for your answer)" : ""}`
  );
  const count = unfinished.length;
  const options: MessageBoxOptions = {
    type: "warning",
    message: `${count} session${count === 1 ? " is" : "s are"} still working`,
    detail: `${lines.join("\n")}\n\nQuitting stops ${count === 1 ? "it" : "them"} mid-task.`,
    buttons: ["Quit Anyway", "Cancel"],
    // Cancel is the default, so a reflexive Enter after Cmd+Q doesn't kill the work.
    defaultId: 1,
    cancelId: 1,
  };
  // A sheet on the window, so it shows where the builder is looking and leaves the
  // app working meanwhile. A box of its own runs app-modal: centred on a screen
  // macOS picks, and until it is answered the window takes no clicks and the main
  // process answers no IPC. A quit from the Dock can come while the window is
  // minimized or hidden, where a sheet would never be seen, so it is brought back
  // first. With no window yet (a quit as the app starts) there is nothing to hang it
  // on: a box, in front.
  const win = mainWindow();
  let response: number;
  if (win) {
    askingOn = win;
    bringForward(win);
    ({ response } = await dialog.showMessageBox(win, options));
  } else {
    app.focus({ steal: true });
    ({ response } = await dialog.showMessageBox(options));
  }
  askingOn = null;
  confirmingQuit = false;
  if (response === 0) {
    // The app keeps working under a sheet, so a session it didn't name may have
    // started a turn meanwhile (from a paired phone, the secretary). The builder
    // is asked about it before it is cut off too.
    const now = processManager.unfinishedInstances();
    const named = new Set(unfinished.map(({ id }) => id));
    if (now.some(({ id }) => !named.has(id))) {
      void confirmQuit(now);
      return;
    }
    quitConfirmed = true;
    app.quit();
  }
}

app.on("before-quit", (event) => {
  if (!quitConfirmed) {
    const unfinished = processManager.unfinishedInstances();
    if (unfinished.length > 0) {
      event.preventDefault();
      if (!confirmingQuit) void confirmQuit(unfinished);
      // Asked again while it asks (Cmd+Q, the Dock's Quit): the question it is
      // waiting on comes to the front, rather than nothing happening.
      else if (askingOn && !askingOn.isDestroyed()) bringForward(askingOn);
      else app.focus({ steal: true });
      return;
    }
  }
  quitting = true;
  // First, so the instances' exits below don't reach it, and so no brief
  // writer's CLI outlives the app.
  secretary.stop();
  processManager.cleanup();
  shellManager.cleanup();
  abortCloneForQuit();
  void shutdownRemote();
  // Stops the listener and deletes the spawn files, which hold the alert token.
  void shutdownAlertServer();
});
