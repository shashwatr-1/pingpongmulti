# Ping Pong – Online Multiplayer (Authoritative WebSocket Server)

This package includes a Node.js server (authoritative physics) that also serves the static client. Each browser connects, enters a **player name** and **room ID**, and plays against the other person who joins the same room.

## Quick start
```bash
# 1) Unzip, then inside the folder:
npm install

# 2) Start the server (serves client + websockets)
npm start
# → http://localhost:8080

# 3) Open the URL in two browser windows/computers,
#    enter a name + room id (e.g. PONG), and join.
```

## Files
- `server.js` – Node.js HTTP + WebSocket server (authoritative game loop)
- `client/index.html` – UI with name + room login
- `client/styles.css` – minimal styling
- `client/app.js` – multiplayer client (sends inputs, renders server state)
- `package.json` – scripts + dependency (`ws`)

## Deploy
- Works on any Node host supporting WebSockets (Render, Railway, Fly.io, AWS, Azure, GCP).
- Use environment variable `PORT` if your platform provides one.

## Notes
- Server enforces 2 players per room.
- Server simulates physics; clients only send inputs.
- Simple smoothing on client to hide jitter.
