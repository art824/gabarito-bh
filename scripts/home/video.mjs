// Quadros determinísticos dos vídeos da home (Edge headless) e H.264.
//   python scripts/home/video_dados.py DIR
//   node scripts/home/video.mjs DIR volume|estudos|explorar [t1,t2,...]   (com instantes: só quadros soltos em DIR)
// Grava também home-MODO.json: a duração e por onde passam os pontos marcados, para as etiquetas em HTML.
import { chromium } from "file:///F:/video-tools/js/node_modules/playwright-core/index.mjs";
import fs from "fs"; import path from "path"; import { spawnSync } from "child_process"; import { fileURLToPath } from "url";
const aqui = path.dirname(fileURLToPath(import.meta.url)), raiz = path.resolve(aqui, "../..");
const [, , dir, modo, soltos] = process.argv;
const CFG = { volume: { fps: 30, kbps: 1500 }, estudos: { fps: 30, kbps: 1500 }, explorar: { fps: 60, kbps: 1700 } }[modo] || {};
const three = "F:/video-tools/js/node_modules/three/build/";
const b = await chromium.launch({ channel: "msedge", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
const arqs = { "/v.html": [path.join(aqui, "video.html"), "text/html"], "/three.module.js": [three + "three.module.js", "text/javascript"], "/three.core.js": [three + "three.core.js", "text/javascript"], "/dados.json": [path.join(dir, modo + ".json"), "application/json"] };
await p.route("http://v.local/**", r => { const a = arqs[new URL(r.request().url()).pathname]; return a ? r.fulfill({ body: fs.readFileSync(a[0]), contentType: a[1] }) : r.fulfill({ status: 404 }); });
p.on("pageerror", e => console.log(String(e))); p.on("console", m => console.log(m.text()));
const t00 = Date.now(), log = x => process.env.LOG && console.log(x, ((Date.now() - t00) / 1000).toFixed(1) + " s");
await p.goto("http://v.local/v.html?m=" + modo + (process.env.EXTRA || "")); await p.waitForFunction("window.pronto", null, { timeout: 120000 });
log("pronto");
const quadro = async (t, arq) => { const u = await p.evaluate(t => window.seek(t), t); fs.writeFileSync(arq, Buffer.from(u.split(",")[1], "base64")); };
if (soltos) {
  for (const [i, t] of soltos.split(",").entries()) { await quadro(+t, path.join(dir, `${modo}_${i}.jpg`)); log(t); }
  await b.close(); process.exit(0);
}
const q = path.join(dir, "q_" + modo); fs.rmSync(q, { recursive: true, force: true }); fs.mkdirSync(q);
const dur = await p.evaluate("window.dur"), N = dur * CFG.fps, marcas = {};
for (let i = 0; i < dur * 5; i++) for (const [k, v] of Object.entries(await p.evaluate(t => window.marcas(t), i / 5))) (marcas[k] ||= []).push(...v);
for (let i = 0; i < N; i++) { await quadro(i / CFG.fps, path.join(q, String(i).padStart(4, "0") + ".jpg")); if (i % 60 === 0) fs.writeFileSync(path.join(dir, modo + ".txt"), `${i}/${N}`); }
await b.close();
const ff = "F:/video-tools/ffmpeg/bin/ffmpeg.exe", dest = path.join(raiz, "webapp/static/home-" + modo);
const comum = ["-v", "error", "-y", "-framerate", String(CFG.fps), "-i", path.join(q, "%04d.jpg"), "-c:v", "libx264", "-preset", "slow", "-b:v", CFG.kbps + "k", "-vf", "scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-passlogfile", path.join(dir, "log_" + modo), "-an"];
spawnSync(ff, [...comum, "-pass", "1", "-f", "null", "-"], { stdio: "inherit" });
spawnSync(ff, [...comum, "-pass", "2", "-movflags", "+faststart", dest + ".mp4"], { stdio: "inherit" });
spawnSync(ff, ["-v", "error", "-y", "-i", path.join(q, "0000.jpg"), "-q:v", "3", dest + ".jpg"], { stdio: "inherit" });
fs.writeFileSync(dest + ".json", JSON.stringify({ dur, fps: 5, marcas }));
console.log(dest, N, "quadros", fs.statSync(dest + ".mp4").size, "bytes");
