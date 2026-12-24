export interface TextSelection {
  messageId: string;
  start: number;
  end: number;
  rect: DOMRect;
}

/** The offset in the original text of one end of a selection. */
function offsetOf(node: Node, offset: number): number | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const piece = node.parentElement?.closest<HTMLElement>('[data-start]');
    return piece ? Number(piece.dataset.start) + offset : null;
  }
  // Between elements: the piece that comes next, else the end of the one before.
  const element = node as HTMLElement;
  const next = element.childNodes[offset] as HTMLElement | undefined;
  const following = next?.nodeType === Node.ELEMENT_NODE ? (next.matches('[data-start]') ? next : next.querySelector<HTMLElement>('[data-start]')) : null;
  if (following) return Number(following.dataset.start);
  const before = [...element.querySelectorAll<HTMLElement>('[data-start]')].pop() ?? element.closest<HTMLElement>('[data-start]');
  return before ? Number(before.dataset.start) + (before.textContent?.length ?? 0) : null;
}

/** What is selected, if it lies within the text of one message. */
export function readSelection(): TextSelection | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const messageAt = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-message]') ?? null;
  const message = messageAt(range.startContainer);
  if (!message || message !== messageAt(range.endContainer)) return null;
  const start = offsetOf(range.startContainer, range.startOffset);
  const end = offsetOf(range.endContainer, range.endOffset);
  if (start === null || end === null || end <= start) return null;
  return { messageId: message.dataset.message as string, start, end, rect: range.getBoundingClientRect() };
}
