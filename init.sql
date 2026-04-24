-- === SYNCHRO-LINK - Inicializace tabulky leaderboardu ===
-- Spustit v Admineru / phpMyAdmineru nad databází, kterou používá kitlab_db.php

CREATE TABLE IF NOT EXISTS `leaderboard_synchro` (
    `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `game_id`    VARCHAR(50)  NOT NULL,
    `players`    VARCHAR(30)  NOT NULL,
    `time_ms`    INT UNSIGNED NOT NULL,
    `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    INDEX `idx_game_time` (`game_id`, `time_ms` ASC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_czech_ci;
