-- 먹자 목록. 그룹에 속한다(구성원이면 누구나 올리고 고치고 지운다).
--   later  = 담에먹자: "다음에 이거 먹자" 하고 말만 하고 잊는 것을 적어 둔다.
--   season = 시즌먹자: "이때는 이거 꼭 먹어야 해". 먹는 달(months)이 있고 해마다 돌아온다.
-- 장소는 적는 사람이 쓴 글자 그대로 둔다(지도 장소와 연결하지 않는다).
CREATE TABLE wishes (
  id TEXT PRIMARY KEY,                -- 기기에서 만든 UUID
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,  -- 올린 사람. 탈퇴해도 그룹의 목록은 남는다.
  kind TEXT NOT NULL CHECK (kind IN ('later', 'season')),
  title TEXT NOT NULL,                -- 먹을 것
  place_name TEXT,                    -- 어디서(선택)
  memo TEXT,
  months TEXT,                        -- season 만: 먹는 달. 예 '11,12,1,2'
  done_at TEXT,                       -- 먹은 날. later 는 먹으면 끝, season 은 그 철에 먹었다는 표시
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT
);
CREATE INDEX idx_wishes_group ON wishes(group_id, kind);
