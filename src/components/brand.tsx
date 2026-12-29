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
        {symbolOnly && (
          <svg
            className="brand-mobile-mark"
            viewBox="8 4 84 84"
            fill="none"
            stroke="currentColor"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M50 24V10l16 2-4 4 4 4-16-1" />
            <path d="M24 82Q18 82 18 76V47Q18 43 22 40L47 25Q50 23 53 25L78 40Q82 43 82 47V76Q82 82 76 82Z" />
            <circle cx="50" cy="41" r="9" />
            <path d="M50 37v5h4M31 61h15M31 69h10M53 65l6 5 10-12" strokeWidth="3.8" />
          </svg>
        )}
      </span>
      {!symbolOnly && (
        <span>
          Edu<span className="brand-plan">Plan</span>
        </span>
      )}
    </Link>
  );
}
