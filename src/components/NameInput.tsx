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
  const canSubmit = trimmed.length > 0 && !loading;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="stack" style={{ gap: 6 }}>
        <h1 className="h1">이름을 알려주세요</h1>
        <p className="subtle">
          입력한 이름으로 AI가 4가지 사인 시안을 만들어드려요.
          <br />
          한글 이름과 영문(로마자) 모두 지원해요.
        </p>
      </div>

      <div className="field">
        <label className="field__label" htmlFor="name">
          이름 / 별명
        </label>
        <input
          id="name"
          className="input"
          value={value}
          maxLength={MAX_NAME_LENGTH}
          placeholder="예: 김토스 / Toss"
          autoComplete="off"
          enterKeyHint="go"
          onChange={(e) => setValue(e.target.value)}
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
        {loading ? '시안 만드는 중…' : '사인 시안 만들기'}
      </button>
    </div>
  );
}
