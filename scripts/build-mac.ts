import * as fs from "node:fs";
import * as path from "node:path";
import { $ } from "bun";

import { processBuild } from "../src/patcher/patcher";
import type { AppBuild } from "../src/types/AppBuild";

const projectRoot = path.resolve(import.meta.dir, "..");
const version = process.env.YM_VERSION ?? "5.97.3";

const build: AppBuild = {
  path: `Yandex_Music_universal_${version}.dmg`,
  hash: "",
  size: 0,
  releaseDate: new Date().toISOString(),
  updateProbability: 100,
  version,
  deprecatedVersions: "",
};

if (process.platform !== "darwin") {
  console.error("Сборка macOS возможна только на macOS (нужны hdiutil и симлинки .app).");
  process.exit(1);
}

await processBuild(build, async ({ extractDir, binaryPath, tempDir }) => {
  const mountPoint = path.join(tempDir, "dmg");
  fs.mkdirSync(mountPoint, { recursive: true });

  console.log(`📦 Mounting ${path.basename(binaryPath)}`);
  await $`hdiutil attach ${binaryPath} -nobrowse -readonly -mountpoint ${mountPoint}`;

  try {
    const appBundle = fs.readdirSync(mountPoint).find((entry) => entry.endsWith(".app"));
    if (!appBundle) {
      throw new Error(`Не найден .app внутри ${path.basename(binaryPath)}`);
    }

    const resourcesDir = path.join(mountPoint, appBundle, "Contents", "Resources");
    if (!fs.existsSync(path.join(resourcesDir, "app.asar"))) {
      throw new Error("В .app не найден Contents/Resources/app.asar");
    }

    fs.cpSync(resourcesDir, path.join(extractDir, "resources"), { recursive: true });

    // В macOS-сборке иконка .icns, а патчеру нужен png/ico в assets.
    const assetsDir = path.join(extractDir, "resources", "assets");
    fs.mkdirSync(assetsDir, { recursive: true });

    const icnsName = fs.readdirSync(resourcesDir).find((entry) => entry.toLowerCase().endsWith(".icns"));
    if (icnsName) {
      fs.copyFileSync(path.join(resourcesDir, icnsName), path.join(assetsDir, "icon.icns"));
    }

    const pngIcon = path.join(assetsDir, "icon.png");
    if (!fs.existsSync(pngIcon)) {
      fs.copyFileSync(path.join(projectRoot, "yaicon.png"), pngIcon);
    }
  } finally {
    await $`hdiutil detach ${mountPoint} -force`.nothrow();
  }
});
