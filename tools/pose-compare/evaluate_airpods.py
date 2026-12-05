"""AirPods-only and camera + AirPods judgement on one recorded session, next to camera-only.

One recording gives all three modes, so they are compared on the same person and movements:
  - camera only  : judge.py (same rules as the service, policy camera thresholds)
  - AirPods only : head flexion from the AirPods pitch, policy thresholds_deg (15° / 30°)
  - both         : ai/src/decision.ts changeWindow — forward shift from the camera, head drop from
                   AirPods when it has data in that window, otherwise from the camera ear/nose height
Nothing here changes the service. Thresholds are not tuned on this data (1–2 people).

Folder layout (git-ignored, e.g. .data/test-d/):
  P06_s1.csv                  segments from tools/record-guide (?script=airpods)
  cache/P06_s1.landmarks.csv  browser landmarks from tools/record-guide
  P06_s1.airpods.csv          tools/airpods-helper --record (helper_monotonic_ms, pitch_rad, ...)
  P06_s1_side_cva_segments.csv (optional) tools/cva-label summary → side CVA reference

Syncing the AirPods clock to the laptop video: the session starts with a double nod after the beep.
The nod (and every later head drop) moves the nose down in the video and changes the pitch, so the
offset is the lag with the strongest correlation between the nose height and the pitch (10 Hz).
The sign of that correlation also gives the pitch sign when --sign is not given. Check the printed
correlation; below 0.5 give --offset-ms by hand (helper ms at video time 0).

python tools/pose-compare/evaluate_airpods.py --data-dir .data/test-d [--sign -1] [--only P06_s1]

Results (derived values only: levels, angles, no landmarks or raw pitch) go to <data-dir>/results/.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
from dataclasses import asdict, dataclass
from itertools import pairwise
from pathlib import Path

import evaluate_segments as ev
import judge

STEP_MS = 100  # resampling step for the sync search
MAX_FLEXION_DEG = 90.0  # ai/src/head-motion.ts
MIN_WINDOW_SHARE = 0.5  # frontend/.../airpods/airpods-link.ts
MODES = ("camera", "airpods", "combined")
MODE_NAMES = {"camera": "카메라만", "airpods": "AirPods만", "combined": "둘 다"}


# ---------------------------------------------------------------- AirPods samples


@dataclass
class PitchSample:
    t_ms: float  # helper clock (or video clock after shifting)
    pitch_rad: float


def read_airpods(path: Path) -> list[PitchSample]:
    out = []
    with Path(path).open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            try:
                t, p = float(row["helper_monotonic_ms"]), float(row["pitch_rad"])
            except (KeyError, TypeError, ValueError):
                continue
            if math.isfinite(t) and math.isfinite(p):
                out.append(PitchSample(t, p))
    out.sort(key=lambda s: s.t_ms)
    return out


def sample_rate_hz(samples: list[PitchSample]) -> float | None:
    gaps = [b.t_ms - a.t_ms for a, b in pairwise(samples) if b.t_ms > a.t_ms]
    if not gaps:
        return None
    return 1000.0 / judge.median(gaps)


# ---------------------------------------------------------------- clock sync


def nose_series(frames: list[judge.Frame]) -> list[tuple[float, float]]:
    """(video ms, nose y in 0..1) for frames with a nose point, whatever the quality."""
    out = []
    for f in frames:
        nose = (f.landmarks or {}).get("nose")
        if nose is not None:
            out.append((f.t_ms, nose.y))
    return out


@dataclass
class Sync:
    offset_ms: float  # helper ms at video time 0  (video_ms = helper_ms - offset_ms)
    correlation: float  # signed Pearson r at the chosen lag (nose down vs pitch)
    sign: int  # pitch sign so that a head drop is positive
    source: str  # "auto" or "manual"


def find_sync(
    nose: list[tuple[float, float]],
    pitch: list[PitchSample],
    sign: int | None = None,
    step_ms: int = STEP_MS,
) -> Sync:
    """Lag of the AirPods pitch against the video nose height with the strongest correlation.

    The AirPods recording must cover the whole video (start the helper first, stop it last).
    With a known sign the lag maximizes sign·r; otherwise |r|, and the sign of r gives the sign.
    """
    import numpy as np

    if len(nose) < 20 or len(pitch) < 20:
        raise ValueError("동기화에 쓸 코 위치나 AirPods 값이 너무 적어요")
    vt = np.array([t for t, _ in nose])
    vy = np.array([y for _, y in nose])
    grid_v = np.arange(vt[0], vt[-1], step_ms)
    cam = np.interp(grid_v, vt, vy)
    at = np.array([s.t_ms for s in pitch])
    ap = np.array([s.pitch_rad for s in pitch])
    grid_a = np.arange(at[0], at[-1], step_ms)
    air = np.interp(grid_a, at, ap)
    n = len(cam)
    if len(air) < n:
        raise ValueError(
            "AirPods 기록이 노트북 영상보다 짧아요. 도우미를 먼저 켜고 나중에 끄거나 --offset-ms를 주세요"
        )
    c = (cam - cam.mean()) / (cam.std() or 1.0)
    dot = np.correlate(air, c, mode="valid")  # sum over window of air * c
    csum = np.concatenate([[0.0], np.cumsum(air)])
    csum2 = np.concatenate([[0.0], np.cumsum(air * air)])
    mean = (csum[n:] - csum[:-n]) / n
    var = (csum2[n:] - csum2[:-n]) / n - mean * mean
    std = np.sqrt(np.clip(var, 1e-18, None))
    r = dot / (n * std)
    score = r * sign if sign in (1, -1) else np.abs(r)
    k = int(np.argmax(score))
    best = float(r[k])
    chosen = sign if sign in (1, -1) else (1 if best >= 0 else -1)
    offset = float(grid_a[k] - grid_v[0])
    return Sync(offset, round(best, 3), chosen, "auto")


# ---------------------------------------------------------------- head flexion per window


def pitch_baseline(
    samples: list[PitchSample],
    start_ms: float,
    end_ms: float,
    duration_ms: float = 3000,
    min_samples: int = 10,
    tolerance_deg: float = 3.0,
    max_gap_ms: float = 500,
) -> float | None:
    """ai/src/airpods-calibration.ts advancePitchCalibration over the baseline segment."""
    run: list[PitchSample] = []
    for s in (x for x in samples if start_ms <= x.t_ms <= end_ms):
        if run and s.t_ms - run[-1].t_ms > max_gap_ms:
            run = [s]
            continue
        if run:
            center = judge.median([x.pitch_rad for x in run])
            if abs(math.degrees(s.pitch_rad - center)) > tolerance_deg:
                run = [s]
                continue
        run.append(s)
        if run[-1].t_ms - run[0].t_ms >= duration_ms and len(run) >= min_samples:
            return judge.median([x.pitch_rad for x in run])
    return None


def head_flexion_deg(pitch_rad: float, baseline_rad: float, sign: int) -> float | None:
    """ai/src/head-motion.ts headFlexionDeg: negative → 0, beyond 90° → invalid."""
    deg = sign * (pitch_rad - baseline_rad) * 180 / math.pi
    if deg > MAX_FLEXION_DEG + 1e-9:
        return None
    return min(MAX_FLEXION_DEG, max(0.0, deg))


def head_per_window(
    samples: list[PitchSample],
    baseline_rad: float,
    sign: int,
    rate_hz: float,
    n_windows: int,
) -> list[float | None]:
    """airpods-link.ts observe(): median pitch of the window, null when fewer than half the samples."""
    expected = rate_hz
    need = max(3, expected * MIN_WINDOW_SHARE)
    buckets: list[list[float]] = [[] for _ in range(n_windows)]
    for s in samples:
        k = int(s.t_ms // 1000)
        if 0 <= k < n_windows:
            buckets[k].append(s.pitch_rad)
    return [
        head_flexion_deg(judge.median(b), baseline_rad, sign)
        if len(b) >= need
        else None
        for b in buckets
    ]


# ---------------------------------------------------------------- the three modes


def airpods_window(
    cam: judge.WindowResult, head: float | None, band
) -> judge.WindowResult:
    if head is None:
        return judge.WindowResult(cam.start_ms, 0, 0.0, False, "no_sensor")
    level = judge.level_above(head, band)
    return judge.WindowResult(
        cam.start_ms,
        0,
        1.0,
        True,
        "",
        None,
        None,
        None,
        level,
        "head_down" if level != "normal" else "",
    )


def combined_window(
    cam: judge.WindowResult, head: float | None, band, t: judge.Thresholds
) -> judge.WindowResult:
    """decision.ts changeWindow: forward from the camera, drop from AirPods (camera if none)."""
    if not cam.ok and head is None:
        return judge.WindowResult(
            cam.start_ms, cam.frames, cam.coverage, False, cam.reason
        )
    forward = judge.level_above(cam.r_change, t.forward) if cam.ok else "normal"
    if head is not None:
        drop = judge.level_above(head, band)
    else:
        drop = judge.worst(
            judge.level_below(cam.h_change, t.drop),
            "normal"
            if cam.n_change is None
            else judge.level_below(cam.n_change, t.nose_drop),
        )
    return judge.WindowResult(
        cam.start_ms,
        cam.frames,
        cam.coverage,
        True,
        "",
        cam.r_change if cam.ok else None,
        cam.h_change if cam.ok else None,
        cam.n_change if cam.ok else None,
        judge.worst(forward, drop),
        judge.posture_type_of(forward, drop),
    )


# ---------------------------------------------------------------- side CVA reference


def read_cva_summary(path: Path) -> list[dict]:
    with Path(path).open(encoding="utf-8-sig", newline="") as f:
        return [r for r in csv.DictReader(f) if (r.get("label") or "") != "free"]


def cva_truth(segments: list[judge.Segment], rows: list[dict]) -> list[str | None]:
    """Per segment: normal / caution / high from ΔCVA against the nearby upright segments.

    Same rule as the camera check: CVA drop < 5° normal, 5–10° caution, ≥ 10° high. A segment with
    side stickers found in fewer than half of its frames gets None (not used).
    """
    if len(rows) != len(segments) or any(
        (r.get("label") or "") != s.label for r, s in zip(rows, segments)
    ):
        raise ValueError("측면 CVA 구간 수·이름이 구간표와 달라요")

    def value(r: dict) -> float | None:
        try:
            frames, valid = int(r["frames"]), int(r["sticker_valid"])
            cva = float(r["sticker_median"])
        except (KeyError, TypeError, ValueError):
            return None
        return (
            cva if frames > 0 and valid * 2 >= frames and math.isfinite(cva) else None
        )

    cvas = [value(r) for r in rows]
    out: list[str | None] = []
    for i, seg in enumerate(segments):
        if cvas[i] is None:
            out.append(None)
            continue
        before = next(
            (
                cvas[j]
                for j in range(i - 1, -1, -1)
                if segments[j].label == "upright" and cvas[j] is not None
            ),
            None,
        )
        after = next(
            (
                cvas[j]
                for j in range(i + 1, len(segments))
                if segments[j].label == "upright" and cvas[j] is not None
            ),
            None,
        )
        refs = [v for v in (before, after) if v is not None]
        if seg.label == "upright" or not refs:
            out.append("normal" if seg.label == "upright" else None)
            continue
        drop = sum(refs) / len(refs) - cvas[i]
        out.append("high" if drop >= 10 else "caution" if drop >= 5 else "normal")
    return out


# ---------------------------------------------------------------- scoring


@dataclass
class ModeScore:
    risk: int = 0
    detected: int = 0
    risk_unknown: int = 0
    by_label: dict = None  # label → [detected, known]
    normal: int = 0
    normal_fp: int = 0
    trunk: int = 0
    trunk_fp: int = 0
    windows: int = 0
    unknown_windows: int = 0

    def __post_init__(self):
        if self.by_label is None:
            self.by_label = {lb: [0, 0] for lb in judge.RISK_LABELS}

    def add(self, o: ModeScore) -> None:
        for k in (
            "risk",
            "detected",
            "risk_unknown",
            "normal",
            "normal_fp",
            "trunk",
            "trunk_fp",
            "windows",
            "unknown_windows",
        ):
            setattr(self, k, getattr(self, k) + getattr(o, k))
        for lb, (d, n) in o.by_label.items():
            self.by_label[lb][0] += d
            self.by_label[lb][1] += n


def score_mode(
    segments: list[judge.Segment],
    windows: list[judge.WindowResult],
    truth: list[str | None] | None = None,
) -> ModeScore:
    """Truth = instructed labels, or side CVA stages when `truth` is given.

    `turn` segments are left out (head turns are not a neck posture). `trunk_lean` segments are a
    separate false-positive count: the neck is told to stay still while the trunk moves.
    """
    sc = ModeScore()
    for i, seg in enumerate(segments):
        if i == 0 or seg.label == "turn":
            continue
        r = judge.aggregate_segment(seg, windows)
        known = r.level not in ("unknown", "too_short")
        flagged = r.level in ("caution", "high")
        if r.level != "too_short":
            sc.windows += r.windows
            sc.unknown_windows += r.unknown_windows
        if seg.label == "trunk_lean":
            if known:
                sc.trunk += 1
                sc.trunk_fp += flagged
            continue
        if truth is None:
            is_risk = seg.label in judge.RISK_LABELS
        else:
            if truth[i] is None:
                continue
            is_risk = truth[i] in ("caution", "high")
        if is_risk:
            if not known:
                sc.risk_unknown += 1
                continue
            sc.risk += 1
            sc.detected += flagged
            if seg.label in sc.by_label:
                sc.by_label[seg.label][0] += flagged
                sc.by_label[seg.label][1] += 1
        elif known:
            sc.normal += 1
            sc.normal_fp += flagged
    return sc


# ---------------------------------------------------------------- one session


def evaluate_session(
    frames: list[judge.Frame],
    segments: list[judge.Segment],
    pitch: list[PitchSample],
    policy: Path,
    sign: int | None = None,
    offset_ms: float | None = None,
    cva_rows: list[dict] | None = None,
) -> dict:
    cam_res = ev.evaluate(frames, segments, policy)
    if "error" in cam_res:
        return {"error": cam_res["error"]}
    thresholds, *_ = judge.load_policy(policy)
    deg = json.loads(Path(policy).read_text(encoding="utf-8"))["thresholds_deg"]
    band = (deg["caution"], deg["high"])

    if offset_ms is None:
        sync = find_sync(nose_series(frames), pitch, sign)
    else:
        sync = Sync(offset_ms, float("nan"), sign or 1, "manual")
    shifted = [PitchSample(s.t_ms - sync.offset_ms, s.pitch_rad) for s in pitch]
    base = segments[0]
    baseline = pitch_baseline(shifted, base.start_s * 1000, base.end_s * 1000)
    if baseline is None:
        return {
            "error": "기준 자세 구간에서 AirPods 값이 3초 동안 안정된 구간을 못 찾았어요",
            "sync": asdict(sync),
        }
    rate = sample_rate_hz(pitch) or 0
    cam_windows: list[judge.WindowResult] = cam_res["windows"]
    heads = head_per_window(shifted, baseline, sync.sign, rate, len(cam_windows))
    windows = {
        "camera": cam_windows,
        "airpods": [airpods_window(w, h, band) for w, h in zip(cam_windows, heads)],
        "combined": [
            combined_window(w, h, band, thresholds) for w, h in zip(cam_windows, heads)
        ],
    }
    truths = {"instructed": None}
    if cva_rows is not None:
        truths["side_cva"] = cva_truth(segments, cva_rows)
    scores = {
        tname: {m: score_mode(segments, windows[m], truth) for m in MODES}
        for tname, truth in truths.items()
    }
    trunk_heads = []
    for seg in segments:
        if seg.label == "trunk_lean":
            vals = [
                h
                for w, h in zip(cam_windows, heads)
                if h is not None
                and w.start_ms >= seg.start_s * 1000
                and w.start_ms + 1000 <= seg.end_s * 1000
            ]
            trunk_heads.append(
                {
                    "note": seg.note,
                    "head_deg_median": round(judge.median(vals), 1) if vals else None,
                }
            )
    return {
        "policy_id": thresholds.policy_id,
        "airpods_band_deg": band,
        "sync": asdict(sync),
        "airpods_rate_hz": round(rate, 1),
        "airpods_windows_with_data": sum(h is not None for h in heads),
        "windows": len(cam_windows),
        "trunk_lean_head_deg": trunk_heads,
        "scores": {t: {m: asdict(s) for m, s in v.items()} for t, v in scores.items()},
        "_scores": scores,
    }


# ---------------------------------------------------------------- report


def pct(a: int, b: int) -> str:
    return f"{a}/{b}" + (f" ({a / b:.0%})" if b else "")


def print_scores(title: str, scores: dict) -> None:
    print(f"  [{title}]")
    print(f"  {'':22}" + "".join(f"{MODE_NAMES[m]:>16}" for m in MODES))
    rows = [
        ("위험 자세 재현율", lambda s: pct(s.detected, s.risk)),
        ("└ 턱 내밀기", lambda s: pct(*s.by_label["chin_forward"])),
        ("└ 고개 숙임", lambda s: pct(*s.by_label["head_down"])),
        ("└ 복합", lambda s: pct(*s.by_label["combined"])),
        ("위험 구간 판단 불가", lambda s: str(s.risk_unknown)),
        ("정상 구간 오탐", lambda s: pct(s.normal_fp, s.normal)),
        ("몸통 움직임 오탐", lambda s: pct(s.trunk_fp, s.trunk)),
        ("판단 불가 창", lambda s: pct(s.unknown_windows, s.windows)),
    ]
    for name, fn in rows:
        print(f"  {name:22}" + "".join(f"{fn(scores[m]):>16}" for m in MODES))


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--data-dir", type=Path, default=Path(".data/test-d"))
    ap.add_argument("--policy", type=Path, default=Path("ai/src/policy.json"))
    ap.add_argument(
        "--sign", type=int, choices=(1, -1), help="축 확인으로 정한 pitch 부호"
    )
    ap.add_argument(
        "--offset-ms",
        type=float,
        help="영상 0초일 때 도우미 시각(ms), 자동 동기화 대신",
    )
    ap.add_argument("--cva-dir", type=Path, default=Path(".data/cva"))
    ap.add_argument("--only", nargs="*")
    args = ap.parse_args()

    out_dir = args.data_dir / "results"
    out_dir.mkdir(parents=True, exist_ok=True)
    totals: dict = {}
    for air_path in sorted(args.data_dir.glob("*.airpods.csv")):
        sid = air_path.name[: -len(".airpods.csv")]
        if args.only and sid not in args.only:
            continue
        seg_path = args.data_dir / f"{sid}.csv"
        cache = args.data_dir / "cache" / f"{sid}.landmarks.csv"
        if not seg_path.exists() or not cache.exists():
            print(
                f"{sid}: 구간표({seg_path.name})나 관절점({cache}) 파일이 없어 건너뜀"
            )
            continue
        cva_path = args.cva_dir / f"{sid}_side_cva_segments.csv"
        res = evaluate_session(
            ev.load_cache(cache),
            judge.read_segments(seg_path),
            read_airpods(air_path),
            args.policy,
            args.sign,
            args.offset_ms,
            read_cva_summary(cva_path) if cva_path.exists() else None,
        )
        print(f"\n== {sid}")
        if "error" in res:
            print(f"  {res['error']}")
            continue
        s = res["sync"]
        print(
            f"  동기화: {s['source']}, offset {s['offset_ms']:.0f} ms, 상관 {s['correlation']}, "
            f"부호 {s['sign']:+d}"
            + (
                "  ← 0.5 미만이면 --offset-ms로 확인"
                if s["source"] == "auto" and abs(s["correlation"]) < 0.5
                else ""
            )
        )
        print(
            f"  AirPods {res['airpods_rate_hz']} Hz, 값이 있는 창 "
            f"{res['airpods_windows_with_data']}/{res['windows']}"
        )
        for t in res["trunk_lean_head_deg"]:
            print(
                f"  몸통 움직임 '{t['note']}': AirPods 숙임 각도 중앙값 {t['head_deg_median']}°"
            )
        for tname, scores in res["_scores"].items():
            print_scores(
                "정답 = 지시 자세" if tname == "instructed" else "정답 = 측면 CVA",
                scores,
            )
            agg = totals.setdefault(tname, {m: ModeScore() for m in MODES})
            for m in MODES:
                agg[m].add(scores[m])
        res.pop("_scores")
        (out_dir / f"airpods_{sid}.json").write_text(
            json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    if len(list(args.data_dir.glob("*.airpods.csv"))) > 1:
        print("\n== 합계")
        for tname, scores in totals.items():
            print_scores(
                "정답 = 지시 자세" if tname == "instructed" else "정답 = 측면 CVA",
                scores,
            )


if __name__ == "__main__":
    main()
