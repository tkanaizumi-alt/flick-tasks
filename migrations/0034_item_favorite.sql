-- 装備のお気に入り。お気に入りは合成の素材にしない・売れない
ALTER TABLE items ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
