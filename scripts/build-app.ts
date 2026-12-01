import { processBuild } from "../src/patcher/patcher";
import type { AppBuild } from "../src/types/AppBuild";

const version = process.env.YM_VERSION ?? "5.97.3";

const build: AppBuild = {
  path: `Yandex_Music_x64_${version}.exe`,
  hash: "",
  size: 0,
  releaseDate: new Date().toISOString(),
  updateProbability: 100,
  version,
  deprecatedVersions: "",
};

await processBuild(build);
