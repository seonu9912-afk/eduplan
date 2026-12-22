import type { MouseEventHandler } from "react";
import Link from "next/link";
import Image from "next/image";
export function Brand({
  light = false,
  href = "/",
  ariaLabel = "에듀플랜 홈으로 이동",
  title = "에듀플랜 홈으로 이동",
  onClick,
  guarded = false,
}: {
  light?: boolean;
  href?: string;
  ariaLabel?: string;
  title?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  guarded?: boolean;
}) {
  return (
    <Link
      href={href}
      data-guarded-navigation={guarded ? "" : undefined}
      className={`brand ${light ? "brand-light" : ""}`}
      aria-label={ariaLabel}
      title={title}
      onClick={onClick}
    >
      <span className="brand-symbol">
        <Image src="/icons/brand.svg" width={40} height={40} alt="" aria-hidden="true" unoptimized />
      </span>
      <span>
        Edu<span className="brand-plan">Plan</span>
      </span>
      <span className="brand-korean">에듀플랜</span>
    </Link>
  );
}
