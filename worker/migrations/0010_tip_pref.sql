-- 그룹별 추천 설정(받기/안 받기, 평일·주말 시간). 사람마다 다르게 정하므로 구성원 행에 둔다.
-- JSON 글자열이고, NULL 은 아직 정하지 않음(기본값: 매일 하루 종일).
ALTER TABLE group_members ADD COLUMN tip_pref TEXT;
