import http from "http";
import { WebSocketServer } from "ws";
import fs from "fs";
import path from "path";
import url from "url";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8080;
const PUBLIC_DIR = path.join(__dirname, "client");

// --- Static file server (no build step) ---
const server = http.createServer((req, res) => {
  let reqPath = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname);
  if (reqPath === "/") reqPath = "/index.html";
  const filePath = path.join(PUBLIC_DIR, reqPath);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end("Forbidden"); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404); res.end("Not Found");
    } else {
      const ext = path.extname(filePath).toLowerCase();
      const types = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".json":"application/json" };
      res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
      res.end(data);
    }
  });
});

// --- WebSocket authoritative server ---
const wss = new WebSocketServer({ server });
const rooms = new Map(); // roomId -> { players:[wsLeft, wsRight], inputs:Map, state, loop, lastSend }

function makeState() {
  return {
    w: 900, h: 540, pH: 100, pW: 14, pPad: 24, pSpeed: 11,
    leftY: 220, rightY: 220,
    ballX: 450, ballY: 270, ballR: 9, vx: 7, vy: 4,
    scoreL: 0, scoreR: 0,
    leftName: "Left", rightName: "Right"
  };
}

function resetBall(s, towards = Math.random() > 0.5 ? 1 : -1) {
  const base = 8;
  const angle = (Math.random() * 0.8 - 0.4) * Math.PI;
  s.ballX = s.w / 2; s.ballY = s.h / 2;
  s.vx = Math.cos(angle) * base * towards;
  s.vy = Math.sin(angle) * base;
}

function clamp(v, min, max) { return Math.min(Math.max(v, min), max); }

function collidePaddle(isLeft, s) {
  const px = isLeft ? s.pPad : s.w - s.pPad - s.pW;
  const py = isLeft ? s.leftY : s.rightY;
  if (
    s.ballX + s.ballR >= px &&
    s.ballX - s.ballR <= px + s.pW &&
    s.ballY + s.ballR >= py &&
    s.ballY - s.ballR <= py + s.pH
  ) {
    const rel = (s.ballY - (py + s.pH / 2)) / (s.pH / 2);
    const speed = Math.hypot(s.vx, s.vy) * 1.03;
    const angle = rel * 0.7;
    const dir = isLeft ? 1 : -1;
    s.vx = Math.cos(angle) * speed * dir;
    s.vy = Math.sin(angle) * speed;
    s.ballX = isLeft ? px + s.pW + s.ballR + 0.5 : px - s.ballR - 0.5;
  }
}

function startLoop(roomId) {
  const room = rooms.get(roomId);
  if (!room) return;
  const s = room.state;
  if (room.loop) clearInterval(room.loop);
  resetBall(s);
  const tickMs = 1000 / 60;
  room.loop = setInterval(() => {
    // Apply last inputs from each player
    for (const ws of room.players) {
      if (!ws) continue;
      const inp = room.inputs.get(ws);
      const dy = (inp?.up ? -1 : 0) + (inp?.down ? 1 : 0);
      if (ws.side === "left") s.leftY = clamp(s.leftY + dy * s.pSpeed, 0, s.h - s.pH);
      else s.rightY = clamp(s.rightY + dy * s.pSpeed, 0, s.h - s.pH);
    }
    // Move ball and physics
    s.ballX += s.vx; s.ballY += s.vy;
    if ((s.ballY - s.ballR <= 0 && s.vy < 0) || (s.ballY + s.ballR >= s.h && s.vy > 0)) s.vy *= -1;
    collidePaddle(true, s); collidePaddle(false, s);
    // Scoring
    if (s.ballX < -30) { s.scoreR++; resetBall(s, +1); }
    else if (s.ballX > s.w + 30) { s.scoreL++; resetBall(s, -1); }
    // Broadcast 20Hz
    const now = Date.now();
    if (!room.lastSend || now - room.lastSend > 50) {
      const payload = JSON.stringify({
        t: "state",
        ball: { x: s.ballX, y: s.ballY, vx: s.vx, vy: s.vy },
        left: { y: s.leftY, name: s.leftName },
        right:{ y: s.rightY, name: s.rightName },
        score: { l: s.scoreL, r: s.scoreR }
      });
      room.players.forEach(p => p && p.readyState === 1 && p.send(payload));
      room.lastSend = now;
    }
  }, tickMs);
}

wss.on("connection", (ws) => {
  ws.on("message", (buf) => {
    let msg; try { msg = JSON.parse(buf); } catch { return; }
    if (msg.t === "join") {
      const roomId = String(msg.room || "PONG");
      let room = rooms.get(roomId);
      if (!room) {
        room = { players: [], inputs: new Map(), state: makeState(), loop: null, lastSend: 0 };
        rooms.set(roomId, room);
      }
      if (room.players.length >= 2) {
        ws.send(JSON.stringify({ t: "error", err: "room_full" }));
        return;
      }
      room.players.push(ws);
      ws.roomId = roomId;
      ws.side = room.players.length === 1 ? "left" : "right";
      const s = room.state;
      if (ws.side === "left") s.leftName = String(msg.name || "Left");
      else s.rightName = String(msg.name || "Right");

      ws.send(JSON.stringify({ t: "start", side: ws.side, players: { left: s.leftName, right: s.rightName } }));
      // Notify the other player of names
      room.players.forEach(p => {
        if (p !== ws) p.send(JSON.stringify({ t: "players", players: { left: s.leftName, right: s.rightName } }));
      });

      if (room.players.length === 2) startLoop(roomId);
    }
    if (msg.t === "input" && ws.roomId) {
      const room = rooms.get(ws.roomId);
      if (!room) return;
      room.inputs.set(ws, { up: !!msg.up, down: !!msg.down });
    }
  });

  ws.on("close", () => {
    const roomId = ws.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    room.players = room.players.filter(p => p !== ws);
    room.inputs.delete(ws);
    room.players.forEach(p => p && p.readyState === 1 && p.send(JSON.stringify({ t: "over", reason: "disconnect" })));
    if (room.loop) clearInterval(room.loop);
    rooms.delete(roomId);
  });
});

server.listen(PORT, () => {
  console.log(`Ping Pong server running at http://localhost:${PORT}`);
});
