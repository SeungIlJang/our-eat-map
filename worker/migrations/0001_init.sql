-- 사용자·소셜 로그인 (house-item 과 같은 구조. 비밀번호 로그인은 없다)
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE,
  name TEXT NOT NULL,
  avatar_url TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE auth_identities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider, provider_user_id)
);
CREATE INDEX idx_auth_identities_user ON auth_identities(user_id);
CREATE TABLE oauth_states (
  state TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  return_to TEXT
);

-- 장소.
-- source=public : 공공데이터(상가정보)에서 온 이름·주소·좌표. 저장해도 된다.
-- source=kakao  : 카카오 약관상 place id 와 place_url 만 저장할 수 있다.
--                 name 은 사용자가 확인한 이름, lat/lng 는 기록할 때의 기기 위치(없으면 NULL)다.
-- source=custom : 사용자가 지도에서 찍거나 이름만 적은 곳. 만든 사람(created_by)에게만 후보로 나온다.
CREATE TABLE places (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('public', 'kakao', 'custom')),
  public_id TEXT,
  kakao_place_id TEXT,
  place_url TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('restaurant', 'cafe', 'market', 'convenience', 'etc')),
  lat REAL,
  lng REAL,
  address TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX idx_places_public ON places(public_id) WHERE public_id IS NOT NULL;
CREATE UNIQUE INDEX idx_places_kakao ON places(kakao_place_id) WHERE kakao_place_id IS NOT NULL;
CREATE INDEX idx_places_creator ON places(created_by) WHERE source = 'custom';

-- 먹은 기록. id 는 기기에서 만든 UUID 라 같은 기록을 여러 번 보내도 한 건으로 남는다(오프라인 재전송).
CREATE TABLE eats (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  place_id TEXT NOT NULL REFERENCES places(id),
  eaten_at TEXT NOT NULL,           -- ISO 8601 (UTC)
  rating REAL,                      -- 0.5 ~ 5, 0.5 단위. 없으면 NULL
  memo TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'auto')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT                   -- 삭제는 표시만 한다(실행 취소·다른 기기 동기화)
);
CREATE INDEX idx_eats_user ON eats(user_id, eaten_at);
CREATE INDEX idx_eats_place ON eats(place_id);

CREATE TABLE eat_menus (
  eat_id TEXT NOT NULL REFERENCES eats(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  menu_name TEXT NOT NULL,
  PRIMARY KEY (eat_id, position)
);
