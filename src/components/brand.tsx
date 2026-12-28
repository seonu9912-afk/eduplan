import type { MouseEventHandler } from "react";
import Link from "next/link";
import Image from "next/image";
export function Brand({
  light = false,
  symbolOnly = false,
  href = "/",
  ariaLabel = "에듀플랜 홈으로 이동",
  title = "에듀플랜 홈으로 이동",
  onClick,
  guarded = false,
}: {
  light?: boolean;
  symbolOnly?: boolean;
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
      className={`brand ${light ? "brand-light" : ""}${symbolOnly ? " brand-symbol-only" : ""}`}
      aria-label={ariaLabel}
      title={title}
      onClick={onClick}
    >
      <span className="brand-symbol">
        <Image src="/icons/brand.svg?v=3" width={40} height={40} alt="" aria-hidden="true" unoptimized />
      </span>
      {!symbolOnly && (
        <span>
          Edu<span className="brand-plan">Plan</span>
        </span>
      )}
    </Link>
  );
}
