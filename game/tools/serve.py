# Local web server for the game that tells the browser not to cache files,
# so a page refresh always picks up the latest code and models.
#
# It also serves POST /api/npc: free-text NPC conversation through the Claude API.
# The API key never reaches the browser: it is read here from the ANTHROPIC_API_KEY
# environment variable (or an `ant auth login` profile). With no key, no `anthropic`
# package (pip install anthropic) or any API error, the endpoint answers 503 and the
# game falls back to its built-in offline NPC brain (js/npcbrain.js).
import functools, http.server, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
MODEL = os.environ.get("NPC_MODEL", "claude-opus-5-5")

try:
    import anthropic
    CLIENT = anthropic.Anthropic()
except Exception as e:  # SDK missing or no credentials
    anthropic, CLIENT = None, None
    print(f"[npc] Claude API unavailable ({e}); NPCs use the offline brain.")

ACTIONS = ["none", "walk_away", "flee", "fight", "follow_player", "give_directions", "call_police", "give_money", "ask_money", "laugh", "wave"]
MOODS = ["happy", "neutral", "annoyed", "angry", "scared", "sad", "flirty", "suspicious"]
SCHEMA = {
    "type": "object",
    "properties": {
        "reply": {"type": "string"},
        "mood": {"type": "string", "enum": MOODS},
        "action": {"type": "string", "enum": ACTIONS},
        "remember": {"type": "string"},
    },
    "required": ["reply", "mood", "action", "remember"],
    "additionalProperties": False,
}
SYSTEM = (
    "You voice one non-player character in Saltwater, a sunny open-world crime game set on fictional Florida-style "
    "islands (Verano City, Gran Solana, Sawgrass Key, Cayo Ceniza). Stay in character; never mention being an AI or a game. "
    "Reply in one to three short spoken sentences, plain text, matching the character's personality and current mood. "
    "The character knows only what the context says, their memory of this player, and ordinary local life. "
    "Pick the mood the character has after this line, and an action only when the conversation clearly calls for it "
    "(threatened: flee or fight or call_police; asked the way: give_directions; insulted repeatedly: walk_away or fight; "
    "otherwise none). 'remember' is one short note the character will keep about the player, or an empty string. "
    "Keep it PG-13: no slurs, no sexual content, no real-world instructions for crimes."
)

def npc_reply(body):
    if CLIENT is None:
        return None
    ctx = {k: body.get(k) for k in ("npc", "personality", "mood", "job", "doing", "place", "time", "weather", "playerWanted", "memory", "nearby")}
    if isinstance(ctx.get("doing"), str):
        ctx["doing"] = ctx["doing"][:160]   # what the character is up to right now (their daily routine), e.g. "on my way to work at the Hotel Atalaya"
    history = body.get("history") or []
    msgs = []
    for h in history[-10:]:
        role = "user" if h.get("who") == "player" else "assistant"
        text = str(h.get("text", ""))[:400]
        if msgs and msgs[-1]["role"] == role:
            msgs[-1]["content"] += "\n" + text
        else:
            msgs.append({"role": role, "content": text})
    said = str(body.get("say", ""))[:400]
    turn = f"[Character and situation: {json.dumps(ctx)}]\nThe player says: {said}"
    if msgs and msgs[-1]["role"] == "user":
        msgs[-1]["content"] += "\n" + turn
    else:
        msgs.append({"role": "user", "content": turn})
    if msgs[0]["role"] != "user":
        msgs.insert(0, {"role": "user", "content": "(the player walks up)"})
    try:
        r = CLIENT.with_options(timeout=20.0, max_retries=1).messages.create(
            model=MODEL, max_tokens=1024, system=SYSTEM, messages=msgs,
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
        )
    except anthropic.APIStatusError as e:
        print(f"[npc] API error {e.status_code}: {e.message}")
        return None
    except anthropic.APIConnectionError as e:
        print(f"[npc] connection error: {e}")
        return None
    if r.stop_reason != "end_turn":  # refusal / max_tokens: let the offline brain answer
        return None
    text = next((b.text for b in r.content if b.type == "text"), None)
    if not text:
        return None
    out = json.loads(text)
    out["source"] = "claude"
    return out

PAL_SYSTEM = (
    "You are Pocket Pal, the friendly assistant app on the player's phone in Saltwater, a sunny open-world game set on "
    "fictional Florida-style islands (Verano City, Gran Solana, Sawgrass Key, Cayo Ceniza). Answer in one to four short, "
    "upbeat sentences of plain text. You can chat about anything, help with ideas, and give tips about life on the islands "
    "using the context you are given. Stay inside the fiction: you are a phone app, not a game AI. Keep it PG-13 and give "
    "no real-world instructions for crimes."
)

def pal_reply(body):
    if CLIENT is None:
        return None
    msgs = []
    for h in (body.get("history") or [])[-12:]:
        role = "user" if h.get("who") == "me" else "assistant"
        text = str(h.get("text", ""))[:600]
        if msgs and msgs[-1]["role"] == role:
            msgs[-1]["content"] += "\n" + text
        else:
            msgs.append({"role": role, "content": text})
    said = str(body.get("say", ""))[:600]
    turn = f"[Context: {json.dumps(body.get('context') or {})}]\n{said}"
    if msgs and msgs[-1]["role"] == "user":
        msgs[-1]["content"] += "\n" + turn
    else:
        msgs.append({"role": "user", "content": turn})
    if msgs[0]["role"] != "user":
        msgs.insert(0, {"role": "user", "content": "(opens the app)"})
    try:
        r = CLIENT.with_options(timeout=20.0, max_retries=1).messages.create(
            model=MODEL, max_tokens=1024, system=PAL_SYSTEM, messages=msgs, output_config={"effort": "low"},
        )
    except (anthropic.APIStatusError, anthropic.APIConnectionError) as e:
        print(f"[pal] API error: {e}")
        return None
    if r.stop_reason != "end_turn":
        return None
    text = "".join(b.text for b in r.content if b.type == "text").strip()
    return {"reply": text, "source": "claude"} if text else None

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()

    def _json(self, code, obj):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/api/npc/status":
            return self._json(200, {"online": CLIENT is not None, "model": MODEL if CLIENT else None})
        return super().do_GET()

    def do_POST(self):
        if self.path not in ("/api/npc", "/api/chat"):
            return self._json(404, {"error": "not found"})
        try:
            n = min(int(self.headers.get("Content-Length", 0)), 20000)
            body = json.loads(self.rfile.read(n) or b"{}")
            out = npc_reply(body) if self.path == "/api/npc" else pal_reply(body)
        except Exception as e:
            print(f"[npc] {e}")
            out = None
        if out is None:
            return self._json(503, {"error": "offline"})
        return self._json(200, out)

    def log_message(self, fmt, *args):
        if "/api/" in str(args[0] if args else ""):
            super().log_message(fmt, *args)

http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Handler, directory=ROOT)).serve_forever()
