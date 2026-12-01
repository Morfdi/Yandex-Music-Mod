/// <reference path="../../../../types/global.d.ts" />

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { getTrackMeta } from "~/mod/features/utils/player";
import type { CustomLyricsMap } from "~/mod/features/custom-lyrics/custom-lyrics";

import { ExpandableCard } from "@ui/components/ui/expandable-card";
import { Button } from "@ui/components/ui/button";
import { Alert, AlertDescription } from "@ui/components/ui/alert";

import { FileText, Info, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

function normalizeMap(value: any): CustomLyricsMap {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

export function CustomLyrics() {
  const [lyricsMap, setLyricsMap] = useState<CustomLyricsMap>({});
  const [isSaving, setIsSaving] = useState(false);
  const [manualText, setManualText] = useState("");

  const getTrackMetaQuery = useQuery({
    queryKey: ["custom-lyrics-track-meta"],
    queryFn: async () => {
      const data = getTrackMeta();
      if (data.isErr()) throw data.error;
      return data.value;
    },
    enabled: true,
    retry: false,
    staleTime: 500,
    refetchInterval: 500,
  });

  useEffect(() => {
    (async () => {
      try {
        setLyricsMap(
          normalizeMap(
            await window.yandexMusicMod.getStorageValue("customLyrics"),
          ),
        );
      } catch (error) {
        console.warn("Failed to load custom lyrics:", error);
      }
    })();

    const unsubscribe = window.yandexMusicMod.onStorageChanged(
      (key: string, value: any) => {
        if (key === "customLyrics") setLyricsMap(normalizeMap(value));
      },
    );

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  const track = getTrackMetaQuery.data;
  const trackId = track ? String(track.id) : null;
  const entry = trackId ? lyricsMap[trackId] : undefined;

  const trackTitle = track
    ? `${track.artists?.map((artist: any) => artist.name).join(", ") || "Неизвестный исполнитель"} — ${track.title}`
    : null;

  useEffect(() => {
    setManualText(entry?.content ?? "");
  }, [trackId, entry?.content]);

  const handleSelectFile = async () => {
    if (!track || !trackId) {
      toast.warning("Сначала включите трек");
      return;
    }

    setIsSaving(true);

    try {
      const result = await window.yandexMusicMod.selectLyricsFile();

      if (!result.success || !result.content) {
        if (result.error) {
          toast.error("Не удалось прочитать файл", {
            description: result.error,
          });
        }
        return;
      }

      const nextMap: CustomLyricsMap = {
        ...lyricsMap,
        [trackId]: {
          content: result.content,
          fileName: result.fileName ?? undefined,
          title: track.title,
          artist: track.artists?.map((artist: any) => artist.name).join(", "),
          updatedAt: Date.now(),
        },
      };

      window.yandexMusicMod.setStorageValue("customLyrics", nextMap);
      setLyricsMap(nextMap);

      toast.success("Свой текст добавлен", {
        description: result.fileName ?? undefined,
      });
    } catch (error) {
      console.error("Failed to select lyrics file:", error);
      toast.error("Не удалось добавить текст");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveManual = () => {
    if (!track || !trackId) {
      toast.warning("Сначала включите трек");
      return;
    }

    const content = manualText.trim();
    if (!content) {
      toast.warning("Введите текст песни");
      return;
    }

    const nextMap: CustomLyricsMap = {
      ...lyricsMap,
      [trackId]: {
        content,
        fileName: "Добавлено вручную",
        title: track.title,
        artist: track.artists?.map((artist: any) => artist.name).join(", "),
        updatedAt: Date.now(),
      },
    };

    window.yandexMusicMod.setStorageValue("customLyrics", nextMap);
    setLyricsMap(nextMap);
    toast.success("Текст добавлен");
  };

  const handleRemove = () => {
    if (!trackId) return;

    const nextMap = { ...lyricsMap };
    delete nextMap[trackId];

    window.yandexMusicMod.setStorageValue("customLyrics", nextMap);
    setLyricsMap(nextMap);

    toast.success("Свой текст удалён");
  };

  return (
    <ExpandableCard title="Свой текст песни">
      <div className="flex flex-col gap-4 pt-2 px-3">
        <div className="text-sm text-muted-foreground">
          {trackTitle ? (
            <>
              Текущий трек:{" "}
              <span className="text-foreground font-medium">{trackTitle}</span>
            </>
          ) : (
            "Включите трек, чтобы добавить свой текст"
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="default"
            onClick={handleSelectFile}
            disabled={isSaving}
          >
            <Upload className="h-4 w-4" />
            {entry ? "Заменить файл" : "Выбрать файл"}
          </Button>

          {entry && (
            <Button variant="outline" onClick={handleRemove}>
              <Trash2 className="h-4 w-4" />
              Удалить
            </Button>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-foreground">Добавить текст вручную</span>
          <textarea
            value={manualText}
            onChange={(event) => setManualText(event.target.value)}
            placeholder="Вставьте текст песни или строки в формате .lrc…"
            className="min-h-32 w-full resize-y rounded-md border border-border bg-secondary/30 p-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            spellCheck={false}
          />
          <Button
            variant="default"
            onClick={handleSaveManual}
            disabled={!manualText.trim()}
          >
            <FileText className="h-4 w-4" />
            Добавить текст
          </Button>
        </div>

        {entry ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5 truncate">
                <FileText className="h-3.5 w-3.5 shrink-0" />
                {entry.fileName || "Файл с текстом"}
              </span>
              <span className="shrink-0">
                {
                  entry.content
                    .split("\n")
                    .filter((line) => line.trim().length > 0).length
                }{" "}
                строк
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border bg-secondary/30 p-3 text-sm text-foreground">
              {entry.content}
            </div>

            <span className="text-xs text-muted-foreground">
              Текст появится в полноэкранном плеере на вкладке текста. Для
              синхронизации строк используйте формат .lrc — строки будут
              подсвечиваться по ходу трека.
            </span>
          </div>
        ) : (
          <Alert variant="default" className="cursor-default">
            <Info />
            <AlertDescription className="text-sm text-muted-foreground">
              Поддерживаются файлы .txt и .lrc. Текст привязывается к текущему
              треку и сохраняется в настройках мода, поэтому его можно добавить
              даже для песни без официального текста.
            </AlertDescription>
          </Alert>
        )}
      </div>
    </ExpandableCard>
  );
}
