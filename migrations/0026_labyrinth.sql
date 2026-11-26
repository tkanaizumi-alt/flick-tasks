-- 時の迷宮: 1 日 1 回の 3 連戦。1 人 1 日 1 行。
-- 体力・回復薬はその階の始めの値を持ち、バトルは seed と行動の列から計算し直す (ターン制バトルと同じ)
CREATE TABLE IF NOT EXISTS labyrinth_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,              -- 挑戦した日 (JST の YYYY-MM-DD)
  seed INTEGER NOT NULL,
  snapshot TEXT NOT NULL,         -- 始めたときのキャラの強さ
  stage INTEGER NOT NULL,         -- 始めたときのステージ (報酬・装備の強さに使う)
  tasks INTEGER NOT NULL,         -- 始めたときに今日完了していたタスクの数 (体力アップ)
  floor INTEGER NOT NULL DEFAULT 1,
  hp INTEGER NOT NULL,            -- この階の始めの体力
  potions INTEGER NOT NULL,       -- この階の始めの回復薬
  boons TEXT NOT NULL DEFAULT '', -- 取った強化カード (カンマ区切り)
  actions TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,           -- battle / choose / chest / cleared / lost
  gold INTEGER NOT NULL DEFAULT 0,
  reward TEXT,                    -- 踏破の宝箱で選んだもの (JSON)
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (user_id, day)
);
CREATE INDEX IF NOT EXISTS idx_labyrinth_day ON labyrinth_runs (day);
