-- 時の迷宮のコンボの発見 (一度発動させたコンボは名前と効果が見えるようになる)
CREATE TABLE IF NOT EXISTS lab_combos (
  user_id TEXT NOT NULL,
  combo_id TEXT NOT NULL,
  found_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, combo_id)
);
