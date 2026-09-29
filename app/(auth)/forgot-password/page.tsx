import type { Metadata } from "next";
import AuthForm from "@/features/auth/auth-form";

export const metadata: Metadata = {
  title: "Reset password",
};

export default function ForgotPasswordPage() {
  return <AuthForm mode="reset" />;
}
