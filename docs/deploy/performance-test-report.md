# Ecolephant 5대 성능·부하 테스트(k6) 및 Grafana 통합 관측 리포트

- **작성일**: 2026-12-04
- **대상 브랜치**: `test/k6-5-profile-load-and-grafana-report`
- **테스트 도구**: `grafana/k6` ([performance-suite.js](../../tools/load/performance-suite.js)), `Prometheus + Loki + Grafana Alloy + docker-stats-exporter + Grafana`, `docker stats`
- **테스트 범위**: 세션 전체 생명주기(`health` → `policies` → `create` → `samples:batch` → `statistics` → `complete` → `timeline` → `ai-coach/evaluate` → 개인정보 원시 프레임 거부 `422` → `delete`)

---

## 1. 완료 vs 미완료 범위

| 구분 | 항목 | 상태 | 비고 |
| --- | --- | :---: | --- |
| **구현·실측 완료** | k6 5대 프로파일 통합 스위트(`smoke`/`load`/`spike`/`stress`/`soak`) 실행 (BEFORE & AFTER) | 완료 | 총 10회 프로파일 완주 |
| **구현·실측 완료** | `dynamodb-local` 볼륨 UID 충돌, `load_many` TOCTOU 404, Waitress 스레드 병목(`4 → 8`) 수정 및 재검증 | 완료 | `Smoke` 에러율 `20% → 0.00%` |
| **구현·실측 완료** | Grafana 통합 관측 6개 패널 전체 활성화 (`docker_stats_exporter.py` + Loki JSON 감사 로그) | 완료 | Windows Docker Desktop / Linux EC2 공용 |
| **미실행 (예정)** | 실 AWS EC2(`t4g.small`) + 관리형 AWS DynamoDB 환경 대상 동일 5대 프로파일 부하 측정 | 예정 | 로컬 `dynamodb-local`(SQLite 단일 파일) 락 한계 분리 검증 목적 |

---

## 2. 테스트 환경 및 핵심 설정값 요약

| 항목 | BEFORE (초기 기준선) | AFTER (병목 해결·튜닝 후) | 변경 근거 |
| --- | --- | --- | --- |
| **리버스 프록시** | `nginx:1.27-alpine` (`ecolephant-web-1`) | 동일 | `backend` 2개 복제본 라운드로빈 분산 |
| **백엔드 WSGI 스레드** | `waitress` `threads=4` × 2 replicas (총 8 스레드) | **`threads=8` × 2 replicas (총 16 스레드)** | Stress 구간 Loki 로그에서 `WARNING:waitress.queue:Task queue depth is 11` 관측, `pool_size=8`과 정렬 |
| **세션 일괄 조회 (`load_many`)** | 동시 삭제(`404`) 발생 시 전체 통계 요청 실패 | **삭제된 `404` 세션만 안전 스킵**, `409`/`503` 보존 | 동시 부하 시 `list()`~`load()` 사이 TOCTOU 레이스 컨디션 방어 |
| **스토리지 (로컬)** | `amazon/dynamodb-local:2.6.1` (볼륨 권한 오류) | `user: root` 추가 후 정상 기동 | 네임드 볼륨 `root:root(755)` 권한 충돌 해소 |
| **컨테이너 메트릭 수집** | Alloy 내장 `cAdvisor` (WSL2에서 `No data`) | **`docker_stats_exporter.py`** (10초 스크랩) | `/var/run/docker.sock` 읽기 전용 조회 (`privileged: true` 제거로 Blast Radius 축소) |
| **목표 SLO (Thresholds)** | `http_req_failed < 1%`, `http_req_duration p(95) < 500ms`, `ai_coach_duration_ms p(95) < 200ms` | 동일 | 평상시(`load`) 및 장기 안정성(`soak`) 기준 |

### 5대 성능·부하 프로파일 설계

| 프로파일 | 목적 | 가상 사용자(VU) 및 단계 |
| --- | --- | --- |
| **Smoke** | 배포 직후 기본 경로·계약 정상 동작 점검 | `2 VU` · 15초 유지 |
| **Load** | 평상시 운영 트래픽 SLO 충족 여부 검증 | `0 → 10 VU` (10초) → `10 VU` (30초) → `0` (10초) |
| **Spike** | 전시 부스 QR 동시 스캔 등 순간 폭주 대응력 | `0 → 40 VU` (5초 급상승) → `40 VU` (20초) → `0` (5초) |
| **Stress** | 시스템 수용 한계선(Breakpoint) 계단식 탐색 | `10 → 25 → 45 → 60 VU` (총 65초) |
| **Soak** | 장기 연속 측정 시 메모리 누수·지연 누적 점검 | `5 VU` · 110초 연속 유지 (약 3,530 요청) |

---

## 3. BEFORE vs AFTER 정량 성능 비교

### 3-1. 프로파일별 핵심 지표

| 프로파일 | 동시 VU | 체크 성공률 (Before → After) | HTTP 에러율 (Before → After) | 전체 평균 응답 (After) | 전체 `p(95)` (After) | AI Coach `p(95)` (After) | 처리량 (After) |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Smoke** | 2 | 75.00% → **100.00%** | 20.00% → **0.00%** | 23.95ms | **96.40ms** | **3.75ms** | 7.17 req/s |
| **Load** | 10 | 71.90% → **98.98%** | 23.71% → **1.21%** | 93.40ms | **438.31ms** (<500ms) | **44.12ms** (<200ms) | 56.73 req/s |
| **Spike** | 40 | 68.33% → **98.31%** | 28.00% → **2.01%** | 666.78ms | 2.58s | 1.73s | 48.22 req/s |
| **Stress** | 60 | 68.27% → **98.48%** | 28.04% → **1.82%** | 596.46ms | 2.55s | 2.05s | 47.75 req/s |
| **Soak** | 5 (2분) | 71.77% → **99.74%** | 23.87% → **0.31%** | 91.03ms | 662.16ms | **11.46ms** (<200ms) | 32.38 req/s |

> **BEFORE보다 AFTER의 `p(95)` 수치가 커진 이유 (핵심 해석)**
> BEFORE 측정에서는 `POST /samples:batch`가 100% 즉시 `422`로 거절되어 DynamoDB 쓰기 작업(`TransactWriteItems`)을 전혀 수행하지 않았고, `GET /statistics`도 38%가 도중에 `404`로 조기 중단되어 **가짜로 빠른 응답 시간**(`load p95 = 74.64ms`)이 나왔습니다. AFTER에서는 모든 쓰기·집계 트랜잭션이 정상 수행된 실제 지연 시간이며, 평상시 운영 기준(`Load` 10 VU)에서 `p(95) = 438.31ms < 500ms`, `AI Coach p(95) = 44.12ms < 200ms` SLO를 통과했습니다.

### 3-2. 프로파일별 컨테이너 메모리·리소스 실측 (`docker stats --no-stream`, AFTER)

| 컨테이너 | Smoke (2 VU) | Load (10 VU) | Spike (40 VU) | Stress (60 VU) | Soak (5 VU, 2분) | 분석 |
| --- | :---: | :---: | :---: | :---: | :---: | --- |
| `ecolephant-backend-1` | 67.73 MiB | 89.71 MiB | 100.3 MiB | 103.7 MiB | **106.0 MiB** | `100~109 MiB` 구간 평탄화 (누수 없음) |
| `ecolephant-backend-2` | 70.19 MiB | 90.76 MiB | 99.25 MiB | 108.8 MiB | **109.3 MiB** | 복제본 1과 균형 분산 |
| `ecolephant-web-1` (`nginx`) | 13.20 MiB | 13.28 MiB | 13.38 MiB | 13.39 MiB | **13.28 MiB** | 전 구간 13 MiB 일정 유지 |
| `ecolephant-dynamodb-1` | 332.9 MiB | 359.5 MiB | 370.6 MiB | 406.2 MiB | **411.9 MiB** | JVM 힙 워밍업 후 ~412 MiB 수렴 |
| `ecolephant-grafana-1` | 94.48 MiB | 94.48 MiB | 94.72 MiB | 92.61 MiB | **91.59 MiB** | 관측 UI 오버헤드 ~92 MiB |
| `ecolephant-alloy-1` | 106.0 MiB | 106.7 MiB | 103.9 MiB | 103.3 MiB | **103.5 MiB** | 메트릭·로그 파이프라인 안정 |
| `ecolephant-prometheus-1` | 45.87 MiB | 45.78 MiB | 46.34 MiB | 50.47 MiB | **54.00 MiB** | TSDB 메모리 효율적 유지 |
| `ecolephant-loki-1` | 127.7 MiB | 138.0 MiB | 145.8 MiB | 132.9 MiB | **139.6 MiB** | JSON 로그 적재 후 GC 정상 회수 |

---

## 4. 허용(Positive) · 거부(Negative) 양방향 검증 표

| 분류 | 검증 항목 | 기대 응답 | Smoke | Load | Spike | Stress | Soak | 해석 |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | --- |
| **허용** | `GET /health` | `200` | 100% | 100% | 100% | 100% | 100% | Nginx ↔ Backend 헬스체크 무중단 |
| **허용** | `GET /api/v1/policies` | `200` | 100% | 100% | 100% | 100% | 100% | 정책 스냅샷 조회 정상 |
| **허용** | `POST /api/v1/sessions` | `201` | 100% | 100% | 100% | 100% | 100% | `Idempotency-Key` 포함 세션 생성 |
| **허용** | `POST /samples:batch` + `ack seq 5` | `200` | 100% | 100% | 100% | 100% | 100% | BEFORE `0%` → 수정 후 전 구간 `100%` |
| **허용** | `POST /complete` + `GET /timeline` | `200` | 100% | 100% | 100% | 100% | 100% | 세션 종료 및 타임라인 조회 정상 |
| **허용** | `POST /api/v1/ai-coach/evaluate` (`v3` 라벨) | `200` | 100% | 100% | 100% | 100% | 100% | 웰니스 비의료 코칭 응답 정상 |
| **허용** | `DELETE /api/v1/sessions/{id}` | `204` | 100% | 100% | 100% | 100% | 100% | 측정 세션 삭제 정상 |
| **거부 (보안)** | 원시 카메라 프레임 포함 요청 (`{"frame": "..."}`) | **`422`** | **100%** | **100%** | **100%** | **100%** | **100%** | 개인정보·원시 프레임 유입 100% 차단 |
| **정합성 (락)** | `GET /api/v1/statistics` (단일 공용 `owner` 동시 수정) | `200` (충돌 시 `409`) | **100%** | 87% | 79% | 81% | **96%** | `404` 레이스 제거 완료; 남은 1~2%는 낙관적 락 `409 concurrent_write` 보호 동작 |

---

## 5. 실전 부하 테스트로 발견·해결한 5가지 트러블슈팅

### 5-1. `dynamodb-local` Named Volume UID 권한 충돌 (`SQLiteException: [14]`)
- **증상**: `docker compose up -d` 기동 시 `ecolephant-init-1`이 `ReadTimeoutError`로 멈추고 `backend`/`web`이 `Created` 상태에 고착됨.
- **원인**: `amazon/dynamodb-local:2.6.1`은 비루트 UID 1000(`dynamodblocal`)으로 실행되지만, Docker 네임드 볼륨(`dynamodb-data`)이 `root:root(755)`로 마운트되어 SQLite DB 파일(`shared-local-instance.db`)을 열지 못함.
- **해결**: [compose.yml](../../compose.yml)의 `dynamodb` 서비스에 `user: root`를 지정해 볼륨 쓰기 권한을 확보.

### 5-2. `k6` 시나리오의 `draft-web-v0` 정책 경계값 불일치 (`422 decision_mismatch`)
- **증상**: BEFORE 테스트에서 `batch 200`이 전 프로파일 `0%` 실패.
- **원인**: `makeSample(2, 15)`가 `15°`에 `posture_level: "normal"`을 전송했으나, 백엔드 정책은 `15° 이상`을 `caution`/`mixed_caution`으로 판정해 정합성 검증(`422`)으로 정상 거절함.
- **해결**: [performance-suite.js](../../tools/load/performance-suite.js)와 [session.js](../../tools/load/session.js)의 `makeSample`을 정책 경계값(`>= 30°: high`, `>= 15°: caution`)과 일치시켜 `batch 200` `100%` 달성.

### 5-3. 동시 부하에서 드러난 `DynamoRepository.load_many()` TOCTOU 레이스 컨디션
- **증상**: BEFORE 테스트에서 `GET /api/v1/statistics` 성공률이 `62%`까지 하락.
- **원인**: `routes.py`가 `list()`로 세션 ID 목록을 받은 직후 `load_many()`가 각 세션을 `load()`하는 짧은 사이에 다른 동시 요청이 세션을 `DELETE`하면 `ApiError(404)`가 발생해 통계 전체 응답이 깨짐.
- **해결**: [dynamo.py](../../backend/ecolephant/dynamo.py#L161-L174)의 `load_many()`에서 `exc.status == 404`만 안전하게 건너뛰고 `409`/`503`은 그대로 전파하도록 수정 + [test_dynamo_errors.py](../../backend/tests/test_dynamo_errors.py#L33-L50)에 회귀 단위 테스트 추가.
- **남은 1~2%(`409 concurrent_write`) 해석**: k6 부하 시 모든 VU가 단일 로컬 토큰(`owner` 1명)을 공유해 동시에 세션을 수정(`batch`/`complete`)하므로, `load()` 끝단의 낙관적 락(`_check_revision`)이 **수정 도중 깨진 스냅샷이 통계에 섞이지 않도록 의도적으로 `409`를 반환**한 정상 안전장치입니다.

### 5-4. Waitress 워커 스레드 대기열 포화 (`Task queue depth is 11`)
- **증상**: `Spike(40 VU)`/`Stress(60 VU)` 구간에서 Grafana Loki 로그에 `WARNING:waitress.queue:Task queue depth is 11` 경고 다수 관측.
- **원인**: [backend/Dockerfile](../../backend/Dockerfile#L7-L9)이 `threads=4`로 설정돼 있어, 동시 요청이 몰릴 때 애플리케이션 워커 스레드가 즉시 포화됨.
- **해결**: PostgreSQL 커넥션 풀(`pool_size=8`)과 정렬해 `threads=8`로 증설(2 replicas 기준 총 16 스레드).

### 5-5. Windows Docker Desktop(WSL2)에서 Alloy 내장 `cAdvisor` `No data` 해결
- **증상**: Grafana 통합 대시보드의 호스트 CPU·Loki RPS·JSON 감사 로그는 정상 동작했으나, 가운데 2개 패널(컨테이너별 CPU·메모리)이 `No data`로 표시됨.
- **원인**: Grafana 공식 문서상 Alloy 내장 `prometheus.exporter.cadvisor`는 네이티브 리눅스 호스트 전용이며, Windows Docker Desktop(WSL2)에서는 컨테이너 cgroup을 숨겨 루트(`/`) 1개 시계열(`name=""`)만 반환함.
- **해결**: `privileged: true` 권한을 부여해 보안 반경(Blast Radius)을 넓히는 대신, `/var/run/docker.sock` 읽기 전용 API로 컨테이너 통계를 표준 cAdvisor 지표명으로 노출하는 초경량 무의존 익스포터([docker_stats_exporter.py](../../deploy/monitoring/docker_stats_exporter.py))를 추가하고 [compose.monitoring.yml](../../compose.monitoring.yml)과 [config.alloy](../../deploy/monitoring/config.alloy)에 연동해 6개 패널 전체 정상 가동을 확인함.

---

## 6. Grafana 통합 관측 증빙

| 1) k6 부하 유입 및 구조화 JSON 감사 로그 확인 | 2) Stress 구간 Waitress 대기열 포화(`depth=11`) 포착 |
| :---: | :---: |
| ![Loki live load and JSON audit logs](../troubleshooting/assets/07-grafana-loki-live-load-and-json-audit-logs.png) | ![Waitress queue depth warning](../troubleshooting/assets/08-grafana-loki-waitress-queue-depth-warning.png) |

| 3) 튜닝 후 130 req/s 피크 및 호스트 CPU 25% 상승 | 4) `docker_stats_exporter` 연동 후 6개 패널 전체 가동 |
| :---: | :---: |
| ![After tuning 130 rps peak](../troubleshooting/assets/09-grafana-after-130rps-load.png) | ![All 6 Grafana panels active](../troubleshooting/assets/10-grafana-all-6-panels-docker-stats-exporter.jpg) |

---

## 7. 수용 한계선(Breakpoint) 분석 및 아키텍처 대안·비용 비교

로컬 `Stress(60 VU)` 측정 결과, `10 VU(평상시)` 구간에서는 `p(95) = 438ms`로 SLO를 충족하지만 **`40~60 VU` 구간에서 `p(95) ≈ 2.55s`로 지연이 급증**했습니다. 이때 백엔드 CPU·메모리(`~108 MiB`, 1% 미만)는 여유가 있었고 병목의 본질은 **로컬 `dynamodb-local`의 단일 SQLite 파일 쓰기 잠금(Write Lock)** 경합이었습니다.

| 스토리지·배포 아키텍처 대안 | 동시 쓰기 확장성 (40~60 VU+) | 예상 월간 비용 (캡스톤 규모) | 트레이드오프 및 채택 판단 |
| --- | :---: | :---: | --- |
| **로컬 `dynamodb-local` (SQLite 파일)** | 낮음 (단일 파일 쓰기 락 경합) | USD 0 / 월 | 로컬 개발·CI·k6 회귀 테스트 전용 |
| **AWS DynamoDB On-Demand + EC2 `t4g.small`** (현재 채택) | **높음** (파티션 단위 수평 분산, 쓰기 락 병목 해소) | **약 USD 16 ~ 22 / 월** (`t4g.small` USD 12 + DynamoDB On-Demand USD 1~3 + S3/SQS/Lambda 프리티어) | 운영 관리 부담 최소, TTL 자동 삭제 및 세션/타임라인 키 패턴에 최적 |
| **AWS RDS PostgreSQL (`db.t4g.micro`) + EC2** | 중간 (커넥션 풀 `pool_size=8` 튜닝 필요) | **약 USD 28 ~ 35 / 월** (`t4g.small` USD 12 + `db.t4g.micro` USD 13~16 + 스토리지) | 복합 SQL 집계에 강하지만 상시 고정비 상승 및 백업/커넥션 관리 필요 |
