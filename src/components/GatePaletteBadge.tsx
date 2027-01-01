import React from 'react';
import type { QuestionStatus } from '../types';

interface GatePaletteBadgeProps {
  status: QuestionStatus;
  label: string | number;
  active?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  onClick?: () => void;
  title?: string;
}

export const GatePaletteBadge: React.FC<GatePaletteBadgeProps> = ({
  status,
  label,
  active = false,
  size = 'md',
  className = '',
  onClick,
  title,
}) => {
  const shapeClass =
    status === 'answered'
      ? 'gate-shape-answered'
      : status === 'not_answered'
        ? 'gate-shape-not-answered'
        : status === 'marked'
          ? 'gate-shape-marked'
          : status === 'answered_marked'
            ? 'gate-shape-answered-marked'
            : 'gate-shape-not-visited';

  const dimClass = size === 'sm' ? 'w-8 h-7 text-xs' : 'w-10 h-9 text-sm';

  const Element = onClick ? 'button' : 'span';

  return (
    <Element
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      title={title}
      className={`inline-flex items-center justify-center font-semibold tabular-nums select-none transition ${dimClass} ${shapeClass} ${
        active ? 'ring-2 ring-offset-1 ring-blue-600 scale-105' : ''
      } ${onClick ? 'cursor-pointer hover:brightness-105' : ''} ${className}`}
    >
      {label}
    </Element>
  );
};
