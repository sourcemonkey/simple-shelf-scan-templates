-- テスト用 DB を開発用と同時に用意する。MySQL の docker-entrypoint は
-- データディレクトリが空のときにのみ実行するため、変更後は `docker compose down -v` で作り直す。
CREATE DATABASE IF NOT EXISTS shelf_scan_test
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

-- MYSQL_USER で作られる app ユーザーは開発用 DB の権限しか持たないため付与する。
-- 並列テスト用の shelf_scan_test-N も含める（`_` はワイルドカードなので `\_`）。
GRANT ALL PRIVILEGES ON `shelf\_scan\_test%`.* TO 'app'@'%';
FLUSH PRIVILEGES;
