using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;

// Task #4: generalized Rock/Paper/Scissors web game.
// The server only holds short-lived rounds in memory: it commits to its move
// with HMAC-SHA256 before the player picks, then reveals the move and the key.

var builder = WebApplication.CreateBuilder(args);

var port = Environment.GetEnvironmentVariable("PORT") ?? "8080";
builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();

const int MinMoves = 3;
const int MaxMoves = 25;
const int MaxNameLength = 24;
const string Algorithm = "HMAC-SHA256";
var roundLifetime = TimeSpan.FromHours(2);
var rounds = new ConcurrentDictionary<string, Round>();

app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));

// Start a round: pick the computer's move, make a key, publish only the HMAC.
app.MapPost("/api/round", (StartRequest? request) =>
{
    var moves = NormalizeMoves(request?.Moves, out var error);
    if (moves is null)
        return Results.BadRequest(new { error });

    // No database: just forget rounds nobody came back to.
    var now = DateTimeOffset.UtcNow;
    foreach (var (id, old) in rounds)
        if (now - old.CreatedAt > roundLifetime)
            rounds.TryRemove(id, out _);

    var computerIndex = RandomNumberGenerator.GetInt32(moves.Length);
    var key = RandomNumberGenerator.GetBytes(32);
    var commitment = Commit(key, moves[computerIndex]);
    var roundId = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(16));

    rounds[roundId] = new Round(moves, computerIndex, key, commitment, now);

    return Results.Ok(new StartResponse(roundId, Algorithm, commitment));
});

// Reveal the computer's move and the key after the player has picked.
app.MapPost("/api/round/{roundId}/reveal", (string roundId, RevealRequest? request) =>
{
    // A round can be revealed only once.
    if (!rounds.TryRemove(roundId, out var round))
        return Results.NotFound(new { error = "This round has expired or was already played. Start a new round." });

    var playerIndex = request?.PlayerIndex ?? -1;
    if (playerIndex < 0 || playerIndex >= round.Moves.Length)
        return Results.BadRequest(new { error = "Player move index is out of range." });

    var n = round.Moves.Length;
    var computerIndex = round.ComputerIndex;
    // The order defines the rules: a move beats the (n-1)/2 moves listed before it.
    // So "ahead" = how far the player's move is after the computer's move, cyclically.
    var ahead = (playerIndex - computerIndex + n) % n;
    var half = (n - 1) / 2;
    var result = ahead == 0 ? "draw" : ahead <= half ? "win" : "lose";

    return Results.Ok(new RevealResponse(
        roundId,
        round.Moves[playerIndex],
        playerIndex,
        round.Moves[computerIndex],
        computerIndex,
        result,
        Convert.ToHexStringLower(round.Key),
        round.Commitment,
        Algorithm));
});

app.MapFallbackToFile("index.html");
app.Run();

static string[]? NormalizeMoves(string[]? raw, out string? error)
{
    error = null;
    if (raw is null) { error = "Moves are missing."; return null; }
    if (raw.Length < MinMoves || raw.Length > MaxMoves)
    {
        error = $"There must be between {MinMoves} and {MaxMoves} moves.";
        return null;
    }
    if (raw.Length % 2 == 0)
    {
        error = "The number of moves must be odd.";
        return null;
    }

    var moves = new string[raw.Length];
    var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    for (var i = 0; i < raw.Length; i++)
    {
        var name = raw[i]?.Trim() ?? "";
        if (name.Length == 0) { error = "Move names cannot be empty."; return null; }
        if (name.Length > MaxNameLength) { error = $"Move names can be at most {MaxNameLength} characters."; return null; }
        if (name.Any(char.IsControl)) { error = "Move names cannot contain control characters."; return null; }
        if (!seen.Add(name)) { error = $"Move names must be unique (\"{name}\" appears more than once)."; return null; }
        moves[i] = name;
    }
    return moves;
}

static string Commit(byte[] key, string move)
{
    var mac = HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(move));
    return Convert.ToHexStringLower(mac);
}

record StartRequest(string[]? Moves);
record StartResponse(string RoundId, string Algorithm, string Commitment);
record RevealRequest(int? PlayerIndex);
record RevealResponse(
    string RoundId,
    string PlayerMove,
    int PlayerIndex,
    string ComputerMove,
    int ComputerIndex,
    string Result,
    string Key,
    string Commitment,
    string Algorithm);
record Round(string[] Moves, int ComputerIndex, byte[] Key, string Commitment, DateTimeOffset CreatedAt);
