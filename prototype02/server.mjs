import { createServer } from "node:http";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import webpush from "web-push";

const root = fileURLToPath(new URL(".", import.meta.url));
const dataDirectory = join(root, "data");
mkdirSync(dataDirectory, { recursive: true });

const port = Number(process.env.PORT || 8787);
const development = process.env.NODE_ENV !== "production";
const qrSecret = process.env.QR_SECRET || "laundryloop-development-secret-change-me";

const developmentVapidPath = join(dataDirectory, "dev-vapid.json");
let vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
let vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
const vapidSubject = process.env.VAPID_SUBJECT || "mailto:laundryloop@example.invalid";

if ((!vapidPublicKey || !vapidPrivateKey) && development) {
  if (existsSync(developmentVapidPath)) {
    const savedKeys = JSON.parse(readFileSync(developmentVapidPath, "utf8"));
    vapidPublicKey = savedKeys.publicKey;
    vapidPrivateKey = savedKeys.privateKey;
  } else {
    const generatedKeys = webpush.generateVAPIDKeys();
    vapidPublicKey = generatedKeys.publicKey;
    vapidPrivateKey = generatedKeys.privateKey;
    writeFileSync(developmentVapidPath, JSON.stringify(generatedKeys, null, 2));
  }
  console.warn("Using automatically generated development VAPID keys. Set permanent VAPID keys before deployment.");
}

if (!vapidPublicKey || !vapidPrivateKey) {
  throw new Error("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are required in production");
}

webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

if (!process.env.QR_SECRET) {
  console.warn("Using the development QR secret. Set QR_SECRET before deployment.");
}

// A new database file preserves the earlier eight-machine prototype while
// starting the real three-floor layout with a clean twelve-machine state.
const db = new DatabaseSync(join(dataDirectory, "laundryloop-three-floor.db"));
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS machines (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('washer', 'dryer')),
    capacity TEXT NOT NULL,
    floor TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('available', 'busy', 'finished', 'issue')),
    finish_at INTEGER,
    issue TEXT,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    machine_id TEXT NOT NULL REFERENCES machines(id),
    device_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    finish_at INTEGER NOT NULL,
    total_seconds INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('running', 'finished', 'collected')),
    notified INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS watchers (
    machine_id TEXT NOT NULL REFERENCES machines(id),
    device_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY(machine_id, device_id)
  )`,
  `CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    machine_id TEXT NOT NULL REFERENCES machines(id),
    device_id TEXT NOT NULL,
    problem TEXT NOT NULL,
    note TEXT,
    created_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'open'
  )`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id TEXT NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_device_status ON sessions(device_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_finish_status ON sessions(finish_at, status)`,
  `CREATE INDEX IF NOT EXISTS idx_reports_machine_status ON reports(machine_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_push_device ON push_subscriptions(device_id)`
];

for (const sql of schemaStatements) db.prepare(sql).run();
db.exec("PRAGMA optimize");

const seedMachines = [
  ["W101", "Washer 01", "washer", "Standard capacity", "1", "available"],
  ["W102", "Washer 02", "washer", "Standard capacity", "1", "available"],
  ["D101", "Dryer 01", "dryer", "Standard capacity", "1", "available"],
  ["D102", "Dryer 02", "dryer", "Standard capacity", "1", "available"],
  ["W201", "Washer 01", "washer", "Standard capacity", "2", "available"],
  ["W202", "Washer 02", "washer", "Standard capacity", "2", "available"],
  ["D201", "Dryer 01", "dryer", "Standard capacity", "2", "available"],
  ["D202", "Dryer 02", "dryer", "Standard capacity", "2", "available"],
  ["W301", "Washer 01", "washer", "Standard capacity", "3", "available"],
  ["W302", "Washer 02", "washer", "Standard capacity", "3", "available"],
  ["D301", "Dryer 01", "dryer", "Standard capacity", "3", "available"],
  ["D302", "Dryer 02", "dryer", "Standard capacity", "3", "available"]
];

const insertMachine = db.prepare(`
  INSERT OR IGNORE INTO machines (id, name, type, capacity, floor, status, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);
for (const machine of seedMachines) insertMachine.run(...machine, Date.now());

const sseClients = new Map();

function qrToken(machineId) {
  const signature = createHmac("sha256", qrSecret)
    .update(`laundryloop:${machineId}:v1`)
    .digest("base64url");
  return `v1.${signature}`;
}

function validQrToken(machineId, token) {
  if (typeof token !== "string") return false;
  const expected = Buffer.from(qrToken(machineId));
  const actual = Buffer.from(token);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function validDeviceId(deviceId) {
  return typeof deviceId === "string" && /^[a-zA-Z0-9_-]{12,80}$/.test(deviceId);
}

function machineView(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    capacity: row.capacity,
    floor: row.floor,
    status: row.status,
    finishAt: row.finish_at,
    issue: row.issue
  };
}

function sessionView(row) {
  if (!row) return null;
  return {
    id: row.id,
    machineId: row.machine_id,
    startedAt: row.started_at,
    finishAt: row.finish_at,
    totalSeconds: row.total_seconds,
    finished: row.status === "finished"
  };
}

function json(response, status, body) {
  const content = JSON.stringify(body);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(content),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(content);
}

function readJson(request) {
  return new Promise((resolveBody, reject) => {
    let body = "";
    request.on("data", chunk => {
      body += chunk;
      if (body.length > 16_384) reject(new Error("Request too large"));
    });
    request.on("end", () => {
      try { resolveBody(body ? JSON.parse(body) : {}); }
      catch { reject(new Error("Invalid JSON")); }
    });
    request.on("error", reject);
  });
}

function sendEvent(deviceId, event, payload) {
  const clients = sseClients.get(deviceId);
  if (!clients) return;
  const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const response of clients) response.write(message);
}

function broadcastMachines() {
  for (const [deviceId] of sseClients) sendEvent(deviceId, "machines", { changedAt: Date.now() });
}

async function sendPushToDevice(deviceId, payload) {
  const subscriptions = db.prepare(`
    SELECT endpoint, p256dh, auth
    FROM push_subscriptions
    WHERE device_id = ?
  `).all(deviceId);

  for (const saved of subscriptions) {
    try {
      await webpush.sendNotification({
        endpoint: saved.endpoint,
        keys: { p256dh: saved.p256dh, auth: saved.auth }
      }, JSON.stringify(payload), {
        TTL: 3_600,
        urgency: "high",
        topic: "laundry-status"
      });
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(saved.endpoint);
      } else {
        console.error(`Push delivery failed with status ${error.statusCode || "unknown"}`);
      }
    }
  }
}

async function refreshFinishedSessions() {
  const finished = db.prepare(`
    SELECT id, machine_id, device_id FROM sessions
    WHERE status = 'running' AND finish_at <= ?
  `).all(Date.now());

  if (!finished.length) return;
  db.exec("BEGIN IMMEDIATE");
  try {
    const updateSession = db.prepare("UPDATE sessions SET status = 'finished' WHERE id = ? AND status = 'running'");
    const updateMachine = db.prepare("UPDATE machines SET status = 'finished', updated_at = ? WHERE id = ? AND status = 'busy'");
    for (const session of finished) {
      updateSession.run(session.id);
      updateMachine.run(Date.now(), session.machine_id);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  for (const session of finished) {
    sendEvent(session.device_id, "session-finished", { sessionId: session.id, machineId: session.machine_id });
    await sendPushToDevice(session.device_id, {
      title: "Laundry finished",
      body: `${session.machine_id} is ready to collect.`,
      machineId: session.machine_id,
      url: `/?machine=${session.machine_id}`
    });
  }
  broadcastMachines();
}

function currentSession(deviceId) {
  return db.prepare(`
    SELECT * FROM sessions
    WHERE device_id = ? AND status IN ('running', 'finished')
    ORDER BY started_at DESC LIMIT 1
  `).get(deviceId);
}

async function api(request, response, url) {
  await refreshFinishedSessions();

  if (request.method === "GET" && url.pathname === "/api/config") {
    return json(response, 200, { development, vapidPublicKey, quietHours: { start: 22, end: 7 } });
  }

  if (request.method === "POST" && url.pathname === "/api/push/subscribe") {
    const body = await readJson(request);
    if (!validDeviceId(body.deviceId)) return json(response, 400, { error: "Invalid device identifier" });
    const subscription = body.subscription;
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return json(response, 400, { error: "Invalid push subscription" });
    }
    db.prepare(`
      INSERT INTO push_subscriptions (device_id, endpoint, p256dh, auth, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET
        device_id = excluded.device_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        created_at = excluded.created_at
    `).run(
      body.deviceId,
      String(subscription.endpoint).slice(0, 2_048),
      String(subscription.keys.p256dh).slice(0, 512),
      String(subscription.keys.auth).slice(0, 256),
      Date.now()
    );
    return json(response, 201, { ok: true });
  }

  if (request.method === "GET" && url.pathname === "/api/machines") {
    const machines = db.prepare("SELECT * FROM machines ORDER BY CAST(floor AS INTEGER), type DESC, id").all().map(machineView);
    return json(response, 200, { machines, serverTime: Date.now() });
  }

  if (request.method === "GET" && url.pathname === "/api/session") {
    const deviceId = url.searchParams.get("deviceId");
    if (!validDeviceId(deviceId)) return json(response, 400, { error: "Invalid device identifier" });
    return json(response, 200, { session: sessionView(currentSession(deviceId)) });
  }

  if (request.method === "GET" && url.pathname === "/api/events") {
    const deviceId = url.searchParams.get("deviceId");
    if (!validDeviceId(deviceId)) return json(response, 400, { error: "Invalid device identifier" });
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    });
    response.write(`event: connected\ndata: {"connected":true}\n\n`);
    if (!sseClients.has(deviceId)) sseClients.set(deviceId, new Set());
    sseClients.get(deviceId).add(response);
    request.on("close", () => {
      const clients = sseClients.get(deviceId);
      if (!clients) return;
      clients.delete(response);
      if (!clients.size) sseClients.delete(deviceId);
    });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/sessions") {
    const body = await readJson(request);
    const machineId = String(body.machineId || "").toUpperCase();
    const minutes = Number(body.minutes);
    if (!validDeviceId(body.deviceId)) return json(response, 400, { error: "Invalid device identifier" });
    if (![30, 45, 60].includes(minutes)) return json(response, 400, { error: "Choose a supported cycle length" });
    if (!validQrToken(machineId, body.token)) return json(response, 403, { error: "Scan the QR code attached to this machine before starting" });
    if (currentSession(body.deviceId)) return json(response, 409, { error: "Collect your current load before starting another" });

    db.exec("BEGIN IMMEDIATE");
    try {
      const machine = db.prepare("SELECT * FROM machines WHERE id = ?").get(machineId);
      if (!machine) throw Object.assign(new Error("Machine not found"), { status: 404 });
      if (machine.status !== "available") throw Object.assign(new Error("This machine is no longer available"), { status: 409 });
      const now = Date.now();
      const session = { id: randomUUID(), machineId, startedAt: now, finishAt: now + minutes * 60_000, totalSeconds: minutes * 60 };
      db.prepare(`
        INSERT INTO sessions (id, machine_id, device_id, started_at, finish_at, total_seconds, status)
        VALUES (?, ?, ?, ?, ?, ?, 'running')
      `).run(session.id, machineId, body.deviceId, session.startedAt, session.finishAt, session.totalSeconds);
      db.prepare("UPDATE machines SET status = 'busy', finish_at = ?, updated_at = ? WHERE id = ?")
        .run(session.finishAt, now, machineId);
      db.exec("COMMIT");
      broadcastMachines();
      return json(response, 201, { session: { ...session, finished: false } });
    } catch (error) {
      db.exec("ROLLBACK");
      return json(response, error.status || 500, { error: error.message || "Could not start session" });
    }
  }

  const collectMatch = url.pathname.match(/^\/api\/sessions\/([a-f0-9-]+)\/collect$/i);
  if (request.method === "POST" && collectMatch) {
    const body = await readJson(request);
    if (!validDeviceId(body.deviceId)) return json(response, 400, { error: "Invalid device identifier" });
    const session = db.prepare("SELECT * FROM sessions WHERE id = ? AND device_id = ?").get(collectMatch[1], body.deviceId);
    if (!session) return json(response, 404, { error: "Session not found" });

    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("UPDATE sessions SET status = 'collected' WHERE id = ?").run(session.id);
      db.prepare("UPDATE machines SET status = 'available', finish_at = NULL, updated_at = ? WHERE id = ?")
        .run(Date.now(), session.machine_id);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    const watchers = db.prepare("SELECT device_id FROM watchers WHERE machine_id = ?").all(session.machine_id);
    db.prepare("DELETE FROM watchers WHERE machine_id = ?").run(session.machine_id);
    for (const watcher of watchers) {
      sendEvent(watcher.device_id, "machine-available", { machineId: session.machine_id });
      await sendPushToDevice(watcher.device_id, {
        title: "Machine available",
        body: `${session.machine_id} is now available.`,
        machineId: session.machine_id,
        url: `/?machine=${session.machine_id}`
      });
    }
    broadcastMachines();
    return json(response, 200, { ok: true });
  }

  const finishMatch = url.pathname.match(/^\/api\/sessions\/([a-f0-9-]+)\/finish-demo$/i);
  if (request.method === "POST" && finishMatch && development) {
    const body = await readJson(request);
    const session = db.prepare("SELECT * FROM sessions WHERE id = ? AND device_id = ?").get(finishMatch[1], body.deviceId);
    if (!session) return json(response, 404, { error: "Session not found" });
    db.prepare("UPDATE sessions SET status = 'finished', finish_at = ? WHERE id = ?").run(Date.now(), session.id);
    db.prepare("UPDATE machines SET status = 'finished', finish_at = ?, updated_at = ? WHERE id = ?")
      .run(Date.now(), Date.now(), session.machine_id);
    sendEvent(body.deviceId, "session-finished", { sessionId: session.id, machineId: session.machine_id });
    await sendPushToDevice(body.deviceId, {
      title: "Laundry finished",
      body: `${session.machine_id} is ready to collect.`,
      machineId: session.machine_id,
      url: `/?machine=${session.machine_id}`
    });
    broadcastMachines();
    return json(response, 200, { ok: true });
  }

  const watchMatch = url.pathname.match(/^\/api\/machines\/([WD][123]0[12])\/watch$/);
  if (request.method === "POST" && watchMatch) {
    const body = await readJson(request);
    if (!validDeviceId(body.deviceId)) return json(response, 400, { error: "Invalid device identifier" });
    const machine = db.prepare("SELECT status FROM machines WHERE id = ?").get(watchMatch[1]);
    if (!machine) return json(response, 404, { error: "Machine not found" });
    if (machine.status === "available") return json(response, 409, { error: "This machine is already available" });
    db.prepare("INSERT OR REPLACE INTO watchers (machine_id, device_id, created_at) VALUES (?, ?, ?)")
      .run(watchMatch[1], body.deviceId, Date.now());
    return json(response, 201, { ok: true });
  }

  if (request.method === "POST" && url.pathname === "/api/reports") {
    const body = await readJson(request);
    const machineId = String(body.machineId || "").toUpperCase();
    if (!validDeviceId(body.deviceId)) return json(response, 400, { error: "Invalid device identifier" });
    if (!validQrToken(machineId, body.token)) return json(response, 403, { error: "Scan this machine before reporting it" });
    const problem = String(body.problem || "").trim().slice(0, 80);
    const note = String(body.note || "").trim().slice(0, 160);
    if (!problem) return json(response, 400, { error: "Choose a problem" });
    db.prepare("INSERT INTO reports (id, machine_id, device_id, problem, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), machineId, body.deviceId, problem, note, Date.now());
    db.prepare("UPDATE machines SET status = 'issue', issue = ?, finish_at = NULL, updated_at = ? WHERE id = ?")
      .run(problem, Date.now(), machineId);
    broadcastMachines();
    return json(response, 201, { ok: true });
  }

  return json(response, 404, { error: "Not found" });
}

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};

function serveStatic(response, pathname) {
  const requested = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const filePath = resolve(root, normalize(requested));
  if (!filePath.startsWith(resolve(root)) || !existsSync(filePath)) return false;
  const content = readFileSync(filePath);
  response.writeHead(200, {
    "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream",
    "Content-Length": content.length,
    "Cache-Control": development ? "no-cache" : "public, max-age=300",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin"
  });
  response.end(content);
  return true;
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  try {
    if (url.pathname.startsWith("/api/")) return await api(request, response, url);
    if (!serveStatic(response, url.pathname)) json(response, 404, { error: "Page not found" });
  } catch (error) {
    console.error(error);
    if (!response.headersSent) json(response, 500, { error: "Unexpected server error" });
    else response.end();
  }
});

setInterval(() => refreshFinishedSessions().catch(console.error), 2_000).unref();
setInterval(() => {
  for (const clients of sseClients.values()) for (const response of clients) response.write(": heartbeat\n\n");
}, 25_000).unref();

server.listen(port, "0.0.0.0", () => {
  console.log(`LaundryLoop is running at http://localhost:${port}`);
});
