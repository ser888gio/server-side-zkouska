/* === SYNCHRO-LINK - Herní logika + offline/online sync === */

const GAME_ID = 'synchro-link-2026';
const TOTAL_PACKETS = 10;
const SYNC_TOLERANCE_MS = 500; // Okno pro synchronní stisk
const QUEUE_KEY = 'syncQueue_' + GAME_ID;

// Endpointy (relativní cesty fungují i pod /zs2526/[skupina]/)
const API_SAVE = 'api_save.php';
const API_LEADERBOARD = 'api_leaderboard.php';

// === STAV HRY ===
const state = {
    players: '',
    packets: 0,
    startTime: 0,
    timerInterval: null,
    letter1: '',
    letter2: '',
    press1: null, // timestamp stisku hráče 1
    press2: null, // timestamp stisku hráče 2
    gameActive: false
};

// === DOM ===
const $ = (id) => document.getElementById(id);
const screens = {
    intro: $('screen-intro'),
    game: $('screen-game'),
    result: $('screen-result'),
    leaderboard: $('screen-leaderboard')
};

function showScreen(name) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[name].classList.add('active');
}

// === REGISTRACE SERVICE WORKERU (PWA) ===
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(() => console.log('[PWA] Service Worker zaregistrován'))
            .catch(err => console.warn('[PWA] Registrace SW selhala:', err));
    });
}

// === INDIKÁTOR PŘIPOJENÍ ===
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
    syncQueue(); // Obnovení připojení -> pokusit se odeslat frontu
});
window.addEventListener('offline', updateConnectionStatus);

// === LOCALSTORAGE FRONTA ===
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

// Odeslat jednu položku na server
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
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    if (data.status !== 'success') throw new Error(data.message || 'Server error');
    return data;
}

// Synchronizace celé fronty
async function syncQueue() {
    if (!navigator.onLine) return;

    const queue = getQueue();
    if (queue.length === 0) return;

    const remaining = [];
    for (const entry of queue) {
        try {
            await sendScore(entry);
            console.log('[SYNC] Úspěšně odesláno:', entry);
        } catch (err) {
            console.warn('[SYNC] Chyba při odesílání, ponechávám ve frontě:', err);
            remaining.push(entry); // Při chybě ponecháme ve frontě
        }
    }
    setQueue(remaining);
}

// Uložit skóre - primárně do localStorage, pak pokus o odeslání
async function saveScore(players, timeMs) {
    const entry = {
        players,
        timeMs,
        timestamp: Date.now()
    };

    // 1) Vždy nejdřív do localStorage (pojistka proti ztrátě)
    addToQueue(entry);

    // 2) Pokud jsme online, pokus o okamžité odeslání
    if (navigator.onLine) {
        try {
            await sendScore(entry);
            // 3) Úspěch -> odstranit z fronty
            const queue = getQueue().filter(e => e.timestamp !== entry.timestamp);
            setQueue(queue);
            return { synced: true };
        } catch (err) {
            console.warn('[SAVE] Odeslání selhalo, zůstává ve frontě:', err);
            return { synced: false, reason: 'server-error' };
        }
    }
    return { synced: false, reason: 'offline' };
}

// === HERNÍ LOGIKA ===

function randomLetter() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return chars[Math.floor(Math.random() * chars.length)];
}

function generateNewPair() {
    // Zajistíme, aby obě písmena byla různá (jinak by jeden hráč zmáčkl oboje)
    let l1 = randomLetter();
    let l2 = randomLetter();
    while (l2 === l1) l2 = randomLetter();

    state.letter1 = l1;
    state.letter2 = l2;
    state.press1 = null;
    state.press2 = null;

    $('letter-1').textContent = l1;
    $('letter-2').textContent = l2;

    // Reset vizuálního stavu
    document.querySelectorAll('.player-side').forEach(el => {
        el.classList.remove('pressed', 'success', 'error');
    });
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

    document.querySelectorAll('.player-side').forEach(el => {
        el.classList.remove('pressed');
        el.classList.add('success');
    });
    $('link-line')?.classList.add('success');
    showMessage(`📦 Paket ${state.packets}/${TOTAL_PACKETS} odeslán!`, 'success');

    if (state.packets >= TOTAL_PACKETS) {
        endGame();
    } else {
        setTimeout(generateNewPair, 500);
    }
}

function handleError(reason) {
    document.querySelectorAll('.player-side').forEach(el => {
        el.classList.remove('pressed');
        el.classList.add('error');
    });
    showMessage('❌ Spojení spadlo - ' + reason, 'error');
    setTimeout(generateNewPair, 700);
}

// Vyhodnocení po stisku - spustí se, jakmile oba hráči stisknou
function evaluatePresses() {
    if (state.press1 === null || state.press2 === null) return;

    const diff = Math.abs(state.press1 - state.press2);
    if (diff <= SYNC_TOLERANCE_MS) {
        handleSuccess();
    } else {
        handleError(`rozdíl ${diff} ms (max ${SYNC_TOLERANCE_MS} ms)`);
    }
}

// Zpracování stisku klávesy
function handleKeyPress(e) {
    if (!state.gameActive) return;

    const key = e.key.toUpperCase();
    const now = Date.now();

    // Hráč 1 - kontrola správnosti
    if (key === state.letter1 && state.press1 === null) {
        state.press1 = now;
        document.querySelector('.player-left').classList.add('pressed');
        evaluatePresses();
        // Timeout pro případ, že druhý hráč nestiskne včas
        setTimeout(() => {
            if (state.press1 !== null && state.press2 === null) {
                handleError('druhý hráč nestiskl včas');
            }
        }, SYNC_TOLERANCE_MS + 50);
        return;
    }

    // Hráč 2 - kontrola správnosti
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

    // Špatné písmeno - jakékoli písmeno A-Z, které není očekávané
    if (/^[A-Z]$/.test(key) && key !== state.letter1 && key !== state.letter2) {
        handleError('špatné písmeno: ' + key);
    }
}

// Start hry
function startGame() {
    state.packets = 0;
    state.startTime = Date.now();
    state.gameActive = true;

    updatePackets();
    generateNewPair();

    state.timerInterval = setInterval(updateTimer, 50);

    showScreen('game');
}

// Konec hry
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
            ? '📴 Offline - výsledek odešleme po obnově připojení'
            : '⏳ Server nedostupný - výsledek ve frontě';
        syncStatus.className = 'sync-status queued';
    }
}

// === LEADERBOARD ===
async function loadLeaderboard() {
    const container = $('leaderboard-content');
    container.innerHTML = '<p class="loading">Načítám...</p>';

    if (!navigator.onLine) {
        container.innerHTML = '<p class="empty">📴 Offline - žebříček vyžaduje připojení.</p>';
        return;
    }

    try {
        const response = await fetch(API_LEADERBOARD + '?gameId=' + encodeURIComponent(GAME_ID));
        if (!response.ok) throw new Error('HTTP ' + response.status);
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
    const body = rows.map((r, i) => `
        <div class="lb-row">
            <span class="lb-rank">${i + 1}.</span>
            <span>${escapeHtml(r.players)}</span>
            <span class="lb-time">${(r.time_ms / 1000).toFixed(2)} s</span>
        </div>
    `).join('');

    container.innerHTML = header + body;
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// === EVENT LISTENERS ===

$('form-names').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = $('input-players').value.trim();
    if (val.length === 0) return;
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

// === INICIALIZACE ===
updateConnectionStatus();
// Pokud je fronta neprázdná a jsme online, hned se pokusíme zesynchronizovat
if (navigator.onLine) syncQueue();
