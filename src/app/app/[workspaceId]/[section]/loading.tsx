import { ContentSkeleton } from "@/components/ui/content-skeleton";

export default function SectionLoading() {
  return (
    <main className="workspace-content" id="main-content">
      <ContentSkeleton label="화면을 불러오는 중…" rows={4} />
    </main>
  );
}
