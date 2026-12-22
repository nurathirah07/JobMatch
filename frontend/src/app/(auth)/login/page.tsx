"use client";

import Link from "next/link";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { useAuth } from "@/lib/auth";
import { errorMessage, focusFirstInvalid, serverFieldErrors } from "@/lib/forms";
import { validateLogin } from "@/lib/validation";

const FIELDS = ["email", "password"] as const;
type Field = (typeof FIELDS)[number];

export default function LoginPage() {
  const { login } = useAuth();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Record<Field, string>>({ email: "", password: "" });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const name = event.target.name as Field;
    setValues((current) => ({ ...current, [name]: event.target.value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const found = validateLogin(values);
    setErrors(found);
    if (Object.keys(found).length) {
      focusFirstInvalid(formRef.current, FIELDS, found);
      return;
    }
    setSubmitting(true);
    try {
      await login(values.email.trim(), values.password);
    } catch (error) {
      const fieldErrors = serverFieldErrors(error, { username: "email" });
      if (Object.keys(fieldErrors).length) {
        setErrors(fieldErrors);
        focusFirstInvalid(formRef.current, FIELDS, fieldErrors);
      } else {
        setFormError(errorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-title font-bold tracking-tight">Log in</h1>
      {formError && <Alert tone="error">{formError}</Alert>}
      <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <TextField label="Email" name="email" type="email" autoComplete="email" value={values.email} onChange={onChange} error={errors.email} />
        <TextField label="Password" name="password" type="password" autoComplete="current-password" value={values.password} onChange={onChange} error={errors.password} />
        <Button type="submit" loading={submitting} className="mt-2">
          Log in
        </Button>
      </form>
      <p className="text-sm text-muted">
        New here?{" "}
        <Link href="/register" className="rounded-control font-semibold text-text underline decoration-accent decoration-2 underline-offset-4 transition-colors duration-150 ease-out-soft hover:decoration-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text">
          Create an account
        </Link>
      </p>
    </section>
  );
}
