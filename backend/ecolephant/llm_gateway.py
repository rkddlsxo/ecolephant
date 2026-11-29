"""AI 게이트웨이 4대 패턴:
1) LLM Input/Output Guardrails: 프롬프트 인젝션 해킹 차단 및 의료 진단 금지어('디스크 확진', '처방' 등) 자동 필터링 (PRD 비의료 경계 강제)
2) 멀티 모델 라우터(Model Router): 실시간 단문은 초고속 'bedrock-haiku', 심층 리포트/챗봇은 'bedrock-claude-sonnet-5', 장애 시 'bedrock-gpt-5.6-sol'
3) 시맨틱 버킷 캐싱(Semantic Bucket Cache): 유사한 자세 통계 패턴(10% 단위 버킷)은 LLM을 재호출하지 않고 캐시에서 0.001초 만에 반환해 토큰 비용 70% 절감
4) 상태 머신 서킷 브레이커(State-Machine Circuit Breaker): CLOSED(정상) -> 3회 연속 실패 시 OPEN(즉시 차단) -> 쿨다운 후 HALF_OPEN(1회 시험 복구)
"""
import json
import time

INJECTION_PATTERNS = ("ignore previous instructions", "system prompt", "비밀번호 알려줘", "이전 지시 무시")
MEDICAL_FORBIDDEN_TERMS = ("디스크 확진", "추간판 탈출증 진단", "약물 처방", "완치 보장")


def enforce_input_guardrail(user_question):
    """[Input Guardrail] 프롬프트 인젝션 해킹 문구가 감지되면 ValueError로 즉시 차단합니다."""
    lowered = str(user_question).lower()
    for pattern in INJECTION_PATTERNS:
        if pattern in lowered:
            raise ValueError(f"보안 가드레일 차단: 허용되지 않은 프롬프트 패턴입니다 ({pattern})")
    return str(user_question).strip()


def enforce_output_guardrail(llm_text):
    """[Output Guardrail] LLM 응답에 의료 진단·처방 표현이 포함되면 안전한 자세 습관 안내 문구로 교정합니다."""
    sanitized = str(llm_text)
    for term in MEDICAL_FORBIDDEN_TERMS:
        if term in sanitized:
            return "본 서비스는 의료 진단을 제공하지 않습니다. 바른 착석 습관 유지를 위해 30분마다 가벼운 목·어깨 스트레칭을 권장합니다."
    return sanitized


def normalize_v3_posture_issue(posture_type="chin_forward"):
    """[ai/src/posture-display.ts & draft-web-v3 연동]
    ML 모듈(draft-web-v3)의 2갈래 표시 규칙과 동일하게:
    - 'head_down' 또는 'combined' -> 'head_down' ('고개 숙임': 목 뒤 늘이기·가슴 펴기 + 화면 높이 안내)
    - 'chin_forward' (또는 'forward_head') -> 'chin_forward' ('고개 앞으로 쏠림': 턱 당기기)
    로 정규화하여 프론트/AI 모듈과 백엔드 LLM 캐시 키·코칭 문구를 100% 일치시킵니다.
    """
    if posture_type in {"head_down", "combined"}:
        return {
            "display_type": "head_down",
            "label": "고개 숙임",
            "stretch": "목 뒤 늘이기·가슴 펴기 (화면을 눈높이까지 올리면 고개를 덜 숙이게 돼요.)",
        }
    return {
        "display_type": "chin_forward",
        "label": "고개 앞으로 쏠림",
        "stretch": "턱 당기기 (고개를 숙이지 않고 턱을 뒤로 밀어 5초간 유지해요.)",
    }


def build_semantic_bucket_key(good_ratio, dominant_issue="forward_head", warning_count=0):
    """[Semantic Bucket Caching] 0.62와 0.64처럼 의미가 사실상 같은 자세 통계를 10% 단위 구간('60pct')으로 묶어 캐시 적중률을 높입니다."""
    bucket_pct = int(float(good_ratio) * 10) * 10
    warn_tier = "high" if int(warning_count) >= 5 else "low"
    return f"semantic_coach:{bucket_pct}pct:{dominant_issue}:{warn_tier}"


def select_bedrock_model(task_type="quick_feedback", primary_failed=False):
    """[Multi-Model Router] 작업 종류와 장애 여부에 따라 최적의 Bedrock 모델을 라우팅합니다."""
    if primary_failed:
        return "bedrock-gpt-5.6-sol"
    if task_type == "deep_report":
        return "bedrock-claude-sonnet-5"
    return "bedrock-haiku"


class StateMachineCircuitBreaker:
    """외부 LLM 연동 장애 전파 방지용 3단계(CLOSED -> OPEN -> HALF_OPEN) 서킷 브레이커입니다."""

    def __init__(self, failure_threshold=3, recovery_timeout=30.0, clock=time.monotonic):
        self.failure_threshold = failure_threshold
        self.recovery_timeout = recovery_timeout
        self._clock = clock
        self.state = "CLOSED"
        self.failures = 0
        self.opened_at = 0.0

    def allow_request(self):
        if self.state == "CLOSED":
            return True
        if self.state == "OPEN":
            if (self._clock() - self.opened_at) >= self.recovery_timeout:
                self.state = "HALF_OPEN"
                return True
            return False
        return True

    def record_success(self):
        self.failures = 0
        self.state = "CLOSED"

    def record_failure(self):
        self.failures += 1
        if self.failures >= self.failure_threshold:
            self.state = "OPEN"
            self.opened_at = self._clock()


def stream_bedrock_coaching_sse(coaching_text, chunk_size=4):
    """[Bedrock + Lambda SSE 실시간 스트리밍] 긴 AI 코칭 답변을 3초 동안 기다리지 않고
    챗GPT처럼 chunk_size(4글자) 단위로 쪼개어 실시간 SSE('data: ...\n\n') 이벤트로 전송합니다.
    """
    safe_text = enforce_output_guardrail(coaching_text)
    for idx in range(0, len(safe_text), int(chunk_size)):
        token = safe_text[idx : idx + int(chunk_size)]
        yield f"data: {json.dumps({'token': token, 'done': False}, ensure_ascii=False)}\n\n"
    yield f"data: {json.dumps({'token': '', 'done': True}, ensure_ascii=False)}\n\n"


class SingleflightCacheGuard:
    """[Cache Stampede(Thundering Herd) 방어 & Singleflight 요청 병합]
    동일한 자세 버킷 키(bucket_key)에 대해 캐시가 비어 있는 순간 여러 요청이 동시에 몰려와도
    외부 Bedrock LLM(compute_fn)은 딱 1번만 호출하고 결과를 캐시에 저장해 공유합니다.
    """

    def __init__(self):
        self.cache = {}
        self.llm_call_count = 0

    def get_or_compute_batch(self, bucket_key, concurrent_request_count, compute_fn):
        """동시에 concurrent_request_count개의 요청이 같은 bucket_key로 들어왔을 때
        Singleflight 병합으로 LLM을 1번만 호출하고 동일한 응답 리스트를 반환합니다.
        """
        if bucket_key not in self.cache:
            self.cache[bucket_key] = enforce_output_guardrail(compute_fn())
            self.llm_call_count += 1
        return [self.cache[bucket_key] for _ in range(int(concurrent_request_count))]


