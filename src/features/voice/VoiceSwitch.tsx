import { useBoundStore } from '../../store/useBoundStore';
import { warmUp } from '../../lib/engines';
import { stopSpeaking } from '../../lib/voice/player';
import { changeVoiceSettings, useCanSpeak } from '../../lib/voice/voices';

/** Whether replies are spoken as they arrive. */
export function VoiceSwitch() {
  const { autoRead, autoReadSwitch } = useBoundStore((s) => s.settings.voice);
  const canSpeak = useCanSpeak();
  if (!canSpeak || !autoReadSwitch) return null;
  return (
    <button
      className="switch"
      aria-pressed={autoRead}
      title="Speak replies as they arrive"
      onClick={() => {
        changeVoiceSettings({ autoRead: !autoRead });
        if (autoRead) stopSpeaking();
        else warmUp('voice');
      }}
    >
      Voice
    </button>
  );
}
