import {useState} from 'react';
import {ImageOff} from 'lucide-react';

interface MediaFrameProps {
  src: string;
  alt: string;
  caption?: string;
  className?: string;
  imgClassName?: string;
}

export function MediaFrame({
  src,
  alt,
  caption,
  className = '',
  imgClassName = '',
}: MediaFrameProps) {
  const [hasError, setHasError] = useState(false);

  return (
    <figure className={`relative overflow-hidden bg-[#18181D] ${className}`}>
      {!hasError ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setHasError(true)}
          className={`w-full h-full object-cover transition-transform duration-500 ${imgClassName}`}
        />
      ) : (
        <div className="w-full h-full min-h-[220px] flex flex-col items-center justify-center gap-3 p-6 bg-gradient-to-br from-[#1B1B22] via-[#141418] to-[#23151B] text-[#9CA3AF]">
          <ImageOff className="w-7 h-7 text-[#F43F5E]/70" />
          <p className="text-sm font-medium text-center text-[#D1D5DB] max-w-xs">{alt}</p>
        </div>
      )}
      {caption && (
        <figcaption className="mt-2.5 text-xs text-[#9CA3AF] leading-relaxed">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
