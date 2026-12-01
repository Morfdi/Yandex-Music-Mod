import { getProgress, getTrackMeta, isPlaying } from "~/mod/features/utils/player";

export type TrackStat = {
  id: string;
  title: string;
  artists: string;
  seconds: number;
  plays: number;
  lastPlayedAt: number;
};

export type ArtistStat = {
  name: string;
  seconds: number;
  plays: number;
};

export type PersonalStats = {
  version: 1;
  totalSeconds: number;
  totalPlays: number;
  days: Record<string, number>;
  tracks: Record<string, TrackStat>;
  artists: Record<string, ArtistStat>;
  updatedAt: number;
};

const STORAGE_KEY = "personalStats";
const SAVE_INTERVAL_MS = 10_000;

let stats = createEmptyStats();
let loaded = false;
let lastTickAt: number | null = null;
let lastTrackId: string | null = null;
let lastPosition = 0;
let lastSavedAt = 0;

function createEmptyStats(): PersonalStats {
  return {
    version: 1,
    totalSeconds: 0,
    totalPlays: 0,
    days: {},
    tracks: {},
    artists: {},
    updatedAt: Date.now(),
  };
}

function normalizeStats(value: any): PersonalStats {
  if (!value || typeof value !== "object" || Array.isArray(value)) return createEmptyStats();

  return {
    version: 1,
    totalSeconds: Number(value.totalSeconds) || 0,
    totalPlays: Number(value.totalPlays) || 0,
    days: value.days && typeof value.days === "object" ? value.days : {},
    tracks: value.tracks && typeof value.tracks === "object" ? value.tracks : {},
    artists: value.artists && typeof value.artists === "object" ? value.artists : {},
    updatedAt: Number(value.updatedAt) || Date.now(),
  };
}

function todayKey(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function getArtistName(track: any): string {
  return track.artists?.map((artist: any) => artist.name).join(", ") || "Неизвестный исполнитель";
}

function ensureTrack(track: any): TrackStat {
  const id = String(track.id);
  const existing = stats.tracks[id];

  if (existing) {
    existing.title = track.title || existing.title;
    existing.artists = getArtistName(track);
    return existing;
  }

  const created: TrackStat = {
    id,
    title: track.title || "Без названия",
    artists: getArtistName(track),
    seconds: 0,
    plays: 0,
    lastPlayedAt: 0,
  };

  stats.tracks[id] = created;
  return created;
}

function ensureArtist(name: string): ArtistStat {
  const existing = stats.artists[name];
  if (existing) return existing;

  const created: ArtistStat = { name, seconds: 0, plays: 0 };
  stats.artists[name] = created;
  return created;
}

function registerPlay(track: any) {
  const trackStat = ensureTrack(track);
  const artist = ensureArtist(getArtistName(track));

  stats.totalPlays += 1;
  trackStat.plays += 1;
  trackStat.lastPlayedAt = Date.now();
  artist.plays += 1;
}

function saveStats(force = false) {
  if (!loaded) return;

  const now = Date.now();
  if (!force && now - lastSavedAt < SAVE_INTERVAL_MS) return;

  lastSavedAt = now;
  stats.updatedAt = now;
  window.yandexMusicMod.setStorageValue(STORAGE_KEY, stats);
}

function cleanupOldData() {
  const cutoff = Date.now() - 365 * 24 * 60 * 60 * 1000;

  for (const [day, seconds] of Object.entries(stats.days)) {
    const timestamp = new Date(`${day}T00:00:00`).getTime();
    if (!Number.isFinite(timestamp) || timestamp < cutoff || !seconds) {
      delete stats.days[day];
    }
  }

  const trackEntries = Object.entries(stats.tracks);
  if (trackEntries.length > 2000) {
    const sorted = trackEntries.sort(([, a], [, b]) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 1000);
    stats.tracks = Object.fromEntries(sorted);
  }
}

async function loadStats() {
  try {
    stats = normalizeStats(await window.yandexMusicMod.getStorageValue(STORAGE_KEY));
  } catch (error) {
    console.warn("[stats] Failed to load personal stats:", error);
  } finally {
    loaded = true;
  }
}

window.yandexMusicMod.onStorageChanged((key: string, value: any) => {
  if (key === STORAGE_KEY) {
    stats = normalizeStats(value);
    loaded = true;
  }
});

function tick() {
  if (!loaded) return;

  const now = Date.now();
  const playingResult = isPlaying();
  const trackResult = getTrackMeta();

  if (playingResult.isErr() || trackResult.isErr() || !playingResult.value) {
    if (lastTickAt !== null) {
      saveStats(true);
      lastTickAt = null;
    }
    return;
  }

  const track = trackResult.value;
  const trackId = String(track.id);
  const progressResult = getProgress();
  const position = progressResult.isOk() ? progressResult.value.position : 0;

  if (lastTrackId !== trackId) {
    registerPlay(track);
    lastTrackId = trackId;
    lastPosition = position;
    lastTickAt = now;
    saveStats(true);
    return;
  }

  const delta = lastTickAt === null ? 1 : Math.min((now - lastTickAt) / 1000, 5);
  lastTickAt = now;

  if (delta <= 0) return;

  const trackStat = ensureTrack(track);
  const artist = ensureArtist(getArtistName(track));
  const day = todayKey();

  stats.totalSeconds += delta;
  stats.days[day] = (stats.days[day] ?? 0) + delta;
  trackStat.seconds += delta;
  trackStat.lastPlayedAt = now;
  artist.seconds += delta;

  // Трек зациклили или запустили заново
  if (position < 5 && lastPosition > 30) {
    registerPlay(track);
    saveStats(true);
  }

  lastPosition = position;

  if (now - lastSavedAt >= SAVE_INTERVAL_MS) {
    cleanupOldData();
    saveStats(true);
  }
}

loadStats();
setInterval(tick, 1000);
window.addEventListener("beforeunload", () => saveStats(true));
