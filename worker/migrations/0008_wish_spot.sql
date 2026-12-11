-- 먹자 목록(담에먹자·시즌먹자)에 지도 위치(선택). 장소를 검색해서 고른 것만 좌표가 있고, 지도에 다른 색 핀으로 나온다.
ALTER TABLE wishes ADD COLUMN lat REAL;
ALTER TABLE wishes ADD COLUMN lng REAL;
