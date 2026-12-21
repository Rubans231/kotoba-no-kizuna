import { useState } from 'react';
import { History, MessageSquarePlus, Pencil, Trash2 } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { summarizeCompanionChats } from '../../../lib/collection';
import { deleteCompanionChat, newCompanionChat, openCompanionChat, renameCompanionChat } from '../../../lib/collectionActions';
import { Modal } from '../../shell/Modal';

/** New chats with a companion, and the old ones to go back to. She stays the same person in all of them. */
export function CompanionChats({ subjectId, instanceId, current }: { subjectId: string; instanceId: string; current: string }) {
  const conversations = useBoundStore((s) => s.conversations);
  const names = useBoundStore((s) => s.settings.collection.chats.names);
  const [listing, setListing] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState('');
  const chats = summarizeCompanionChats(conversations, subjectId, instanceId, names);
  const started = (conversations[current] ?? []).length > 0;

  return (
    <>
      <button className="btn btn--small" disabled={!started} onClick={() => newCompanionChat(subjectId, instanceId)} title="Start over without what was said so far. The old chat is kept, and she remembers you.">
        <MessageSquarePlus size={14} /> New chat
      </button>
      <button className="btn btn--small" onClick={() => setListing(true)} title="Old chats with her">
        <History size={14} /> Chats
      </button>
      {listing && (
        <Modal label="Chats" onClose={() => setListing(false)}>
          <div className="hm-chats">
            <h3>Chats</h3>
            <p className="muted">Old chats are kept. She is the same in all of them, and remembers what you told her.</p>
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
                        renameCompanionChat(chat.id, name);
                        setRenaming(null);
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    />
                  ) : (
                    <button
                      className="hm-chats__open"
                      onClick={() => {
                        openCompanionChat(subjectId, instanceId, chat.id);
                        setListing(false);
                      }}
                    >
                      <strong>{chat.title}</strong>
                      <span className="muted">
                        {new Date(chat.lastAt).toLocaleDateString()} · {chat.messages} message{chat.messages === 1 ? '' : 's'}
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
                    <button className="btn btn--ghost btn--icon" aria-label={`Delete ${chat.title}`} onClick={() => void deleteCompanionChat(subjectId, instanceId, chat.id)}>
                      <Trash2 size={14} />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <div className="row row--end">
              <button className="btn" onClick={() => setListing(false)}>
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
