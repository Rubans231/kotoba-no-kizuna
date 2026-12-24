import { useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import { changeSettings } from '../../../lib/settings';
import { changeNetworkSettings } from '../../../lib/subjectActions';
import type { ChatViewSettings, NetworkSettings as Network, SearchProvider } from '../../../core/types/settings';
import { McpOptions } from './McpSettings';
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
  const [key, setKey] = useState(network.exaApiKey);
  const toggle = (key: 'web' | 'youtube', label: string, hint: string) => (
    <label className="setting">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <input type="checkbox" disabled={!network.enabled} checked={network[key]} onChange={(e) => changeNetworkSettings({ [key]: e.target.checked } as Partial<Network>)} />
    </label>
  );
  const searching = network.enabled && network.web;
  return (
    <>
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
          Search with
          <small>{SEARCH_HINTS[network.searchProvider]}</small>
        </span>
        <select className="field" disabled={!searching} value={network.searchProvider} onChange={(e) => changeNetworkSettings({ searchProvider: e.target.value as SearchProvider })}>
          <option value="exa">Exa (recommended)</option>
          <option value="searxng">Own SearXNG server</option>
          <option value="duckduckgo">DuckDuckGo</option>
        </select>
      </label>
      {network.searchProvider === 'exa' && (
        <label className="setting">
          <span>
            Exa API key
            <small>
              {network.exaApiKey.trim()
                ? 'Saved on this computer with your other settings. Searches go to Exa.'
                : 'No key yet: searches go to DuckDuckGo until you add one.'}
            </small>
          </span>
          <input
            className="field"
            type="password"
            autoComplete="off"
            disabled={!searching}
            value={key}
            placeholder="Paste your key"
            onChange={(e) => setKey(e.target.value)}
            onBlur={() => changeNetworkSettings({ exaApiKey: key.trim() })}
          />
        </label>
      )}
      {network.searchProvider === 'searxng' && (
        <label className="setting">
          <span>
            SearXNG address
            <small>For example http://localhost:8888. Its settings must allow the json format (see docs/subjects.md).</small>
          </span>
          <input
            className="field"
            type="url"
            disabled={!searching}
            value={address}
            placeholder="http://localhost:8888"
            onChange={(e) => setAddress(e.target.value)}
            onBlur={() => changeNetworkSettings({ searxngUrl: address.trim() })}
          />
        </label>
      )}
    </section>
    <McpOptions />
    </>
  );
}

const SEARCH_HINTS: Record<SearchProvider, string> = {
  exa: 'A search engine made for AI: it sends back the sentences that matter on each page, which suits small models. Needs a free key from exa.ai (a free allowance, then paid). If Exa is out of allowance or down, DuckDuckGo steps in.',
  searxng: 'Your own metasearch server: free and private, but you run it yourself. Without an address, DuckDuckGo is used.',
  duckduckgo: 'No key, nothing to set up, but it may refuse many searches in a row for a few minutes.',
};
