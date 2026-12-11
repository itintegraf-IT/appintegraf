"use client";

import { useCallback, useEffect, useState } from "react";
import { FolderInput, FolderOutput, Loader2, Save } from "lucide-react";

type Settings = {
  inputDir: string;
  outputDir: string;
};

type TestResult = {
  ok: boolean;
  which: "input" | "output";
  path: string;
  entries: string[];
  error?: string;
  code?: string;
  pathJson?: string;
  hint?: string;
};

export function ExchangeFoldersForm() {
  const [form, setForm] = useState<Settings>({ inputDir: "", outputDir: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<"input" | "output" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [testInput, setTestInput] = useState<TestResult | null>(null);
  const [testOutput, setTestOutput] = useState<TestResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/exchange-folders");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Načtení nastavení selhalo");
        return;
      }
      setForm({
        inputDir: data.inputDir ?? "",
        outputDir: data.outputDir ?? "",
      });
    } catch {
      setError("Načtení nastavení selhalo");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const res = await fetch("/api/admin/exchange-folders", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Uložení selhalo");
        return;
      }
      setForm({
        inputDir: data.inputDir ?? "",
        outputDir: data.outputDir ?? "",
      });
      setMessage("Cesty uloženy.");
    } catch {
      setError("Uložení selhalo");
    } finally {
      setSaving(false);
    }
  };

  const test = async (which: "input" | "output") => {
    setTesting(which);
    setError("");
    try {
      const res = await fetch("/api/admin/exchange-folders/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ which }),
      });
      const data = (await res.json().catch(() => ({}))) as TestResult;
      if (which === "input") setTestInput(data);
      else setTestOutput(data);
      if (!res.ok && !data.error) {
        setError("Test přístupu selhal");
      }
    } catch {
      setError("Test přístupu selhal");
    } finally {
      setTesting(null);
    }
  };

  if (loading) {
    return <p className="text-sm text-gray-500">Načítání…</p>;
  }

  return (
    <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <p className="text-sm text-gray-600">
        Globální vstup / výstup pro výměnu dat mezi aplikací a okolními systémy.
        Na Windows zadejte UNC (`\\server\share\…`), na Linux serveru cestu k
        CIFS mountu (např. `/mnt/newigis/IN`). Složka musí být dostupná pod
        účtem procesu Node/PM2. Před testem cesty uložte.
      </p>

      <div>
        <label className="mb-1 flex items-center gap-2 text-sm font-medium text-gray-700">
          <FolderInput className="h-4 w-4" />
          Vstupní složka
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={form.inputDir}
            onChange={(e) => setForm((f) => ({ ...f, inputDir: e.target.value }))}
            placeholder="\\SRV\share\IN nebo /mnt/newigis/IN"
            className="min-w-[280px] flex-1 rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm"
          />
          <button
            type="button"
            disabled={testing !== null}
            onClick={() => void test("input")}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {testing === "input" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Otestovat"
            )}
          </button>
        </div>
        {testInput && <TestResultBlock result={testInput} />}
      </div>

      <div>
        <label className="mb-1 flex items-center gap-2 text-sm font-medium text-gray-700">
          <FolderOutput className="h-4 w-4" />
          Výstupní složka
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={form.outputDir}
            onChange={(e) => setForm((f) => ({ ...f, outputDir: e.target.value }))}
            placeholder="\\SRV\share\out nebo /mnt/newigis/out"
            className="min-w-[280px] flex-1 rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm"
          />
          <button
            type="button"
            disabled={testing !== null}
            onClick={() => void test("output")}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {testing === "output" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Otestovat"
            )}
          </button>
        </div>
        {testOutput && <TestResultBlock result={testOutput} />}
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Uložit cesty
        </button>
        {message && <span className="text-sm text-green-600">{message}</span>}
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </div>
  );
}

function TestResultBlock({ result }: { result: TestResult }) {
  if (result.ok) {
    return (
      <div className="mt-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
        <p className="font-medium">OK — složka je dostupná</p>
        <p className="mt-0.5 break-all font-mono text-xs">{result.path}</p>
        {result.entries.length === 0 ? (
          <p className="mt-2 text-green-800">Složka je prázdná (0 položek).</p>
        ) : (
          <ul className="mt-2 list-inside list-disc font-mono text-xs">
            {result.entries.map((e) => (
              <li key={e}>{e}</li>
            ))}
            {result.entries.length >= 20 && (
              <li className="list-none text-green-700">… max. 20 položek</li>
            )}
          </ul>
        )}
      </div>
    );
  }
  return (
    <div className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <p className="font-medium">
        Přístup selhal
        {result.code ? (
          <span className="ml-2 font-mono text-xs font-normal">({result.code})</span>
        ) : null}
      </p>
      {result.path && (
        <p className="mt-0.5 break-all font-mono text-xs">{result.path}</p>
      )}
      {result.pathJson && (
        <p className="mt-0.5 break-all font-mono text-[11px] text-red-700">
          pathJson: {result.pathJson}
        </p>
      )}
      <p className="mt-1">{result.error ?? "Neznámá chyba"}</p>
      {result.hint && <p className="mt-2 text-xs text-red-700">{result.hint}</p>}
    </div>
  );
}
