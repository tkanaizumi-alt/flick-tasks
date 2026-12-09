-- 宝箱の 100 連と UR の天井
-- ur_pity: 宝箱を開けた回数 (最後に宝箱で UR が出てから)。UR_PITY 回目は UR 確定
-- hundred_pulls: 100 連を回した回数 (実績用)
ALTER TABLE players ADD COLUMN ur_pity INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN hundred_pulls INTEGER NOT NULL DEFAULT 0;
