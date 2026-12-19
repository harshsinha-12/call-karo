import { Suspense } from "react";
import { LoginForm } from "@/components/login/login-form";

export const metadata = { title: "Sign in", description: "Sign in to the Screener dashboard for HireRight Tech." };

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
