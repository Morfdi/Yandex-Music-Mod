electron_1.contextBridge.exposeInMainWorld("yandexMusicMod", {
  getStorageValue: (key: string) => electron_1.ipcRenderer.invoke("yandexMusicMod.getStorageValue", key),
  setStorageValue: (key: string, value: any) =>
    electron_1.ipcRenderer.send("yandexMusicMod.setStorageValue", key, value),
  onStorageChanged: (cb: Function) => {
    const listener = (_e, key, value) => cb(key, value);
    electron_1.ipcRenderer.on("yandexMusicMod.storageValueUpdated", listener);
    return () => electron_1.ipcRenderer.removeListener("yandexMusicMod.storageValueUpdated", listener);
  },
  downloadTrack: (downloadInfo: any, trackMeta: any, customDownloadPath?: string, saveAsMp3?: boolean) =>
    electron_1.ipcRenderer.invoke(
      "yandexMusicMod.downloadTrack",
      downloadInfo,
      trackMeta,
      customDownloadPath,
      saveAsMp3,
    ),
  openDownloadDirectory: () => electron_1.ipcRenderer.send("yandexMusicMod.openDownloadDirectory"),
  selectDownloadFolder: () => electron_1.ipcRenderer.invoke("yandexMusicMod.selectDownloadFolder"),
  selectLyricsFile: () => electron_1.ipcRenderer.invoke("yandexMusicMod.selectLyricsFile"),
  listPlugins: () => electron_1.ipcRenderer.invoke("yandexMusicMod.listPlugins"),
  readPlugin: (fileName: string) => electron_1.ipcRenderer.invoke("yandexMusicMod.readPlugin", fileName),
  openPluginsFolder: () => electron_1.ipcRenderer.invoke("yandexMusicMod.openPluginsFolder"),
  getPluginsFolder: () => electron_1.ipcRenderer.invoke("yandexMusicMod.getPluginsFolder"),
  installPlugin: () => electron_1.ipcRenderer.invoke("yandexMusicMod.installPlugin"),
  deletePlugin: (fileName: string) => electron_1.ipcRenderer.invoke("yandexMusicMod.deletePlugin", fileName),
  selectFontFile: () => electron_1.ipcRenderer.invoke("yandexMusicMod.selectFontFile"),
  getFontFile: (fileName: string) => electron_1.ipcRenderer.invoke("yandexMusicMod.getFontFile", fileName),
  openFolder: (folderPath: string) => electron_1.ipcRenderer.invoke("yandexMusicMod.openFolder", folderPath),
});
