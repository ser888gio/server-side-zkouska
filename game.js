const GAME_IDS = {
    normal: 'synchro-link-2026',
    reversed: 'synchro-link-2026-reversed'
};

const GAME_MODES = {
    normal: {
        key: 'normal',
        label: 'Classic',
        introDescription: 'Classic mod: levy hrac macka leve pismeno a pravy hrac prave.',
        banner: 'Classic mod: kazdy hrac macka sve vlastni pismeno.',
        resultLabel: 'Classic mod',
        leaderboardLabel: 'Classic mod',
        leftHint: 'Stiskni toto pismeno',
        rightHint: 'Stiskni toto pismeno'
    },
    reversed: {
        key: 'reversed',
        label: 'Reversed',
        introDescription: 'Reversed mod: kazdy hrac vidi pismeno pro spoluhrace, takze mu ho musi nahlas rict.',
        banner: 'Reversed mod: rekni sve pismeno spoluhraci, ale mačkej to jeho.',
        resultLabel: 'Reversed mod',
        leaderboardLabel: 'Reversed mod',
        leftHint: 'Rekni ho hraci vpravo',
        rightHint: 'Rekni ho hraci vlevo'
    }
};

const TOTAL_PACKETS = 10;
const SYNC_TOLERANCE_MS = 500;
const BASE_SCORE = 100;
const COMBO_BONUS_STEP = 25;
const ERROR_PENALTY = 60;
const QUEUE_KEY = 'syncQueue_synchro-link-2026';

const API_SAVE = 'api_save.php';
const API_LEADERBOARD = 'api_leaderboard.php';

const state = {
    players: '',
    mode: 'normal',
    leaderboardMode: 'normal',
    packets: 0,
    startTime: 0,
    timerInterval: null,
    letter1: '',
    letter2: '',
    press1: null,
    press2: null,
    gameActive: false,
    score: 0,
    streak: 0,
    bestStreak: 0
};

const $ = (id) => document.getElementById(id);
const screens = {
    intro: $('screen-intro'),
    game: $('screen-game'),
    result: $('screen-result'),
    leaderboard: $('screen-leaderboard')
};

function getModeConfig(mode = state.mode) {
    return GAME_MODES[mode] || GAME_MODES.normal;
}

function getGameIdForMode(mode) {
    return GAME_IDS[mode] || GAME_IDS.normal;
}

function getCurrentGameId() {
    return getGameIdForMode(state.mode);
}

function showScreen(name) {
    Object.values(screens).forEach((screen) => screen.classList.remove('active'));
    screens[name].classList.add('active');
}

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(() => console.log('[PWA] Service Worker zaregistrovan'))
            .catch((err) => console.warn('[PWA] Registrace SW selhala:', err));
    });
}

function updateModeUI() {
    const config = getModeConfig();

    $('mode-description').textContent = config.introDescription;
    $('mode-label').textContent = config.label;
    $('mode-banner').textContent = config.banner;
    $('result-mode-label').textContent = config.resultLabel;
    $('hint-1').textContent = config.leftHint;
    $('hint-2').textContent = config.rightHint;

    document.querySelectorAll('[data-mode-option]').forEach((option) => {
        option.classList.toggle('active', option.dataset.modeOption === state.mode);
    });

    document.querySelectorAll('input[name="game-mode"]').forEach((input) => {
        input.checked = input.value === state.mode;
    });
}

function updateLeaderboardModeUI() {
    const config = getModeConfig(state.leaderboardMode);
    $('leaderboard-mode-label').textContent = config.leaderboardLabel;
    $('btn-lb-classic').classList.toggle('active', state.leaderboardMode === 'normal');
    $('btn-lb-reversed').classList.toggle('active', state.leaderboardMode === 'reversed');
}

function setMode(mode) {
    if (!GAME_MODES[mode]) {
        return;
    }

    state.mode = mode;
    updateModeUI();
    updateConnectionStatus();
}

function setLeaderboardMode(mode) {
    if (!GAME_MODES[mode]) {
        return;
    }

    state.leaderboardMode = mode;
    updateLeaderboardModeUI();
}

function updateConnectionStatus() {
    const el = $('connection-status');
    const text = $('status-text');
    const queueInfo = $('queue-info');

    if (navigator.onLine) {
        el.classList.remove('status-offline');
        el.classList.add('status-online');
        text.textContent = 'Online';
    } else {
        el.classList.remove('status-online');
        el.classList.add('status-offline');
        text.textContent = 'Offline';
    }

    const currentModeQueue = getQueue().filter((entry) => entry.gameId === getCurrentGameId());
    queueInfo.textContent = currentModeQueue.length > 0 ? `(${currentModeQueue.length} ve fronte)` : '';
}

window.addEventListener('online', () => {
    updateConnectionStatus();
    syncQueue();
});

window.addEventListener('offline', updateConnectionStatus);

function getQueue() {
    try {
        return JSON.parse(localStorage.getItem(QUEUE_KEY)) || [];
    } catch {
        return [];
    }
}

function setQueue(queue) {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    updateConnectionStatus();
}

function addToQueue(entry) {
    const queue = getQueue();
    queue.push(entry);
    setQueue(queue);
}

async function sendScore(entry) {
    const response = await fetch(API_SAVE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            gameId: entry.gameId,
            players: entry.players,
            timeMs: entry.timeMs
        })
    });

    if (!response.ok) {
        throw new Error('HTTP ' + response.status);
    }

    const data = await response.json();
    if (data.status !== 'success') {
        throw new Error(data.message || 'Server error');
    }

    return data;
}

async function syncQueue() {
    if (!navigator.onLine) {
        return;
    }

    const queue = getQueue();
    if (queue.length === 0) {
        return;
    }

    const remaining = [];
    for (const entry of queue) {
        try {
            await sendScore(entry);
            console.log('[SYNC] Uspesne odeslano:', entry);
        } catch (err) {
            console.warn('[SYNC] Chyba pri odesilani, ponechavam ve fronte:', err);
            remaining.push(entry);
        }
    }

    setQueue(remaining);
}

async function saveScore(players, timeMs) {
    const entry = {
        gameId: getCurrentGameId(),
        players,
        timeMs,
        timestamp: Date.now()
    };

    addToQueue(entry);

    if (navigator.onLine) {
        try {
            await sendScore(entry);
            const queue = getQueue().filter((item) => item.timestamp !== entry.timestamp);
            setQueue(queue);
            return { synced: true };
        } catch (err) {
            console.warn('[SAVE] Odesilani selhalo, zustava ve fronte:', err);
            return { synced: false, reason: 'server-error' };
        }
    }

    return { synced: false, reason: 'offline' };
}

function randomLetter() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return chars[Math.floor(Math.random() * chars.length)];
}

function resetVisualState() {
    document.querySelectorAll('.player-side').forEach((el) => {
        el.classList.remove('pressed', 'success', 'error');
    });
    $('link-line')?.classList.remove('success', 'error');
}

function generateNewPair() {
    let leftLetter = randomLetter();
    let rightLetter = randomLetter();

    while (rightLetter === leftLetter) {
        rightLetter = randomLetter();
    }

    state.letter1 = leftLetter;
    state.letter2 = rightLetter;
    state.press1 = null;
    state.press2 = null;

    $('letter-1').textContent = leftLetter;
    $('letter-2').textContent = rightLetter;

    resetVisualState();
}

function getExpectedKeys() {
    if (state.mode === 'reversed') {
        return { left: state.letter2, right: state.letter1 };
    }

    return { left: state.letter1, right: state.letter2 };
}

function updatePackets() {
    $('packets').textContent = `${state.packets} / ${TOTAL_PACKETS}`;
}

function updateScoreUI() {
    $('score').textContent = `${state.score} b`;
    $('streak').textContent = `x${state.streak}`;
}

function updateTimer() {
    const elapsed = (Date.now() - state.startTime) / 1000;
    $('timer').textContent = elapsed.toFixed(2) + ' s';
}

function showMessage(text, type) {
    const el = $('game-message');
    el.textContent = text;
    el.className = 'game-message ' + (type || '');

    setTimeout(() => {
        if (el.textContent === text) {
            el.textContent = '';
            el.className = 'game-message';
        }
    }, 1200);
}

function addScore(points) {
    state.score += points;
    updateScoreUI();
}

function handleSuccess() {
    state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);

    const comboBonus = Math.max(0, state.streak - 1) * COMBO_BONUS_STEP;
    const awardedScore = BASE_SCORE + comboBonus;

    addScore(awardedScore);
    state.packets++;
    updatePackets();

    document.querySelectorAll('.player-side').forEach((el) => {
        el.classList.remove('pressed');
        el.classList.add('success');
    });

    $('link-line')?.classList.remove('error');
    $('link-line')?.classList.add('success');

    const comboText = comboBonus > 0 ? ` Combo +${comboBonus} b!` : '';
    showMessage(`Paket ${state.packets}/${TOTAL_PACKETS} odeslan! +${awardedScore} b.${comboText}`, 'success');

    if (state.packets >= TOTAL_PACKETS) {
        endGame();
    } else {
        setTimeout(generateNewPair, 500);
    }
}

function handleError(reason) {
    state.streak = 0;
    addScore(-ERROR_PENALTY);

    document.querySelectorAll('.player-side').forEach((el) => {
        el.classList.remove('pressed');
        el.classList.add('error');
    });

    $('link-line')?.classList.remove('success');
    $('link-line')?.classList.add('error');
    showMessage(`Spojeni spadlo - ${reason}. -${ERROR_PENALTY} b`, 'error');
    setTimeout(generateNewPair, 700);
}

function evaluatePresses() {
    if (state.press1 === null || state.press2 === null) {
        return;
    }

    const diff = Math.abs(state.press1 - state.press2);
    if (diff <= SYNC_TOLERANCE_MS) {
        handleSuccess();
    } else {
        handleError(`rozdil ${diff} ms (max ${SYNC_TOLERANCE_MS} ms)`);
    }
}

function handleKeyPress(e) {
    if (!state.gameActive) {
        return;
    }

    const key = e.key.toUpperCase();
    const now = Date.now();
    const expected = getExpectedKeys();

    if (key === expected.left && state.press1 === null) {
        state.press1 = now;
        document.querySelector('.player-left').classList.add('pressed');
        evaluatePresses();

        setTimeout(() => {
            if (state.press1 !== null && state.press2 === null) {
                handleError('druhy hrac nestiskl vcas');
            }
        }, SYNC_TOLERANCE_MS + 50);
        return;
    }

    if (key === expected.right && state.press2 === null) {
        state.press2 = now;
        document.querySelector('.player-right').classList.add('pressed');
        evaluatePresses();

        setTimeout(() => {
            if (state.press2 !== null && state.press1 === null) {
                handleError('prvni hrac nestiskl vcas');
            }
        }, SYNC_TOLERANCE_MS + 50);
        return;
    }

    if (/^[A-Z]$/.test(key) && key !== expected.left && key !== expected.right) {
        handleError('spatne pismeno: ' + key);
    }
}

function startGame() {
    state.packets = 0;
    state.startTime = Date.now();
    state.gameActive = true;
    state.score = 0;
    state.streak = 0;
    state.bestStreak = 0;

    updateModeUI();
    updatePackets();
    updateScoreUI();
    updateTimer();
    generateNewPair();
    state.timerInterval = setInterval(updateTimer, 50);
    showScreen('game');
}

async function endGame() {
    state.gameActive = false;
    clearInterval(state.timerInterval);

    const finalTimeMs = Date.now() - state.startTime;
    const finalTimeSec = (finalTimeMs / 1000).toFixed(2);

    $('result-time-value').textContent = finalTimeSec + ' s';
    $('result-mode-label').textContent = getModeConfig().resultLabel;
    $('result-score-value').textContent = `${state.score} b`;
    $('result-best-streak').textContent = `x${state.bestStreak}`;

    const syncStatus = $('result-sync-status');
    syncStatus.textContent = 'Ukladam vysledek...';
    syncStatus.className = 'sync-status';

    showScreen('result');

    const result = await saveScore(state.players, finalTimeMs);
    if (result.synced) {
        syncStatus.textContent = 'Vysledek odeslan na server';
        syncStatus.className = 'sync-status synced';
    } else {
        syncStatus.textContent = result.reason === 'offline'
            ? 'Offline - vysledek odesleme po obnoveni pripojeni'
            : 'Server nedostupny - vysledek zustal ve fronte';
        syncStatus.className = 'sync-status queued';
    }
}

async function loadLeaderboard(mode = state.leaderboardMode) {
    setLeaderboardMode(mode);

    const container = $('leaderboard-content');
    container.innerHTML = '<p class="loading">Nacitam...</p>';

    if (!navigator.onLine) {
        container.innerHTML = '<p class="empty">Offline - zebricek vyzaduje pripojeni.</p>';
        return;
    }

    try {
        const gameId = getGameIdForMode(state.leaderboardMode);
        const response = await fetch(API_LEADERBOARD + '?gameId=' + encodeURIComponent(gameId));
        if (!response.ok) {
            throw new Error('HTTP ' + response.status);
        }

        const data = await response.json();
        if (data.status !== 'success' || !Array.isArray(data.leaderboard)) {
            throw new Error('Neplatna odpoved serveru');
        }

        renderLeaderboard(data.leaderboard);
    } catch (err) {
        console.error('[LB] Chyba:', err);
        container.innerHTML = '<p class="empty">Nepodarilo se nacist zebricek.</p>';
    }
}

function renderLeaderboard(rows) {
    const container = $('leaderboard-content');
    if (rows.length === 0) {
        container.innerHTML = '<p class="empty">Zatim zadne vysledky. Budte prvni!</p>';
        return;
    }

    const header = `
        <div class="lb-row lb-header">
            <span>#</span>
            <span>Hraci</span>
            <span class="lb-time">Cas</span>
        </div>
    `;

    const body = rows.map((row, index) => `
        <div class="lb-row">
            <span class="lb-rank">${index + 1}.</span>
            <span>${escapeHtml(row.players)}</span>
            <span class="lb-time">${(row.time_ms / 1000).toFixed(2)} s</span>
        </div>
    `).join('');

    container.innerHTML = header + body;
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

$('form-names').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = $('input-players').value.trim();
    if (val.length === 0) {
        return;
    }

    state.players = val;
    startGame();
});

document.querySelectorAll('input[name="game-mode"]').forEach((input) => {
    input.addEventListener('change', () => setMode(input.value));
});

$('btn-show-leaderboard').addEventListener('click', () => {
    showScreen('leaderboard');
    loadLeaderboard(state.mode);
});

$('btn-lb-classic').addEventListener('click', () => loadLeaderboard('normal'));
$('btn-lb-reversed').addEventListener('click', () => loadLeaderboard('reversed'));

$('btn-back-intro').addEventListener('click', () => showScreen('intro'));

$('btn-play-again').addEventListener('click', () => {
    $('input-players').value = state.players;
    showScreen('intro');
});

$('btn-to-leaderboard').addEventListener('click', () => {
    showScreen('leaderboard');
    loadLeaderboard(state.mode);
});

document.addEventListener('keydown', handleKeyPress);

setMode('normal');
setLeaderboardMode('normal');
updateConnectionStatus();
updateScoreUI();
if (navigator.onLine) {
    syncQueue();
}
