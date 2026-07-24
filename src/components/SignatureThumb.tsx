import type { SignatureDesign } from '@/types';
import { COLORS } from '@/constants';

interface Props {
  design: SignatureDesign;
  color?: string;
}

/** 완성된 사인 모양(채움 + 장식 획)을 정적으로 렌더 */
export default function SignatureThumb({ design, color = COLORS.ink }: Props) {
  return (
    <svg viewBox={design.viewBox} preserveAspectRatio="xMidYMid meet" aria-label={`${design.styleName} 미리보기`}>
      <path d={design.fillPath} fill={color} fillRule="nonzero" />
      {design.strokes
        .filter((s) => s.kind === 'decoration')
        .map((s, i) => (
          <path
            key={i}
            d={s.d}
            fill="none"
            stroke={color}
            strokeWidth={design.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
    </svg>
  );
}
