export type LogoProvider = 'icon_horse' | 'google';

export type LogoSettings = {
  enabled: boolean;
  provider: LogoProvider;
};

const SETTINGS_KEY = 'passvault-logo-settings';
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const MAX_OUTPUT_DATA_URL_LEN = 150_000;

export function readLogoSettings(): LogoSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { enabled: false, provider: 'icon_horse' };
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const candidate = parsed as Record<string, unknown>;
      return {
        enabled: candidate.enabled === true,
        provider: candidate.provider === 'google' ? 'google' : 'icon_horse',
      };
    }
    return { enabled: false, provider: 'icon_horse' };
  } catch {
    return { enabled: false, provider: 'icon_horse' };
  }
}

export function saveLogoSettings(settings: LogoSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* Logo settings are optional. */
  }
}

export function normalizeLogoDomain(value: string): string | null {
  const input = value.trim();
  if (!input) return null;
  let hostname: string;
  try {
    hostname = new URL(input.includes('://') ? input : `https://${input}`).hostname;
  } catch {
    return null;
  }
  const domain = hostname.toLowerCase();
  if (!domain || domain.length > 253) return null;
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return null;
  }
  if (
    domain === 'localhost' ||
    domain.endsWith('.localhost') ||
    domain.endsWith('.local') ||
    domain.endsWith('.internal') ||
    domain.includes(':')
  ) {
    return null;
  }
  if (!/^[a-z0-9.-]+$/.test(domain) || /^\d{1,3}(\.\d{1,3}){3}$/.test(domain)) {
    return null;
  }
  return domain;
}

export function monogramHue(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash % 360;
}

function fileToImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('The selected file is not a readable image.'));
      image.onload = () => resolve(image);
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function resizeLogoFile(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowed.includes(file.type)) {
    throw new Error('Choose a PNG, JPEG, WebP, or GIF image.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Choose an image smaller than 2 MB.');
  }
  const source = await fileToImage(file);
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not process the image.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, size, size);
  const scale = Math.min(size / source.width, size / source.height);
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const left = Math.round((size - width) / 2);
  const top = Math.round((size - height) / 2);
  context.drawImage(source, left, top, width, height);
  const dataUrl = canvas.toDataURL('image/webp', 0.85);
  if (dataUrl.length > MAX_OUTPUT_DATA_URL_LEN) {
    throw new Error('The processed logo is too large. Try a smaller image.');
  }
  return dataUrl;
}
