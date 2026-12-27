// 導（しるべ）: 画像に線や矢印を描いて AI に渡す拡張。描くページ（media/index.html）を VS Code のタブで開き、ファイルの読み書きを受け持つ。
const vscode = require("vscode");
const crypto = require("crypto");
const path = require("path");

const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".bmp": "image/bmp", ".avif": "image/avif" };
const DEFAULT_FOLDER = ".shirube";
const fs = vscode.workspace.fs; // リモート（WSL・SSH）のファイルも同じ書き方で読み書きできる

const extOf = (uri) => path.posix.extname(uri.path).toLowerCase();

// ---- 描くページ ----

async function openPanel(context, imageUri, viewColumn) {
  const panel = vscode.window.createWebviewPanel("shirube", imageUri ? titleOf(imageUri) : "導", viewColumn || vscode.ViewColumn.Active, {
    enableScripts: true,
    retainContextWhenHidden: true, // ほかのタブを見に行っても、描きかけを残す
    localResourceRoots: [],
  });
  panel.webview.onDidReceiveMessage(async (m) => {
    try {
      if (m.type === "ready") { if (imageUri) await sendImage(panel, imageUri); }
      else if (m.type === "openUri") await sendImage(panel, vscode.Uri.parse(m.uri));
      else if (m.type === "pickImage") await pickImage(panel);
      else if (m.type === "pickFolder") await pickFolder(panel);
      else if (m.type === "save") await save(panel, m);
    } catch (e) {
      vscode.window.showErrorMessage(`導: ${e.message}`);
      status(panel, "うまくいきませんでした");
    }
  });
  const page = Buffer.from(await fs.readFile(vscode.Uri.joinPath(context.extensionUri, "media", "index.html"))).toString("utf8");
  panel.webview.html = page.replaceAll("__NONCE__", crypto.randomBytes(16).toString("hex"));
}

const titleOf = (uri) => `導: ${path.posix.basename(uri.path)}`;
const status = (panel, text) => panel.webview.postMessage({ type: "status", text });

async function sendImage(panel, uri) {
  const mime = MIME[extOf(uri)];
  if (!mime) throw new Error(`開ける画像ではありません: ${path.posix.basename(uri.path)}`);
  const bytes = new Uint8Array(await fs.readFile(uri));
  panel.title = titleOf(uri);
  await panel.webview.postMessage({ type: "image", name: path.posix.basename(uri.path, path.posix.extname(uri.path)), source: uri.fsPath, mime, bytes });
}

async function pickImage(panel) {
  const picked = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { 画像: Object.keys(MIME).map((e) => e.slice(1)) } });
  if (picked) await sendImage(panel, picked[0]);
}

// ---- 保存先 ----
// 設定 shirube.saveFolder があればそこ（相対パスは、ワークスペースの最初のフォルダから）。空なら、ワークスペースの最初のフォルダの .shirube/。

function saveFolder() {
  const set = vscode.workspace.getConfiguration("shirube").get("saveFolder").trim();
  const root = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0].uri;
  if (set && path.isAbsolute(set)) return root ? root.with({ path: vscode.Uri.file(set).path }) : vscode.Uri.file(set);
  return root ? vscode.Uri.joinPath(root, set || DEFAULT_FOLDER) : null;
}

async function pickFolder(panel) {
  const picked = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, defaultUri: saveFolder() || undefined, openLabel: "ここに保存する" });
  if (!picked) return null;
  // ユーザーの設定に覚える（ワークスペースの設定に書くと、プロジェクトの Git に自分の PC のパスが混ざる）。ワークスペースにすでに書いてある時だけ、そちらを直す
  const config = vscode.workspace.getConfiguration("shirube");
  const inWorkspace = config.inspect("saveFolder").workspaceValue !== undefined;
  await config.update("saveFolder", picked[0].fsPath, inWorkspace ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global);
  status(panel, `保存先: ${picked[0].fsPath}`);
  return picked[0];
}

async function save(panel, { base, count, files }) {
  const dir = saveFolder() || (await pickFolder(panel)); // フォルダを開いていない時だけ聞く
  if (!dir) { status(panel, "保存先を選ばなかったので、保存していません"); return; }
  await fs.createDirectory(dir);
  if (path.posix.basename(dir.path) === DEFAULT_FOLDER) await ignoreInGit(dir);
  for (const f of files) await fs.writeFile(vscode.Uri.joinPath(dir, path.basename(f.name)), new Uint8Array(f.bytes));
  status(panel, `保存しました: ${path.posix.basename(dir.path)}/${base}（印 ${count} 個）`);
}

// 描いた画像がプロジェクトの Git に混ざらないように、.shirube/ の中に、全部を無視する .gitignore を置く
async function ignoreInGit(dir) {
  const file = vscode.Uri.joinPath(dir, ".gitignore");
  try { await fs.stat(file); } catch { await fs.writeFile(file, Buffer.from("*\n")); }
}

// ---- リンクから開く ----
// AI がチャットに出すリンクは、画像のパスを 1 行書いた .shirube のファイルを指す。
// リンクを押すとテキストエディターで開くので、そのタブが新しく現れたら、中のパスの画像を導で開いて、タブを閉じる。

const isPointer = (t) => t.input instanceof vscode.TabInputText && /\.shirube$/i.test(t.input.uri.path);
const pointerTabs = () => new Set(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter(isPointer).map((t) => t.input.uri.toString()));

async function imageOf(pointer) {
  const line = Buffer.from(await fs.readFile(pointer)).toString("utf8").replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim().replace(/^"(.*)"$/, "$1")).find((l) => l && !l.startsWith("#"));
  if (!line) throw new Error("リンクのファイルに、画像のパスが書いてありません");
  const at = (abs) => pointer.with({ path: vscode.Uri.file(abs).path });
  const roots = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
  const candidates = path.isAbsolute(line) ? [line] : [path.dirname(pointer.fsPath), ...roots].map((d) => path.resolve(d, line));
  for (const c of candidates) try { await fs.stat(at(c)); return at(c); } catch { /* 次の候補へ */ }
  throw new Error(`画像が見つかりません: ${line}`);
}

function watchPointers(context) {
  let known = pointerTabs();
  context.subscriptions.push(vscode.window.tabGroups.onDidChangeTabs(async () => {
    const before = known;
    known = pointerTabs();
    for (const g of vscode.window.tabGroups.all) for (const t of g.tabs) {
      if (!isPointer(t) || t.isDirty || before.has(t.input.uri.toString())) continue;
      const column = g.viewColumn;
      try { await openPanel(context, await imageOf(t.input.uri), column); } catch (e) { vscode.window.showErrorMessage(`導: ${e.message}`); }
      try { await vscode.window.tabGroups.close(t); } catch { /* もう閉じている */ }
    }
  }));
}

// ---- 入口 ----

function activate(context) {
  watchPointers(context);
  const register = (id, run) => context.subscriptions.push(vscode.commands.registerCommand(id, run));
  register("shirube.new", () => openPanel(context));
  register("shirube.openImage", async (uri, uris) => {
    const images = (Array.isArray(uris) && uris.length ? uris : [uri]).filter((u) => u instanceof vscode.Uri && MIME[extOf(u)]);
    for (const u of images) await openPanel(context, u);
  });
  const item = vscode.window.createStatusBarItem("shirube", vscode.StatusBarAlignment.Right);
  item.name = "導（しるべ）";
  item.text = "$(edit) 導";
  item.tooltip = "画像に描いて AI に渡す";
  item.command = "shirube.new";
  item.show();
  context.subscriptions.push(item);
}

module.exports = { activate, deactivate() {} };
