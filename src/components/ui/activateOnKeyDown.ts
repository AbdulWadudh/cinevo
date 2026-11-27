import type { KeyboardEvent } from "react";

// Norigin listens globally; stop propagation so native and dynamic buttons activate exactly once.
export function activateOnKeyDown(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  event.stopPropagation();
  event.currentTarget.click();
}
