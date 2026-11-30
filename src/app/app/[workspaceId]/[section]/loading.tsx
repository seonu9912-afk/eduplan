import { ContentSkeleton } from "@/components/ui/content-skeleton";

export default function Loading() {
  return <main id="main-content"><ContentSkeleton route label="학교의 계획을 불러오고 있어요…" rows={5}/></main>;
}
