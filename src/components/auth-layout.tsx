import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main-content" className="auth-layout ep-auth-minimal">
      <section className="auth-form-area">
        <div className="ep-auth-brand"><Brand/></div>
        {children}
      </section>
    </main>
  );
}
