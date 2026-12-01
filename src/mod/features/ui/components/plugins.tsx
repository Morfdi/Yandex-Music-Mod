import { useEffect, useState } from "react";

import { ExpandableCard } from "@ui/components/ui/expandable-card";
import { Button } from "@ui/components/ui/button";
import { Label } from "@ui/components/ui/label";
import { Switch } from "@ui/components/ui/switch";
import { Alert, AlertDescription } from "@ui/components/ui/alert";

import { AlertCircle, FolderOpen, Puzzle, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

type PluginInfo = {
  fileName: string;
  size: number;
  mtimeMs: number;
};

type PluginStatus = {
  ok: boolean;
  error?: string;
  loadedAt: number;
};

function normalizeEnabled(value: any): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.endsWith(".js"));
}

function normalizeStatus(value: any): Record<string, PluginStatus> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  return `${(bytes / 1024).toFixed(1)} КБ`;
}

export function Plugins() {
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [enabled, setEnabled] = useState<string[]>([]);
  const [status, setStatus] = useState<Record<string, PluginStatus>>({});
  const [isBusy, setIsBusy] = useState(false);

  const refresh = async () => {
    try {
      const [list, enabledValue, statusValue] = await Promise.all([
        window.yandexMusicMod.listPlugins(),
        window.yandexMusicMod.getStorageValue("plugins/enabled"),
        window.yandexMusicMod.getStorageValue("plugins/status"),
      ]);

      setPlugins(list);
      setEnabled(normalizeEnabled(enabledValue));
      setStatus(normalizeStatus(statusValue));
    } catch (error) {
      console.error("Failed to load plugins:", error);
    }
  };

  useEffect(() => {
    refresh();

    const unsubscribe = window.yandexMusicMod.onStorageChanged((key: string, value: any) => {
      if (key === "plugins/enabled") setEnabled(normalizeEnabled(value));
      if (key === "plugins/status") setStatus(normalizeStatus(value));
      if (key === "plugins/reloadToken") refresh();
    });

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  const setPluginEnabled = (fileName: string, isEnabled: boolean) => {
    const next = isEnabled
      ? Array.from(new Set([...enabled, fileName]))
      : enabled.filter((item) => item !== fileName);

    setEnabled(next);
    window.yandexMusicMod.setStorageValue("plugins/enabled", next);
  };

  const handleInstall = async () => {
    setIsBusy(true);
    try {
      const result = await window.yandexMusicMod.installPlugin();
      if (result.success) {
        await refresh();
        toast.success("Плагин установлен", { description: result.fileName });
      } else if (result.error !== "Отменено") {
        toast.error("Не удалось установить плагин", { description: result.error });
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async (fileName: string) => {
    if (!window.confirm(`Удалить плагин «${fileName}»?`)) return;

    setIsBusy(true);
    try {
      const result = await window.yandexMusicMod.deletePlugin(fileName);
      if (result.success) {
        const next = enabled.filter((item) => item !== fileName);
        window.yandexMusicMod.setStorageValue("plugins/enabled", next);
        await refresh();
        toast.success("Плагин удалён");
      } else {
        toast.error("Не удалось удалить плагин", { description: result.error });
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleReload = () => {
    window.yandexMusicMod.setStorageValue("plugins/reloadToken", Date.now());
    toast.success("Плагины перезагружены");
  };

  return (
    <ExpandableCard title="Плагины">
      <div className="flex flex-col gap-4 pt-2 px-3">
        <div className="flex flex-wrap gap-2">
          <Button variant="default" onClick={handleInstall} disabled={isBusy}>
            <Upload className="h-4 w-4" />
            Установить плагин
          </Button>
          <Button variant="outline" onClick={() => window.yandexMusicMod.openPluginsFolder()}>
            <FolderOpen className="h-4 w-4" />
            Открыть папку
          </Button>
          <Button variant="outline" onClick={handleReload} disabled={isBusy}>
            <RefreshCw className="h-4 w-4" />
            Перезагрузить
          </Button>
        </div>

        {plugins.length === 0 ? (
          <Alert variant="default" className="cursor-default">
            <AlertDescription className="text-sm text-muted-foreground">
              В папке плагинов пока нет .js файлов. Нажмите «Открыть папку» — там уже лежит пример
              example-plugin.js.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="flex flex-col gap-2">
            {plugins.map((plugin) => {
              const pluginStatus = status[plugin.fileName];
              const isEnabled = enabled.includes(plugin.fileName);

              return (
                <div key={plugin.fileName} className="flex flex-col gap-2 rounded-md border bg-secondary/20 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <Puzzle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-foreground">{plugin.fileName}</div>
                        <div className="text-xs text-muted-foreground">
                          {formatSize(plugin.size)} · {new Date(plugin.mtimeMs).toLocaleDateString("ru-RU")}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Switch
                        id={`plugin-${plugin.fileName}`}
                        checked={isEnabled}
                        onCheckedChange={(checked) => setPluginEnabled(plugin.fileName, checked)}
                      />
                      <Label htmlFor={`plugin-${plugin.fileName}`} className="cursor-pointer text-xs">
                        Вкл.
                      </Label>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(plugin.fileName)}
                        disabled={isBusy}
                        title="Удалить плагин"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>

                  {isEnabled && pluginStatus && (
                    <div
                      className={`flex items-start gap-2 text-xs ${
                        pluginStatus.ok ? "text-muted-foreground" : "text-destructive"
                      }`}
                    >
                      {!pluginStatus.ok && <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                      <span className="break-words">
                        {pluginStatus.ok
                          ? `Загружен ${new Date(pluginStatus.loadedAt).toLocaleTimeString("ru-RU")}`
                          : pluginStatus.error || "Ошибка загрузки"}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <Alert variant="default" className="cursor-default">
          <AlertDescription className="text-xs text-muted-foreground">
            Плагины — локальные JavaScript-файлы. Они выполняются внутри приложения и имеют доступ к плееру,
            настройкам мода и DOM. Включайте только те плагины, которым доверяете.
          </AlertDescription>
        </Alert>
      </div>
    </ExpandableCard>
  );
}
