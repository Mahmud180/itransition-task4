# Task 4: Rock Paper Scissors

A one-player Rock / Paper / Scissors game where the move list can be anything odd from 3 to 25 moves.
Built with ASP.NET Core 9 (minimal API) and static HTML/CSS/JS. Bootstrap 5.3.3 is bundled in
`wwwroot/lib/` for the layout grid.

## What it does

- Starts with the classic 3 moves: Rock, Paper, Scissors.
- Settings dialog: rename, add, remove and reorder moves with drag and drop (or the arrow buttons).
  Any odd number of moves from 3 to 25 works. New moves get a random name (Osiris, Fire, Borg, ...).
- Rule: with N moves in this order, each move beats the (N-1)/2 moves listed just before it
  (wrapping around). So Paper beats Rock, Scissors beats Paper and Rock beats Scissors.
- The computer commits to its move with HMAC-SHA256 before the player picks. After the pick it
  reveals the move and the key, and the browser checks the hash again.
- Helper bot (optional part 2): the "Ask the referee" dialog answers questions about the current
  moves and rules, for example "What beats Rock?" or "What is the best possible strategy?". It is
  rule based and runs fully in the browser.

## Fair play (HMAC)

1. `POST /api/round` with the move list. The server picks the computer's move and a random 32 byte
   key, keeps both in memory and returns `roundId` and `commitment = HMAC-SHA256(key, move)` as
   lowercase hex. The move name is the UTF-8 message.
2. The player picks a move: `POST /api/round/{roundId}/reveal` with `{ "playerIndex": 0 }`. The
   round is removed from memory and the response contains the computer's move, the key, the result
   and the commitment.
3. The page recomputes the HMAC with the Web Crypto API and compares it with the commitment shown
   before the pick. The revealed values are displayed so the check can be repeated in any other
   HMAC-SHA256 tool.

Rounds expire after 2 hours and can only be revealed once. Nothing is stored in a database.

## API

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/health` | none | `{ "status": "ok" }` |
| POST | `/api/round` | `{ "moves": ["Rock", "Paper", "Scissors"] }` | `{ roundId, algorithm, commitment }` |
| POST | `/api/round/{roundId}/reveal` | `{ "playerIndex": 0 }` | `{ roundId, playerMove, playerIndex, computerMove, computerIndex, result, key, commitment, algorithm }` |

Moves are validated: count 3 to 25 and odd, names 1 to 24 characters, unique ignoring case, trimmed.
Bad input returns 400. Unknown or already used rounds return 404.

## Run locally

Needs the .NET 9 SDK.

```
dotnet run --project task4.csproj
```

The app listens on port 8080 by default. Set `PORT` to change it:
`$env:PORT = "5100"; dotnet run --project task4.csproj`.

API tests, with the server running on port 5100:

```
pwsh ./test.ps1 -Base http://127.0.0.1:5100
```

## Docker and Render

```
docker build -t task4 .
docker run -p 8080:8080 task4
```

`render.yaml` is a Render Blueprint for the Docker service (free plan, health check `/api/health`,
auto deploy on push). On Render: New > Blueprint, pick the repository, Apply. The free instance
sleeps after about 15 minutes without traffic, so the first request after that takes around 40
seconds.

## Project layout

- `Program.cs`: API endpoints, validation, HMAC commit and reveal
- `wwwroot/index.html`, `wwwroot/css/styles.css`, `wwwroot/js/app.js`: frontend
- `wwwroot/fonts/`: self-hosted Big Shoulders Display and IBM Plex fonts with their OFL licenses
- `wwwroot/lib/bootstrap.min.css`: Bootstrap 5.3.3
- `test.ps1`: API test script
- `Dockerfile`, `.dockerignore`, `render.yaml`: deployment config
