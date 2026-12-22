import React, { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';

export function scrollPageToTop(smooth = false): void {
  if (typeof window === 'undefined') return;
  window.scrollTo({
    top: 0,
    left: 0,
    behavior: smooth ? 'smooth' : 'auto',
  });
}

export const ScrollToTopButton: React.FC<{
  threshold?: number;
}> = ({ threshold = 240 }) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      setVisible(window.scrollY > threshold);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);

  return (
    <button
      type="button"
      onClick={() => scrollPageToTop(true)}
      aria-label="Voltar ao topo"
      title="Voltar ao topo"
      data-testid="scroll_to_top_btn"
      className={`fixed right-4 bottom-24 lg:bottom-6 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-[#EAB308]/80 bg-[#1B1B1E]/95 text-[#FACC15] shadow-xl shadow-black/60 backdrop-blur-md transition-all duration-200 hover:bg-[#EAB308] hover:text-[#121214] active:scale-95 ${
        visible
          ? 'translate-y-0 opacity-100 pointer-events-auto'
          : 'translate-y-4 opacity-0 pointer-events-none'
      }`}
    >
      <ArrowUp className="h-5 w-5 stroke-[2.5]" />
    </button>
  );
};
