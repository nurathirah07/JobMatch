"use client";

import Link from "next/link";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessage, focusFirstInvalid, serverFieldErrors } from "@/lib/forms";
import { validateRegister } from "@/lib/validation";

const FIELDS = ["name", "email", "password", "confirmPassword"] as const;
type Field = (typeof FIELDS)[number];

export default function RegisterPage() {
  const { register } = useAuth();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Record<Field, string>>({ name: "", email: "", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const name = event.target.name as Field;
    setValues((current) => ({ ...current, [name]: event.target.value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function showFieldErrors(found: Partial<Record<Field, string>>) {
    setErrors(found);
    focusFirstInvalid(formRef.current, FIELDS, found);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const found = validateRegister(values);
    if (Object.keys(found).length) {
      showFieldErrors(found);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await register({ name: values.name.trim(), email: values.email.trim(), password: values.password });
    } catch (error) {
      const fieldErrors = serverFieldErrors(error);
      if (error instanceof ApiError && error.status === 409) {
        showFieldErrors({ email: error.message });
      } else if (Object.keys(fieldErrors).length) {
        showFieldErrors(fieldErrors);
      } else {
        setFormError(errorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-title font-bold tracking-tight">Create your account</h1>
      {formError && <Alert tone="error">{formError}</Alert>}
      <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <TextField label="Name" name="name" autoComplete="name" value={values.name} onChange={onChange} error={errors.name} />
        <TextField label="Email" name="email" type="email" autoComplete="email" value={values.email} onChange={onChange} error={errors.email} />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint="8 to 64 characters"
          value={values.password}
          onChange={onChange}
          error={errors.password}
        />
        <TextField
          label="Confirm password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          value={values.confirmPassword}
          onChange={onChange}
          error={errors.confirmPassword}
        />
        <Button type="submit" loading={submitting} className="mt-2">
          Create account
        </Button>
      </form>
      <p className="text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="rounded-control font-semibold text-text underline decoration-accent decoration-2 underline-offset-4 transition-colors duration-150 ease-out-soft hover:decoration-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text">
          Log in
        </Link>
      </p>
    </section>
  );
}
