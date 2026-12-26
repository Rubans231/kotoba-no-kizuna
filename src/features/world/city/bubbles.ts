import * as THREE from 'three';
import type { Phrase } from '../../../lib/world/city/encounters';

/**
 * What people say, over their heads: the words in the language, their
 * reading close up, and what they mean, small. A few at a time, the nearest;
 * faded with distance, gone behind the camera. Drawn in HTML over the canvas,
 * moved every frame.
 */

const SHOWN = 5;
const FAR = 26;
const READING_NEAR = 12;

interface Bubble {
  el: HTMLDivElement;
  who: number;
  until: number;
}

export class Bubbles {
  private readonly layer: HTMLDivElement;
  private readonly bubbles: Bubble[] = [];
  private readonly at = new THREE.Vector3();

  private readonly language: string;

  constructor(host: HTMLElement, language: string) {
    this.language = language;
    this.layer = document.createElement('div');
    this.layer.className = 'city-bubbles';
    host.appendChild(this.layer);
  }

  /** `who` says `phrase` (`how`: on the phone, to a friend, to the player...), for a while. */
  add(who: number, phrase: Phrase, how: string, now: number): void {
    // One bubble each: a new line replaces the last.
    const old = this.bubbles.findIndex((b) => b.who === who);
    if (old >= 0) this.bubbles.splice(old, 1)[0].el.remove();
    const el = document.createElement('div');
    el.className = `city-bubble city-bubble--${how}`;
    const say = document.createElement('div');
    say.className = 'city-bubble__say';
    say.lang = this.language || 'en';
    say.textContent = phrase.say;
    el.appendChild(say);
    if (phrase.reading && phrase.reading !== phrase.say) {
      const reading = document.createElement('div');
      reading.className = 'city-bubble__reading';
      reading.textContent = phrase.reading;
      el.appendChild(reading);
    }
    if (phrase.meaning && phrase.meaning !== phrase.say) {
      const meaning = document.createElement('div');
      meaning.className = 'city-bubble__meaning';
      meaning.textContent = phrase.meaning;
      el.appendChild(meaning);
    }
    this.layer.appendChild(el);
    this.bubbles.push({ el, who, until: now + 3.2 + phrase.say.length * 0.09 });
  }

  /** Longer, for someone who is still talking (their voice plays on). */
  keep(who: number, until: number): void {
    const bubble = this.bubbles.find((b) => b.who === who);
    if (bubble) bubble.until = Math.max(bubble.until, until);
  }

  update(now: number, camera: THREE.PerspectiveCamera, size: { width: number; height: number }, head: (who: number) => { x: number; y: number; z: number } | null): void {
    for (let k = this.bubbles.length - 1; k >= 0; k--) {
      if (now > this.bubbles[k].until) this.bubbles.splice(k, 1)[0].el.remove();
    }
    const placed = this.bubbles
      .map((b) => ({ b, where: head(b.who) }))
      .map((x) => ({ ...x, d: x.where ? camera.position.distanceTo(this.at.set(x.where.x, x.where.y, x.where.z)) : Infinity }))
      .sort((a, b) => a.d - b.d);
    placed.forEach(({ b, where, d }, rank) => {
      if (!where || d > FAR || rank >= SHOWN) {
        b.el.style.display = 'none';
        return;
      }
      this.at.set(where.x, where.y + 0.35, where.z).project(camera);
      if (this.at.z > 1) {
        b.el.style.display = 'none';
        return;
      }
      b.el.style.display = '';
      const x = (this.at.x * 0.5 + 0.5) * size.width;
      const y = (-this.at.y * 0.5 + 0.5) * size.height;
      const fade = Math.min(1, (FAR - d) / 8) * Math.min(1, (b.until - now) / 0.4);
      b.el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${Math.max(0.7, Math.min(1, 9 / d)).toFixed(3)})`;
      b.el.style.opacity = fade.toFixed(2);
      b.el.style.zIndex = String(100 - rank);
      b.el.classList.toggle('city-bubble--near', d < READING_NEAR);
    });
  }

  dispose(): void {
    this.layer.remove();
  }
}
