# k6 5대 성능·부하 테스트 및 무중단 배포 검증

[클라우드 계획](../../docs/references/cloud-plan.md)의 목표 규모(사용자 10여 명)와 백엔드 스레드 구성(`threads=8` × 복제본 2개)을 기준으로, 세션 생성(`POST /api/v1/sessions`), 5초 배치 업로드(`POST /samples:batch`), 측정 중 실시간 통계 조회(`GET /api/v1/statistics?...&include_active=true`), 세션 완료(`POST /complete`), 타임라인 조회(`GET /timeline`), AI 코칭 평가(`POST /api/v1/ai-coach/evaluate`), 원시 프레임 개인정보 차단(`422`), 세션 삭제(`DELETE /api/v1/sessions/{id}`)를 검증합니다.

가상 사용자 1명은 약 1초 주기로 10개 API를 연속 호출하므로 `10 VU`는 실제 브라우저(5초 주기 배치 전송) 기준 약 150명 이상의 동시 측정 트래픽에 해당합니다.

## 스크립트 구성

- [performance-suite.js](performance-suite.js): `TEST_PROFILE` 환경변수로 5대 프로파일(`smoke`, `load`, `spike`, `stress`, `soak`)을 실행하는 통합 성능 스위트 (AI 코칭 지연 + 원시 프레임 `422` 거부 검증 포함)
- [session.js](session.js): 단일 `TARGET_VUS` 기반 세션 생명주기 반복 테스트 (무중단 롤링 업데이트 검증용)

## 5대 성능·부하 프로파일 실행 방법

1. 로컬 앱 스택과 통합 관측 스택(`Prometheus + Loki + Alloy + docker-stats-exporter + Grafana`)을 함께 기동합니다.

```powershell
docker compose -f compose.yml -f compose.monitoring.yml up -d
```

2. `backend/.env`의 `ECOLEPHANT_LOCAL_TOKEN`을 읽어 원하는 프로파일(`smoke` | `load` | `spike` | `stress` | `soak`)로 실행합니다.

```powershell
$token = (Select-String -Path backend/.env -Pattern '^ECOLEPHANT_LOCAL_TOKEN=(.+)$').Matches.Groups[1].Value.Trim('"', "'", ' ')
docker run --rm --network ecolephant_default `
  -v "${PWD}\tools\load:/scripts:ro" `
  -e BASE_URL=http://web:8080 `
  -e AUTH_TOKEN=$token `
  -e TEST_PROFILE=load `
  grafana/k6 run /scripts/performance-suite.js
```

Linux/macOS(`--network host`)에서는 아래와 같이 실행할 수 있습니다.

```sh
docker run --rm -i --network host \
  -e BASE_URL=http://127.0.0.1:8080 \
  -e AUTH_TOKEN="<ECOLEPHANT_LOCAL_TOKEN>" \
  -e TEST_PROFILE=load \
  grafana/k6 run - < tools/load/performance-suite.js
```

## 합격 기준 (Thresholds)

- `http_req_failed`: 에러율 `1%` 미만 (`rate<0.01`)
- `http_req_duration`: `p(95) < 500ms`
- `ai_coach_duration_ms`: `p(95) < 200ms` (`performance-suite.js` 전용)

## 실측 결과 리포트

5대 프로파일 BEFORE/AFTER 정량 비교, 컨테이너별 리소스 추이, 트러블슈팅 5건 및 Grafana 관측 캡쳐는 [성능·부하 테스트 리포트](../../docs/deploy/performance-test-report.md)에 정리되어 있습니다.

## 무중단 롤링 업데이트 검증 시나리오

1. 터미널 1에서 [session.js](session.js)(`TARGET_VUS=10`) 또는 `performance-suite.js`(`TEST_PROFILE=load`)를 실행해 지속적인 트래픽을 발생시킵니다.
2. 터미널 2에서 최대 부하 유지 구간(10~40초 사이)에 [rolling-update.sh](../../scripts/rolling-update.sh) 또는 [rolling-update.ps1](../../scripts/rolling-update.ps1)을 실행합니다.
3. 배포 완료 후 k6 결과 요약에서 `http_req_failed`가 `0.00%`로 유지되는지 확인합니다.
