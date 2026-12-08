-- 그룹을 보여 주는 순서. 사람마다 다르게 정할 수 있어 구성원 행에 둔다.
-- NULL(아직 순서를 정하지 않은 그룹, 새로 만들거나 들어온 그룹)은 맨 뒤에 가입한 순서로 나온다.
ALTER TABLE group_members ADD COLUMN sort_order INTEGER;
