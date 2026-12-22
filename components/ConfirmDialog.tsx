"use client";

import { useCallback, useState } from "react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useModalClose } from "@/lib/useModalClose";

export interface ConfirmOptions {
  message: string;
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  input?: { placeholder?: string; defaultValue?: string; required?: boolean };
}

export type ConfirmResult = string | boolean | null;

function ConfirmDialog({ options, onCancel, onConfirm }: {
  options: ConfirmOptions;
  onCancel: () => void;
  onConfirm: (result: ConfirmResult) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(options.input?.defaultValue ?? "");
  const { overlayProps, panelProps } = useModalClose(onCancel, { backdrop: true });
  const isInput = Boolean(options.input);
  const canSubmit = !isInput || !options.input?.required || value.trim().length > 0;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    onConfirm(isInput ? value.trim() : true);
  };

  return (
    <div {...overlayProps} className="fixed inset-0 z-[70] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
      <div {...panelProps} className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4 outline-none">
        <form onSubmit={submit} className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-black text-slate-900 dark:text-white">{options.title ?? t("common.confirm")}</h3>
            <button type="button" onClick={onCancel} aria-label={t("common.close")} className="p-1 -m-1 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors">
              <X size={18} />
            </button>
          </div>

          <p className="text-sm font-medium text-slate-600 dark:text-slate-300 whitespace-pre-line">{options.message}</p>

          {isInput && (
            <input
              autoFocus
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={options.input?.placeholder}
              aria-label={options.input?.placeholder ?? options.message}
              className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-600"
            />
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onCancel} className="px-3.5 py-2 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors">
              {options.cancelLabel ?? t("common.cancel")}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className={`px-4 py-2 text-sm font-bold text-white rounded-xl shadow-sm transition-colors disabled:opacity-50 ${options.danger ? "bg-red-600 hover:bg-red-700" : "bg-indigo-600 hover:bg-indigo-700"}`}
            >
              {options.confirmLabel ?? t("common.confirm")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Promise-based confirm()/prompt() replacement. Render `confirmDialog` once in
// the component that calls `confirm`.
export function useConfirm() {
  const [state, setState] = useState<{ options: ConfirmOptions; resolve: (result: ConfirmResult) => void } | null>(null);

  const confirm = useCallback((options: ConfirmOptions) =>
    new Promise<ConfirmResult>((resolve) => setState({ options, resolve })), []);

  const close = (result: ConfirmResult) => {
    state?.resolve(result);
    setState(null);
  };

  const confirmDialog = state ? (
    <ConfirmDialog options={state.options} onCancel={() => close(null)} onConfirm={close} />
  ) : null;

  return { confirm, confirmDialog };
}
