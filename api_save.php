<?php
/* === API: Uložení výsledku do leaderboardu ===
   - Přijímá JSON POST: gameId, players, timeMs
   - Moderuje jméno (délka + filtr nevhodných slov)
   - Ukládá pomocí Prepared Statements
*/

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

// Pomocná funkce pro JSON odpověď
function respond($status, $message = '', $extra = []) {
    echo json_encode(array_merge(
        ['status' => $status, 'message' => $message],
        $extra
    ));
    exit;
}

// Pouze POST
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    respond('error', 'Pouze POST metoda je povolena.');
}

// Načtení JSON body
$raw = file_get_contents('php://input');
$data = json_decode($raw, true);

if (!is_array($data)) {
    http_response_code(400);
    respond('error', 'Neplatný JSON.');
}

// Validace povinných polí
$gameId  = isset($data['gameId'])  ? trim($data['gameId'])  : '';
$players = isset($data['players']) ? trim($data['players']) : '';
$timeMs  = isset($data['timeMs'])  ? (int)$data['timeMs']   : 0;

if ($gameId === '' || $players === '' || $timeMs <= 0) {
    http_response_code(400);
    respond('error', 'Chybí nebo jsou neplatná povinná pole.');
}

// Kontrola identifikátoru hry (whitelist)
$allowedGameIds = ['synchro-link-2026', 'synchro-link-2026-reversed'];
if (!in_array($gameId, $allowedGameIds, true)) {
    http_response_code(400);
    respond('error', 'Neznámý gameId.');
}

// Rozumný limit času (sanity check: 1s - 1h)
if ($timeMs < 1000 || $timeMs > 3600000) {
    http_response_code(400);
    respond('error', 'Čas mimo rozsah.');
}

// === MODERACE JMEN ===

// Oříznutí na 30 znaků (multibyte-safe pro české znaky)
if (mb_strlen($players, 'UTF-8') > 30) {
    $players = mb_substr($players, 0, 30, 'UTF-8');
}

// Jednoduchý filtr nevhodných slov (ukázka - v ostrém provozu by se doplnila diakritika/variace)
$bannedWords = [
    'kokot', 'debil', 'piča', 'kurva', 'vole',
    'idiot', 'blbec', 'hovno', 'čurák', 'zmrd'
];

foreach ($bannedWords as $bad) {
    // Nahrazení case-insensitive hvězdičkami stejné délky
    $replacement = str_repeat('*', mb_strlen($bad, 'UTF-8'));
    $players = mb_eregi_replace(preg_quote($bad), $replacement, $players);
}

// Pojistka - kdyby mb_eregi_replace selhal (vrací false při chybě)
if ($players === false || $players === null) {
    $players = 'Anonym';
}

// Prevence prázdného jména po filtrování
if (trim($players) === '' || trim($players, '*') === '') {
    $players = 'Anonym';
}

// === PŘIPOJENÍ K DB ===
require_once __DIR__ . '/kitlab_db.php';

// Předpokládáme, že kitlab_db.php definuje buď $pdo, nebo konstanty DB_HOST/DB_USER/DB_PASS/DB_NAME
// Pokusíme se najít existující PDO; pokud ne, vytvoříme ho z konstant.
if (!isset($pdo) || !($pdo instanceof PDO)) {
    try {
        $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
        ]);
    } catch (PDOException $e) {
        http_response_code(500);
        respond('error', 'Nelze se připojit k databázi.');
    }
}

// === ULOŽENÍ ZÁZNAMU ===
try {
    $sql = "INSERT INTO leaderboard_synchro (game_id, players, time_ms, created_at)
            VALUES (:game_id, :players, :time_ms, NOW())";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        ':game_id' => $gameId,
        ':players' => $players,
        ':time_ms' => $timeMs
    ]);

    respond('success', 'Výsledek uložen.', [
        'id' => (int)$pdo->lastInsertId(),
        'players' => $players // může být upraveno filtrem
    ]);
} catch (PDOException $e) {
    http_response_code(500);
    respond('error', 'Chyba při ukládání.');
}
