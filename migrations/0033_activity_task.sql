-- 最近の動きから、そのタスクだけを開けるようにする
ALTER TABLE activity ADD COLUMN task_id TEXT;
-- これまでの分は件名から埋める (同じ人・同じ件名で、その動きより前に登録されたいちばん新しいタスク)
UPDATE activity SET task_id = (
  SELECT t.id FROM tasks t
   WHERE t.user_id = activity.user_id AND t.title = activity.text AND t.created_at <= activity.created_at + 60000
   ORDER BY t.created_at DESC LIMIT 1
) WHERE kind IN ('todo', 'doing', 'done') AND task_id IS NULL;
-- 状況フラグ: 「件名（⚑ …）」
UPDATE activity SET task_id = (
  SELECT t.id FROM tasks t
   WHERE t.user_id = activity.user_id AND substr(activity.text, 1, length(t.title) + 1) = t.title || '（' AND t.created_at <= activity.created_at + 60000
   ORDER BY t.created_at DESC LIMIT 1
) WHERE kind = 'flag' AND task_id IS NULL;
-- 依頼: 「件名 → 相手」(タスクは相手のもの)
UPDATE activity SET task_id = (
  SELECT t.id FROM tasks t
   WHERE t.requested_by = activity.user_id AND substr(activity.text, 1, length(t.title) + 3) = t.title || ' → ' AND t.created_at <= activity.created_at + 60000
   ORDER BY t.created_at DESC LIMIT 1
) WHERE kind = 'request' AND task_id IS NULL;
