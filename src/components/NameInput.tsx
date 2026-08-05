import { useState } from 'react';
import { MAX_NAME_LENGTH } from '@/constants';

interface Props {
  initialValue?: string;
  loading: boolean;
  error?: string | null;
  onSubmit: (name: string) => void;
}

export default function NameInput({ initialValue = '', loading, error, onSubmit }: Props) {
  const [value, setValue] = useState(initialValue);
  const trimmed = value.trim();
  const canSubmit = /[A-Za-z]/.test(trimmed) && !loading;

  // 영문(알파벳)과 공백만 허용
  const sanitize = (raw: string) => raw.replace(/[^A-Za-z ]/g, '').replace(/^\s+/, '');

  return (
    <div className="hero">
      <div className="hero__art" aria-hidden>
        <svg viewBox="0 0 320 120" fill="none">
          <path
            d="M18 80 C 30 40 58 34 60 60 C 62 82 44 86 48 66 C 53 42 88 44 104 68 C 112 80 110 98 126 88 C 146 76 150 58 166 68 C 180 77 176 96 192 86 C 214 73 210 54 230 66 C 244 74 240 94 258 84 C 276 75 282 60 302 70"
            stroke="var(--ink)"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="hero__art--u"
            d="M26 98 C 112 116 214 112 298 92"
            stroke="var(--primary)"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
        <span className="hero__badge">🖋️</span>
      </div>

      <div className="stack" style={{ gap: 8 }}>
        <h1 className="hero__title">
          나만의 사인,
          <br />
          지금 만들어보세요
        </h1>
        <p className="subtle">
          영문 이름만 입력하면 손글씨 사인을 만들어드려요. 획순 애니메이션으로 쓰는 법을 익히고, 따라 그리며 연습해요.
        </p>
      </div>

      <div className="field">
        <label className="field__label" htmlFor="name">
          영문 이름
        </label>
        <input
          id="name"
          className="input"
          value={value}
          maxLength={MAX_NAME_LENGTH}
          placeholder="예: Toss"
          autoComplete="off"
          autoCapitalize="off"
          enterKeyHint="go"
          onChange={(e) => setValue(sanitize(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && canSubmit) onSubmit(trimmed);
          }}
        />
        <span className="input__count">
          {trimmed.length} / {MAX_NAME_LENGTH}
        </span>
      </div>

      {error && <p className="err">{error}</p>}

      <button className="btn btn--primary btn--block" disabled={!canSubmit} onClick={() => onSubmit(trimmed)}>
        {loading ? '사인 만드는 중…' : '사인 만들기'}
      </button>

      <div className="chips">
        <span className="chip">✍️ 획순 애니메이션</span>
        <span className="chip">🖌️ 따라 그리기</span>
        <span className="chip">💧 워터마크 없음</span>
      </div>
    </div>
  );
}
