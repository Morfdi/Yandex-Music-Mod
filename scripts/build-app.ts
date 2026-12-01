import { processBuild } from "../src/patcher/patcher";
import type { AppBuild } from "../src/types/AppBuild";

const build: AppBuild = {
  path: "Yandex_Music_x64_5.97.3.exe",
  hash: "",
  size: 0,
  releaseDate: new Date().toISOString(),
  updateProbability: 100,
  version: "5.97.3",
  deprecatedVersions: "",
};

await processBuild(build);
