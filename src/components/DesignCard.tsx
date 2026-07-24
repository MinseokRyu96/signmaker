import type { SignatureDesign } from '@/types';
import SignatureThumb from './SignatureThumb';

interface Props {
  design: SignatureDesign;
  selected: boolean;
  onSelect: () => void;
}

export default function DesignCard({ design, selected, onSelect }: Props) {
  return (
    <button
      type="button"
      className={`card ${selected ? 'card--selected' : ''}`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <div className="card__preview">
        <SignatureThumb design={design} />
      </div>
      <div>
        <p className="card__name">{design.styleName}</p>
        <p className="card__desc">{design.description}</p>
      </div>
    </button>
  );
}
