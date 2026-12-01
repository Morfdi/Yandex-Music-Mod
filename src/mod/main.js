const electron = require("electron");
const fs = require("fs");
const path = require("path");
const process = require("process");
const sanitize = require("sanitize-filename");
const axios = require("axios");

// ffmpeg-static (либа которая бандлит бинарники ffmpeg)
const pathToFfmpeg = require("ffmpeg-static").replaceAll("app.asar", "app.asar.unpacked");
const { exec } = require("child_process");
console.log("bundled ffmpeg binary path:", pathToFfmpeg);

const appFolder = electron.app.getPath("userData");
const settingsFilePath = path.join(appFolder, "mod_settings.json");
const defaultDownloadPath = path.join(appFolder, "Downloads");
const pluginsFolder = path.join(appFolder, "plugins");
const fontsFolder = path.join(appFolder, "fonts");

const EXAMPLE_PLUGIN = `// Пример плагина Yandex Music Mod.
// Плагин — обычный .js файл в этой папке.
// Включите его в меню мода → «Плагины».

api.log("Example plugin loaded");

function onLoad() {
  api.ui.toast("Пример плагина загружен");
  api.onDispose(
    api.player.onTrackChange((track) => {
      api.log("Сейчас играет:", track.artists.map((artist) => artist.name).join(", "), "—", track.title);
    }),
  );
}

function onUnload() {
  api.log("Example plugin unloaded");
}
`;

fs.mkdirSync(pluginsFolder, { recursive: true });
fs.mkdirSync(fontsFolder, { recursive: true });

// Диалоги должны открываться поверх окна приложения, иначе их легко не заметить.
function getDialogParent(event) {
  try {
    return event?.sender ? electron.BrowserWindow.fromWebContents(event.sender) : null;
  } catch {
    return null;
  }
}

async function showOpenDialogFor(event, options) {
  const parent = getDialogParent(event);
  return parent
    ? electron.dialog.showOpenDialog(parent, options)
    : electron.dialog.showOpenDialog(options);
}

const examplePluginPath = path.join(pluginsFolder, "example-plugin.js");
if (!fs.existsSync(examplePluginPath)) {
  fs.writeFileSync(examplePluginPath, EXAMPLE_PLUGIN, "utf8");
}

// Создание папки для хранения настроек пользователя
fs.mkdir(appFolder, { recursive: true }, (err) => {
  if (err) return console.error(err);
  console.log("mod_settings directory created successfully!");
});

// Создание папки для загрузки треков
fs.mkdir(defaultDownloadPath, { recursive: true }, (err) => {
  if (err) return console.error(err);
  console.log("Default download directory created successfully!");
});

if (!fs.existsSync(settingsFilePath)) {
  // Initialize settings with default download path on first run
  const initialSettings = {
    downloadFolderPath: defaultDownloadPath,
  };
  fs.writeFileSync(settingsFilePath, JSON.stringify(initialSettings, null, 2));
} else {
  try {
    const settings = JSON.parse(fs.readFileSync(settingsFilePath, "utf8"));
    // Set default download path if not already set
    if (!settings.downloadFolderPath) {
      settings.downloadFolderPath = defaultDownloadPath;
      fs.writeFileSync(settingsFilePath, JSON.stringify(settings, null, 2));
    }
  } catch (e) {
    // If settings file is corrupted, recreate with defaults
    const initialSettings = {
      downloadFolderPath: defaultDownloadPath,
    };
    fs.writeFileSync(settingsFilePath, JSON.stringify(initialSettings, null, 2));
  }
}

// window API - запрос настроек пользователя
electron.ipcMain.handle("yandexMusicMod.getStorageValue", (_ev, key) => {
  const settings = fs.readFileSync(settingsFilePath, "utf8") || "{}";
  const parsed = JSON.parse(settings);
  return parsed[key] !== undefined ? parsed[key] : null;
});

// window API - установка настроек пользователя
electron.ipcMain.on("yandexMusicMod.setStorageValue", (_ev, key, value) => {
  const settings = JSON.parse(fs.readFileSync(settingsFilePath, "utf8"));
  settings[key] = value;
  fs.writeFileSync(settingsFilePath, JSON.stringify(settings, null, 2));

  electron.BrowserWindow.getAllWindows().forEach((window) =>
    window.webContents.send("yandexMusicMod.storageValueUpdated", key, value),
  );
});

// window API - выбор папки для загрузки треков
electron.ipcMain.handle("yandexMusicMod.selectDownloadFolder", async (_ev) => {
  const result = await electron.dialog.showOpenDialog({
    properties: ["openDirectory"],
    title: "Выберите папку для загрузки треков",
  });

  if (result.canceled || !result.filePaths.length) {
    return { success: false, path: null };
  }

  return { success: true, path: result.filePaths[0] };
});

// window API - выбор файла с текстом песни
electron.ipcMain.handle("yandexMusicMod.selectLyricsFile", async (event) => {
  const result = await showOpenDialogFor(event, {
    properties: ["openFile"],
    title: "Выберите файл с текстом песни",
    filters: [
      { name: "Текст песни", extensions: ["txt", "lrc", "text"] },
      { name: "Все файлы", extensions: ["*"] },
    ],
  });

  if (result.canceled || !result.filePaths.length) {
    return { success: false, path: null, fileName: null, content: null };
  }

  const filePath = result.filePaths[0];

  try {
    const buffer = fs.readFileSync(filePath);
    let content;

    // UTF-8 BOM
    if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
      content = buffer.subarray(3).toString("utf8");
    } else {
      content = buffer.toString("utf8");

      // Если в тексте есть символы замены, скорее всего файл в Windows-1251
      if (content.includes("\uFFFD")) {
        try {
          content = new TextDecoder("windows-1251").decode(buffer);
        } catch (e) {
          console.warn("Failed to decode lyrics file as windows-1251:", e);
        }
      }
    }

    content = content.replace(/\r\n?/g, "\n");

    return {
      success: true,
      path: filePath,
      fileName: path.basename(filePath),
      content,
    };
  } catch (error) {
    console.error("Failed to read lyrics file:", error);
    return { success: false, path: filePath, fileName: path.basename(filePath), content: null, error: error.message };
  }
});

// window API - плагины
electron.ipcMain.handle("yandexMusicMod.listPlugins", () => {
  try {
    return fs
      .readdirSync(pluginsFolder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".js"))
      .map((entry) => {
        const stat = fs.statSync(path.join(pluginsFolder, entry.name));
        return {
          fileName: entry.name,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
        };
      })
      .sort((a, b) => a.fileName.localeCompare(b.fileName));
  } catch (error) {
    console.error("Failed to list plugins:", error);
    return [];
  }
});

electron.ipcMain.handle("yandexMusicMod.readPlugin", (_ev, fileName) => {
  try {
    const safeName = path.basename(String(fileName));
    if (safeName !== fileName || !safeName.endsWith(".js")) {
      return { success: false, error: "Некорректное имя плагина" };
    }

    const pluginPath = path.join(pluginsFolder, safeName);
    if (!fs.existsSync(pluginPath)) {
      return { success: false, error: "Плагин не найден" };
    }

    return { success: true, code: fs.readFileSync(pluginPath, "utf8") };
  } catch (error) {
    console.error("Failed to read plugin:", error);
    return { success: false, error: error.message };
  }
});

electron.ipcMain.handle("yandexMusicMod.openPluginsFolder", async () => {
  const result = await electron.shell.openPath(pluginsFolder);
  return { success: !result, error: result || undefined, path: pluginsFolder };
});

electron.ipcMain.handle("yandexMusicMod.getPluginsFolder", () => pluginsFolder);

electron.ipcMain.handle("yandexMusicMod.installPlugin", async (event) => {
  const result = await showOpenDialogFor(event, {
    properties: ["openFile"],
    title: "Выберите плагин",
    filters: [{ name: "JavaScript плагин", extensions: ["js"] }],
  });

  if (result.canceled || !result.filePaths.length) {
    return { success: false, error: "Отменено" };
  }

  try {
    const sourcePath = result.filePaths[0];
    let fileName = sanitize(path.basename(sourcePath));
    if (!fileName.endsWith(".js")) fileName += ".js";

    let destinationPath = path.join(pluginsFolder, fileName);
    if (fs.existsSync(destinationPath)) {
      const baseName = path.basename(fileName, ".js");
      fileName = `${baseName}-${Date.now()}.js`;
      destinationPath = path.join(pluginsFolder, fileName);
    }

    fs.copyFileSync(sourcePath, destinationPath);
    return { success: true, fileName };
  } catch (error) {
    console.error("Failed to install plugin:", error);
    return { success: false, error: error.message };
  }
});

electron.ipcMain.handle("yandexMusicMod.deletePlugin", (_ev, fileName) => {
  try {
    const safeName = path.basename(String(fileName));
    if (safeName !== fileName || !safeName.endsWith(".js")) {
      return { success: false, error: "Некорректное имя плагина" };
    }

    const pluginPath = path.join(pluginsFolder, safeName);
    if (!fs.existsSync(pluginPath)) {
      return { success: false, error: "Плагин не найден" };
    }

    fs.unlinkSync(pluginPath);
    return { success: true };
  } catch (error) {
    console.error("Failed to delete plugin:", error);
    return { success: false, error: error.message };
  }
});

// Шрифты: выбор локального файла и чтение его как data URL
const FONT_MIME_TYPES = {
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
};

electron.ipcMain.handle("yandexMusicMod.selectFontFile", async (event) => {
  try {
    const result = await showOpenDialogFor(event, {
      title: "Выберите файл шрифта",
      properties: ["openFile"],
      filters: [{ name: "Шрифты", extensions: Object.keys(FONT_MIME_TYPES) }],
    });

    if (result.canceled || !result.filePaths.length) {
      return { success: false, canceled: true };
    }

    const sourcePath = result.filePaths[0];
    const extension = path.extname(sourcePath).slice(1).toLowerCase();
    if (!FONT_MIME_TYPES[extension]) {
      return { success: false, error: "Неподдерживаемый формат шрифта" };
    }

    const baseName = sanitize(path.basename(sourcePath, path.extname(sourcePath))) || "custom-font";
    let fileName = `${baseName}.${extension}`;
    let index = 1;
    while (fs.existsSync(path.join(fontsFolder, fileName)) && path.resolve(sourcePath) !== path.resolve(path.join(fontsFolder, fileName))) {
      fileName = `${baseName}-${index++}.${extension}`;
    }

    const destinationPath = path.join(fontsFolder, fileName);
    if (path.resolve(sourcePath) !== path.resolve(destinationPath)) {
      fs.copyFileSync(sourcePath, destinationPath);
    }

    return {
      success: true,
      fileName,
      family: path.basename(fileName, path.extname(fileName)),
      extension,
    };
  } catch (error) {
    console.error("Failed to select font file:", error);
    return { success: false, error: error.message };
  }
});

electron.ipcMain.handle("yandexMusicMod.getFontFile", (_ev, fileName) => {
  try {
    const safeName = sanitize(path.basename(String(fileName || "")));
    if (!safeName || safeName !== String(fileName)) {
      return { success: false, error: "Некорректное имя файла" };
    }

    const fontPath = path.join(fontsFolder, safeName);
    if (!fs.existsSync(fontPath)) {
      return { success: false, error: "Файл шрифта не найден" };
    }

    const extension = path.extname(fontPath).slice(1).toLowerCase();
    const mimeType = FONT_MIME_TYPES[extension];
    if (!mimeType) {
      return { success: false, error: "Неподдерживаемый формат шрифта" };
    }

    const base64 = fs.readFileSync(fontPath).toString("base64");
    return {
      success: true,
      fileName: safeName,
      family: path.basename(safeName, path.extname(safeName)),
      dataUrl: `data:${mimeType};base64,${base64}`,
    };
  } catch (error) {
    console.error("Failed to read font file:", error);
    return { success: false, error: error.message };
  }
});

// window API - открытие папки для загрузки треков
electron.ipcMain.handle("yandexMusicMod.openFolder", async (_ev, folderPath) => {
  try {
    require("child_process").exec(`start "" "${folderPath}"`);
    return { success: true };
  } catch (error) {
    console.error("Failed to open folder:", error);
    return { success: false, error: error.message };
  }
});

// window API - загрузка трека
electron.ipcMain.handle(
  "yandexMusicMod.downloadTrack",
  async (_ev, downloadInfo, trackMeta, customDownloadPath = null, saveAsMp3 = false) => {
    console.log("Backend get download request: ", downloadInfo.url, "saveAsMp3:", saveAsMp3);

    let saveFolder;
    if (customDownloadPath) {
      saveFolder = customDownloadPath;
    } else {
      // Use saved download path from settings or fall back to legacy default
      try {
        const settings = JSON.parse(fs.readFileSync(settingsFilePath, "utf8"));
        saveFolder = settings.downloadFolderPath || process.env.USERPROFILE + "\\YandexMod Download";
      } catch (e) {
        saveFolder = process.env.USERPROFILE + "\\YandexMod Download";
      }
    }
    if (!fs.existsSync(saveFolder)) {
      fs.mkdirSync(saveFolder, { recursive: true });
    }

    // Generate filename from trackMeta or use default
    // Если включена галочка «Сохранять в MP3», всегда конвертируем в MP3.
    // Иначе сохраняем FLAC для lossless-качества и MP3 для остальных вариантов.
    const fileExtension = saveAsMp3 || !downloadInfo.codec.includes("flac") ? "mp3" : "flac";
    const trackFileName = sanitize(
      `${trackMeta.artists.map((a) => a.name).join(", ")} - ${trackMeta.title} ${trackMeta.version || ""}`,
    )
      .trim()
      .substring(0, 250);
    const trackFilePath = path.join(saveFolder, `${trackFileName}.${fileExtension}`);
    const trackTempFilePath = path.join(saveFolder, `${Math.random().toString(36).substring(2, 7)}.${fileExtension}`);
    const trackCoverPath = path.join(saveFolder, `${trackFileName}.jpg`);

    try {
      // Download file using axios with arraybuffer response type
      const response = await axios.get(downloadInfo.url, {
        responseType: "arraybuffer",
        validateStatus: () => true, // Following neverthrow integration pattern
      });

      if (response.status !== 200) {
        console.error(`Download failed with status: ${response.status}`);
        return { ok: false, error: "Download failed" };
      }

      // Decrypt the data using the decryptYandexAudio function
      const decryptedData = await decryptYandexAudio(response.data, downloadInfo.key);

      // Write decrypted data to file
      try {
        fs.writeFileSync(trackFilePath, Buffer.from(decryptedData));
        console.log("Download and Decryption Completed");
      } catch (err) {
        console.error("Error saving decrypted file:", err);
        return { ok: false, error: "Error saving decrypted file: " + err };
      }

      // 2. Copy/reencode audio using direct ffmpeg command
      await new Promise((resolve, reject) => {
        const ffmpegArgs = ["-i", JSON.stringify(trackFilePath), "-vn"];

        if (fileExtension === "mp3") {
          // 320 kbps — максимальное качество для MP3
          ffmpegArgs.push("-c:a", "libmp3lame", "-b:a", "320k");
        } else {
          ffmpegArgs.push("-c:a", "flac");
        }

        ffmpegArgs.push("-y", JSON.stringify(trackTempFilePath));
        const command = `${JSON.stringify(pathToFfmpeg)} ${ffmpegArgs.join(" ")}`;

        console.log("Executing FFmpeg command:", command);

        exec(command, (error, stdout, stderr) => {
          if (error) {
            console.error("FFmpeg stderr:", stderr);
            console.error("FFmpeg error:", error);
            reject(new Error(`FFmpeg process failed. Command: ${command}. Error: ${error.message}`));
          } else {
            resolve();
          }
        });
      });

      // Build ffmpeg arguments for adding metadata and cover
      const ffmpegArgs = ["-i", JSON.stringify(trackTempFilePath)];

      // === Download cover art ===
      if (trackMeta.coverUri) {
        try {
          const url = `https://${trackMeta.coverUri.replaceAll("%%", "orig")}`;
          const coverResponse = await axios.get(url, { responseType: "arraybuffer" });
          fs.writeFileSync(trackCoverPath, coverResponse.data);

          ffmpegArgs.push("-i", JSON.stringify(trackCoverPath));
          ffmpegArgs.push("-map", "0:a", "-map", "1:v", "-y");
        } catch (err) {
          console.warn("Failed to download cover art:", err);
        }
      }

      // Add metadata
      ffmpegArgs.push("-c", "copy");
      ffmpegArgs.push("-id3v2_version", "3");

      if (trackMeta.title) {
        ffmpegArgs.push("-metadata", JSON.stringify(`title=${trackMeta.title}`));
      }
      if (trackMeta.version) {
        ffmpegArgs.push("-metadata", JSON.stringify(`subtitle=${trackMeta.version}`));
      }
      if (trackMeta.artists && trackMeta.artists.length > 0) {
        ffmpegArgs.push("-metadata", JSON.stringify(`artist=${trackMeta.artists.map((a) => a.name).join("/")}`));
      }
      if (trackMeta.albums?.[0]?.title) {
        ffmpegArgs.push("-metadata", JSON.stringify(`album=${trackMeta.albums[0].title}`));
      }
      if (trackMeta.albums?.[0]?.genre) {
        ffmpegArgs.push("-metadata", JSON.stringify(`genre=${trackMeta.albums[0].genre}`));
      }
      if (trackMeta.albums?.[0]?.trackPosition?.index) {
        ffmpegArgs.push("-metadata", JSON.stringify(`track=${trackMeta.albums[0].trackPosition.index}`));
      }
      if (trackMeta.albums?.[0]?.year) {
        ffmpegArgs.push("-metadata", JSON.stringify(`date=${trackMeta.albums[0].year}`));
      }
      if (trackMeta.albums?.[0]?.releaseDate) {
        ffmpegArgs.push("-metadata", JSON.stringify(`releaseDate=${trackMeta.albums[0].releaseDate}`));
      }
      ffmpegArgs.push("-metadata", JSON.stringify("encoded_by=yandexMusicMod"));

      ffmpegArgs.push(JSON.stringify(trackFilePath));

      console.log("ffmpegArgs", ffmpegArgs);

      // Execute ffmpeg command to add metadata and cover
      await new Promise((resolve, reject) => {
        const command = `${pathToFfmpeg} ${ffmpegArgs.join(" ")}`;

        console.log("Executing FFmpeg metadata command:", command);

        exec(command, (error, stdout, stderr) => {
          if (error) {
            console.error("FFmpeg metadata stderr:", stderr);
            console.error("FFmpeg metadata error:", error);
            reject(new Error(`FFmpeg metadata process failed. Command: ${command}. Error: ${error.message}`));
          } else {
            // Clean up temporary files
            if (fs.existsSync(trackTempFilePath)) {
              fs.unlinkSync(trackTempFilePath);
            }

            resolve();
          }
        });

        console.log("Download completed.");
      });
    } catch (err) {
      console.error("Download or decryption failed:", err);
      return { ok: false, error: "Download or decryption failed: " + err };
    }

    return { ok: true };
  },
);

// window API - открытие папки для загрузки треков
electron.ipcMain.on("yandexMusicMod.openDownloadDirectory", (_ev) => {
  let saveFolder;
  try {
    const settings = JSON.parse(fs.readFileSync(settingsFilePath, "utf8"));
    saveFolder = settings.downloadFolderPath || process.env.USERPROFILE + "\\YandexMod Download";
  } catch (e) {
    saveFolder = process.env.USERPROFILE + "\\YandexMod Download";
  }
  require("child_process").exec('start "" "' + saveFolder + '"');
});

// Функция для расшифровки зашифрованного трека
async function decryptYandexAudio(encryptedData, secretKey) {
  const hexToUint8Array = (hexString) => new Uint8Array(hexString.match(/.{1,2}/g).map((byte) => parseInt(byte, 16)));
  const cryptoKey = await crypto.subtle.importKey("raw", hexToUint8Array(secretKey), { name: "AES-CTR" }, false, [
    "encrypt",
    "decrypt",
  ]);

  let counter = new Uint8Array(16);
  return crypto.subtle.decrypt({ name: "AES-CTR", counter, length: 128 }, cryptoKey, encryptedData);
}

// Discord RPC (из-за того, что main.js не бандлится а просто добавляется в оригинальный index.js, все импорты приходится делать вручную. Строчка ниже просто заменится на содержимое файла src\mod\features\utils\discordRPC.js)
mod_require("discordRPC");
