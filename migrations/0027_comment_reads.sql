-- コメントの既読: タスクの持ち主が、自分のタスクについたコメントをどこまで読んだか。
-- 持ち主以外のコメントで、読んだ時刻より新しいものが「新着」になる
CREATE TABLE IF NOT EXISTS comment_reads (
  user_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  read_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, task_id)
);
-- これまでのコメントは読んだことにする (入れたとたんに全部「新着」にならないように)
INSERT OR IGNORE INTO comment_reads (user_id, task_id, read_at)
  SELECT t.user_id, t.id, CAST(strftime('%s', 'now') AS INTEGER) * 1000 FROM tasks t WHERE EXISTS (SELECT 1 FROM comments c WHERE c.task_id = t.id);
