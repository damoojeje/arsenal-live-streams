import React, { useState, useEffect } from 'react';

/** Live wall clock for the set-top header. */
const Clock: React.FC = () => {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!now) return null;
  return (
    <div className="hidden md:flex flex-col items-end leading-none tabular-nums">
      <span className="text-sm font-semibold text-white/90">
        {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </span>
      <span className="text-[10px] text-white/40">
        {now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}
      </span>
    </div>
  );
};

export default Clock;
