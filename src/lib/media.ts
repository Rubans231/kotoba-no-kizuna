import type { Attachment } from '../core/types/chat';

/**
 * What the player shares in a chat: pictures, sound, video and text files, as
 * the language model takes them (src-tauri/src/ai/client.rs, `Media`).
 * Pictures are scaled down first: every one costs context, and the model
 * doesn't need more than this to see.
 */

/** A picture or sound for the model. */
export interface MediaPayload {
  kind: 'image' | 'audio';
  mime: string;
  /** Base64, without the `data:` prefix. */
  data: string;
}

/** What is chosen but not sent yet. */
export interface PendingMedia {
  id: string;
  attachment: Attachment;
  media: MediaPayload[];
  /** The content of a text file, to be read by the model. */
  text?: string;
}

export const MAX_ATTACHMENTS = 6;
export const MAX_IMAGE_SIDE = 1024;
export const THUMB_SIDE = 160;
export const VIDEO_FRAMES = 4;
const MAX_AUDIO_BYTES = 12_000_000;
const MAX_VIDEO_BYTES = 300_000_000;
export const MAX_TEXT_CHARS = 12_000;

const TEXT_EXTENSIONS = /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|html?|ya?ml|toml|ini|log|srt|vtt|tex|py|js|ts|tsx|jsx|rs|go|java|c|h|cpp|css|sql|sh)$/i;

export function kindOf(name: string, mime: string): Attachment['kind'] | null {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('text/') || mime === 'application/json' || TEXT_EXTENSIONS.test(name)) return 'text';
  return null;
}

/** The size that fits in a square of `max` pixels, keeping the proportions. Never larger than it is. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The moments of a video to look at: evenly spread, away from the very start and end. */
export function frameTimes(duration: number, count = VIDEO_FRAMES): number[] {
  if (!(duration > 0)) return [0];
  return Array.from({ length: count }, (_, i) => (duration * (i + 0.5)) / count);
}

/** What the model is told of what the player shared, where it can't have the thing itself. */
export function describeAttachments(attachments: Attachment[] | undefined): string {
  if (!attachments?.length) return '';
  const names = (kind: Attachment['kind']) => attachments.filter((a) => a.kind === kind).map((a) => `"${a.name}"`);
  const label: Record<Attachment['kind'], string> = { image: 'picture', audio: 'sound', video: 'video', text: 'file' };
  const parts = (Object.keys(label) as Attachment['kind'][]).filter((kind) => names(kind).length > 0).map((kind) => `${label[kind]}${names(kind).length > 1 ? 's' : ''} ${names(kind).join(', ')}`);
  return `(The player shared ${parts.join(' and ')}.)`;
}

/** The file's text for the model, cut where it is too long. */
export function textForFile(name: string, text: string): string {
  const cut = text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS)}\n[... cut here, ${text.length - MAX_TEXT_CHARS} more characters]` : text;
  return `--- ${name} ---\n${cut}\n--- end of ${name} ---`;
}

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Couldn't read ${blob instanceof File ? blob.name : 'the file'}.`));
    reader.readAsDataURL(blob);
  });

const base64Of = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("This picture can't be opened."));
    image.src = src;
  });
}

/** A JPEG of `source` within `max` pixels. */
function scaled(source: CanvasImageSource, width: number, height: number, max: number, quality: number): string {
  const size = fitWithin(width, height, max);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error("Pictures can't be prepared here.");
  // JPEG has no transparency.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(source, 0, 0, size.width, size.height);
  return canvas.toDataURL('image/jpeg', quality);
}

async function fromImage(file: File): Promise<PendingMedia> {
  const image = await loadImage(await readAsDataUrl(file));
  const full = scaled(image, image.naturalWidth, image.naturalHeight, MAX_IMAGE_SIDE, 0.85);
  const thumb = scaled(image, image.naturalWidth, image.naturalHeight, THUMB_SIDE, 0.7);
  return { id: crypto.randomUUID(), attachment: { kind: 'image', name: file.name, thumb }, media: [{ kind: 'image', mime: 'image/jpeg', data: base64Of(full) }] };
}

async function fromVideo(file: File): Promise<PendingMedia> {
  if (file.size > MAX_VIDEO_BYTES) throw new Error(`${file.name} is too large to look at (most is ${MAX_VIDEO_BYTES / 1_000_000} MB).`);
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error("This video can't be played here, so its pictures can't be taken. Try a picture or another format."));
    });
    const media: MediaPayload[] = [];
    let thumb = '';
    for (const time of frameTimes(video.duration)) {
      await new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve();
        video.onerror = () => reject(new Error("This video can't be read."));
        video.currentTime = time;
      });
      media.push({ kind: 'image', mime: 'image/jpeg', data: base64Of(scaled(video, video.videoWidth, video.videoHeight, MAX_IMAGE_SIDE, 0.8)) });
      thumb ||= scaled(video, video.videoWidth, video.videoHeight, THUMB_SIDE, 0.7);
    }
    return { id: crypto.randomUUID(), attachment: { kind: 'video', name: file.name, thumb }, media };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function fromAudio(file: File): Promise<PendingMedia> {
  if (file.size > MAX_AUDIO_BYTES) throw new Error(`${file.name} is too long (most is ${MAX_AUDIO_BYTES / 1_000_000} MB).`);
  const mime = file.type || 'audio/wav';
  if (!/wav|mpeg|mp3/.test(mime)) throw new Error('The model takes sound as WAV or MP3 only.');
  return { id: crypto.randomUUID(), attachment: { kind: 'audio', name: file.name }, media: [{ kind: 'audio', mime, data: base64Of(await readAsDataUrl(file)) }] };
}

/** Prepares a file to be sent. Throws what the player should be told. */
export async function prepareFile(file: File): Promise<PendingMedia> {
  const kind = kindOf(file.name, file.type);
  if (kind === 'image') return fromImage(file);
  if (kind === 'video') return fromVideo(file);
  if (kind === 'audio') return fromAudio(file);
  if (kind === 'text') {
    if (file.size > 2_000_000) throw new Error(`${file.name} is too large to read in a chat.`);
    return { id: crypto.randomUUID(), attachment: { kind: 'text', name: file.name }, media: [], text: textForFile(file.name, await file.text()) };
  }
  throw new Error(`${file.name} isn't a kind of file the chat can take: pictures, sound, video and text.`);
}
