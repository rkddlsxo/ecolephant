"""Day 5 단위 테스트: 다중 WAS(replicas: 2) 환경 Redis SET NX EX 선점 락 및 compose.redis.yml 메모리 보호 검증."""
from pathlib import Path
import unittest

from backend.ecolephant.errors import ApiError
from backend.ecolephant.redis_store import (
    GuestTokenRateLimiter,
    InMemoryRedisStub,
    RATE_LIMIT_LUA_SCRIPT,
    RedisCoordinator,
)

ROOT = Path(__file__).resolve().parents[2]


class FakeClock:
    def __init__(self, now=100.0):
        self.now = now

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class RedisDay5IdempotencyLockTest(unittest.TestCase):
    def test_compose_redis_enforces_local_bind_maxmemory_and_lru_policy(self):
        """[Day 5 인프라 검증] compose.redis.yml은 외부 노출 차단(127.0.0.1:6379) 및 OOM 방지(128mb + allkeys-lru)를 강제해야 합니다."""
        compose_text = (ROOT / "compose.redis.yml").read_text(encoding="utf-8")
        self.assertIn("redis:7-alpine", compose_text)
        self.assertIn("127.0.0.1:6379:6379", compose_text)
        self.assertIn("128mb", compose_text)
        self.assertIn("allkeys-lru", compose_text)
        self.assertIn("redis-cli", compose_text)

    def test_multi_was_set_nx_ex_allows_first_worker_and_blocks_duplicate_until_ttl(self):
        """[Day 5 동시성 검증] WAS 1번과 WAS 2번이 같은 공용 Redis를 바라볼 때, 먼저 도착한 1등만 True를 받고 2등은 False로 차단되며 TTL 만료 후 자동 해제되어야 합니다."""
        clock = FakeClock()
        shared_redis = InMemoryRedisStub(clock=clock)
        was_worker_1 = RedisCoordinator(client=shared_redis)
        was_worker_2 = RedisCoordinator(client=shared_redis)

        # 허용 케이스: 1번 백엔드가 먼저 도착해 락 선점 성공 (True)
        self.assertTrue(was_worker_1.acquire_idempotency_lock("user-1", "idem-abc", ttl_seconds=10))

        # 거부 케이스: 0.001초 뒤 2번 백엔드에 똑같은 idem-abc가 들어오면 NX에 의해 즉시 차단 (False)
        self.assertFalse(was_worker_2.acquire_idempotency_lock("user-1", "idem-abc", ttl_seconds=10))

        # 다른 사용자의 요청이나 다른 idem_key는 영향받지 않고 정상 통과 (Blast Radius 격리)
        self.assertTrue(was_worker_2.acquire_idempotency_lock("user-2", "idem-abc", ttl_seconds=10))

        # Q1 시나리오 검증: 만약 1번 백엔드가 에러로 죽어 release를 못 했더라도, 10초(TTL)가 지나면 자동 삭제되어 영구 먹통(Deadlock)이 풀려야 합니다!
        clock.advance(10.1)
        self.assertTrue(was_worker_2.acquire_idempotency_lock("user-1", "idem-abc", ttl_seconds=10))

    def test_lua_rate_limiter_allows_within_limit_and_raises_429_on_burst(self):
        """[Day 6 검증] Lua 스크립트 기반 Rate Limiter는 한도(limit) 내 요청은 통과시키고, 초과 요청은 429 rate_limit_exceeded로 즉시 차단하며 윈도우 만료 후 복구되어야 합니다."""
        self.assertIn("redis.call('INCR', KEYS[1])", RATE_LIMIT_LUA_SCRIPT)
        self.assertIn("redis.call('EXPIRE', KEYS[1]", RATE_LIMIT_LUA_SCRIPT)

        clock = FakeClock()
        shared_redis = InMemoryRedisStub(clock=clock)
        was_worker_1 = RedisCoordinator(client=shared_redis)
        was_worker_2 = RedisCoordinator(client=shared_redis)

        # 허용 케이스: 1번·2번 WAS로 번갈아 들어온 3번의 요청(limit=3)은 모두 통과
        self.assertTrue(was_worker_1.enforce_rate_limit("user-burst", limit=3, window_seconds=60))
        self.assertTrue(was_worker_2.enforce_rate_limit("user-burst", limit=3, window_seconds=60))
        self.assertTrue(was_worker_1.enforce_rate_limit("user-burst", limit=3, window_seconds=60))

        # 거부 케이스 (Negative Test): 4번째 요청이 들어오면 429 Too Many Requests(rate_limit_exceeded)로 차단!
        with self.assertRaises(ApiError) as ctx:
            was_worker_2.enforce_rate_limit("user-burst", limit=3, window_seconds=60)
        self.assertEqual(ctx.exception.status, 429)
        self.assertEqual(ctx.exception.code, "rate_limit_exceeded")

        # 다른 사용자는 영향받지 않고 정상 통과
        self.assertTrue(was_worker_1.enforce_rate_limit("other-user", limit=3, window_seconds=60))

        # 60초 윈도우가 지나면 카운터가 초기화되어 다시 요청이 통과되어야 합니다!
        clock.advance(60.1)
        self.assertTrue(was_worker_1.enforce_rate_limit("user-burst", limit=3, window_seconds=60))

    def test_statistics_cache_aside_and_write_invalidation(self):
        """[Day 7 검증] 실시간 통계는 Cache-Aside로 히트 시 즉시 반환하고, 새 데이터 저장/세션 삭제 시 invalidate로 즉시 무효화되어야 합니다."""
        clock = FakeClock()
        shared_redis = InMemoryRedisStub(clock=clock)
        coord = RedisCoordinator(client=shared_redis)

        # 초기 상태: 캐시 미스(None)
        self.assertIsNone(coord.get_cached_statistics("user-1", "include_active=true"))

        # DB 조회 후 5초 TTL로 캐시 저장 -> 즉시 조회 시 Cache Hit!
        sample_stats = {"good_ratio": 0.85, "sessions_count": 3}
        coord.set_cached_statistics("user-1", sample_stats, "include_active=true", ttl_seconds=5)
        self.assertEqual(coord.get_cached_statistics("user-1", "include_active=true"), sample_stats)

        # Write-Invalidation: 세션 삭제나 배치 추가 시 invalidate_statistics 호출 -> 즉시 None(무효화) 확인!
        coord.invalidate_statistics("user-1", "include_active=true")
        self.assertIsNone(coord.get_cached_statistics("user-1", "include_active=true"))

    def test_circuit_fallback_returns_none_without_crashing_when_redis_is_down(self):
        """[Day 8 검증] 운영 중 Redis 연결 장애가 발생해도 500 에러로 죽지 않고 None(False)을 반환해 원본 DB로 안전하게 우회(Fallback)해야 합니다."""

        class BrokenRedisClient:
            def get(self, key):
                raise ConnectionError("Redis connection refused")

            def set(self, key, value, nx=False, ex=None):
                raise ConnectionError("Redis connection refused")

            def delete(self, *keys):
                raise ConnectionError("Redis connection refused")

        coord = RedisCoordinator(client=BrokenRedisClient())
        # Redis가 완전히 죽어있어도 예외가 밖으로 터지지 않고 None / False를 반환해 DB Fallback이 작동해야 합니다!
        self.assertIsNone(coord.get_cached_statistics("user-1", "include_active=true"))
        self.assertFalse(coord.set_cached_statistics("user-1", {"good_ratio": 0.9}, "include_active=true"))
        self.assertFalse(coord.invalidate_statistics("user-1", "include_active=true"))

    def test_guest_sliding_window_rate_limiter_blocks_burst_and_never_stores_raw_token(self):
        """[PR #39 한계 보완 검증] 게스트 기기 토큰별 슬라이딩 윈도우 리미터는 원문 토큰을 저장하지 않고, 한도 초과 폭주를 429로 차단하며 시간 경과 시 복구해야 합니다."""
        clock = FakeClock(now=100.0)
        limiter = GuestTokenRateLimiter(limit=3, window_seconds=60.0, clock=clock)
        raw_token = "guest-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

        # 1) 허용 케이스: 60초 윈도우 내 3회 요청(t=100, 110, 150)은 모두 통과
        self.assertTrue(limiter.check_and_record(raw_token))
        clock.advance(10.0)
        self.assertTrue(limiter.check_and_record(raw_token))
        clock.advance(40.0)
        self.assertTrue(limiter.check_and_record(raw_token))

        # 2) 보안 검증: 내부 버킷 키에는 토큰 원문이 절대 저장되지 않고 해시 키('guest-<32hex>')만 존재해야 함
        self.assertNotIn(raw_token, limiter._buckets)
        self.assertTrue(all(key.startswith("guest-") and len(key) == 38 for key in limiter._buckets))

        # 3) 거부 케이스 (Negative Test): t=155(첫 요청으로부터 55초 경과)에 4번째 요청 -> 429 차단!
        clock.advance(5.0)
        with self.assertRaises(ApiError) as ctx:
            limiter.check_and_record(raw_token)
        self.assertEqual(ctx.exception.status, 429)
        self.assertEqual(ctx.exception.code, "guest_rate_limit_exceeded")

        # 4) 슬라이딩 윈도우 복구 검증: t=161(t=100 첫 요청이 60초 밖으로 밀려남) -> 1칸 비워져 다시 통과!
        clock.advance(6.0)
        self.assertTrue(limiter.check_and_record(raw_token))


if __name__ == "__main__":
    unittest.main()
