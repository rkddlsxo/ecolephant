"""Tests for evaluate_airpods.py on a synthetic session (no video, no device)."""

from __future__ import annotations

import math
from pathlib import Path

import evaluate_airpods as ea
import judge
import pytest

POLICY = Path(__file__).resolve().parents[2] / "ai" / "src" / "policy.json"
FPS = 15
OFFSET = 123_456.0  # helper ms at video time 0

# (label, start s, end s, note) — like a short record-guide plan
SEGMENTS = [
    judge.Segment("upright", 6, 16, "기준"),
    judge.Segment("chin_forward", 19, 29, "확실히"),
    judge.Segment("upright", 32, 42),
    judge.Segment("head_down", 45, 55, "크게"),
    judge.Segment("upright", 58, 68),
    judge.Segment("trunk_lean", 71, 81, "몸통 앞으로"),
    judge.Segment("upright", 84, 94),
]
END_S = 96


def posture_at(t_s: float) -> str:
    for seg in SEGMENTS:
        if seg.start_s - 2 <= t_s < seg.end_s:  # hold + most of the preparation
            return seg.label
    return "upright"


def nod_at(t_s: float) -> float:
    """Double nod right after the beep (2 s): 0..1 head drop."""
    return max(0.0, math.sin((t_s - 2.2) * math.pi / 0.5)) if 2.2 <= t_s < 3.2 else 0.0


def lm(x: float, y: float) -> judge.Landmark:
    return judge.Landmark(x, y, 0.95)


def frame(t_ms: float) -> judge.Frame:
    t = t_ms / 1000
    p = posture_at(t)
    drop = 0.12 if p == "head_down" else 0.0
    drop += 0.06 * nod_at(t)
    half_face = 0.065 if p == "chin_forward" else 0.05  # face looks bigger
    ear_y = 0.40 + drop
    points = {
        "nose": lm(0.5, 0.42 + drop * 1.6),
        "left_ear": lm(0.5 + half_face, ear_y),
        "right_ear": lm(0.5 - half_face, ear_y),
        "left_shoulder": lm(0.65, 0.70),
        "right_shoulder": lm(0.35, 0.70),
    }
    return judge.Frame(t_ms, 1280, 720, points)


def frames() -> list[judge.Frame]:
    return [frame(i * 1000 / FPS) for i in range(int(END_S * FPS))]


def pitch_samples(
    sign: int = -1, start_before_s: float = 30, rate: float = 25
) -> list[ea.PitchSample]:
    """AirPods: head drop and trunk lean tilt the head; chin forward barely does."""
    out = []
    base = 0.2
    t = -start_before_s
    while t < END_S + 20:
        p = posture_at(t)
        flex_deg = {"head_down": 35.0, "trunk_lean": 20.0, "chin_forward": 2.0}.get(
            p, 0.0
        )
        flex_deg += 25.0 * nod_at(t)
        out.append(
            ea.PitchSample(t * 1000 + OFFSET, base + sign * math.radians(flex_deg))
        )
        t += 1 / rate
    return out


def test_sync_finds_offset_and_sign():
    sync = ea.find_sync(ea.nose_series(frames()), pitch_samples(sign=-1))
    assert sync.sign == -1
    assert abs(sync.offset_ms - OFFSET) <= ea.STEP_MS
    assert sync.correlation < -0.8
    known = ea.find_sync(ea.nose_series(frames()), pitch_samples(sign=1), sign=1)
    assert known.sign == 1 and abs(known.offset_ms - OFFSET) <= ea.STEP_MS


def test_sync_needs_airpods_covering_the_video():
    short = [s for s in pitch_samples() if s.t_ms - OFFSET < 40_000]
    with pytest.raises(ValueError, match="짧아요"):
        ea.find_sync(ea.nose_series(frames()), short)


def test_pitch_baseline_and_flexion_follow_the_service():
    samples = [
        ea.PitchSample(t * 40.0, 0.3 + (0.5 if t < 10 else 0.0)) for t in range(200)
    ]
    # moving at first, then still: baseline is the still part
    assert ea.pitch_baseline(samples, 0, 8000) == pytest.approx(0.3)
    assert ea.pitch_baseline(samples[:60], 0, 2400) is None  # never 3 s
    assert ea.head_flexion_deg(0.3 + math.radians(20), 0.3, 1) == pytest.approx(20)
    assert ea.head_flexion_deg(0.3 - math.radians(20), 0.3, 1) == 0.0
    assert ea.head_flexion_deg(0.3 - math.radians(20), 0.3, -1) == pytest.approx(20)
    assert ea.head_flexion_deg(0.3 + math.radians(95), 0.3, 1) is None


def test_head_per_window_needs_half_the_samples():
    samples = [ea.PitchSample(t * 40.0, 0.0) for t in range(25)]  # 1 s at 25 Hz
    samples += [
        ea.PitchSample(1000 + t * 200.0, 0.0) for t in range(5)
    ]  # sparse 2nd second
    heads = ea.head_per_window(samples, 0.0, 1, 25.0, 3)
    assert heads == [0.0, None, None]


def test_three_modes_on_the_same_session():
    res = ea.evaluate_session(frames(), SEGMENTS, pitch_samples(sign=-1), POLICY)
    assert "error" not in res, res
    assert res["sync"]["sign"] == -1
    s = res["_scores"]["instructed"]
    cam, air, both = s["camera"], s["airpods"], s["combined"]
    # camera: catches both postures, ignores the trunk lean
    assert (cam.detected, cam.risk) == (2, 2)
    assert (cam.trunk_fp, cam.trunk) == (0, 1)
    # AirPods: catches the head drop only, and reacts to the trunk lean (20° ≥ 15°)
    assert air.by_label["head_down"] == [1, 1]
    assert air.by_label["chin_forward"] == [0, 1]
    assert (air.trunk_fp, air.trunk) == (1, 1)
    assert res["trunk_lean_head_deg"][0]["head_deg_median"] == pytest.approx(20, abs=1)
    # both: forward shift from the camera, head drop from AirPods (so the trunk lean shows too)
    assert (both.detected, both.risk) == (2, 2)
    assert (both.trunk_fp, both.trunk) == (1, 1)
    assert cam.normal_fp == air.normal_fp == both.normal_fp == 0


def test_combined_falls_back_to_the_camera_drop_without_airpods():
    t, *_ = judge.load_policy(POLICY)
    cam = judge.WindowResult(0, 15, 1.0, True, "", 0.0, -0.2, None, "high", "head_down")
    w = ea.combined_window(cam, None, (15, 30), t)
    assert (w.ok, w.level, w.posture_type) == (True, "high", "head_down")
    # AirPods present: its angle decides the drop, the camera drop is not used
    w = ea.combined_window(cam, 5.0, (15, 30), t)
    assert w.level == "normal"
    # camera unusable, AirPods present: still judged (airpods-link.ts)
    bad = judge.WindowResult(0, 15, 0.2, False, "motion")
    w = ea.combined_window(bad, 20.0, (15, 30), t)
    assert (w.ok, w.level) == (True, "caution")
    assert not ea.combined_window(bad, None, (15, 30), t).ok


def cva_row(label: str, cva: float | None, frames: int = 100, valid: int = 90) -> dict:
    return {
        "label": label,
        "frames": str(frames),
        "sticker_valid": str(valid),
        "sticker_median": "" if cva is None else str(cva),
    }


def test_side_cva_truth():
    rows = [
        cva_row("upright", 50),
        cva_row("chin_forward", 47),
        cva_row("upright", 50),
        cva_row("head_down", 38),
        cva_row("upright", 50),
        cva_row("trunk_lean", 44),
        cva_row("upright", 50, valid=10),
    ]
    truth = ea.cva_truth(SEGMENTS, rows)
    assert truth == ["normal", "normal", "normal", "high", "normal", "caution", None]
    res = ea.evaluate_session(
        frames(), SEGMENTS, pitch_samples(), POLICY, cva_rows=rows
    )
    cam = res["_scores"]["side_cva"]["camera"]
    # chin forward with only 3° CVA drop counts as a normal segment here
    assert (cam.risk, cam.normal) == (1, 3)
    with pytest.raises(ValueError):
        ea.cva_truth(SEGMENTS, rows[:-1])
