import { useEffect, useState } from "react";

import {
  defaultCustomization,
  normalizeCustomization,
  type BackgroundStyle,
  type CustomizationSettings,
} from "~/mod/features/customization/customization";

import { ExpandableCard } from "@ui/components/ui/expandable-card";
import { Button } from "@ui/components/ui/button";
import { Label } from "@ui/components/ui/label";
import { Switch } from "@ui/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui/components/ui/select";
import { Alert, AlertDescription } from "@ui/components/ui/alert";

import { Code2, Palette, RotateCcw } from "lucide-react";
import { toast } from "sonner";

const accentPresets = [
  { name: "Золото", color: "#ffcc00" },
  { name: "Неон", color: "#a855f7" },
  { name: "Океан", color: "#3b82f6" },
  { name: "Изумруд", color: "#22c55e" },
  { name: "Закат", color: "#f97316" },
  { name: "Роза", color: "#ec4899" },
  { name: "Бирюза", color: "#14b8a6" },
  { name: "Красный", color: "#ef4444" },
];

const themePresets: Array<{
  name: string;
  settings: Partial<CustomizationSettings>;
}> = [
  {
    name: "Стандартная",
    settings: defaultCustomization,
  },
  {
    name: "Тёмная",
    settings: {
      accentColor: "#ffcc00",
      backgroundStyle: "solid",
      backgroundColor: "#101014",
    },
  },
  {
    name: "Полночь",
    settings: {
      accentColor: "#a855f7",
      backgroundStyle: "gradient",
      gradientFrom: "#1a1a2e",
      gradientTo: "#0f172a",
    },
  },
  {
    name: "Океан",
    settings: {
      accentColor: "#3b82f6",
      backgroundStyle: "gradient",
      gradientFrom: "#0f172a",
      gradientTo: "#164e63",
    },
  },
  {
    name: "Лес",
    settings: {
      accentColor: "#22c55e",
      backgroundStyle: "gradient",
      gradientFrom: "#071a12",
      gradientTo: "#103b2a",
    },
  },
  {
    name: "Закат",
    settings: {
      accentColor: "#f97316",
      backgroundStyle: "gradient",
      gradientFrom: "#2a0f1a",
      gradientTo: "#3b1a0f",
    },
  },
];

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-foreground">{label}</span>
      <span className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-8 w-10 cursor-pointer rounded border bg-transparent p-0.5"
        />
        <code className="text-xs text-muted-foreground">{value}</code>
      </span>
    </div>
  );
}

export function Customization() {
  const [settings, setSettings] = useState<CustomizationSettings>(defaultCustomization);
  const [cssDraft, setCssDraft] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const saved = normalizeCustomization(await window.yandexMusicMod.getStorageValue("customization"));
        setSettings(saved);
        setCssDraft(saved.customCss);
      } catch (error) {
        console.warn("Failed to load customization:", error);
      }
    })();

    const unsubscribe = window.yandexMusicMod.onStorageChanged((key: string, value: any) => {
      if (key === "customization") {
        const next = normalizeCustomization(value);
        setSettings(next);
        setCssDraft(next.customCss);
      }
    });

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  const update = (patch: Partial<CustomizationSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    window.yandexMusicMod.setStorageValue("customization", next);
  };

  const handleReset = () => {
    setSettings(defaultCustomization);
    setCssDraft("");
    window.yandexMusicMod.setStorageValue("customization", defaultCustomization);
    toast.success("Применены стандартные настройки");
  };

  return (
    <ExpandableCard title="Кастомизация">
      <div className="flex flex-col gap-5 pt-2 px-3">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Palette className="h-4 w-4" />
            Акцентный цвет
          </div>

          <div className="flex flex-wrap gap-2">
            {accentPresets.map((preset) => (
              <button
                key={preset.color}
                type="button"
                title={preset.name}
                onClick={() => update({ accentColor: preset.color })}
                className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-110 ${
                  settings.accentColor === preset.color ? "border-foreground" : "border-transparent"
                }`}
                style={{ backgroundColor: preset.color }}
              />
            ))}
          </div>

          <ColorField
            label="Свой цвет"
            value={settings.accentColor}
            onChange={(value) => update({ accentColor: value })}
          />
        </div>

        <div className="flex flex-col gap-3">
          <div className="text-sm font-medium text-foreground">Готовые темы</div>
          <div className="flex flex-wrap gap-2">
            {themePresets.map((preset) => (
              <Button
                key={preset.name}
                variant="outline"
                size="sm"
                onClick={() => (preset.name === "Стандартная" ? handleReset() : update(preset.settings))}
              >
                {preset.name}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-foreground">Фон приложения</span>
            <Select
              value={settings.backgroundStyle}
              onValueChange={(value) => update({ backgroundStyle: value as BackgroundStyle })}
            >
              <SelectTrigger className="w-40 text-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Как в приложении</SelectItem>
                <SelectItem value="solid">Однотонный</SelectItem>
                <SelectItem value="gradient">Градиент</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {settings.backgroundStyle === "solid" && (
            <ColorField
              label="Цвет фона"
              value={settings.backgroundColor}
              onChange={(value) => update({ backgroundColor: value })}
            />
          )}

          {settings.backgroundStyle === "gradient" && (
            <>
              <ColorField
                label="Градиент: начало"
                value={settings.gradientFrom}
                onChange={(value) => update({ gradientFrom: value })}
              />
              <ColorField
                label="Градиент: конец"
                value={settings.gradientTo}
                onChange={(value) => update({ gradientTo: value })}
              />
            </>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-foreground">Скругление углов</span>
            <span className="text-muted-foreground">{settings.radius}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={24}
            step={1}
            value={settings.radius}
            onChange={(event) => update({ radius: Number(event.target.value) })}
            className="w-full accent-primary"
          />
        </div>

        <div className="flex items-center gap-3">
          <Switch
            id="customization-hide-likes-history"
            checked={settings.hideLikesHistory}
            onCheckedChange={(checked) => update({ hideLikesHistory: checked })}
          />
          <Label htmlFor="customization-hide-likes-history" className="cursor-pointer">
            Скрывать историю лайков
          </Label>
        </div>

        <div className="flex items-center gap-3">
          <Switch
            id="customization-font-smoothing"
            checked={settings.fontSmoothing}
            onCheckedChange={(checked) => update({ fontSmoothing: checked })}
          />
          <Label htmlFor="customization-font-smoothing" className="cursor-pointer">
            Сглаживание шрифтов
          </Label>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Code2 className="h-4 w-4" />
            Свой CSS
          </div>

          <textarea
            value={cssDraft}
            onChange={(event) => setCssDraft(event.target.value)}
            rows={6}
            spellCheck={false}
            placeholder={"/* Например: */\n.player-bar { opacity: 0.9; }"}
            className="w-full resize-y rounded-md border bg-secondary/30 p-2 font-mono text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />

          <Button
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => {
              update({ customCss: cssDraft });
              toast.success("Свой CSS применён");
            }}
          >
            Применить CSS
          </Button>
        </div>

        <Alert variant="default" className="cursor-default">
          <AlertDescription className="text-xs text-muted-foreground">
            Свой CSS применяется ко всему приложению. Если интерфейс стал нечитаемым — нажмите «Стандартные
            настройки».
          </AlertDescription>
        </Alert>

        <Button variant="outline" onClick={handleReset} className="self-start">
          <RotateCcw className="h-4 w-4" />
          Стандартные настройки
        </Button>
      </div>
    </ExpandableCard>
  );
}
