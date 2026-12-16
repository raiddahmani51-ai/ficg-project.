import {Bookmark, Check, Copy, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {DossierItem} from '../data/gta6Data';
import {MediaFrame} from './MediaFrame';

interface DossierDrawerProps {
  item: DossierItem | null;
  isSaved: boolean;
  onToggleSave: (id: string) => void;
  onClose: () => void;
}

export function DossierDrawer({
  item,
  isSaved,
  onToggleSave,
  onClose,
}: DossierDrawerProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose]);

  if (!item) return null;

  const handleCopySummary = async () => {
    const text = `${item.title}\n\n${item.summary}\n\nالنقاط الرئيسية:\n- ${item.keyFacts.join('\n- ')}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dossier-title"
      onClick={onClose}
    >
      <div
        className="relative h-full w-full max-w-2xl overflow-y-auto border-r border-white/10 bg-[#121216] p-6 sm:p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
            <span className="font-medium text-[#FB7185]">{item.category}</span>
            <span aria-hidden="true">·</span>
            <span>{item.credibility}</span>
            <span aria-hidden="true">·</span>
            <span>{item.date}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق المقال"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-[#9CA3AF] transition-colors hover:bg-white/5 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <article className="mt-6 space-y-6">
          <header className="space-y-3">
            <h2
              id="dossier-title"
              className="font-display text-2xl sm:text-3xl font-bold leading-snug text-[#F4F2ED] text-balance"
            >
              {item.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
              {item.source && <span>المصدر: {item.source}</span>}
              <span aria-hidden="true">·</span>
              {item.readTime && <span>{item.readTime}</span>}
            </div>
          </header>

          <MediaFrame
            src={item.image}
            alt={item.title}
            caption={item.imageCaption || item.title}
            className="rounded-xl"
            imgClassName="aspect-video"
          />

          <p className="text-base leading-relaxed text-[#E5E7EB] font-medium">
            {item.summary}
          </p>

          <div className="border-y border-white/10 py-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#F59E0B]">
              أبرز النقاط المؤكدة في الملف
            </h3>
            <ul className="space-y-2.5 text-sm leading-relaxed text-[#D1D5DB]">
              {item.keyFacts.map((fact, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F43F5E]" />
                  <span>{fact}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-4 max-w-prose">
            {(item.fullContent?.length ? item.fullContent : [item.summary]).map((paragraph, index) => (
              <p
                key={index}
                className="text-[15px] leading-[1.85] text-[#D1D5DB]"
              >
                {paragraph}
              </p>
            ))}
          </div>
        </article>

        <footer className="mt-8 flex flex-wrap items-center gap-3 border-t border-white/10 pt-5">
          <button
            type="button"
            onClick={() => onToggleSave(item.id)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
              isSaved
                ? 'bg-[#F43F5E] text-white hover:bg-[#E11D48]'
                : 'border border-white/15 bg-[#18181D] text-[#F4F2ED] hover:bg-white/5'
            }`}
          >
            <Bookmark className="h-4 w-4" />
            <span>{isSaved ? 'محفوظ في قائمتك' : 'حفظ في المحفوظات'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#18181D] px-4 py-2.5 text-sm font-medium text-[#F4F2ED] transition-colors hover:bg-white/5 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" />
                <span>تم نسخ الملخص</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>نسخ ملخص التقرير</span>
              </>
            )}
          </button>
        </footer>
      </div>
    </div>
  );
}
