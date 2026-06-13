import React from 'react';
import { useDragScroll } from '../../hooks/useDragScroll';

/** A drag/swipe/wheel-scrollable horizontal row (no keyboard dependency). */
const DragRow: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => {
  const { ref, dragProps } = useDragScroll<HTMLDivElement>();
  return (
    <div
      ref={ref}
      {...dragProps}
      className={`flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 sm:-mx-6 sm:px-6 snap-x no-scrollbar select-none ${className || ''}`}
    >
      {children}
    </div>
  );
};

export default DragRow;
