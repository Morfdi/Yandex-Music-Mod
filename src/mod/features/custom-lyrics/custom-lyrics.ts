import { getProgress, getTrackMeta } from "~/mod/features/utils/player";
import { onYandexApiResponse } from "~/mod/features/utils/utils";

export type CustomLyricsEntry = {
  content: string;
  fileName?: string;
  title?: string;
  artist?: string;
  updatedAt?: number;
};

export type CustomLyricsMap = Record<string, CustomLyricsEntry>;

const STORAGE_KEY = "customLyrics";
const STYLE_ID = "ym-custom-lyrics-styles";
const OVERLAY_CLASS = "ym-custom-lyrics-overlay";

let customLyrics: CustomLyricsMap = {};
let currentContainer: HTMLElement | null = null;
let currentOverlay: HTMLDivElement | null = null;
let currentTrackId: string | null = null;
let currentContent: string | null = null;
let currentLines: ParsedLine[] = [];
let originalPosition = "";
let originalOverflow = "";

type ParsedLine = {
  time: number | null;
  text: string;
};

function normalizeMap(value: any): CustomLyricsMap {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

async function loadCustomLyrics() {
  customLyrics = normalizeMap(
    await window.yandexMusicMod.getStorageValue(STORAGE_KEY),
  );
}

window.yandexMusicMod.onStorageChanged((key: string, value: any) => {
  if (key === STORAGE_KEY) {
    customLyrics = normalizeMap(value);
  }
});

loadCustomLyrics();

const lyricsBlobUrls = new Map<string, { content: string; url: string }>();

function getLyricsBlobUrl(trackId: string, content: string): string {
  const cached = lyricsBlobUrls.get(trackId);
  if (cached && cached.content === content) return cached.url;

  if (cached) URL.revokeObjectURL(cached.url);

  const url = URL.createObjectURL(
    new Blob([content], { type: "text/plain;charset=utf-8" }),
  );
  lyricsBlobUrls.set(trackId, { content, url });
  return url;
}

function isLrc(text: string): boolean {
  return /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/.test(text);
}

function getLyricsTrackId(url: string): string | null {
  try {
    const parsedUrl = new URL(url);
    const path = parsedUrl.pathname;

    const trackLyricsMatch = path.match(/\/tracks\/([^/]+)\/lyrics/);
    if (trackLyricsMatch?.[1]) return decodeURIComponent(trackLyricsMatch[1]);

    const lyricsMatch = path.match(/\/lyrics\/([^/]+)/);
    if (lyricsMatch?.[1]) return decodeURIComponent(lyricsMatch[1]);

    if (/\/lyrics\/?$/.test(path)) {
      return parsedUrl.searchParams.get("trackId");
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Помечаем треки с пользовательским текстом как «имеющие текст»,
 * чтобы Яндекс Музыка показывала кнопку/вкладку текста даже там,
 * где официального текста нет.
 */
function markTracksWithCustomLyrics(node: any, ids: Set<string>, depth = 0) {
  if (!node || typeof node !== "object" || depth > 12) return;

  if (Array.isArray(node)) {
    for (const item of node) markTracksWithCustomLyrics(item, ids, depth + 1);
    return;
  }

  if (
    ids.has(String(node.id)) &&
    (Array.isArray(node.artists) ||
      "hasLyrics" in node ||
      "isLyricsAvailable" in node)
  ) {
    node.hasLyrics = true;
    node.isLyricsAvailable = true;

    const entry = customLyrics[String(node.id)];
    if (entry && isLrc(entry.content)) {
      node.hasSyncLyrics = true;
    }
  }

  for (const value of Object.values(node)) {
    markTracksWithCustomLyrics(value, ids, depth + 1);
  }
}

// Перехватываем ответы Яндекс API:
// 1. Подменяем текст в ответе эндпоинта текста песни.
// 2. Помечаем треки как доступные для показа текста.
onYandexApiResponse("api.music.yandex.net", async (response: any) => {
  const data = response.data;

  const trackId = getLyricsTrackId(response.url);
  if (trackId && customLyrics[trackId]) {
    const entry = customLyrics[trackId];
    const baseData =
      data && typeof data === "object" && !Array.isArray(data) ? data : {};

    return {
      ...baseData,
      downloadUrl: getLyricsBlobUrl(trackId, entry.content),
      externalLyricId: `custom-${trackId}`,
      lyricId: `custom-${trackId}`,
      major: baseData.major ?? {
        id: 0,
        name: "custom",
        prettyName: "Свой текст",
      },
      writers: ["Свой текст"],
    };
  }

  const ids = new Set(Object.keys(customLyrics));
  if (ids.size > 0 && data && typeof data === "object") {
    markTracksWithCustomLyrics(data, ids);
  }

  return data;
});

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .${OVERLAY_CLASS} {
      position: absolute;
      inset: 0;
      z-index: 10;
      overflow-y: auto;
      padding: 24px 32px 140px;
      background: var(--ym-background-color-primary-enabled-basic, #121212);
      color: var(--ym-text-color-primary, #fff);
      font-family: inherit;
      font-size: 20px;
      line-height: 1.5;
      text-align: left;
      scrollbar-width: thin;
    }

    .${OVERLAY_CLASS}__header {
      margin-bottom: 18px;
      font-size: 11px;
      line-height: 1.4;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      opacity: 0.45;
    }

    .${OVERLAY_CLASS}__line {
      padding: 6px 0;
      opacity: 0.55;
      white-space: pre-wrap;
      transition: opacity 0.2s ease, transform 0.2s ease;
    }

    .${OVERLAY_CLASS}__line_active {
      opacity: 1;
      transform: translateX(6px);
      font-weight: 600;
    }

    [data-ym-custom-lyrics="true"] > *:not(.${OVERLAY_CLASS}) {
      display: none !important;
    }
  `;

  document.head.appendChild(style);
}

function findLyricsContainer(): HTMLElement | null {
  const selectors = [
    '[data-test-id="SYNC_LYRICS_CONTENT"]',
    '[class*="SyncLyricsScroller_root"]',
    '[class*="SyncLyrics_content"]',
    '[class*="TrackModalLyrics_lyrics"]',
    '[data-test-id="TRACK_LYRICS_TEXT"]',
    '[data-test-id="TRACK_PAGE_LYRICS"]',
  ];

  for (const selector of selectors) {
    const element = document.querySelector<HTMLElement>(selector);
    if (element && element.getClientRects().length > 0) return element;
  }

  return null;
}

function parseLyrics(content: string): ParsedLine[] {
  const rawLines = content.split("\n");
  const lrcRegex = /^\s*\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.*)$/;
  const hasLrc = rawLines.some((line) => lrcRegex.test(line));

  if (!hasLrc) {
    return rawLines.map((text) => ({ time: null, text }));
  }

  const result: ParsedLine[] = [];

  for (const line of rawLines) {
    const matches = [
      ...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g),
    ];

    if (matches.length === 0) {
      result.push({ time: null, text: line.trim() });
      continue;
    }

    const text = line.replace(/\[[^\]]*\]/g, "").trim();

    for (const match of matches) {
      const minutes = Number.parseInt(match[1]!, 10);
      const seconds = Number.parseInt(match[2]!, 10);
      const fraction = match[3]
        ? Number.parseInt(match[3].padEnd(3, "0"), 10) / 1000
        : 0;
      result.push({ time: minutes * 60 + seconds + fraction, text });
    }
  }

  return result;
}

function renderOverlay(entry: CustomLyricsEntry) {
  if (!currentOverlay) return;

  currentOverlay.innerHTML = "";

  const header = document.createElement("div");
  header.className = `${OVERLAY_CLASS}__header`;
  header.textContent = entry.fileName
    ? `Свой текст · ${entry.fileName}`
    : "Свой текст";
  currentOverlay.appendChild(header);

  for (let i = 0; i < currentLines.length; i++) {
    const line = currentLines[i]!;
    const element = document.createElement("div");
    element.className = `${OVERLAY_CLASS}__line`;
    element.dataset.lineIndex = String(i);
    element.textContent = line.text || " ";
    currentOverlay.appendChild(element);
  }
}

function updateActiveLine() {
  if (!currentOverlay || currentLines.length === 0) return;
  if (!currentLines.some((line) => line.time !== null)) return;

  const progress = getProgress();
  if (progress.isErr()) return;

  const position = progress.value.position;
  let activeIndex = -1;

  for (let i = 0; i < currentLines.length; i++) {
    const time = currentLines[i]!.time;
    if (time !== null && time <= position) activeIndex = i;
  }

  const lines = currentOverlay.querySelectorAll<HTMLElement>(
    `.${OVERLAY_CLASS}__line`,
  );
  lines.forEach((element, index) => {
    element.classList.toggle(
      `${OVERLAY_CLASS}__line_active`,
      index === activeIndex,
    );
  });

  if (activeIndex >= 0) {
    const activeElement = lines[activeIndex];
    if (activeElement) {
      const targetTop =
        activeElement.offsetTop -
        currentOverlay.clientHeight / 2 +
        activeElement.clientHeight / 2;
      currentOverlay.scrollTo({
        top: Math.max(0, targetTop),
        behavior: "smooth",
      });
    }
  }
}

function removeOverlay() {
  if (currentContainer) {
    delete currentContainer.dataset.ymCustomLyrics;
    currentContainer.style.position = originalPosition;
    currentContainer.style.overflow = originalOverflow;
  }

  currentOverlay?.remove();

  currentContainer = null;
  currentOverlay = null;
  currentTrackId = null;
  currentContent = null;
  currentLines = [];
}

function applyCustomLyrics() {
  if (Object.keys(customLyrics).length === 0) {
    if (currentTrackId !== null) removeOverlay();
    return;
  }

  const trackResult = getTrackMeta();
  if (trackResult.isErr()) return;

  const track = trackResult.value;
  const trackId = String(track.id);
  const entry = customLyrics[trackId];

  if (!entry || !entry.content.trim()) {
    if (currentTrackId !== null) removeOverlay();
    return;
  }

  // Даже если официального текста нет, для трека с пользовательским
  // текстом показываем кнопку/вкладку текста в плеере.
  try {
    track.hasLyrics = true;
    track.isLyricsAvailable = true;
    if (isLrc(entry.content)) track.hasSyncLyrics = true;
  } catch (error) {
    // entityMeta может быть заморожен — это не критично
  }

  const container = findLyricsContainer();
  if (!container) return;

  if (
    container !== currentContainer ||
    !currentOverlay ||
    !currentOverlay.isConnected
  ) {
    removeOverlay();

    currentContainer = container;
    originalPosition = container.style.position;
    originalOverflow = container.style.overflow;

    if (window.getComputedStyle(container).position === "static") {
      container.style.position = "relative";
    }
    container.style.overflow = "hidden";
    container.dataset.ymCustomLyrics = "true";

    currentOverlay = document.createElement("div");
    currentOverlay.className = OVERLAY_CLASS;
    currentOverlay.dataset.trackId = trackId;
    container.appendChild(currentOverlay);
  }

  if (currentTrackId !== trackId || currentContent !== entry.content) {
    currentTrackId = trackId;
    currentContent = entry.content;
    currentLines = parseLyrics(entry.content);
    renderOverlay(entry);
  }

  updateActiveLine();
}

injectStyles();
setInterval(applyCustomLyrics, 250);
