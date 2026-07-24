import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SignatureDesign } from '@/types';
import { ANIMATION, COLORS } from '@/constants';

interface Props {
  design: SignatureDesign;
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
 * stroke-dasharray/stroke-dashoffset 로 획을 순서대로 그린다.
 * 재생/일시정지/처음부터/배속/스텝(다음 획) 지원.
 */
export default function StrokeAnimator({ design }: Props) {
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);
  const lengths = useRef<number[]>([]);
  const playedTime = useRef(0);
  const lastTs = useRef<number | null>(null);
  const rafId = useRef<number | null>(null);
  const speedRef = useRef(1);

  const [speed, setSpeed] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [currentStroke, setCurrentStroke] = useState(0);

  const strokeCount = design.strokes.length;

  const applyFrame = useCallback(() => {
    const timeline = buildTimeline(lengths.current);
    const t = playedTime.current;
    let active = 0;
    pathRefs.current.forEach((el, i) => {
      if (!el) return;
      const len = lengths.current[i] ?? 0;
      const start = timeline.starts[i] ?? 0;
      const dur = timeline.durations[i] ?? 0;
      let offset: number;
      if (t >= start + dur) {
        offset = 0;
        active = i;
      } else if (t <= start) {
        offset = len;
      } else {
        offset = len * (1 - (t - start) / dur);
        active = i;
      }
      el.style.strokeDashoffset = `${offset}`;
    });
    setCurrentStroke(active);
  }, []);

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
        setCurrentStroke(strokeCount - 1);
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
      // 끝난 상태에서 재생 → 처음부터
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
    setCurrentStroke(0);
    applyFrame();
    setIsPlaying(true);
    stopLoop();
    rafId.current = requestAnimationFrame(tick);
  }, [applyFrame, stopLoop, tick]);

  const stepNext = useCallback(() => {
    pause();
    const timeline = buildTimeline(lengths.current);
    const t = playedTime.current + 1;
    // 현재 시점 이후 가장 가까운 획 종료 지점으로 점프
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

  // 배속 변경
  const changeSpeed = useCallback((s: number) => {
    speedRef.current = s;
    setSpeed(s);
  }, []);

  // 디자인이 바뀌면 길이 재측정 후 자동 재생
  useLayoutEffect(() => {
    lengths.current = pathRefs.current.map((el) => (el ? el.getTotalLength() : 0));
    pathRefs.current.forEach((el, i) => {
      if (!el) return;
      const len = lengths.current[i];
      el.style.strokeDasharray = `${len}`;
      el.style.strokeDashoffset = `${len}`;
    });
    playedTime.current = 0;
    setFinished(false);
    setCurrentStroke(0);
    setIsPlaying(true);
    stopLoop();
    rafId.current = requestAnimationFrame(tick);
    return stopLoop;
    // design.id 기준으로만 재실행
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.id]);

  useEffect(() => stopLoop, [stopLoop]);

  return (
    <div className="stack">
      <div className="stage">
        <svg viewBox={design.viewBox} preserveAspectRatio="xMidYMid meet" aria-label={`${design.styleName} 획순 애니메이션`}>
          {/* 완성 채움: 끝나면 서서히 나타남 */}
          <path
            d={design.fillPath}
            fill={COLORS.ink}
            fillRule="nonzero"
            style={{ opacity: finished ? 1 : 0, transition: 'opacity 0.45s ease' }}
          />
          {/* 획순 outline */}
          {design.strokes.map((stroke, i) => (
            <path
              key={i}
              ref={(el) => (pathRefs.current[i] = el)}
              d={stroke.d}
              fill="none"
              stroke={stroke.kind === 'decoration' ? COLORS.primary : COLORS.ink}
              strokeWidth={design.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ opacity: finished && stroke.kind === 'glyph' ? 0 : 1 }}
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
          {finished ? '완성!' : `${Math.min(currentStroke + 1, strokeCount)} / ${strokeCount} 획`}
        </span>
        <div className="controls__spacer" />
        <div className="dots" aria-hidden>
          {design.strokes.map((_, i) => (
            <span
              key={i}
              className={`dot ${finished || i < currentStroke ? 'is-done' : i === currentStroke ? 'is-current' : ''}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
