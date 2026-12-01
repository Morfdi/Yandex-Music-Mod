import { useEffect, useMemo, useState } from "react";

import type { PersonalStats } from "~/mod/features/stats/stats";

import { ExpandableCard } from "@ui/components/ui/expandable-card";
import { Button } from "@ui/components/ui/button";
import { Alert, AlertDescription } from "@ui/components/ui/alert";

import { BarChart3, CalendarDays, Clock, Music2, RotateCcw, Users } from "lucide-react";
import { toast } from "sonner";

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

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0 мин";

  const totalMinutes = Math.floor(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} мин`;

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours} ч ${minutes} мин` : `${hours} ч`;
}

function getLastDays(count: number): Array<{ key: string; label: string }> {
  const result: Array<{ key: string; label: string }> = [];
  const formatter = new Intl.DateTimeFormat("ru-RU", { weekday: "short" });

  for (let offset = count - 1; offset >= 0; offset--) {
    const date = new Date();
    date.setDate(date.getDate() - offset);
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    result.push({
      key: `${date.getFullYear()}-${month}-${day}`,
      label: formatter.format(date),
    });
  }

  return result;
}

export function Stats() {
  const [stats, setStats] = useState<PersonalStats>(createEmptyStats);

  useEffect(() => {
    (async () => {
      try {
        setStats(normalizeStats(await window.yandexMusicMod.getStorageValue("personalStats")));
      } catch (error) {
        console.warn("Failed to load personal stats:", error);
      }
    })();

    const unsubscribe = window.yandexMusicMod.onStorageChanged((key: string, value: any) => {
      if (key === "personalStats") setStats(normalizeStats(value));
    });

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  const topTracks = useMemo(
    () =>
      Object.values(stats.tracks)
        .sort((a, b) => b.seconds - a.seconds)
        .slice(0, 5),
    [stats],
  );

  const topArtists = useMemo(
    () =>
      Object.values(stats.artists)
        .sort((a, b) => b.seconds - a.seconds)
        .slice(0, 5),
    [stats],
  );

  const lastDays = useMemo(() => getLastDays(7), []);
  const maxDaySeconds = Math.max(1, ...lastDays.map((day) => stats.days[day.key] ?? 0));
  const maxTrackSeconds = Math.max(1, ...topTracks.map((track) => track.seconds));
  const maxArtistSeconds = Math.max(1, ...topArtists.map((artist) => artist.seconds));

  const handleReset = () => {
    if (!window.confirm("Удалить всю личную статистику? Это действие нельзя отменить.")) return;

    window.yandexMusicMod.setStorageValue("personalStats", createEmptyStats());
    setStats(createEmptyStats());
    toast.success("Статистика сброшена");
  };

  return (
    <ExpandableCard title="Личная статистика">
      <div className="flex flex-col gap-5 pt-2 px-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border bg-secondary/30 p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              Всего прослушано
            </div>
            <div className="mt-1 text-lg font-semibold text-foreground">{formatDuration(stats.totalSeconds)}</div>
          </div>

          <div className="rounded-lg border bg-secondary/30 p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <CalendarDays className="h-3.5 w-3.5" />
              Сегодня
            </div>
            <div className="mt-1 text-lg font-semibold text-foreground">
              {formatDuration(stats.days[todayKey()] ?? 0)}
            </div>
          </div>

          <div className="rounded-lg border bg-secondary/30 p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Music2 className="h-3.5 w-3.5" />
              Прослушиваний
            </div>
            <div className="mt-1 text-lg font-semibold text-foreground">{stats.totalPlays}</div>
          </div>

          <div className="rounded-lg border bg-secondary/30 p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Users className="h-3.5 w-3.5" />
              Треков / артистов
            </div>
            <div className="mt-1 text-lg font-semibold text-foreground">
              {Object.keys(stats.tracks).length} / {Object.keys(stats.artists).length}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <BarChart3 className="h-4 w-4" />
            Последние 7 дней
          </div>

          <div className="flex h-28 items-end gap-1.5 rounded-md border bg-secondary/20 p-2">
            {lastDays.map((day) => {
              const seconds = stats.days[day.key] ?? 0;
              const height = Math.max(4, (seconds / maxDaySeconds) * 100);

              return (
                <div key={day.key} className="flex flex-1 flex-col items-center justify-end gap-1">
                  <div
                    className="w-full rounded-sm bg-primary/80 transition-all"
                    style={{ height: `${height}%` }}
                    title={formatDuration(seconds)}
                  />
                  <span className="text-[10px] text-muted-foreground">{day.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {topTracks.length > 0 ? (
          <div className="flex flex-col gap-2">
            <div className="text-sm font-medium text-foreground">Топ треков</div>
            {topTracks.map((track, index) => (
              <div key={track.id} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="truncate text-foreground">
                    {index + 1}. {track.artists} — {track.title}
                  </span>
                  <span className="shrink-0 text-muted-foreground">{formatDuration(track.seconds)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${(track.seconds / maxTrackSeconds) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Alert variant="default" className="cursor-default">
            <AlertDescription className="text-sm text-muted-foreground">
              Пока нет данных. Включите музыку — статистика начнёт собираться автоматически.
            </AlertDescription>
          </Alert>
        )}

        {topArtists.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="text-sm font-medium text-foreground">Топ артистов</div>
            {topArtists.map((artist, index) => (
              <div key={artist.name} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="truncate text-foreground">
                    {index + 1}. {artist.name}
                  </span>
                  <span className="shrink-0 text-muted-foreground">{formatDuration(artist.seconds)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${(artist.seconds / maxArtistSeconds) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        <Button variant="outline" onClick={handleReset} className="self-start">
          <RotateCcw className="h-4 w-4" />
          Сбросить статистику
        </Button>
      </div>
    </ExpandableCard>
  );
}
