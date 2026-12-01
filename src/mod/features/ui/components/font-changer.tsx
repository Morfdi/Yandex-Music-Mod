import { useEffect, useState } from "react";

import { ExpandableCard } from "@ui/components/ui/expandable-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui/components/ui/select";
import { Label } from "@ui/components/ui/label";
import { Switch } from "@ui/components/ui/switch";
import { Button } from "@ui/components/ui/button";
import { Input } from "@ui/components/ui/input";
import { If } from "@ui/components/ui/if";

import { toast } from "sonner";

const availableFonts = [
  "JetBrains Mono",
  "Lato",
  "Inter",
  "Rubik",
  "Ubuntu",
  "Roboto Slab",
  "Quicksand",
  "Pacifico",
  "Montserrat",
  "Open Sans",
  "Manrope",
  "Fira Sans",
];

const DEFAULT_FONT = availableFonts[0];
const STORAGE_ENABLED = "font-changer/enabled";
const STORAGE_FONT = "font-changer/font";
const STORAGE_FILE = "font-changer/fontFile";

type FontFile = { fileName: string; family: string };

export function FontChanger() {
  const [customFontEnabled, setCustomFontEnabled] = useState(false);
  const [customFont, setCustomFont] = useState(DEFAULT_FONT);
  const [customFontInput, setCustomFontInput] = useState("");
  const [fontFile, setFontFile] = useState<FontFile | null>(null);

  useEffect(() => {
    (async () => {
      const savedFont = await window.yandexMusicMod.getStorageValue(STORAGE_FONT);
      const savedFile = (await window.yandexMusicMod.getStorageValue(STORAGE_FILE)) as FontFile | null;

      setCustomFontEnabled((await window.yandexMusicMod.getStorageValue(STORAGE_ENABLED)) || false);
      setCustomFont(savedFont || DEFAULT_FONT);
      if (savedFile?.fileName) setFontFile(savedFile);

      if (!savedFont) {
        window.yandexMusicMod.setStorageValue(STORAGE_FONT, DEFAULT_FONT);
      }
    })();
  }, []);

  const setEnabled = (enabled: boolean) => {
    setCustomFontEnabled(enabled);
    window.yandexMusicMod.setStorageValue(STORAGE_ENABLED, enabled);
  };

  const applyFont = (font: string) => {
    const normalized = font.trim();
    if (!normalized) return;

    // Выбор из списка/системного имени отменяет загруженный файл.
    setFontFile(null);
    window.yandexMusicMod.setStorageValue(STORAGE_FILE, null);
    setCustomFont(normalized);
    window.yandexMusicMod.setStorageValue(STORAGE_FONT, normalized);
    toast.success(`Шрифт изменён: ${normalized}`);
  };

  const pickFontFile = async () => {
    try {
      const result = await window.yandexMusicMod.selectFontFile();
      if (!result.success) {
        if (!result.canceled) toast.error(result.error || "Не удалось загрузить шрифт");
        return;
      }

      const file = { fileName: result.fileName!, family: result.family! };
      setFontFile(file);
      window.yandexMusicMod.setStorageValue(STORAGE_FILE, file);
      setEnabled(true);
      toast.success(`Шрифт загружен: ${file.family}`);
    } catch (error) {
      console.error("[font-changer] failed to pick font file", error);
      toast.error("Не удалось загрузить шрифт");
    }
  };

  const clearFontFile = () => {
    setFontFile(null);
    window.yandexMusicMod.setStorageValue(STORAGE_FILE, null);
    toast.success("Файл шрифта убран, используется шрифт из списка");
  };

  return (
    <ExpandableCard title="Замена шрифтов">
      <div className="flex flex-col gap-5 pt-2 px-3">
        <div className="flex items-center gap-3">
          <Switch
            id="font-changer-toggle"
            checked={customFontEnabled}
            onCheckedChange={setEnabled}
          />
          <Label htmlFor="font-changer-toggle" className="cursor-pointer">
            Заменить шрифты в приложении
          </Label>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm text-foreground font-semibold">Свой файл шрифта</span>
          <div className="flex gap-2 items-center">
            <Button variant="default" onClick={pickFontFile} className="w-full">
              Выбрать файл шрифта…
            </Button>
            <If condition={!!fontFile}>
              <Button variant="outline" onClick={clearFontFile}>
                Убрать
              </Button>
            </If>
          </div>
          <span className="text-xs text-muted-foreground">
            {fontFile
              ? `Используется: ${fontFile.family} (${fontFile.fileName})`
              : "Поддерживаются .woff2, .woff, .ttf и .otf. Файл копируется в папку мода."}
          </span>
        </div>

        <If condition={customFontEnabled}>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              <div className="flex gap-4 items-center justify-center">
                <span className="text-sm text-foreground">Шрифт:</span>
                <Select value={customFont} onValueChange={applyFont} disabled={!customFontEnabled}>
                  <SelectTrigger className="w-full text-foreground">
                    <SelectValue placeholder="Выбрать шрифт" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableFonts.map((font) => (
                      <SelectItem key={font} value={font}>
                        {font}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex gap-2">
                <Input
                  value={customFontInput}
                  onChange={(event) => setCustomFontInput(event.target.value)}
                  placeholder="Свой шрифт, например Comic Sans MS"
                  className="text-foreground"
                  disabled={!customFontEnabled}
                />
                <Button
                  variant="outline"
                  onClick={() => {
                    applyFont(customFontInput);
                    setCustomFontInput("");
                  }}
                  disabled={!customFontEnabled || !customFontInput.trim()}
                >
                  Применить
                </Button>
              </div>

              <span className="text-xs text-muted-foreground">
                Шрифты из списка загружаются с Bunny Fonts. Если шрифт недоступен, приложение использует системный
                запасной вариант.
              </span>
            </div>
          </div>
        </If>
      </div>
    </ExpandableCard>
  );
}
