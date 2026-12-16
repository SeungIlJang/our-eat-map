-- 시즌 알림을 푸시로 받을 기기인지(설정의 "시즌 알림"이 켜져 있는 기기만 1).
ALTER TABLE push_tokens ADD COLUMN season INTEGER NOT NULL DEFAULT 0;
