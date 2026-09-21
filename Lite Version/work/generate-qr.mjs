import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const QRCode = require("C:/Users/markd/Documents/Codex/2026-09-02/referenced-chatgpt-conversation-this-is-an/outputs/LaundryLoop-App/node_modules/qrcode");
const baseUrl = (process.env.APP_BASE_URL || "https://laundryloop-student-pilot.spiffy-llama-0033.chatgpt.site").replace(/\/$/, "");
const outputName = process.env.QR_OUTPUT || "qr-labels";
const output = new URL(`../dist/${outputName}/`, import.meta.url).pathname.replace(/^\/(?:[A-Za-z]:)/, match => match.slice(1));
const machines = [1, 2, 3].flatMap(floor => [
  { id: `W${floor}01`, name: "Washer 01", floor },
  { id: `W${floor}02`, name: "Washer 02", floor },
  { id: `D${floor}01`, name: "Dryer 01", floor },
  { id: `D${floor}02`, name: "Dryer 02", floor }
]);

mkdirSync(output, { recursive: true });
for (const machine of machines) {
  const target = `${baseUrl}/?machine=${machine.id}`;
  const svg = await QRCode.toString(target, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    color: { dark: "#171719", light: "#ffffff" }
  });
  writeFileSync(join(output, `${machine.id}.svg`), svg);
}

const cards = machines.map(machine => `<article><img src="${machine.id}.svg" alt="QR code for Floor ${machine.floor} ${machine.name}"><div><strong>${machine.name}</strong><span>Floor ${machine.floor} · ${machine.id}</span></div></article>`).join("");
writeFileSync(join(output, "index.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LaundryLoop Pilot QR Labels</title><link rel="stylesheet" href="labels.css"></head><body><main><header><b>Laundry<span>Loop</span></b><h1>Pilot QR labels</h1><p>Print at 100% scale and place one label on each matching machine.</p></header><section>${cards}</section></main></body></html>`);
writeFileSync(join(output, "labels.css"), `*{box-sizing:border-box}body{margin:0;color:#171719;font:16px/1.4 system-ui,sans-serif}main{max-width:900px;margin:auto;padding:32px}header{margin-bottom:24px}header b{font-size:20px}header b span{color:#b5121b}h1{margin:8px 0 4px;font-size:34px}p{margin:0;color:#666}section{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}article{display:flex;align-items:center;gap:13px;padding:14px;border:1px dashed #999;border-radius:14px;break-inside:avoid}img{width:112px;height:112px}strong,span{display:block}article span{margin-top:4px;color:#666;font-size:13px}@media(max-width:700px){section{grid-template-columns:1fr}article{justify-content:center}}@media print{main{padding:0}section{gap:9px}article{padding:8px}img{width:92px;height:92px}}`);

console.log(`Generated ${machines.length} labels for ${baseUrl}`);
