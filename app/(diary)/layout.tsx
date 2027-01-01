import { DiaryShell } from "@/components/DiaryShell";

export default function DiaryLayout({ children }: LayoutProps<"/">) {
  return <DiaryShell>{children}</DiaryShell>;
}
