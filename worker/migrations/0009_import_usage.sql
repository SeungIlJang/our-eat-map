-- 카드 기록 올리기의 하루 사용량(사용자별). 한 사람이 가게 검색을 너무 많이 써서 무료 한도를 다 쓰지 않게 막는다.
-- 남기는 것은 날짜(한국 시각)와 횟수뿐이고, 무엇을 찾았는지는 남기지 않는다. 지난 날의 줄은 다음에 쓸 때 지운다.
CREATE TABLE import_usage (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,                  -- YYYY-MM-DD (한국 시각)
  uploads INTEGER NOT NULL DEFAULT 0, -- 올린 횟수(가게 찾기를 시작한 횟수)
  queries INTEGER NOT NULL DEFAULT 0, -- 찾은 가게 이름 수
  PRIMARY KEY (user_id, day)
);
