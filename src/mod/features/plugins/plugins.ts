import { getProgress, getTrackMeta, isPlaying } from "~/mod/features/utils/player";

type PluginStatus = {
  ok: boolean;
  error?: string;
  loadedAt: number;
};

type LoadedPlugin = {
  dispose: () => void;
};

const ENABLED_KEY = "plugins/enabled";
const STATUS_KEY = "plugins/status";
const RELOAD_KEY = "plugins/reloadToken";

let enabledPlugins: string[] = [];
let pluginStatus: Record<string, PluginStatus> = {};
let loadedPlugins = new Map<string, LoadedPlugin>();
let reloadTimer: number | null = null;
let lastTrackId: string | null = null;
const trackListeners = new Set<(track: any) => void>();

function normalizeEnabled(value: any): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.endsWith(".js"));
}

function normalizeStatus(value: any): Record<string, PluginStatus> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function notify(message: string, options?: any) {
  window.dispatchEvent(new CustomEvent("ym-mod-toast", { detail: { message, options } }));
}

function addStyle(css: string): () => void {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);
  return () => style.remove();
}

function unloadAll() {
  for (const plugin of loadedPlugins.values()) {
    try {
      plugin.dispose();
    } catch (error) {
      console.error("[plugins] Failed to unload plugin:", error);
    }
  }

  loadedPlugins.clear();
}

function executePlugin(fileName: string, code: string): LoadedPlugin {
  const disposers: Array<() => void> = [];

  const api = {
    version: window.VERSION,
    log: (...args: any[]) => console.log(`[plugin:${fileName}]`, ...args),
    toast: (message: string, options?: any) => notify(message, options),
    onDispose: (dispose: () => void) => {
      if (typeof dispose === "function") disposers.push(dispose);
    },
    storage: {
      get: (key: string) => window.yandexMusicMod.getStorageValue(`plugin/${fileName}/${key}`),
      set: (key: string, value: any) =>
        window.yandexMusicMod.setStorageValue(`plugin/${fileName}/${key}`, value),
      onChanged: (callback: (key: string, value: any) => void) => {
        const prefix = `plugin/${fileName}/`;
        const unsubscribe = window.yandexMusicMod.onStorageChanged((key: string, value: any) => {
          if (key.startsWith(prefix)) callback(key.slice(prefix.length), value);
        });
        disposers.push(unsubscribe);
        return unsubscribe;
      },
    },
    player: {
      getTrackMeta,
      getProgress,
      isPlaying,
      onTrackChange: (callback: (track: any) => void) => {
        trackListeners.add(callback);
        const unsubscribe = () => trackListeners.delete(callback);
        disposers.push(unsubscribe);
        return unsubscribe;
      },
    },
    ui: {
      toast: (message: string, options?: any) => notify(message, options),
      addStyle: (css: string) => {
        const dispose = addStyle(css);
        disposers.push(dispose);
        return dispose;
      },
    },
  };

  const pluginModule = { exports: {} as any };
  const factory = new Function(
    "api",
    "module",
    "exports",
    `"use strict";\n${code}\n;
      if (typeof onLoad === "function") module.exports.onLoad = onLoad;
      if (typeof onUnload === "function") module.exports.onUnload = onUnload;
      return module.exports;`,
  );

  const exportsResult = factory(api, pluginModule, pluginModule.exports);
  const plugin = exportsResult && typeof exportsResult === "object" ? exportsResult : pluginModule.exports;

  if (plugin && typeof plugin.onLoad === "function") {
    const dispose = plugin.onLoad();
    if (typeof dispose === "function") disposers.push(dispose);
  }

  return {
    dispose: () => {
      try {
        if (plugin && typeof plugin.onUnload === "function") plugin.onUnload();
      } finally {
        for (const dispose of disposers) {
          try {
            dispose();
          } catch (error) {
            console.error(`[plugins] Dispose error in ${fileName}:`, error);
          }
        }
      }
    },
  };
}

async function saveStatus() {
  window.yandexMusicMod.setStorageValue(STATUS_KEY, pluginStatus);
}

async function loadAll() {
  unloadAll();

  pluginStatus = normalizeStatus(await window.yandexMusicMod.getStorageValue(STATUS_KEY));

  for (const fileName of enabledPlugins) {
    try {
      const result = await window.yandexMusicMod.readPlugin(fileName);

      if (!result.success || !result.code) {
        pluginStatus[fileName] = {
          ok: false,
          error: result.error || "Не удалось прочитать плагин",
          loadedAt: Date.now(),
        };
        continue;
      }

      const loaded = executePlugin(fileName, result.code);
      loadedPlugins.set(fileName, loaded);
      pluginStatus[fileName] = { ok: true, loadedAt: Date.now() };
      console.log(`[plugins] Loaded ${fileName}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      pluginStatus[fileName] = { ok: false, error: message, loadedAt: Date.now() };
      console.error(`[plugins] Failed to load ${fileName}:`, error);
      notify(`Ошибка плагина ${fileName}`, { description: message });
    }
  }

  await saveStatus();
}

function scheduleReload() {
  if (reloadTimer !== null) window.clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(() => {
    reloadTimer = null;
    loadAll();
  }, 250);
}

window.yandexMusicMod.onStorageChanged((key: string, value: any) => {
  if (key === ENABLED_KEY) {
    enabledPlugins = normalizeEnabled(value);
    scheduleReload();
  } else if (key === RELOAD_KEY) {
    scheduleReload();
  } else if (key === STATUS_KEY) {
    pluginStatus = normalizeStatus(value);
  }
});

setInterval(() => {
  if (trackListeners.size === 0) return;

  const trackResult = getTrackMeta();
  if (trackResult.isErr()) return;

  const trackId = String(trackResult.value.id);
  if (trackId === lastTrackId) return;
  lastTrackId = trackId;

  for (const listener of trackListeners) {
    try {
      listener(trackResult.value);
    } catch (error) {
      console.error("[plugins] Track listener error:", error);
    }
  }
}, 1000);

(async () => {
  enabledPlugins = normalizeEnabled(await window.yandexMusicMod.getStorageValue(ENABLED_KEY));
  pluginStatus = normalizeStatus(await window.yandexMusicMod.getStorageValue(STATUS_KEY));
  await loadAll();
})();
