# 새 Supabase 프로젝트 초기 설정

기존 12반 데이터 이관은 하지 않는다. 아래 절차는 새 프로젝트를 대상으로 한다.

기존 `global` 테이블을 모두 삭제하고 재구축할 때는 [번호순 실행 안내](../supabase/README.md)에 따라 `supabase/0_*.sql`부터 `9_*.sql`까지 실행한다. 기존 0~5번 실행 환경에는 6~9번을, 6번까지 실행한 환경에는 7~9번을, 7번까지 실행한 환경에는 8~9번을, 8번까지 실행한 환경에는 9번만 추가 실행한다. 이 경로와 아래 마이그레이션 경로 중 하나만 사용한다.

이미 테이블이 생성되어 있지만 함수가 없는 환경은 첫 마이그레이션을 적용한 상태와 다르다. 첫 파일에는 테이블뿐 아니라 인증 프로필 함수·트리거·RLS·권한 설정도 포함되어 있으므로, 테이블이 있다는 이유만으로 건너뛰거나 전체를 재실행하지 않는다. 먼저 `supabase/inspect-existing-schema.sql`을 SQL Editor에서 실행해 구조를 확인하고, 결과에 맞는 보완 SQL을 적용한 후 최초 관리자를 생성한다. 점검 SQL은 데이터를 변경하지 않는다.

## 1. DB와 API

1. Supabase SQL Editor에서 `supabase/migrations`의 SQL 파일을 파일명 오름차순으로 실행한다. 이미 적용한 파일은 재실행하지 않는다. CLI를 사용하는 환경에서는 같은 파일을 `supabase db push`로 적용할 수 있다.
2. API 설정의 **Exposed schemas**에 `global`을 추가한다. 애플리케이션 테이블은 `public`에 만들지 않는다.
3. Realtime을 사용할 때 `supabase_realtime` publication에 `global.seat_allocations`, `global.seat_bid_histories`, `global.song_records`, `global.song_chats`를 등록한다. 테이블 추가 여부는 Dashboard에서 확인한 뒤 설정한다. publication 등록 자체가 접근 권한을 부여하지는 않으며 RLS가 별도로 적용된다.

적용 순서는 다음과 같다. 새 프로젝트에는 여덟 파일을 모두 적용한다. 이미 적용한 파일은 건너뛴다.

1. `20261221173000_create_global_schema.sql`
2. `20261222090000_enforce_archived_class_read_only.sql`
3. `20261222100000_seat_bidding.sql`
4. `20261222110000_seat_management.sql`
5. `20261222150000_admin_scope_and_roles.sql`
6. `20261222170000_allow_common_dashboard_links.sql`
7. `20261223090000_mattermost_seat_notifications.sql`
8. `20261223100000_dashboard_link_order.sql`

링크 드래그 순서 변경에는 9번 SQL을 적용한다. 기존 0~8번 적용 환경은 `supabase/9_dashboard_link_order.sql`만 추가 실행한다. 초기화는 필요 없다.

좌석 입찰·도박·회차 생성·세부 자리 변경 RPC는 마이그레이션에 포함되어 있다. 업무 시간은 주말을 포함한 매일 KST 09~18시이며, 도박은 현재 앱의 20% +2,500원 / 80% -500원 규칙을 DB에서 결정한다. 노래 UI는 아직 전환 중이다. Mattermost 알림은 8번 SQL과 반별 서버 웹훅 설정으로 연결한다. docs/Mattermost 알림 설정.md를 참고한다.

## 2. 환경 변수

`.env.example`을 참고해 로컬 `.env.local` 또는 배포 환경 변수에 설정한다.

| 변수 | 용도 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | 프로젝트 URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 브라우저·SSR 일반 요청용 키 |
| `SUPABASE_SERVICE_ROLE_KEY` | 서버의 Auth 관리자 작업과 초기 관리자 생성 |
| `INITIAL_USER_PASSWORD` | 일괄 등록·비밀번호 초기화용 공개 초기값 `ssafy123` |
| `GOOGLE_YOUTUBE_API_KEY` | 노래 검색용 서버 API 키 |
| `MATTERMOST_CLASS_WEBHOOKS` | 반 DB ID별 Incoming Webhook URL JSON 맵, 서버 전용 |
| `APP_URL` | 좌석 알림 링크용 서비스 주소 |

서비스 롤 키와 비밀번호에는 `NEXT_PUBLIC_` 접두사를 붙이지 않는다. 키·비밀번호를 저장소에 커밋하지 않는다.

## 3. 최초 최고 관리자

Node.js 20.12 이상에서 실행한다. `.env.local`에 다음 두 값을 임시로 추가한다.

```dotenv
BOOTSTRAP_ADMIN_USERNAME=관리자로 사용할 이름
BOOTSTRAP_ADMIN_PASSWORD=8자 이상의 별도 비밀번호
```

프로젝트 루트에서 실행한다.

```powershell
node scripts/bootstrap-admin.mjs
```

스크립트는 활성 `super_admin`이 없는지 확인한 뒤 Auth 계정과 `global.users` 프로필을 연결한다. `class_id = NULL`, `role = 'super_admin'`으로 생성하며, 프로필 생성에 실패하면 생성한 Auth 계정을 정리한다. 실행은 한 번에 한 명만 진행한다. 기존 활성 최고 관리자가 있으면 중단한다.

생성 후 임시 `BOOTSTRAP_ADMIN_*` 값을 삭제하고 웹에서 이름과 설정한 비밀번호로 로그인한다. 계정의 가상 이메일은 로그인용 내부 식별자이며 메일 수신 용도가 아니다. 두 번째 최고 관리자 등록은 현재 관리 UI가 지원하지 않으므로 별도 관리자 계정 등록 절차가 필요하다.

## 4. 검증

- 최고 관리자로 로그인해 반을 만들고 해당 반에 학생을 일괄 등록한다.
- 교사 계정은 최고 관리자가 해당 반에서 `role = 'teacher'`로 지정한다. 활성 교사는 반당 한 명으로 제한된다.
- 서로 다른 반의 계정으로 로그인해 사용자·링크·셔플 목록이 분리되는지 확인한다.
- 교사는 담당 반 학생의 상태·학생 역할·비밀번호만 관리할 수 있어야 한다. 다른 반이나 교사 계정 관리 요청은 거부되어야 한다.
- 반을 아카이빙한 뒤 기존 데이터를 조회할 수 있고 사용자·링크·좌석·노래·채팅 변경이 거부되는지 확인한다. DB 트리거는 서비스 롤을 포함한 직접 쓰기에도 적용된다.
- 마지막 활성 최고 관리자 강등·비활성화·삭제가 거부되는지 확인한다.

`supabase/tests/access-control.sql`은 테스트용 새 DB에서 실행하는 회귀 검증이다. 전체를 하나의 연결에서 실행하며, 마지막 `ROLLBACK`으로 테스트 데이터를 제거한다. 운영 DB에서 검증하지 않는다.

실제 Supabase 프로젝트 적용·로그인·Realtime·동시 요청 검증은 별도로 수행해야 한다.

로컬에서 PostgreSQL 회귀 검증을 실행하려면 별도 임시 폴더에 `@electric-sql/pglite`를 설치하고, `PGLITE_MODULE_PATH`에 해당 패키지의 `dist/index.js` 절대 경로를 지정한 뒤 `node scripts/test-db.mjs`를 실행한다. 애플리케이션 의존성은 변경하지 않는다. 이 검증은 Supabase Auth 플랫폼 부분만 최소 대체하며 실제 Auth·PostgREST·Realtime 연동 검증을 대신하지 않는다.

Node.js 22.18 이상에서는 `node --test scripts/seat-time.test.mjs`로 브라우저 시간 계산의 타임존 독립성도 검증할 수 있다.
