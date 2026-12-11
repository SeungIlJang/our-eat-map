-- Apple 로그인: 계정을 삭제할 때 Apple 쪽 연결을 끊는 데 쓰는 refresh token.
-- provider='apple' 인 줄에만 값이 있다. Apple 키(APPLE_PRIVATE_KEY 등)를 넣지 않았으면 비어 있다.
ALTER TABLE auth_identities ADD COLUMN refresh_token TEXT;
