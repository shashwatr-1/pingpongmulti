// Multiplayer Ping Pong client
(() => {
  const CANVAS_W = 900, CANVAS_H = 540;
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  canvas.width = CANVAS_W * ratio; canvas.height = CANVAS_H * ratio;
  canvas.style.width = CANVAS_W + "px"; canvas.style.height = CANVAS_H + "px";
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

  // UI
  const startBtn = document.getElementById("startBtn");
  const pauseBtn = document.getElementById("pauseBtn");
  const resetBtn = document.getElementById("resetBtn");
  const connectBtn = document.getElementById("connectBtn");
  const playerName = document.getElementById("playerName");
  const roomId = document.getElementById("roomId");
  const statusEl = document.getElementById("status");
  const leftNameEl = document.getElementById("leftName");
  const rightNameEl = document.getElementById("rightName");
  const youSideEl = document.getElementById("youSide");
  const overlay = document.getElementById("overlay");
  const scoreL = document.getElementById("scoreL");
  const scoreR = document.getElementById("scoreR");

  let ws = null;
  let mySide = null;
  let running = false;
  let lastTs = 0;
  const keys = {};

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (k === " ") { running ? pause() : start(); e.preventDefault(); }
  });
  window.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });

  // Local render state (smoothed)
  const s = {
    leftY: 220, rightY: 220, pW: 14, pH: 100, pPad: 24,
    ballX: 450, ballY: 270, ballR: 9
  };

  function connect() {
    const name = (playerName.value || "").trim() || "Player";
    const room = (roomId.value || "").trim() || "PONG";
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const wsUrl = `${proto}://${location.host}`; // same host/port as server
    ws = new WebSocket(wsUrl);
    ws.onopen = () => {
      statusEl.textContent = `Connected. Joining room "${room}" as ${name}…`;
      ws.send(JSON.stringify({ t: "join", room, name }));
    };
    ws.onmessage = (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.t === "start") {
        mySide = msg.side;
        youSideEl.textContent = mySide;
        if (msg.players) {
          leftNameEl.textContent = msg.players.left || "Left";
          rightNameEl.textContent = msg.players.right || "Right";
        }
        statusEl.textContent = "In room. Waiting for opponent…" ;
      }
      if (msg.t === "players") {
        if (msg.players) {
          leftNameEl.textContent = msg.players.left || "Left";
          rightNameEl.textContent = msg.players.right || "Right";
          statusEl.textContent = "Both players connected. Ready!";
          overlay.style.display = "none";
        }
      }
      if (msg.t === "state") {
        // Smoothly lerp positions
        s.leftY = lerp(s.leftY, msg.left.y, 0.6);
        s.rightY = lerp(s.rightY, msg.right.y, 0.6);
        s.ballX = lerp(s.ballX, msg.ball.x, 0.6);
        s.ballY = lerp(s.ballY, msg.ball.y, 0.6);
        leftNameEl.textContent = msg.left.name || leftNameEl.textContent;
        rightNameEl.textContent = msg.right.name || rightNameEl.textContent;
        scoreL.textContent = String(msg.score.l);
        scoreR.textContent = String(msg.score.r);
      }
      if (msg.t === "over") {
        statusEl.textContent = "Opponent disconnected.";
        overlay.style.display = "grid";
        running = false;
      }
      if (msg.t === "error" && msg.err === "room_full") {
        statusEl.textContent = "Room is full. Try a different ID.";
      }
    };
    ws.onclose = () => {
      statusEl.textContent = "Disconnected.";
      overlay.style.display = "grid";
      running = false;
      mySide = null;
    };
  }

  function start(){ running = true; overlay.style.display = "none"; lastTs = performance.now(); requestAnimationFrame(loop); }
  function pause(){ running = false; overlay.style.display = "grid"; }

  startBtn.addEventListener("click", start);
  pauseBtn.addEventListener("click", pause);
  resetBtn.addEventListener("click", () => { /* server is authoritative; a point resets automatically */ });
  connectBtn.addEventListener("click", connect);

  // Send inputs at ~30Hz
  setInterval(() => {
    if (!ws || ws.readyState !== 1 || !mySide) return;
    const up = !!(keys["w"] || keys["arrowup"]);
    const down = !!(keys["s"] || keys["arrowdown"]);
    ws.send(JSON.stringify({ t: "input", up, down }));
  }, 33);

  function loop(ts){
    if (!running) { draw(); return; }
    draw();
    requestAnimationFrame(loop);
  }

  function draw(){
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    const g = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
    g.addColorStop(0, "#0a0a0a"); g.addColorStop(1, "#101827");
    ctx.fillStyle = g; ctx.fillRect(0,0,CANVAS_W,CANVAS_H);

    ctx.setLineDash([10,14]); ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(CANVAS_W/2, 0); ctx.lineTo(CANVAS_W/2, CANVAS_H); ctx.stroke(); ctx.setLineDash([]);

    ctx.fillStyle = "#fff";
    ctx.fillRect(s.pPad, s.leftY, s.pW, s.pH);
    ctx.fillRect(CANVAS_W - s.pPad - s.pW, s.rightY, s.pW, s.pH);

    ctx.shadowColor = "rgba(255,255,255,.7)"; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(s.ballX, s.ballY, s.ballR, 0, Math.PI*2); ctx.fill();
    ctx.shadowBlur = 0;
  }

  function lerp(a, b, t){ return a + (b - a) * t; }
})();