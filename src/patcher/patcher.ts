import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "url";
import asar from "asar";
import { prettifyDirectory } from "./prettier";
const _7z = require("7zip-min");
import { $ } from "bun";

import { downloadBuild } from "./api";
import type { AppBuild } from "~/types/AppBuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const __projectRoot = path.resolve(__dirname, "..", "..");

const FFMPEG_STATIC_RELEASE = "b6.1.1";

/**
 * ffmpeg-static кладёт бинарник только для платформы, на которой выполняется
 * postinstall. Bun блокирует postinstall-скрипты, поэтому при необходимости
 * скачиваем подходящий бинарник сами.
 */
async function ensureFfmpegBinary(moddedDir: string) {
  const platform = process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux";
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  const binaryName = platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  const packageDir = path.join(moddedDir, "node_modules", "ffmpeg-static");
  const target = path.join(packageDir, binaryName);

  if (fs.existsSync(target) && fs.statSync(target).size > 1_000_000) {
    if (platform !== "win32") fs.chmodSync(target, 0o755);
    return;
  }

  const url = `https://github.com/eugeneware/ffmpeg-static/releases/download/${FFMPEG_STATIC_RELEASE}/ffmpeg-${platform}-${arch}.gz`;
  console.log(`⬇️   Downloading ffmpeg for ${platform}-${arch}`);

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download ffmpeg: HTTP ${response.status}`);
  }

  const binary = Bun.gunzipSync(new Uint8Array(await response.arrayBuffer()));
  fs.mkdirSync(packageDir, { recursive: true });
  await Bun.write(target, binary);
  if (platform !== "win32") fs.chmodSync(target, 0o755);
}

export type BuildPrepareContext = {
  buildDir: string;
  tempDir: string;
  extractDir: string;
  binaryPath: string;
};

/**
 * Позволяет подменить распаковку установщика. На macOS официальная сборка
 * поставляется в .dmg, поэтому её нужно смонтировать через hdiutil, а не 7zip.
 */
export type BuildPrepare = (context: BuildPrepareContext) => Promise<void>;

export async function processBuild(build: AppBuild, prepare?: BuildPrepare) {
  const buildDir = path.resolve(path.join(__projectRoot, ".versions", build.version));
  const tempDir = path.join(buildDir, "temp");
  const buildBinaryPath = path.join(tempDir, "build.bin");
  const extractDir = path.join(tempDir, "extracted");
  const buildSourceDir = path.join(buildDir, "src");
  const buildModdedDir = path.join(buildDir, "mod");
  const modSorcesDir = path.join(__projectRoot, "src/mod");
  const modCompiledDir = path.join(__projectRoot, "src/mod/dist");
  const progressArray: string[] = [];

  const logProgress = (message: string) => {
    progressArray.push(message);
    console.log(progressArray.at(-1));
  };

  if (fs.existsSync(buildDir)) {
    fs.rmSync(buildDir, { recursive: true, force: true });
  }

  fs.mkdirSync(buildDir, { recursive: true });
  fs.mkdirSync(extractDir, { recursive: true });
  fs.mkdirSync(buildSourceDir, { recursive: true });
  fs.mkdirSync(buildModdedDir, { recursive: true });

  logProgress(`[1] Downloading build ${build.version}`);

  const downloadResult = await downloadBuild(build, buildBinaryPath);

  if (downloadResult.isErr()) {
    logProgress(`❌ Failed to download build ${build.version}: ${downloadResult.error}`);
    return;
  } else {
    logProgress(`✔️   Done`);
  }

  logProgress(`[2] Extracting build ${build.version} to ${extractDir}`);

  try {
    if (prepare) {
      await prepare({ buildDir, tempDir, extractDir, binaryPath: buildBinaryPath });
    } else {
      await _7z.unpack(buildBinaryPath, extractDir);
    }
    logProgress(`✔️   Done`);
  } catch (error) {
    logProgress(`❌ Failed to extract build ${build.version}: ${error}`);
    return;
  }

  logProgress(`[3] Find and extract app.asar`);

  const appAsarPath = path.resolve(path.join(extractDir, "resources", "app.asar"));
  const appIconIcoPath = path.resolve(path.join(extractDir, "resources", "assets", "icon.ico"));
  const appIconPngPath = path.resolve(path.join(extractDir, "resources", "assets", "icon.png"));
  const appIconIcnsPath = path.resolve(path.join(extractDir, "resources", "assets", "icon.icns"));

  if (fs.existsSync(appAsarPath)) {
    logProgress(`✔️   Found app.asar`);
  } else {
    logProgress(`❌ app.asar was not found inside the extracted installer for ${build.version}`);
    return;
  }

  const appIconPath = fs.existsSync(appIconIcoPath)
    ? appIconIcoPath
    : fs.existsSync(appIconPngPath)
      ? appIconPngPath
      : "";

  if (appIconPath) {
    logProgress(`✔️   Found app icon`);
    fs.copyFileSync(appIconPath, path.join(buildDir, path.basename(appIconPath)));
  } else {
    logProgress(`⚠️   app icon was not found inside the extracted installer for ${build.version}`);
  }

  try {
    asar.extractAll(appAsarPath, buildSourceDir);
    logProgress(`✔️   Extracted app.asar`);
  } catch (error) {
    logProgress(`❌ Failed to extract app.asar: ${error}`);
    return;
  }

  try {
    fs.mkdirSync(path.join(buildDir, "src", "assets"), { recursive: true });
    if (fs.existsSync(appIconIcoPath)) {
      fs.copyFileSync(appIconIcoPath, path.join(buildDir, "src", "assets", "icon.ico"));
    }
    if (fs.existsSync(appIconIcnsPath)) {
      fs.copyFileSync(appIconIcnsPath, path.join(buildDir, "src", "assets", "icon.icns"));
    }
    fs.copyFileSync(path.join(__projectRoot, "yaicon.png"), path.join(buildDir, "src", "assets", "icon.png"));
    logProgress(`✔️   Extracted app icons`);
  } catch (error) {
    logProgress(`❌ Failed to extract app.asar: ${error}`);
    return;
  }

  logProgress(`[4] Cleaning up temporary files`);

  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
    logProgress(`✔️   Done`);
  } catch (error) {
    logProgress(`❌ Failed to clean up temporary files: ${error}`);
    return;
  }

  logProgress(`[5] Copy sources before modding`);

  try {
    fs.cpSync(buildSourceDir, buildModdedDir, { recursive: true });
    logProgress(`✔️   Done`);
  } catch (error) {
    logProgress(`❌ Failed to copy sources before modding: ${error}`);
    return;
  }

  logProgress(`[6] Patching app.asar`);

  // Key files for patching.
  // В новых сборках Яндекс Музыки main-процесс собран в один index.js,
  // поэтому поддерживаем и старую структуру main/*, и новую плоскую.
  type StaticFiles = {
    packageJson: string;
    mainJs: string;
    preloadJs: string;
    configJs?: string;
    createWindowJs?: string;
    updaterJs?: string;
    systemMenuJs?: string;
  };

  const bundledMain = fs.existsSync(path.join(buildModdedDir, "index.js"));

  const staticFiles: StaticFiles = bundledMain
    ? {
        packageJson: path.join(buildModdedDir, "package.json"),
        mainJs: path.join(buildModdedDir, "index.js"),
        preloadJs: path.join(buildModdedDir, "preload.js"),
      }
    : {
        packageJson: path.join(buildModdedDir, "package.json"),
        configJs: path.join(buildModdedDir, "main", "config.js"),
        mainJs: path.join(buildModdedDir, "main", "index.js"),
        preloadJs: path.join(buildModdedDir, "main", "lib", "preload.js"),
        createWindowJs: path.join(buildModdedDir, "main", "lib", "createWindow.js"),
        updaterJs: path.join(buildModdedDir, "main", "lib", "updater.js"),
        systemMenuJs: path.join(buildModdedDir, "main", "lib", "systemMenu.js"),
      };

  logProgress(`🛠️  Locate static files [${Object.keys(staticFiles).join(", ")}]`);

  for (const file of ["packageJson", "mainJs", "preloadJs"] as const) {
    if (fs.existsSync(staticFiles[file])) {
      logProgress(`✔️   Found ${file}`);
    } else {
      logProgress(`❌ ${file} was not found inside the sources for ${build.version}`);
      return;
    }
  }

  for (const file of ["configJs", "createWindowJs", "updaterJs", "systemMenuJs"] as const) {
    const filePath = staticFiles[file];
    if (filePath && fs.existsSync(filePath)) {
      logProgress(`✔️   Found ${file}`);
    } else {
      logProgress(`⚠️   ${file} not found, skipping compatibility patch`);
    }
  }

  logProgress(`🛠️  Patch package.json`);

  let packageJsonContents = JSON.parse(fs.readFileSync(staticFiles.packageJson, "utf8"));
  packageJsonContents.dependencies ??= {};
  packageJsonContents.devDependencies ??= {};
  const bannedDependencies = ["@yandex-chats/signer"];
  packageJsonContents.dependencies = Object.fromEntries(
    Object.entries(packageJsonContents.dependencies).filter(([key]) => !bannedDependencies.includes(key)),
  );
  packageJsonContents.devDependencies = Object.fromEntries(
    Object.entries(packageJsonContents.devDependencies).filter(([key]) => !bannedDependencies.includes(key)),
  );
  packageJsonContents.common ??= {};
  packageJsonContents.meta ??= {};
  packageJsonContents.appConfig ??= {};

  packageJsonContents.common.REFRESH_EVENT_TRIGGER_TIME_MS = 999_999_999;
  packageJsonContents.common.UPDATE_POLL_INTERVAL_MS = 999_999_999;
  packageJsonContents.common.SUPPORT_URL = "<empty>";
  packageJsonContents.name = "YandexMusicMod";
  packageJsonContents.author = "Stephanzion [github.com/Stephanzion]";
  packageJsonContents.meta.PRODUCT_NAME = "Yandex Music Mod";
  packageJsonContents.meta.PRODUCT_NAME_LOCALIZED = "Yandex Music Mod";
  packageJsonContents.meta.APP_ID = "ru.yandex.desktop.music.mod";
  packageJsonContents.meta.COPYRIGHT = "Stephanzion [github.com/Stephanzion]";
  packageJsonContents.meta.TRADEMARK = "Stephanzion [github.com/Stephanzion]";
  packageJsonContents.appConfig.enableDevTools = true;
  packageJsonContents.appConfig.enableAutoUpdate = false;
  packageJsonContents.appConfig.enableUpdateByProbability = false;
  packageJsonContents.appConfig.systemDefaultLanguage = "ru";
  packageJsonContents.build = {
    appId: "ru.yandex.desktop.music.mod",
    productName: "Яндекс Музыка",
    win: {
      icon: "assets/icon.ico",
    },
    mac: {
      icon: fs.existsSync(path.join(buildDir, "src", "assets", "icon.icns")) ? "assets/icon.icns" : "assets/icon.png",
      category: "public.app-category.music",
      target: ["zip"],
      identity: null,
    },
    linux: {
      icon: "assets/icon.png",
    },
    extraResources: [
      {
        from: "assets/",
        to: "assets/",
        filter: ["**/*"],
      },
    ],
  };

  logProgress(`🛠️  Merge dependencies`);

  const rootPackageJsonContents = JSON.parse(fs.readFileSync(path.join(__projectRoot, "package.json"), "utf8"));

  if (!packageJsonContents.dependencies) packageJsonContents.dependencies = {};
  for (const key of Object.keys(rootPackageJsonContents.dependencies)) {
    packageJsonContents.dependencies[key] = rootPackageJsonContents.dependencies[key];
  }

  if (!packageJsonContents.devDependencies) packageJsonContents.devDependencies = {};
  for (const key of Object.keys(rootPackageJsonContents.devDependencies)) {
    packageJsonContents.devDependencies[key] = rootPackageJsonContents.devDependencies[key];
  }

  fs.writeFileSync(staticFiles.packageJson, JSON.stringify(packageJsonContents, null, 2));

  logProgress(`✔️   Done`);

  logProgress(`🛠️  Enable devtools`);

  if (staticFiles.configJs && fs.existsSync(staticFiles.configJs)) {
    const configJsContents = fs
      .readFileSync(staticFiles.configJs, "utf8")
      .replaceAll("enableDevTools: false", "enableDevTools: true")
      .replaceAll("enableDevTools:false", "enableDevTools: true")
      .replaceAll("enableAutoUpdate: true", "enableAutoUpdate: false")
      .replaceAll("enableAutoUpdate:true", "enableAutoUpdate: false");
    fs.writeFileSync(staticFiles.configJs, configJsContents);
  } else {
    logProgress(`⚠️   configJs missing, devtools patch skipped`);
  }

  // Чтение конфига на предмет настройки devtools/systemToolbar которая включает панель инструментов
  if (staticFiles.systemMenuJs && fs.existsSync(staticFiles.systemMenuJs)) {
    const systemMenuJsContents =
      `
      const fs = require("fs");
      const path = require("path");
      const electron = require("electron");
      const appFolder = electron.app.getPath("userData");
      const settingsFilePath = path.join(appFolder, "mod_settings.json");
      let enableSystemToolbar = false;
      try {
        enableSystemToolbar = JSON.parse(fs.readFileSync(settingsFilePath, "utf8"))["devtools/systemToolbar"];
      } catch (e) {}\n` +
      fs
        .readFileSync(staticFiles.systemMenuJs, "utf8")
        .replaceAll("deviceInfo_js_1.devicePlatform === platform_js_1.Platform.MACOS", "enableSystemToolbar");
    fs.writeFileSync(staticFiles.systemMenuJs, systemMenuJsContents);
  } else {
    logProgress(`⚠️   systemMenuJs missing, system toolbar patch skipped`);
  }

  // Чтение конфига на предмет настройки devtools/systemToolbar которая отключает системную рамку окна а также включает возможность открыть devtools
  if (staticFiles.createWindowJs && fs.existsSync(staticFiles.createWindowJs)) {
    let createWindowJsContents =
      `
      const fs = require("fs");
      const path = require("path");
      const electron = require("electron");
      const appFolder = electron.app.getPath("userData");
      const settingsFilePath = path.join(appFolder, "mod_settings.json");
      let enableSystemToolbar = false;
      try {
        enableSystemToolbar = JSON.parse(fs.readFileSync(settingsFilePath, "utf8"))["devtools/systemToolbar"];
      } catch (e) {}\n` +
      fs
        .readFileSync(staticFiles.createWindowJs, "utf8")
        .replaceAll("config_js_1.config.app.enableDevTools", "true")
        .replaceAll("titleBarStyle: 'hidden'", "titleBarStyle: !enableSystemToolbar && 'hidden'")
        .replaceAll("titleBarStyle:'hidden'", "titleBarStyle: !enableSystemToolbar && 'hidden'")
        .replaceAll("minWidth: 768", "minWidth: 360")
        .replaceAll("minHeight: 650", "minHeight: 550")
        .replaceAll("show: false", "show: true");

    // Автоматически открывать devtools при запуске приложения
    if (process.env.AUTO_OPEN_DEVTOOLS?.toLowerCase() === "true")
      createWindowJsContents = createWindowJsContents.replaceAll(
        "return window",
        "window.webContents.openDevTools();\n" + "return window",
      );

    fs.writeFileSync(staticFiles.createWindowJs, createWindowJsContents);
  } else {
    logProgress(`⚠️   createWindowJs missing, window patch skipped`);
  }

  logProgress(`✔️   Done`);

  logProgress(`🛠️  Disable metrics/analytics`);

  const blockedAnalyticsUrls = [
    "https://yandex.ru/clck/*",
    "https://mc.yandex.ru/*",
    "https://api.music.yandex.net/dynamic-pages/trigger/*",
    "https://log.strm.yandex.ru/*",
    "https://api.acquisition-gwe.plus.yandex.net/*",
    "https://api.events.plus.yandex.net/*",
    "https://events.plus.yandex.net/*",
    "https://plus.yandex.net/*",
    "https://yandex.ru/ads/*",
    "https://strm.yandex.ru/ping",
  ];

  let mainJsContents = fs.readFileSync(staticFiles.mainJs, "utf8");

  // В новых сборках createWindow спрятан внутри бандла, поэтому
  // блокировку аналитики добавляем безопасно через app.whenReady().
  if (!mainJsContents.includes("yandexMusicMod analytics")) {
    mainJsContents =
      `
// yandexMusicMod analytics
(() => {
  const { app, session } = require("electron");
  app.whenReady().then(() => {
    session.defaultSession.webRequest.onBeforeRequest(
      {
        urls: ${JSON.stringify(blockedAnalyticsUrls)},
      },
      (details, callback) => {
        callback({ cancel: true });
      },
    );

    session.defaultSession.webRequest.onBeforeSendHeaders(
      {
        urls: ["https://api.music.yandex.net/*"],
      },
      (details, callback) => {
        const bannedHeaders = ["x-yandex-music-device", "x-request-id"];
        bannedHeaders.forEach((header) => {
          details.requestHeaders[header] = undefined;
        });
        callback({ requestHeaders: details.requestHeaders });
      },
    );
  });
})();
` + mainJsContents;
  }

  logProgress(`✔️   Done`);

  logProgress(`🛠️  Remove startup video intro`);

  const splashScreenPath = path.join(buildModdedDir, "app", "media", "splash_screen");
  if (fs.existsSync(splashScreenPath)) {
    fs.rmSync(splashScreenPath, { recursive: true, force: true });
    logProgress(`✔️   Done`);
  } else {
    logProgress(`⚠️   Splash screen was not found, skipping`);
  }

  logProgress(`🛠️  Copy mods to build`);

  const modPreloadScript = path.join(modSorcesDir, "preload.ts");
  const modMainScript = path.join(modSorcesDir, "main.js");

  console.log(`\n---- 🚧 Building renderer.js ----`);

  await $`bun ui:build`;

  console.log(`\n---- 🚧 Building preload.js ----`);

  let buildResult = await Bun.build({
    target: "browser",
    format: "cjs",
    sourcemap: "linked",
    minify: false,
    entrypoints: [modPreloadScript],
    outdir: modCompiledDir,
  });

  let preloadJsContents =
    fs.readFileSync(staticFiles.preloadJs, "utf8") +
    `\n\n// yandexMusicMod preload.js\n(async () => {
        const electron_1 = require("electron");
        ${fs.readFileSync(path.join(modCompiledDir, "preload.js"), "utf8")}
      })();`;

  mainJsContents += `\n\n// yandexMusicMod main.js\n(async () => { 
        ${fs.readFileSync(modMainScript, "utf8")}
      })();`;

  logProgress(`🛠️  Copy discordRPC script to index.js`);

  mainJsContents = mainJsContents.replaceAll(
    'mod_require("discordRPC");',
    `\n\n// yandexMusicMod preload.js\n(async () => {
        ${fs.readFileSync(path.join(__projectRoot, "src/mod/features/utils/discordRPC.js"), "utf8")} 
      })();`,
  );

  logProgress(`✔️   Done`);

  fs.cpSync(path.join(modCompiledDir), path.join(buildModdedDir, "app", "yandexMusicMod"), {
    recursive: true,
  });

  let modRendererContents = fs.readFileSync(path.join(buildModdedDir, "app", "yandexMusicMod", "renderer.js"), "utf8");

  modRendererContents = `(function () {\n${modRendererContents}\n})()`;

  fs.writeFileSync(path.join(buildModdedDir, "app", "yandexMusicMod", "renderer.js"), modRendererContents);

  const appPath = path.join(buildModdedDir, "app");
  const htmlFiles = (fs.readdirSync(appPath, { recursive: true }) as string[]).filter((file) => file.endsWith(".html"));

  for (const htmlFile of htmlFiles) {
    const fullHtmlPath = path.join(appPath, htmlFile);
    console.log("patching html file", fullHtmlPath);
    const htmlFileContents = fs.readFileSync(fullHtmlPath, "utf8");
    fs.writeFileSync(
      fullHtmlPath,
      htmlFileContents.replace(
        "<head>",
        `<head><script src="/yandexMusicMod/renderer.js"></script>
        <link rel="stylesheet" href="/yandexMusicMod/renderer.css">`,
      ),
    );
  }

  fs.writeFileSync(staticFiles.mainJs, mainJsContents);
  fs.writeFileSync(staticFiles.preloadJs, preloadJsContents);

  logProgress(`✔️   Done`);

  logProgress(`🛠️  Prettify all files in ${buildModdedDir}`);

  await prettifyDirectory(buildModdedDir);

  logProgress(`✔️   Done`);

  logProgress(`🛠️  Build modded app`);

  await $`bun install`.cwd(buildModdedDir);
  await ensureFfmpegBinary(buildModdedDir);

  // await $`bunx electron .`.cwd(buildModdedDir);

  await $`bunx electron-builder`.cwd(buildModdedDir);

  logProgress(`✔️   Done`);

  return progressArray;
}
