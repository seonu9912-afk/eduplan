import Image from "next/image";

/** App entry fallback. Never blocks a ready route or changes the installed icon. */
export function LaunchLoading({preview=false}:{preview?:boolean}) {
  return <section className={`ep-launch${preview?" ep-launch-preview":""}`} aria-label="EduPlan 실행" >
    <div className="ep-launch-center">
      <div className="ep-launch-mark" aria-hidden="true">
        <Image src="/icons/brand.svg" alt="" width={88} height={88} unoptimized priority />
      </div>
      <span className="ep-launch-wordmark">Edu<span>Plan</span></span>
      <span className="ep-launch-dots" aria-hidden="true"><i/><i/><i/></span>
      <p className="sr-only" role="status">에듀플랜을 불러오는 중…</p>
    </div>
  </section>;
}
