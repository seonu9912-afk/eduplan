import Link from "next/link";
import Image from "next/image";
export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      href="/"
      className={`brand ${light ? "brand-light" : ""}`}
      aria-label="EduPlan 홈"
    >
      <span className="brand-symbol">
        <Image src="/icons/brand.svg" width={35} height={35} alt="" aria-hidden="true" unoptimized />
      </span>
      <span>
        Edu<span className="brand-plan">Plan</span>
      </span>
      <span className="brand-korean">에듀플랜</span>
    </Link>
  );
}
