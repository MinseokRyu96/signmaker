import { useCallback, useState } from 'react';
import type { SignatureDesign } from './types';
import { buildSignDesign } from './lib/signStrokes';
import { exportPng, exportSvg } from './lib/export';
import NameInput from './components/NameInput';
import StrokeAnimator from './components/StrokeAnimator';
import TracingPractice from './components/TracingPractice';
import SignatureThumb from './components/SignatureThumb';

type Step = 'input' | 'animation' | 'practice' | 'done';

const STEP_TITLES: Record<Step, string> = {
  input: 'AI 사인 제작기',
  animation: '획순 애니메이션',
  practice: '따라 그리기 연습',
  done: '완성',
};

export default function App() {
  const [step, setStep] = useState<Step>('input');
  const [name, setName] = useState('');
  const [design, setDesign] = useState<SignatureDesign | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleGenerate = useCallback((value: string) => {
    setError(null);
    setName(value);
    try {
      setDesign(buildSignDesign(value, 'sign'));
      setStep('animation');
    } catch (e) {
      setError(e instanceof Error ? e.message : '사인 생성에 실패했어요. 다시 시도해 주세요.');
      setStep('input');
    }
  }, []);

  const goBack = useCallback(() => {
    setStep((s) => {
      switch (s) {
        case 'animation':
          return 'input';
        case 'practice':
          return 'animation';
        case 'done':
          return 'practice';
        default:
          return s;
      }
    });
  }, []);

  const handleExportSvg = useCallback(async () => {
    if (!design) return;
    setExporting(true);
    setSaveError(null);
    try {
      await exportSvg(design, name);
    } catch {
      setSaveError('SVG 저장에 실패했어요. 다시 시도해 주세요.');
    } finally {
      setExporting(false);
    }
  }, [design, name]);

  const handleExportPng = useCallback(async () => {
    if (!design) return;
    setExporting(true);
    setSaveError(null);
    try {
      await exportPng(design, name);
    } catch {
      setSaveError('PNG 저장에 실패했어요. 다시 시도해 주세요.');
    } finally {
      setExporting(false);
    }
  }, [design, name]);

  const showBack = step !== 'input';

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

        {step === 'animation' && (
          <div className="stack" style={{ gap: 16 }}>
            <div className="stack" style={{ gap: 4 }}>
              <h2 className="h1">획순 애니메이션</h2>
              <p className="subtle">펜이 <b>{name}</b> 사인을 써 내려가는 순서를 확인해보세요.</p>
            </div>
            <StrokeAnimator name={name} />
            <div className="stack">
              <button className="btn btn--primary btn--block" onClick={() => setStep('practice')}>
                따라 그리기 연습하기
              </button>
              <button className="btn btn--ghost btn--block" onClick={() => setStep('done')}>
                저장 / 다운로드
              </button>
              <button className="btn btn--ghost btn--block" onClick={() => setStep('input')}>
                다른 이름으로 만들기
              </button>
            </div>
          </div>
        )}

        {step === 'practice' && design && (
          <div className="stack" style={{ gap: 16 }}>
            <div className="stack" style={{ gap: 4 }}>
              <h2 className="h1">사인 따라 그리기</h2>
              <p className="subtle">획순대로 회색 실루엣을 따라 이어서 그려보세요.</p>
            </div>
            <TracingPractice design={design} name={name} onComplete={() => setStep('done')} />
          </div>
        )}

        {step === 'done' && design && (
          <div className="done">
            <div className="done__hero">
              <div className="done__badge" aria-hidden>
                🎉
              </div>
              <h2 className="h1">사인 완성!</h2>
              <p className="subtle">워터마크 없이 저장하고 어디서나 사용하세요.</p>
            </div>

            <div className="stack" style={{ gap: 10 }}>
              <div className="result-paper">
                <SignatureThumb design={design} />
                <span className="result-paper__line" aria-hidden />
              </div>
              <p className="result-caption">{name} 님의 사인</p>
            </div>

            {saveError && <p className="err">{saveError}</p>}

            <div className="stack">
              <div className="row">
                <button className="btn btn--primary" onClick={handleExportSvg} disabled={exporting}>
                  {exporting ? '저장 중…' : 'SVG 저장'}
                </button>
                <button className="btn btn--primary" onClick={handleExportPng} disabled={exporting}>
                  {exporting ? '저장 중…' : 'PNG 저장'}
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
                  setDesign(null);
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
