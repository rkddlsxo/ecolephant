// ecolephant 5대 성능·부하 테스트 통합 스위트 (k6)
//   1) smoke  : 기본 정상 동작 점검 (2 VU, 15초)
//   2) load   : 평상시 평균 부하 검증 (10 VU, 50초)
//   3) spike  : 전시 부스 QR 동시 접속 순간 폭주 (0 -> 5초 만에 40 VU -> 20초 유지 -> 0)
//   4) stress : 서버 최대 수용 한계선(Breakpoint) 계단식 탐색 (10 -> 25 -> 45 -> 60 VU)
//   5) soak   : 장기 측정 시 메모리 누수·지연 증가 확인 (5 VU, 2분 유지)
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';
import { uuidv4 } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:8080';
const AUTH_TOKEN = __ENV.AUTH_TOKEN || '';
const GUEST_MODE = (__ENV.GUEST_MODE || 'false').toLowerCase() === 'true';
let veGuestToken = '';
function getToken() {
  if (Auth_TOKEN) return AUTH_TOKEN;
  if (!GUEST_MODE) return '';
  if (!vuGuestToken) vuGuestToken = 'guest-${(uuidv4()+ uuidv4()).slice(0,43))';
}
return vuGuestToken;
const TEST_PROFILE = (__ENV.TEST_PROFILE || 'smoke').toLowerCase();

const aiCoachDuration = new Trend('ai_coach_duration_ms', true);

const PROFILES = {
  smoke: [{ duration: '15s', target: 2 }],
  load: [
    { duration: '10s', target: 10 },
    { duration: '30s', target: 10 },
    { duration: '10s', target: 0 },
  ],
  spike: [
    { duration: '5s', target: 40 },
    { duration: '20s', target: 40 },
    { duration: '5s', target: 0 },
  ],
  stress: [
    { duration: '10s', target: 10 },
    { duration: '15s', target: 25 },
    { duration: '15s', target: 45 },
    { duration: '15s', target: 60 },
    { duration: '10s', target: 0 },
  ],
  soak: [
    { duration: '10s', target: 5 },
    { duration: '90s', target: 5 },
    { duration: '10s', target: 0 },
  ],
};

const selectedStages = PROFILES[TEST_PROFILE];
if (!selectedStages) {
  throw new Error(
    `지원하지 않는 TEST_PROFILE입니다: ${TEST_PROFILE} (smoke | load | spike | stress | soak 중 선택)`,
  );
}

export const options = {
  scenarios: {
    ecolephant_perf: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: selectedStages,
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
    ai_coach_duration_ms: ['p(95)<200'],
  },
};

function buildHeaders(idempotencyKey) {
  const headers = {
    Authorization: `Bearer ${getToken()}`,
    'Content-Type': 'application/json',
  };
  if (BASE_URL.includes('://web') || BASE_URL.includes('host.docker.internal')) {
    headers.Host = '127.0.0.1';
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  return headers;
}

function makeSample(seq, angleDeg) {
  const high = angleDeg >= 30;
  const caution = !high && angleDeg >= 15;
  return {
    seq: seq,
    elapsed_start_ms: (seq - 1) * 1000,
    duration_ms: 1000,
    calibration_epoch: 1,
    active_mode: 'webcam',
    quality: 'valid',
    camera_estimate_deg: angleDeg,
    head_flexion_deg: null,
    display_angle_deg: angleDeg,
    posture_level: high ? 'high' : caution ? 'caution' : 'normal',
    reason_code: high ? 'forward_shift' : caution ? 'mixed_caution' : 'within_range',
    confidence: 'single_sensor',
  };
}

export default function () {
  if (!getToken()) {
  }
  const healthRes = http.get(`${BASE_URL}/health`, { headers: buildHeaders() });
  check(healthRes, { 'health 200': (r) => r.status === 200 });
  if (!AUTH_TOKEN) {
    sleep(1);
    return;
  }

  // 2) 정책 조회 및 세션 생성 -> 배치 업로드 -> 실시간 통계 -> 완료 -> 타임라인 -> 삭제
  const policiesRes = http.get(`${BASE_URL}/api/v1/policies`, { headers: buildHeaders() });
  if (!check(policiesRes, { 'policies 200': (r) => r.status === 200 })) {
    sleep(1);
    return;
  }

  const policyId = policiesRes.json('items.0.policy_id');
  const startedAt = new Date(Date.now() - 10000).toISOString();
  const createRes = http.post(
    `${BASE_URL}/api/v1/sessions`,
    JSON.stringify({
      client_session_id: uuidv4(),
      started_at: startedAt,
      requested_mode: 'webcam',
      policy_id: policyId,
      initial_calibration_epoch: 1,
      data_source: 'demo',
    }),
    { headers: buildHeaders(uuidv4()) },
  );
  if (!check(createRes, { 'session created 201': (r) => r.status === 201 })) {
    sleep(1);
    return;
  }

  const sessionId = createRes.json('id');
  const batchSamples = [
    makeSample(1, 12),
    makeSample(2, 15),
    makeSample(3, 32),
    makeSample(4, 34),
    makeSample(5, 14),
  ];
  const batchRes = http.post(
    `${BASE_URL}/api/v1/sessions/${sessionId}/samples:batch`,
    JSON.stringify({ samples: batchSamples }),
    { headers: buildHeaders() },
  );
  check(batchRes, {
    'batch 200': (r) => r.status === 200,
    'ack seq 5': (r) => r.json('acknowledged_through_seq') === 5,
  });

  const statsFrom = new Date(Date.parse(startedAt) - 60000).toISOString();
  const statsTo = new Date(Date.parse(startedAt) + 60000).toISOString();
  const statsRes = http.get(
    `${BASE_URL}/api/v1/statistics?from=${encodeURIComponent(statsFrom)}&to=${encodeURIComponent(statsTo)}&timezone=Asia%2FSeoul&group_by=day&include_active=true`,
    { headers: buildHeaders() },
  );
  check(statsRes, { 'statistics 200': (r) => r.status === 200 });

  const endedAt = new Date(Date.parse(startedAt) + 5000).toISOString();
  const completeRes = http.post(
    `${BASE_URL}/api/v1/sessions/${sessionId}/complete`,
    JSON.stringify({ ended_at: endedAt, final_seq: 5, final_event_seq: 0 }),
    { headers: buildHeaders() },
  );
  check(completeRes, { 'complete 200': (r) => r.status === 200 });

  const timelineRes = http.get(`${BASE_URL}/api/v1/sessions/${sessionId}/timeline`, {
    headers: buildHeaders(),
  });
  check(timelineRes, { 'timeline 200': (r) => r.status === 200 });

  // 3) AI 코칭 엔드포인트 (draft-web-v3 + 10% 버킷 캐시 + Singleflight 속도 검증)
  const coachRes = http.post(
    `${BASE_URL}/api/v1/ai-coach/evaluate`,
    JSON.stringify({
      good_ratio: 0.62,
      duration_minutes: 25,
      dominant_issue: 'head_down',
      question: '고개 숙임 스트레칭 알려줘',
    }),
    { headers: buildHeaders() },
  );
  aiCoachDuration.add(coachRes.timings.duration);
  check(coachRes, {
    'ai-coach 200': (r) => r.status === 200,
    'ai-coach v3 label': (r) => r.json('display_posture_label') === '고개 숙임',
  });

  // 4) 보안 거부 부하 검증 (Negative Test): 원본 영상 키('frame') 전송 시 부하 중에도 100% 422 차단!
  const privacyBlockRes = http.post(
    `${BASE_URL}/api/v1/ai-coach/evaluate`,
    JSON.stringify({ frame: 'raw-webcam-bytes', good_ratio: 0.62 }),
    {
      headers: buildHeaders(),
      responseCallback: http.expectedStatuses(422),
    },
  );
  check(privacyBlockRes, {
    'privacy violation blocked 422': (r) => r.status === 422,
  });

  // 5) 테스트 세션 정리 (더미 데이터 누적 방지)
  const deleteRes = http.del(`${BASE_URL}/api/v1/sessions/${sessionId}`, null, {
    headers: buildHeaders(),
  });
  check(deleteRes, { 'delete 204': (r) => r.status === 204 });

  sleep(0.5);
}
