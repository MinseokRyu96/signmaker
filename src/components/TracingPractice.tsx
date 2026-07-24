import { useCallback, useMemo, useRef, useState } from 'react';
import { getStroke } from 'perfect-freehand';
import type { SignatureDesign, StrokeScore } from '@/types';
import { COLORS, SCORING } from '@/constants';
import { resamplePathElement, scoreStroke, type Pt } from '@/lib/scoring';
import { getSvgPathFromStroke } from '@/lib/freehand';

interface Props {
  design: SignatureDesign;
  onComplete: () => void;
}

type StrokeStatus = 'todo' | 'passed' | 'skipped';

type Feedback = { kind: 'success' | 'retry'; text: string; score: number } | null;

export default function TracingPractice({ design, onComplete }: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const guideRefs = useRef<(SVGPathElement | null)[]>([]);

  const strokeCount = design.strokes.length;
  const [index, setIndex] = useState(0);
  const [statuses, setStatuses] = useState<StrokeStatus[]>(() => Array(strokeCount).fill('todo'));
  const [points, setPoints] = useState<number[][]>([]);
  const [drawing, setDrawing] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const diagonal = useMemo(() => Math.hypot(design.width, design.height), [design.width, design.height]);
  const freehandSize = design.strokeWidth * 2.2;

  const done = index >= strokeCount;

  const toSvgPoint = useCallback((clientX: number, clientY: number): Pt => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const local = pt.matrixTransform(ctm.inverse());
    return { x: local.x, y: local.y };
  }, []);

  const handleDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (done) return;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      const { x, y } = toSvgPoint(e.clientX, e.clientY);
      setDrawing(true);
      setFeedback(null);
      setPoints([[x, y, e.pressure || 0.5]]);
    },
    [done, toSvgPoint],
  );

  const handleMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!drawing) return;
      const { x, y } = toSvgPoint(e.clientX, e.clientY);
      setPoints((prev) => [...prev, [x, y, e.pressure || 0.5]]);
    },
    [drawing, toSvgPoint],
  );

  const finishStroke = useCallback(
    (advanceIfPass: boolean) => {
      const guideEl = guideRefs.current[index];
      if (!guideEl) return;
      const guidePts = resamplePathElement(guideEl, SCORING.guideSamples);
      const userPts: Pt[] = points.map(([x, y]) => ({ x, y }));
      const result: StrokeScore = scoreStroke(userPts, guidePts, diagonal);

      if (result.passed) {
        setFeedback({ kind: 'success', text: '좋아요! 정확하게 따라 그렸어요', score: result.score });
        setStatuses((prev) => {
          const next = [...prev];
          next[index] = 'passed';
          return next;
        });
        if (advanceIfPass) {
          window.setTimeout(() => {
            setPoints([]);
            setFeedback(null);
            setIndex((i) => {
              const ni = i + 1;
              if (ni >= strokeCount) onComplete();
              return ni;
            });
          }, 700);
        }
      } else {
        setFeedback({
          kind: 'retry',
          text: '거의 다 왔어요! 가이드를 따라 한 번 더 그려볼까요?',
          score: result.score,
        });
      }
    },
    [diagonal, index, onComplete, points, strokeCount],
  );

  const handleUp = useCallback(() => {
    if (!drawing) return;
    setDrawing(false);
    finishStroke(true);
  }, [drawing, finishStroke]);

  const clearCurrent = useCallback(() => {
    setPoints([]);
    setFeedback(null);
  }, []);

  const skipStroke = useCallback(() => {
    setStatuses((prev) => {
      const next = [...prev];
      if (next[index] === 'todo') next[index] = 'skipped';
      return next;
    });
    setPoints([]);
    setFeedback(null);
    setIndex((i) => {
      const ni = i + 1;
      if (ni >= strokeCount) onComplete();
      return ni;
    });
  }, [index, onComplete, strokeCount]);

  const userPath = useMemo(() => {
    if (points.length < 2) return '';
    const outline = getStroke(points, {
      size: freehandSize,
      thinning: 0.6,
      smoothing: 0.5,
      streamline: 0.5,
      last: !drawing,
    });
    return getSvgPathFromStroke(outline);
  }, [points, freehandSize, drawing]);

  return (
    <div className="stack">
      <div className="stage">
        <svg
          ref={svgRef}
          viewBox={design.viewBox}
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          aria-label="사인 따라 그리기 연습 영역"
        >
          {design.strokes.map((stroke, i) => {
            const passed = statuses[i] === 'passed';
            const isCurrent = i === index && !done;
            const stroked = stroke.kind === 'decoration';
            const color = passed ? COLORS.ink : isCurrent ? COLORS.primary : COLORS.guide;
            return (
              <path
                key={i}
                ref={(el) => (guideRefs.current[i] = el)}
                d={stroke.d}
                fill={passed && !stroked ? COLORS.ink : 'none'}
                stroke={color}
                strokeWidth={design.strokeWidth * (isCurrent ? 1.15 : 1)}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={passed ? 1 : isCurrent ? 0.85 : 0.35}
                strokeDasharray={isCurrent ? `${design.strokeWidth * 0.1} ${design.strokeWidth * 1.6}` : undefined}
              />
            );
          })}
          {/* 사용자 입력 잉크 */}
          {userPath && <path d={userPath} fill={COLORS.primaryDark} />}
        </svg>
      </div>

      {feedback ? (
        <div className={`banner ${feedback.kind === 'success' ? 'banner--success' : 'banner--retry'}`}>
          <span className="banner__icon" aria-hidden>
            {feedback.kind === 'success' ? '✓' : '↻'}
          </span>
          <span>
            {feedback.text} <b>({feedback.score}점)</b>
          </span>
        </div>
      ) : (
        <div className="banner banner--info">
          <span className="banner__icon" aria-hidden>
            ✏️
          </span>
          <span>
            {done
              ? '모든 획을 완성했어요!'
              : `파란색 가이드 획을 손가락으로 따라 그려보세요 (${index + 1}/${strokeCount})`}
          </span>
        </div>
      )}

      <div className="controls">
        <span className="progress">{Math.min(index + (done ? 0 : 1), strokeCount)} / {strokeCount} 획</span>
        <div className="controls__spacer" />
        <div className="dots" aria-hidden>
          {design.strokes.map((_, i) => (
            <span
              key={i}
              className={`dot ${statuses[i] === 'passed' ? 'is-done' : i === index && !done ? 'is-current' : ''}`}
            />
          ))}
        </div>
      </div>

      {!done && (
        <div className="row">
          <button className="btn btn--ghost btn--sm" onClick={clearCurrent}>
            다시 그리기
          </button>
          <button className="btn btn--ghost btn--sm" onClick={skipStroke}>
            이 획 건너뛰기
          </button>
        </div>
      )}
    </div>
  );
}
