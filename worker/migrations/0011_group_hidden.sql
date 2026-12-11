-- 그룹 숨기기. 숨긴 그룹은 내 화면(홈·지도·기록·먹자·추천, 기록할 때의 그룹 선택)에 나오지 않는다.
-- 사람마다 다르게 정하므로 구성원 행에 둔다. 그룹과 기록은 그대로 남고 다른 구성원에게는 영향이 없다.
ALTER TABLE group_members ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
