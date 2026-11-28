"""상용 서비스(Commercial Product) UX & 신뢰성 고도화 엔진:
1) 개인별 체형/모니터 환경 영점 조절(Personalized Baseline Calibration)
2) 일시적 움직임(물 마시기, 기침) 오경보 방지용 3초 연속 디바운스 필터(Hysteresis Debounce)
3) 세션 도중 IoT 센서 연결이 끊겨도 25분 집중 세션을 날리지 않고 웹캠 단독 추정 모드로 이어가는
   하이브리드 우아한 폴백(Graceful Degradation)
"""


class CommercialPostureEngine:
    """개인별 영점(baseline_angle) 보정, 연속 시간 디바운싱, 센서 끊김 시 하이브리드 폴백을 처리합니다."""

    def __init__(self, alert_delta_threshold=12.0, debounce_seconds=3.0):
        self.alert_delta_threshold = float(alert_delta_threshold)
        self.debounce_seconds = float(debounce_seconds)
        self.user_baselines = {}

    def calibrate_baseline(self, user_id, initial_neck_angles):
        """세션 시작 첫 10초 동안 측정된 바른 자세 각도들의 평균을 해당 사용자의 영점(Baseline)으로 저장합니다."""
        if not initial_neck_angles:
            raise ValueError("영점 조절을 위해 최소 1개 이상의 초기 각도 샘플이 필요합니다.")
        avg_angle = round(sum(float(a) for a in initial_neck_angles) / len(initial_neck_angles), 2)
        self.user_baselines[user_id] = avg_angle
        return avg_angle

    def evaluate_frame_with_fallback(
        self,
        user_id,
        webcam_neck_angle,
        sustained_bad_seconds,
        iot_imu_pitch=None,
    ):
        """개인 영점 대비 각도 변화량(delta)과 연속 지속 시간(sustained_bad_seconds)으로 거북목 알림을 판정하고,
        IoT 센서가 끊겼을 때(iot_imu_pitch is None) 세션을 중단하지 않고 'WEBCAM_FALLBACK' 모드로 폴백합니다.
        """
        baseline = self.user_baselines.get(user_id, 0.0)
        effective_angle = (
            round((float(webcam_neck_angle) * 0.5) + (float(iot_imu_pitch) * 0.5), 2)
            if iot_imu_pitch is not None
            else float(webcam_neck_angle)
        )
        delta = round(abs(effective_angle - baseline), 2)

        # 세션 도중 lot 센서가 끊기면 "WEBCAM_FALLBACK", 정상이면 "HYBRID_DUAL"모드로 설정하고,
        # 개인 영점 대비 각도 변화가 임계값 이상이면서 연속 지속 시간이 3초 이상일 때만 알림을 울림.
        mode = "WEBCAM_FALLBACK" if iot_imu_pitch is None else "HYBRID_DUAL"
        should_alert = (
            delta >= self.alert_delta_threshold
            and float(sustained_bad_seconds) >= self.debounce_seconds
        )

        return {
            "user_id": user_id,
            "mode": mode,
            "delta_from_baseline": delta,
            "should_alert": should_alert,
        }
