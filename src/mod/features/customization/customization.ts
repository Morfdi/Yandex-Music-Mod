export type BackgroundStyle = "default" | "solid" | "gradient";

export type CustomizationSettings = {
  accentColor: string;
  backgroundStyle: BackgroundStyle;
  backgroundColor: string;
  gradientFrom: string;
  gradientTo: string;
  radius: number;
  hideLikesHistory: boolean;
  fontSmoothing: boolean;
  customCss: string;
};

const STORAGE_KEY = "customization";
const STYLE_ID = "ym-customization-style";

export const defaultCustomization: CustomizationSettings = {
  accentColor: "#ffcc00",
  backgroundStyle: "default",
  backgroundColor: "#101014",
  gradientFrom: "#1a1a2e",
  gradientTo: "#0f172a",
  radius: 10,
  hideLikesHistory: true,
  fontSmoothing: true,
  customCss: "",
};

export function normalizeCustomization(value: any): CustomizationSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ...defaultCustomization };
  }

  const backgroundStyle: BackgroundStyle =
    value.backgroundStyle === "solid" || value.backgroundStyle === "gradient"
      ? value.backgroundStyle
      : "default";

  return {
    accentColor: typeof value.accentColor === "string" ? value.accentColor : defaultCustomization.accentColor,
    backgroundStyle,
    backgroundColor:
      typeof value.backgroundColor === "string" ? value.backgroundColor : defaultCustomization.backgroundColor,
    gradientFrom: typeof value.gradientFrom === "string" ? value.gradientFrom : defaultCustomization.gradientFrom,
    gradientTo: typeof value.gradientTo === "string" ? value.gradientTo : defaultCustomization.gradientTo,
    radius: Number.isFinite(Number(value.radius)) ? Number(value.radius) : defaultCustomization.radius,
    hideLikesHistory:
      typeof value.hideLikesHistory === "boolean" ? value.hideLikesHistory : defaultCustomization.hideLikesHistory,
    fontSmoothing:
      typeof value.fontSmoothing === "boolean" ? value.fontSmoothing : defaultCustomization.fontSmoothing,
    customCss: typeof value.customCss === "string" ? value.customCss : defaultCustomization.customCss,
  };
}

function parseHex(color: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;

  let hex = match[1] ?? "";
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }

  const value = parseInt(hex, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function shiftColor(color: string, amount: number): string {
  const rgb = parseHex(color);
  if (!rgb) return color;

  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const [r, g, b] = rgb.map((c) => clamp(c + 255 * amount));
  return `rgb(${r}, ${g}, ${b})`;
}

function withAlpha(color: string, alpha: number): string {
  const rgb = parseHex(color);
  if (!rgb) return color;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function buildCss(settings: CustomizationSettings): string {
  const accent = settings.accentColor;
  const accentHovered = shiftColor(accent, 0.1);
  const accentPressed = shiftColor(accent, -0.12);
  const accentStroke = withAlpha(accent, 0.45);
  const radius = Math.max(0, Math.min(32, settings.radius));

  // Yandex Music defines its design tokens on the .ym-dark-theme / .ym-light-theme
  // element, so plain :root rules may be overridden. Use both selectors + !important.
  const themeSelector = ":root, html, .ym-dark-theme, .ym-light-theme";

  const radiusCss = `
    --ym-radius-size-xs: ${Math.max(2, Math.round(radius * 0.5))}px !important;
    --ym-radius-size-s: ${Math.max(3, Math.round(radius * 0.7))}px !important;
    --ym-radius-size-m: ${radius}px !important;
    --ym-radius-size-l: ${Math.round(radius * 1.4)}px !important;
    --ym-radius-size-xl: ${Math.round(radius * 1.8)}px !important;
    --ym-radius-size-xxl: ${Math.round(radius * 2.4)}px !important;
    --ym-radius-size-xxxl: ${Math.round(radius * 2.8)}px !important;
  `;

  const backgroundCss =
    settings.backgroundStyle === "solid"
      ? `
        html, body {
          background-color: ${settings.backgroundColor} !important;
        }
        html {
          background-image: none !important;
        }
        #root {
          background-color: transparent !important;
        }
        ${themeSelector} {
          --ym-background-color-primary-enabled-basic: ${settings.backgroundColor} !important;
          --ym-background-color-primary-enabled-content: ${settings.backgroundColor} !important;
          --ym-background-color-primary-enabled-header: ${settings.backgroundColor} !important;
          --ym-background-color-primary-enabled-player: ${settings.backgroundColor} !important;
          --ym-background-color-primary-enabled-vibe: ${settings.backgroundColor} !important;
          --ym-background-color-primary-enabled-popover: ${settings.backgroundColor} !important;
        }
      `
      : settings.backgroundStyle === "gradient"
        ? `
          html, body {
            background: linear-gradient(160deg, ${settings.gradientFrom} 0%, ${settings.gradientTo} 100%) fixed !important;
          }
          html {
            background-attachment: fixed !important;
          }
          #root {
            background: transparent !important;
          }
          ${themeSelector} {
            --ym-background-color-primary-enabled-basic: transparent !important;
            --ym-background-color-primary-enabled-content: transparent !important;
            --ym-background-color-primary-enabled-header: transparent !important;
            --ym-background-color-primary-enabled-player: transparent !important;
            --ym-background-color-primary-enabled-vibe: transparent !important;
            --ym-background-color-primary-enabled-popover: ${withAlpha(settings.gradientTo, 0.94)} !important;
          }
        `
        : "";

  return `
    ${themeSelector} {
      --primary: ${accent} !important;
      --ring: ${accent} !important;
      --accent: ${accent} !important;
      --radius: ${radius}px !important;
      ${radiusCss}

      /* accent: buttons, sliders, switches, selection */
      --ym-controls-color-primary-default-enabled: ${accent} !important;
      --ym-controls-color-primary-default-hovered: ${accentHovered} !important;
      --ym-controls-color-primary-default-pressed: ${accentPressed} !important;
      --ym-controls-color-primary-default-focused_stroke: ${accentStroke} !important;
      --ym-controls-color-primary-default-focused: ${accent} !important;

      /* accent: links and highlighted text */
      --ym-controls-color-primary-text-enabled: ${accent} !important;
      --ym-controls-color-primary-text-enabled_variant: ${accent} !important;
      --ym-controls-color-primary-text-hovered: ${accentHovered} !important;
      --ym-controls-color-primary-text-pressed: ${accentPressed} !important;
      --ym-controls-color-secondary-text-hovered: ${accent} !important;
      --ym-controls-color-secondary-text-enabled_variant: ${accent} !important;

      /* accent: filled surfaces */
      --ym-controls-color-primary-background-enabled: ${withAlpha(accent, 0.16)} !important;
      --ym-controls-color-primary-background-hovered: ${withAlpha(accent, 0.24)} !important;
      --ym-controls-color-primary-background-pressed: ${withAlpha(accent, 0.32)} !important;
    }

    ${backgroundCss}

    ${
      settings.hideLikesHistory
        ? `div[data-test-id="LIKES_HISTORY_COVERS"] { display: none !important; }`
        : ""
    }

    ${
      settings.fontSmoothing
        ? `body { -webkit-font-smoothing: antialiased !important; -moz-osx-font-smoothing: grayscale !important; }`
        : ""
    }

    ${settings.customCss}
  `;
}

function applyCustomization(settings: CustomizationSettings) {
  document.getElementById(STYLE_ID)?.remove();

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = buildCss(settings);
  document.head.appendChild(style);
}

async function loadCustomization() {
  try {
    const saved = await window.yandexMusicMod.getStorageValue(STORAGE_KEY);
    applyCustomization(normalizeCustomization(saved));
  } catch (error) {
    console.warn("[customization] Failed to load settings:", error);
    applyCustomization(defaultCustomization);
  }
}

window.yandexMusicMod.onStorageChanged((key: string, value: any) => {
  if (key === STORAGE_KEY) {
    applyCustomization(normalizeCustomization(value));
  }
});

loadCustomization();
