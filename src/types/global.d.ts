declare global {
  interface Window {
    yandexMusicMod: {
      getStorageValue: (key: string) => any;
      setStorageValue: (key: string, value: any) => void;
      onStorageChanged: (cb: Function) => () => void;
      downloadTrack: (
        downloadInfo: any,
        trackMeta: any,
        customDownloadPath?: string,
        saveAsMp3?: boolean,
      ) => any;
      selectDownloadFolder: () => Promise<{
        success: boolean;
        path: string | null;
      }>;
      selectLyricsFile: () => Promise<{
        success: boolean;
        path: string | null;
        fileName: string | null;
        content: string | null;
        error?: string;
      }>;
      listPlugins: () => Promise<
        Array<{ fileName: string; size: number; mtimeMs: number }>
      >;
      readPlugin: (
        fileName: string,
      ) => Promise<{ success: boolean; code?: string; error?: string }>;
      openPluginsFolder: () => Promise<{
        success: boolean;
        error?: string;
        path: string;
      }>;
      getPluginsFolder: () => Promise<string>;
      installPlugin: () => Promise<{
        success: boolean;
        fileName?: string;
        error?: string;
      }>;
      deletePlugin: (
        fileName: string,
      ) => Promise<{ success: boolean; error?: string }>;
      selectFontFile: () => Promise<{
        success: boolean;
        canceled?: boolean;
        fileName?: string;
        family?: string;
        extension?: string;
        error?: string;
      }>;
      getFontFile: (
        fileName: string,
      ) => Promise<{
        success: boolean;
        fileName?: string;
        family?: string;
        dataUrl?: string;
        error?: string;
      }>;
      openFolder: (
        folderPath: string,
      ) => Promise<{ success: boolean; error?: string }>;
    };
    VERSION: string;
    __getPlayerState: () => any;
  }
}

export {};
