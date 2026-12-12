export type FileType =
  | "image"
  | "pdf"
  | "office"
  | "video"
  | "audio"
  | "archive"
  | "code"
  | "text"
  | "folder"
  | "design"
  | "unknown";

/** A real file/folder on the user's machine (returned by the Electron main process). */
export interface FileInfo {
  path: string;
  name: string;
  ext: string; // uppercase, without the dot
  isDir: boolean;
  sizeBytes: number;
  modified: string; // ISO string
}

/** Structured Office preview produced by the main process (mammoth / SheetJS / OOXML). */
export type OfficeData =
  | { kind: "docx"; html: string }
  | { kind: "xlsx"; sheets: { name: string; rows: string[][]; truncated?: boolean }[] }
  | { kind: "pptx"; slides: { n: number; text: string }[] };

/** The shape the viewers consume (a FileInfo enriched with whatever preview data we loaded). */
export interface VFile {
  id: string;
  name: string;
  ext: string;
  type: FileType;
  size: string;
  sizeBytes: number;
  modified: string;
  src?: string; // fastlock:// URL for image / pdf / video / audio
  text?: string; // raw text for code / text files
  archiveEntries?: { name: string; size: number }[];
  office?: OfficeData;
  folderChildren?: FileInfo[];
}

const TYPE_LABELS: Record<string, Record<FileType, string>> = {
  ar: {
    image: "صورة",
    pdf: "مستند PDF",
    office: "مستند Office",
    video: "فيديو",
    audio: "صوت",
    archive: "أرشيف مضغوط",
    code: "كود برمجي",
    text: "ملف نصي",
    folder: "مجلد",
    design: "ملف تصميم",
    unknown: "ملف",
  },
  en: {
    image: "Image",
    pdf: "PDF document",
    office: "Office document",
    video: "Video",
    audio: "Audio",
    archive: "Archive",
    code: "Code",
    text: "Text file",
    folder: "Folder",
    design: "Design file",
    unknown: "File",
  },
};

/** Localized type label (item 11 — bilingual UI). */
export function typeLabel(type: FileType, lang: "ar" | "en" = "ar"): string {
  return TYPE_LABELS[lang][type] ?? TYPE_LABELS[lang].unknown;
}

const IMAGE = ["PNG", "JPG", "JPEG", "WEBP", "GIF", "BMP", "ICO", "SVG", "AVIF", "TIF", "TIFF"];
const DESIGN = ["PSD", "AI", "RAW", "CR2", "CR3", "NEF", "ARW", "EPS", "XD", "SKETCH", "FIG"];
const PDF = ["PDF"];
const VIDEO = ["MP4", "MOV", "WEBM", "MKV", "AVI", "WMV", "M4V", "FLV"];
const AUDIO = ["MP3", "WAV", "OGG", "FLAC", "M4A", "AAC", "WMA", "OPUS"];
const ARCHIVE = ["ZIP", "7Z", "RAR", "TAR", "GZ", "BZ2", "TGZ", "XZ", "CAB", "ISO", "LZMA", "Z", "ZST", "TZST"];
const OFFICE = ["DOCX", "DOC", "XLSX", "XLS", "PPTX", "PPT", "ODT", "ODS", "ODP"];
const CODE = [
  "CS", "PY", "JS", "TS", "TSX", "JSX", "JAVA", "C", "CPP", "H", "HPP", "GO", "RS", "PHP", "RB",
  "SH", "BASH", "ZSH", "HTML", "HTM", "CSS", "SCSS", "SASS", "LESS", "KT", "KTS", "SWIFT", "LUA",
  "VB", "VBS", "DART", "R", "SQL", "YML", "YAML", "TOML", "INI", "CFG", "ENV", "VUE", "SVELTE",
];
const TEXT = ["TXT", "CSV", "LOG", "MD", "MARKDOWN", "RTF", "READ", "NFO"];

export function extOf(name: string): string {
  const m = /\.([^.\\/]+)$/.exec(name);
  return m ? m[1].toUpperCase() : "";
}

export function typeOfFile(nameOrExt: string): FileType {
  const ext = (nameOrExt.includes(".") ? extOf(nameOrExt) : nameOrExt.toUpperCase()).toUpperCase();
  // SVG belongs here too: the protocol serves it with a sandboxed CSP.
  if (IMAGE.includes(ext)) return "image";
  if (DESIGN.includes(ext)) return "design";
  if (PDF.includes(ext)) return "pdf";
  if (VIDEO.includes(ext)) return "video";
  if (AUDIO.includes(ext)) return "audio";
  if (ARCHIVE.includes(ext)) return "archive";
  if (OFFICE.includes(ext)) return "office";
  if (CODE.includes(ext)) return "code";
  if (TEXT.includes(ext) || ext === "JSON" || ext === "XML") return "text";
  return "unknown";
}

export function formatBytes(bytes: number): string {
  if (bytes === undefined || bytes === null || isNaN(bytes)) return "—";
  if (bytes === 0) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB", "PB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${u[i]}`;
}

export function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString("ar-EG", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

/** Builds the custom-scheme URL the Electron main serves a local file from. */
export function fastlockUrl(p: string): string {
  return `fastlock://open?path=${encodeURIComponent(p)}`;
}
