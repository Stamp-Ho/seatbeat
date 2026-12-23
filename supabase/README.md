# Supabase 초기화 및 재구축

Supabase SQL Editor에서 아래 파일 내용을 **0 → 9 순서로 하나씩** 실행한다. 각 파일의 성공을 확인한 후 다음 파일로 넘어간다. `migrations` 디렉토리의 SQL을 추가로 실행하지 않는다. 1~4번과 6~9번은 해당 마이그레이션을 순서대로 실행할 수 있도록 복사한 파일이다.

이미 0~5번을 실행했다면 **6번과 7번을 추가 실행**한다. 6번까지 실행했다면 **7번만 추가 실행**한다. 이 변경 때문에 초기화할 필요는 없다.

Mattermost 선점 알림을 사용하려면 이후 **8번을 추가 실행**한다. 이미 0~7번을 적용했다면 8번만 실행한다. 반별 서버 설정은 [Mattermost 알림 설정](../docs/Mattermost%20알림%20설정.md)을 참고한다.

| 순서 | 파일 | 작업 |
| --- | --- | --- |
| 0 | [0_reset_global.sql](0_reset_global.sql) | `global`의 테이블·데이터와 사용자 정의 함수/프로시저 삭제 |
| 1 | [1_create_global_schema.sql](1_create_global_schema.sql) | 테이블·제약·인증 프로필 함수·RLS·권한 생성 |
| 2 | [2_enforce_archived_class_read_only.sql](2_enforce_archived_class_read_only.sql) | 누락된 사용자 갱신 시각 컬럼 및 아카이브 쓰기 차단 추가 |
| 3 | [3_seat_bidding.sql](3_seat_bidding.sql) | KST 시간 계산·입찰·도박 함수 생성 |
| 4 | [4_seat_management.sql](4_seat_management.sql) | 조 편성 검증·회차 생성/삭제·세부 자리 변경 함수 생성 |
| 5 | [5_enable_realtime.sql](5_enable_realtime.sql) | Realtime publication 등록 및 API 스키마 캐시 새로고침 |
| 6 | [6_admin_scope_and_roles.sql](6_admin_scope_and_roles.sql) | type 컬럼 제거, 하위 Role 관리, 교사 Role 부여 제한, 반별 링크 등록 정책 |
| 7 | [7_allow_common_dashboard_links.sql](7_allow_common_dashboard_links.sql) | 최고 관리자의 전체 반 공통 링크/공지 등록 허용 |
| 8 | [8_mattermost_seat_notifications.sql](8_mattermost_seat_notifications.sql) | 좌석 선점 상실 조원 스냅샷과 Mattermost 알림 기록 |
| 9 | [9_dashboard_link_order.sql](9_dashboard_link_order.sql) | 공통/반별 링크 순서의 권한 검증 및 일괄 저장 RPC |

**0번은 데이터가 영구 삭제되는 초기화 SQL이다.** `global` 스키마 자체와 `public`, `auth.users`는 유지한다. 테이블에 딸린 제약·인덱스·트리거·정책은 함께 삭제되며, `CASCADE` 때문에 삭제 대상에 의존하는 다른 객체도 삭제될 수 있다. 확장 모듈 소유 객체는 직접 삭제하지 않는다.

각 파일은 트랜잭션으로 실행된다. 실패한 파일은 원인을 수정한 뒤 해당 파일부터 다시 실행한다. 이미 성공한 1~4번과 6번은 다시 실행하지 않는다. 전체를 처음부터 재구축하려면 다시 0번부터 실행한다.

기존 0~8번 적용 환경에서 링크 드래그 순서 변경을 사용하려면 **9번만 추가 실행**한다. 기존 데이터는 유지한다. 교사는 본인 반, 관리자는 공통/활성 반 목록을 변경할 수 있으며 아카이브 반은 변경할 수 없다.

## SQL 실행 후

1. Supabase API 설정의 **Exposed schemas**에 `global`이 포함되어 있는지 확인한다. 5번의 캐시 새로고침은 스키마 노출 설정을 대신하지 않는다.
2. 프로젝트 환경 변수를 설정한다. [상세 초기 설정](../docs/Supabase%20초기%20설정.md)을 참고한다.
3. 로컬 `.env.local`에 `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD`(8자 이상)를 임시로 설정하고 프로젝트 루트에서 실행한다.

   ```powershell
   node scripts/bootstrap-admin.mjs
   ```

4. 생성 후 임시 `BOOTSTRAP_ADMIN_*` 값을 삭제하고 이름과 비밀번호로 로그인한다.

0번은 Supabase Auth 계정을 삭제하지 않는다. 같은 이름의 Auth 계정이 이미 남아 있으면 관리자 생성 시 이메일 중복 오류가 날 수 있다. 이 경우 Auth 대시보드에서 해당 계정을 확인하고 정리하거나 새로운 관리자 이름을 사용한다.

관리자 계정이 없는 초기 상태는 정상이다. 관리자 생성은 SQL 재구축과 별도 단계이며 스크립트가 Auth 계정과 `global.users` 프로필을 함께 만든다.

## 관리 화면 권한

- `role`만 사용한다. `super_admin`·`teacher`는 교사, `class_admin`·`song_admin`·`user`는 학생으로 구분한다. `member_type` 컬럼과 선택 UI는 6번에서 제거된다.
- 권한 순서는 `super_admin > teacher > class_admin = song_admin > user`이다. 기존 대상 Role과 변경할 Role 모두 요청자보다 낮아야 한다. 교사 Role 부여는 최고 관리자만 가능하다.
- 최고 관리자는 `/admin` 최상단의 기수/반 탭을 선택한다. ‘전체’에서 추가한 링크/공지는 모든 반에 공통으로 표시한다. 특정 반을 선택하면 카드에 해당 기수/반을 표시하고 그 반에만 추가한다. 회원 등록은 활성 반 선택이 필요하다. 회원 표의 기수/반 열은 항상 표시한다.
- 다른 관리자는 프로필의 `class_id`로 본인 반이 자동 선택된다. 이름에 붙은 숫자로 권한이나 반 소속을 추론하지 않는다. 아카이브된 반은 조회만 가능하다.
- 6번은 기존 사용자·링크·좌석 데이터를 삭제하지 않는다. `current_profile` 반환 구조 변경에 따른 RLS 정책 재설치와 자리 그룹 검증 함수 갱신도 같은 트랜잭션에서 처리한다.
