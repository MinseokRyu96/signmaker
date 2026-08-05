import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ANIMATION, COLORS } from '@/constants';
import { buildSignAnimation } from '@/lib/signStrokes';

interface Props {
  /** 획순 애니메이션으로 "써 내려갈" 이름 */
  name: string;
}

interface Timeline {
  starts: number[];
  durations: number[];
  total: number;
}

function buildTimeline(lengths: number[]): Timeline {
  const starts: number[] = [];
  const durations: number[] = [];
  let cursor = 0;
  lengths.forEach((len, i) => {
    const dur = Math.min(ANIMATION.maxStrokeMs, Math.max(ANIMATION.minStrokeMs, len * ANIMATION.msPerUnit));
    starts[i] = cursor;
    durations[i] = dur;
    cursor += dur + ANIMATION.gapMs;
  });
  return { starts, durations, total: Math.max(0, cursor - ANIMATION.gapMs) };
}

/**
 * 획순 애니메이션 뷰어 (PRD §5.2)
 *
 * signature-animation 기법: 이름을 채우지 않고 필순대로 이어진 중앙선 획으로 두고,
 * stroke-dashoffset를 줄여 펜이 선을 긋듯 "스스로 그려지게" 한다. 영문은 해당 라이브러리의
 * 글자 획을, 한글은 같은 방식을 자모 필순 골격에 적용한다.
 */
export default function StrokeAnimator({ name }: Props) {
  const anim = useMemo(() => buildSignAnimation(name), [name]);
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);
  const lengths = useRef<number[]>([]);
  const playedTime = useRef(0);
  const lastTs = useRef<number | null>(null);
  const rafId = useRef<number | null>(null);
  const speedRef = useRef(1);

  const [speed, setSpeed] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [current, setCurrent] = useState(0);

  const strokeCount = anim.strokes.length;

  const applyFrame = useCallback(() => {
    const timeline = buildTimeline(lengths.current);
    const t = playedTime.current;
    let active = 0;
    anim.strokes.forEach((_, i) => {
      const len = lengths.current[i] ?? 0;
      const start = timeline.starts[i] ?? 0;
      const dur = timeline.durations[i] ?? 0;
      let progress: number;
      if (t >= start + dur) {
        progress = 1;
        active = i;
      } else if (t <= start) {
        progress = 0;
      } else {
        progress = (t - start) / dur;
        active = i;
      }
      const el = pathRefs.current[i];
      if (el) el.style.strokeDashoffset = `${len * (1 - progress)}`;
    });
    setCurrent(active);
  }, [anim.strokes]);

  const stopLoop = useCallback(() => {
    if (rafId.current != null) cancelAnimationFrame(rafId.current);
    rafId.current = null;
    lastTs.current = null;
  }, []);

  const tick = useCallback(
    (ts: number) => {
      if (lastTs.current == null) lastTs.current = ts;
      const delta = ts - lastTs.current;
      lastTs.current = ts;
      playedTime.current += delta * speedRef.current;
      const timeline = buildTimeline(lengths.current);
      if (playedTime.current >= timeline.total) {
        playedTime.current = timeline.total;
        applyFrame();
        stopLoop();
        setIsPlaying(false);
        setFinished(true);
        setCurrent(strokeCount - 1);
        return;
      }
      applyFrame();
      rafId.current = requestAnimationFrame(tick);
    },
    [applyFrame, stopLoop, strokeCount],
  );

  const play = useCallback(() => {
    const timeline = buildTimeline(lengths.current);
    if (playedTime.current >= timeline.total) {
      playedTime.current = 0;
      setFinished(false);
    }
    setIsPlaying(true);
    stopLoop();
    rafId.current = requestAnimationFrame(tick);
  }, [stopLoop, tick]);

  const pause = useCallback(() => {
    setIsPlaying(false);
    stopLoop();
  }, [stopLoop]);

  const restart = useCallback(() => {
    playedTime.current = 0;
    setFinished(false);
    setCurrent(0);
    applyFrame();
    setIsPlaying(true);
    stopLoop();
    rafId.current = requestAnimationFrame(tick);
  }, [applyFrame, stopLoop, tick]);

  const stepNext = useCallback(() => {
    pause();
    const timeline = buildTimeline(lengths.current);
    const t = playedTime.current + 1;
    let target = timeline.total;
    for (let i = 0; i < timeline.starts.length; i++) {
      const end = timeline.starts[i] + timeline.durations[i];
      if (end > t) {
        target = end;
        break;
      }
    }
    playedTime.current = target;
    applyFrame();
    if (target >= timeline.total) setFinished(true);
  }, [applyFrame, pause]);

  const changeSpeed = useCallback((s: number) => {
    speedRef.current = s;
    setSpeed(s);
  }, []);

  useLayoutEffect(() => {
    lengths.current = pathRefs.current.map((el) => {
      if (!el) return 0;
      const len = el.getTotalLength();
      el.style.strokeDasharray = `${len}`;
      el.style.strokeDashoffset = `${len}`;
      return len;
    });
    playedTime.current = 0;
    setFinished(false);
    setCurrent(0);
    applyFrame();
    setIsPlaying(true);
    stopLoop();
    rafId.current = requestAnimationFrame(tick);
    return stopLoop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  useEffect(() => stopLoop, [stopLoop]);

  return (
    <div className="stack">
      <div className="stage">
        <svg viewBox={anim.viewBox} preserveAspectRatio="xMidYMid meet" aria-label="획순 애니메이션">
          {anim.strokes.map((stroke, i) => (
            <path
              key={i}
              ref={(el) => (pathRefs.current[i] = el)}
              d={stroke.d}
              transform={stroke.transform}
              fill="none"
              stroke={COLORS.ink}
              strokeWidth={anim.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </svg>
      </div>

      <div className="controls">
        <button
          className="iconbtn iconbtn--primary"
          onClick={isPlaying ? pause : play}
          aria-label={isPlaying ? '일시정지' : '재생'}
        >
          {isPlaying ? '❚❚' : '▶'}
        </button>
        <button className="iconbtn" onClick={restart} aria-label="처음부터 다시보기">
          ↺
        </button>
        <button className="iconbtn" onClick={stepNext} aria-label="다음 획">
          ⤼
        </button>

        <div className="controls__spacer" />

        <div className="segment" role="group" aria-label="재생 배속">
          {ANIMATION.speeds.map((s) => (
            <button key={s} className={speed === s ? 'is-active' : ''} onClick={() => changeSpeed(s)}>
              {s}x
            </button>
          ))}
        </div>
      </div>

      <div className="controls">
        <span className="progress">
          {finished ? '완성!' : `${Math.min(current + 1, strokeCount)} / ${strokeCount} 획`}
        </span>
        <div className="controls__spacer" />
        <div className="dots" aria-hidden>
          {anim.strokes.map((_, i) => (
            <span
              key={i}
              className={`dot ${finished || i < current ? 'is-done' : i === current ? 'is-current' : ''}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
