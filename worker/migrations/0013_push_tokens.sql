-- 푸시 알림을 받을 기기. 토큰은 구글(FCM)이 기기마다 내주는 주소이고, 알림을 끄거나 로그아웃하면 지운다.
CREATE TABLE push_tokens (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT 'android',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_push_tokens_user ON push_tokens(user_id);
