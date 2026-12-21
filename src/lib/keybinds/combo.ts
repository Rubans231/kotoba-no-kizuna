/*
 * Key combos as text. A step is modifiers then a key: "Ctrl+Shift+b", "Alt+1",
 * "Escape", "G". A binding is steps separated by spaces: "g h" means press g,
 * then h (vim style). Modifier order is always Ctrl, Alt, Shift, Meta.
 */

export interface KeyLike {
  key: string;
  code?: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

const MODIFIER_KEYS = ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'OS'];

/** The step a key press makes, or null for a modifier on its own. */
export function stepFromEvent(e: KeyLike): string | null {
  if (MODIFIER_KEYS.includes(e.key)) return null;
  const chord = e.ctrlKey || e.altKey || e.metaKey;
  let key = e.key === ' ' ? 'Space' : e.key;
  // With Ctrl or Alt the character can be something else (Alt+1 is another sign on a Mac), so go by the key.
  if (chord && e.code) {
    if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
    else if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  }
  const printable = key.length === 1;
  if (printable && chord) key = key.toLowerCase();
  // A shifted character already says so: "G" and "?", not "Shift+g".
  const shift = e.shiftKey && !(printable && !chord);
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', shift && 'Shift', e.metaKey && 'Meta', key].filter(Boolean).join('+');
}

export const stepsOf = (binding: string): string[] => binding.trim().split(/\s+/).filter(Boolean);

/** A step with Ctrl, Alt or Meta, or a function key: safe to use while typing. */
export function worksWhileTyping(step: string): boolean {
  return /^(Ctrl|Alt|Meta)\+|\bMeta\+|^F\d+$|^Escape$/.test(step) || /^(Ctrl\+)?(Alt\+)?(Shift\+)?(Meta\+)?F\d+$/.test(step);
}

export const isPlain = (step: string): boolean => !/(^|\+)(Ctrl|Alt|Meta)\+/.test(step) && !/^(Ctrl|Alt|Meta)\+/.test(step) && !/^F\d+$/.test(step);

const SYMBOLS: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space' };

/** For showing: "Ctrl+B", "g then h". */
export function describeBinding(binding: string): string {
  return stepsOf(binding)
    .map((step) => step.split('+').map((part) => SYMBOLS[part] ?? (part.length === 1 && /[a-z]/.test(part) && step.includes('+') ? part.toUpperCase() : part)).join('+'))
    .join(' then ');
}

export type Bindings = Record<string, string[]>;

/** Which action has this binding, or one that starts with it or that it starts with. */
export function findConflict(bindings: Bindings, binding: string, except: string): string | null {
  const mine = stepsOf(binding);
  for (const [action, list] of Object.entries(bindings)) {
    if (action === except) continue;
    for (const other of list) {
      const theirs = stepsOf(other);
      const n = Math.min(mine.length, theirs.length);
      if (mine.slice(0, n).join(' ') === theirs.slice(0, n).join(' ')) return action;
    }
  }
  return null;
}

export interface Fed {
  /** The action to run now. */
  run?: string;
  /** Waiting for more steps (or for the pause that says this one was all). */
  pending: boolean;
  /** This press belonged to a binding: do not let it through. */
  consumed: boolean;
}

/** Follows the steps pressed and says when a binding is complete. */
export class Matcher {
  private buffer: string[] = [];
  private waiting: string | null = null;

  private bindings: () => Bindings;

  constructor(bindings: () => Bindings) {
    this.bindings = bindings;
  }

  private lookup(steps: string[]): { exact: string | null; longer: boolean } {
    const text = steps.join(' ');
    let exact: string | null = null;
    let longer = false;
    for (const [action, list] of Object.entries(this.bindings())) {
      for (const binding of list) {
        const theirs = stepsOf(binding);
        if (theirs.join(' ') === text) exact ??= action;
        else if (theirs.length > steps.length && theirs.slice(0, steps.length).join(' ') === text) longer = true;
      }
    }
    return { exact, longer };
  }

  feed(step: string): Fed {
    const result = this.try([...this.buffer, step]);
    if (result) return result;
    // Not a continuation: it may begin a binding of its own.
    if (this.buffer.length) {
      this.reset();
      const again = this.try([step]);
      if (again) return again;
    }
    this.reset();
    return { pending: false, consumed: false };
  }

  private try(steps: string[]): Fed | null {
    const { exact, longer } = this.lookup(steps);
    if (exact && !longer) {
      this.reset();
      return { run: exact, pending: false, consumed: true };
    }
    if (!exact && !longer) return null;
    this.buffer = steps;
    this.waiting = exact;
    return { pending: true, consumed: true };
  }

  /** The pause ended: a binding that was also the start of a longer one counts. */
  timeout(): string | null {
    const action = this.waiting;
    this.reset();
    return action;
  }

  reset(): void {
    this.buffer = [];
    this.waiting = null;
  }

  get active(): boolean {
    return this.buffer.length > 0;
  }
}
