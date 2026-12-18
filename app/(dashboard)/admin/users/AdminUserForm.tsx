"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Users, Laptop, Calendar, Tv, GraduationCap, CalendarDays, Package, Factory, ClipboardList, Printer, FileText, BriefcaseBusiness, ShieldAlert, Mail, KeyRound, Layers, Tags, Car, Cuboid } from "lucide-react";
import { PASSWORD_RULES_TEXT, validatePassword } from "@/lib/password-policy";
import { TotpAdminPanel } from "@/components/admin/TotpAdminPanel";
import {
  hasMaketyGrafikaFlag,
  hasMaketyProhlizecKlientaFlag,
  hasMaketySchvalovatelFinalFlag,
  hasMaketySchvalovatelPrepressFlag,
  hasMaketySpravaVzorkuFlag,
  hasMaketyVyrobaFlag,
  hasMaketyZadavatelGrafikaFlag,
  hasMaketyZadavatelMaketaFlag,
  isMaketyModuleEnabled,
  maketyBaseLevelFromAccess,
  normalizeMaketyModuleAccessForSave,
} from "@/lib/makety-module-access-flags";
import {
  MAKETY_GRAFIKA_ROLE_LABEL,
  MAKETY_PROHLIZEC_KLIENTA_LABEL,
  MAKETY_SCHVALOVATEL_FINAL_LABEL,
  MAKETY_SCHVALOVATEL_PREPRESS_LABEL,
  MAKETY_SPRAVA_VZORKU_LABEL,
  MAKETY_VYROBA_ROLE_LABEL,
  MAKETY_ZADAVATEL_GRAFIKA_LABEL,
  MAKETY_ZADAVATEL_MAKETA_LABEL,
} from "@/lib/makety-module-label";
import {
  hasStitkyMistrFlag,
  hasStitkyTiskarFlag,
  isStitkyModuleEnabled,
  normalizeStitkyModuleAccessForSave,
  stitkyBaseLevelFromAccess,
} from "@/lib/stitky-module-access-flags";
import {
  EMAIL_NOTIFICATION_MODULES,
  EMAIL_NOTIFICATION_MODULE_LABELS,
  normalizeEmailNotifications,
  type EmailNotificationsMap,
} from "@/lib/user-email-notifications";

const AVAILABLE_MODULES = [
  { key: "contacts", label: "Kontakty", icon: Users },
  { key: "equipment", label: "Majetek (admin = správce)", icon: Laptop },
  { key: "calendar", label: "Kalendář", icon: Calendar },
  { key: "planovani", label: "Plánování výroby", icon: CalendarDays },
  { key: "vyroba", label: "Výroba", icon: Factory },
  { key: "contracts", label: "Evidence smluv", icon: FileText },
  { key: "kiosk", label: "Kiosk Monitory", icon: Tv },
  { key: "training", label: "IT Školení", icon: GraduationCap },
  { key: "iml", label: "IML", icon: Package },
  { key: "materialy", label: "Katalog materiálů", icon: Layers },
  { key: "ukoly", label: "Úkoly", icon: ClipboardList },
  { key: "stitky", label: "Štítky výroba", icon: Tags },
  { key: "makety", label: "Makety a grafika", icon: Printer },
  { key: "personalistika", label: "Personalistika", icon: BriefcaseBusiness },
  { key: "vykresy", label: "Technické výkresy", icon: Cuboid },
  { key: "technologie", label: "Technologie (rozkresy)", icon: Printer },
] as const;

/** Mapování UI úrovní na hodnoty v DB (auth-utils: read/write/admin); u plánování navíc tiskař */
const PERMISSION_LEVELS = [
  { value: "read", label: "Viewer" },
  { value: "write", label: "Editor" },
  { value: "admin", label: "Admin" },
] as const;

const PLANOVA_EXTRA_LEVELS = [{ value: "tiskar", label: "Tiskař" }] as const;

function getPermissionOptions(moduleKey: string) {
  if (moduleKey === "ukoly") {
    return [
      { value: "read", label: "Zaměstnanec (úkolovaný)" },
      { value: "write", label: "Zadavatel úkolů" },
      { value: "admin", label: "Admin" },
    ] as const;
  }
  return PERMISSION_LEVELS;
}

const MAKETY_BASE_OPTIONS = [
  { value: "read", label: "Účastník (vidí své zakázky)" },
  { value: "admin", label: "Admin modulu" },
] as const;

const STITKY_BASE_OPTIONS = [
  { value: "read", label: "Prohlížení" },
  { value: "write", label: "Zadavatel" },
  { value: "admin", label: "Admin modulu" },
] as const;

type Role = { id: number; name: string };
type Department = { id: number; name: string; code?: string | null };
type ModuleAccessMap = Record<string, string>;
type SharedMailOption = { id: number; email: string; label: string; is_active: boolean | null };
type User = {
  id?: number;
  username?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  phone?: string | null;
  landline?: string | null;
  landline2?: string | null;
  position?: string | null;
  department_id?: number | null;
  department_name?: string | null;
  secondary_department_ids?: number[];
  shared_mail_ids?: number[];
  is_active?: boolean | null;
  display_in_list?: boolean | null;
  role_id?: number | null;
  module_access?: ModuleAccessMap;
  vehicle_manager?: boolean;
  email_notifications?: EmailNotificationsMap | null;
  makety_customer_ids?: number[];
};

type ImlCustomerOpt = { id: number; name: string };

export function AdminUserForm({
  user,
  imlCustomers = [],
}: {
  user?: User;
  imlCustomers?: ImlCustomerOpt[];
}) {
  const router = useRouter();
  const isEdit = !!user?.id;
  const [roles, setRoles] = useState<Role[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [sharedMails, setSharedMails] = useState<SharedMailOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  /** Režim nastavení hesla při vytváření: aktivační e-mail (doporučeno) vs. ruční zadání. */
  const [passwordMode, setPasswordMode] = useState<"activation_email" | "manual">(
    "activation_email"
  );
  const [sendResetStatus, setSendResetStatus] = useState<{
    kind: "reset" | "activation" | null;
    ok: boolean | null;
    msg: string;
  }>({ kind: null, ok: null, msg: "" });
  const [sendingReset, setSendingReset] = useState(false);
  const [maketyCustomerIds, setMaketyCustomerIds] = useState<number[]>(
    user?.makety_customer_ids ?? []
  );
  const [form, setForm] = useState({
    username: user?.username ?? "",
    email: user?.email ?? "",
    first_name: user?.first_name ?? "",
    last_name: user?.last_name ?? "",
    phone: user?.phone ?? "",
    landline: user?.landline ?? "",
    landline2: user?.landline2 ?? "",
    position: user?.position ?? "",
    department_id: user?.department_id ?? null,
    secondary_department_ids: (user?.secondary_department_ids ?? []) as number[],
    role_id: (user?.role_id ?? null) as number | null,
    module_access: (user?.module_access ?? {}) as ModuleAccessMap,
    shared_mail_ids: user?.shared_mail_ids ?? [] as number[],
    is_active: user?.is_active !== false,
    display_in_list: user?.display_in_list !== false,
    vehicle_manager: user?.vehicle_manager === true,
    email_notifications: normalizeEmailNotifications(user?.email_notifications),
    password_custom: "",
  });

  useEffect(() => {
    fetch("/api/roles")
      .then((r) => r.json())
      .then((data: Role[]) => {
        setRoles(data);
        if (!isEdit) {
          setForm((prev) => {
            if (prev.role_id != null && data.some((r) => r.id === prev.role_id)) {
              return prev;
            }
            const nonAdmin = data.find((r) => r.name?.toLowerCase() !== "admin");
            const fallback = nonAdmin ?? data[0];
            return fallback ? { ...prev, role_id: fallback.id } : prev;
          });
        }
      })
      .catch(() => {});
  }, [isEdit]);

  useEffect(() => {
    fetch("/api/departments")
      .then((r) => r.json())
      .then((data) => setDepartments(Array.isArray(data) ? data : []))
      .catch(() => setDepartments([]));
  }, []);

  useEffect(() => {
    fetch("/api/admin/shared-mails")
      .then((r) => r.json())
      .then((data) => (Array.isArray(data) ? setSharedMails(data) : setSharedMails([])))
      .catch(() => setSharedMails([]));
  }, []);

  useEffect(() => {
    if (user) {
      setForm({
        username: user.username ?? "",
        email: user.email ?? "",
        first_name: user.first_name ?? "",
        last_name: user.last_name ?? "",
        phone: user.phone ?? "",
        landline: user.landline ?? "",
        landline2: user.landline2 ?? "",
        position: user.position ?? "",
        department_id: user.department_id ?? null,
        secondary_department_ids: user.secondary_department_ids ?? [],
        role_id: (user.role_id ?? null) as number | null,
        module_access: user.module_access ?? {},
        shared_mail_ids: user.shared_mail_ids ?? [],
        is_active: user.is_active !== false,
        display_in_list: user.display_in_list !== false,
        vehicle_manager: user.vehicle_manager === true,
        email_notifications: normalizeEmailNotifications(user.email_notifications),
        password_custom: "",
      });
      setMaketyCustomerIds(user.makety_customer_ids ?? []);
    }
  }, [user]);

  const setModuleVisible = (moduleKey: string, visible: boolean) => {
    if (!visible && moduleKey === "makety") setMaketyCustomerIds([]);
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (visible) {
        if (moduleKey === "makety") {
          next.makety = maketyBaseLevelFromAccess(next) || "read";
        } else if (moduleKey === "stitky") {
          next.stitky = stitkyBaseLevelFromAccess(next) || "read";
        } else {
          next[moduleKey] = "read";
        }
      } else {
        delete next[moduleKey];
        if (moduleKey === "planovani") delete next.planovani_machine;
        if (moduleKey === "makety") {
          delete next.makety_vyroba;
          delete next.makety_grafika;
          delete next.makety_zadavatel_maketa;
          delete next.makety_zadavatel_grafika;
          delete next.makety_schvalovatel_prepress;
          delete next.makety_schvalovatel_final;
          delete next.makety_sprava_vzorku;
          delete next.makety_prohlizec_klienta;
        }
        if (moduleKey === "stitky") {
          delete next.stitky_tiskar;
          delete next.stitky_mistr;
        }
        if (moduleKey === "iml") {
          delete next.iml_unlock_released;
          delete next.iml_eshop_admin;
        }
      }
      return { ...prev, module_access: next };
    });
  };

  const hasImlUnlockReleasedFlag = (access: ModuleAccessMap) =>
    access.iml_unlock_released === "1";

  const setImlUnlockReleasedFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) {
        next.iml_unlock_released = "1";
        if (!next.iml) next.iml = "write";
      } else {
        delete next.iml_unlock_released;
      }
      return { ...prev, module_access: next };
    });
  };

  const hasImlEshopAdminFlag = (access: ModuleAccessMap) =>
    access.iml_eshop_admin === "1";

  const setImlEshopAdminFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) {
        next.iml_eshop_admin = "1";
        if (!next.iml) next.iml = "read";
      } else {
        delete next.iml_eshop_admin;
      }
      return { ...prev, module_access: next };
    });
  };

  const setMaketyBaseLevel = (level: string) => {
    setForm((prev) => ({
      ...prev,
      module_access: { ...prev.module_access, makety: level },
    }));
  };

  const ensureMaketyBaseIfNeeded = (next: ModuleAccessMap) => {
    if (
      !maketyBaseLevelFromAccess(next) &&
      (hasMaketyVyrobaFlag(next) ||
        hasMaketyGrafikaFlag(next) ||
        hasMaketyZadavatelMaketaFlag(next) ||
        hasMaketyZadavatelGrafikaFlag(next) ||
        hasMaketySchvalovatelPrepressFlag(next) ||
        hasMaketySchvalovatelFinalFlag(next) ||
        hasMaketySpravaVzorkuFlag(next) ||
        hasMaketyProhlizecKlientaFlag(next))
    ) {
      next.makety = "read";
    }
  };

  const setMaketyProductionFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) next.makety_vyroba = "1";
      else delete next.makety_vyroba;
      ensureMaketyBaseIfNeeded(next);
      return { ...prev, module_access: next };
    });
  };

  const setMaketyGrafikaFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) next.makety_grafika = "1";
      else delete next.makety_grafika;
      ensureMaketyBaseIfNeeded(next);
      return { ...prev, module_access: next };
    });
  };

  const setMaketyZadavatelMaketaFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) next.makety_zadavatel_maketa = "1";
      else delete next.makety_zadavatel_maketa;
      ensureMaketyBaseIfNeeded(next);
      return { ...prev, module_access: next };
    });
  };

  const setMaketyZadavatelGrafikaFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) next.makety_zadavatel_grafika = "1";
      else delete next.makety_zadavatel_grafika;
      ensureMaketyBaseIfNeeded(next);
      return { ...prev, module_access: next };
    });
  };

  const setMaketySchvalovatelPrepressFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) next.makety_schvalovatel_prepress = "1";
      else delete next.makety_schvalovatel_prepress;
      ensureMaketyBaseIfNeeded(next);
      return { ...prev, module_access: next };
    });
  };

  const setMaketySchvalovatelFinalFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) next.makety_schvalovatel_final = "1";
      else delete next.makety_schvalovatel_final;
      ensureMaketyBaseIfNeeded(next);
      return { ...prev, module_access: next };
    });
  };

  const setMaketySpravaVzorkuFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) next.makety_sprava_vzorku = "1";
      else delete next.makety_sprava_vzorku;
      ensureMaketyBaseIfNeeded(next);
      return { ...prev, module_access: next };
    });
  };

  const setMaketyProhlizecKlientaFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) next.makety_prohlizec_klienta = "1";
      else {
        delete next.makety_prohlizec_klienta;
        setMaketyCustomerIds([]);
      }
      ensureMaketyBaseIfNeeded(next);
      return { ...prev, module_access: next };
    });
  };

  const setStitkyBaseLevel = (level: string) => {
    setForm((prev) => ({
      ...prev,
      module_access: { ...prev.module_access, stitky: level },
    }));
  };

  const setStitkyTiskarFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) next.stitky_tiskar = "1";
      else delete next.stitky_tiskar;
      if (
        !stitkyBaseLevelFromAccess(next) &&
        (checked || hasStitkyMistrFlag(next))
      ) {
        next.stitky = "read";
      }
      return { ...prev, module_access: next };
    });
  };

  const setStitkyMistrFlag = (checked: boolean) => {
    setForm((prev) => {
      const next: ModuleAccessMap = { ...prev.module_access };
      if (checked) next.stitky_mistr = "1";
      else delete next.stitky_mistr;
      if (
        !stitkyBaseLevelFromAccess(next) &&
        (checked || hasStitkyTiskarFlag(next))
      ) {
        next.stitky = "read";
      }
      return { ...prev, module_access: next };
    });
  };

  const setModulePermission = (moduleKey: string, level: string) => {
    setForm((prev) => {
      if (moduleKey === "planovani" && level === "tiskar") {
        return {
          ...prev,
          module_access: {
            ...prev.module_access,
            planovani: "tiskar",
            planovani_machine: prev.module_access.planovani_machine ?? "XL_105",
          },
        };
      }
      if (moduleKey === "planovani" && level !== "tiskar") {
        const next: ModuleAccessMap = { ...prev.module_access, planovani: level };
        delete next.planovani_machine;
        return { ...prev, module_access: next };
      }
      return {
        ...prev,
        module_access: {
          ...prev.module_access,
          [moduleKey]: level,
        },
      };
    });
  };

  const selectedRole = roles.find((r) => r.id === form.role_id);
  const isAdminRoleSelected = selectedRole?.name?.toLowerCase() === "admin";

  const handleSendLink = async (kind: "reset" | "activation") => {
    if (!user?.id) return;
    setSendResetStatus({ kind, ok: null, msg: "Odesílám…" });
    setSendingReset(true);
    try {
      const res = await fetch(`/api/admin/users/${user.id}/send-reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSendResetStatus({
          kind,
          ok: false,
          msg: data.error ?? "Nepodařilo se odeslat odkaz.",
        });
        return;
      }
      setSendResetStatus({
        kind,
        ok: true,
        msg:
          kind === "activation"
            ? "Aktivační odkaz byl odeslán na e-mail uživatele."
            : "Odkaz pro obnovu hesla byl odeslán na e-mail uživatele.",
      });
    } catch {
      setSendResetStatus({ kind, ok: false, msg: "Chyba při odesílání odkazu." });
    } finally {
      setSendingReset(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (form.role_id == null) {
      setError("Vyberte roli uživatele.");
      return;
    }

    // Při ručním hesle ověř politiku (platí jen když je heslo zadané – na editaci je volitelné)
    if (!isEdit && passwordMode === "manual") {
      const v = validatePassword(form.password_custom);
      if (!v.ok) {
        setError(v.error ?? "Heslo neodpovídá politice.");
        return;
      }
    }
    if (isEdit && form.password_custom) {
      const v = validatePassword(form.password_custom);
      if (!v.ok) {
        setError(v.error ?? "Heslo neodpovídá politice.");
        return;
      }
    }

    setLoading(true);

    try {
      const url = isEdit ? `/api/admin/users/${user!.id}` : "/api/admin/users";
      const method = isEdit ? "PUT" : "POST";
      let moduleAccess = { ...form.module_access };
      if (isMaketyModuleEnabled(moduleAccess)) {
        moduleAccess = normalizeMaketyModuleAccessForSave(moduleAccess);
      } else {
        delete moduleAccess.makety;
        delete moduleAccess.makety_vyroba;
        delete moduleAccess.makety_grafika;
        delete moduleAccess.makety_zadavatel_maketa;
        delete moduleAccess.makety_zadavatel_grafika;
        delete moduleAccess.makety_schvalovatel_prepress;
        delete moduleAccess.makety_schvalovatel_final;
        delete moduleAccess.makety_sprava_vzorku;
        delete moduleAccess.makety_prohlizec_klienta;
      }
      if (isStitkyModuleEnabled(moduleAccess)) {
        moduleAccess = normalizeStitkyModuleAccessForSave(moduleAccess);
      } else {
        delete moduleAccess.stitky;
        delete moduleAccess.stitky_tiskar;
        delete moduleAccess.stitky_mistr;
      }

      const body: Record<string, unknown> = {
        ...form,
        module_access: moduleAccess,
        shared_mail_ids: form.shared_mail_ids,
        makety_customer_ids: hasMaketyProhlizecKlientaFlag(moduleAccess)
          ? maketyCustomerIds
          : [],
        vehicle_manager: form.vehicle_manager,
        email_notifications: normalizeEmailNotifications(form.email_notifications),
        password_custom: form.password_custom || undefined,
      };
      if (!isEdit) {
        body.send_activation_email = passwordMode === "activation_email";
        if (passwordMode === "activation_email") {
          delete body.password_custom;
        }
      }
      if (isEdit) {
        delete body.username;
        body.password_new = form.password_custom || undefined;
        delete body.password_custom;
      }
      if (isEdit && !form.password_custom) delete body.password_new;

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Chyba při ukládání");
        setLoading(false);
        return;
      }

      router.push("/admin/users");
      router.refresh();
    } catch {
      setError("Chyba při ukládání");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Uživatelské jméno *</label>
          <input
            type="text"
            required
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
            disabled={isEdit}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">E-mail *</label>
          <input
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Jméno *</label>
          <input
            type="text"
            required
            value={form.first_name}
            onChange={(e) => setForm({ ...form, first_name: e.target.value })}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Příjmení *</label>
          <input
            type="text"
            required
            value={form.last_name}
            onChange={(e) => setForm({ ...form, last_name: e.target.value })}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Hlavní oddělení</label>
          <select
            value={form.department_id ?? ""}
            onChange={(e) =>
              setForm({
                ...form,
                department_id: e.target.value ? parseInt(e.target.value, 10) : null,
              })
            }
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          >
            <option value="">— Nevybráno</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Sekundární oddělení 1</label>
          <select
            value={form.secondary_department_ids[0] ?? ""}
            onChange={(e) => {
              const v = e.target.value ? parseInt(e.target.value, 10) : null;
              setForm((prev) => {
                const next = [...prev.secondary_department_ids];
                if (v) next[0] = v;
                else next.splice(0, 1);
                return { ...prev, secondary_department_ids: next };
              });
            }}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          >
            <option value="">— Nevybráno</option>
            {departments
              .filter(
                (d) =>
                  d.id === form.secondary_department_ids[0] ||
                  (d.id !== form.department_id && d.id !== form.secondary_department_ids[1])
              )
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Sekundární oddělení 2</label>
          <select
            value={form.secondary_department_ids[1] ?? ""}
            onChange={(e) => {
              const v = e.target.value ? parseInt(e.target.value, 10) : null;
              setForm((prev) => {
                const next = [...prev.secondary_department_ids];
                if (v) next[1] = v;
                else next.splice(1, 1);
                return { ...prev, secondary_department_ids: next };
              });
            }}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          >
            <option value="">— Nevybráno</option>
            {departments
              .filter(
                (d) =>
                  d.id === form.secondary_department_ids[1] ||
                  (d.id !== form.department_id && d.id !== form.secondary_department_ids[0])
              )
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </div>
        <div className="sm:col-span-2 rounded-lg border border-dashed border-gray-200 bg-gray-50/80 p-4">
          <label className="mb-2 block text-sm font-medium text-gray-800">
            Společné maily (sdílené schránky)
          </label>
          {sharedMails.length === 0 ? (
            <p className="text-sm text-gray-500">Žádné záznamy – přidáte v Administraci → Společné maily.</p>
          ) : (
            <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
              {sharedMails
                .filter((m) => m.is_active !== false)
                .map((m) => {
                  const checked = form.shared_mail_ids.includes(m.id);
                  return (
                    <li key={m.id} className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        id={`sm-${m.id}`}
                        checked={checked}
                        onChange={() => {
                          setForm((prev) => {
                            const set = new Set(prev.shared_mail_ids);
                            if (set.has(m.id)) set.delete(m.id);
                            else set.add(m.id);
                            return { ...prev, shared_mail_ids: [...set] };
                          });
                        }}
                        className="mt-1 h-4 w-4 rounded border-gray-300"
                      />
                      <label htmlFor={`sm-${m.id}`} className="cursor-pointer text-sm text-gray-700">
                        <span className="font-medium">{m.label}</span>{" "}
                        <span className="text-gray-500">({m.email})</span>
                      </label>
                    </li>
                  );
                })}
            </ul>
          )}
        </div>
        <div className="sm:col-span-2 rounded-lg border border-dashed border-gray-200 bg-gray-50/80 p-4">
          <label className="mb-1 block text-sm font-medium text-gray-800">
            E-mailové notifikace
          </label>
          <p className="mb-3 text-xs text-gray-500">
            Vypne pouze e-mail; notifikace v aplikaci zůstanou (kromě IML „změna dat“ níže). Auth
            e-maily (aktivace, reset hesla) nejsou ovlivněny.
          </p>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
            {EMAIL_NOTIFICATION_MODULES.filter((mod) => mod !== "iml").map((mod) => {
              const checked = form.email_notifications[mod] !== false;
              return (
                <li key={mod} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    id={`email-notif-${mod}`}
                    checked={checked}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setForm((prev) => ({
                        ...prev,
                        email_notifications: {
                          ...prev.email_notifications,
                          [mod]: enabled,
                        },
                      }));
                    }}
                    className="mt-1 h-4 w-4 rounded border-gray-300"
                  />
                  <label
                    htmlFor={`email-notif-${mod}`}
                    className="cursor-pointer text-sm text-gray-700"
                  >
                    {EMAIL_NOTIFICATION_MODULE_LABELS[mod]}
                  </label>
                </li>
              );
            })}
          </ul>
          {Boolean(form.module_access.iml) && (
            <div className="mt-4 border-t border-gray-200 pt-3">
              <p className="mb-2 text-xs font-medium text-gray-700">IML – notifikace v aplikaci</p>
              <label className="flex items-start gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  id="email-notif-iml"
                  checked={form.email_notifications.iml === true}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    setForm((prev) => ({
                      ...prev,
                      email_notifications: {
                        ...prev.email_notifications,
                        iml: enabled,
                      },
                    }));
                  }}
                  className="mt-1 h-4 w-4 rounded border-gray-300"
                />
                <span>
                  {EMAIL_NOTIFICATION_MODULE_LABELS.iml}
                  <span className="mt-0.5 block text-xs text-gray-500">
                    Default vypnuto. Zapne in-app upozornění při změně tiskového PDF produktu.
                  </span>
                </span>
              </label>
            </div>
          )}
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Role *</label>
          <select
            value={form.role_id ?? ""}
            onChange={(e) =>
              setForm({
                ...form,
                role_id: e.target.value ? parseInt(e.target.value, 10) : null,
              })
            }
            required
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          >
            <option value="">— Vyberte roli —</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
          {isAdminRoleSelected && (
            <p className="mt-1 text-xs text-amber-700">
              Role <strong>Admin</strong> automaticky uděluje plný přístup ke všem modulům.
            </p>
          )}
          <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
            <input
              type="checkbox"
              checked={form.vehicle_manager}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, vehicle_manager: e.target.checked }))
              }
              className="mt-0.5 h-4 w-4 rounded border-gray-300"
            />
            <span className="text-sm text-gray-700">
              <span className="inline-flex items-center gap-1 font-medium">
                <Car className="h-4 w-4 text-red-600" aria-hidden />
                Správa vozidel
              </span>
              <span className="mt-0.5 block text-xs text-gray-500">
                Doplňkové oprávnění ke schvalování rezervací aut (nezávislé na roli Viewer/Editor).
                Uživatel potřebuje také přístup ke kalendáři (Viewer).
              </span>
            </span>
          </label>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Pozice</label>
          <input
            type="text"
            value={form.position}
            onChange={(e) => setForm({ ...form, position: e.target.value })}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
        </div>
        <div className="sm:col-span-2">
          {isEdit ? (
            <>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Ruční nastavení hesla (volitelné)
              </label>
              <input
                type="password"
                value={form.password_custom}
                onChange={(e) => setForm({ ...form, password_custom: e.target.value })}
                placeholder="Nechte prázdné, pokud heslo měnit nechcete"
                className="w-full rounded-lg border border-gray-300 px-3 py-2"
              />
              <p className="mt-1 text-xs text-gray-500">{PASSWORD_RULES_TEXT}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sendingReset}
                  onClick={() => handleSendLink("reset")}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  <Mail className="h-4 w-4" />
                  Poslat uživateli odkaz pro obnovu hesla
                </button>
                <button
                  type="button"
                  disabled={sendingReset}
                  onClick={() => handleSendLink("activation")}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  <KeyRound className="h-4 w-4" />
                  Poslat aktivační odkaz
                </button>
              </div>
              {sendResetStatus.kind && (
                <p
                  className={`mt-2 text-xs ${
                    sendResetStatus.ok ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {sendResetStatus.msg}
                </p>
              )}
            </>
          ) : (
            <>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Způsob nastavení hesla
              </label>
              <div className="mb-2 space-y-2">
                <label className="flex items-start gap-2 cursor-pointer rounded-lg border border-gray-200 bg-white p-3">
                  <input
                    type="radio"
                    name="password_mode"
                    value="activation_email"
                    checked={passwordMode === "activation_email"}
                    onChange={() => setPasswordMode("activation_email")}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="text-sm font-medium text-gray-900">
                      Odeslat aktivační odkaz e-mailem <span className="text-emerald-700">(doporučeno)</span>
                    </div>
                    <div className="text-xs text-gray-500">
                      Uživatel si sám nastaví první heslo. Odkaz platí 7 dní.
                    </div>
                  </div>
                </label>
                <label className="flex items-start gap-2 cursor-pointer rounded-lg border border-gray-200 bg-white p-3">
                  <input
                    type="radio"
                    name="password_mode"
                    value="manual"
                    checked={passwordMode === "manual"}
                    onChange={() => setPasswordMode("manual")}
                    className="mt-0.5"
                  />
                  <div className="flex-1">
                    <div className="text-sm font-medium text-gray-900">
                      Zadat heslo ručně
                    </div>
                    <div className="text-xs text-gray-500">
                      Předáte jej uživateli bezpečnou cestou. Uživatel bude přihlášen okamžitě.
                    </div>
                  </div>
                </label>
              </div>
              {passwordMode === "manual" && (
                <>
                  <input
                    type="password"
                    value={form.password_custom}
                    onChange={(e) => setForm({ ...form, password_custom: e.target.value })}
                    placeholder="Zadejte heslo"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2"
                  />
                  <p className="mt-1 text-xs text-gray-500">{PASSWORD_RULES_TEXT}</p>
                </>
              )}
            </>
          )}
        </div>
        <div className="flex items-center gap-2 sm:col-span-2">
          <input
            type="checkbox"
            id="is_active"
            checked={form.is_active}
            onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            className="rounded"
          />
          <label htmlFor="is_active" className="text-sm text-gray-700">Aktivní</label>
        </div>
        <div className="flex items-center gap-2 sm:col-span-2">
          <input
            type="checkbox"
            id="display_in_list"
            checked={form.display_in_list}
            onChange={(e) => setForm({ ...form, display_in_list: e.target.checked })}
            className="rounded"
          />
          <label htmlFor="display_in_list" className="text-sm text-gray-700">
            Zobrazit v kontaktech a telefonním seznamu
          </label>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Mobil</label>
          <input
            type="tel"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Pevná linka</label>
          <input
            type="tel"
            value={form.landline}
            onChange={(e) => setForm({ ...form, landline: e.target.value })}
            className="w-full rounded-lg border border-gray-300 px-3 py-2"
          />
        </div>
      </div>

      {isEdit && user?.id && (
        <TotpAdminPanel userId={user.id} username={form.username || user.username || ""} />
      )}

      {/* Moduly – viditelnost a oprávnění */}
      <div className="mt-6 rounded-xl border border-gray-200 bg-gray-50 p-6">
        <h3 className="mb-2 text-lg font-semibold text-gray-900">Přístup k modulům</h3>
        <p className="mb-4 text-sm text-gray-600">
          Zaškrtnutím povolíte uživateli přístup k modulu (zobrazí se v menu). U každého modulu nastavte úroveň: Viewer = pouze prohlížení, Editor = může přidávat a měnit, Admin = plný přístup v modulu.
        </p>
        {isAdminRoleSelected && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">Role Admin – plný přístup</p>
              <p>
                Vybraná role <strong>Admin</strong> uživateli automaticky udělí plný přístup ke všem modulům.
                Nastavení níže bude při uložení ignorováno. Pokud chcete přístup řídit ručně,
                změňte roli na ne-administrátorskou (např. <em>uživatel</em>).
              </p>
            </div>
          </div>
        )}
        <div
          className={`space-y-3 ${isAdminRoleSelected ? "pointer-events-none opacity-50" : ""}`}
          aria-disabled={isAdminRoleSelected}
        >
          {AVAILABLE_MODULES.map((mod) => {
            const Icon = mod.icon;
            const isMakety = mod.key === "makety";
            const isStitky = mod.key === "stitky";
            const level = isMakety
              ? maketyBaseLevelFromAccess(form.module_access) ||
                (isMaketyModuleEnabled(form.module_access) ? "read" : "")
              : isStitky
                ? stitkyBaseLevelFromAccess(form.module_access) ||
                  (isStitkyModuleEnabled(form.module_access) ? "read" : "")
                : (form.module_access[mod.key] ?? "");
            const isVisible = isMakety
              ? isMaketyModuleEnabled(form.module_access)
              : isStitky
                ? isStitkyModuleEnabled(form.module_access)
                : !!level;
            return (
              <div
                key={mod.key}
                className="flex flex-wrap items-center gap-4 rounded-lg border border-gray-200 bg-white p-4"
              >
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isVisible}
                    onChange={(e) => setModuleVisible(mod.key, e.target.checked)}
                    disabled={isAdminRoleSelected}
                    className="rounded"
                  />
                  <Icon className="h-5 w-5 shrink-0 text-gray-600" />
                  <span className="text-sm font-medium">{mod.label}</span>
                </label>
                {isMakety ? (
                  <>
                    <select
                      value={isVisible ? level || "read" : ""}
                      onChange={(e) => setMaketyBaseLevel(e.target.value)}
                      disabled={!isVisible || isAdminRoleSelected}
                      className="rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
                      title="Základní úroveň v modulu"
                    >
                      <option value="">—</option>
                      {MAKETY_BASE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {isVisible && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hasMaketyVyrobaFlag(form.module_access)}
                            onChange={(e) => setMaketyProductionFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>{MAKETY_VYROBA_ROLE_LABEL}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hasMaketyGrafikaFlag(form.module_access)}
                            onChange={(e) => setMaketyGrafikaFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>{MAKETY_GRAFIKA_ROLE_LABEL}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hasMaketyZadavatelMaketaFlag(form.module_access)}
                            onChange={(e) => setMaketyZadavatelMaketaFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>{MAKETY_ZADAVATEL_MAKETA_LABEL}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hasMaketyZadavatelGrafikaFlag(form.module_access)}
                            onChange={(e) => setMaketyZadavatelGrafikaFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>{MAKETY_ZADAVATEL_GRAFIKA_LABEL}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hasMaketySchvalovatelPrepressFlag(form.module_access)}
                            onChange={(e) => setMaketySchvalovatelPrepressFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>{MAKETY_SCHVALOVATEL_PREPRESS_LABEL}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hasMaketySchvalovatelFinalFlag(form.module_access)}
                            onChange={(e) => setMaketySchvalovatelFinalFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>{MAKETY_SCHVALOVATEL_FINAL_LABEL}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hasMaketySpravaVzorkuFlag(form.module_access)}
                            onChange={(e) => setMaketySpravaVzorkuFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>{MAKETY_SPRAVA_VZORKU_LABEL}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hasMaketyProhlizecKlientaFlag(form.module_access)}
                            onChange={(e) => setMaketyProhlizecKlientaFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>{MAKETY_PROHLIZEC_KLIENTA_LABEL}</span>
                        </label>
                      </div>
                    )}
                    {isVisible &&
                      hasMaketyProhlizecKlientaFlag(form.module_access) &&
                      !isAdminRoleSelected && (
                        <div className="mt-2 w-full max-w-md">
                          <label className="mb-1 block text-xs font-medium text-gray-600">
                            Klienti IML (pouze grafika, bez stahování)
                          </label>
                          <select
                            multiple
                            size={Math.min(8, Math.max(4, imlCustomers.length || 4))}
                            value={maketyCustomerIds.map(String)}
                            onChange={(e) => {
                              const selected = Array.from(e.target.selectedOptions).map((o) =>
                                parseInt(o.value, 10)
                              );
                              setMaketyCustomerIds(selected.filter((n) => !Number.isNaN(n)));
                            }}
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                          >
                            {imlCustomers.length === 0 ? (
                              <option disabled value="">
                                Žádní klienti v katalogu
                              </option>
                            ) : (
                              imlCustomers.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))
                            )}
                          </select>
                          <p className="mt-1 text-xs text-gray-500">
                            Ctrl/Cmd + klik pro výběr více klientů.
                          </p>
                        </div>
                      )}
                  </>
                ) : isStitky ? (
                  <>
                    <select
                      value={isVisible ? level || "read" : ""}
                      onChange={(e) => setStitkyBaseLevel(e.target.value)}
                      disabled={!isVisible || isAdminRoleSelected}
                      className="rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
                      title="Základní úroveň v modulu"
                    >
                      <option value="">—</option>
                      {STITKY_BASE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {isVisible && (
                      <div className="flex flex-wrap items-center gap-4 text-sm">
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hasStitkyTiskarFlag(form.module_access)}
                            onChange={(e) => setStitkyTiskarFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>Tiskař</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={hasStitkyMistrFlag(form.module_access)}
                            onChange={(e) => setStitkyMistrFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>Mistr</span>
                        </label>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <select
                      value={isVisible ? level : ""}
                      onChange={(e) => setModulePermission(mod.key, e.target.value)}
                      disabled={!isVisible || isAdminRoleSelected}
                      className="rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <option value="">—</option>
                      {getPermissionOptions(mod.key).map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                      {mod.key === "planovani" &&
                        PLANOVA_EXTRA_LEVELS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                    </select>
                    {mod.key === "iml" && isVisible && (
                      <div className="flex flex-col gap-2">
                        <label className="flex cursor-pointer items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={hasImlUnlockReleasedFlag(form.module_access)}
                            onChange={(e) => setImlUnlockReleasedFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>Odemknout objednávky uvolněné do výroby</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={hasImlEshopAdminFlag(form.module_access)}
                            onChange={(e) => setImlEshopAdminFlag(e.target.checked)}
                            disabled={isAdminRoleSelected}
                            className="rounded"
                          />
                          <span>Správce e-shopu (náhled portálu zákazníka)</span>
                        </label>
                      </div>
                    )}
                  </>
                )}
                {mod.key === "planovani" && level === "tiskar" && (
                  <select
                    value={form.module_access.planovani_machine ?? "XL_105"}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        module_access: {
                          ...prev.module_access,
                          planovani_machine: e.target.value,
                        },
                      }))
                    }
                    disabled={isAdminRoleSelected}
                    className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    title="Stroj pro zobrazení v náhledu tiskaře"
                  >
                    <option value="XL_105">Stroj XL 105</option>
                    <option value="XL_106">Stroj XL 106</option>
                  </select>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-6 flex gap-2">
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-red-600 px-6 py-2 font-medium text-white hover:bg-red-700 disabled:opacity-50"
        >
          {loading ? "Ukládám…" : isEdit ? "Uložit" : "Přidat"}
        </button>
        <Link
          href={isEdit ? "/admin/users" : "/admin/users/add"}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-6 py-2 text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Zpět
        </Link>
      </div>
    </form>
  );
}
