let status: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** One polite live message at a time; the last one wins. */
export function feedback(message: string): void {
  clearTimeout(timer);
  if (!status?.isConnected) {
    status = document.createElement('div');
    status.setAttribute('data-post2md', 'status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    document.body.append(status);
  }
  status.textContent = message;
  timer = setTimeout(clearFeedback, 4000);
}

export function clearFeedback(): void {
  clearTimeout(timer);
  status?.remove();
  status = null;
}
