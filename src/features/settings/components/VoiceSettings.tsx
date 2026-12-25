import { useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { MurmurAmount, Voice } from '../../../core/types/voice';
import { HEADMASTER_ART } from '../../../data/companionArt';
import { HEADMASTER_VOICE, SPEAKERS } from '../../../data/voices';
import { HEADMASTER_NAME } from '../../../lib/headmaster';
import { resolvePersona } from '../../../lib/personaResolver';
import { speak, stopSpeaking } from '../../../lib/voice/player';
import { changeVoiceSettings, useCanSpeak, voiceOf } from '../../../lib/voice/voices';
import { Avatar } from '../../shell/Avatar';
import { SpeakButton } from '../../voice/SpeakButton';
import { Toggle } from './Toggle';
import '../../../panels.css';

/** For the microphone. Recognition is surer, and quicker, when it knows. */
const INPUT_LANGUAGES = [
  ['', 'Recognize it each time'],
  ['ja', 'Japanese'],
  ['en', 'English'],
  ['zh', 'Chinese'],
  ['ko', 'Korean'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
];

const SAMPLES = {
  japanese: { text: 'おはよう！今日は何を勉強しようか。一緒にがんばろうね。', language: 'ja' },
  english: { text: 'Good to see you. Shall we pick up where we left off?', language: '' },
};

function VoiceRow({ characterId, name }: { characterId: string; name: string }) {
  const chosen = useBoundStore((s) => s.settings.voice.voices);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  const voice = voiceOf(characterId, chosen, generated);
  const [style, setStyle] = useState(voice.style);
  const headmaster = characterId === HEADMASTER_VOICE;

  const change = (patch: Partial<Voice>) => {
    stopSpeaking();
    changeVoiceSettings({ voices: { ...chosen, [characterId]: { ...voice, ...patch } } });
  };
  return (
    <div className="voice-row">
      {headmaster ? <img src={HEADMASTER_ART.avatar} alt="" width={32} height={32} style={{ borderRadius: '50%' }} /> : <Avatar characterId={characterId} size={32} />}
      <div>
        <strong className="voice-row__name">{name}</strong>
        <div className="voice-row__choice">
          <select
            className="field"
            aria-label={`Voice of ${name}`}
            value={voice.speaker}
            title={SPEAKERS.find((s) => s.id === voice.speaker)?.description}
            onChange={(e) => change({ speaker: e.target.value })}
          >
            {SPEAKERS.map((speaker) => (
              <option key={speaker.id} value={speaker.id}>
                {speaker.name}: {speaker.description}
              </option>
            ))}
          </select>
          <input
            className="field"
            aria-label={`How ${name} talks`}
            placeholder="How this character talks"
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            onBlur={() => style.trim() !== voice.style && change({ style: style.trim() })}
          />
        </div>
      </div>
      <SpeakButton
        id={`sample:${characterId}`}
        label={`Hear ${name}`}
        className="btn btn--icon"
        onSpeak={() => void speak({ id: `sample:${characterId}`, voice: { ...voice, style }, ...(headmaster ? SAMPLES.english : SAMPLES.japanese) })}
      />
    </div>
  );
}

export function VoiceOptions() {
  const { autoRead, autoReadSwitch, volume, speed, inputLanguage, headphones, feelings, murmurs } = useBoundStore((s) => s.settings.voice);
  const companions = useBoundStore((s) => s.companions);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  const problem = useBoundStore((s) => s.engines.voice?.problem);
  const canSpeak = useCanSpeak();

  return (
    <section className="card">
      <h3>Voices</h3>
      {!canSpeak && <p className="error-text">Not installed. {problem}</p>}
      <Toggle
        label="Speak replies as they arrive"
        hint="In the chat that is open. Every message also has a button for it."
        checked={autoRead}
        onChange={(checked) => changeVoiceSettings({ autoRead: checked })}
      />
      <Toggle
        label="Show the Voice switch in the chat"
        hint="Without the switch, replies aren't spoken by themselves."
        checked={autoReadSwitch}
        onChange={(checked) => changeVoiceSettings({ autoReadSwitch: checked })}
      />
      <label className="setting">
        <span>Volume</span>
        <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => changeVoiceSettings({ volume: Number(e.target.value) })} />
      </label>
      <label className="setting">
        <span>
          Speed
          <small>{(speed ?? 1).toFixed(2)}x. Faster or slower without the voice getting higher or lower. Also in stories.</small>
        </span>
        <input type="range" min={0.75} max={1.5} step={0.05} value={speed ?? 1} aria-label="Voice speed" onChange={(e) => changeVoiceSettings({ speed: Number(e.target.value) })} />
      </label>
      <Toggle
        label="A feeling for every line"
        hint="On: each line is said with its feeling (teasing, sad, tipsy), in a few words after her own manner, which stays the same. Off: only her manner, the steadiest voice, but flatter."
        checked={feelings ?? true}
        onChange={(checked) => changeVoiceSettings({ feelings: checked })}
      />
      <Toggle
        label="I use headphones"
        hint="In a spoken conversation, they keep listening while they talk, and stop when you talk over them. With speakers, they would hear themselves."
        checked={headphones}
        onChange={(checked) => changeVoiceSettings({ headphones: checked })}
      />
      <label className="setting">
        <span>
          Murmurs while listening
          <small>
            Her own &ldquo;mhm&rdquo; or &ldquo;うん&rdquo; when you finish speaking, while she thinks of her answer{headphones ? ', and at pauses while you talk' : '. With headphones also at pauses while you talk'}.
          </small>
        </span>
        <select className="field" value={murmurs ?? 'normal'} onChange={(e) => changeVoiceSettings({ murmurs: e.target.value as MurmurAmount })}>
          <option value="off">Off</option>
          <option value="sparing">Now and then</option>
          <option value="normal">Normal</option>
          <option value="lively">Often</option>
        </select>
      </label>
      <label className="setting">
        <span>
          What you speak into the microphone
          <small>Recognizing it each time works for mixed languages, but can mistake a short phrase for another language.</small>
        </span>
        <select className="field" value={inputLanguage} onChange={(e) => changeVoiceSettings({ inputLanguage: e.target.value })}>
          {INPUT_LANGUAGES.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <VoiceRow characterId={HEADMASTER_VOICE} name={HEADMASTER_NAME} />
      {Object.values(companions).map(({ characterId }) => (
        <VoiceRow key={characterId} characterId={characterId} name={resolvePersona(characterId, generated)?.displayName ?? characterId} />
      ))}
    </section>
  );
}
