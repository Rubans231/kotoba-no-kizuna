import { useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import { changeSettings } from '../../../lib/settings';
import { changeNetworkSettings } from '../../../lib/subjectActions';
import type { ChatViewSettings, NetworkSettings as Network } from '../../../core/types/settings';
import '../../../panels.css';

export function ChatViewOptions() {
  const view = useBoundStore((s) => s.settings.chatView);
  const moments = useBoundStore((s) => s.settings.moments);
  const toggle = (key: keyof ChatViewSettings, label: string, hint: string) => (
    <label className="setting">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <input
        type="checkbox"
        checked={view[key]}
        onChange={(e) => changeSettings({ chatView: { ...view, [key]: e.target.checked } })}
      />
    </label>
  );
  return (
    <>
    <section className="card">
      <h3>Reading aids in the chat</h3>
      {toggle('wordsSwitch', 'Show the Words switch', 'Colours words by kind and explains them when you point at them. Without the switch, this is off.')}
      {toggle('furiganaSwitch', 'Show the Furigana switch', 'Puts readings over kanji. Without the switch, this is off.')}
    </section>
    <section className="card">
      <h3>Moments</h3>
      <label className="setting">
        <span>
          Little scenes of their own
          <small>Now and then, after a reply, the app fades away and your companion has a short voiced scene: teasing you, fussing over you, showing you something. Made ahead in the background.</small>
        </span>
        <input type="checkbox" checked={moments} onChange={(e) => changeSettings({ moments: e.target.checked })} />
      </label>
    </section>
    </>
  );
}

export function NetworkOptions() {
  const network = useBoundStore((s) => s.settings.network);
  const [address, setAddress] = useState(network.searxngUrl);
  const toggle = (key: 'web' | 'youtube', label: string, hint: string) => (
    <label className="setting">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <input type="checkbox" disabled={!network.enabled} checked={network[key]} onChange={(e) => changeNetworkSettings({ [key]: e.target.checked } as Partial<Network>)} />
    </label>
  );
  return (
    <section className="card">
      <h3>Internet</h3>
      <label className="setting">
        <span>
          Allow the internet
          <small>
            Off: nothing leaves this computer. On: the headmaster may look things up, companions do it when you press the globe, and you can
            add links as material. The model itself stays on this computer; what is sent are search words and the links it opens.
          </small>
        </span>
        <input type="checkbox" checked={network.enabled} onChange={(e) => changeNetworkSettings({ enabled: e.target.checked })} />
      </label>
      {toggle('web', 'Web search and pages', 'It can only open links from a search or from you, and nothing in your own network.')}
      {toggle('youtube', 'YouTube', 'Finds videos and reads their transcripts. Needs yt-dlp to be installed.')}
      <label className="setting">
        <span>
          Own search server
          <small>Address of a SearXNG server, e.g. http://localhost:8888. Empty uses DuckDuckGo, which may refuse many searches in a row.</small>
        </span>
        <input
          className="field"
          type="url"
          disabled={!network.enabled}
          value={address}
          placeholder="DuckDuckGo"
          onChange={(e) => setAddress(e.target.value)}
          onBlur={() => changeNetworkSettings({ searxngUrl: address.trim() })}
        />
      </label>
    </section>
  );
}
