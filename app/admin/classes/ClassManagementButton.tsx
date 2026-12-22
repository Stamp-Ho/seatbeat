"use client";

import { useState, type ComponentProps } from "react";
import { School } from "lucide-react";
import ClassManagement from "./ClassManagement";
import ManagementDialog from "@/components/ManagementDialog";

export default function ClassManagementButton({ classes, initiallyOpen = false }: {
  classes: ComponentProps<typeof ClassManagement>["classes"]; initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return <>
    <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">
      <School className="h-4 w-4" />기수/반 관리
    </button>
    {open && <ManagementDialog title="기수/반 관리" onClose={() => setOpen(false)}><ClassManagement classes={classes} /></ManagementDialog>}
  </>;
}
