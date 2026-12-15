import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Wifi, WifiOff } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { messagesApi } from '../../shared/api/client';
import { Badge, Button } from '../../shared/ui';
import { ensureRealtimeSocket } from '../../utils/realtime';
import styles from './chat.module.css';

export function TeamChat({ projectId, teamMembers = [], onOnlineChange }) {
  const { user: currentUser } = useAuth();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [typingUsers, setTypingUsers] = useState({});
  const [onlineIds, setOnlineIds] = useState([]);

  const socketRef = useRef(null);
  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const lastSeqRef = useRef(0);

  const roleMap = {};
  teamMembers.forEach((m) => {
    const uid = m.user?._id || m.user;
    if (uid) roleMap[String(uid)] = m.role || 'Member';
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typingUsers]);

  useEffect(() => {
    let active = true;

    async function loadHistory() {
      try {
        setLoading(true);
        setError('');
        const res = await messagesApi.getByProject(projectId);
        if (active && res.success && Array.isArray(res.messages)) {
          setMessages(res.messages);
          lastSeqRef.current = res.messages.reduce((m, msg) => Math.max(m, msg.seq || 0), 0);
        }
      } catch (err) {
        if (active) setError(err.message || 'Unable to load chat history.');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadHistory();
    const socket = ensureRealtimeSocket(false);
    if (!socket) return undefined;
    socketRef.current = socket;

    const joinChatRoom = () => {
      if (!active) return;
      setConnected(true);
      socket.emit('join-project', projectId, async (ack) => {
        if (active && ack && !ack.success) {
          setError(ack.message || 'Could not join chat room.');
        } else if (active && ack?.onlineUserIds) {
          setOnlineIds(ack.onlineUserIds);
          onOnlineChange?.(ack.onlineUserIds);
          if (lastSeqRef.current > 0) {
            try {
              const catchUp = await messagesApi.getByProject(projectId, lastSeqRef.current);
              if (active && catchUp.success && Array.isArray(catchUp.messages) && catchUp.messages.length > 0) {
                setMessages((prev) => {
                  const ids = new Set(prev.map((m) => m._id));
                  return [...prev, ...catchUp.messages.filter((m) => !ids.has(m._id))];
                });
                lastSeqRef.current = catchUp.messages.reduce(
                  (m, msg) => Math.max(m, msg.seq || 0),
                  lastSeqRef.current
                );
              }
            } catch {
              // ignore non-blocking catch-up error
            }
          }
        }
      });
    };

    if (socket.connected) joinChatRoom();

    const onDisconnect = () => active && setConnected(false);
    const onConnectError = (err) => {
      if (active) {
        setConnected(false);
        setError(err.message || 'Real-time connection failed.');
      }
    };
    const onOnlineUsers = (ids) => {
      if (!active || !Array.isArray(ids)) return;
      setOnlineIds(ids);
      onOnlineChange?.(ids);
    };
    const onNewMessage = (msg) => {
      if (!active || !msg?._id) return;
      if (msg.seq && msg.seq > lastSeqRef.current) lastSeqRef.current = msg.seq;
      setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
    };
    const onUserTyping = ({ userId, name, isTyping }) => {
      if (!active || String(userId) === String(currentUser?._id)) return;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (isTyping) next[userId] = name;
        else delete next[userId];
        return next;
      });
    };

    socket.on('connect', joinChatRoom);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('room-online-users', onOnlineUsers);
    socket.on('new-message', onNewMessage);
    socket.on('user-typing', onUserTyping);

    return () => {
      active = false;
      clearTimeout(typingTimeoutRef.current);
      socket.off('connect', joinChatRoom);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('room-online-users', onOnlineUsers);
      socket.off('new-message', onNewMessage);
      socket.off('user-typing', onUserTyping);
      socket.emit('leave-project', projectId);
    };
  }, [projectId, currentUser?._id, onOnlineChange]);

  const emitTyping = (isTyping) => {
    socketRef.current?.emit('typing', { projectId, isTyping });
  };

  const handleInputChange = (e) => {
    setText(e.target.value);
    emitTyping(true);
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => emitTyping(false), 1200);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError('');
    emitTyping(false);

    const clientMsgId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`;

    if (socketRef.current?.connected) {
      socketRef.current.emit('send-message', { projectId, text: trimmed, clientMsgId }, (ack) => {
        if (ack?.success) {
          setText('');
        } else {
          setError(ack?.message || 'Could not send message.');
        }
        setSending(false);
      });
    } else {
      try {
        const res = await messagesApi.send(projectId, trimmed, clientMsgId);
        if (res.success && res.message) {
          setMessages((prev) =>
            prev.some((m) => m._id === res.message._id) ? prev : [...prev, res.message]
          );
          setText('');
        }
      } catch (err) {
        setError(err.message || 'Could not send message.');
      } finally {
        setSending(false);
      }
    }
  };

  const typingNames = Object.values(typingUsers);

  return (
    <div className={styles.chatPanel}>
      <div className={styles.chatHeader}>
        <div className={styles.chatTitle}>
          <MessageSquare size={18} />
          <div>
            <h2>Team Real-Time Chat</h2>
            <small>
              {onlineIds.length} teammate{onlineIds.length === 1 ? '' : 's'} online right now
            </small>
          </div>
        </div>
        <Badge variant={connected ? 'success' : 'warning'}>
          {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
          {connected ? 'LIVE SOCKET' : 'OFFLINE'}
        </Badge>
      </div>

      {error && (
        <div className="banner-notice is-error" role="alert" style={{ margin: '0.5rem 1rem 0' }}>
          {error}
        </div>
      )}

      <div className={styles.messages} aria-live="polite">
        {loading ? (
          <div className={styles.emptyHint}>Loading conversation...</div>
        ) : messages.length === 0 ? (
          <div className={styles.emptyHint}>
            <MessageSquare size={26} />
            <p>No messages yet. Start the conversation with your team.</p>
          </div>
        ) : (
          messages.map((msg) => {
            const senderObj = msg.sender || {};
            const senderId = String(senderObj._id || senderObj);
            const isOwn = currentUser && senderId === String(currentUser._id);
            const roleLabel =
              roleMap[senderId] || (senderObj.role === 'admin' ? 'Admin' : 'Member');

            return (
              <div
                key={msg._id}
                className={[styles.bubbleRow, isOwn ? styles.bubbleRowOwn : '']
                  .filter(Boolean)
                  .join(' ')}
              >
                {!isOwn && (
                  <div className={styles.msgAvatar}>
                    {senderObj.name ? senderObj.name.charAt(0).toUpperCase() : 'M'}
                  </div>
                )}
                <div
                  className={[styles.bubble, isOwn ? styles.bubbleOwn : '']
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className={styles.bubbleMeta}>
                    <strong>{isOwn ? 'You' : senderObj.name || 'Teammate'}</strong>
                    <Badge>{roleLabel}</Badge>
                    <time>
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  </div>
                  <p className={styles.bubbleText}>{msg.text}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className={styles.typingBar}>
        {typingNames.length > 0 && (
          <span>
            {typingNames.join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing...
          </span>
        )}
      </div>

      <form onSubmit={handleSend} className={styles.composer}>
        <input
          type="text"
          className="field-input"
          placeholder="Message your team in real time..."
          maxLength={1500}
          value={text}
          onChange={handleInputChange}
        />
        <Button type="submit" disabled={!text.trim() || sending} loading={sending}>
          <Send size={15} /> Send
        </Button>
      </form>
    </div>
  );
}

export default TeamChat;
