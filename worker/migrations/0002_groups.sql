-- 그룹. 모든 기록은 그룹 하나에 속한다. "혼자 쓰는 것"도 구성원이 한 명인 그룹이고,
-- 사람을 초대하면 그대로 공유 그룹이 된다. 앱의 "전체" 보기는 내가 속한 모든 그룹의 기록을 합친 것이다.
CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,   -- 초대 링크·코드. 다시 만들면 예전 코드는 못 쓴다.
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX idx_group_members_user ON group_members(user_id);

ALTER TABLE eats ADD COLUMN group_id TEXT REFERENCES groups(id) ON DELETE CASCADE;

-- 이미 있는 사용자마다 그룹을 하나 만들고, 지금까지의 기록을 그 그룹으로 옮긴다.
INSERT INTO groups(id, name, invite_code, created_by)
  SELECT 'u' || id || '-' || lower(hex(randomblob(8))), '내 먹지도', upper(hex(randomblob(4))), id FROM users;
INSERT INTO group_members(group_id, user_id) SELECT id, created_by FROM groups;
UPDATE eats SET group_id = (SELECT g.id FROM groups g WHERE g.created_by = eats.user_id);

CREATE INDEX idx_eats_group ON eats(group_id, eaten_at);
