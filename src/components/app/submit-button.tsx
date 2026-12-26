"use client";

import { useFormStatus } from "react-dom";
import { Loader } from "@/components/app/spinner";
import { Button } from "@/components/ui/button";

export function SubmitButton({ children, pendingText, ...props }: React.ComponentProps<typeof Button> & { pendingText?: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} aria-disabled={pending} {...props}>
      {pending ? <Loader /> : null}
      {pending ? (pendingText ?? children) : children}
    </Button>
  );
}
