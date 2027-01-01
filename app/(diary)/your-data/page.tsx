"use client";

import { DeleteAccount } from "@/components/DeleteAccount";
import { ExportData } from "@/components/ExportData";

export default function YourDataPage() {
  return (
    <>
      <h1>Your data</h1>
      <ExportData />
      <DeleteAccount />
    </>
  );
}
