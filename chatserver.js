// Offline emergency chat relay (same Wi-Fi / hotspot). Runs on port 3001 by default.
// Every message a client sends is broadcast to ALL connected clients (including the sender).
import { WebSocketServer } from "ws";
import os from "os";

export function startChatServer(port = Number(process.env.CHAT_PORT) || 3001) {
  const wss = new WebSocketServer({ port });
  const history = [];
  const MAX_HISTORY = 50;

  wss.on("listening", () => {
    console.log(`💬 Offline chat relay on ws://localhost:${port}`);
    const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i.address);
    if (ips.length) console.log(`📱 Nearby phones on this Wi-Fi/hotspot can open: ${ips.map((ip) => `http://${ip}:5000/sos_emergency_activation.html`).join("  or  ")}`);
  });
  // EADDRINUSE etc. must never crash the main server
  wss.on("error", (err) => console.warn(`⚠️ Offline chat relay not started: ${err.message}`));

  wss.on("connection", (ws) => {
    ws.isAlive = true;
    ws.on("pong", () => { ws.isAlive = true; });
    ws.on("error", () => {});

    history.forEach((m) => { if (ws.readyState === 1) ws.send(m); });

    ws.on("message", (data) => {
      const text = String(data).trim().slice(0, 500);
      if (!text) return;
      history.push(text);
      if (history.length > MAX_HISTORY) history.shift();
      for (const client of wss.clients) {
        if (client.readyState === 1) client.send(text);
      }
    });
  });

  // drop dead connections (phone left the Wi-Fi etc.)
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      try { ws.ping(); } catch (_) {}
    }
  }, 30000);
  beat.unref();
  wss.on("close", () => clearInterval(beat));

  return wss;
}
