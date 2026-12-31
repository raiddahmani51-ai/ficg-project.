import {useEffect, useState} from 'react';
import {Check, Crop, SlidersHorizontal, X} from 'lucide-react';

type MediaEditorProps = {
  file: File;
  mediaType: 'image' | 'video';
  language: string;
  onCancel: () => void;
  onApply: (file: File) => void;
};

const FILTERS = [
  {id: 'normal', label: 'Original', css: 'none'},
  {id: 'vivid', label: 'Vivid', css: 'saturate(1.35) contrast(1.08)'},
  {id: 'warm', label: 'Warm', css: 'sepia(.18) saturate(1.2)'},
  {id: 'mono', label: 'Mono', css: 'grayscale(1) contrast(1.08)'},
] as const;

const RATIOS = [
  {id: 'original', label: 'Original', value: 'auto'},
  {id: 'square', label: '1:1', value: '1 / 1'},
  {id: 'portrait', label: '4:5', value: '4 / 5'},
  {id: 'landscape', label: '16:9', value: '16 / 9'},
] as const;

export function MediaEditor({file, mediaType, language, onCancel, onApply}: MediaEditorProps) {
  const isArabic = language === 'ar';
  const [previewUrl, setPreviewUrl] = useState('');
  const [filterId, setFilterId] = useState<(typeof FILTERS)[number]['id']>('normal');
  const [ratioId, setRatioId] = useState<(typeof RATIOS)[number]['id']>('original');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const apply = async () => {
    setError('');
    if (mediaType === 'video') {
      onApply(file);
      return;
    }
    setProcessing(true);
    try {
      const image = new Image();
      const source = previewUrl || URL.createObjectURL(file);
      const shouldRevoke = !previewUrl;
      image.src = source;
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('تعذر قراءة الصورة'));
      });
      const targetRatio = RATIOS.find((item) => item.id === ratioId)?.value || 'auto';
      const ratio = targetRatio === 'auto' ? image.naturalWidth / image.naturalHeight : evalRatio(targetRatio);
      let cropWidth = image.naturalWidth;
      let cropHeight = image.naturalHeight;
      if (cropWidth / cropHeight > ratio) cropWidth = cropHeight * ratio;
      else cropHeight = cropWidth / ratio;
      const sx = (image.naturalWidth - cropWidth) / 2;
      const sy = (image.naturalHeight - cropHeight) / 2;
      const scale = Math.min(1, 1600 / Math.max(cropWidth, cropHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(cropWidth * scale));
      canvas.height = Math.max(1, Math.round(cropHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.filter = FILTERS.find((item) => item.id === filterId)?.css || 'none';
      context.drawImage(image, sx, sy, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => result ? resolve(result) : reject(new Error('تعذر تجهيز الصورة')), 'image/jpeg', 0.9);
      });
      if (shouldRevoke) URL.revokeObjectURL(source);
      onApply(new File([blob], file.name.replace(/\.[^.]+$/, '') + '-edited.jpg', {type: 'image/jpeg'}));
    } catch (err) {
      setError(err instanceof Error ? err.message : (isArabic ? 'تعذر تعديل الملف.' : 'Could not edit this file.'));
    } finally {
      setProcessing(false);
    }
  };

  const selectedFilter = FILTERS.find((item) => item.id === filterId)?.css || 'none';
  const selectedRatio = RATIOS.find((item) => item.id === ratioId)?.value || 'auto';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={isArabic ? 'محرر الوسائط' : 'Media editor'}>
      <div className="flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#9333EA]/40 bg-[#090612] text-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <p className="text-sm font-black">{isArabic ? 'استوديو التعديل' : 'Edit studio'}</p>
            <p className="text-[11px] text-white/55">{isArabic ? 'عاين المحتوى قبل النشر' : 'Preview your media before publishing'}</p>
          </div>
          <button type="button" onClick={onCancel} className="rounded-full p-2 text-white/70 hover:bg-white/10" aria-label={isArabic ? 'إغلاق' : 'Close'}><X className="h-5 w-5" /></button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-[minmax(0,1fr)_220px]">
          <div className="flex min-h-[260px] items-center justify-center overflow-hidden rounded-2xl bg-black">
            <div className="max-h-[58dvh] w-full max-w-full overflow-hidden rounded-xl" style={{aspectRatio: selectedRatio === 'auto' ? undefined : selectedRatio, maxHeight: '58dvh'}}>
              {previewUrl && (mediaType === 'image' ? (
                <img src={previewUrl} alt="Preview" className="h-full w-full object-contain" style={{filter: selectedFilter}} />
              ) : (
                <video src={previewUrl} controls playsInline className="h-full w-full object-contain" />
              ))}
            </div>
          </div>

          <aside className="space-y-4">
            <section>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold"><Crop className="h-4 w-4 text-[#EC4899]" />{isArabic ? 'نسبة الإطار' : 'Frame ratio'}</div>
              <div className="grid grid-cols-2 gap-2">
                {RATIOS.map((ratio) => (
                  <button key={ratio.id} type="button" onClick={() => setRatioId(ratio.id)} className={`rounded-xl border px-3 py-2 text-xs font-semibold ${ratioId === ratio.id ? 'border-[#EC4899] bg-[#EC4899]/15 text-white' : 'border-white/10 bg-white/5 text-white/65'}`}>{ratio.label}</button>
                ))}
              </div>
            </section>
            {mediaType === 'image' && (
              <section>
                <div className="mb-2 flex items-center gap-2 text-xs font-bold"><SlidersHorizontal className="h-4 w-4 text-[#A855F7]" />{isArabic ? 'الفلاتر' : 'Filters'}</div>
                <div className="grid grid-cols-2 gap-2">
                  {FILTERS.map((filter) => (
                    <button key={filter.id} type="button" onClick={() => setFilterId(filter.id)} className={`rounded-xl border px-3 py-2 text-xs font-semibold ${filterId === filter.id ? 'border-[#A855F7] bg-[#A855F7]/15 text-white' : 'border-white/10 bg-white/5 text-white/65'}`}>{filter.label}</button>
                  ))}
                </div>
              </section>
            )}
            {mediaType === 'video' && <p className="rounded-xl bg-white/5 p-3 text-[11px] leading-relaxed text-white/60">{isArabic ? 'يمكنك معاينة الفيديو هنا. قصّ المقطع وإضافة المؤثرات المتقدمة قيد التطوير.' : 'Preview your clip here. Advanced trimming and effects are coming in a later update.'}</p>}
            {error && <p className="text-xs text-rose-400">{error}</p>}
          </aside>
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-white/10 px-4 py-3">
          <button type="button" onClick={onCancel} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white/70">{isArabic ? 'إلغاء' : 'Cancel'}</button>
          <button type="button" disabled={processing} onClick={apply} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#EC4899] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Check className="h-4 w-4" />{processing ? (isArabic ? 'جارٍ التجهيز…' : 'Preparing…') : (isArabic ? 'اعتماد التعديل' : 'Apply edit')}</button>
        </footer>
      </div>
    </div>
  );
}

function evalRatio(value: string): number {
  const parts = value.split('/').map((part) => Number(part.trim()));
  return parts.length === 2 && parts[1] > 0 ? parts[0] / parts[1] : 1;
}
