import type { Clip } from '../core/clip';
import { filename } from '../core/markdown';

/** Uses a temporary anchor, so the extension needs no `downloads` permission. */
export function downloadMarkdown(clip: Pick<Clip, 'title' | 'markdown'>): void {
  const url = URL.createObjectURL(new Blob([clip.markdown], { type: 'text/markdown;charset=utf-8' }));
  const anchor = document.createElement('a');
  try {
    anchor.href = url;
    anchor.setAttribute('download', filename(clip.title));
    anchor.hidden = true;
    anchor.setAttribute('data-post2md', 'download');
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    // Give the browser time to consume the Blob before releasing it.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}
