Shrnutí a poznámky pro nasazení
Struktura:

index.html - UI (4 obrazovky: intro, hra, výsledek, leaderboard)
style.css - moderní responzivní design, 2 barevné půlky (oranžová vs fialová)
game.js - herní logika + sync s localStorage frontou
sw.js + manifest.json - PWA (cache-first pro app shell, network-only pro API)
api_save.php - uložení s moderací + prepared statements
api_leaderboard.php - TOP 10 ASC podle času
init.sql - SQL pro vytvoření tabulky
Klíčové mechaniky:

Synchro-tolerance 500 ms (game.js:221) - mezi stiskem hráčů
Offline fronta (game.js:80-93) - localStorage.syncQueue_synchro-link-2026
Auto-sync na online event (game.js:57-60) - fronta se při obnovení připojení sama odešle
Detekce špatných písmen (game.js:266-269) - timeout i pro případ, že druhý hráč nestiskne
Moderace (api_save.php:64-82) - délka 30 znaků (mb-safe) + filtr 10 slov
⚠️ Než nahraješ na server:

Spusť init.sql v Admineru
Ověř, že kitlab_db.php definuje buď $pdo, nebo konstanty DB_HOST, DB_USER, DB_PASS, DB_NAME - PHP soubory umí oboje
Doplň číslo skupiny do URL (/zs2526/04/)
PWA vyžaduje HTTPS - na ete89e.pef.czu.cz by to mělo jet nativně
