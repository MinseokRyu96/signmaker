import { useCallback, useMemo, useRef, useState } from 'react';
import { getStroke } from 'perfect-freehand';
import type { SignatureDesign } from '@/types';
import { COLORS } from '@/constants';
import { resampleGuideElements, scoreWhole, type Pt } from '@/lib/scoring';
import { getSvgPathFromStroke } from '@/lib/freehand';
import { exportUserTracePng, exportUserTraceSvg } from '@/lib/export';

interface Props {
  design: SignatureDesign;
  name: string;
  onComplete: () => void;
}

interface CompletedStroke {
  raw: Pt[];
  d: string;
}

type Phase = 'drawing' | 'result';

type Feedback = { kind: 'success' | 'retry'; text: string; score: number };

/**
 * 실제 서명은 글자 수와 상관없이 한 번에 이어서 쓴다.
 * 그래서 획/글자 단위로 끊어 채점하지 않고, 이름 전체를 한 캔버스에 겹쳐 보여준 뒤
 * 사용자가 펜을 여러 번 뗐다 붙여가며 자유롭게 이어 쓰고 "완료"를 누르면 전체를 한 번에 채점한다.
 */
export default function TracingPractice({ design, name, onComplete }: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const guideRefs = useRef<(SVGPathElement | null)[]>([]);

  const [phase, setPhase] = useState<Phase>('drawing');
  const [completedStrokes, setCompletedStrokes] = useState<CompletedStroke[]>([]);
  const [points, setPoints] = useState<number[][]>([]);
  const [drawing, setDrawing] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [saved, setSaved] = useState<'svg' | 'png' | null>(null);
  const [exporting, setExporting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const diagonal = useMemo(() => Math.hypot(design.width, design.height), [design.width, design.height]);
  const freehandSize = design.strokeWidth * 1.3;
  const hasInk = completedStrokes.length > 0 || points.length > 1;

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
      if (phase !== 'drawing') return;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      const { x, y } = toSvgPoint(e.clientX, e.clientY);
      setDrawing(true);
      setPoints([[x, y, e.pressure || 0.5]]);
    },
    [phase, toSvgPoint],
  );

  const handleMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!drawing) return;
      const { x, y } = toSvgPoint(e.clientX, e.clientY);
      setPoints((prev) => [...prev, [x, y, e.pressure || 0.5]]);
    },
    [drawing, toSvgPoint],
  );

  // 펜을 뗄 때마다(=음절 사이 등) 하나의 스트로크를 확정해 누적한다. 다음 글자로 못 넘어가는 게 아니라
  // 언제든 다시 이어서 그릴 수 있고, 채점은 "완료"를 눌렀을 때 전체를 한 번에 수행한다.
  const handleUp = useCallback(() => {
    if (!drawing) return;
    setDrawing(false);
    if (points.length < 2) {
      setPoints([]);
      return;
    }
    const outline = getStroke(points, { size: freehandSize, thinning: 0.6, smoothing: 0.5, streamline: 0.5, last: true });
    const d = getSvgPathFromStroke(outline);
    const raw: Pt[] = points.map(([x, y]) => ({ x, y }));
    setCompletedStrokes((prev) => [...prev, { raw, d }]);
    setPoints([]);
  }, [drawing, points, freehandSize]);

  const clearAll = useCallback(() => {
    setCompletedStrokes([]);
    setPoints([]);
    setFeedback(null);
    setSaved(null);
    setPhase('drawing');
  }, []);

  const finish = useCallback(() => {
    const guideEls = guideRefs.current.filter((el): el is SVGPathElement => el != null);
    const guidePoints = resampleGuideElements(guideEls, 240);
    const userStrokes = completedStrokes.map((s) => s.raw);
    const result = scoreWhole(userStrokes, guidePoints, diagonal);

    setFeedback(
      result.passed
        ? { kind: 'success', text: '멋져요! 서명을 잘 따라 그렸어요', score: result.score }
        : { kind: 'retry', text: '조금 더 가이드에 가깝게, 끝까지 이어서 그려볼까요?', score: result.score },
    );
    setPhase('result');
  }, [completedStrokes, diagonal]);

  const handleSaveSvg = useCallback(async () => {
    setExporting(true);
    setSaveError(null);
    try {
      await exportUserTraceSvg(
        completedStrokes.map((s) => s.d),
        design.viewBox,
        design.width,
        design.height,
        name,
      );
      setSaved('svg');
    } catch {
      setSaveError('SVG 저장에 실패했어요. 다시 시도해 주세요.');
    } finally {
      setExporting(false);
    }
  }, [completedStrokes, design, name]);

  const handleSavePng = useCallback(async () => {
    setExporting(true);
    setSaveError(null);
    try {
      await exportUserTracePng(
        completedStrokes.map((s) => s.d),
        design.viewBox,
        design.width,
        design.height,
        name,
      );
      setSaved('png');
    } catch {
      setSaveError('PNG 저장에 실패했어요. 다시 시도해 주세요.');
    } finally {
      setExporting(false);
    }
  }, [completedStrokes, design, name]);

  const currentPath = useMemo(() => {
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
          {/* 이름 전체를 트레이싱 페이퍼처럼 옅게 채운 실루엣으로 한 번에 보여준다 */}
          {design.strokes.map((stroke, i) => (
            <path
              key={i}
              ref={(el) => (guideRefs.current[i] = el)}
              d={stroke.d}
              fill={COLORS.guide}
              fillRule="nonzero"
              opacity={0.4}
            />
          ))}
          {/* 완성된 사용자 획 */}
          {completedStrokes.map((s, i) => (
            <path key={i} d={s.d} fill={COLORS.primaryDark} />
          ))}
          {/* 그리는 중인 획 */}
          {currentPath && <path d={currentPath} fill={COLORS.primaryDark} />}
        </svg>
      </div>

      {feedback && phase === 'result' ? (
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
          <span>회색 실루엣을 따라 이름 전체를 한 번에 이어서 그려보세요. 펜을 여러 번 떼도 괜찮아요.</span>
        </div>
      )}

      {phase === 'drawing' && (
        <div className="row">
          <button className="btn btn--ghost btn--sm" onClick={clearAll} disabled={!hasInk}>
            지우기
          </button>
          <button className="btn btn--primary btn--sm" onClick={finish} disabled={completedStrokes.length === 0}>
            완료
          </button>
        </div>
      )}

      {phase === 'result' && (
        <div className="stack">
          <div className="row">
            <button className="btn btn--ghost" onClick={handleSaveSvg} disabled={exporting}>
              {exporting ? '저장 중…' : 'SVG로 저장'}
            </button>
            <button className="btn btn--ghost" onClick={handleSavePng} disabled={exporting}>
              {exporting ? '저장 중…' : 'PNG로 저장'}
            </button>
          </div>
          {saved && <p className="subtle">내가 따라 그린 사인이 저장되었어요.</p>}
          {saveError && <p className="err">{saveError}</p>}
          <div className="row">
            <button className="btn btn--ghost" onClick={clearAll}>
              다시 그리기
            </button>
            <button className="btn btn--primary" onClick={onComplete}>
              다음으로
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
