import styleCss from "./style.css?inline";

const stylesheetName = "yandex-music-mod-font-changer-style";
const STORAGE_ENABLED = "font-changer/enabled";
const STORAGE_FONT = "font-changer/font";
const STORAGE_FILE = "font-changer/fontFile";
const DEFAULT_FONT = "JetBrains Mono";

type FontFile = { fileName: string; family: string };

function escapeCssString(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function applyStylesheet(fontFamily: string, prefix = "") {
  document.getElementById(stylesheetName)?.remove();

  const styleSheet = document.createElement("style");
  styleSheet.id = stylesheetName;
  styleSheet.textContent =
    prefix +
    styleCss.replaceAll("{{font}}", escapeCssString(fontFamily));
  document.head.appendChild(styleSheet);
}

async function updateFont() {
  const enabled = await window.yandexMusicMod.getStorageValue(STORAGE_ENABLED);

  document.getElementById(stylesheetName)?.remove();
  if (!enabled) return;

  const fontFile = (await window.yandexMusicMod.getStorageValue(STORAGE_FILE)) as FontFile | null;

  // Приоритет — локальный файл шрифта, выбранный пользователем.
  if (fontFile?.fileName) {
    const result = await window.yandexMusicMod.getFontFile(fontFile.fileName);
    if (result.success && result.dataUrl) {
      const family = result.family || fontFile.family || "Custom Mod Font";
      applyStylesheet(
        family,
        `@font-face {\n  font-family: "${escapeCssString(family)}";\n  src: url("${result.dataUrl}");\n  font-weight: 100 900;\n  font-style: normal;\n  font-display: swap;\n}\n`,
      );
      return;
    }
  }

  const savedFont = (await window.yandexMusicMod.getStorageValue(STORAGE_FONT)) || DEFAULT_FONT;
  const fontUrl = savedFont
    .trim()
    .split(/\s+/)
    .map((part: string) => encodeURIComponent(part))
    .join("+");

  applyStylesheet(savedFont, `@import url("https://fonts.bunny.net/css?family=${fontUrl}:300,400,500,600,700,800&display=swap");\n`);
}

window.yandexMusicMod.onStorageChanged((key: string) => {
  if (key.includes("font-changer")) updateFont();
});

updateFont();
