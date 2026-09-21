import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { networkInterfaces } from "node:os";

const root = fileURLToPath(new URL("../dist/", import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };

const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const requested = pathname === "/" ? "index.html" : pathname.endsWith("/") ? `${pathname.slice(1)}index.html` : pathname.slice(1);
    const file = resolve(root, requested);
    if (!file.startsWith(root)) throw new Error("Not found");
    const content = await readFile(file);
    response.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end("Not found");
  }
});

server.on("error", error => {
  if (error.code === "EADDRINUSE") {
    console.log("LaundryLoop Pilot is already running at http://localhost:8790");
    process.exit(0);
  }
  throw error;
});

server.listen(8790, "0.0.0.0", () => {
  console.log("LaundryLoop Pilot: http://localhost:8790");
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal) console.log(`Phone on the same Wi-Fi: http://${address.address}:8790`);
    }
  }
});
