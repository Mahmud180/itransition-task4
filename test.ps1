param([string]$Base = "http://127.0.0.1:5100")

$script:fail = 0
$script:total = 0

function Pass([string]$name) {
    $script:total++
    Write-Host ("ok    " + $name)
}

function Fail([string]$name, [string]$why) {
    $script:total++
    $script:fail++
    Write-Host ("FAIL  " + $name + " -- " + $why)
}

function Assert([bool]$cond, [string]$name, [string]$why = "") {
    if ($cond) { Pass $name } else { Fail $name $why }
}

function Get-HmacHex([string]$keyHex, [string]$message) {
    $key = [Convert]::FromHexString($keyHex)
    $mac = [System.Security.Cryptography.HMACSHA256]::HashData($key, [System.Text.Encoding]::UTF8.GetBytes($message))
    return [Convert]::ToHexStringLower($mac)
}

function Expected-Result([int]$player, [int]$computer, [int]$n) {
    $ahead = ($player - $computer + $n) % $n
    $half = [int](($n - 1) / 2)
    if ($ahead -eq 0) { return "draw" }
    if ($ahead -le $half) { return "win" }
    return "lose"
}

function Start-Round([string[]]$moves) {
    $body = @{ moves = $moves } | ConvertTo-Json -Compress
    Invoke-RestMethod -Method Post -Uri "$Base/api/round" -ContentType "application/json" -Body $body
}

function Reveal([string]$roundId, [int]$index) {
    $body = @{ playerIndex = $index } | ConvertTo-Json -Compress
    Invoke-RestMethod -Method Post -Uri "$Base/api/round/$roundId/reveal" -ContentType "application/json" -Body $body
}

function Post-Raw([string]$path, [string]$json) {
    Invoke-WebRequest -Method Post -Uri "$Base$path" -ContentType "application/json" -Body $json -SkipHttpErrorCheck
}

function Is-Hex([string]$s, [int]$len) {
    return ($s -match "^[0-9a-f]+$") -and ($s.Length -eq $len)
}

Write-Host "--- page and assets"
$page = Invoke-WebRequest -Uri "$Base/" -SkipHttpErrorCheck
Assert ($page.StatusCode -eq 200) "GET / is 200" "got $($page.StatusCode)"
Assert ($page.Content -match "RPS Arena") "page has title" ""
Assert ($page.Content -match "commitmentText") "page has commitment panel" ""
$health = Invoke-RestMethod -Uri "$Base/api/health"
Assert ($health.status -eq "ok") "GET /api/health" ""
$css = Invoke-WebRequest -Uri "$Base/css/styles.css" -SkipHttpErrorCheck
Assert ($css.StatusCode -eq 200) "GET /css/styles.css" ""
$js = Invoke-WebRequest -Uri "$Base/js/app.js" -SkipHttpErrorCheck
Assert ($js.StatusCode -eq 200) "GET /js/app.js" ""
$bs = Invoke-WebRequest -Uri "$Base/lib/bootstrap.min.css" -SkipHttpErrorCheck
Assert ($bs.StatusCode -eq 200 -and $bs.RawContentLength -gt 100000) "GET /lib/bootstrap.min.css" "len $($bs.RawContentLength)"

Write-Host "--- default moves: full round, every player choice"
$default = @("Rock", "Paper", "Scissors")
foreach ($pi in 0..2) {
    $r = Start-Round $default
    Assert (Is-Hex $r.roundId 32) "roundId is 32 hex (player $pi)" $r.roundId.Length
    Assert (Is-Hex $r.commitment 64) "commitment is 64 hex (player $pi)" $r.commitment.Length
    Assert ($r.algorithm -eq "HMAC-SHA256") "algorithm name (player $pi)" "$($r.algorithm)"
    $raw = $r | ConvertTo-Json -Compress
    Assert ($raw -notmatch "computerMove|computerIndex|`"key`"") "commit does not leak move/key (player $pi)" ""

    $v = Reveal $r.roundId $pi
    Assert ($v.playerMove -eq $default[$pi]) "playerMove echoed (player $pi)" "$($v.playerMove)"
    Assert ($default -contains $v.computerMove) "computerMove is a valid move" "$($v.computerMove)"
    Assert (Is-Hex $v.key 64) "key is 64 hex (player $pi)" $v.key.Length
    Assert ($v.commitment -eq $r.commitment) "commitment matches the earlier one" ""
    Assert ((Get-HmacHex $v.key $v.computerMove) -eq $r.commitment) "HMAC(key, computerMove) == commitment" ""
    Assert ($v.result -eq (Expected-Result $pi $v.computerIndex 3)) "result follows the rule (player $pi)" "got $($v.result)"
}

Write-Host "--- default RPS relations are the classic ones"
$seen = @{}
$pairs = @{}
$verified = 0
$wrong = 0
for ($t = 0; $t -lt 90; $t++) {
    $r = Start-Round $default
    $v = Reveal $r.roundId 1   # player always picks Paper
    $seen[$v.result] = $true
    $pairs["$($v.computerIndex)"] = $true
    if ((Get-HmacHex $v.key $v.computerMove) -eq $r.commitment) { $verified++ }
    $want = switch ($v.computerIndex) { 0 { "win" } 1 { "draw" } 2 { "lose" } }
    if ($v.result -ne $want) { $wrong++ }
}
Assert ($verified -eq 90) "90 random rounds verify against their commitments" "verified=$verified"
Assert ($wrong -eq 0) "Paper vs Rock=win, Paper vs Paper=draw, Paper vs Scissors=lose" "wrong=$wrong"
Assert ($seen.ContainsKey("win") -and $seen.ContainsKey("lose") -and $seen.ContainsKey("draw")) "all three outcomes occur" "$($seen.Keys -join ',')"
Assert ($pairs.Count -eq 3) "computer picks all three moves" "$($pairs.Keys -join ',')"

Write-Host "--- 5 moves: arbitrary odd configuration and nontransitive relation"
$five = @("Alpha", "Beta", "Gamma", "Delta", "Epsilon")
$pairSeen = @{}
$okRounds = 0
for ($pi = 0; $pi -lt 5; $pi++) {
    for ($t = 0; $t -lt 60; $t++) {
        $r = Start-Round $five
        $v = Reveal $r.roundId $pi
        $pairSeen["$pi-$($v.computerIndex)"] = $true
        if ((Get-HmacHex $v.key $v.computerMove) -eq $r.commitment -and
            $v.result -eq (Expected-Result $pi $v.computerIndex 5)) { $okRounds++ }
    }
}
Assert ($okRounds -eq 300) "300 five-move rounds verify and match the rule" "ok=$okRounds"
Assert ($pairSeen.Count -eq 25) "all 25 move pairs observed" "seen=$($pairSeen.Count)"
# Explicit expectations for N=5: each move beats the two before it.
$checks = @(
    @{ p = 1; c = 0; want = "win" },  @{ p = 2; c = 0; want = "win" },
    @{ p = 2; c = 1; want = "win" },  @{ p = 3; c = 1; want = "win" },
    @{ p = 3; c = 2; want = "win" },  @{ p = 4; c = 2; want = "win" },
    @{ p = 4; c = 3; want = "win" },  @{ p = 0; c = 3; want = "win" },
    @{ p = 0; c = 4; want = "win" },  @{ p = 1; c = 4; want = "win" },
    @{ p = 0; c = 1; want = "lose" }, @{ p = 0; c = 2; want = "lose" },
    @{ p = 2; c = 3; want = "lose" }, @{ p = 2; c = 4; want = "lose" },
    @{ p = 3; c = 0; want = "lose" }, @{ p = 3; c = 4; want = "lose" }
)
$bad = 0
foreach ($c in $checks) {
    if ((Expected-Result $c.p $c.c 5) -ne $c.want) { $bad++ }
}
Assert ($bad -eq 0) "rule table for N=5 (each beats 2 before, loses to 2 after)" "bad=$bad"

Write-Host "--- valid odd configurations: 3, 7, 25 moves, trimmed names"
foreach ($n in @(3, 7, 25)) {
    $moves = @()
    for ($i = 0; $i -lt $n; $i++) { $moves += "Move$i" }
    $r = Start-Round $moves
    $v = Reveal $r.roundId ($n - 1)
    Assert ($v.playerMove -eq "Move$($n - 1)" -and (Get-HmacHex $v.key $v.computerMove) -eq $r.commitment -and $v.result -eq (Expected-Result ($n - 1) $v.computerIndex $n)) "$n moves work" ""
}
$r = Start-Round @("  Rock  ", "Paper", "Scissors")
$v = Reveal $r.roundId 0
Assert ($v.playerMove -eq "Rock") "server trims move names" "[$($v.playerMove)]"

Write-Host "--- rejected configurations"
$badBodies = @(
    @{ name = "no moves field"; body = '{}' },
    @{ name = "1 move"; body = '{"moves":["Rock"]}' },
    @{ name = "2 moves"; body = '{"moves":["Rock","Paper"]}' },
    @{ name = "4 moves"; body = '{"moves":["Rock","Paper","Scissors","Lizard"]}' },
    @{ name = "26 moves"; body = (@{ moves = (1..26 | ForEach-Object { "M$_" }) } | ConvertTo-Json -Compress) },
    @{ name = "empty name"; body = '{"moves":["Rock","","Scissors"]}' },
    @{ name = "whitespace name"; body = '{"moves":["Rock","   ","Scissors"]}' },
    @{ name = "duplicate names"; body = '{"moves":["Rock","rock","Scissors"]}' },
    @{ name = "name too long"; body = (@{ moves = @(("x" * 25), "Paper", "Scissors") } | ConvertTo-Json -Compress) },
    @{ name = "bad json"; body = '{"moves":' }
)
foreach ($b in $badBodies) {
    $resp = Post-Raw "/api/round" $b.body
    Assert ($resp.StatusCode -eq 400) ("rejects " + $b.name) "got $($resp.StatusCode)"
}

Write-Host "--- round lifecycle"
$r1 = Start-Round $default
$r2 = Start-Round $default
Assert ($r1.commitment -ne $r2.commitment) "two rounds get different commitments" ""
$v1 = Reveal $r1.roundId 0
$resp = Post-Raw "/api/round/$($r1.roundId)/reveal" '{"playerIndex":1}'
Assert ($resp.StatusCode -eq 404) "second reveal of same round is 404" "got $($resp.StatusCode)"
$resp = Post-Raw "/api/round/does-not-exist/reveal" '{"playerIndex":0}'
Assert ($resp.StatusCode -eq 404) "reveal of unknown round is 404" "got $($resp.StatusCode)"
$r3 = Start-Round $default
$resp = Post-Raw "/api/round/$($r3.roundId)/reveal" '{"playerIndex":3}'
Assert ($resp.StatusCode -eq 400) "player index out of range is 400" "got $($resp.StatusCode)"
$r4 = Start-Round $default
$resp = Post-Raw "/api/round/$($r4.roundId)/reveal" '{}'
Assert ($resp.StatusCode -eq 400) "missing player index is 400" "got $($resp.StatusCode)"

Write-Host ""
Write-Host ("result: {0}/{1} passed" -f ($script:total - $script:fail), $script:total)
if ($script:fail) { exit 1 }
