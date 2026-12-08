-- ペットの名前 (プレイヤーごとに付け直せる。無ければもともとの名前)
CREATE TABLE IF NOT EXISTS pet_names (
  user_id TEXT NOT NULL,
  pet_id TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (user_id, pet_id)
);
