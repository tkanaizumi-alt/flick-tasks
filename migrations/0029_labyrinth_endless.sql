-- 時の迷宮を「どこまで登れるか」に。最高記録 (突破した階) をプレイヤーに持つ (プロフィールに出す)
ALTER TABLE players ADD COLUMN lab_best INTEGER NOT NULL DEFAULT 0;
-- これまでの記録 (3 階建てのときの到達階) を入れておく
UPDATE players SET lab_best = (
  SELECT MAX(CASE r.status WHEN 'cleared' THEN 3 WHEN 'chest' THEN r.floor WHEN 'choose' THEN r.floor ELSE r.floor - 1 END)
  FROM labyrinth_runs r WHERE r.user_id = players.user_id
) WHERE EXISTS (SELECT 1 FROM labyrinth_runs r WHERE r.user_id = players.user_id);
