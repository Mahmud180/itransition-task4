(() => {
  'use strict';

  const DEFAULT_MOVES = ['Rock', 'Paper', 'Scissors'];
  const MAX_MOVES = 25;
  const MAX_NAME_LENGTH = 24;

  // Nice random names for new moves (examples in the task: Osiris, Fire, Borg).
  const NICE_NAMES = [...new Set([
    'Osiris', 'Anubis', 'Horus', 'Isis', 'Bastet', 'Thoth', 'Sobek', 'Sekhmet', 'Hathor', 'Nephthys',
    'Fire', 'Ice', 'Storm', 'Thunder', 'Frost', 'Magma', 'Venom', 'Shadow', 'Light', 'Plasma',
    'Nebula', 'Comet', 'Meteor', 'Nova', 'Quasar', 'Pulsar', 'Vortex', 'Zephyr', 'Cyclone', 'Blizzard',
    'Inferno', 'Tsunami', 'Aurora', 'Eclipse', 'Phoenix', 'Dragon', 'Hydra', 'Kraken', 'Griffin', 'Chimera',
    'Basilisk', 'Wyvern', 'Golem', 'Titan', 'Atlas', 'Orion', 'Vega', 'Sirius', 'Loki', 'Odin',
    'Thor', 'Freya', 'Heimdall', 'Valkyrie', 'Ragnar', 'Borg', 'Cyborg', 'Android', 'Sentinel', 'Wraith',
    'Specter', 'Phantom', 'Banshee', 'Onyx', 'Jade', 'Ruby', 'Sapphire', 'Emerald', 'Topaz', 'Opal',
    'Quartz', 'Obsidian', 'Cobalt', 'Titanium', 'Neon', 'Argon', 'Xenon', 'Radon', 'Helium', 'Laser',
    'Fusion', 'Photon', 'Gluon', 'Lepton', 'Boson', 'Muon', 'Kaon', 'Quark', 'Aegis', 'Excalibur',
    'Mjolnir', 'Gungnir', 'Rune', 'Sigil', 'Oracle', 'Tempest', 'Maelstrom', 'Prism', 'Helix', 'Zenith',
    'Abyss', 'Aether', 'Nimbus', 'Solis', 'Lunaris', 'Draco', 'Viper', 'Falcon', 'Mantis', 'Raven',
  ])];

  const RESULT_TITLES = { win: 'You win', lose: 'You lose', draw: 'Draw' };
  const RESULT_WORDS = { win: 'Win', lose: 'Lose', draw: 'Draw' };

  const $ = (id) => document.getElementById(id);

  const moveButtonsEl = $('moveButtons');
  const playerCard = $('playerCard');
  const computerCard = $('computerCard');
  const resultBanner = $('resultBanner');
  const resultTitle = $('resultTitle');
  const resultDetail = $('resultDetail');
  const commitmentText = $('commitmentText');
  const copyCommitmentBtn = $('copyCommitmentBtn');
  const statusText = $('statusText');
  const playAgainWrap = $('playAgainWrap');
  const playAgainBtn = $('playAgainBtn');
  const revealPanel = $('revealPanel');
  const verifyBadge = $('verifyBadge');
  const revealMove = $('revealMove');
  const revealResult = $('revealResult');
  const revealKey = $('revealKey');
  const revealComputed = $('revealComputed');
  const revealCommitment = $('revealCommitment');
  const errorBox = $('errorBox');

  const settingsDialog = $('settingsDialog');
  const movesListEl = $('movesList');
  const addMoveBtn = $('addMoveBtn');
  const resetMovesBtn = $('resetMovesBtn');
  const settingsStatusEl = $('settingsStatus');
  const rulesPreviewEl = $('rulesPreview');
  const saveSettingsBtn = $('saveSettingsBtn');
  const helpDialog = $('helpDialog');

  let moves = [...DEFAULT_MOVES];
  let round = null;       // { roundId, algorithm, commitment }
  let busy = false;
  let draft = [];         // moves being edited in the settings dialog
  let dragRow = null;
  let dropTarget = null;  // { row, before }
  let copyTimer = null;

  // ---------- helpers ----------

  // Every move is shown as a letter tile, so any name (Rock, Osiris, Fire) works.
  function tileLetter(name) {
    const chars = Array.from(String(name).trim());
    return chars.length ? chars[0].toUpperCase() : '?';
  }

  function randomNiceName(taken) {
    const used = new Set(taken.map((n) => n.trim().toLowerCase()));
    const free = NICE_NAMES.filter((n) => !used.has(n.toLowerCase()));
    const pool = free.length ? free : NICE_NAMES;
    let index = Math.floor(Math.random() * pool.length);
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      index = buf[0] % pool.length;
    }
    let name = pool[index];
    if (used.has(name.toLowerCase())) {
      let suffix = 2;
      while (used.has((name + ' ' + suffix).toLowerCase())) suffix++;
      name = name + ' ' + suffix;
    }
    return name;
  }

  function hexToBytes(hex) {
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
  }

  function bytesToHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function computeHmacHex(keyHex, message) {
    if (!window.crypto || !crypto.subtle) throw new Error('Web Crypto API is not available');
    const key = await crypto.subtle.importKey(
      'raw',
      hexToBytes(keyHex),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
    return bytesToHex(new Uint8Array(sig));
  }

  function setStatus(text) {
    statusText.textContent = text;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function clearError() {
    errorBox.hidden = true;
    errorBox.textContent = '';
  }

  // ---------- game board ----------

  function renderMoveButtons() {
    moveButtonsEl.innerHTML = '';
    moves.forEach((name, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'move-btn';
      btn.dataset.index = String(index);
      btn.disabled = true;

      const icon = document.createElement('span');
      icon.className = 'tile';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = tileLetter(name);

      const label = document.createElement('span');
      label.className = 'move-name';
      label.textContent = name;

      btn.appendChild(icon);
      btn.appendChild(label);
      btn.addEventListener('click', () => pickMove(index));
      moveButtonsEl.appendChild(btn);
    });
  }

  function setMoveButtonsEnabled(enabled) {
    for (const btn of moveButtonsEl.querySelectorAll('.move-btn')) btn.disabled = !enabled;
  }

  function markSelected(index) {
    for (const btn of moveButtonsEl.querySelectorAll('.move-btn')) {
      btn.classList.toggle('selected', Number(btn.dataset.index) === index);
    }
  }

  function setFighter(card, name, red) {
    card.innerHTML = '';
    const iconEl = document.createElement('span');
    iconEl.className = 'tile tile-lg' + (red ? ' tile-red' : '');
    iconEl.setAttribute('aria-hidden', 'true');
    iconEl.textContent = tileLetter(name);
    const nameEl = document.createElement('span');
    nameEl.className = 'fighter-name';
    nameEl.textContent = name;
    card.appendChild(iconEl);
    card.appendChild(nameEl);
    card.classList.remove('pop');
    void card.offsetWidth; // restart the animation
    card.classList.add('pop');
  }

  function resetBoard() {
    playerCard.classList.remove('pop');
    playerCard.innerHTML = '<span class="tile tile-lg" aria-hidden="true">?</span><span class="fighter-name">Pick a move</span>';
    computerCard.classList.remove('pop');
    computerCard.innerHTML = '<span class="tile tile-lg tile-sealed" aria-hidden="true">?</span><span class="fighter-name">Sealed</span>';
    resultBanner.hidden = true;
    resultBanner.className = 'result-banner';
    revealPanel.hidden = true;
    playAgainWrap.hidden = true;
    verifyBadge.className = 'verify-badge';
    verifyBadge.textContent = 'Checking…';
    for (const btn of moveButtonsEl.querySelectorAll('.move-btn')) btn.classList.remove('selected');
  }

  function showResult(data) {
    resultBanner.hidden = false;
    resultBanner.className = 'result-banner result-' + data.result;
    resultTitle.textContent = RESULT_TITLES[data.result] || data.result;
    if (data.result === 'draw') {
      resultDetail.textContent = `Both of you picked ${data.computerMove}.`;
    } else if (data.result === 'win') {
      resultDetail.textContent = `${data.playerMove} beats ${data.computerMove}.`;
    } else {
      resultDetail.textContent = `${data.computerMove} beats ${data.playerMove}.`;
    }
  }

  // ---------- round flow ----------

  async function startRound() {
    if (busy) return;
    busy = true;
    round = null;
    resetBoard();
    setMoveButtonsEnabled(false);
    commitmentText.textContent = '…';
    copyCommitmentBtn.disabled = true;
    setStatus('Sealing the computer’s move…');

    try {
      const res = await fetch('/api/round', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moves }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);

      round = data;
      commitmentText.textContent = data.commitment;
      copyCommitmentBtn.disabled = false;
      setStatus('Pick a move. The computer has already sealed its choice.');
      setMoveButtonsEnabled(true);
    } catch (err) {
      showError('Could not start a round: ' + err.message);
      setStatus('Something went wrong. Press "Play again" to try again.');
      playAgainWrap.hidden = false;
    } finally {
      busy = false;
    }
  }

  async function pickMove(index) {
    if (busy || !round) return;
    busy = true;
    clearError();
    setMoveButtonsEnabled(false);
    markSelected(index);
    setFighter(playerCard, moves[index], false);
    setStatus('Revealing the computer’s move…');

    const current = round;
    round = null;

    try {
      const res = await fetch(`/api/round/${encodeURIComponent(current.roundId)}/reveal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerIndex: index }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Round expired (e.g. server restarted) or already used: start a fresh one.
        showError(data.error || `Server error (${res.status})`);
        busy = false;
        await startRound();
        return;
      }

      setFighter(computerCard, data.computerMove, true);
      showResult(data);
      await showReveal(data, current.commitment);
      setStatus('Round over. The fair play check is below.');
      playAgainWrap.hidden = false;
    } catch (err) {
      showError('Could not reveal the computer’s move: ' + err.message);
      setStatus('Connection problem. Press “Play again” to start a new round.');
      playAgainWrap.hidden = false;
    } finally {
      busy = false;
    }
  }

  async function showReveal(data, commitmentShown) {
    revealPanel.hidden = false;
    revealMove.textContent = data.computerMove;
    revealResult.textContent = `${RESULT_WORDS[data.result] || data.result}. ${resultDetail.textContent}`;
    revealKey.textContent = data.key;
    revealCommitment.textContent = commitmentShown;
    revealComputed.textContent = '…';
    verifyBadge.className = 'verify-badge';
    verifyBadge.textContent = 'Checking…';

    try {
      const computed = await computeHmacHex(data.key, data.computerMove);
      revealComputed.textContent = computed;
      const ok = computed.toLowerCase() === commitmentShown.toLowerCase();
      verifyBadge.className = 'verify-badge ' + (ok ? 'ok' : 'fail');
      verifyBadge.textContent = ok
        ? 'Verified: the revealed move matches the commitment'
        : 'Mismatch: the revealed move does not match the commitment';
    } catch (err) {
      revealComputed.textContent = 'Web Crypto API is unavailable here. Verify with an external HMAC-SHA256 tool.';
      verifyBadge.className = 'verify-badge';
      verifyBadge.textContent = 'Check manually';
    }
  }

  // ---------- settings dialog ----------

  function openSettings() {
    draft = moves.slice();
    renderDraft();
    if (!settingsDialog.open) settingsDialog.showModal();
  }

  function readDraftInputs() {
    const inputs = movesListEl.querySelectorAll('.move-name-input');
    draft = Array.from(inputs, (inp) => inp.value);
  }

  function renderDraft() {
    movesListEl.innerHTML = '';
    draft.forEach((name, index) => {
      const row = document.createElement('div');
      row.className = 'move-row';
      row.draggable = true;
      row.dataset.index = String(index);

      const handle = document.createElement('span');
      handle.className = 'drag-handle';
      handle.title = 'Drag to reorder';
      handle.innerHTML = '<svg viewBox="0 0 14 18" aria-hidden="true" focusable="false"><circle cx="3" cy="3" r="1.6"/><circle cx="11" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="11" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="11" cy="15" r="1.6"/></svg>';

      const num = document.createElement('label');
      num.className = 'move-num';
      num.htmlFor = `move-name-${index}`;
      num.textContent = String(index + 1).padStart(2, '0');

      const input = document.createElement('input');
      input.type = 'text';
      input.id = `move-name-${index}`;
      input.className = 'move-name-input';
      input.maxLength = MAX_NAME_LENGTH;
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('aria-label', `Move ${index + 1} name`);
      input.value = name;

      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'icon-btn move-up';
      up.title = 'Move up';
      up.setAttribute('aria-label', `Move ${index + 1} up`);
      up.textContent = '▲';
      up.disabled = index === 0;

      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'icon-btn move-down';
      down.title = 'Move down';
      down.setAttribute('aria-label', `Move ${index + 1} down`);
      down.textContent = '▼';
      down.disabled = index === draft.length - 1;

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-btn remove-btn';
      remove.title = 'Remove move';
      remove.setAttribute('aria-label', `Remove move ${index + 1}`);
      remove.textContent = '✕';
      remove.disabled = draft.length <= 3;

      const actions = document.createElement('div');
      actions.className = 'row-actions';
      actions.appendChild(up);
      actions.appendChild(down);
      actions.appendChild(remove);

      row.appendChild(handle);
      row.appendChild(num);
      row.appendChild(input);
      row.appendChild(actions);
      movesListEl.appendChild(row);
    });
    updateSettingsState();
  }

  function updateSettingsState() {
    const inputs = Array.from(movesListEl.querySelectorAll('.move-name-input'));
    const n = draft.length;
    const trimmed = draft.map((s) => s.trim());

    const seen = new Set();
    const dups = new Set();
    for (const name of trimmed) {
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) dups.add(key);
      else seen.add(key);
    }

    inputs.forEach((inp, i) => {
      const name = trimmed[i];
      const bad = !name || dups.has(name.toLowerCase()) || name.length > MAX_NAME_LENGTH;
      inp.classList.toggle('invalid', bad);
      inp.setAttribute('aria-invalid', bad ? 'true' : 'false');
    });

    const even = n % 2 === 0;
    const hasEmpty = trimmed.some((s) => !s);
    const hasLong = trimmed.some((s) => s.length > MAX_NAME_LENGTH);
    const hasDup = dups.size > 0;

    let cls = 'settings-status ok';
    let msg;
    if (n < 3) {
      cls = 'settings-status err';
      msg = 'At least 3 moves are required.';
    } else if (even) {
      cls = 'settings-status warn';
      msg = `${n} moves. The number of moves must be odd. Add one more move or remove one.`;
    } else if (hasEmpty) {
      cls = 'settings-status err';
      msg = 'Every move needs a name.';
    } else if (hasLong) {
      cls = 'settings-status err';
      msg = `Move names can be at most ${MAX_NAME_LENGTH} characters.`;
    } else if (hasDup) {
      cls = 'settings-status err';
      msg = 'Move names must be unique (ignoring upper/lower case).';
    } else {
      msg = `${n} moves. Odd count, ready to play.`;
    }

    settingsStatusEl.className = cls;
    settingsStatusEl.textContent = msg;
    saveSettingsBtn.disabled = !(n >= 3 && !even && !hasEmpty && !hasLong && !hasDup);
    addMoveBtn.disabled = n >= MAX_MOVES;
    updateRulesPreview(n, trimmed, even);
  }

  function updateRulesPreview(n, names, even) {
    rulesPreviewEl.innerHTML = '';
    if (even || n < 3) {
      const warn = document.createElement('div');
      warn.className = 'rule-warn';
      warn.textContent = 'The number of moves must be odd (at least 3) to define the rules.';
      rulesPreviewEl.appendChild(warn);
      return;
    }
    const half = (n - 1) / 2;
    for (let i = 0; i < n; i++) {
      const label = names[i] || `Move ${i + 1}`;
      const beaten = [];
      for (let k = 1; k <= half; k++) {
        const j = (i - k + n) % n;
        beaten.push(names[j] || `Move ${j + 1}`);
      }
      const line = document.createElement('div');
      line.className = 'rule-line';
      const strong = document.createElement('strong');
      strong.textContent = label;
      line.appendChild(strong);
      line.appendChild(document.createTextNode(' beats ' + beaten.join(', ')));
      rulesPreviewEl.appendChild(line);
    }
  }

  function addMove() {
    readDraftInputs();
    if (draft.length >= MAX_MOVES) return;
    draft.push(randomNiceName(draft));
    renderDraft();
    movesListEl.scrollTop = movesListEl.scrollHeight;
    const inputs = movesListEl.querySelectorAll('.move-name-input');
    const last = inputs[inputs.length - 1];
    if (last) {
      last.focus();
      last.select();
    }
  }

  function resetDraft() {
    draft = [...DEFAULT_MOVES];
    renderDraft();
  }

  function saveSettings() {
    readDraftInputs();
    const cleaned = draft.map((s) => s.trim());
    const lower = cleaned.map((s) => s.toLowerCase());
    const valid =
      cleaned.length >= 3 &&
      cleaned.length % 2 === 1 &&
      cleaned.every((s) => s.length > 0 && s.length <= MAX_NAME_LENGTH) &&
      new Set(lower).size === lower.length;
    if (!valid) {
      updateSettingsState();
      return;
    }
    moves = cleaned;
    chatLogEl.innerHTML = '';
    settingsDialog.close();
    clearError();
    renderMoveButtons();
    startRound();
  }

  // Reorder draft by drag and drop.
  function clearDropMarks() {
    for (const row of movesListEl.querySelectorAll('.move-row')) {
      row.classList.remove('drop-before', 'drop-after');
    }
  }

  function cleanupDrag() {
    if (dragRow) dragRow.classList.remove('dragging');
    clearDropMarks();
    dragRow = null;
    dropTarget = null;
  }

  function rowAtY(y) {
    const rows = Array.from(movesListEl.querySelectorAll('.move-row'));
    let best = null;
    let bestDist = Infinity;
    for (const row of rows) {
      const r = row.getBoundingClientRect();
      if (y >= r.top && y <= r.bottom) return row;
      const dist = y < r.top ? r.top - y : y - r.bottom;
      if (dist < bestDist) {
        bestDist = dist;
        best = row;
      }
    }
    return best;
  }

  function moveDraft(from, to, before) {
    const [moved] = draft.splice(from, 1);
    const targetIndex = from < to ? to - 1 : to;
    const insertAt = before ? targetIndex : targetIndex + 1;
    draft.splice(Math.max(0, Math.min(draft.length, insertAt)), 0, moved);
  }

  movesListEl.addEventListener('input', (e) => {
    const input = e.target.closest('.move-name-input');
    if (!input) return;
    const row = input.closest('.move-row');
    draft[Number(row.dataset.index)] = input.value;
    updateSettingsState();
  });

  movesListEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const row = btn.closest('.move-row');
    if (!row) return;
    const index = Number(row.dataset.index);
    if (btn.classList.contains('move-up') && index > 0) {
      readDraftInputs();
      [draft[index - 1], draft[index]] = [draft[index], draft[index - 1]];
      renderDraft();
    } else if (btn.classList.contains('move-down') && index < draft.length - 1) {
      readDraftInputs();
      [draft[index + 1], draft[index]] = [draft[index], draft[index + 1]];
      renderDraft();
    } else if (btn.classList.contains('remove-btn') && draft.length > 3) {
      readDraftInputs();
      draft.splice(index, 1);
      renderDraft();
    }
  });

  movesListEl.addEventListener('mousedown', (e) => {
    const row = e.target.closest('.move-row');
    if (!row) return;
    row.draggable = !e.target.closest('input, button');
  });

  movesListEl.addEventListener('focusout', (e) => {
    if (!e.target.matches('input')) return;
    const row = e.target.closest('.move-row');
    if (row) row.draggable = true;
  });

  movesListEl.addEventListener('dragstart', (e) => {
    const row = e.target.closest('.move-row');
    if (!row || e.target.closest('input, button')) {
      e.preventDefault();
      return;
    }
    dragRow = row;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', row.dataset.index);
    setTimeout(() => {
      if (dragRow === row) row.classList.add('dragging');
    }, 0);
  });

  movesListEl.addEventListener('dragover', (e) => {
    if (!dragRow) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    clearDropMarks();
    const target = rowAtY(e.clientY);
    if (!target || target === dragRow) {
      dropTarget = null;
      return;
    }
    const rect = target.getBoundingClientRect();
    const before = e.clientY < rect.top + rect.height / 2;
    target.classList.add(before ? 'drop-before' : 'drop-after');
    dropTarget = { row: target, before };
  });

  movesListEl.addEventListener('drop', (e) => {
    if (!dragRow) return;
    e.preventDefault();
    if (dropTarget) {
      readDraftInputs();
      moveDraft(Number(dragRow.dataset.index), Number(dropTarget.row.dataset.index), dropTarget.before);
    }
    cleanupDrag();
    renderDraft();
  });

  movesListEl.addEventListener('dragend', () => {
    cleanupDrag();
  });

  // ---------- helper bot (optional part 2) ----------
  // Rule based: a few phrase patterns plus the current move list.

  const helperDialog = $('helperDialog');
  const chatLogEl = $('chatLog');
  const chatChipsEl = $('chatChips');
  const chatInput = $('chatInput');

  function moveBeats(aIdx, bIdx, n) {
    if (aIdx === bIdx) return false;
    const ahead = (aIdx - bIdx + n) % n;
    return ahead >= 1 && ahead <= (n - 1) / 2;
  }

  // Moves listed just before idx (idx beats these).
  function movesBeatenBy(idx, moveList) {
    const n = moveList.length;
    const half = (n - 1) / 2;
    const out = [];
    for (let k = 1; k <= half; k++) out.push((idx - k + n) % n);
    return out;
  }

  // Moves listed just after idx (these beat idx).
  function movesThatBeat(idx, moveList) {
    const n = moveList.length;
    const half = (n - 1) / 2;
    const out = [];
    for (let k = 1; k <= half; k++) out.push((idx + k) % n);
    return out;
  }

  function joinNames(items) {
    if (items.length <= 1) return items.join('');
    return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  function normalizeText(s) {
    return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function findMovesInQuestion(question, moveList) {
    const q = question.toLowerCase();
    const claimed = new Array(q.length).fill(false);
    const order = moveList
      .map((name, i) => ({ name: name.toLowerCase(), i }))
      .filter((x) => x.name.length > 0)
      .sort((a, b) => b.name.length - a.name.length);
    const found = [];
    const isWordChar = (ch) => /[a-z0-9]/.test(ch);

    for (const { name, i } of order) {
      let from = 0;
      while (from <= q.length - name.length) {
        const idx = q.indexOf(name, from);
        if (idx === -1) break;
        const end = idx + name.length;
        const beforeOk = idx === 0 || !isWordChar(q[idx - 1]) || !isWordChar(name[0]);
        const afterOk = end === q.length || !isWordChar(q[end]) || !isWordChar(name[name.length - 1]);
        let free = true;
        for (let k = idx; k < end; k++) {
          if (claimed[k]) {
            free = false;
            break;
          }
        }
        if (beforeOk && afterOk && free) {
          found.push({ index: idx, moveIndex: i });
          for (let k = idx; k < end; k++) claimed[k] = true;
          from = end;
        } else {
          from = idx + 1;
        }
      }
    }
    return found.sort((a, b) => a.index - b.index);
  }

  function strategyAnswer(n) {
    const half = (n - 1) / 2;
    const pct = (x) => String(Math.round(x * 1000) / 10);
    const winPct = pct(half / n);
    const drawPct = pct(1 / n);
    return `No move is better than the others: the computer picks uniformly at random. With ${n} moves every choice wins with probability ${half}/${n} (${winPct}%), loses with ${half}/${n} (${winPct}%) and draws with 1/${n} (${drawPct}%). The best possible strategy is to pick any move at random: a uniform mix is optimal, and it keeps you unpredictable against a human opponent too.`;
  }

  function fairnessAnswer() {
    return 'The computer plays fair by commit-reveal with HMAC-SHA256. Before you pick, it chooses its move and a random 32-byte key, and shows you HMAC-SHA256(key, move), a fingerprint it cannot change later without breaking the hash. After you pick, it reveals the move and the key; your browser recomputes HMAC-SHA256(key, move) and checks it equals the commitment you saw. Matching hashes prove the move was fixed before your choice.';
  }

  function rulesAnswer(moveList) {
    const n = moveList.length;
    const half = (n - 1) / 2;
    const lines = [];
    lines.push(`Current moves (${n}, in order): ${moveList.join(' → ')}.`);
    lines.push(`Each move beats the ${half} move${half === 1 ? '' : 's'} just before it in the list (wrapping around).`);
    if (n <= 7) {
      for (let i = 0; i < n; i++) {
        const beaten = movesBeatenBy(i, moveList).map((j) => moveList[j]);
        lines.push(`• ${moveList[i]} beats ${joinNames(beaten)}.`);
      }
    } else {
      lines.push(`Example: ${moveList[1]} beats ${moveList[0]}; ${moveList[0]} beats ${moveList[n - 1]} and ${moveList[n - half]}.`);
    }
    return lines.join('\n');
  }

  function describeMove(idx, moveList) {
    const beats = movesBeatenBy(idx, moveList).map((j) => moveList[j]);
    const beatenBy = movesThatBeat(idx, moveList).map((j) => moveList[j]);
    return `${moveList[idx]} beats ${joinNames(beats)} and loses to ${joinNames(beatenBy)}.`;
  }

  function whatBeatsAnswer(idx, moveList) {
    const winners = movesThatBeat(idx, moveList).map((j) => moveList[j]);
    const name = moveList[idx];
    return winners.length === 1
      ? `${winners[0]} beats ${name}.`
      : `These moves beat ${name}: ${joinNames(winners)}.`;
  }

  function whatMoveBeatsAnswer(idx, moveList) {
    const beaten = movesBeatenBy(idx, moveList).map((j) => moveList[j]);
    const name = moveList[idx];
    return beaten.length === 1
      ? `${name} beats ${beaten[0]}.`
      : `${name} beats: ${joinNames(beaten)}.`;
  }

  function compareMoves(aIdx, bIdx, moveList, yesNo) {
    const a = moveList[aIdx];
    const b = moveList[bIdx];
    if (aIdx === bIdx) return `It's a draw: both moves are ${a}.`;
    if (moveBeats(aIdx, bIdx, moveList.length)) {
      return yesNo ? `Yes. ${a} beats ${b}.` : `${a} beats ${b}.`;
    }
    return yesNo ? `No. ${b} beats ${a}.` : `${b} beats ${a}.`;
  }

  function answerQuestion(question, moveList) {
    const raw = question.trim();
    const n = moveList.length;
    const rawLower = raw.toLowerCase();
    const text = normalizeText(raw);
    const mentions = findMovesInQuestion(raw, moveList);
    const uniqueIdx = [...new Set(mentions.map((m) => m.moveIndex))];
    const examples = `Try: "What beats ${moveList[0]}?", "Does ${moveList[1] ?? moveList[0]} beat ${moveList[0]}?", "What does ${moveList[0]} beat?" or "What is the best possible strategy?"`;
    const helpAnswer = () => `I can answer questions about the current ${n} moves and the rules. ${examples}`;

    if (!text) return helpAnswer();

    const beatMatch = rawLower.match(/\b(beats?|defeats?|wins? against|counters?)\b/);
    const auxBeforeBeat = beatMatch && /\b(does|do|can|will|would|did)\b/.test(rawLower.slice(0, beatMatch.index));

    if (uniqueIdx.length >= 2) {
      const objectPattern = beatMatch && !auxBeforeBeat && mentions[0].index > beatMatch.index;
      if (objectPattern) return uniqueIdx.map((idx) => whatBeatsAnswer(idx, moveList)).join('\n');
      const hasRelationWord = /\b(beat|beats|win|wins|lose|loses|defeat|defeats|stronger|better|weaker|worse|counter|counters|vs|versus|against|or)\b/.test(text);
      if (beatMatch || hasRelationWord) {
        const a = mentions[0].moveIndex;
        const b = mentions[1].moveIndex;
        const yesNo = /^(does|do|is|can|will|would|did)\b/.test(text) || /\bdoes\b/.test(text);
        return compareMoves(a, b, moveList, yesNo);
      }
      return uniqueIdx.map((idx) => describeMove(idx, moveList)).join('\n');
    }

    if (uniqueIdx.length === 1) {
      const idx = uniqueIdx[0];
      const name = moveList[idx];
      const nameLower = name.toLowerCase();
      const firstPos = rawLower.indexOf(nameLower);
      const occurrences = rawLower.split(nameLower).length - 1;
      const subjectPattern = beatMatch && firstPos !== -1 && firstPos < beatMatch.index;

      if (subjectPattern) {
        if (occurrences >= 2 && /\b(does|do|is|can)\b/.test(text)) return compareMoves(idx, idx, moveList, true);
        return whatMoveBeatsAnswer(idx, moveList);
      }

      const loseMatch = rawLower.match(/\b(loses? to|weak to|beaten by)\b/);
      if (loseMatch) {
        // "Rock loses to what?" -> what beats Rock; "What loses to Rock?" -> what Rock beats.
        if (firstPos !== -1 && firstPos < loseMatch.index) return whatBeatsAnswer(idx, moveList);
        return whatMoveBeatsAnswer(idx, moveList);
      }

      if (beatMatch || /\b(beat|win|wins|defeat|stronger|better|counter|against|over|pick|play|choose|move)\b/.test(text)) {
        return whatBeatsAnswer(idx, moveList);
      }
      return describeMove(idx, moveList);
    }

    if (/\b(strategy|strategies|optimal|best|guarantee|chance|chances|odds|probability|expected|winning|how to win|how do i win|how can i win|should i (play|pick|choose)|can i win|is there a way to win)\b/.test(text)) {
      return strategyAnswer(n);
    }
    if (/\b(fair|hmac|cheat|cheating|verify|verification|commitment|hash|rigged|trust|honest|proof|prove)\b/.test(text)) {
      return fairnessAnswer();
    }
    if (/\b(moves?|rules?|order|list|available|options|how does (the game|it|this game) work|what can i (play|pick|choose))\b/.test(text)) {
      return rulesAnswer(moveList);
    }
    if (/^(hi|hello|hey|yo|hiya)\b/.test(text)) return `Hello! ${helpAnswer()}`;
    if (/^(thanks|thank you|thx|ty)\b/.test(text)) return 'You’re welcome. Ask another question any time.';
    if (/\b(help|what can you|who are you|what do you do|examples?)\b/.test(text)) return helpAnswer();
    return `I'm not sure I understood that. ${helpAnswer()}`;
  }

  function addChatMessage(role, text) {
    const row = document.createElement('div');
    row.className = 'chat-msg ' + role;
    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    bubble.textContent = text;
    row.appendChild(bubble);
    chatLogEl.appendChild(row);
    chatLogEl.scrollTop = chatLogEl.scrollHeight;
  }

  function askHelper(question) {
    const q = question.trim();
    if (!q) return;
    addChatMessage('user', q);
    addChatMessage('bot', answerQuestion(q, moves));
    chatInput.value = '';
    chatInput.focus();
  }

  function renderChatChips() {
    chatChipsEl.innerHTML = '';
    const m0 = moves[0];
    const m1 = moves[1] ?? moves[0];
    const chips = [
      `What beats ${m0}?`,
      `Does ${m1} beat ${m0}?`,
      `What does ${m0} beat?`,
      'What is the best possible strategy?',
      'Show rules',
    ];
    for (const text of chips) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chat-chip';
      btn.textContent = text;
      btn.addEventListener('click', () => askHelper(text));
      chatChipsEl.appendChild(btn);
    }
  }

  function openHelper() {
    renderChatChips();
    chatInput.placeholder = `e.g. What beats ${moves[0]}?`;
    if (!chatLogEl.childElementCount) {
      addChatMessage(
        'bot',
        `Hello. I'm the referee. I answer questions about the moves in play and the rules. Try "What beats ${moves[0]}?", "Does ${moves[1] ?? moves[0]} beat ${moves[0]}?" or "What is the best possible strategy?".`
      );
    }
    if (!helperDialog.open) helperDialog.showModal();
    chatInput.focus();
  }

  // ---------- event wiring ----------

  $('settingsBtn').addEventListener('click', openSettings);
  $('settingsCloseBtn').addEventListener('click', () => settingsDialog.close());
  $('cancelSettingsBtn').addEventListener('click', () => settingsDialog.close());
  saveSettingsBtn.addEventListener('click', saveSettings);
  addMoveBtn.addEventListener('click', addMove);
  resetMovesBtn.addEventListener('click', resetDraft);

  settingsDialog.addEventListener('click', (e) => {
    if (e.target === settingsDialog) settingsDialog.close();
  });

  $('helpBtn').addEventListener('click', () => {
    if (!helpDialog.open) helpDialog.showModal();
  });
  $('helpCloseBtn').addEventListener('click', () => helpDialog.close());
  $('helpOkBtn').addEventListener('click', () => helpDialog.close());
  helpDialog.addEventListener('click', (e) => {
    if (e.target === helpDialog) helpDialog.close();
  });

  $('helperBtn').addEventListener('click', openHelper);
  $('helperCloseBtn').addEventListener('click', () => helperDialog.close());
  helperDialog.addEventListener('click', (e) => {
    if (e.target === helperDialog) helperDialog.close();
  });
  $('chatAskBtn').addEventListener('click', () => askHelper(chatInput.value));
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      askHelper(chatInput.value);
    }
  });

  playAgainBtn.addEventListener('click', () => {
    clearError();
    startRound();
  });

  copyCommitmentBtn.addEventListener('click', async () => {
    const text = commitmentText.textContent;
    if (!text || text === '…') return;
    try {
      await navigator.clipboard.writeText(text);
      copyCommitmentBtn.textContent = 'Copied';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyCommitmentBtn.textContent = 'Copy hash';
      }, 1500);
    } catch (err) {
      showError('Could not copy to clipboard: ' + err.message);
    }
  });

  // ---------- init ----------

  renderMoveButtons();
  startRound();
})();
