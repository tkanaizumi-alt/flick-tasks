-- 今日の振り返り: 進行中にした時刻 (その日に「進んだ」タスクを出すため)
ALTER TABLE tasks ADD COLUMN doing_at INTEGER;
-- これまでの分は「最近の動き」の記録 (進行中にしたタスクの件名と時刻) から埋める
UPDATE tasks SET doing_at = (
  SELECT MAX(a.created_at) FROM activity a WHERE a.user_id = tasks.user_id AND a.kind = 'doing' AND a.text = tasks.title
) WHERE status IN ('doing', 'done');
CREATE INDEX IF NOT EXISTS idx_tasks_doing ON tasks(user_id, doing_at);
CREATE INDEX IF NOT EXISTS idx_tasks_created ON tasks(user_id, created_at);
