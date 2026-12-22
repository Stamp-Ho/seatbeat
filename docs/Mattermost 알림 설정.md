# Mattermost 좌석 선점 알림

## 동작

다른 조가 선점한 좌석에 입찰이 성공하면 **기존 선점 조의 활성 조원**에게 `@사용자명`으로 알립니다. 비어 있는 좌석으로 이동하거나 도박·가격 강제 변경·세부 자리 교환을 하는 경우에는 알리지 않습니다. 메시지에는 기수/반, 좌석, 이전/새 조, 입찰자, 입찰가를 표시합니다.

입찰 변경·이력·알림 대상 스냅샷은 같은 DB 트랜잭션에서 저장됩니다. 따라서 입찰이 실패하면 알림 기록도 생기지 않고, 동시 입찰이나 나중의 사용자명 변경 때문에 수신 대상이 바뀌지 않습니다. 알림은 응답 후 전송되며 전송 실패로 성공한 입찰이 취소되지 않습니다.

## 1. SQL 적용

0~7번까지 적용한 DB에는 **`supabase/8_mattermost_seat_notifications.sql`만 추가 실행**합니다. 초기화할 필요가 없습니다. 새 환경은 0~8번을 차례로 실행합니다. 8번은 알림 기록 테이블·트리거와 입찰 함수의 알림 ID 반환을 추가합니다.

## 2. 회원별 사용자명 등록

1. 관리 화면의 회원 목록에서 **Mattermost** 열을 찾습니다.
2. 연필 버튼을 눌러 실제 Mattermost 사용자명을 입력합니다. 표시 이름이나 이메일·사용자 ID가 아니라 `@username`에 쓰는 이름입니다.
3. `@`를 붙여 입력해도 저장 시 제거하고 소문자로 정규화합니다. 3~22자, 영문자로 시작하고 영문 소문자·숫자·점·하이픈·밑줄을 사용합니다. 전체 채널 멘션으로 해석될 수 있는 이름은 등록하지 못합니다.
4. 저장하면 서버의 `global.users.mattermost_username`에 반영됩니다. 빈 값으로 저장하면 연결을 해제합니다.

편집 권한은 기존 회원 관리와 같습니다. 최고 관리자는 하위 계정, 교사는 본인 반 하위 계정, 반장·노래 부장은 본인 반 일반 학생을 수정할 수 있습니다. 동급·상위 계정과 아카이브 반은 수정할 수 없습니다.

사용자명이 없는 조원은 멘션하지 않습니다. 등록된 조원만 중복 없이 멘션하며, 조원 모두 미등록이면 메시지 전송을 건너뜁니다. [Mattermost 사용자명 형식](https://docs.mattermost.com/help/settings/account-settings)을 참고하세요.

## 3. 반별 웹훅 설정

Mattermost의 Integrations에서 각 반 채널용 Incoming Webhook을 만들거나 해당 서버 관리자에게 발급을 요청합니다. 이 앱은 웹훅에 설정된 채널로 전송하며, 요청에서 채널을 덮어쓰지 않습니다. [Incoming Webhooks 공식 안내](https://docs.mattermost.com/integrations-guide/incoming-webhooks)를 참고하세요.

반의 DB ID를 다음 읽기 전용 SQL로 확인합니다.

```sql
SELECT id, generation, class_number
FROM global.classes
ORDER BY generation, class_number;
```

서버 `.env.local` 또는 배포 환경 변수에 다음처럼 설정합니다. 아래 URL은 예시이므로 실제 발급 값으로 바꿉니다.

```dotenv
MATTERMOST_CLASS_WEBHOOKS='{"1":"https://mattermost.example/hooks/REPLACEWITHTOKEN","2":"https://mattermost.example/hooks/ANOTHERTOKEN"}'
APP_URL=https://seatbeat.example
```

- JSON의 키 `1`, `2`는 **반 번호가 아니라 `global.classes.id`**입니다.
- `MATTERMOST_CLASS_WEBHOOKS`는 HTTPS Incoming Webhook URL의 맵입니다. 설정이 없는 반은 다른 반의 웹훅으로 대체하지 않고 전송을 건너뜁니다.
- `APP_URL`은 알림의 ‘자리 배정 확인’ 링크용 앱 주소입니다. 생략하면 링크 없이 메시지만 보냅니다.
- `SUPABASE_SERVICE_ROLE_KEY`는 서버가 알림 기록을 읽고 처리 상태를 갱신할 때 필요합니다.
- 웹훅 URL은 메시지 작성 권한을 가진 비밀 값입니다. `NEXT_PUBLIC_` 변수, 웹 화면, 커밋, 공지에 넣지 않습니다. 기존 단일 반 `MATTERMOST_CLASS_WEBHOOK` 변수는 사용하지 않습니다.
- 환경 변수 변경 후 개발 서버를 재시작하거나 운영 환경을 다시 배포합니다.

## 4. 확인 및 오류 확인

두 조가 준비된 테스트 회차에서 다른 조의 선점 좌석에 정상 입찰한 뒤, **해당 반 채널**에 기존 조원의 멘션이 도착하는지 확인합니다. 실제 채널로 메시지가 전송되므로 운영자가 검증 대상을 정해 실행합니다. 자동 테스트는 가짜 HTTP 응답만 사용하며 실제 메시지는 보내지 않습니다.

Supabase SQL Editor에서 최근 처리 상태를 확인할 수 있습니다. 일반 브라우저 계정에는 이 테이블의 읽기·쓰기 권한이 없습니다.

```sql
SELECT id, class_id, bid_history_id, status, failure_reason, created_at, processed_at
FROM global.seat_loss_notifications
ORDER BY id DESC
LIMIT 30;
```

| 상태 | 의미 |
| --- | --- |
| pending | 입찰은 완료됐고 아직 전송 작업이 시작되지 않음 |
| sending | 전송 작업이 이 기록을 가져가 처리 중 |
| sent | 웹훅이 성공 응답을 반환함 |
| skipped / webhook_not_configured | 해당 반 웹훅이 설정되지 않음 |
| skipped / no_valid_mentions | 멘션할 유효한 사용자명이 없음 |
| failed / webhook_delivery_failed | 설정 오류·통신 오류·시간 초과·웹훅 실패 응답 등으로 전송 실패 |

설정 실패와 HTTP 실패의 원문 응답·웹훅 URL은 서버 로그에 기록하지 않습니다. 서버 로그의 알림 ID로 상태를 확인합니다. 이미 성공한 기록의 중복 전송을 막기 위해 자동 재시도는 하지 않습니다. 실패·누락 기록의 수동 재전송 UI와 주기적 재처리 작업은 아직 없습니다. 네트워크 요청 후 서버가 중단되면 `sending` 상태로 남을 수 있으므로 개발 담당자가 채널 도착 여부를 먼저 확인해야 합니다.

회차 삭제 시 해당 입찰 이력과 알림 기록도 함께 삭제됩니다.
