import { useRef, useState } from "react";
import { Icon } from "../lib/icons";
import { useI18n } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { makePresetId, presetsFor, type Preset, type PresetTarget, type QuickPrintPresetData, type PhotoSheetPresetData } from "../lib/presets";
import type { PrinterProfile } from "../lib/storage";

type PresetDraft = QuickPrintPresetData | PhotoSheetPresetData;

interface PresetBarProps {
  target: PresetTarget;
  userPresets: Preset[];
  printer: PrinterProfile;
  onApply: (preset: Preset) => void;
  onSaveCurrent: () => PresetDraft;
  onSave: (preset: Preset) => void;
  onDelete: (id: string) => void;
}

export default function PresetBar({ target, userPresets, printer, onApply, onSaveCurrent, onSave, onDelete }: PresetBarProps) {
  const { t } = useI18n();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const presets = presetsFor(target, userPresets);

  const apply = (preset: Preset) => {
    if (preset.needs === "borderless" && !printer.borderless) {
      toast.push(t("presetBorderlessWarn"), "info");
    }
    onApply(preset);
  };

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave({ id: makePresetId(), name: trimmed, ...onSaveCurrent() } as Preset);
    setName("");
    setSaving(false);
    toast.push(t("presetSaved"), "success");
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="label mr-0.5">{t("presets")}</span>
      {presets.map((preset) => (
        <span key={preset.id} className="inline-flex items-center">
          <button
            type="button"
            className="chip transition-snappy hover:border-[color:var(--brand)] hover:text-[color:var(--brand)]"
            onClick={() => apply(preset)}
            title={preset.needs === "borderless" ? t("presetNeedsBorderless") : preset.name}
          >
            {preset.name}
            {preset.needs === "borderless" && (
              <Icon name="warning" size="2xs" className="ml-1 opacity-70" />
            )}
            {preset.builtin ? null : (
              <Icon name="star" size="2xs" className="ml-1 opacity-60" />
            )}
          </button>
          {!preset.builtin && (
            <button
              type="button"
              className="ml-0.5 text-muted hover:text-[color:var(--danger)] rounded-full p-0.5"
              aria-label={t("delete")}
              title={t("delete")}
              onClick={() => onDelete(preset.id)}
            >
              <Icon name="xmark" size="2xs" />
            </button>
          )}
        </span>
      ))}
      {saving ? (
        <span className="inline-flex items-center gap-1">
          <input
            ref={nameRef}
            className="input !py-1 !px-2 text-xs w-36"
            placeholder={t("presetName")}
            value={name}
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") save();
              if (event.key === "Escape") setSaving(false);
            }}
            autoFocus
          />
          <button type="button" className="btn btn-primary !py-1 !px-2 !text-xs" onClick={save}>
            {t("save")}
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="chip transition-snappy hover:border-[color:var(--brand)] hover:text-[color:var(--brand)]"
          onClick={() => setSaving(true)}
        >
          <Icon name="plus" size="2xs" className="mr-1" /> {t("savePreset")}
        </button>
      )}
    </div>
  );
}
