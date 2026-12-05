# Saltwater

An open-world sandbox in the browser (three.js), set on fictional Florida-style islands: Verano City, Gran Solana,
Sawgrass Key, Cayo Ceniza, Ciudad Celeste and Isla Esmeralda.

## Run it

```
python game/tools/serve.py 8123
```

Then open http://localhost:8123/.

The server sends no-cache headers so a refresh always picks up the latest code. It also offers optional
free-text NPC conversation through the Claude API: set `ANTHROPIC_API_KEY` in your environment and
`pip install anthropic`. The key stays on the server and never reaches the browser. Without a key, NPCs use the
built-in offline brain (`game/js/npcbrain.js`).
