-- 카드사(은행) 내역 파일의 모양. 사용자가 자기 카드사 파일로 한 번 등록하면 모든 사용자의 선택 목록에 나온다.
-- 저장하는 것은 카드사 이름과 "어느 열이 날짜·가맹점·금액인지"(열 제목)뿐이다. 내역 자체는 서버로 오지 않는다.
-- 같은 카드사라도 파일 모양이 여러 가지일 수 있어 한 카드사에 여러 줄이 있을 수 있다. 없는 열은 빈 글자('')로 둔다.
CREATE TABLE card_formats (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  date_header TEXT NOT NULL,
  time_header TEXT NOT NULL DEFAULT '',
  merchant_header TEXT NOT NULL,
  amount_header TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (name, date_header, time_header, merchant_header, amount_header)
);
