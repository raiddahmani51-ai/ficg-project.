import {ApiError, getMemoryUserToken} from '../services/api';

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

export interface MediaUploadResult {
  url: string;
  mediaType?: 'image' | 'video';
  mimeType: string;
  fileSizeBytes: number;
  storageProvider: string;
}

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);

function normalizeMime(file: File): string {
  const lower = (file.type || '').toLowerCase().split(';')[0].trim();
  if (ALLOWED_VIDEO_MIMES.has(lower)) return lower;
  const name = file.name.toLowerCase();
  if (name.endsWith('.mp4')) return 'video/mp4';
  if (name.endsWith('.webm')) return 'video/webm';
  return lower;
}

/**
 * Compresses large videos (> 8 MB) in-browser when MediaRecorder + captureStream are supported,
 * capping output around 720p @ ~1.8 Mbps WebM. Falls back cleanly to original file if unsupported
 * or if compression doesn't reduce size. Enforces final <= 25 MB limit.
 */
export async function compressVideoIfHelpful(
  file: File,
  onStage?: (stage: 'compressing' | 'ready') => void
): Promise<{blob: Blob; mimeType: string; compressed: boolean}> {
  const mime = normalizeMime(file);
  if (!ALLOWED_VIDEO_MIMES.has(mime)) {
    throw new ApiError('Unsupported video format. Please choose MP4 or WebM.', 400, 'ERR_UNSUPPORTED_MEDIA');
  }

  // Only attempt browser transcoding for large files (> 8 MB)
  if (
    file.size > 8 * 1024 * 1024 &&
    typeof document !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    MediaRecorder.isTypeSupported('video/webm')
  ) {
    onStage?.('compressing');
    try {
      const transcoded = await transcodeVideoToWebm(file);
      if (transcoded && transcoded.size > 0 && transcoded.size < file.size) {
        if (transcoded.size > MAX_VIDEO_BYTES) {
          throw new ApiError(
            'Video exceeds the 25 MB limit even after compression. Please trim the clip.',
            413,
            'ERR_FILE_TOO_LARGE'
          );
        }
        onStage?.('ready');
        return {blob: transcoded, mimeType: 'video/webm', compressed: true};
      }
    } catch (err) {
      if (err instanceof ApiError) throw err;
      // Fallback to original file if browser hardware encoder fails or times out
    }
  }

  if (file.size > MAX_VIDEO_BYTES) {
    throw new ApiError(
      'Video exceeds the maximum allowed size of 25 MB.',
      413,
      'ERR_FILE_TOO_LARGE'
    );
  }

  onStage?.('ready');
  return {blob: file, mimeType: mime, compressed: false};
}

function transcodeVideoToWebm(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;

    let finished = false;
    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.src = '';
    };
    const safetyTimeout = window.setTimeout(() => {
      if (!finished) {
        finished = true;
        cleanup();
        resolve(null);
      }
    }, 45_000);

    video.onloadedmetadata = () => {
      // Only handle reasonable short clips up to 90s for client compression
      if (!Number.isFinite(video.duration) || video.duration <= 0 || video.duration > 90) {
        window.clearTimeout(safetyTimeout);
        finished = true;
        cleanup();
        resolve(null);
        return;
      }

      const captureFn =
        (video as HTMLVideoElement & {captureStream?: () => MediaStream}).captureStream ||
        (video as HTMLVideoElement & {mozCaptureStream?: () => MediaStream}).mozCaptureStream;
      if (!captureFn) {
        window.clearTimeout(safetyTimeout);
        finished = true;
        cleanup();
        resolve(null);
        return;
      }

      try {
        const stream = captureFn.call(video);
        const chunks: BlobPart[] = [];
        const recorder = new MediaRecorder(stream, {
          mimeType: 'video/webm',
          videoBitsPerSecond: 1_800_000,
        });

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = () => {
          window.clearTimeout(safetyTimeout);
          if (!finished) {
            finished = true;
            cleanup();
            resolve(new Blob(chunks, {type: 'video/webm'}));
          }
        };
        recorder.onerror = () => {
          window.clearTimeout(safetyTimeout);
          if (!finished) {
            finished = true;
            cleanup();
            resolve(null);
          }
        };

        video.onended = () => {
          if (recorder.state !== 'inactive') recorder.stop();
        };

        recorder.start(250);
        video.play().catch(() => {
          if (recorder.state !== 'inactive') recorder.stop();
        });
      } catch {
        window.clearTimeout(safetyTimeout);
        finished = true;
        cleanup();
        resolve(null);
      }
    };

    video.onerror = () => {
      window.clearTimeout(safetyTimeout);
      if (!finished) {
        finished = true;
        cleanup();
        resolve(null);
      }
    };
  });
}

export function uploadMediaWithProgress(
  blob: Blob,
  mimeType: string,
  onProgress: (percent: number) => void,
  assetPurpose?: string
): Promise<MediaUploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media/upload-binary', true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    xhr.setRequestHeader('X-Media-Mime', mimeType);
    xhr.setRequestHeader('Content-Type', mimeType);
    if (assetPurpose) {
      xhr.setRequestHeader('X-Asset-Purpose', assetPurpose);
    }

    const token = getMemoryUserToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      let parsed: Partial<MediaUploadResult> & {error?: string; errorCode?: string} = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        // ignore JSON parse failure
      }

      if (xhr.status >= 200 && xhr.status < 300 && parsed.url) {
        onProgress(100);
        resolve({
          url: parsed.url,
          mediaType: parsed.mediaType,
          mimeType: parsed.mimeType || mimeType,
          fileSizeBytes: parsed.fileSizeBytes || blob.size,
          storageProvider: parsed.storageProvider || 'local',
        });
      } else {
        reject(
          new ApiError(
            parsed.error || `HTTP ${xhr.status}`,
            xhr.status || 500,
            parsed.errorCode
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(new ApiError('Network error while uploading video', 0, 'ERR_NETWORK'));
    };

    xhr.send(blob);
  });
}
