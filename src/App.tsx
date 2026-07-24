import { useCallback, useMemo, useState } from 'react';
import type { SignatureDesign } from './types';
import { generateDesigns } from './lib/signature';
import { exportPng, exportSvg } from './lib/export';
import NameInput from './components/NameInput';
import DesignCard from './components/DesignCard';
import StrokeAnimator from './components/StrokeAnimator';
import TracingPractice from './components/TracingPractice';
import SignatureThumb from './components/SignatureThumb';

type Step = 'input' | 'generating' | 'gallery' | 'animation' | 'practice' | 'done';

const STEP_TITLES: Record<Step, string> = {
  input: 'AI 사인 제작기',
  generating: '시안 생성 중',
  gallery: '시안 선택',
  animation: '획순 애니메이션',
  practice: '따라 그리기 연습',
  done: '완성',
};

export default function App() {
  const [step, setStep] = useState<Step>('input');
  const [name, setName] = useState('');
  const [designs, setDesigns] = useState<SignatureDesign[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const selected = useMemo(
    () => designs.find((d) => d.id === selectedId) ?? null,
    [designs, selectedId],
  );

  const handleGenerate = useCallback(async (value: string) => {
    setError(null);
    setName(value);
    setStep('generating');
    try {
      const result = await generateDesigns(value);
      setDesigns(result);
      setSelectedId(result[0]?.id ?? null);
      setStep('gallery');
    } catch (e) {
      setError(e instanceof Error ? e.message : '시안 생성에 실패했어요. 다시 시도해 주세요.');
      setStep('input');
    }
  }, []);

  const goBack = useCallback(() => {
    setStep((s) => {
      switch (s) {
        case 'gallery':
          return 'input';
        case 'animation':
          return 'gallery';
        case 'practice':
          return 'animation';
        case 'done':
          return 'animation';
        default:
          return s;
      }
    });
  }, []);

  const handleExportSvg = useCallback(() => {
    if (selected) exportSvg(selected, name);
  }, [selected, name]);

  const handleExportPng = useCallback(async () => {
    if (!selected) return;
    setExporting(true);
    try {
      await exportPng(selected, name);
    } finally {
      setExporting(false);
    }
  }, [selected, name]);

  const showBack = step !== 'input' && step !== 'generating';

  return (
    <div className="app">
      <header className="app__header">
        {showBack && (
          <button className="app__back" onClick={goBack} aria-label="뒤로">
            ‹
          </button>
        )}
        <h1 className="app__title">{STEP_TITLES[step]}</h1>
      </header>

      <main className="app__body">
        {step === 'input' && (
          <NameInput initialValue={name} loading={false} error={error} onSubmit={handleGenerate} />
        )}

        {step === 'generating' && (
          <div className="loading">
            <div className="spinner" />
            <p className="subtle">
              <b>{name}</b> 님의 사인을 만들고 있어요…
            </p>
          </div>
        )}

        {step === 'gallery' && (
          <div className="stack" style={{ gap: 16 }}>
            <div className="stack" style={{ gap: 4 }}>
              <h2 className="h1">마음에 드는 시안을 골라주세요</h2>
              <p className="subtle">시안을 선택하면 획순 애니메이션을 볼 수 있어요.</p>
            </div>
            <div className="gallery">
              {designs.map((d) => (
                <DesignCard
                  key={d.id}
                  design={d}
                  selected={d.id === selectedId}
                  onSelect={() => setSelectedId(d.id)}
                />
              ))}
            </div>
            <div className="stack">
              <button
                className="btn btn--primary btn--block"
                disabled={!selected}
                onClick={() => setStep('animation')}
              >
                획순 애니메이션 보기
              </button>
              <button className="btn btn--ghost btn--block" onClick={() => setStep('input')}>
                다른 이름으로 만들기
              </button>
            </div>
          </div>
        )}

        {step === 'animation' && selected && (
          <div className="stack" style={{ gap: 16 }}>
            <div className="stack" style={{ gap: 4 }}>
              <h2 className="h1">{selected.styleName}</h2>
              <p className="subtle">획이 그려지는 순서를 확인해보세요.</p>
            </div>
            <StrokeAnimator design={selected} />
            <div className="stack">
              <button className="btn btn--primary btn--block" onClick={() => setStep('practice')}>
                따라 그리기 연습하기
              </button>
              <button className="btn btn--ghost btn--block" onClick={() => setStep('done')}>
                저장 / 다운로드
              </button>
            </div>
          </div>
        )}

        {step === 'practice' && selected && (
          <div className="stack" style={{ gap: 16 }}>
            <div className="stack" style={{ gap: 4 }}>
              <h2 className="h1">사인 따라 그리기</h2>
              <p className="subtle">가이드 획을 따라 그리면 획별로 채점해드려요.</p>
            </div>
            <TracingPractice design={selected} onComplete={() => setStep('done')} />
          </div>
        )}

        {step === 'done' && selected && (
          <div className="stack" style={{ gap: 16 }}>
            <div className="banner banner--success">
              <span className="banner__icon" aria-hidden>
                🎉
              </span>
              <span>사인이 완성되었어요! 워터마크 없이 저장할 수 있어요.</span>
            </div>
            <div className="stage">
              <SignatureThumb design={selected} />
            </div>
            <div className="stack">
              <div className="row">
                <button className="btn btn--primary" onClick={handleExportSvg}>
                  SVG 저장
                </button>
                <button className="btn btn--primary" onClick={handleExportPng} disabled={exporting}>
                  {exporting ? '변환 중…' : 'PNG 저장'}
                </button>
              </div>
              <button className="btn btn--ghost btn--block" onClick={() => setStep('practice')}>
                다시 연습하기
              </button>
              <button
                className="btn btn--ghost btn--block"
                onClick={() => {
                  setStep('input');
                  setName('');
                  setDesigns([]);
                  setSelectedId(null);
                }}
              >
                처음으로
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
