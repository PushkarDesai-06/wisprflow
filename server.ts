import { createServer } from "node:http";
import next from "next";
import { WebSocketServer } from "ws";
import { getBus } from "./src/server/bus";
import { providerStatus } from "./src/server/config";
import { getDb } from "./src/server/db";
import { seedDatabase } from "./src/server/seed";
import { getStt, SarvamStt } from "./src/server/stt";
import { handleSttConnection, keytermsFor } from "./src/server/stt-session";

const port = Number(process.env.PORT || 3000);
const hostname = process.env.HOST || "0.0.0.0";
const dev = process.env.NODE_ENV !== "production";

getDb();
if (seedDatabase()) console.log("> Seeded demo data");

const stt = getStt();
if (stt instanceof SarvamStt) {
  stt.setDefaultKeyterms(keytermsFor(null));
  stt.warm();
}
console.log("> Providers", JSON.stringify(providerStatus()));

const server = createServer((req, res) => handle(req, res));
const app = next({ dev, hostname, port, httpServer: server });
const handle = app.getRequestHandler();
await app.prepare();

const sttServer = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
sttServer.on("connection", (ws) => handleSttConnection(ws));

const eventServer = new WebSocketServer({ noServer: true });
eventServer.on("connection", (ws) => {
  const unsubscribe = getBus().subscribe((event) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(event));
  });
  const heartbeat = setInterval(() => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: "heartbeat" }));
  }, 25000);
  ws.on("close", () => {
    unsubscribe();
    clearInterval(heartbeat);
  });
  ws.send(JSON.stringify({ type: "connected" }));
});

getBus().subscribe((event) => {
  if (event.type === "menu.updated" && stt instanceof SarvamStt) stt.setDefaultKeyterms(keytermsFor(null));
});

// Next attaches its own "upgrade" listener to this server on the first request and serves
// /_next/* (dev HMR) itself. Forwarding those upgrades to app.getUpgradeHandler() as well
// registers every browser with the hot reloader twice, which triggers endless reloads.
server.on("upgrade", (req, socket, head) => {
  const path = req.url?.split("?")[0] ?? "";
  if (path === "/ws/stt") sttServer.handleUpgrade(req, socket, head, (ws) => sttServer.emit("connection", ws, req));
  else if (path === "/ws/events") eventServer.handleUpgrade(req, socket, head, (ws) => eventServer.emit("connection", ws, req));
  else if (!path.startsWith("/_next/")) socket.destroy();
});
server.listen(port, hostname, () => console.log(`> OrderIt ready on http://localhost:${port} (${dev ? "dev" : "production"})`));
