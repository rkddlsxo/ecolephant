"""상용 서비스용 개인별 영점 조절(Baseline Calibration), 3초 노이즈 디바운싱, 센서 단절 웹캠 폴백 검증."""
import unittest

from backend.ecolephant.commercial_posture_engine import CommercialPostureEngine


class CommercialPostureEngineTest(unittest.TestCase):
    def test_personalized_baseline_debounce_and_iot_disconnect_fallback(self):
        engine = CommercialPostureEngine(alert_delta_threshold=12.0, debounce_seconds=3.0)

        # 1) 초기 10초 영점 조절: 사용자의 평소 정자세 각도 평균(20.0도)을 기준점으로 등록
        baseline = engine.calibrate_baseline("user-1", [19.0, 20.0, 21.0])
        self.assertEqual(baseline, 20.0)

        # 2) 일시적 움직임(물 마시기: 각도 변화는 15도로 크지만 지속 시간이 1.5초 < 3.0초) -> 오경보 차단(should_alert=False)
        transient = engine.evaluate_frame_with_fallback(
            user_id="user-1",
            webcam_neck_angle=35.0,
            sustained_bad_seconds=1.5,
            iot_imu_pitch=35.0,
        )
        self.assertEqual(transient["mode"], "HYBRID_DUAL")
        self.assertFalse(transient["should_alert"])

        # 3) 세션 도중 IoT 센서가 끊겼을 때(iot_imu_pitch=None) + 3.5초 연속 거북목 -> 세션 중단 없이 WEBCAM_FALLBACK으로 알림!
        fallback = engine.evaluate_frame_with_fallback(
            user_id="user-1",
            webcam_neck_angle=34.0,
            sustained_bad_seconds=3.5,
            iot_imu_pitch=None,
        )
        self.assertEqual(fallback["mode"], "WEBCAM_FALLBACK")
        self.assertEqual(fallback["delta_from_baseline"], 14.0)
        self.assertTrue(fallback["should_alert"])


if __name__ == "__main__":
    unittest.main()
