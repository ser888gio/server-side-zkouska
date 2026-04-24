<?php
/* === API: Načtení TOP 10 leaderboardu ===
   - GET parametr: gameId
   - Vrací JSON s nejlepšími 10 výsledky (ASC podle time_ms)
*/

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET');

function respond($status, $message = '', $extra = []) {
    echo json_encode(array_merge(
        ['status' => $status, 'message' => $message],
        $extra
    ));
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    respond('error', 'Pouze GET metoda je povolena.');
}

$gameId = isset($_GET['gameId']) ? trim($_GET['gameId']) : '';
if ($gameId === '') {
    http_response_code(400);
    respond('error', 'Chybí parametr gameId.');
}

// Whitelist pro hru
$allowedGameIds = ['synchro-link-2026', 'synchro-link-2026-reversed'];
if (!in_array($gameId, $allowedGameIds, true)) {
    http_response_code(400);
    respond('error', 'Neznámý gameId.');
}

// === PŘIPOJENÍ K DB ===
require_once __DIR__ . '/kitlab_db.php';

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

// === NAČTENÍ TOP 10 ===
try {
    $sql = "SELECT id, players, time_ms, created_at
            FROM leaderboard_synchro
            WHERE game_id = :game_id
            ORDER BY time_ms ASC
            LIMIT 10";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([':game_id' => $gameId]);
    $rows = $stmt->fetchAll();

    // Přetypování na int - JS pak snadno dělí
    foreach ($rows as &$r) {
        $r['id'] = (int)$r['id'];
        $r['time_ms'] = (int)$r['time_ms'];
    }
    unset($r);

    respond('success', '', ['leaderboard' => $rows]);
} catch (PDOException $e) {
    http_response_code(500);
    respond('error', 'Chyba při načítání žebříčku.');
}
