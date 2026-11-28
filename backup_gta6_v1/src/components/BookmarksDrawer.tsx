import {ArrowLeft, Check, Copy, Trash2, X} from 'lucide-react';
import {useState} from 'react';
import {DOSSIER_ITEMS, DossierItem, SECRET_CODES, SecretCodeItem} from '../data/gta6Data';

interface BookmarksDrawerProps {
  open: boolean;
  onClose: () => void;
  savedDossierIds: string[];
  savedCodeIds: string[];
  onRemoveDossier: (id: string) => void;
  onRemoveCode: (id: string) => void;
  onOpenDossier: (item: DossierItem) => void;
  onGoToCodes: () => void;
}

export function BookmarksDrawer({
  open,
  onClose,
  savedDossierIds,
  savedCodeIds,
  onRemoveDossier,
  onRemoveCode,
  onOpenDossier,
  onGoToCodes,
}: BookmarksDrawerProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const savedDossiers = DOSSIER_ITEMS.filter((item) =>
    savedDossierIds.includes(item.id)
  );
  const savedCodes = SECRET_CODES.filter((code) =>
    savedCodeIds.includes(code.id)
  );

  const handleCopyCode = async (code: SecretCodeItem) => {
    const text = `${code.name}\nPC: ${code.pc} | الهاتف: ${code.phone}\nPS5: ${code.ps5.join(' ')}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(code.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bookmarks-title"
      onClick={onClose}
    >
      <div
        className="h-full w-full max-w-lg overflow-y-auto border-r border-white/10 bg-[#121216] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 id="bookmarks-title" className="font-display text-xl font-bold text-[#F4F2ED]">
              ملف المحفوظات الشخصية
            </h2>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              الأخبار والتسريبات والأكواد السرية التي قمت بحفظها للرجوع السريع
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق المحفوظات"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-[#9CA3AF] hover:bg-white/5 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 space-y-8">
          {/* Saved Dossiers */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#F59E0B]">
                الأخبار والتسريبات المحفوظة ({savedDossiers.length})
              </h3>
            </div>

            {savedDossiers.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-[#18181D] p-4 text-sm text-[#9CA3AF]">
                لم تحفظ أي تقارير أو تسريبات بعد. اضغط على أيقونة الحفظ داخل أي خبر لإضافته هنا.
              </p>
            ) : (
              <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#18181D]">
                {savedDossiers.map((dossier) => (
                  <div key={dossier.id} className="p-4 flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenDossier(dossier);
                      }}
                      className="text-right group cursor-pointer"
                    >
                      <div className="text-xs text-[#9CA3AF]">
                        <span>{dossier.category}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{dossier.credibility}</span>
                      </div>
                      <h4 className="mt-1 font-display text-sm font-semibold text-[#F4F2ED] group-hover:text-[#FB7185] transition-colors">
                        {dossier.title}
                      </h4>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveDossier(dossier.id)}
                      aria-label={`إزالة ${dossier.title}`}
                      className="shrink-0 p-2 text-[#9CA3AF] hover:text-[#F43F5E] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Saved Secret Codes */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#F59E0B]">
                الأكواد السرية المحفوظة ({savedCodes.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToCodes();
                }}
                className="inline-flex items-center gap-1 text-xs text-[#FB7185] hover:underline cursor-pointer"
              >
                <span>موسوعة الأكواد</span>
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            </div>

            {savedCodes.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-[#18181D] p-4 text-sm text-[#9CA3AF]">
                لا توجد أكواد محفوظة حالياً. تصفح قسم الأكواد السرية لحفظ رموزك المفضلة.
              </p>
            ) : (
              <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#18181D]">
                {savedCodes.map((code) => (
                  <div key={code.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <h4 className="font-display text-sm font-semibold text-[#F4F2ED]">
                        {code.name}
                      </h4>
                      <p className="mt-1 font-mono text-xs text-[#9CA3AF] tabular-nums" dir="ltr">
                        {code.pc} · {code.phone}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyCode(code)}
                        aria-label={`نسخ كود ${code.name}`}
                        className="p-2 text-[#9CA3AF] hover:text-white cursor-pointer"
                      >
                        {copiedId === code.id ? (
                          <Check className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveCode(code.id)}
                        aria-label={`إزالة كود ${code.name}`}
                        className="p-2 text-[#9CA3AF] hover:text-[#F43F5E] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
