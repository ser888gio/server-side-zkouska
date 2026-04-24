const GAME_ID = 'synchro-link-2026';
const TOTAL_PACKETS = 10;
const SYNC_TOLERANCE_MS = 500;
const QUEUE_KEY = 'syncQueue_' + GAME_ID;

const API_SAVE = 'api_save.php';
const API_LEADERBOARD = 'api_leaderboard.php';

const state = {
    players: '',
    packets: 0,
    startTime: 0,
    timerInterval: null,
    letter1: '',
    letter2: '',
    press1: null,
    press2: null,
    gameActive: false
};

const $ = (id) => document.getElementById(id);
const screens = {
    intro: $('screen-intro'),
    game: $('screen-game'),
    result: $('screen-result'),
    leaderboard: $('screen-leaderboard')
};

function showScreen(name) {
    Object.values(screens).forEach((screen) => screen.classList.remove('active'));
    screens[name].classList.add('active');
}

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(() => console.log('[PWA] Service Worker zaregistrován'))
            .catch((err) => console.warn('[PWA] Registrace SW selhala:', err));
    });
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

    const queue = getQueue();
    queueInfo.textContent = queue.length > 0 ? `(${queue.length} ve frontě)` : '';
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
            gameId: GAME_ID,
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
            console.log('[SYNC] Úspěšně odesláno:', entry);
        } catch (err) {
            console.warn('[SYNC] Chyba při odesílání, ponechávám ve frontě:', err);
            remaining.push(entry);
        }
    }

    setQueue(remaining);
}

async function saveScore(players, timeMs) {
    const entry = {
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
            console.warn('[SAVE] Odesílání selhalo, zůstává ve frontě:', err);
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
    let l1 = randomLetter();
    let l2 = randomLetter();

    while (l2 === l1) {
        l2 = randomLetter();
    }

    state.letter1 = l1;
    state.letter2 = l2;
    state.press1 = null;
    state.press2 = null;

    $('letter-1').textContent = l1;
    $('letter-2').textContent = l2;

    resetVisualState();
}

function updatePackets() {
    $('packets').textContent = `${state.packets} / ${TOTAL_PACKETS}`;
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
    }, 1000);
}

function handleSuccess() {
    state.packets++;
    updatePackets();

    document.querySelectorAll('.player-side').forEach((el) => {
        el.classList.remove('pressed');
        el.classList.add('success');
    });

    $('link-line')?.classList.remove('error');
    $('link-line')?.classList.add('success');
    showMessage(`📦 Paket ${state.packets}/${TOTAL_PACKETS} odeslán!`, 'success');

    if (state.packets >= TOTAL_PACKETS) {
        endGame();
    } else {
        setTimeout(generateNewPair, 500);
    }
}

function handleError(reason) {
    document.querySelectorAll('.player-side').forEach((el) => {
        el.classList.remove('pressed');
        el.classList.add('error');
    });

    $('link-line')?.classList.remove('success');
    $('link-line')?.classList.add('error');
    showMessage('❌ Spojení spadlo - ' + reason, 'error');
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
        handleError(`rozdíl ${diff} ms (max ${SYNC_TOLERANCE_MS} ms)`);
    }
}

function handleKeyPress(e) {
    if (!state.gameActive) {
        return;
    }

    const key = e.key.toUpperCase();
    const now = Date.now();

    if (key === state.letter1 && state.press1 === null) {
        state.press1 = now;
        document.querySelector('.player-left').classList.add('pressed');
        evaluatePresses();

        setTimeout(() => {
            if (state.press1 !== null && state.press2 === null) {
                handleError('druhý hráč nestiskl včas');
            }
        }, SYNC_TOLERANCE_MS + 50);
        return;
    }

    if (key === state.letter2 && state.press2 === null) {
        state.press2 = now;
        document.querySelector('.player-right').classList.add('pressed');
        evaluatePresses();

        setTimeout(() => {
            if (state.press2 !== null && state.press1 === null) {
                handleError('první hráč nestiskl včas');
            }
        }, SYNC_TOLERANCE_MS + 50);
        return;
    }

    if (/^[A-Z]$/.test(key) && key !== state.letter1 && key !== state.letter2) {
        handleError('špatné písmeno: ' + key);
    }
}

function startGame() {
    state.packets = 0;
    state.startTime = Date.now();
    state.gameActive = true;

    updatePackets();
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

    const syncStatus = $('result-sync-status');
    syncStatus.textContent = 'Ukládám výsledek...';
    syncStatus.className = 'sync-status';

    showScreen('result');

    const result = await saveScore(state.players, finalTimeMs);
    if (result.synced) {
        syncStatus.textContent = '✅ Výsledek odeslán na server';
        syncStatus.className = 'sync-status synced';
    } else {
        syncStatus.textContent = result.reason === 'offline'
            ? '📴 Offline - výsledek odešleme po obnovení připojení'
            : '⏳ Server nedostupný - výsledek zůstal ve frontě';
        syncStatus.className = 'sync-status queued';
    }
}

async function loadLeaderboard() {
    const container = $('leaderboard-content');
    container.innerHTML = '<p class="loading">Načítám...</p>';

    if (!navigator.onLine) {
        container.innerHTML = '<p class="empty">📴 Offline - žebříček vyžaduje připojení.</p>';
        return;
    }

    try {
        const response = await fetch(API_LEADERBOARD + '?gameId=' + encodeURIComponent(GAME_ID));
        if (!response.ok) {
            throw new Error('HTTP ' + response.status);
        }

        const data = await response.json();
        if (data.status !== 'success' || !Array.isArray(data.leaderboard)) {
            throw new Error('Neplatná odpověď serveru');
        }

        renderLeaderboard(data.leaderboard);
    } catch (err) {
        console.error('[LB] Chyba:', err);
        container.innerHTML = '<p class="empty">❌ Nepodařilo se načíst žebříček.</p>';
    }
}

function renderLeaderboard(rows) {
    const container = $('leaderboard-content');
    if (rows.length === 0) {
        container.innerHTML = '<p class="empty">Zatím žádné výsledky. Buďte první!</p>';
        return;
    }

    const header = `
        <div class="lb-row lb-header">
            <span>#</span>
            <span>Hráči</span>
            <span class="lb-time">Čas</span>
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

$('btn-show-leaderboard').addEventListener('click', () => {
    showScreen('leaderboard');
    loadLeaderboard();
});

$('btn-back-intro').addEventListener('click', () => showScreen('intro'));

$('btn-play-again').addEventListener('click', () => {
    $('input-players').value = state.players;
    showScreen('intro');
});

$('btn-to-leaderboard').addEventListener('click', () => {
    showScreen('leaderboard');
    loadLeaderboard();
});

document.addEventListener('keydown', handleKeyPress);

updateConnectionStatus();
if (navigator.onLine) {
    syncQueue();
}
