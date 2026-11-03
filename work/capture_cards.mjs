// 从 render 结果里取 containerId，再用 get-card-image 抓取卡片 PNG（DevTools Stable 的 render 不返回 snapshotBase64）
import { runCli } from "file:///C:/Users/Admin/.dsh/skills/wxa-skills-validate/scripts/lib.mjs";
import fs from "node:fs";
import path from "node:path";

const CLI = "D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat";
const P = "D:\\workbuddy\\Claw\\baby-care-garden-miniprogram";
const DIR = path.join(P, "cli-agent-run");
const names = ["getTodaySummary", "listRecentRecords", "getDailySummary", "getGrowthOverview", "interpretGrowth"];

for (const name of names) {
  const rf = path.join(DIR, `render-result.${name}.json`);
  if (!fs.existsSync(rf)) { console.log("missing render", name); continue; }
  const rj = JSON.parse(fs.readFileSync(rf, "utf8"));
  const containerId = rj?.snapshotCard?.containerId;
  if (!containerId) { console.log("no containerId", name); continue; }
  const r = await runCli(CLI, ["agent", "get-card-image", "--container-id", String(containerId), "--project", P, "--auto-port", "9420", "--trust-project", "--timeout", "30000"], 60000);
  const idx = (r.stdout || "").indexOf("{");
  let data = null;
  if (idx >= 0) { try { data = JSON.parse(r.stdout.slice(idx)); } catch {} }
  if (!data || !data.snapshotBase64) { console.log("FAIL", name, "container", containerId, (r.stdout || "").slice(0, 160)); continue; }
  const b64 = String(data.snapshotBase64).replace(/^data:image\/png;base64,/, "");
  const out = path.join(DIR, `card-${name}.png`);
  fs.writeFileSync(out, Buffer.from(b64, "base64"));
  console.log("OK", name, "container", containerId, "->", out, data.width + "x" + data.height);
}
