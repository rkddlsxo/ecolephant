"""Transactional Outbox 원자성(Dual Write 방어) 및 SQS/SNS 릴레이 멱등성 검증."""
import unittest

from backend.ecolephant.transactional_outbox import (
    FencedIdempotentConsumer,
    TransactionalOutboxStore,
)


class Day3TransactionalOutboxTest(unittest.TestCase):
    def test_outbox_guarantees_atomicity_and_relays_pending_events_exactly_once(self):
        store = TransactionalOutboxStore()

        # 거부/롤백 케이스: DB 트랜잭션 에러가 나면 세션과 아웃박스 이벤트 둘 다 저장되지 않아야 합니다(원자성 보장!)
        with self.assertRaises(RuntimeError):
            store.complete_session_with_outbox("user-1", "sess-fail", {"good_ratio": 0.5}, simulate_db_error=True)
        self.assertNotIn("sess-fail", store.sessions)
        self.assertEqual(len(store.outbox_events), 0)

        # 허용 케이스: 정상 완료 시 세션과 PENDING 아웃박스 이벤트가 함께 저장됩니다.
        event_id = store.complete_session_with_outbox("user-1", "sess-ok", {"good_ratio": 0.88})
        self.assertEqual(event_id, "outbox-1")
        self.assertEqual(store.outbox_events[0]["status"], "PENDING")

        # 릴레이 워커 실행: SQS와 SNS로 각각 1건씩 전송되고 상태가 PUBLISHED로 바뀌어야 합니다.
        sqs_sent, sns_sent = [], []
        relayed = store.relay_pending_events(
            sqs_publish_fn=lambda ev: sqs_sent.append(ev["event_id"]),
            sns_notify_fn=lambda ev: sns_sent.append(ev["event_id"]),
        )
        self.assertEqual(relayed, 1)
        self.assertEqual(sqs_sent, ["outbox-1"])
        self.assertEqual(sns_sent, ["outbox-1"])
        self.assertEqual(store.outbox_events[0]["status"], "PUBLISHED")

        # 재실행 멱등성(Idempotency) 검증: 이미 PUBLISHED된 이벤트는 두 번째 릴레이 실행 시 중복 발송(0건)되지 않아야 합니다!
        relayed_again = store.relay_pending_events(
            sqs_publish_fn=lambda ev: sqs_sent.append(ev["event_id"]),
            sns_notify_fn=lambda ev: sns_sent.append(ev["event_id"]),
        )
        self.assertEqual(relayed_again, 0)
        self.assertEqual(len(sqs_sent), 1)

    def test_fenced_idempotent_consumer_blocks_duplicate_and_out_of_order_stale_events(self):
        consumer = FencedIdempotentConsumer()

        # 1) 최신 이벤트(version=2)가 먼저 도착한 경우 -> 정상 반영('APPLIED')
        res1 = consumer.consume_sqs_event("msg-2", "sess-100", sequence_version=2, state_payload={"status": "completed"})
        self.assertEqual(res1, "APPLIED")

        # 2) 똑같은 message_id('msg-2')가 중복 도착한 경우 -> 중복 차단('DUPLICATE')
        res_dup = consumer.consume_sqs_event("msg-2", "sess-100", sequence_version=2, state_payload={"status": "completed"})
        self.assertEqual(res_dup, "DUPLICATE")

        # 3) 네트워크 지연으로 과거 이벤트(version=1)가 뒤늦게 도착한 경우 -> 순서 역전 방어('STALE_IGNORED')
        res_stale = consumer.consume_sqs_event("msg-1", "sess-100", sequence_version=1, state_payload={"status": "active"})
        self.assertEqual(res_stale, "STALE_IGNORED")
        self.assertEqual(consumer.session_state["sess-100"]["status"], "completed")


if __name__ == "__main__":
    unittest.main()
