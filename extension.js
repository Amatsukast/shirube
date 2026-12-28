// 導（しるべ）: 画像に線や矢印を描いて AI に渡す拡張。描くページ（media/index.html）を既定のブラウザか VS Code のタブで開き、ファイルの読み書きを受け持つ。
const vscode = require("vscode");
const { spawn } = require("child_process");
const crypto = require("crypto");
const http = require("http");
const path = require("path");

const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".bmp": "image/bmp", ".avif": "image/avif" };
const DEFAULT_FOLDER = ".shirube";
const fs = vscode.workspace.fs; // リモート（WSL・SSH）のファイルも同じ書き方で読み書きできる

const extOf = (uri) => path.posix.extname(uri.path).toLowerCase();

// ---- 描くページ（ブラウザと VS Code のタブで同じ物）----

const pageHtml = async (context) => Buffer.from(await fs.readFile(vscode.Uri.joinPath(context.extensionUri, "media", "index.html"))).toString("utf8").replaceAll("__NONCE__", crypto.randomBytes(16).toString("hex"));

async function readImage(uri) {
  const mime = MIME[extOf(uri)];
  if (!mime) throw new Error(`開ける画像ではありません: ${path.posix.basename(uri.path)}`);
  return { name: path.posix.basename(uri.path, path.posix.extname(uri.path)), source: uri.fsPath, mime, bytes: await fs.readFile(uri) };
}

async function chooseFolder() {
  const dir = await pickFolder();
  return dir ? `保存先: ${dir.fsPath}` : "保存先は変えていません";
}

async function openPage(context, image, viewColumn) {
  if (image && !MIME[extOf(image)]) throw new Error(`開ける画像ではありません: ${path.posix.basename(image.path)}`);
  if (vscode.workspace.getConfiguration("shirube").get("openIn") === "vscode") await openInTab(context, image, viewColumn);
  else await openInBrowser(context, image);
}

// ---- VS Code のタブで開く ----

async function openInTab(context, image, viewColumn) {
  const panel = vscode.window.createWebviewPanel("shirube", image ? `導: ${path.posix.basename(image.path)}` : "導", viewColumn || vscode.ViewColumn.Active, {
    enableScripts: true,
    retainContextWhenHidden: true, // ほかのタブを見に行っても、描きかけを残す
    localResourceRoots: [],
  });
  const answer = {
    image: async ({ uri }) => {
      const target = uri ? vscode.Uri.parse(uri) : image;
      if (!target) return null;
      const data = await readImage(target);
      panel.title = `導: ${path.posix.basename(target.path)}`;
      return { ...data, bytes: new Uint8Array(data.bytes) };
    },
    save: ({ name, bytes }) => save(name, new Uint8Array(bytes)),
    has: ({ name }) => has(name),
    folder: chooseFolder,
  };
  panel.webview.onDidReceiveMessage(async (m) => {
    try { panel.webview.postMessage({ id: m.id, result: await answer[m.type](m) }); } catch (e) { panel.webview.postMessage({ id: m.id, error: e.message }); }
  });
  panel.webview.html = await pageHtml(context);
}

// ---- 既定のブラウザで開く ----
// ブラウザのページは、決まった場所にファイルを書けない。だから、この PC の中（127.0.0.1）だけで受ける小さなサーバーを立てて、ページを配り、描いた物を受け取る。
// URL には、開くたびに作る推測できない合い鍵（token）が入る。合い鍵の無い要求と、画像と文書以外の名前は断る。

const pages = new Map(); // token → 開く画像の Uri（空で開いた時は null）
let server = null;

function startServer(context) {
  server ??= new Promise((resolve, reject) => {
    const s = http.createServer((req, res) => handle(context, req, res).catch((e) => reply(res, 500, e.message)));
    s.on("error", (e) => { server = null; reject(e); });
    s.listen(0, "127.0.0.1", () => resolve(s.address().port));
    context.subscriptions.push({ dispose: () => { s.close(); s.closeAllConnections(); } });
  });
  return server;
}

function reply(res, code, body = "", headers = {}) {
  res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", ...headers });
  res.end(body);
}

async function handle(context, req, res) {
  const host = (req.headers.host || "").replace(/:\d+$/, "");
  const [, token, action, name] = req.url.split("?")[0].split("/");
  if (!["127.0.0.1", "localhost"].includes(host) || !pages.has(token)) return reply(res, 404, "このページは、もう使えません。開き直してください");
  const image = pages.get(token), route = `${req.method} ${action}`;
  if (route === "GET ") return reply(res, 200, await pageHtml(context), { "Content-Type": "text/html; charset=utf-8" });
  if (route === "GET image") {
    if (!image) return reply(res, 204);
    const m = await readImage(image);
    return reply(res, 200, Buffer.from(m.bytes), { "Content-Type": m.mime, "X-Name": encodeURIComponent(m.name), "X-Source": encodeURIComponent(m.source) });
  }
  if (route === "GET has") return reply(res, (await has(decodeURIComponent(name || ""))) ? 200 : 204);
  if (route === "POST folder") return reply(res, 200, await chooseFolder());
  if (route === "PUT save") return reply(res, 200, await save(decodeURIComponent(name || ""), await bodyOf(req)));
  return reply(res, 404);
}

async function bodyOf(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

async function openInBrowser(context, image) {
  const port = await startServer(context);
  const token = crypto.randomBytes(24).toString("hex");
  pages.set(token, image || null);
  const url = `http://127.0.0.1:${port}/${token}/`;
  // Windows では OS に直接渡す。openExternal は、VS Code の設定によっては、既定のブラウザでなく VS Code の中のブラウザなどで開く
  if (process.platform === "win32" && !vscode.env.remoteName) {
    const child = spawn("explorer.exe", [url], { detached: true, stdio: "ignore" });
    child.on("error", (e) => vscode.window.showErrorMessage(`導: ブラウザを開けませんでした: ${e.message}`));
    child.unref();
  } else await vscode.env.openExternal(await vscode.env.asExternalUri(vscode.Uri.parse(url)));
}

// ---- 保存先 ----
// 設定 shirube.saveFolder があればそこ（相対パスは、ワークスペースの最初のフォルダから）。空なら、ワークスペースの最初のフォルダの .shirube/。

function saveFolder() {
  const set = vscode.workspace.getConfiguration("shirube").get("saveFolder").trim();
  const root = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0].uri;
  if (set && path.isAbsolute(set)) return root ? root.with({ path: vscode.Uri.file(set).path }) : vscode.Uri.file(set);
  return root ? vscode.Uri.joinPath(root, set || DEFAULT_FOLDER) : null;
}

async function pickFolder() {
  const picked = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, defaultUri: saveFolder() || undefined, openLabel: "ここに保存する" });
  if (!picked) return null;
  // ユーザーの設定に覚える（ワークスペースの設定に書くと、プロジェクトの Git に自分の PC のパスが混ざる）。ワークスペースにすでに書いてある時だけ、そちらを直す
  const config = vscode.workspace.getConfiguration("shirube");
  const inWorkspace = config.inspect("saveFolder").workspaceValue !== undefined;
  await config.update("saveFolder", picked[0].fsPath, inWorkspace ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global);
  return picked[0];
}

const NAME = /^[^\\/:*?"<>|]+\.(png|md)$/; // 保存先に書ける名前（フォルダをたどる名前と、画像と文書以外は断る）

// 保存先に、そのファイルがあるか
async function has(name) {
  const dir = saveFolder();
  if (!dir || !NAME.test(name)) return false;
  try { await fs.stat(vscode.Uri.joinPath(dir, name)); return true; } catch { return false; }
}

// 1 つ書いて、保存先のフォルダの場所を返す
async function save(name, bytes) {
  if (!NAME.test(name)) throw new Error(`保存できない名前です: ${name}`);
  const dir = saveFolder() || (await pickFolder()); // フォルダを開いていない時だけ聞く
  if (!dir) throw new Error("保存先を選ばなかったので、保存していません");
  await fs.createDirectory(dir);
  if (path.posix.basename(dir.path) === DEFAULT_FOLDER) await ignoreInGit(dir);
  await fs.writeFile(vscode.Uri.joinPath(dir, name), bytes);
  return dir.fsPath;
}

// 描いた画像がプロジェクトの Git に混ざらないように、.shirube/ の中に、全部を無視する .gitignore を置く
async function ignoreInGit(dir) {
  const file = vscode.Uri.joinPath(dir, ".gitignore");
  try { await fs.stat(file); } catch { await fs.writeFile(file, Buffer.from("*\n")); }
}

// ---- リンクから開く ----
// AI がチャットに出すリンクは、画像のパスを 1 行書いた .shirube のファイルを指す。
// リンクを押すとテキストエディターで開くので、そのタブが新しく現れたら、中のパスの画像を導で開いて、テキストエディターのタブを閉じる。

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
      await tryOpen(context, () => imageOf(t.input.uri), g.viewColumn);
      try { await vscode.window.tabGroups.close(t); } catch { /* もう閉じている */ }
    }
  }));
}

// ---- 入口 ----

async function tryOpen(context, image, viewColumn) {
  try { await openPage(context, image && (await image()), viewColumn); } catch (e) { vscode.window.showErrorMessage(`導: ${e.message}`); }
}

function activate(context) {
  watchPointers(context);
  const register = (id, run) => context.subscriptions.push(vscode.commands.registerCommand(id, run));
  register("shirube.new", () => tryOpen(context));
  register("shirube.openImage", async (uri, uris) => {
    const images = (Array.isArray(uris) && uris.length ? uris : [uri]).filter((u) => u instanceof vscode.Uri && MIME[extOf(u)]);
    for (const u of images) await tryOpen(context, () => u);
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
