import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { summarizeChats } from '../../lib/headmasterChats';
import { deleteHeadmasterChat, openHeadmasterChat, renameHeadmasterChat } from '../../lib/headmasterActions';
import { Modal } from '../shell/Modal';
import '../../panels.css';

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Every chat with the headmaster, to go back to one: it continues with all that was said in it. */
export function HeadmasterChats({ onClose }: { onClose: () => void }) {
  const conversations = useBoundStore((s) => s.conversations);
  const { current, names } = useBoundStore((s) => s.settings.headmaster);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const chats = summarizeChats(conversations, names);

  return (
    <Modal label="Chats with the headmaster" onClose={onClose}>
      <div className="hm-chats">
        <h3>Chats with the headmaster</h3>
        <p className="muted">Old chats are kept. Open one to carry on where you stopped. What you told him in them also helps him in a new chat.</p>
        {chats.length === 0 && <p className="muted">No chats yet.</p>}
        <ul>
          {chats.map((chat) => (
            <li key={chat.id} className={chat.id === current ? 'hm-chats__current' : ''}>
              {renaming === chat.id ? (
                <input
                  className="field"
                  autoFocus
                  value={name}
                  maxLength={80}
                  aria-label="Name of the chat"
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => {
                    renameHeadmasterChat(chat.id, name);
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') setRenaming(null);
                  }}
                />
              ) : (
                <button
                  className="hm-chats__open"
                  onClick={() => {
                    openHeadmasterChat(chat.id);
                    onClose();
                  }}
                >
                  <strong>{chat.title}</strong>
                  <span className="muted">
                    {when(chat.lastAt)} · {chat.messages} message{chat.messages === 1 ? '' : 's'}
                    {chat.id === current && ' · open now'}
                  </span>
                </button>
              )}
              <span className="row" style={{ gap: 2 }}>
                <button
                  className="btn btn--ghost btn--icon"
                  aria-label={`Rename ${chat.title}`}
                  onClick={() => {
                    setName(names[chat.id] ?? chat.title);
                    setRenaming(chat.id);
                  }}
                >
                  <Pencil size={14} />
                </button>
                {deleting === chat.id ? (
                  <>
                    <button className="btn btn--small btn--danger" onClick={() => void deleteHeadmasterChat(chat.id).then(() => setDeleting(null))}>
                      Delete for good
                    </button>
                    <button className="btn btn--small" onClick={() => setDeleting(null)}>
                      Keep
                    </button>
                  </>
                ) : (
                  <button className="btn btn--ghost btn--icon" aria-label={`Delete ${chat.title}`} onClick={() => setDeleting(chat.id)}>
                    <Trash2 size={14} />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
        <div className="row row--end">
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
