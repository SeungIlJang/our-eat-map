-- 가게 메뉴(메뉴판 사진에서 읽은 것). 장소는 모든 사용자가 함께 쓰므로 메뉴도 함께 쓴다.
-- 기록에 적은 메뉴(eat_menus)와는 따로 둔다: 이쪽은 "그 가게에서 고를 수 있는 메뉴" 목록이다.
CREATE TABLE place_menus (
  place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (place_id, name)
);

-- 사진 읽기(AI) 사용 횟수. 사용자별 · 날짜(UTC)별로 한 줄씩 쌓고, 하루 한도를 넘으면 더 읽지 않는다.
-- Workers AI 무료 한도가 UTC 자정에 초기화되므로 날짜도 UTC 로 센다.
CREATE TABLE ai_usage (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
